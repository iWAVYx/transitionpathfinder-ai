-- Separate review draft 21. No canonical migration or hosted authorization.
BEGIN;
DO $baseline$ BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.create_student_with_setup(uuid,uuid,jsonb)'::regprocedure) <> '7c0118bfe58ddf8e5b530f01807da982'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.ensure_student_self_profile()'::regprocedure) <> 'b47753f14f223ff3723f4810b400e415'
 OR to_regprocedure('public.resolve_bridgeforward_write(uuid,uuid,uuid)') IS NULL THEN
 RAISE EXCEPTION 'Exact reviewed lifecycle and draft-20 baseline required.'; END IF;
END;$baseline$;
ALTER FUNCTION public.create_student_with_setup(uuid,uuid,jsonb) RENAME TO internal_create_student_with_setup;
ALTER FUNCTION public.ensure_student_self_profile() RENAME TO internal_ensure_student_self_profile;
REVOKE ALL ON FUNCTION public.internal_create_student_with_setup(uuid,uuid,jsonb),public.internal_ensure_student_self_profile() FROM PUBLIC,anon,authenticated,service_role;
REVOKE INSERT,DELETE,TRUNCATE ON public.students FROM PUBLIC,anon,authenticated,service_role;
DO $legacy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['public.diag_insert_student(uuid)','public.debug_try_insert_student()'] LOOP
  IF to_regprocedure(name) IS NOT NULL THEN EXECUTE 'REVOKE ALL ON FUNCTION '||name||' FROM PUBLIC,anon,authenticated,service_role';END IF;
 END LOOP;
END;$legacy$;

CREATE TABLE public.student_self_setup_receipts(
 actor_id uuid PRIMARY KEY, student_id uuid NOT NULL, retired boolean NOT NULL DEFAULT false
);
ALTER TABLE public.student_self_setup_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_self_setup_receipts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.retire_student_self_setup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
BEGIN
 IF OLD.student_user_id IS NOT NULL AND (TG_OP='DELETE' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.student_user_id IS DISTINCT FROM OLD.student_user_id) THEN
  INSERT INTO public.student_self_setup_receipts(actor_id,student_id,retired) VALUES(OLD.student_user_id,OLD.id,true)
  ON CONFLICT(actor_id) DO UPDATE SET retired=true;
 END IF;
 RETURN OLD;
END;$body$;
REVOKE ALL ON FUNCTION public.retire_student_self_setup() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER retire_student_self_setup AFTER UPDATE OF owner_id,student_user_id OR DELETE ON public.students
 FOR EACH ROW EXECUTE FUNCTION public.retire_student_self_setup();

CREATE FUNCTION public.ensure_student_self_profile() RETURNS public.students
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE actor uuid:=auth.uid(); receipt public.student_self_setup_receipts%ROWTYPE; saved public.students%ROWTYPE; role_name text;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Sign in before continuing.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(actor::text));
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,0));
 SELECT primary_role INTO role_name FROM public.profiles WHERE id=actor FOR SHARE;
 IF role_name IS DISTINCT FROM 'student' OR public.is_partner_only(actor) IS DISTINCT FROM false THEN
  RAISE EXCEPTION 'Student account required.' USING ERRCODE='42501';END IF;
 SELECT * INTO receipt FROM public.student_self_setup_receipts WHERE actor_id=actor FOR UPDATE;
 IF FOUND THEN
  IF receipt.retired THEN RAISE EXCEPTION 'Earlier student setup needs support review.' USING ERRCODE='55000';END IF;
  SELECT * INTO saved FROM public.students WHERE id=receipt.student_id AND student_user_id=actor FOR UPDATE;
  IF NOT FOUND OR public.can_access_student(actor,saved.id) IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'Earlier student setup needs support review.' USING ERRCODE='55000';END IF;
  -- Normal ensuring retains current account/license repair behavior. Recovery
  -- uses the separate read-only resolver and never invokes this repair path.
  SELECT * INTO saved FROM public.internal_ensure_student_self_profile();
  IF saved.id IS DISTINCT FROM receipt.student_id OR saved.student_user_id IS DISTINCT FROM actor THEN RAISE EXCEPTION 'Student setup unconfirmed.' USING ERRCODE='40001';END IF;
  RETURN saved;
 END IF;
 SELECT * INTO saved FROM public.internal_ensure_student_self_profile();
 IF saved.id IS NULL OR saved.student_user_id IS DISTINCT FROM actor OR public.can_access_student(actor,saved.id) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'Student setup unconfirmed.' USING ERRCODE='40001';END IF;
 -- A concurrent identity retirement must fail the entire setup, never adopt it.
 INSERT INTO public.student_self_setup_receipts(actor_id,student_id) VALUES(actor,saved.id);
 RETURN saved;
END;$body$;
REVOKE ALL ON FUNCTION public.ensure_student_self_profile() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.ensure_student_self_profile() TO authenticated;

CREATE FUNCTION public.read_student_self_setup_outcome(_expected_viewer_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE actor uuid:=auth.uid(); receipt public.student_self_setup_receipts%ROWTYPE; sid uuid; role_name text;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected_viewer_id THEN RAISE EXCEPTION 'Account changed.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(actor::text));
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,0));
 SELECT primary_role INTO role_name FROM public.profiles WHERE id=actor FOR SHARE;
 IF role_name IS DISTINCT FROM 'student' OR public.is_partner_only(actor) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Student account required.' USING ERRCODE='42501';END IF;
 SELECT * INTO receipt FROM public.student_self_setup_receipts WHERE actor_id=actor;
 IF NOT FOUND THEN
  -- Legacy existing profiles may be recognized; absence never permits creation.
  SELECT id INTO sid FROM public.students WHERE student_user_id=actor FOR SHARE;
 ELSIF NOT receipt.retired THEN
  SELECT id INTO sid FROM public.students WHERE id=receipt.student_id AND student_user_id=actor FOR SHARE;
 END IF;
 IF sid IS NOT NULL AND public.can_access_student(actor,sid) IS DISTINCT FROM true THEN sid:=NULL;END IF;
 RETURN jsonb_build_object('schema','student-self-outcome-v1','actor_id',actor,'status',CASE WHEN sid IS NULL THEN 'unconfirmed' ELSE 'present' END,'student_id',sid);
END;$body$;
REVOKE ALL ON FUNCTION public.read_student_self_setup_outcome(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.read_student_self_setup_outcome(uuid) TO authenticated;

CREATE FUNCTION public.create_student_with_setup(_expected_viewer_id uuid,_request_id uuid,_fields jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE actor uuid:=auth.uid(); role_name text;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected_viewer_id THEN RAISE EXCEPTION 'Account changed.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(actor::text));
 SELECT primary_role INTO role_name FROM public.profiles WHERE id=actor FOR SHARE;
 IF role_name IS NULL OR role_name NOT IN('student','parent','guardian','educator','teacher','case_manager','administrator','school_admin','district_admin','admin')
 OR public.is_partner_only(actor) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Student setup is unavailable for this account.' USING ERRCODE='42501';END IF;
 -- Private reviewed implementation fixes owner to auth.uid(), validates all fields
 -- and confirms relationship/license receipts atomically. No caller-supplied owner.
 RETURN public.internal_create_student_with_setup(actor,_request_id,_fields);
END;$body$;
REVOKE ALL ON FUNCTION public.create_student_with_setup(uuid,uuid,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.create_student_with_setup(uuid,uuid,jsonb) TO authenticated;

-- Retain associations until separately reviewed cleanup exists. Replacing SET NULL
-- prevents a student DELETE from turning formerly scoped private data into an
-- unlinked owner-only record or releasing a license association silently.
DO $retention$
DECLARE relation text; dependency record; n int;
BEGIN
 FOREACH relation IN ARRAY ARRAY['pathway_reports','student_intakes','license_allocations'] LOOP
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid=to_regclass('public.'||relation) AND confrelid='public.students'::regclass AND contype='f';
  IF n<>1 THEN RAISE EXCEPTION 'Expected one student retention reference for %.',relation;END IF;
  SELECT * INTO dependency FROM pg_constraint WHERE conrelid=to_regclass('public.'||relation) AND confrelid='public.students'::regclass AND contype='f';
  IF dependency.conkey<>ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=to_regclass('public.'||relation) AND attname='student_id')]::smallint[] THEN RAISE EXCEPTION 'Unexpected retention reference.';END IF;
  EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I',relation,dependency.conname);
  EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY(student_id) REFERENCES public.students(id) ON DELETE RESTRICT NOT VALID',relation,dependency.conname);
  IF dependency.convalidated THEN EXECUTE format('ALTER TABLE public.%I VALIDATE CONSTRAINT %I',relation,dependency.conname);END IF;
 END LOOP;
END;$retention$;
CREATE FUNCTION public.delete_student_profile(_expected_viewer_id uuid,_student_id uuid,_expected_updated_at timestamptz) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE actor uuid:=auth.uid(); saved public.students%ROWTYPE; deleted public.students%ROWTYPE;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected_viewer_id OR _student_id IS NULL OR _expected_updated_at IS NULL THEN RAISE EXCEPTION 'Invalid removal request.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(actor::text));
 IF public.is_partner_only(actor) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Student removal unavailable.' USING ERRCODE='42501';END IF;
 SELECT * INTO saved FROM public.students WHERE id=_student_id AND owner_id=actor FOR UPDATE;
 IF NOT FOUND OR saved.updated_at IS DISTINCT FROM _expected_updated_at THEN RAISE EXCEPTION 'Reload the current student before removal.' USING ERRCODE='40001';END IF;
 DELETE FROM public.students WHERE id=saved.id AND owner_id=actor AND updated_at=_expected_updated_at RETURNING * INTO deleted;
 IF deleted.id IS DISTINCT FROM saved.id THEN RAISE EXCEPTION 'Removal unconfirmed.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',deleted.id,'owner_id',deleted.owner_id,'updated_at',deleted.updated_at);
END;$body$;
REVOKE ALL ON FUNCTION public.delete_student_profile(uuid,uuid,timestamptz) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.delete_student_profile(uuid,uuid,timestamptz) TO authenticated;
COMMIT;
