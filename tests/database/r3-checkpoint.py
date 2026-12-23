"""Bounded PostgreSQL 17 checkpoint. Only ciphertext can leave the hosted runner."""
import hashlib
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import tempfile
import time
import uuid

os.umask(0o077)
secret = os.environ.pop('STAGING_PASSWORD', '')
real = sys.argv[1:] == ['--staging']
image = 'supabase/postgres@sha256:6291866b0f14119ba3c2e60231b9d893705b1d23b18607fd0738287cfeec8b39'
# Pin the pulled image by its local Docker image ID after checking the tag.
tag = 'supabase/postgres:17.6.1.011'
project = 'qgrertkqbwanerqqemph'
schemas = ('public', 'auth', 'storage', 'supabase_migrations')
table_names = ','.join("'"+s+"'" for s in schemas)
phase = 'environment'
containers = []
client = ['psql','-XqAt','-v','ON_ERROR_STOP=1']
recipient = Path('tests/database/r3-mac-recipient.txt')
tools = Path(os.environ['RUNNER_TEMP'])/'r3-tools'
sha = lambda b: hashlib.sha256(b).hexdigest()

def require(condition):
    if not condition:
        raise ValueError('checkpoint condition failed')

def run(args, data=None, env=None, timeout=150):
    result = sp.run(args,input=data,stdout=sp.PIPE,stderr=sp.PIPE,env=env,timeout=timeout)
    if result.returncode:
        # Never echo SQL, stderr, credentials, server responses or record content.
        for marker in (b'permission denied',b'authentication failed',b'certificate verify failed',
                       b'could not translate',b'connection refused',b'does not exist',
                       b'already exists',b'could not open extension',b'No such file',
                       b'violates foreign key',b'could not import',b'cannot be dumped'):
            if marker in result.stderr:
                print('Category:',marker.decode(),flush=True)
                break
        match = re.search(rb'(?:role|schema|extension|relation|type|function) "[a-zA-Z_][a-zA-Z0-9_.]{0,62}" (?:does not exist|already exists)',result.stderr)
        if match and phase in ('restore','clone setup'):
            print('Restore dependency:',match[0].decode(),flush=True)
        raise RuntimeError('command failed')
    return result.stdout

def start():
    name='r3-'+uuid.uuid4().hex
    run(['docker','run','--rm','-d','--network','none','--name',name,
         '-e','POSTGRES_USER=supabase_admin','-e','POSTGRES_DB=postgres','-e','POSTGRES_PASSWORD=postgres',tag])
    containers.append(name)
    for _ in range(75):
        try:
            require(local(name,'SELECT 1;')==b'1')
            return name
        except (RuntimeError,ValueError):
            time.sleep(1)
    raise TimeoutError()

def command(name):
    require(name in containers)
    return ['docker','exec','-i','-e','PGPASSWORD=postgres','-e','PGHOST=127.0.0.1',
            '-e','PGUSER=supabase_admin','-e','PGDATABASE=postgres',name]

def local(name,sql,dbname='postgres'):
    return run(command(name)+client+['-d',dbname],sql.encode()).strip()

def source_command(tool):
    if not real:
        return command(containers[0])+[tool],None
    env=dict(os.environ,PGPASSWORD=secret)
    return ['docker','run','--rm','-i','-v',str(tools/'ca.crt')+':/ca.crt:ro',
        '-e','PGPASSWORD','-e','PGSSLMODE=verify-full','-e','PGSSLROOTCERT=/ca.crt',
        '-e','PGHOST=aws-0-ca-central-1.pooler.supabase.com','-e','PGPORT=5432',
        '-e','PGUSER=postgres.'+project,'-e','PGDATABASE=postgres','-e','PGCONNECT_TIMEOUT=15',
        '--entrypoint',tool,tag],env

# Return only counts and catalog hashes. No row content is output by the comparison.
inventory = r"""
SET LOCAL search_path=pg_catalog;
SET LOCAL row_security=off;
SELECT 'ledger',count(*),md5(string_agg(version,',' ORDER BY version)) FROM supabase_migrations.schema_migrations;
SELECT 'files',count(*) FROM storage.objects;
SELECT format('SELECT %L,count(*) FROM ONLY %I.%I;',n.nspname||'.'||c.relname,n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN (SCHEMAS) AND c.relkind='r' ORDER BY n.nspname COLLATE "C",c.relname COLLATE "C"
\gexec
""".replace('SCHEMAS',table_names)
catalog=Path('tests/database/r3-staging-catalog.sql').read_text().split('SET LOCAL search_path=pg_catalog;')[1].split('COMMIT;')[0]
checksql=inventory+catalog

# pg_dump expands BETWEEN. PostgreSQL 17 reparses only the first nested AND
# as a flat AND. Undo exactly those three known prefixes on clone output only.
# The unmodified source still has to match all six pre-reviewed digests.
prefixes = (
    ('contact_submissions|Anyone can submit contact|PERMISSIVE|{anon,authenticated}|INSERT|(',
     '(length(first_name) >= 1) AND (length(first_name) <= 100)'),
    ('partner_submissions|Anyone can submit a partner application|PERMISSIVE|{anon,authenticated}|INSERT|(',
     '(length(organization_name) >= 1) AND (length(organization_name) <= 255)'),
    ('public.student_workflow_drafts|student_workflow_drafts_task_key_check|t|CHECK ((',
     '(char_length(task_key) >= 1) AND (char_length(task_key) <= 128)'),
)

def clone_checks():
    # Only trusted constant SQL literals. Preserve the entire remaining expression.
    branches=[]
    for header,terms in prefixes:
        flat=header+terms+' AND '
        nested=header+'('+terms+') AND '
        require("'" not in flat)
        branches.append(f"WHEN starts_with(v,'{flat}') THEN '{nested}' || substr(v,{len(flat)+1})")
    marker='FROM items GROUP BY k'
    require(catalog.count(marker)==1)
    return inventory+catalog.replace(marker,
        'FROM (SELECT k, CASE '+' '.join(branches)+' ELSE v END AS v FROM items) restored GROUP BY k')

# Verify the temporary restrictions inside the exported snapshot and again
# after pg_restore. Only the disposable fixture installs any policy here.
window = Path('tests/database/r3-window')
hold_check = (window/'check.sql.review').read_text()
require(sha(hold_check.encode())=='e25faed89a53e6f6298633f983ae35a0410b5ca65465b428cdac7dc047a6ff38')
policy_guard = hold_check.removeprefix('BEGIN READ ONLY;').strip().removesuffix('ROLLBACK;') + """
DO $rls$ BEGIN
  IF (SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass) IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Missing storage row security'; END IF;
END $rls$;
"""
def verify_window():
    # Same read-only checks as the hold job. Use fresh connections, never log receipts.
    run(['node',str(window/'sites.mjs')])
    sql=run(['node',str(window/'pair.mjs'),'sql'])
    require(sha(sql)=='63fa9b974a0b681f834908b5a5dd37e98f60971aadd6787f2f9c7b438e81633f')
    def observe():
        args,env=source_command('psql')
        return run(args+client[1:],sql,env=env)
    first=observe()
    time.sleep(5)
    run(['node',str(window/'pair.mjs'),'compare'],first+observe())

def capture():
    global phase
    phase='read-only connection'
    args,env=source_command('psql')
    with sp.Popen(args+client[1:],stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.DEVNULL,env=env) as connection:
        try:
            def send(text):
                connection.stdin.write((text+'\n').encode())
                connection.stdin.flush()
            send("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout='60s'; SET LOCAL idle_in_transaction_session_timeout='240s'; SELECT pg_export_snapshot();")
            snapshot=connection.stdout.readline().strip().decode()
            require(re.fullmatch('[0-9A-Fa-f]+-[0-9A-Fa-f]+-[0-9]+',snapshot))
            phase='source inventory'
            send(policy_guard)
            send(checksql+"\nSELECT 'finished-r3';")
            lines=[]
            for line in connection.stdout:
                if line.strip()==b'finished-r3':
                    break
                lines.append(line)
            else:
                raise ValueError()
            summary=b''.join(lines).strip()
            require(lines[1].strip()==b'files|0')
            if real:
                require(lines[0].strip()==b'ledger|210|fb890263fc76e96318d0c53c764e7ac6')
                import json
                evidence=json.loads(Path('docs/production-readiness/evidence/r3-staging-verification-2026-12-15.json').read_text())
                require(evidence['staging_database']==project and summary.decode().splitlines()[-6:]==evidence['observed_catalog'])
            phase='consistent archive'
            args,env=source_command('pg_dump')
            dump=run(args+['-Fc','--no-password','--lock-wait-timeout=10s','--snapshot='+snapshot,
                         *['--schema='+s for s in schemas]],env=env)
            require(dump.startswith(b'PGDMP'))
            send('ROLLBACK;')
            return dump,summary
        finally:
            connection.stdin.close()
            connection.wait(timeout=15)

def main():
    global phase,secret
    require(os.environ.get('GITHUB_ACTIONS')=='true' and sys.argv[1:] in (['--staging'],['--fictional']))
    require(os.environ['GITHUB_REPOSITORY']=='iWAVYx/transitionpathfinder-ai')
    require(os.environ['GITHUB_REF']=='refs/heads/codex/ppt-output-quality-print')
    require(bool(secret)==real)
    require(sha(recipient.read_bytes())=='98575cb72f43f6ea054a6da1302afd18d486e55efb76fbeb6c5da98af3c1aa57')
    require(run(['docker','image','inspect',tag,'--format','{{.Id}}']).decode().strip()==image.split('@')[1])
    if not real:
        phase='canonical rehearsal'
        import json
        src=start()
        bootstrap=run(['node','--input-type=module','-e',"""
          import {schemaStages} from './tests/database/run-document-grant-full-schema.mjs';
          import {readFileSync} from 'node:fs';
          console.log(schemaStages(readFileSync('.github/workflows/migration-replay.yml','utf8'))[0].run);
        """])
        run(command(src)+['bash','-eu'],bootstrap)
        prefix=json.loads(Path('docs/production-readiness/proposals/pr211-release-candidate.json').read_text())['canonical'][:210]
        require(len(prefix)==210)
        for i,row in enumerate(prefix):
            phase='canonical migration '+str(i+1)
            content=Path(row['path']).read_bytes()
            require(sha(content)==row['sha256'])
            run(command(src)+client+['-U','postgres'],content)
        phase='fixture'
        local(src,"""CREATE SCHEMA IF NOT EXISTS supabase_migrations;
          CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY);
          INSERT INTO supabase_migrations.schema_migrations VALUES ('fictional');
          CREATE TABLE public.r3_sample (id integer PRIMARY KEY, label text);
          INSERT INTO public.r3_sample VALUES (1,'Fictional');
          ALTER TABLE public.r3_sample ENABLE ROW LEVEL SECURITY;
          CREATE POLICY r3_view ON public.r3_sample FOR SELECT TO authenticated USING (false);
          CREATE ROLE staging_billing_verifier NOLOGIN;
          GRANT SELECT ON public.r3_sample TO authenticated, staging_billing_verifier;""")
        fixture=(window/'hold.sql.review').read_text()
        require(sha(fixture.encode())=='5564aacb84b22072d39b8b275c8f86347eebf2ea34a1a25598e42d5b1c112564')
        local(src,'ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;'+
              fixture[fixture.index('CREATE POLICY'):fixture.index('DO $verify$')])
    else:
        phase='verify frozen staging'
        verify_window()
    dump,summary=capture()
    secret=''
    phase='authenticated encryption'
    with tempfile.TemporaryDirectory() as tmp:
        testkey=Path(tmp)/'testkey'
        run([str(tools/'age-keygen'),'-o',str(testkey)])
        pub=run([str(tools/'age-keygen'),'-y',str(testkey)]).decode().strip()
        # This ephemeral copy never leaves the runner. Only the Mac can open the export.
        encrypted=run([str(tools/'age'),'-r',pub],dump)
        recovered=run([str(tools/'age'),'-d','-i',str(testkey)],encrypted)
        require(sha(dump)==sha(recovered))
    phase='clone setup'
    clone=start()
    # Logical dumps reference cluster roles. Recreate only the grant target in the disposable clone.
    local(clone,'CREATE ROLE staging_billing_verifier NOLOGIN;')
    local(clone,'CREATE DATABASE r3_recovery TEMPLATE template0;')
    # Only the fresh, isolated template0 database. Never drop a nonempty schema.
    local(clone,"""CREATE SCHEMA IF NOT EXISTS extensions;
        CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
        CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
        CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
        DROP SCHEMA public RESTRICT;
        CREATE SCHEMA IF NOT EXISTS realtime;
        CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULL::text $$;""",'r3_recovery')
    phase='restore'
    run(command(clone)+['pg_restore','--single-transaction','--exit-on-error','-d','r3_recovery'],recovered)
    phase='restore policy check'
    local(clone,'BEGIN READ ONLY;'+policy_guard+'ROLLBACK;','r3_recovery')
    print('Verified all three temporary storage policies and row security on snapshot and restore.')
    phase='restored inventory'
    after=local(clone,'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n'+checksql+'\nROLLBACK;','r3_recovery')
    require(local(clone,"SELECT rolcanlogin FROM pg_roles WHERE rolname='staging_billing_verifier';",'r3_recovery')==b'f')
    if not real:
        require(local(clone,"SELECT has_table_privilege('staging_billing_verifier','public.r3_sample','SELECT');",'r3_recovery')==b't')
    if after!=summary:
        # No normalization of the dump, the live inventory or the database.
        after=local(clone,'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n'+clone_checks()+'\nROLLBACK;','r3_recovery')
        if after==summary:
            print('Verified known PostgreSQL AND grouping differences against the original catalog.')
    if after!=summary:
        before_lines=summary.splitlines()
        after_lines=after.splitlines()
        if before_lines[:-6]!=after_lines[:-6]:
            print('Category: inventory mismatch')
        for i,label in enumerate(('cols','constraints','fn','grants','pol','trg')):
            if before_lines[-6:][i:i+1]!=after_lines[-6:][i:i+1]:
                print('Category: catalog mismatch',label)
    require(after==summary)
    phase='Mac encryption'
    ciphertext=run([str(tools/'age'),'-R',str(recipient)],recovered)
    require(ciphertext.startswith(b'age-encryption.org/v1'))
    if real:
        dest=Path(os.environ['RUNNER_TEMP'])/'r3-staging.dump.age'
        with dest.open('xb') as f:
            f.write(ciphertext)
    print('Verified isolated restore. Four schemas, all table counts, ledger IDs, six catalog comparisons and empty object inventory.')
    print('Archive SHA256',sha(recovered))
    print('Ciphertext SHA256',sha(ciphertext))

if __name__=='__main__':
    try:
        main()
    except Exception as error:
        print('Stopped during',phase,type(error).__name__)
        sys.exit(1)
    finally:
        for container in containers:
            sp.run(['docker','rm','-fv',container],stdout=sp.DEVNULL,stderr=sp.DEVNULL)
