-- Counts only. Run before installation or alongside the full post-install drain.
-- Never infer remote worker or external provider cessation from this snapshot.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=pg_catalog;
DO $inventory$
DECLARE rel text; schedules jsonb; attempts jsonb; controls jsonb;
BEGIN
  IF current_setting('transaction_read_only') <> 'on' OR current_setting('transaction_isolation') <> 'repeatable read' THEN
    RAISE EXCEPTION 'A consistent read-only inventory is required';
  END IF;
  FOREACH rel IN ARRAY ARRAY['public.ai_jobs','public.documents','public.document_upload_attempts',
    'public.document_operation_control','public.document_capacity_policy','cron.job'] LOOP
    IF to_regclass(rel) IS NULL THEN
      IF rel IN ('public.ai_jobs','public.documents') THEN RAISE EXCEPTION 'Missing inventory source'; END IF;
      CONTINUE;
    END IF;
    EXECUTE format('LOCK TABLE %s IN ACCESS SHARE MODE',rel);
    IF NOT has_table_privilege(current_user,rel,'SELECT') OR row_security_active(rel::regclass)
      OR NOT EXISTS (SELECT FROM pg_class WHERE oid=rel::regclass AND relkind IN ('r','p')) THEN
      RAISE EXCEPTION 'Complete inventory visibility required' USING ERRCODE='42501';
    END IF;
  END LOOP;
  IF to_regclass('cron.job') IS NOT NULL THEN
    SELECT jsonb_build_object('total',count(*),'active',count(*) FILTER (WHERE active),
      'active_possible_document_calls',count(*) FILTER (WHERE active AND
        command ~* 'ai[-_]job[-_]processor|document|ai_jobs|http_post|http_request'))
      INTO schedules FROM cron.job;
  END IF;
  IF to_regclass('public.document_upload_attempts') IS NOT NULL THEN
    SELECT jsonb_build_object('reserved',count(*) FILTER (WHERE state='reserved'),
      'held',count(*) FILTER (WHERE state='review_required'),
      'other_unresolved',count(*) FILTER (WHERE state IS NULL OR state NOT IN ('registered','reserved','review_required')))
      INTO attempts FROM public.document_upload_attempts;
  END IF;
  IF to_regclass('public.document_operation_control') IS NOT NULL AND to_regclass('public.document_capacity_policy') IS NOT NULL THEN
    SELECT jsonb_build_object('paused',c.paused,'limits_match',p.global_units=32 AND p.actor_units=4 AND p.student_units=2)
      INTO STRICT controls FROM public.document_operation_control c CROSS JOIN public.document_capacity_policy p
      WHERE c.singleton AND p.singleton;
  END IF;
  PERFORM set_config('tf.r2_snapshot',jsonb_build_object('schedules',schedules,'uploads',attempts,
    'controls',controls,'leases_installed',to_regclass('public.document_operation_leases') IS NOT NULL,
    'text_completions_installed',to_regclass('public.document_text_save_completions') IS NOT NULL)::text,true);
END
$inventory$;
SELECT current_setting('tf.r2_snapshot')::jsonb || jsonb_build_object(
  'schema','document-preinstall-inventory-v1',
  'summaries',(SELECT jsonb_build_object(
    'queued',count(*) FILTER (WHERE status='queued'),
    'processing',count(*) FILTER (WHERE status='processing'),
    'held',count(*) FILTER (WHERE status='needs_review'),
    'failed',count(*) FILTER (WHERE status='failed'),
    'unknown',count(*) FILTER (WHERE status IS NULL OR status NOT IN ('completed','queued','processing','needs_review','failed')),
    'locked',count(*) FILTER (WHERE locked_at IS NOT NULL))
    FROM public.ai_jobs WHERE job_type='document_summary'),
  'scans',(SELECT jsonb_build_object('pending',count(*) FILTER (WHERE scan_status='pending'),
    'failed',count(*) FILTER (WHERE scan_status='failed'),'infected',count(*) FILTER (WHERE scan_status='infected'),
    'unknown',count(*) FILTER (WHERE scan_status IS NULL OR scan_status NOT IN ('pending','clean','infected','failed','deleted')))
    FROM public.documents),
  'writer_grants',(SELECT jsonb_object_agg(actor || '.' || target,jsonb_build_object(
    'insert',has_any_column_privilege(actor,target,'INSERT'),'update',has_any_column_privilege(actor,target,'UPDATE'),
    'delete',has_table_privilege(actor,target,'DELETE'),'truncate',has_table_privilege(actor,target,'TRUNCATE')))
    FROM unnest(ARRAY['anon','authenticated','service_role']) actor
    CROSS JOIN unnest(ARRAY['public.ai_jobs','public.documents']) target),
  'provider_quiescence_verified',false,'legacy_writer_coverage_verified',false,
  'ready_for_cutover',false,'cleanup_authorized',false) AS inventory;
COMMIT;
