-- Separate review draft 27. Not a canonical migration or hosted authorization.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$BEGIN IF to_regprocedure('public.resolve_extracted_goal_batch(uuid,uuid,uuid)')IS NULL THEN RAISE EXCEPTION 'Full draft26 sequence required.';END IF;END$$;
CREATE TABLE public.recommendation_save_receipts(request_id uuid PRIMARY KEY,actor_id uuid NOT NULL,student_id uuid NOT NULL,kind text NOT NULL CHECK(kind IN('calendar','prep')),state text NOT NULL CHECK(state IN('pending','committed','cancelled')),meeting_id uuid);
ALTER TABLE public.recommendation_save_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recommendation_save_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.save_recommendation_followup(_actor uuid,_student uuid,_request uuid,_kind text,_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE expected jsonb;saved jsonb;detail text;title text;event_date date;meeting public.meetings%ROWTYPE;updated public.meetings%ROWTYPE;receipt public.recommendation_save_receipts%ROWTYPE;
BEGIN
 IF _actor IS NULL OR _actor IS DISTINCT FROM auth.uid()OR _student IS NULL OR _request IS NULL OR _kind IS NULL OR _kind NOT IN('calendar','prep')OR current_setting('transaction_isolation')<>'read committed'THEN RAISE EXCEPTION 'Invalid recommendation request.' USING ERRCODE='42501';END IF;
 IF _input IS NULL OR jsonb_typeof(_input)<>'object'THEN RAISE EXCEPTION 'Invalid recommendation.' USING ERRCODE='22023';END IF;
 IF EXISTS(SELECT FROM jsonb_object_keys(_input)k WHERE k NOT IN('source_kind','source_id','title','context_note','next_step','related_goal_area','event_date'))OR EXISTS(SELECT FROM jsonb_each(_input)e WHERE jsonb_typeof(value)NOT IN('string','null'))OR coalesce(_input->>'source_kind','')NOT IN('resource','partner')OR coalesce(length(btrim(_input->>'source_id')),0)NOT BETWEEN 1 AND 200 OR coalesce(length(btrim(_input->>'title')),0)NOT BETWEEN 1 AND 200 OR length(_input->>'context_note')>2000 OR length(_input->>'next_step')>500 OR length(_input->>'related_goal_area')>80 THEN RAISE EXCEPTION 'Invalid recommendation fields.' USING ERRCODE='22023';END IF;
 IF _kind='calendar'THEN
  IF _input->>'event_date'IS NULL OR (_input->>'event_date')!~'^\d{4}-\d{2}-\d{2}$'THEN RAISE EXCEPTION 'Invalid reminder date.' USING ERRCODE='22023';END IF;
  event_date:=(_input->>'event_date')::date;
 ELSIF _input?'event_date'THEN RAISE EXCEPTION 'Unexpected meeting date.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(824625,hashtext(_request::text));
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(_actor::text));
 PERFORM public.lock_internal_document_producer_authority(_actor,_student);
 IF EXISTS(SELECT FROM public.recommendation_save_receipts WHERE request_id=_request)THEN RAISE EXCEPTION 'Check the earlier recommendation save.' USING ERRCODE='40001';END IF;
 INSERT INTO public.recommendation_save_receipts(request_id,actor_id,student_id,kind,state)VALUES(_request,_actor,_student,_kind,'pending')RETURNING * INTO receipt;
 IF receipt.request_id IS DISTINCT FROM _request OR receipt.actor_id IS DISTINCT FROM _actor OR receipt.student_id IS DISTINCT FROM _student OR receipt.kind IS DISTINCT FROM _kind OR receipt.state IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Recommendation identity unconfirmed.';END IF;
 IF _kind='calendar'THEN
  title:=CASE WHEN _input->>'source_kind'='resource'THEN 'Review: 'ELSE 'Follow up: 'END||btrim(_input->>'title');
  detail:=concat_ws(E'\n\n',CASE WHEN _input->>'source_kind'='resource'THEN 'Follow-up reminder from a recommended resource.'ELSE 'Follow-up reminder from a recommended partner.'END,CASE WHEN nullif(btrim(_input->>'next_step'),'')IS NOT NULL THEN 'Next step: '||btrim(_input->>'next_step')END,nullif(btrim(_input->>'context_note'),''));
  expected:=jsonb_build_object('id',_request,'owner_user_id',_actor,'student_id',_student,'title',title,'detail',detail,'event_date',event_date,'visibility','private','event_type',CASE WHEN _input->>'source_kind'='resource'THEN 'Resource Follow-Up'ELSE 'Partner Outreach Follow-Up'END,'status','scheduled','all_day',true,'source_type','manual','reminder_settings','[]'::jsonb);
  INSERT INTO public.calendar_events(id,owner_user_id,student_id,title,detail,event_date,visibility,event_type,status,all_day,source_type,reminder_settings)VALUES(_request,_actor,_student,title,detail,event_date,'private',expected->>'event_type','scheduled',true,'manual','[]')RETURNING to_jsonb(calendar_events.*)INTO saved;
 ELSE
  SELECT * INTO meeting FROM public.meetings WHERE student_id=_student AND status='upcoming'AND scheduled_at>=clock_timestamp() ORDER BY scheduled_at,id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
   UPDATE public.recommendation_save_receipts SET state='cancelled'WHERE request_id=_request RETURNING * INTO receipt;
   IF receipt.request_id IS DISTINCT FROM _request OR receipt.actor_id IS DISTINCT FROM _actor OR receipt.student_id IS DISTINCT FROM _student OR receipt.kind IS DISTINCT FROM _kind OR receipt.state IS DISTINCT FROM 'cancelled'THEN RAISE EXCEPTION 'No-meeting outcome unconfirmed.';END IF;
   RETURN jsonb_build_object('schema','recommendation-save-v1','actor_id',_actor,'student_id',_student,'request_id',_request,'kind',_kind,'state','cancelled','row',NULL);
  END IF;
  detail:=concat_ws(E'\n\n',CASE WHEN _input->>'source_kind'='resource'THEN 'Discuss this recommended resource: 'ELSE 'Discuss this potential partner: 'END||btrim(_input->>'title'),CASE WHEN nullif(btrim(_input->>'next_step'),'')IS NOT NULL THEN 'Suggested next step: '||btrim(_input->>'next_step')END,nullif(btrim(_input->>'context_note'),''));
  expected:=jsonb_build_object('id',_request,'meeting_id',meeting.id,'student_id',_student,'category','follow_up','content',detail);
  INSERT INTO public.meeting_prep_items(id,meeting_id,student_id,category,content)VALUES(_request,meeting.id,_student,'follow_up',detail)RETURNING to_jsonb(meeting_prep_items.*)INTO saved;
  UPDATE public.meetings SET updated_at=clock_timestamp()WHERE id=meeting.id RETURNING * INTO updated;
  IF updated.id IS DISTINCT FROM meeting.id OR updated.updated_at<=meeting.updated_at OR (to_jsonb(updated)-'updated_at')IS DISTINCT FROM(to_jsonb(meeting)-'updated_at')THEN RAISE EXCEPTION 'Meeting revision unconfirmed.';END IF;
 END IF;
 IF saved IS NULL OR NOT(saved@>expected)THEN RAISE EXCEPTION 'Recommendation save unconfirmed.';END IF;
 UPDATE public.recommendation_save_receipts SET state='committed',meeting_id=meeting.id WHERE request_id=_request RETURNING * INTO receipt;
 IF receipt.request_id IS DISTINCT FROM _request OR receipt.actor_id IS DISTINCT FROM _actor OR receipt.student_id IS DISTINCT FROM _student OR receipt.kind IS DISTINCT FROM _kind OR receipt.state IS DISTINCT FROM 'committed'OR receipt.meeting_id IS DISTINCT FROM meeting.id THEN RAISE EXCEPTION 'Recommendation receipt unconfirmed.';END IF;
 RETURN jsonb_build_object('schema','recommendation-save-v1','actor_id',_actor,'student_id',_student,'request_id',_request,'kind',_kind,'state','committed','row',saved);
END$$;
CREATE FUNCTION public.resolve_recommendation_followup(_actor uuid,_student uuid,_request uuid,_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE receipt public.recommendation_save_receipts%ROWTYPE;remaining boolean;
BEGIN
 IF _actor IS NULL OR _actor IS DISTINCT FROM auth.uid()OR _student IS NULL OR _request IS NULL OR _kind IS NULL OR _kind NOT IN('calendar','prep')OR current_setting('transaction_isolation')<>'read committed'THEN RAISE EXCEPTION 'Invalid recommendation recovery.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(824625,hashtext(_request::text));PERFORM pg_advisory_xact_lock_shared(824602,hashtext(_actor::text));PERFORM public.lock_internal_document_producer_authority(_actor,_student);
 SELECT * INTO receipt FROM public.recommendation_save_receipts WHERE request_id=_request;
 IF NOT FOUND THEN INSERT INTO public.recommendation_save_receipts(request_id,actor_id,student_id,kind,state)VALUES(_request,_actor,_student,_kind,'cancelled')RETURNING * INTO receipt;END IF;
 IF receipt.request_id IS DISTINCT FROM _request OR receipt.actor_id IS DISTINCT FROM _actor OR receipt.student_id IS DISTINCT FROM _student OR receipt.kind IS DISTINCT FROM _kind OR receipt.state NOT IN('committed','cancelled')THEN RAISE EXCEPTION 'Recommendation outcome unavailable.' USING ERRCODE='42501';END IF;
 IF _kind='calendar'THEN SELECT EXISTS(SELECT FROM public.calendar_events WHERE id=_request AND student_id=_student AND owner_user_id=_actor)INTO remaining;
 ELSE SELECT EXISTS(SELECT FROM public.meeting_prep_items WHERE id=_request AND student_id=_student AND meeting_id=receipt.meeting_id)INTO remaining;END IF;
 RETURN jsonb_build_object('schema','recommendation-outcome-v1','actor_id',_actor,'student_id',_student,'request_id',_request,'kind',_kind,'state',receipt.state,'remaining',remaining);
END$$;
REVOKE ALL ON FUNCTION public.save_recommendation_followup(uuid,uuid,uuid,text,jsonb),public.resolve_recommendation_followup(uuid,uuid,uuid,text)FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_recommendation_followup(uuid,uuid,uuid,text,jsonb),public.resolve_recommendation_followup(uuid,uuid,uuid,text)TO authenticated;
COMMIT;
