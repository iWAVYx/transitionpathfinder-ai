-- Review draft 29. Only after the protected planning and composed writers.
-- Apply writes profile fields and evidence. Individual extracted goals use the batch RPC.
BEGIN;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.goals, public.action_items
  FROM PUBLIC, anon, authenticated, service_role;
-- Table-level revocation alone does not remove independently granted columns.
DO $boundary$
DECLARE target regclass; columns_sql text; login text;
BEGIN
  FOREACH target IN ARRAY ARRAY['public.goals'::regclass, 'public.action_items'::regclass] LOOP
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO columns_sql
      FROM pg_attribute WHERE attrelid = target AND attnum > 0 AND NOT attisdropped;
    EXECUTE format('REVOKE INSERT (%1$s), UPDATE (%1$s) ON TABLE %2$s FROM PUBLIC, anon, authenticated, service_role', columns_sql, target);
    FOREACH login IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF has_any_column_privilege(login,target,'INSERT') OR has_any_column_privilege(login,target,'UPDATE')
        OR has_table_privilege(login,target,'DELETE,TRUNCATE') THEN
        RAISE EXCEPTION 'Unexpected inherited planning write privilege for % on %', login, target;
      END IF;
    END LOOP;
  END LOOP;
END
$boundary$;
COMMIT;
