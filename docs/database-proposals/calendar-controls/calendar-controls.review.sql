-- Review draft 28. Apply together with the calendar and preparation callers.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.calendar_create_receipts(
 request_id uuid PRIMARY KEY, actor_id uuid NOT NULL, student_id uuid, event_id uuid UNIQUE
);
ALTER TABLE public.calendar_create_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calendar_create_receipts FROM PUBLIC,anon,authenticated,service_role;
-- Keep existing visibility tiers. Ownership or a management role alone cannot expose a student's records.
ALTER POLICY calendar_events_select ON public.calendar_events USING (
 (student_id IS NULL OR public.can_access_student(auth.uid(),student_id))
 AND (owner_user_id=auth.uid() OR visibility='public_event'
 OR (visibility='platform_admin_only' AND public.has_audience(auth.uid(),'admin'))
 OR (visibility IN ('team','student_team','family_team') AND student_id IS NOT NULL)
 OR (visibility IN ('school_team','district_team','partner_only') AND public.is_org_member(auth.uid(),related_organization_id)))
);
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.calendar_events,public.meeting_prep_items FROM PUBLIC,anon,authenticated;
DO $$DECLARE t text; cols text;
BEGIN
 FOREACH t IN ARRAY ARRAY['calendar_events','meeting_prep_items'] LOOP
  SELECT string_agg(quote_ident(attname),',') INTO cols FROM pg_attribute WHERE attrelid=('public.'||t)::regclass AND attnum>0 AND NOT attisdropped;
  EXECUTE format('REVOKE INSERT (%s), UPDATE (%s) ON public.%I FROM PUBLIC,anon,authenticated',cols,cols,t);
 END LOOP;
END$$;

CREATE FUNCTION public.write_calendar_control(_actor uuid,_op text,_id uuid,_student uuid,_revision timestamptz,_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 prior public.calendar_events%ROWTYPE;
 candidate public.calendar_events%ROWTYPE;
 saved public.calendar_events%ROWTYPE;
 receipt public.calendar_create_receipts%ROWTYPE;
 prep public.meeting_prep_items%ROWTYPE;
 changed public.meeting_prep_items%ROWTYPE;
 parent public.meetings%ROWTYPE;
 new_parent public.meetings%ROWTYPE;
 envelope jsonb;
 allowed text[]:=ARRAY['title','detail','event_date','event_type','status','start_time','end_time','all_day','location','meeting_link','color_label'];
BEGIN
 IF _actor IS NULL OR _actor IS DISTINCT FROM auth.uid() OR _id IS NULL OR _op IS NULL OR _op NOT IN ('create','check','update','delete','prep')
 OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid calendar request.' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(_fields) IS DISTINCT FROM 'object' OR ((_op IN ('check','create')) IS DISTINCT FROM (_revision IS NULL))
 THEN RAISE EXCEPTION 'Invalid input.' USING ERRCODE='22023'; END IF;
 envelope:=jsonb_build_object('schema','calendar-control-v1','operation',_op,'actor_id',_actor,'student_id',_student,'id',_id,'revision',_revision);
 IF _op IN ('create','check') THEN PERFORM pg_advisory_xact_lock(824626,hashtext(_id::text)); END IF;
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(_actor::text));
 IF _student IS NOT NULL THEN PERFORM public.lock_internal_document_producer_authority(_actor,_student); END IF;
 IF _op='check' THEN
  SELECT * INTO receipt FROM public.calendar_create_receipts WHERE request_id=_id;
  IF NOT FOUND THEN
   INSERT INTO public.calendar_create_receipts(request_id,actor_id,student_id) VALUES(_id,_actor,_student) RETURNING * INTO receipt;
   IF receipt.event_id IS NOT NULL THEN RAISE EXCEPTION 'Invalid cancellation.'; END IF;
  END IF;
  IF receipt.request_id IS DISTINCT FROM _id OR receipt.actor_id IS DISTINCT FROM _actor OR receipt.student_id IS DISTINCT FROM _student THEN RAISE EXCEPTION 'Unavailable request.' USING ERRCODE='42501'; END IF;
  RETURN envelope||jsonb_build_object('state',CASE WHEN receipt.event_id IS NULL THEN 'cancelled'
   WHEN EXISTS(SELECT FROM public.calendar_events WHERE id=receipt.event_id AND owner_user_id=_actor AND student_id IS NOT DISTINCT FROM _student) THEN 'saved' ELSE 'removed' END);
 END IF;
 IF _op='prep' THEN
  IF _student IS NULL OR jsonb_typeof(_fields->'completed') IS DISTINCT FROM 'boolean' OR _fields-ARRAY['completed','meeting_id']<>'{}' THEN RAISE EXCEPTION 'Invalid preparation.'; END IF;
  SELECT * INTO parent FROM public.meetings WHERE id=(_fields->>'meeting_id')::uuid AND student_id=_student AND status='upcoming' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meeting unavailable.'; END IF;
  SELECT * INTO prep FROM public.meeting_prep_items WHERE id=_id AND meeting_id=parent.id AND student_id=_student AND updated_at=_revision FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Preparation changed.' USING ERRCODE='40001'; END IF;
  UPDATE public.meeting_prep_items SET completed=(_fields->>'completed')::boolean WHERE id=_id RETURNING * INTO changed;
  IF (to_jsonb(changed)-'updated_at') IS DISTINCT FROM ((to_jsonb(prep)-'updated_at')||_fields) OR changed.updated_at IS NULL OR changed.updated_at<=_revision THEN RAISE EXCEPTION 'Preparation unconfirmed.'; END IF;
  UPDATE public.meetings SET updated_at=clock_timestamp() WHERE id=parent.id RETURNING * INTO new_parent;
  IF (to_jsonb(new_parent)-'updated_at') IS DISTINCT FROM (to_jsonb(parent)-'updated_at') OR new_parent.updated_at<=parent.updated_at THEN RAISE EXCEPTION 'Meeting unconfirmed.'; END IF;
  RETURN envelope||jsonb_build_object('row',jsonb_build_object('id',changed.id,'meeting_id',changed.meeting_id,'student_id',changed.student_id,'completed',changed.completed,'updated_at',changed.updated_at));
 END IF;
 IF _op='create' THEN
  IF EXISTS(SELECT FROM public.calendar_create_receipts WHERE request_id=_id) THEN RAISE EXCEPTION 'Request already resolved.' USING ERRCODE='40001'; END IF;
  allowed:=allowed||ARRAY['visibility','related_organization_id','related_pathway_report_id','related_action_item_id','related_meeting_id','timezone','reminder_settings'];
  prior.id:=gen_random_uuid(); prior.owner_user_id:=_actor; prior.student_id:=_student;
  prior.is_demo:=false; prior.source_type:='manual'; prior.audience_roles:='{}'; prior.reminder_settings:='[]';
 ELSE
  SELECT * INTO prior FROM public.calendar_events WHERE id=_id AND owner_user_id=_actor AND student_id IS NOT DISTINCT FROM _student AND updated_at=_revision FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event changed or unavailable.' USING ERRCODE='40001'; END IF;
 END IF;
 IF EXISTS(SELECT FROM jsonb_object_keys(_fields) k WHERE NOT(k=ANY(allowed))) OR (_op='delete') IS DISTINCT FROM (_fields='{}'::jsonb)
 OR EXISTS(SELECT FROM jsonb_each(_fields) e WHERE jsonb_typeof(value) NOT IN ('string','null') AND key NOT IN ('all_day','reminder_settings'))
 OR (_fields?'all_day' AND jsonb_typeof(_fields->'all_day')<>'boolean') THEN RAISE EXCEPTION 'Invalid calendar fields.'; END IF;
 candidate:=jsonb_populate_record(prior,_fields);
 IF candidate.related_organization_id IS NOT NULL THEN
  PERFORM 1 FROM public.organization_memberships WHERE organization_id=candidate.related_organization_id AND user_id=_actor AND status='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organization unavailable.' USING ERRCODE='42501'; END IF;
 END IF;
 IF candidate.visibility IN ('platform_admin_only','public_event') AND (public.has_audience(_actor,'admin') IS NOT TRUE OR _student IS NOT NULL) THEN RAISE EXCEPTION 'Restricted visibility.' USING ERRCODE='42501'; END IF;
 IF candidate.related_pathway_report_id IS NOT NULL THEN
  PERFORM 1 FROM public.pathway_reports WHERE id=candidate.related_pathway_report_id AND student_id=_student FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report unavailable.'; END IF;
 END IF;
 IF candidate.related_action_item_id IS NOT NULL THEN
  PERFORM 1 FROM public.action_items WHERE id=candidate.related_action_item_id AND student_id=_student FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Action unavailable.'; END IF;
 END IF;
 IF candidate.related_meeting_id IS NOT NULL THEN
  PERFORM 1 FROM public.meetings WHERE id=candidate.related_meeting_id AND student_id=_student FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meeting unavailable.'; END IF;
 END IF;
 IF _op='delete' THEN
  DELETE FROM public.calendar_events WHERE id=_id RETURNING * INTO saved;
  IF saved IS DISTINCT FROM prior OR EXISTS(SELECT FROM public.calendar_events WHERE id=_id) THEN RAISE EXCEPTION 'Deletion unconfirmed.'; END IF;
 ELSE
  IF coalesce(length(btrim(candidate.title)),0) NOT BETWEEN 1 AND 200 OR length(candidate.detail)>2000 OR length(candidate.timezone)>64 OR length(candidate.location)>300 OR length(candidate.color_label)>40 OR length(candidate.meeting_link)>500 OR candidate.meeting_link !~* '^https?://[^[:space:]]+$'
  OR (_fields?'event_type' AND candidate.event_type NOT IN ('PPT / IEP Meeting','Transition Meeting','Family Check-In','Student Task','Educator Task','School Team Meeting','District Implementation Date','Partner Opportunity Deadline','Program Date','Document Due Date','Pathway Report Review','Action Item Due','Resource Follow-Up','Partner Outreach Follow-Up','Demo Request','Contact Follow-Up','Waitlist Follow-Up','Training / Workshop','System Reminder','Other'))
  OR (_fields?'reminder_settings' AND (jsonb_typeof(candidate.reminder_settings) IS DISTINCT FROM 'array' OR jsonb_array_length(candidate.reminder_settings)>8 OR EXISTS(SELECT FROM jsonb_array_elements(candidate.reminder_settings) x WHERE jsonb_typeof(x)<>'string' OR length(x#>>'{}')>40)))
  THEN RAISE EXCEPTION 'Invalid event.'; END IF;
  IF _op='create' THEN
   INSERT INTO public.calendar_events(id,owner_user_id,student_id,title,detail,event_date,visibility,event_type,status,related_organization_id,related_pathway_report_id,related_action_item_id,related_meeting_id,start_time,end_time,all_day,timezone,location,meeting_link,color_label,reminder_settings,source_type)
   VALUES(candidate.id,_actor,_student,candidate.title,candidate.detail,candidate.event_date,candidate.visibility,candidate.event_type,candidate.status,candidate.related_organization_id,candidate.related_pathway_report_id,candidate.related_action_item_id,candidate.related_meeting_id,candidate.start_time,candidate.end_time,candidate.all_day,candidate.timezone,candidate.location,candidate.meeting_link,candidate.color_label,candidate.reminder_settings,'manual') RETURNING * INTO saved;
   INSERT INTO public.calendar_create_receipts VALUES(_id,_actor,_student,candidate.id) RETURNING * INTO receipt;
   IF receipt.request_id IS DISTINCT FROM _id OR receipt.actor_id IS DISTINCT FROM _actor OR receipt.student_id IS DISTINCT FROM _student OR receipt.event_id IS DISTINCT FROM candidate.id THEN RAISE EXCEPTION 'Receipt unconfirmed.'; END IF;
  ELSE
   UPDATE public.calendar_events SET title=candidate.title,detail=candidate.detail,event_date=candidate.event_date,event_type=candidate.event_type,status=candidate.status,start_time=candidate.start_time,end_time=candidate.end_time,all_day=candidate.all_day,location=candidate.location,meeting_link=candidate.meeting_link,color_label=candidate.color_label WHERE id=_id RETURNING * INTO saved;
  END IF;
  IF saved.updated_at IS NULL OR saved.updated_at<=_revision OR (to_jsonb(saved)-ARRAY['updated_at','created_at']) IS DISTINCT FROM (to_jsonb(candidate)-ARRAY['updated_at','created_at']) THEN RAISE EXCEPTION 'Calendar change unconfirmed.'; END IF;
 END IF;
 RETURN envelope||jsonb_build_object('row',to_jsonb(saved));
END$$;
REVOKE ALL ON FUNCTION public.write_calendar_control(uuid,text,uuid,uuid,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.write_calendar_control(uuid,text,uuid,uuid,timestamptz,jsonb) TO authenticated;
COMMIT;
