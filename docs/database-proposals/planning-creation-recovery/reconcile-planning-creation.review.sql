-- Separate review draft22; no canonical or hosted authorization.
BEGIN;
DO $baseline$ BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.create_student_planning_record(text,uuid,uuid,uuid,jsonb)'::regprocedure) <> '0057cc6e17c590d8f6a163cf10a1b603'
 OR to_regprocedure('public.read_student_self_setup_outcome(uuid)') IS NULL THEN RAISE EXCEPTION 'Reviewed draft21 planning baseline required.';END IF;
END;$baseline$;
ALTER FUNCTION public.create_student_planning_record(text,uuid,uuid,uuid,jsonb) RENAME TO internal_create_student_planning_record;
REVOKE ALL ON FUNCTION public.internal_create_student_planning_record(text,uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.planning_creation_receipts(
 record_id uuid PRIMARY KEY, actor_id uuid NOT NULL,student_id uuid NOT NULL,kind text NOT NULL CHECK(kind IN('goals','action_items')),
 state text NOT NULL CHECK(state IN('pending','committed','cancelled'))
);
ALTER TABLE public.planning_creation_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.planning_creation_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.guard_planning_creation_identity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE receipt public.planning_creation_receipts%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(824620,hashtext(NEW.id::text));
 SELECT * INTO receipt FROM public.planning_creation_receipts WHERE record_id=NEW.id;
 IF FOUND AND (receipt.state<>'pending' OR receipt.student_id IS DISTINCT FROM NEW.student_id OR receipt.kind<>TG_TABLE_NAME OR receipt.actor_id IS DISTINCT FROM auth.uid()) THEN
  RAISE EXCEPTION 'Earlier creation request cannot be reused.' USING ERRCODE='40001';END IF;
 RETURN NEW;
END;$body$;
REVOKE ALL ON FUNCTION public.guard_planning_creation_identity() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_planning_creation_identity BEFORE INSERT ON public.goals FOR EACH ROW EXECUTE FUNCTION public.guard_planning_creation_identity();
CREATE TRIGGER guard_planning_creation_identity BEFORE INSERT ON public.action_items FOR EACH ROW EXECUTE FUNCTION public.guard_planning_creation_identity();
CREATE FUNCTION public.create_student_planning_record(_kind text,_student_id uuid,_expected_viewer_id uuid,_record_id uuid,_fields jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE actor uuid:=auth.uid(); result jsonb;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected_viewer_id OR _record_id IS NULL OR _student_id IS NULL OR _kind IS NULL OR _kind NOT IN('goals','action_items') THEN RAISE EXCEPTION 'Invalid creation request.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(824620,hashtext(_record_id::text));
 IF EXISTS(SELECT 1 FROM public.planning_creation_receipts WHERE record_id=_record_id) THEN RAISE EXCEPTION 'Check the earlier creation before trying again.' USING ERRCODE='40001';END IF;
 INSERT INTO public.planning_creation_receipts(record_id,actor_id,student_id,kind,state)VALUES(_record_id,actor,_student_id,_kind,'pending');
 result:=public.internal_create_student_planning_record(_kind,_student_id,actor,_record_id,_fields);
 UPDATE public.planning_creation_receipts SET state='committed' WHERE record_id=_record_id;
 RETURN result;
END;$body$;
REVOKE ALL ON FUNCTION public.create_student_planning_record(text,uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.create_student_planning_record(text,uuid,uuid,uuid,jsonb) TO authenticated;
CREATE FUNCTION public.resolve_student_planning_creation(_kind text,_student_id uuid,_expected_viewer_id uuid,_record_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE actor uuid:=auth.uid();receipt public.planning_creation_receipts%ROWTYPE; existing boolean;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected_viewer_id OR _record_id IS NULL OR _student_id IS NULL OR _kind IS NULL OR _kind NOT IN('goals','action_items') THEN RAISE EXCEPTION 'Invalid creation check.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(824620,hashtext(_record_id::text));
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(actor::text));
 PERFORM public.lock_internal_document_grant_recipient(actor,_student_id);
 SELECT * INTO receipt FROM public.planning_creation_receipts WHERE record_id=_record_id;
 IF FOUND THEN
  IF receipt.actor_id IS DISTINCT FROM actor OR receipt.student_id IS DISTINCT FROM _student_id OR receipt.kind IS DISTINCT FROM _kind OR receipt.state='pending' THEN RAISE EXCEPTION 'Creation remains unconfirmed.' USING ERRCODE='42501';END IF;
 ELSE
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM public.%I WHERE id=$1)',_kind) INTO existing USING _record_id;
  IF existing THEN RAISE EXCEPTION 'Earlier record needs review.' USING ERRCODE='40001';END IF;
  INSERT INTO public.planning_creation_receipts(record_id,actor_id,student_id,kind,state)VALUES(_record_id,actor,_student_id,_kind,'cancelled') RETURNING * INTO receipt;
 END IF;
 RETURN jsonb_build_object('schema','planning-creation-outcome-v1','resolved',true,'actor_id',actor,'student_id',_student_id,'kind',_kind,'record_id',_record_id,'state',receipt.state);
END;$body$;
REVOKE ALL ON FUNCTION public.resolve_student_planning_creation(text,uuid,uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.resolve_student_planning_creation(text,uuid,uuid,uuid) TO authenticated;
COMMIT;
