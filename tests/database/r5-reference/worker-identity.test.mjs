import test from "node:test";
import assert from "node:assert/strict";
import { confirmWorker } from "./worker-identity.mjs";

const fake = (extra = {}) => "fake." + Buffer.from(JSON.stringify({
  ref: "qgrertkqbwanerqqemph", role: "service_role",
  exp: Math.floor(Date.now() / 1000) + 3600, ...extra,
})).toString("base64url") + ".fake";

for (const [name, token] of Object.entries({
  missing: undefined, whitespace: fake()+" ", opaque: "sb_secret_synthetic",
  malformed: "invalid", claims: "fake.invalid.fake", project: fake({ref:"other"}),
  role: fake({role:"anon"}), expired: fake({exp:1}), missingExpiry: fake({exp:null}),
})) test(name, async () => {
  let sent = false;
  const status = await confirmWorker(token, () => { sent = true; });
  assert.equal(sent,false);
  assert.notEqual(status,"confirmed");
});

const expected = "The requested job could not be confirmed.";
for (const [code, message, result] of [
  [405,expected,"confirmed"], [405,"wrong","unexpected worker reply"],
  [200,expected,"unexpected worker response"], [401,expected,"worker refused credentials"],
  [403,expected,"worker refused credentials"], [503,expected,"worker unavailable"],
  [302,expected,"unexpected worker response"], [0,"","worker check inconclusive"],
]) test("worker "+code+" "+result,async()=>{
  const calls=[];
  const resultCode = await confirmWorker(fake(),async (url,init)=>{
    calls.push([url,init.method,init.redirect,init.body,Object.keys(init.headers)]);
    if (!code) throw Error("unavailable");
    return Response.json({error:message},{status:code});
  });
  assert.deepEqual(calls,[["https://qgrertkqbwanerqqemph.supabase.co/functions/v1/ai-job-processor","GET","error",undefined,["Authorization"]]]);
  assert.equal(resultCode,result);
});
