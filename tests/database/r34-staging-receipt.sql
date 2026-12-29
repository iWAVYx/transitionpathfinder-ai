-- Run only after independently verifying the staging project and session.
-- Returns hashes and bounded session checks, never SQL bodies or row contents.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog;
SET LOCAL statement_timeout='30s';
SET LOCAL lock_timeout='5s';
SET LOCAL row_security=off;
WITH history AS (
  SELECT row_number() OVER (ORDER BY version COLLATE "C") AS n, version, name, statements
  FROM supabase_migrations.schema_migrations
), state AS (
  SELECT count(*) AS total,
    md5(string_agg(version,',' ORDER BY n) FILTER (WHERE n<=210)) AS versions,
    encode(sha256(convert_to((jsonb_agg(jsonb_build_array(version,name,statements)
      ORDER BY n) FILTER (WHERE n<=210))::text,'UTF8')),'hex') AS prefix,
    coalesce(jsonb_agg(version ORDER BY n) FILTER (WHERE n<=210 AND
      coalesce(cardinality(statements),0)=0),'[]'::jsonb) AS missing,
    coalesce(jsonb_agg(jsonb_build_array(version,name,
      CASE WHEN array_ndims(statements)=1 AND array_lower(statements,1)=1 AND cardinality(statements)=1
        THEN encode(sha256(convert_to(statements[1],'UTF8')),'hex') END)
      ORDER BY n) FILTER (WHERE n>210),'[]'::jsonb) AS suffix
  FROM history
)
SELECT to_jsonb(state) || jsonb_build_object(
  'server',current_setting('server_version_num'),
  'ordinary',NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user),
  'role',CASE
    WHEN session_user='postgres' AND current_user='postgres' THEN 'postgres'
    WHEN session_user='supabase_admin' AND current_user='supabase_admin' THEN 'supabase_admin'
    WHEN session_user='supabase_admin' AND current_user='postgres' THEN 'admin_as_postgres'
    ELSE 'unverified' END,
  'ledger_access',has_schema_privilege(current_user,'supabase_migrations','USAGE')
    AND has_table_privilege(current_user,'supabase_migrations.schema_migrations','INSERT')
    AND NOT row_security_active('supabase_migrations.schema_migrations'::regclass)
) AS receipt FROM state;
COMMIT;
