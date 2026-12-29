-- Review draft 30. No hosted installation or ledger change.
-- Preserve ordinary record permissions, RLS checks and existing triggers.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
REVOKE TRIGGER, TRUNCATE ON TABLE public.documents, public.ai_jobs
  FROM PUBLIC, anon, authenticated, service_role;
DO $review$
DECLARE
  actor text;
  target regclass;
BEGIN
  FOREACH target IN ARRAY ARRAY['public.documents'::regclass, 'public.ai_jobs'::regclass] LOOP
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_class WHERE oid = target AND relrowsecurity) THEN
      RAISE EXCEPTION 'Expected row policies on %', target;
    END IF;
    FOREACH actor IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF has_table_privilege(actor, target, 'TRIGGER,TRUNCATE') THEN
        RAISE EXCEPTION 'Unexpected inherited administrative privilege on % for %', target, actor;
      END IF;
    END LOOP;
  END LOOP;
END
$review$;
COMMIT;
