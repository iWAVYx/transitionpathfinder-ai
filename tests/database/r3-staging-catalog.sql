BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='25s';
SET LOCAL row_security=off;
SET LOCAL search_path=pg_catalog;
WITH items AS (
SELECT 'cols' k,concat_ws('|',table_name,column_name,udt_name,is_nullable,column_default) v FROM information_schema.columns WHERE table_schema='public'
UNION ALL SELECT 'pol',concat_ws('|',tablename,policyname,permissive,roles,cmd,qual,with_check) FROM pg_policies WHERE schemaname='public'
UNION ALL SELECT 'fn',concat_ws('|',p.oid::regprocedure,md5(prosrc),prosecdef,proconfig,has_function_privilege('anon',p.oid,'EXECUTE'),has_function_privilege('authenticated',p.oid,'EXECUTE'),has_function_privilege('service_role',p.oid,'EXECUTE')) FROM pg_proc p WHERE pronamespace='public'::regnamespace AND prokind='f' AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND deptype='e')
UNION ALL SELECT 'trg',pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)
UNION ALL SELECT 'constraints',concat_ws('|',conrelid::regclass,conname,convalidated,pg_get_constraintdef(oid)) FROM pg_constraint WHERE connamespace='public'::regnamespace
UNION ALL SELECT 'grants',concat_ws('|',table_name,grantee,privilege_type) FROM information_schema.table_privileges WHERE table_schema='public' AND grantee IN ('anon','authenticated','service_role','PUBLIC')
)
SELECT k,count(*),md5(string_agg(v,E'\n' ORDER BY v COLLATE "C")) FROM items GROUP BY k ORDER BY k;
COMMIT;
