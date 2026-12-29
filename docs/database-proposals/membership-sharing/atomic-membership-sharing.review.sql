-- Review draft 19. Disposable verification only until separately authorized.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $preflight$
BEGIN
 IF current_user IN('anon','authenticated','service_role') OR
 NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.can_access_student(uuid,uuid)') AND md5(prosrc)='c2dcc71ecab9bc4b982d7f81793da2aa' AND prosecdef AND proowner=current_user::regrole::oid) OR
 NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.can_edit_student(uuid,uuid)') AND md5(prosrc)='79b05b69377dd61a33938fe5ebb06fc7' AND prosecdef AND proowner=current_user::regrole::oid) THEN
 RAISE EXCEPTION 'Reviewed explicit-access baseline required.' USING ERRCODE='55000';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.remove_student_member(text,uuid,text)') AND md5(prosrc)='907e2d07cfc29ca76f7aa74396e9c0e8' AND prosecdef AND proowner=current_user::regrole::oid)
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.change_student_team_status(uuid,text,text,text)') AND md5(prosrc)='3799e0a4d3f5f067c305395cdd2bcb57' AND prosecdef AND proowner=current_user::regrole::oid) THEN RAISE EXCEPTION 'Reviewed chat removal implementation required.' USING ERRCODE='55000';END IF;
 IF to_regprocedure('public.guard_private_counselor_note()')IS NULL THEN RAISE EXCEPTION 'Preceding P2 draft required.' USING ERRCODE='55000';END IF;
END;$preflight$;
CREATE TABLE public.membership_sharing_receipts(
 request_id uuid PRIMARY KEY,actor_id uuid NOT NULL,student_id uuid,target_id uuid NOT NULL,
 operation text NOT NULL,input_sha256 text NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.membership_sharing_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.membership_sharing_receipts FROM PUBLIC,anon,authenticated,service_role;

-- Preserve the existing routines as private implementations. Old guardian/team
-- calls cannot skip loaded-identity checks; collaborator/relationship paths stay intact.
ALTER FUNCTION public.remove_student_member(text,uuid,text) RENAME TO internal_p3_remove_student_member;
REVOKE ALL ON FUNCTION public.internal_p3_remove_student_member(text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.remove_student_member(p_kind text,p_id uuid,p_history_access text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_kind NOT IN('collaborator','relationship') OR p_kind IS NULL THEN RAISE EXCEPTION 'Reload membership before changing it.' USING ERRCODE='42501';END IF;
 PERFORM public.internal_p3_remove_student_member(p_kind,p_id,p_history_access);
END;$$;
REVOKE ALL ON FUNCTION public.remove_student_member(text,uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.remove_student_member(text,uuid,text) TO authenticated;
ALTER FUNCTION public.change_student_team_status(uuid,text,text,text) RENAME TO internal_p3_change_student_team_status;
REVOKE ALL ON FUNCTION public.internal_p3_change_student_team_status(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE UPDATE,DELETE ON public.student_guardians,public.student_team_members FROM authenticated;
REVOKE INSERT ON public.share_tokens FROM authenticated;
-- Existing caller-owned, revoked-only closure remains available to Trust Center.
-- It cannot reopen a link or change its immutable target.

CREATE FUNCTION public.apply_membership_sharing_change(
 _request uuid,_actor uuid,_operation text,_student uuid,_target uuid,_expected jsonb,_patch jsonb,_history text DEFAULT NULL
)RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE old_row jsonb;after_row jsonb;report public.pathway_reports%ROWTYPE;
 receipt public.membership_sharing_receipts%ROWTYPE;fingerprint text;table_name text;proof uuid;matched integer;result jsonb;
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _actor OR _request IS NULL OR _target IS NULL
 OR current_setting('transaction_isolation')<>'read committed'
 OR _operation NOT IN('guardian_update','guardian_remove','team_update','team_remove','share_create','share_revoke')
 OR _operation IS NULL OR jsonb_typeof(_expected)IS DISTINCT FROM 'object' OR jsonb_typeof(_patch)IS DISTINCT FROM 'object' THEN
 RAISE EXCEPTION 'Change could not be confirmed. Reload before continuing.' USING ERRCODE='42501';END IF;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array(_actor,_operation,_student,_target,_expected,_patch,_history)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended('tf.p3.request:'||_request::text,0));
 SELECT * INTO receipt FROM public.membership_sharing_receipts WHERE request_id=_request;
 IF FOUND THEN
  IF receipt.actor_id IS DISTINCT FROM _actor OR receipt.input_sha256<>fingerprint THEN RAISE EXCEPTION 'Request identity changed.' USING ERRCODE='40001';END IF;
  RETURN jsonb_build_object('request_id',_request,'actor_id',_actor,'student_id',_student,'target_id',_target,'operation',_operation,'confirmed',true);
 END IF;
 IF _operation LIKE 'share_%' THEN
  SELECT * INTO report FROM public.pathway_reports WHERE id=_target FOR UPDATE;
  IF NOT FOUND OR report.student_id IS DISTINCT FROM _student OR NOT(
   (_student IS NULL AND report.user_id=_actor) OR (_student IS NOT NULL AND public.can_access_student(_actor,_student))) THEN
   RAISE EXCEPTION 'Report access changed.' USING ERRCODE='42501';END IF;
  IF _operation='share_create' THEN
   IF NOT(_patch ?& ARRAY['audience','expires_in_days']) OR _patch-ARRAY['audience','expires_in_days']<>'{}'::jsonb
    OR jsonb_typeof(_patch->'audience') IS DISTINCT FROM 'string' OR jsonb_typeof(_patch->'expires_in_days') IS DISTINCT FROM 'number' OR _patch->>'expires_in_days' !~ '^[0-9]+$' OR _patch->>'audience' NOT IN('family','educator') OR (_patch->>'expires_in_days')::integer NOT BETWEEN 1 AND 365 THEN RAISE EXCEPTION 'Invalid link options.' USING ERRCODE='22023';END IF;
   INSERT INTO public.share_tokens(id,token,report_id,created_by,audience,expires_at)
    VALUES(_request,encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'hex'),_target,_actor,_patch->>'audience',now()+((_patch->>'expires_in_days')::integer)*interval '1 day') RETURNING to_jsonb(share_tokens)INTO after_row;
   IF after_row->>'id' IS DISTINCT FROM _request::text OR after_row->>'report_id' IS DISTINCT FROM _target::text OR after_row->>'created_by' IS DISTINCT FROM _actor::text OR after_row->>'revoked' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Link save not confirmed.' USING ERRCODE='40001';END IF;
  ELSE
   SELECT to_jsonb(st)INTO old_row FROM public.share_tokens st WHERE id=(_expected->>'id')::uuid AND report_id=_target AND created_by=_actor FOR UPDATE;
   IF old_row IS NULL OR NOT(old_row @> _expected) OR NOT(_expected ?& ARRAY['id','revoked']) THEN RAISE EXCEPTION 'Link changed.' USING ERRCODE='40001';END IF;
   UPDATE public.share_tokens SET revoked=true WHERE id=(_expected->>'id')::uuid AND report_id=_target AND created_by=_actor RETURNING to_jsonb(share_tokens)INTO after_row;
   IF after_row->>'revoked'IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Link closure not confirmed.' USING ERRCODE='40001';END IF;
  END IF;
 ELSE
  table_name:=CASE WHEN _operation LIKE 'guardian_%' THEN 'student_guardians' ELSE 'student_team_members' END;
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id=$1 AND student_id=$2 FOR UPDATE',table_name)INTO old_row USING _target,_student;
  IF old_row IS NULL OR NOT(_expected ? 'updated_at') OR (old_row->>'updated_at')::timestamptz IS DISTINCT FROM (_expected->>'updated_at')::timestamptz
   OR NOT(old_row @> (_expected-'updated_at')) THEN RAISE EXCEPTION 'Membership changed. Reload before continuing.' USING ERRCODE='40001';END IF;
  IF NOT(_expected ?& CASE WHEN table_name='student_guardians' THEN ARRAY['guardian_user_id','guardian_email','relationship','is_primary','verified'] ELSE ARRAY['member_user_id','member_email','role_on_team','status','organization_id'] END) THEN RAISE EXCEPTION 'Loaded membership required.' USING ERRCODE='22023';END IF;
  PERFORM 1 FROM public.students WHERE id=_student FOR SHARE;
  IF NOT EXISTS(SELECT 1 FROM public.students WHERE id=_student AND(owner_id=_actor OR student_user_id=_actor)) THEN
   SELECT id INTO proof FROM public.student_collaborators WHERE student_id=_student AND user_id=_actor AND status='accepted' AND role='editor' ORDER BY id LIMIT 1 FOR SHARE;
   IF NOT FOUND THEN SELECT id INTO proof FROM public.student_relationships WHERE student_id=_student AND related_user_id=_actor AND consent_status='approved' AND permission_level IN('collaborate','manage_documents','manage_plan')ORDER BY id LIMIT 1 FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Student editing access changed.' USING ERRCODE='42501';END IF;END IF;
  END IF;
  IF public.can_edit_student(_actor,_student)IS DISTINCT FROM true THEN RAISE EXCEPTION 'Student editing access changed.' USING ERRCODE='42501';END IF;
  IF _operation LIKE '%_remove' THEN
   IF _history NOT IN('remove','keep_read_only')OR _history IS NULL THEN RAISE EXCEPTION 'Choose chat history access.' USING ERRCODE='22023';END IF;
   PERFORM public.internal_p3_remove_student_member(CASE WHEN table_name='student_guardians' THEN 'guardian' ELSE 'team' END,_target,_history);
   EXECUTE format('SELECT count(*) FROM public.%I WHERE id=$1',table_name)INTO matched USING _target;
   IF matched<>0 THEN RAISE EXCEPTION 'Removal not confirmed.' USING ERRCODE='40001';END IF;
  ELSIF _operation='guardian_update' THEN
   IF _patch='{}'::jsonb OR _patch-ARRAY['relationship','is_primary','verified']<>'{}'::jsonb
    OR (_patch?'relationship' AND (jsonb_typeof(_patch->'relationship')<>'string' OR length(_patch->>'relationship')>80))
    OR (_patch?'is_primary' AND jsonb_typeof(_patch->'is_primary')<>'boolean') OR(_patch?'verified' AND jsonb_typeof(_patch->'verified')<>'boolean') THEN RAISE EXCEPTION 'Invalid guardian change.' USING ERRCODE='22023';END IF;
   UPDATE public.student_guardians SET relationship=CASE WHEN _patch?'relationship' THEN _patch->>'relationship' ELSE relationship END,is_primary=coalesce((_patch->>'is_primary')::boolean,is_primary),verified=coalesce((_patch->>'verified')::boolean,verified)WHERE id=_target RETURNING to_jsonb(student_guardians)INTO after_row;
  ELSE
   IF _patch='{}'::jsonb OR _patch-ARRAY['role_on_team','status']<>'{}'::jsonb
    OR(_patch?'status' AND (jsonb_typeof(_patch->'status') IS DISTINCT FROM 'string' OR _patch->>'status' NOT IN('active','inactive','pending')))
    OR(_patch?'role_on_team' AND (jsonb_typeof(_patch->'role_on_team') IS DISTINCT FROM 'string' OR _patch->>'role_on_team' NOT IN('teacher','case_manager','educator','school_admin','admin','partner','other')))THEN RAISE EXCEPTION 'Invalid team change.' USING ERRCODE='22023';END IF;
   IF _patch?'status' AND _patch->>'status'<>'active' THEN
    PERFORM public.internal_p3_change_student_team_status(_target,_patch->>'status',_history,_patch->>'role_on_team');
   ELSE UPDATE public.student_team_members SET role_on_team=coalesce(_patch->>'role_on_team',role_on_team),status=coalesce(_patch->>'status',status)WHERE id=_target;END IF;
   SELECT to_jsonb(t)INTO after_row FROM public.student_team_members t WHERE id=_target;
  END IF;
  IF _operation LIKE '%_update' AND(after_row IS NULL OR NOT(after_row @> _patch) OR after_row->>'student_id'IS DISTINCT FROM _student::text)THEN RAISE EXCEPTION 'Save not confirmed.' USING ERRCODE='40001';END IF;
 END IF;
 INSERT INTO public.membership_sharing_receipts(request_id,actor_id,student_id,target_id,operation,input_sha256)VALUES(_request,_actor,_student,_target,_operation,fingerprint);
 IF NOT EXISTS(SELECT 1 FROM public.membership_sharing_receipts WHERE request_id=_request AND actor_id=_actor AND student_id IS NOT DISTINCT FROM _student AND target_id=_target AND operation=_operation AND input_sha256=fingerprint) THEN RAISE EXCEPTION 'Confirmation was not saved.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('request_id',_request,'actor_id',_actor,'student_id',_student,'target_id',_target,'operation',_operation,'confirmed',true);
END;$body$;
REVOKE ALL ON FUNCTION public.apply_membership_sharing_change(uuid,uuid,text,uuid,uuid,jsonb,jsonb,text)FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.apply_membership_sharing_change(uuid,uuid,text,uuid,uuid,jsonb,jsonb,text)TO authenticated;
CREATE FUNCTION public.read_membership_sharing_receipt(_request uuid,_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r public.membership_sharing_receipts%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _actor THEN RAISE EXCEPTION 'Account changed.' USING ERRCODE='42501';END IF;
 IF _request IS NULL THEN RAISE EXCEPTION 'Request identity required.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('tf.p3.request:'||_request::text,0));
 SELECT * INTO r FROM public.membership_sharing_receipts WHERE request_id=_request;
 IF FOUND AND r.actor_id IS DISTINCT FROM _actor THEN RETURN NULL;END IF;
 IF NOT FOUND THEN
  -- Close the unused identity while holding the same lock as the write. A late
  -- original request must fail rather than execute after the UI permits a new one.
  INSERT INTO public.membership_sharing_receipts(request_id,actor_id,target_id,operation,input_sha256)
   VALUES(_request,_actor,_request,'cancelled','cancelled') RETURNING * INTO r;
  IF r.request_id IS DISTINCT FROM _request THEN RAISE EXCEPTION 'Resolution not confirmed.' USING ERRCODE='40001';END IF;
 END IF;
 IF r.operation='cancelled' THEN RETURN jsonb_build_object('request_id',r.request_id,'actor_id',r.actor_id,'cancelled',true);END IF;
 RETURN jsonb_build_object('request_id',r.request_id,'actor_id',r.actor_id,'student_id',r.student_id,'target_id',r.target_id,'operation',r.operation,'confirmed',true);
END;$$;
REVOKE ALL ON FUNCTION public.read_membership_sharing_receipt(uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.read_membership_sharing_receipt(uuid,uuid) TO authenticated;
COMMIT;
