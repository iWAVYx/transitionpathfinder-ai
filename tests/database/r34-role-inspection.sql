-- Isolated staging only. No role switches, DDL, work items or application rows.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog;
SET LOCAL row_security=off;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
SELECT json_build_object(
 'read_only',current_setting('transaction_read_only')='on',
 'expected_server',current_setting('server_version_num')='170006',
 'expected_login',session_user='postgres' AND current_user='postgres',
 'ordinary',NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user),
 'admin_session',session_user='supabase_admin',
 'public_usage',has_schema_privilege(current_user,'public','USAGE'),
 'public_create',has_schema_privilege(current_user,'public','CREATE'),
 'ledger_usage',has_schema_privilege(current_user,'supabase_migrations','USAGE'),
 'ledger_read',has_table_privilege(current_user,'supabase_migrations.schema_migrations','SELECT')
   AND NOT row_security_active('supabase_migrations.schema_migrations'::regclass),
 'ledger_insert',has_table_privilege(current_user,'supabase_migrations.schema_migrations','INSERT'),
 'storage_usage',has_schema_privilege(current_user,'storage','USAGE'),
 'storage_policy_owner',pg_has_role(current_user,(SELECT relowner FROM pg_class WHERE oid='storage.objects'::regclass),'USAGE'),
 'policy_module',coalesce(nullif(current_setting('supautils.version',true),'') IS NOT NULL,false),
 'policy_setting',nullif(current_setting('supautils.policy_grants',true),'') IS NOT NULL,
 'policy_delegation',coalesce(
    (nullif(current_setting('supautils.policy_grants',true),'')::jsonb -> current_user::text)
      @> '["storage.objects"]'::jsonb,false),
 'storage_trigger',has_table_privilege(current_user,'storage.objects','TRIGGER'),
 'storage_rls',(SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass),
 'storage_columns', (SELECT count(*)=3 FROM pg_attribute
   WHERE attrelid='storage.objects'::regclass AND NOT attisdropped AND attname IN ('id','name','bucket_id')),
 'new_controls_absent',to_regclass('public.document_operation_control') IS NULL
   AND to_regclass('public.document_upload_attempts') IS NULL,
 'expected_prefix',(SELECT count(*)=210 AND md5(string_agg(version,',' ORDER BY version))='fb890263fc76e96318d0c53c764e7ac6'
    FROM supabase_migrations.schema_migrations)
);
ROLLBACK;
