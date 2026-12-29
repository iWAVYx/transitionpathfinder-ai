BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog;
WITH r AS (SELECT p.oid::regprocedure::text AS sig,md5(prosrc) AS body,md5(concat_ws('|',prosecdef,proconfig,has_function_privilege('anon',p.oid,'EXECUTE'),has_function_privilege('authenticated',p.oid,'EXECUTE'),has_function_privilege('service_role',p.oid,'EXECUTE'))) AS access FROM pg_proc p WHERE pronamespace='public'::regnamespace AND prokind='f' AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND deptype='e'))
SELECT sig,body,access FROM r ORDER BY sig COLLATE "C";
COMMIT;
