import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {rmSync,writeFileSync,renameSync,symlinkSync,unlinkSync} from 'node:fs';
import {prepareOrder,verifyOrder} from './r3-ordered-review.mjs';
import {prepareBundle} from './r2-staging-bundle.mjs';
import {transaction,transactionDigest} from './pr211-materialize-transactions.mjs';
import {read,sha} from './pr211-versioned-package.mjs';
import {stagingRows} from './r3-staging-profile.mjs';
const {PGlite}=await import(process.env.PATHWAY_HISTORY_PGLITE_MODULE
  ? pathToFileURL(process.env.PATHWAY_HISTORY_PGLITE_MODULE).href : '@electric-sql/pglite');

test('Every staging transaction binds to the same reviewed source, session and order',async t=>{
  const bundle=prepareBundle();
  t.after(()=>rmSync(bundle,{recursive:true,force:true}));
  const {directory:dir,order_sha256}=prepareOrder(bundle);
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const index=JSON.parse(read(join(dir,'order.json')));
  assert.equal(index.session,'postgres');
  assert.equal(index.superuser,false);
  assert.equal(index.hosted_authorized,false);
  assert.equal(index.ready_for_cutover,false);
  assert.equal(index.entries.length,83);
  assert.deepEqual(index.entries.filter(x=>x.preflight).map(x=>x.entry),[35]);
  const rows=stagingRows();
  assert.equal(transactionDigest(rows),index.transaction_sha256);
  assert.equal(rows[35].paths.length,4);
  for(const [i,r] of rows.entries()){
    const e=index.entries[i];
    assert.deepEqual([e.entry,e.version,e.before,e.after],[i+1,r.version,i,i+1]);
    assert.equal(e.source_sha256,sha(r.sql));
    const sql=read(join(dir,e.file));
    assert.equal(sql.split('$pr211_source$')[1],r.sql);
    assert.equal(e.transaction_sha256,sha(sql));
    assert.equal(transaction(r),sql);
  }
  const target=join(dir,index.entries[35].file);
  const original=read(target);
  for(const kind of ['extra','missing','modified','link','reordered'])await t.test('Stop on '+kind,()=>{
    const extra=join(dir,'extra');
    const order=join(dir,'order.json');
    const text=read(order);
    if(kind==='extra')writeFileSync(extra,'');
    if(kind==='missing')unlinkSync(target);
    if(kind==='modified')writeFileSync(target,original+' ');
    if(kind==='link'){renameSync(target,extra);symlinkSync(extra,target);}
    if(kind==='reordered')writeFileSync(order,JSON.stringify({...index,entries:[...index.entries].reverse()}));
    assert.throws(()=>verifyOrder(bundle,dir));
    rmSync(target,{force:true});rmSync(extra,{force:true});
    writeFileSync(target,original);writeFileSync(order,text);
  });
  assert.equal(verifyOrder(bundle,dir),order_sha256);
});
test('Failed ledger insert rolls back the change. Quoted text round-trips intact.',async()=>{
  const db=new PGlite();
  try{
    await db.exec('CREATE SCHEMA supabase_migrations; CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY,name text,statements text[]); CREATE TABLE changes(id int)');
    const row={name:'fiction',version:'20261216000000',sql:"BEGIN;\nINSERT INTO changes VALUES(1);\n-- $& $$ ' quotes\nCOMMIT;\n"};
    await db.exec(transaction(row));
    await assert.rejects(db.exec(transaction(row)),/duplicate key/);
    await db.exec('ROLLBACK');
    assert.deepEqual((await db.query('SELECT * FROM changes')).rows,[{id:1}]);
    assert.equal((await db.query('SELECT statements[1] AS body FROM supabase_migrations.schema_migrations')).rows[0].body,row.sql);
    for(const sql of [row.sql+'SELECT 1;',row.sql+row.sql,'-- $pr211_source$\n'+row.sql])
      assert.throws(()=>transaction({...row,sql}));
  } finally {await db.close();}
});
