-- Separate review draft 23. No hosted application or release authorization.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF to_regprocedure('public.complete_student_meeting(uuid,uuid,uuid,timestamptz,jsonb)') IS NULL
 OR to_regprocedure('public.resolve_student_planning_creation(text,uuid,uuid,uuid)') IS NULL
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.meetings'::regclass AND tgname='zz_meeting_revision' AND tgenabled='O') THEN
 RAISE EXCEPTION 'Reviewed completion, planning recovery and revision baseline required.'; END IF;
END $$;
CREATE TABLE public.meeting_creation_receipts(request_id uuid PRIMARY KEY,actor_id uuid NOT NULL,student_id uuid NOT NULL,state text NOT NULL CHECK(state IN('pending','committed','cancelled')));
ALTER TABLE public.meeting_creation_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meeting_creation_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.guard_meeting_creation_identity()RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r public.meeting_creation_receipts%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(824621,hashtext(NEW.id::text));
 SELECT * INTO r FROM public.meeting_creation_receipts WHERE request_id=NEW.id;
 IF FOUND AND(r.state<>'pending' OR r.actor_id IS DISTINCT FROM auth.uid() OR r.student_id IS DISTINCT FROM NEW.student_id OR NEW.created_by IS DISTINCT FROM r.actor_id)THEN RAISE EXCEPTION 'Meeting identity is retired.' USING ERRCODE='40001';END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_meeting_creation_identity()FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_meeting_creation_identity BEFORE INSERT ON public.meetings FOR EACH ROW EXECUTE FUNCTION public.guard_meeting_creation_identity();
CREATE FUNCTION public.create_student_meeting(_student_id uuid,_expected_viewer_id uuid,_request_id uuid,_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); saved public.meetings%ROWTYPE; agenda jsonb; event jsonb; expected jsonb;
 defaults text[]:=ARRAY['Welcome and introductions','Student strengths and progress','Family hopes and concerns','Goal updates','Postsecondary planning','Action items and next steps'];
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected_viewer_id OR _request_id IS NULL OR _student_id IS NULL OR _patch IS NULL OR jsonb_typeof(_patch)<>'object' OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid meeting request.' USING ERRCODE='42501';END IF;
 IF EXISTS(SELECT FROM jsonb_object_keys(_patch)k WHERE k NOT IN('title','kind','location','scheduled_at')) OR EXISTS(SELECT FROM jsonb_each(_patch)e WHERE jsonb_typeof(value)NOT IN('string','null')) OR coalesce(length(btrim(_patch->>'title')),0)NOT BETWEEN 1 AND 200 OR coalesce(_patch->>'kind','PPT')NOT IN('PPT','IEP','transition','other') OR length(_patch->>'location')>200 THEN RAISE EXCEPTION 'Invalid meeting fields.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(824621,hashtext(_request_id::text));
 PERFORM public.lock_internal_document_producer_authority(actor,_student_id);
 IF EXISTS(SELECT FROM public.meeting_creation_receipts WHERE request_id=_request_id) THEN RAISE EXCEPTION 'Meeting request already resolved.' USING ERRCODE='40001';END IF;
 INSERT INTO public.meeting_creation_receipts VALUES(_request_id,actor,_student_id,'pending');
 expected:=jsonb_build_object('id',_request_id,'student_id',_student_id,'created_by',actor,'kind',coalesce(_patch->>'kind','PPT'),'title',_patch->>'title','location',_patch->>'location','status','upcoming');
 INSERT INTO public.meetings(id,student_id,created_by,kind,title,location,scheduled_at)VALUES(_request_id,_student_id,actor,expected->>'kind',expected->>'title',expected->>'location',(_patch->>'scheduled_at')::timestamptz)RETURNING * INTO saved;
 IF saved.id IS NULL OR NOT(to_jsonb(saved)@>expected) OR saved.scheduled_at IS DISTINCT FROM (_patch->>'scheduled_at')::timestamptz THEN RAISE EXCEPTION 'Meeting creation unconfirmed.';END IF;
 WITH inserted AS(INSERT INTO public.meeting_agenda_items(meeting_id,position,title)SELECT _request_id,n-1,defaults[n] FROM generate_subscripts(defaults,1)n RETURNING *) SELECT jsonb_agg(to_jsonb(inserted) ORDER BY position)INTO agenda FROM inserted;
 IF jsonb_array_length(agenda)IS DISTINCT FROM 6 OR (SELECT count(DISTINCT a->>'position') FROM jsonb_array_elements(agenda)a)<>6 OR EXISTS(SELECT FROM jsonb_array_elements(agenda)a WHERE a->>'meeting_id'IS DISTINCT FROM _request_id::text OR a->>'title'IS DISTINCT FROM defaults[(a->>'position')::int+1])THEN RAISE EXCEPTION 'Default agenda unconfirmed.';END IF;
 expected:=jsonb_build_object('student_id',_student_id,'actor_id',actor,'kind','meeting.scheduled','title','Meeting scheduled: '||saved.title,'body',CASE WHEN _patch->>'scheduled_at'IS NULL THEN NULL ELSE 'Scheduled for '||(_patch->>'scheduled_at')END,'ref_table','meetings','ref_id',_request_id);
 INSERT INTO public.feed_events(student_id,actor_id,kind,title,body,ref_table,ref_id)VALUES(_student_id,actor,'meeting.scheduled',expected->>'title',expected->>'body','meetings',_request_id)RETURNING to_jsonb(feed_events.*)INTO event;
 IF event IS NULL OR NOT(event@>expected)THEN RAISE EXCEPTION 'Meeting activity unconfirmed.';END IF;
 UPDATE public.meeting_creation_receipts SET state='committed' WHERE request_id=_request_id;
 RETURN jsonb_build_object('schema','meeting-create-v1','actor_id',actor,'student_id',_student_id,'request_id',_request_id,'meeting',to_jsonb(saved),'agenda',agenda,'event',event);
END $$;
CREATE FUNCTION public.resolve_student_meeting_creation(_student_id uuid,_expected_viewer_id uuid,_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid();receipt public.meeting_creation_receipts%ROWTYPE;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected_viewer_id OR _student_id IS NULL OR _request_id IS NULL OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid meeting request.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(824621,hashtext(_request_id::text));
 PERFORM public.lock_internal_document_producer_authority(actor,_student_id);
 SELECT * INTO receipt FROM public.meeting_creation_receipts WHERE request_id=_request_id;
 IF NOT FOUND THEN
  IF EXISTS(SELECT FROM public.meetings WHERE id=_request_id) THEN RAISE EXCEPTION 'Untracked meeting needs review.' USING ERRCODE='40001';END IF;
  INSERT INTO public.meeting_creation_receipts VALUES(_request_id,actor,_student_id,'cancelled')RETURNING * INTO receipt;
 END IF;
 IF receipt.actor_id IS DISTINCT FROM actor OR receipt.student_id IS DISTINCT FROM _student_id OR receipt.state NOT IN('committed','cancelled') THEN RAISE EXCEPTION 'Meeting outcome unconfirmed.' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('schema','meeting-create-outcome-v1','actor_id',actor,'student_id',_student_id,'request_id',_request_id,'state',receipt.state);
END $$;
CREATE FUNCTION public.write_student_meeting(_operation text,_student_id uuid,_expected_viewer_id uuid,_meeting_id uuid,_expected_updated_at timestamptz,_record_id uuid,_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid();prior public.meetings%ROWTYPE;saved public.meetings%ROWTYPE;candidate public.meetings%ROWTYPE;before_row jsonb;after_row jsonb;allowed text[];position integer;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected_viewer_id OR _student_id IS NULL OR _meeting_id IS NULL OR _expected_updated_at IS NULL OR _patch IS NULL OR jsonb_typeof(_patch)<>'object' OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid meeting intent.' USING ERRCODE='42501';END IF;
 allowed:=CASE _operation
 WHEN 'fields' THEN ARRAY['title','location','scheduled_at','status','student_voice','family_concerns','teacher_notes','summary','decisions','documents_to_update','next_meeting_date']
 WHEN 'agenda_add' THEN ARRAY['title','notes'] WHEN 'agenda_edit' THEN ARRAY['title','notes','completed'] WHEN 'agenda_delete' THEN ARRAY[]::text[]
 WHEN 'question_add' THEN ARRAY['question','asker_role'] WHEN 'action_add' THEN ARRAY['title','assignee_role','due_date'] WHEN 'action_status' THEN ARRAY['status'] END;
 IF allowed IS NULL OR EXISTS(SELECT FROM jsonb_object_keys(_patch)k WHERE NOT(k=ANY(allowed))) OR EXISTS(SELECT FROM jsonb_each(_patch)e WHERE jsonb_typeof(value)NOT IN('string','null')AND NOT(e.key='completed'AND jsonb_typeof(value)='boolean')) OR (_operation<>'fields'AND _record_id IS NULL) OR (_operation<>'agenda_delete'AND _patch='{}') THEN RAISE EXCEPTION 'Invalid meeting operation.' USING ERRCODE='22023';END IF;
 IF (_patch?'title'AND coalesce(length(btrim(_patch->>'title')),0)NOT BETWEEN 1 AND 200) OR length(_patch->>'notes')>2000 OR length(_patch->>'location')>200 OR length(_patch->>'summary')>8000 OR length(_patch->>'student_voice')>4000 OR length(_patch->>'family_concerns')>4000 OR length(_patch->>'teacher_notes')>4000 OR length(_patch->>'decisions')>4000 OR length(_patch->>'documents_to_update')>4000 OR length(_patch->>'assignee_role')>40 THEN RAISE EXCEPTION 'Invalid meeting text.' USING ERRCODE='22023';END IF;
 IF (_operation IN('agenda_add','action_add')AND NOT(_patch?'title')) OR (_operation='question_add'AND(coalesce(length(btrim(_patch->>'question')),0)NOT BETWEEN 1 AND 800 OR coalesce(_patch->>'asker_role','family')NOT IN('family','student','educator','team'))) OR (_operation='action_status'AND coalesce(_patch->>'status','')NOT IN('open','in-progress','done')) OR (_operation='fields'AND _patch?'status'AND coalesce(_patch->>'status','')NOT IN('upcoming','cancelled')) OR (_patch?'completed'AND jsonb_typeof(_patch->'completed')<>'boolean') THEN RAISE EXCEPTION 'Invalid meeting values.' USING ERRCODE='22023';END IF;
 PERFORM public.lock_internal_document_producer_authority(actor,_student_id);
 SELECT * INTO prior FROM public.meetings WHERE id=_meeting_id AND student_id=_student_id FOR UPDATE;
 IF NOT FOUND OR prior.updated_at IS DISTINCT FROM _expected_updated_at OR (_operation<>'fields' AND prior.status<>'upcoming') OR (prior.status='completed' AND _patch?'status') THEN RAISE EXCEPTION 'Meeting changed; reload before saving.' USING ERRCODE='40001';END IF;
 IF _operation='fields' THEN
  candidate:=jsonb_populate_record(prior,_patch);
  UPDATE public.meetings SET title=candidate.title,location=candidate.location,scheduled_at=candidate.scheduled_at,status=candidate.status,student_voice=candidate.student_voice,family_concerns=candidate.family_concerns,teacher_notes=candidate.teacher_notes,summary=candidate.summary,decisions=candidate.decisions,documents_to_update=candidate.documents_to_update,next_meeting_date=candidate.next_meeting_date WHERE id=_meeting_id RETURNING * INTO saved;
  IF saved.id IS NULL OR (to_jsonb(saved)-'updated_at')IS DISTINCT FROM(to_jsonb(candidate)-'updated_at')THEN RAISE EXCEPTION 'Meeting edit unconfirmed.';END IF;
 ELSE
  IF _operation='agenda_add' THEN
   SELECT coalesce(max(a.position),-1)+1 INTO position FROM public.meeting_agenda_items a WHERE meeting_id=_meeting_id;
   INSERT INTO public.meeting_agenda_items(id,meeting_id,position,title,notes)VALUES(_record_id,_meeting_id,position,_patch->>'title',_patch->>'notes')RETURNING to_jsonb(meeting_agenda_items.*)INTO after_row;
  ELSIF _operation IN('agenda_edit','agenda_delete') THEN
   SELECT to_jsonb(a)INTO before_row FROM public.meeting_agenda_items a WHERE id=_record_id AND meeting_id=_meeting_id FOR UPDATE;
   IF before_row IS NULL THEN RAISE EXCEPTION 'Agenda item changed.' USING ERRCODE='40001';END IF;
   IF _operation='agenda_delete' THEN DELETE FROM public.meeting_agenda_items WHERE id=_record_id AND meeting_id=_meeting_id RETURNING to_jsonb(meeting_agenda_items.*)INTO after_row;
   ELSE UPDATE public.meeting_agenda_items SET title=CASE WHEN _patch?'title'THEN _patch->>'title'ELSE title END,notes=CASE WHEN _patch?'notes'THEN _patch->>'notes'ELSE notes END,completed=CASE WHEN _patch?'completed'THEN(_patch->>'completed')::boolean ELSE completed END WHERE id=_record_id AND meeting_id=_meeting_id RETURNING to_jsonb(meeting_agenda_items.*)INTO after_row; END IF;
   IF after_row IS DISTINCT FROM(before_row||_patch) THEN RAISE EXCEPTION 'Agenda change unconfirmed.';END IF;
  ELSIF _operation='question_add' THEN INSERT INTO public.meeting_questions(id,meeting_id,asker_id,asker_role,question)VALUES(_record_id,_meeting_id,actor,coalesce(_patch->>'asker_role','family'),_patch->>'question')RETURNING to_jsonb(meeting_questions.*)INTO after_row;
  ELSIF _operation='action_add' THEN INSERT INTO public.meeting_action_items(id,meeting_id,title,assignee_role,due_date)VALUES(_record_id,_meeting_id,_patch->>'title',_patch->>'assignee_role',(_patch->>'due_date')::date)RETURNING to_jsonb(meeting_action_items.*)INTO after_row;
  ELSIF _operation='action_status' THEN
   SELECT to_jsonb(a)INTO before_row FROM public.meeting_action_items a WHERE id=_record_id AND meeting_id=_meeting_id FOR UPDATE;
   IF before_row IS NULL OR before_row->>'promoted_action_item_id'IS NOT NULL THEN RAISE EXCEPTION 'Follow-up changed or already promoted.' USING ERRCODE='40001';END IF;
   UPDATE public.meeting_action_items SET status=_patch->>'status' WHERE id=_record_id AND meeting_id=_meeting_id RETURNING to_jsonb(meeting_action_items.*)INTO after_row;
   IF(after_row-'updated_at')IS DISTINCT FROM((before_row||_patch)-'updated_at')THEN RAISE EXCEPTION 'Follow-up change unconfirmed.';END IF;
  END IF;
  IF (_operation='question_add' AND after_row->>'asker_id' IS DISTINCT FROM actor::text) OR (_operation='action_add' AND (after_row->>'status' IS DISTINCT FROM 'open' OR after_row->>'promoted_action_item_id' IS NOT NULL OR after_row->>'assignee_id' IS NOT NULL)) OR (_operation='agenda_add' AND ((after_row->>'position')::int IS DISTINCT FROM position OR after_row->'completed' IS DISTINCT FROM 'false'::jsonb)) THEN RAISE EXCEPTION 'Created meeting item defaults unconfirmed.';END IF;
  IF after_row IS NULL OR after_row->>'id'IS DISTINCT FROM _record_id::text OR after_row->>'meeting_id'IS DISTINCT FROM _meeting_id::text OR NOT(after_row@>_patch) THEN RAISE EXCEPTION 'Meeting item save unconfirmed.';END IF;
  UPDATE public.meetings SET updated_at=updated_at WHERE id=_meeting_id RETURNING * INTO saved;
  IF saved.id IS NULL OR(to_jsonb(saved)-'updated_at')IS DISTINCT FROM(to_jsonb(prior)-'updated_at')THEN RAISE EXCEPTION 'Parent receipt unconfirmed.';END IF;
 END IF;
 IF saved.updated_at<=prior.updated_at THEN RAISE EXCEPTION 'Meeting revision unconfirmed.';END IF;
 RETURN jsonb_build_object('schema','meeting-write-v1','operation',_operation,'actor_id',actor,'student_id',_student_id,'meeting_id',_meeting_id,'expected_updated_at',_expected_updated_at,'meeting',to_jsonb(saved),'record',after_row);
END $$;
REVOKE ALL ON FUNCTION public.create_student_meeting(uuid,uuid,uuid,jsonb),public.resolve_student_meeting_creation(uuid,uuid,uuid),public.write_student_meeting(text,uuid,uuid,uuid,timestamptz,uuid,jsonb)FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_student_meeting(uuid,uuid,uuid,jsonb),public.resolve_student_meeting_creation(uuid,uuid,uuid),public.write_student_meeting(text,uuid,uuid,uuid,timestamptz,uuid,jsonb)TO authenticated;
COMMIT;
