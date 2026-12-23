-- Separate review draft 25; no canonical migration or hosted authorization.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF to_regprocedure('public.update_student_action_atomic(uuid,uuid,uuid,timestamptz,jsonb)') IS NULL
 OR to_regprocedure('public.resolve_template_creation(uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'Reviewed task and full meeting/template baseline required.';END IF;
END $$;
ALTER TABLE public.channel_actions ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();
CREATE TRIGGER zz_channel_action_revision BEFORE UPDATE ON public.channel_actions FOR EACH ROW EXECUTE FUNCTION public.advance_meeting_revision();
CREATE TABLE public.channel_record_requests(request_id uuid PRIMARY KEY,actor_id uuid NOT NULL,channel_id uuid NOT NULL,message_id uuid NOT NULL,state text NOT NULL CHECK(state IN('pending','committed','cancelled')));
CREATE TABLE public.channel_record_mirrors(record_id uuid PRIMARY KEY,student_id uuid NOT NULL,task_id uuid UNIQUE,calendar_id uuid UNIQUE);
ALTER TABLE public.channel_record_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_record_mirrors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.channel_record_requests,public.channel_record_mirrors FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.lock_channel_record_context(_actor uuid,_channel uuid,_student uuid)
RETURNS public.channels LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE ch public.channels%ROWTYPE;
BEGIN
 IF _actor IS NULL OR _actor IS DISTINCT FROM auth.uid() OR _channel IS NULL OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid conversation request.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(_actor::text));
 IF _student IS NOT NULL THEN PERFORM public.lock_internal_document_grant_recipient(_actor,_student);IF NOT public.is_linked_student_channel_participant(_actor,_student)THEN RAISE EXCEPTION 'Active student conversation access required.' USING ERRCODE='42501';END IF;END IF;
 SELECT * INTO ch FROM public.channels WHERE id=_channel FOR SHARE;
 IF NOT FOUND OR ch.archived_at IS NOT NULL OR ch.student_id IS DISTINCT FROM _student THEN RAISE EXCEPTION 'Conversation changed or is unavailable.' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.channel_members WHERE channel_id=_channel AND user_id=_actor AND left_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current conversation membership required.' USING ERRCODE='42501';END IF;
 RETURN ch;
END $$;
REVOKE ALL ON FUNCTION public.lock_channel_record_context(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.create_channel_record(_actor uuid,_channel uuid,_student uuid,_message uuid,_request uuid,_expected_body text,_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ch public.channels%ROWTYPE;msg public.channel_messages%ROWTYPE;r public.channel_actions%ROWTYPE;t public.action_items%ROWTYPE;c public.calendar_events%ROWTYPE;
 title text;task_requested boolean;calendar_requested boolean;assignee uuid;due timestamptz;meta jsonb:='{}';expected jsonb;
BEGIN
 IF _request IS NULL OR _message IS NULL OR _expected_body IS NULL OR _fields IS NULL OR jsonb_typeof(_fields)<>'object' THEN RAISE EXCEPTION 'Invalid promotion request.' USING ERRCODE='22023';END IF;
 IF EXISTS(SELECT FROM jsonb_object_keys(_fields)k WHERE k NOT IN('kind','priority','due_at','assignee_user_id','resolution','create_action_item','create_calendar_event'))
 OR EXISTS(SELECT FROM jsonb_each(_fields)e WHERE CASE WHEN key IN('create_action_item','create_calendar_event') THEN jsonb_typeof(value)<>'boolean' ELSE jsonb_typeof(value)NOT IN('string','null') END)
 OR coalesce(_fields->>'kind','')NOT IN('action','decision','question','feedback') OR (_fields->>'priority' IS NOT NULL AND _fields->>'priority' NOT IN('low','normal','high','urgent')) OR length(_fields->>'resolution')>2000 THEN RAISE EXCEPTION 'Invalid promotion values.' USING ERRCODE='22023';END IF;
 task_requested:=coalesce((_fields->>'create_action_item')::boolean,false);calendar_requested:=coalesce((_fields->>'create_calendar_event')::boolean,false);assignee:=(_fields->>'assignee_user_id')::uuid;due:=(_fields->>'due_at')::timestamptz;
 IF due IS NOT NULL AND NOT isfinite(due) THEN RAISE EXCEPTION 'Choose a valid due date.' USING ERRCODE='22023';END IF;
 IF (task_requested AND (_student IS NULL OR _fields->>'kind'<>'action')) OR (calendar_requested AND (_student IS NULL OR due IS NULL)) THEN RAISE EXCEPTION 'Copies require a matching student and date.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(824623,hashtext(_request::text));
 ch:=public.lock_channel_record_context(_actor,_channel,_student);
 IF task_requested OR calendar_requested THEN PERFORM public.lock_internal_document_producer_authority(_actor,_student);END IF;
 SELECT * INTO msg FROM public.channel_messages WHERE id=_message AND channel_id=_channel FOR SHARE;
 IF NOT FOUND OR msg.deleted_at IS NOT NULL OR msg.body IS DISTINCT FROM _expected_body THEN RAISE EXCEPTION 'Source message changed.' USING ERRCODE='40001';END IF;
 IF assignee IS NOT NULL THEN PERFORM 1 FROM public.channel_members WHERE channel_id=_channel AND user_id=assignee AND left_at IS NULL FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Assignee unavailable.' USING ERRCODE='42501';END IF;END IF;
 IF task_requested AND assignee IS NOT NULL THEN PERFORM pg_advisory_xact_lock_shared(824602,hashtext(assignee::text));PERFORM public.lock_internal_document_grant_recipient(assignee,_student);END IF;
 IF EXISTS(SELECT FROM public.channel_record_requests WHERE request_id=_request) OR EXISTS(SELECT FROM public.channel_actions WHERE id=_request) THEN RAISE EXCEPTION 'Check the existing creation outcome.' USING ERRCODE='40001';END IF;
 INSERT INTO public.channel_record_requests VALUES(_request,_actor,_channel,_message,'pending');
 IF NOT FOUND THEN RAISE EXCEPTION 'Creation receipt unconfirmed.';END IF;
 title:=coalesce(nullif(btrim(left(split_part(msg.body,E'\n',1),140)),''),'Channel Item');
 INSERT INTO public.channel_actions(id,channel_id,message_id,source_message_id,action_kind,kind,priority,due_at,assignee_user_id,resolution,promoted_by)
 VALUES(_request,_channel,_message,_message,'next_action',_fields->>'kind',_fields->>'priority',due,assignee,_fields->>'resolution',_actor)RETURNING * INTO r;
 expected:=jsonb_build_object('id',_request,'channel_id',_channel,'message_id',_message,'source_message_id',_message,'kind',_fields->>'kind','priority',_fields->>'priority','assignee_user_id',assignee,'resolution',_fields->>'resolution','promoted_by',_actor,'status','open','target_id',NULL,'metadata','{}'::jsonb);
 IF r.id IS NULL OR NOT(to_jsonb(r)@>expected) OR r.due_at IS DISTINCT FROM due THEN RAISE EXCEPTION 'Primary save unconfirmed.';END IF;
 IF task_requested THEN
  expected:=jsonb_build_object('student_id',_student,'title',title,'description',_fields->>'resolution','category','family','priority',CASE _fields->>'priority' WHEN 'low' THEN 'low' WHEN 'high' THEN 'high' WHEN 'urgent' THEN 'high' ELSE 'medium' END,'due_date',(due AT TIME ZONE 'UTC')::date,'created_by_user_id',_actor,'assigned_to_user_id',assignee,'status','not_started','pathway_report_id',NULL);
  INSERT INTO public.action_items(student_id,title,description,category,priority,due_date,created_by_user_id,assigned_to_user_id,status)
  VALUES(_student,title,_fields->>'resolution','family',expected->>'priority',(due AT TIME ZONE 'UTC')::date,_actor,assignee,'not_started')RETURNING * INTO t;
  IF t.id IS NULL OR NOT(to_jsonb(t)@>expected)THEN RAISE EXCEPTION 'Task copy unconfirmed.';END IF;meta:=meta||jsonb_build_object('action_item_id',t.id);
 END IF;
 IF calendar_requested THEN
  expected:=jsonb_build_object('owner_user_id',_actor,'student_id',_student,'title',title,'detail','From '||ch.title,'event_date',(due AT TIME ZONE 'UTC')::date,'all_day',false,'visibility','team','event_type','action','audience_roles','[]'::jsonb,'status','scheduled','reminder_settings','{}'::jsonb,'source_type','channel_action','related_action_item_id',t.id);
  INSERT INTO public.calendar_events(owner_user_id,student_id,title,detail,event_date,start_time,all_day,visibility,event_type,audience_roles,status,reminder_settings,source_type,related_action_item_id)
  VALUES(_actor,_student,title,'From '||ch.title,(due AT TIME ZONE 'UTC')::date,date_trunc('minute',due AT TIME ZONE 'UTC')::time,false,'team','action',ARRAY[]::text[],'scheduled','{}','channel_action',t.id)RETURNING * INTO c;
  IF c.id IS NULL OR NOT(to_jsonb(c)@>expected) OR c.start_time IS DISTINCT FROM date_trunc('minute',due AT TIME ZONE 'UTC')::time THEN RAISE EXCEPTION 'Calendar copy unconfirmed.';END IF;meta:=meta||jsonb_build_object('calendar_event_id',c.id);
 END IF;
 IF task_requested OR calendar_requested THEN
  INSERT INTO public.channel_record_mirrors VALUES(_request,_student,t.id,c.id);
  IF NOT FOUND THEN RAISE EXCEPTION 'Copy provenance unconfirmed.';END IF;
  expected:=to_jsonb(r);
  UPDATE public.channel_actions SET target_id=t.id,metadata=meta WHERE id=_request RETURNING * INTO r;
  IF r.id IS NULL OR r.target_id IS DISTINCT FROM t.id OR r.metadata IS DISTINCT FROM meta OR(to_jsonb(r)-'updated_at'-'target_id'-'metadata')IS DISTINCT FROM(expected-'updated_at'-'target_id'-'metadata') THEN RAISE EXCEPTION 'Copy links unconfirmed.';END IF;
 END IF;
 UPDATE public.channel_record_requests SET state='committed' WHERE request_id=_request AND actor_id=_actor AND channel_id=_channel AND message_id=_message AND state='pending';
 IF NOT FOUND OR NOT EXISTS(SELECT FROM public.channel_record_requests WHERE request_id=_request AND state='committed'AND actor_id=_actor AND channel_id=_channel AND message_id=_message)THEN RAISE EXCEPTION 'Creation outcome unconfirmed.';END IF;
 RETURN jsonb_build_object('schema','channel-record-create-v1','actor_id',_actor,'channel_id',_channel,'student_id',_student,'message_id',_message,'request_id',_request,'row',to_jsonb(r),'task_id',t.id,'calendar_id',c.id);
END $$;
CREATE FUNCTION public.resolve_channel_record_creation(_actor uuid,_channel uuid,_student uuid,_message uuid,_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE receipt public.channel_record_requests%ROWTYPE;outcome text;
BEGIN
 IF _request IS NULL OR _message IS NULL THEN RAISE EXCEPTION 'Invalid creation identity.';END IF;
 PERFORM pg_advisory_xact_lock(824623,hashtext(_request::text));PERFORM public.lock_channel_record_context(_actor,_channel,_student);
 SELECT * INTO receipt FROM public.channel_record_requests WHERE request_id=_request;
 IF NOT FOUND THEN
  IF EXISTS(SELECT FROM public.channel_actions WHERE id=_request)THEN RAISE EXCEPTION 'Untracked identity needs review.';END IF;
  INSERT INTO public.channel_record_requests VALUES(_request,_actor,_channel,_message,'cancelled')RETURNING * INTO receipt;
 END IF;
 IF receipt.actor_id IS DISTINCT FROM _actor OR receipt.channel_id IS DISTINCT FROM _channel OR receipt.message_id IS DISTINCT FROM _message OR receipt.state NOT IN('committed','cancelled') THEN RAISE EXCEPTION 'Creation outcome unavailable.' USING ERRCODE='42501';END IF;
 outcome:=receipt.state;
 IF outcome='committed'AND NOT EXISTS(SELECT FROM public.channel_actions WHERE id=_request AND channel_id=_channel)THEN outcome:='deleted';END IF;
 RETURN jsonb_build_object('schema','channel-record-outcome-v1','actor_id',_actor,'channel_id',_channel,'student_id',_student,'message_id',_message,'request_id',_request,'state',outcome);
END $$;
CREATE FUNCTION public.write_channel_record(_operation text,_actor uuid,_channel uuid,_student uuid,_record uuid,_expected_updated_at timestamptz,_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE prior public.channel_actions%ROWTYPE;saved public.channel_actions%ROWTYPE;candidate public.channel_actions%ROWTYPE;binding public.channel_record_mirrors%ROWTYPE;task public.action_items%ROWTYPE;task_result jsonb;member public.channel_members%ROWTYPE;ch public.channels%ROWTYPE;mapped text;before_status text;
BEGIN
 IF _operation IS NULL OR _operation NOT IN('update','delete')OR _record IS NULL OR _expected_updated_at IS NULL OR _patch IS NULL OR jsonb_typeof(_patch)<>'object' THEN RAISE EXCEPTION 'Invalid record intent.';END IF;
 IF EXISTS(SELECT FROM jsonb_object_keys(_patch)k WHERE k NOT IN('status','priority','due_at','assignee_user_id','resolution')) OR EXISTS(SELECT FROM jsonb_each(_patch)e WHERE jsonb_typeof(value)NOT IN('string','null'))
 OR (_patch?'status'AND coalesce(_patch->>'status','')NOT IN('open','in_progress','resolved','dismissed')) OR (_patch->>'priority'IS NOT NULL AND _patch->>'priority'NOT IN('low','normal','high','urgent'))OR length(_patch->>'resolution')>2000 OR(_operation='delete'AND _patch<>'{}') THEN RAISE EXCEPTION 'Invalid record values.' USING ERRCODE='22023';END IF;
 ch:=public.lock_channel_record_context(_actor,_channel,_student);
 SELECT * INTO prior FROM public.channel_actions WHERE id=_record AND channel_id=_channel FOR UPDATE;
 IF NOT FOUND OR prior.updated_at IS DISTINCT FROM _expected_updated_at THEN RAISE EXCEPTION 'Record changed; reload before saving.' USING ERRCODE='40001';END IF;
 SELECT * INTO member FROM public.channel_members WHERE channel_id=_channel AND user_id=_actor;
 IF prior.promoted_by IS DISTINCT FROM _actor AND member.member_role NOT IN('owner','admin')AND(_operation='delete'OR prior.assignee_user_id IS DISTINCT FROM _actor)THEN RAISE EXCEPTION 'Current record editing access required.' USING ERRCODE='42501';END IF;
 IF _operation='delete' THEN
  DELETE FROM public.channel_actions WHERE id=_record RETURNING * INTO saved;
  IF saved.id IS NULL OR to_jsonb(saved)IS DISTINCT FROM to_jsonb(prior) THEN RAISE EXCEPTION 'Removal unconfirmed.';END IF;
 ELSE
  candidate:=jsonb_populate_record(prior,_patch);
  IF candidate.assignee_user_id IS NOT NULL THEN PERFORM 1 FROM public.channel_members WHERE channel_id=_channel AND user_id=candidate.assignee_user_id AND left_at IS NULL FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Assignee unavailable.' USING ERRCODE='42501';END IF;END IF;
  SELECT * INTO binding FROM public.channel_record_mirrors WHERE record_id=_record;
  IF (prior.target_id IS NOT NULL OR prior.metadata?'action_item_id'OR prior.metadata?'calendar_event_id')AND NOT FOUND THEN RAISE EXCEPTION 'Linked copies need review before changing this record.' USING ERRCODE='40001';END IF;
  IF FOUND AND(binding.student_id IS DISTINCT FROM _student OR prior.target_id IS DISTINCT FROM binding.task_id OR prior.metadata IS DISTINCT FROM(jsonb_strip_nulls(jsonb_build_object('action_item_id',binding.task_id,'calendar_event_id',binding.calendar_id))))THEN RAISE EXCEPTION 'Linked copies changed.' USING ERRCODE='40001';END IF;
  IF _patch?'status'AND binding.task_id IS NOT NULL THEN
   SELECT * INTO task FROM public.action_items WHERE id=binding.task_id AND student_id=_student FOR UPDATE;
   IF NOT FOUND OR task.created_by_user_id IS DISTINCT FROM prior.promoted_by THEN RAISE EXCEPTION 'Task copy unavailable.' USING ERRCODE='40001';END IF;
   mapped:=CASE candidate.status WHEN 'resolved'THEN 'completed'WHEN 'in_progress'THEN 'in_progress'ELSE 'not_started'END;
   before_status:=CASE prior.status WHEN 'resolved'THEN 'completed'WHEN 'in_progress'THEN 'in_progress'ELSE 'not_started'END;
   IF (CASE WHEN task.status='complete' THEN 'completed' ELSE task.status END)NOT IN(before_status,mapped)THEN RAISE EXCEPTION 'Task changed independently; review both records.' USING ERRCODE='40001';END IF;
   task_result:=public.update_student_action_atomic(_student,_actor,task.id,task.updated_at,jsonb_build_object('status',mapped));
   IF task_result->'row'->>'id'IS DISTINCT FROM task.id::text OR task_result->'row'->>'status'IS DISTINCT FROM mapped THEN RAISE EXCEPTION 'Task update unconfirmed.';END IF;
  END IF;
  IF _patch?'status' THEN candidate.resolved_at:=CASE WHEN candidate.status IN('resolved','dismissed')THEN clock_timestamp()ELSE NULL END;candidate.resolved_by:=CASE WHEN candidate.resolved_at IS NOT NULL THEN _actor ELSE NULL END;END IF;
  UPDATE public.channel_actions SET status=candidate.status,priority=candidate.priority,due_at=candidate.due_at,assignee_user_id=candidate.assignee_user_id,resolution=candidate.resolution,resolved_at=candidate.resolved_at,resolved_by=candidate.resolved_by WHERE id=_record RETURNING * INTO saved;
  IF saved.id IS NULL OR saved.updated_at<=prior.updated_at OR(to_jsonb(saved)-'updated_at')IS DISTINCT FROM(to_jsonb(candidate)-'updated_at')THEN RAISE EXCEPTION 'Record save unconfirmed.';END IF;
 END IF;
 RETURN jsonb_build_object('schema','channel-record-write-v1','operation',_operation,'actor_id',_actor,'channel_id',_channel,'student_id',_student,'record_id',_record,'expected_updated_at',_expected_updated_at,'row',to_jsonb(saved),'task_updated',task_result IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.create_channel_record(uuid,uuid,uuid,uuid,uuid,text,jsonb),public.resolve_channel_record_creation(uuid,uuid,uuid,uuid,uuid),public.write_channel_record(text,uuid,uuid,uuid,uuid,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_channel_record(uuid,uuid,uuid,uuid,uuid,text,jsonb),public.resolve_channel_record_creation(uuid,uuid,uuid,uuid,uuid),public.write_channel_record(text,uuid,uuid,uuid,uuid,timestamptz,jsonb) TO authenticated;
CREATE FUNCTION public.can_read_channel_record(_channel uuid)RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT auth.uid()IS NOT NULL AND EXISTS(SELECT 1 FROM public.channels c JOIN public.channel_members m ON m.channel_id=c.id AND m.user_id=auth.uid()AND m.left_at IS NULL WHERE c.id=_channel AND(c.student_id IS NULL OR(public.can_access_student(auth.uid(),c.student_id)AND NOT public.is_partner_only(auth.uid())AND public.is_linked_student_channel_participant(auth.uid(),c.student_id))));
$$;
REVOKE ALL ON FUNCTION public.can_read_channel_record(uuid)FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.can_read_channel_record(uuid)TO authenticated;
CREATE POLICY channel_record_student_read ON public.channel_actions AS RESTRICTIVE FOR SELECT TO authenticated USING(public.can_read_channel_record(channel_id));
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.channel_actions FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
