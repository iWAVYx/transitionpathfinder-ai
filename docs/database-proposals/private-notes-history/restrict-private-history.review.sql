-- REVIEW ONLY: separate draft18. Not canonical, not a hosted migration.
-- Requires the previously reviewed transaction-held editing helper.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s';
LOCK TABLE public.evidence_items,public.audit_log IN SHARE ROW EXCLUSIVE MODE;
DO $preflight$
DECLARE caller text;item record;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.lock_internal_document_producer_authority(uuid,uuid)')
 AND md5(prosrc)='e690e7381ac2fc648aad398aac81d8c6' AND NOT prosecdef AND provolatile='v'
 AND proowner=current_user::regrole::oid AND proconfig=ARRAY['search_path=pg_catalog']) THEN
 RAISE EXCEPTION 'Exact reviewed private editing authority is required.' USING ERRCODE='55000'; END IF;
 FOREACH caller IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
 IF has_function_privilege(caller,'public.lock_internal_document_producer_authority(uuid,uuid)','EXECUTE') THEN
 RAISE EXCEPTION 'Editing authority must remain private.' USING ERRCODE='55000'; END IF;
 END LOOP;
 FOR item IN SELECT * FROM (VALUES
  ('public.can_access_student(uuid,uuid)','c2dcc71ecab9bc4b982d7f81793da2aa'),
  ('public.can_edit_student(uuid,uuid)','79b05b69377dd61a33938fe5ebb06fc7'),
  ('public.is_partner_only(uuid)','47797991e8c4f44c7e8aa1bbcbc86b91'),
  ('public.is_platform_admin(uuid)','83c09997e2f8dda93b0a4ff097a16ebb')
 ) expected(signature,body_md5) LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(item.signature)
   AND md5(prosrc)=item.body_md5 AND prosecdef AND proowner=current_user::regrole::oid
   AND proconfig=CASE WHEN item.signature='public.is_partner_only(uuid)' THEN ARRAY['search_path=pg_catalog, public'] ELSE ARRAY['search_path=public'] END) THEN
   RAISE EXCEPTION 'Exact current access and confidentiality helpers are required.' USING ERRCODE='55000';END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.user_roles'::regclass
  AND tgname='user_roles_document_text_authority' AND tgenabled='O' AND tgtype=31
  AND tgfoid=to_regprocedure('public.lock_document_text_role_change()'))
 OR row_security_active('public.admin_roles'::regclass)
 OR NOT has_table_privilege(current_user,'public.admin_roles','UPDATE') THEN
  RAISE EXCEPTION 'Reviewed role and administrator authority locks are required.' USING ERRCODE='55000';END IF;
 IF (SELECT count(*) FROM pg_class WHERE oid IN('public.evidence_items'::regclass,'public.audit_log'::regclass) AND relrowsecurity)<>2
 OR to_regprocedure('public.guard_private_counselor_note()')IS NOT NULL THEN
 RAISE EXCEPTION 'Expected private-history baseline is unavailable.' USING ERRCODE='55000'; END IF;
END;$preflight$;
-- Restrictive policies intersect all existing permissive policies; no new access is granted.
CREATE POLICY evidence_requires_current_student_access ON public.evidence_items
 AS RESTRICTIVE FOR SELECT TO authenticated
 USING(public.can_access_student(auth.uid(),student_id));
CREATE POLICY student_audit_requires_current_student_access ON public.audit_log
 AS RESTRICTIVE FOR SELECT TO authenticated
 USING(student_id IS NULL OR public.can_access_student(auth.uid(),student_id));
CREATE FUNCTION public.guard_private_counselor_note()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $guard$
DECLARE actor uuid:=auth.uid();target uuid;
BEGIN
 IF (TG_OP='INSERT' AND NEW.permission_scope IS DISTINCT FROM 'counselor_scope')
 OR(TG_OP='DELETE' AND OLD.permission_scope IS DISTINCT FROM 'counselor_scope')
 OR(TG_OP='UPDATE' AND OLD.permission_scope IS DISTINCT FROM 'counselor_scope' AND NEW.permission_scope IS DISTINCT FROM 'counselor_scope') THEN
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF actor IS NULL OR current_setting('transaction_isolation')<>'read committed' THEN
 RAISE EXCEPTION 'Private note change could not be confirmed.' USING ERRCODE='42501';END IF;
 target:=CASE WHEN TG_OP='INSERT' THEN NEW.student_id ELSE OLD.student_id END;
 PERFORM public.lock_internal_document_producer_authority(actor,target);
 IF TG_OP<>'INSERT' AND OLD.contributor_id IS DISTINCT FROM actor THEN
  -- Hold the separate administrator proof too; student editing alone never
  -- permits changing another author's private note.
  PERFORM 1 FROM public.admin_roles WHERE user_id=actor
   AND role IN('platform_owner','platform_admin') ORDER BY id LIMIT 1 FOR SHARE;
  IF NOT FOUND OR public.is_platform_admin(actor) IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'Private note change could not be confirmed.' USING ERRCODE='42501';END IF;
 END IF;
 IF TG_OP='INSERT' AND NEW.contributor_id IS DISTINCT FROM actor THEN
 RAISE EXCEPTION 'Private note author must be the current account.' USING ERRCODE='42501';END IF;
 IF TG_OP='UPDATE' AND(NEW.student_id IS DISTINCT FROM OLD.student_id OR NEW.contributor_id IS DISTINCT FROM OLD.contributor_id
 OR NEW.permission_scope IS DISTINCT FROM OLD.permission_scope OR NEW.source_kind IS DISTINCT FROM OLD.source_kind
 OR NEW.source_id IS DISTINCT FROM OLD.source_id OR NEW.id IS DISTINCT FROM OLD.id) THEN
 RAISE EXCEPTION 'Private note identity and confidentiality cannot be changed.' USING ERRCODE='42501';END IF;
 IF TG_OP<>'DELETE' AND(NEW.permission_scope IS DISTINCT FROM 'counselor_scope' OR NEW.source_kind IS DISTINCT FROM 'counselor_note'
 OR NEW.kind IS DISTINCT FROM 'counselor_note' OR NEW.subject_type IS DISTINCT FROM 'student' OR NEW.subject_id IS DISTINCT FROM target
 OR jsonb_typeof(NEW.payload->'note')IS DISTINCT FROM 'string' OR length(btrim(NEW.payload->>'note'))NOT BETWEEN 1 AND 4000) THEN
 RAISE EXCEPTION 'Private note fields could not be confirmed.' USING ERRCODE='42501';END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;$guard$;
REVOKE ALL ON FUNCTION public.guard_private_counselor_note()FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER private_counselor_note_authority BEFORE INSERT OR UPDATE OR DELETE ON public.evidence_items
 FOR EACH ROW EXECUTE FUNCTION public.guard_private_counselor_note();
COMMIT;
