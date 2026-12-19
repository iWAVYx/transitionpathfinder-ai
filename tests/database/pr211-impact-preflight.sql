-- Offline review draft for the recorded staging prefix only. Confirm project separately.
-- Aggregate counts and ledger metadata only. Never use for repair or cleanup.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $review$
DECLARE rel regclass;
BEGIN
  IF current_setting('transaction_read_only') <> 'on' OR current_setting('transaction_isolation') <> 'repeatable read' THEN
    RAISE EXCEPTION 'Read-only snapshot required';
  END IF;
  FOREACH rel IN ARRAY ARRAY['public.documents'::regclass,'public.students'::regclass,
    'public.document_pipeline_runs'::regclass,'storage.objects'::regclass,
    'auth.users'::regclass,'supabase_migrations.schema_migrations'::regclass] LOOP
    EXECUTE format('LOCK TABLE %s IN ACCESS SHARE MODE',rel);
    IF NOT has_table_privilege(current_user,rel,'SELECT') OR row_security_active(rel)
       OR NOT EXISTS (SELECT FROM pg_class WHERE oid=rel AND relkind IN ('r','p')) THEN
      RAISE EXCEPTION 'Complete relation visibility required';
    END IF;
  END LOOP;
  IF (SELECT count(*)<>210 OR count(version)<>210 OR
      md5(string_agg(version,',' ORDER BY version)) IS DISTINCT FROM 'fb890263fc76e96318d0c53c764e7ac6'
      FROM supabase_migrations.schema_migrations)
      OR to_regclass('public.document_upload_attempts') IS NOT NULL
      OR to_regclass('public.document_operation_control') IS NOT NULL THEN
    RAISE EXCEPTION 'Ledger or installation differs from reviewed staging prefix';
  END IF;
END; $review$;
SELECT jsonb_build_object(
  'ledger', (SELECT jsonb_agg(jsonb_build_object('version',version,
    'statement_digest',CASE WHEN cardinality(statements)>0 THEN md5(statements::text) END)
    ORDER BY version) FROM supabase_migrations.schema_migrations),
  'missing_student',count(*) FILTER(WHERE s.id IS NULL),
  'missing_uploader',count(*) FILTER(WHERE u.id IS NULL),
  'missing_required_acknowledgement',count(*) FILTER(WHERE d.consent_required IS NOT FALSE AND d.consent_acknowledged_at IS NULL),
  'retention_review',count(*) FILTER(WHERE d.archived_at IS NOT NULL OR d.deleted_at IS NOT NULL),
  'unlinked_objects',(SELECT count(*) FROM storage.objects o WHERE o.bucket_id='student-documents'
    AND NOT EXISTS(SELECT FROM public.documents x WHERE x.storage_path=o.name)),
  'pipeline_scope_mismatch',(SELECT count(*) FROM public.document_pipeline_runs r
    LEFT JOIN public.documents x ON x.id=r.document_id WHERE x.id IS NULL OR x.student_id IS DISTINCT FROM r.student_id),
  'missing_extraction_prompt',(SELECT count(*) FROM public.document_pipeline_runs
    WHERE stage='extract' AND nullif(btrim(prompt_version),'') IS NULL),
  'ready_for_cutover',false,'cleanup_authorized',false
) AS impact
FROM public.documents d LEFT JOIN public.students s ON s.id=d.student_id LEFT JOIN auth.users u ON u.id=d.uploaded_by;
COMMIT;
