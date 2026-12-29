// Pure rendering only. The ledger records the original, unwrapped source.
import assert from 'node:assert/strict';
import {sha} from './pr211-versioned-package.mjs';

export function transaction({version,name,sql}) {
  assert.match(version,/^\d{14}$/);
  assert.match(name,/^[a-z0-9_]+$/);
  assert.equal(sql.match(/^BEGIN;$/gm)?.length,1);
  assert.equal(sql.match(/^COMMIT;$/gm)?.length,1);
  assert.match(sql,/\nCOMMIT;\s*$/);
  assert.ok(!sql.includes('$pr211_source$'));
  const record="INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ("+
    "'"+version+"','"+name+"',ARRAY[$pr211_source$"+sql+"$pr211_source$]);\n";
  // A callback preserves dollar signs and replacement tokens in function bodies.
  return sql.replace(/\nCOMMIT;\s*$/,()=> '\n'+record+'COMMIT;\n');
}

export function transactionDigest(rows) {
  assert.equal(rows.length,83);
  return sha(JSON.stringify(rows.map(r=>[r.version,sha(transaction(r))])));
}
