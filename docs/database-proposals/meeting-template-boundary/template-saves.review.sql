-- Separate review draft 24. No hosted authorization.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$BEGIN
 IF to_regprocedure('public.write_student_meeting(text,uuid,uuid,uuid,timestamptz,uuid,jsonb)')IS NULL THEN RAISE EXCEPTION 'Reviewed normal meeting boundary required.';END IF;
END $$;
CREATE TABLE public.template_creation_receipts(request_id uuid PRIMARY KEY,actor_id uuid NOT NULL,state text NOT NULL CHECK(state IN('committed','cancelled')));
ALTER TABLE public.template_creation_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.template_creation_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_template_revision BEFORE UPDATE ON public.meeting_templates FOR EACH ROW EXECUTE FUNCTION public.advance_meeting_revision();
CREATE FUNCTION public.write_meeting_template(_operation text,_actor uuid,_template_id uuid,_expected_updated_at timestamptz,_item_id uuid,_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid();prior public.meeting_templates%ROWTYPE;saved public.meeting_templates%ROWTYPE;candidate public.meeting_templates%ROWTYPE;before_row jsonb;after_row jsonb;allowed text[];pos integer;admin boolean;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _actor OR _template_id IS NULL OR _patch IS NULL OR jsonb_typeof(_patch)<>'object' OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid template request.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(actor::text));
 admin:=public.has_role(actor,'admin');
 IF public.is_partner_only(actor)THEN RAISE EXCEPTION 'Template access unavailable.' USING ERRCODE='42501';END IF;
 allowed:=CASE WHEN _operation IN('create','meta')THEN ARRAY['name','description','kind','recommended_band','is_shared']WHEN _operation IN('item_add','item_edit')THEN ARRAY['title','notes','links_to','compliance_key','position']WHEN _operation IN('delete','item_delete')THEN ARRAY[]::text[] END;
 IF allowed IS NULL OR EXISTS(SELECT FROM jsonb_object_keys(_patch)k WHERE NOT(k=ANY(allowed))) OR EXISTS(SELECT FROM jsonb_each(_patch)e WHERE jsonb_typeof(value)NOT IN('string','null')AND NOT(e.key='is_shared'AND jsonb_typeof(value)='boolean')AND NOT(e.key='position'AND jsonb_typeof(value)='number'))THEN RAISE EXCEPTION 'Invalid template fields.' USING ERRCODE='22023';END IF;
 IF (_patch?'name'AND coalesce(length(btrim(_patch->>'name')),0)NOT BETWEEN 1 AND 120)OR length(_patch->>'description')>2000 OR(_patch?'kind'AND coalesce(length(_patch->>'kind'),0)NOT BETWEEN 1 AND 40)OR length(_patch->>'recommended_band')>40 OR(_patch?'is_shared'AND jsonb_typeof(_patch->'is_shared')<>'boolean')OR(_patch?'title'AND coalesce(length(btrim(_patch->>'title')),0)NOT BETWEEN 1 AND 240)OR length(_patch->>'notes')>2000 OR(_patch?'links_to'AND coalesce(_patch->>'links_to','')NOT IN('custom','goal','compliance'))OR length(_patch->>'compliance_key')>80 OR(_patch?'position'AND((_patch->>'position')!~'^[0-9]+$'OR(_patch->>'position')::numeric>500)) THEN RAISE EXCEPTION 'Invalid template values.' USING ERRCODE='22023';END IF;
 IF _operation='create' THEN
  IF NOT(admin OR EXISTS(SELECT FROM public.user_roles WHERE user_id=actor AND role::text IN('educator','case_manager')))THEN RAISE EXCEPTION 'Only educators or owners can create templates.' USING ERRCODE='42501';END IF;
  IF NOT(_patch?'name')OR _expected_updated_at IS NOT NULL OR _item_id IS NOT NULL THEN RAISE EXCEPTION 'Invalid creation intent.' USING ERRCODE='22023';END IF;
  PERFORM pg_advisory_xact_lock(824622,hashtext(_template_id::text));
  IF EXISTS(SELECT FROM public.template_creation_receipts WHERE request_id=_template_id)THEN RAISE EXCEPTION 'Template request already resolved.' USING ERRCODE='40001';END IF;
  INSERT INTO public.meeting_templates(id,created_by,name,description,kind,recommended_band,is_shared)VALUES(_template_id,actor,_patch->>'name',_patch->>'description',coalesce(_patch->>'kind','PPT'),_patch->>'recommended_band',coalesce((_patch->>'is_shared')::boolean,true))RETURNING * INTO saved;
  IF saved.id IS DISTINCT FROM _template_id OR saved.created_by IS DISTINCT FROM actor OR NOT(to_jsonb(saved)@>_patch)THEN RAISE EXCEPTION 'Template creation unconfirmed.';END IF;
  INSERT INTO public.template_creation_receipts VALUES(_template_id,actor,'committed');
 ELSE
  SELECT * INTO prior FROM public.meeting_templates WHERE id=_template_id FOR UPDATE;
  IF NOT FOUND OR NOT(admin OR prior.created_by=actor)THEN RAISE EXCEPTION 'Template editing unavailable.' USING ERRCODE='42501';END IF;
  IF _expected_updated_at IS NULL OR prior.updated_at IS DISTINCT FROM _expected_updated_at THEN RAISE EXCEPTION 'Template changed; reload before saving.' USING ERRCODE='40001';END IF;
  IF _operation='delete' THEN
   IF EXISTS(SELECT FROM public.meeting_agenda_items WHERE template_id=_template_id)THEN RAISE EXCEPTION 'This template is referenced by saved meetings and must be retained.' USING ERRCODE='23503';END IF;
   DELETE FROM public.meeting_templates WHERE id=_template_id RETURNING * INTO saved;
   IF to_jsonb(saved)IS DISTINCT FROM to_jsonb(prior)THEN RAISE EXCEPTION 'Template deletion unconfirmed.';END IF;
  ELSIF _operation='meta' THEN
   IF _patch='{}'THEN RAISE EXCEPTION 'No fields provided.';END IF;
   candidate:=jsonb_populate_record(prior,_patch);
   UPDATE public.meeting_templates SET name=candidate.name,description=candidate.description,kind=candidate.kind,recommended_band=candidate.recommended_band,is_shared=candidate.is_shared WHERE id=_template_id RETURNING * INTO saved;
   IF(to_jsonb(saved)-'updated_at')IS DISTINCT FROM(to_jsonb(candidate)-'updated_at')THEN RAISE EXCEPTION 'Template save unconfirmed.';END IF;
  ELSE
   IF _item_id IS NULL THEN RAISE EXCEPTION 'Item identity required.';END IF;
   IF _operation='item_add' THEN
    IF NOT(_patch?'title')THEN RAISE EXCEPTION 'Item title required.';END IF;
    SELECT coalesce(max(position),-1)+1 INTO pos FROM public.meeting_template_items WHERE template_id=_template_id;
    INSERT INTO public.meeting_template_items(id,template_id,title,notes,links_to,compliance_key,position)VALUES(_item_id,_template_id,_patch->>'title',_patch->>'notes',coalesce(_patch->>'links_to','custom'),_patch->>'compliance_key',coalesce((_patch->>'position')::int,pos))RETURNING to_jsonb(meeting_template_items.*)INTO after_row;
   ELSE
    SELECT to_jsonb(i)INTO before_row FROM public.meeting_template_items i WHERE id=_item_id AND template_id=_template_id FOR UPDATE;
    IF before_row IS NULL THEN RAISE EXCEPTION 'Template item changed.' USING ERRCODE='40001';END IF;
    IF _operation='item_delete' THEN DELETE FROM public.meeting_template_items WHERE id=_item_id AND template_id=_template_id RETURNING to_jsonb(meeting_template_items.*)INTO after_row;
    ELSE UPDATE public.meeting_template_items SET title=CASE WHEN _patch?'title'THEN _patch->>'title'ELSE title END,notes=CASE WHEN _patch?'notes'THEN _patch->>'notes'ELSE notes END,links_to=CASE WHEN _patch?'links_to'THEN _patch->>'links_to'ELSE links_to END,compliance_key=CASE WHEN _patch?'compliance_key'THEN _patch->>'compliance_key'ELSE compliance_key END,position=CASE WHEN _patch?'position'THEN(_patch->>'position')::int ELSE position END WHERE id=_item_id AND template_id=_template_id RETURNING to_jsonb(meeting_template_items.*)INTO after_row;END IF;
    IF after_row IS DISTINCT FROM(before_row||_patch)THEN RAISE EXCEPTION 'Template item change unconfirmed.';END IF;
   END IF;
   IF after_row IS NULL OR after_row->>'id'IS DISTINCT FROM _item_id::text OR after_row->>'template_id'IS DISTINCT FROM _template_id::text OR NOT(after_row@>_patch)THEN RAISE EXCEPTION 'Template item unconfirmed.';END IF;
   UPDATE public.meeting_templates SET updated_at=updated_at WHERE id=_template_id RETURNING * INTO saved;
   IF(to_jsonb(saved)-'updated_at')IS DISTINCT FROM(to_jsonb(prior)-'updated_at')THEN RAISE EXCEPTION 'Template parent unconfirmed.';END IF;
  END IF;
  IF saved.id IS NULL OR(_operation<>'delete'AND saved.updated_at<=prior.updated_at)THEN RAISE EXCEPTION 'Template revision unconfirmed.';END IF;
 END IF;
 RETURN jsonb_build_object('schema','template-write-v1','operation',_operation,'actor_id',actor,'template_id',_template_id,'expected_updated_at',_expected_updated_at,'template',to_jsonb(saved),'item',after_row);
END $$;
CREATE FUNCTION public.resolve_template_creation(_actor uuid,_request_id uuid)RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid();receipt public.template_creation_receipts%ROWTYPE;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _actor OR _request_id IS NULL OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid recovery intent.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(actor::text));
 IF NOT(public.has_role(actor,'admin')OR EXISTS(SELECT FROM public.user_roles WHERE user_id=actor AND role::text IN('educator','case_manager')))OR public.is_partner_only(actor)THEN RAISE EXCEPTION 'Template access unavailable.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(824622,hashtext(_request_id::text));
 SELECT * INTO receipt FROM public.template_creation_receipts WHERE request_id=_request_id;
 IF NOT FOUND THEN
  IF EXISTS(SELECT FROM public.meeting_templates WHERE id=_request_id)THEN RAISE EXCEPTION 'Untracked template needs review.';END IF;
  INSERT INTO public.template_creation_receipts VALUES(_request_id,actor,'cancelled')RETURNING * INTO receipt;
 END IF;
 IF receipt.actor_id IS DISTINCT FROM actor THEN RAISE EXCEPTION 'Template recovery unavailable.' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('schema','template-create-outcome-v1','actor_id',actor,'request_id',_request_id,'state',receipt.state);
END $$;
CREATE FUNCTION public.apply_student_meeting_template(_actor uuid,_student_id uuid,_meeting_id uuid,_expected_updated_at timestamptz,_template_id uuid,_template_updated_at timestamptz,_include_goals boolean,_include_compliance boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid();m public.meetings%ROWTYPE;t public.meeting_templates%ROWTYPE;s public.students%ROWTYPE;saved public.meetings%ROWTYPE;item record;g record;expected jsonb;actual jsonb;rows jsonb:='[]';pos integer;goals_added integer:=0;compliance_added integer:=0;age_years integer;c record;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _actor OR _student_id IS NULL OR _meeting_id IS NULL OR _template_id IS NULL OR _expected_updated_at IS NULL OR _template_updated_at IS NULL OR _include_goals IS NULL OR _include_compliance IS NULL OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid template application intent.' USING ERRCODE='42501';END IF;
 PERFORM public.lock_internal_document_producer_authority(actor,_student_id);
 SELECT * INTO m FROM public.meetings WHERE id=_meeting_id AND student_id=_student_id FOR UPDATE;
 IF NOT FOUND OR m.updated_at IS DISTINCT FROM _expected_updated_at OR m.status<>'upcoming' THEN RAISE EXCEPTION 'Meeting changed; reload before applying.' USING ERRCODE='40001';END IF;
 SELECT * INTO t FROM public.meeting_templates WHERE id=_template_id FOR SHARE;
 IF NOT FOUND OR NOT(t.is_shared OR t.created_by=actor OR public.has_role(actor,'admin'))THEN RAISE EXCEPTION 'Template unavailable.' USING ERRCODE='42501';END IF;
 IF t.updated_at IS DISTINCT FROM _template_updated_at THEN RAISE EXCEPTION 'Template changed; reload before applying.' USING ERRCODE='40001';END IF;
 SELECT coalesce(max(position),-1)+1 INTO pos FROM public.meeting_agenda_items WHERE meeting_id=_meeting_id;
 FOR item IN SELECT * FROM public.meeting_template_items WHERE template_id=_template_id ORDER BY position,id FOR SHARE LOOP
  rows:=rows||jsonb_build_array(jsonb_build_object('title',item.title,'notes',item.notes,'linked_goal_id',NULL,'linked_compliance_key',CASE WHEN item.links_to='compliance'THEN item.compliance_key ELSE NULL END));
 END LOOP;
 IF _include_goals THEN
  FOR g IN SELECT * FROM public.goals WHERE student_id=_student_id AND status<>'met' ORDER BY target_date ASC NULLS LAST,id FOR SHARE LOOP
   rows:=rows||jsonb_build_array(jsonb_build_object('title','Goal review: '||g.title,'notes',CASE WHEN g.target_date IS NULL THEN NULL ELSE 'Target date '||g.target_date::text END,'linked_goal_id',g.id,'linked_compliance_key',NULL));goals_added:=goals_added+1;
  END LOOP;
 END IF;
 IF _include_compliance THEN
  SELECT * INTO s FROM public.students WHERE id=_student_id FOR SHARE;
  age_years:=extract(year FROM age(current_date,s.date_of_birth));
  FOR c IN SELECT * FROM(VALUES
  (age_years>=13 AND age_years<14,'ct_age_14_planning','Confirm transition planning is in the next IEP (CT age 14)','Connecticut requires transition planning in the first IEP in effect when the student turns 14.'),
  (age_years>=17 AND age_years<18,'ct_age_17_notice','Document written notice of transfer of rights at age 18','Provide written notice to student and parent at least one year before age 18.'),
  (age_years>=18,'ct_age_18_decision_making','Confirm adult decision-making arrangement','Document supported decision-making, POA, or guardianship status. Rights have transferred to the student.'),
  (s.grade_band ~* 'exit|post[-\s]?secondary|22','ct_exit_summary','Prepare Summary of Performance and adult-service handoff','Wrap up agency connections, postsecondary plan, and documentation the student will need after exit.')
  )x(include,key,title,notes)WHERE include LOOP
   rows:=rows||jsonb_build_array(jsonb_build_object('title',c.title,'notes',c.notes,'linked_goal_id',NULL,'linked_compliance_key',c.key));compliance_added:=compliance_added+1;
  END LOOP;
 END IF;
 FOR expected IN SELECT value FROM jsonb_array_elements(rows)LOOP
  expected:=expected||jsonb_build_object('meeting_id',_meeting_id,'template_id',_template_id,'position',pos,'completed',false);
  INSERT INTO public.meeting_agenda_items(meeting_id,template_id,position,title,notes,linked_goal_id,linked_compliance_key)VALUES(_meeting_id,_template_id,pos,expected->>'title',expected->>'notes',(expected->>'linked_goal_id')::uuid,expected->>'linked_compliance_key')RETURNING to_jsonb(meeting_agenda_items.*)INTO actual;
  IF actual IS NULL OR NOT(actual@>expected)THEN RAISE EXCEPTION 'Template application unconfirmed.';END IF;pos:=pos+1;
 END LOOP;
 UPDATE public.meetings SET updated_at=updated_at WHERE id=_meeting_id RETURNING * INTO saved;
 IF saved.id IS NULL OR saved.updated_at<=m.updated_at OR(to_jsonb(saved)-'updated_at')IS DISTINCT FROM(to_jsonb(m)-'updated_at')THEN RAISE EXCEPTION 'Meeting revision unconfirmed.';END IF;
 RETURN jsonb_build_object('schema','template-apply-v1','actor_id',actor,'student_id',_student_id,'meeting_id',_meeting_id,'template_id',_template_id,'template_updated_at',t.updated_at,'expected_updated_at',_expected_updated_at,'meeting',to_jsonb(saved),'inserted',jsonb_array_length(rows),'goalsAdded',goals_added,'complianceAdded',compliance_added);
END $$;
REVOKE ALL ON FUNCTION public.write_meeting_template(text,uuid,uuid,timestamptz,uuid,jsonb),public.resolve_template_creation(uuid,uuid),public.apply_student_meeting_template(uuid,uuid,uuid,timestamptz,uuid,timestamptz,boolean,boolean)FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.write_meeting_template(text,uuid,uuid,timestamptz,uuid,jsonb),public.resolve_template_creation(uuid,uuid),public.apply_student_meeting_template(uuid,uuid,uuid,timestamptz,uuid,timestamptz,boolean,boolean)TO authenticated;
-- Remaining application mutations now use the reviewed RPCs. No raw client/service bypass.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.meetings,public.meeting_agenda_items,public.meeting_questions,public.meeting_action_items,public.meeting_templates,public.meeting_template_items FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
