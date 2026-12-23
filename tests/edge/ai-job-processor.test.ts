import plan from "../../docs/production-readiness/proposals/document-storage-provider-probe-plan.json" with { type: "json" };
// Real entrypoint, fully intercepted IO. Run without --allow-net; neither a
// provider nor a hosted database/storage request is permitted by Deno.
let url="https://fictional-staging.invalid",key="fictional-service-token";
Deno.env.set("SUPABASE_URL",url);Deno.env.set("SUPABASE_SERVICE_ROLE_KEY",key);Deno.env.set("LOVABLE_API_KEY","fictional-gateway-token");
let queueReads=0, bounded=false, mismatch="", providerFailure="", transportFaults=0;
let handler:(req:Request)=>Promise<Response>;
Object.defineProperty(Deno,"serve",{configurable:true,value:(fn:typeof handler)=>{handler=fn;return {};}});
const uuid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
let text="Jamie Example reports progress on 4 of 5 tasks. Email jamie@example.test. Proposed weekly practice.";
const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
let hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
let path=`${uuid(3)}/nonce-privacy-safe-document.txt`;
type Scenario="success"|"missing-rpc"|"changed-bytes"|"revoked-after-ai"|"uncertain-commit"|"bad-model"|"retired-object"|"missing-mime"|"paused"|"missing-handoff"|"lost-atomic-claim"|"malformed-atomic-claim"|"lost-finish"|"malformed-finish"|"lost-claim"|"foreign-claim"|"foreign-actor-claim"|"foreign-student-claim"|"extra-claim-field"|"changed-source-after-claim";
let scenario:Scenario="success",status="queued",at="",attempt=0,ai=0,reads=0,commits=0,stored:any=null,prompt="",unexpected:string[]=[];
let claims=0,begins=0,finishes=0,files=0,operation="",operationState="none";
function reset(next:Scenario){claims=0;begins=0;finishes=0;files=0;operation="";operationState="none";scenario=next;status="queued";at="";attempt=0;ai=0;reads=0;commits=0;stored=null;prompt="";unexpected=[];}
const json=(body:unknown,code=200)=>new Response(JSON.stringify(body),{status:code,headers:{"Content-Type":"application/json"}});
const output=()=>({key_findings:["Reported progress on 4 of 5 tasks."],strengths_identified:[],needs_identified:[],goals_identified:["Proposed weekly practice."],important_dates:[],missing_information:["No observation dates."],recommended_followups:["Confirm progress with the team."]});
function source(){return {schema:"verified-document-summary-source-v1",job_id:uuid(1),claim_at:at,claim_attempt:attempt,document_id:uuid(2),student_id:uuid(3),actor_id:uuid(4),object_id:uuid(5),object_version:"version-one",storage_path:path,content_sha256:hash,context:{studentFirstName:"Jamie",studentLastName:"Example",schoolName:null,dateOfBirth:null}};}
globalThis.fetch=async(input:RequestInfo|URL,init?:RequestInit)=>{
  const target=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url),method=init?.method??"GET";
  if(init?.redirect!=="error")transportFaults++;
  const body=init?.body?JSON.parse(String(init.body)):null;
  if(target.href==="https://ai.gateway.lovable.dev/v1/chat/completions"){
    if(operationState!=="active")throw Error("Provider work outside admitted operation");
    ai++;
    if (!init?.signal) transportFaults++;
    if (providerFailure==="timeout") throw new DOMException("PRIVATE timeout","TimeoutError");
    if (providerFailure==="redirect") return new Response(null,{status:307});
    if (providerFailure==="gateway") return json({error:"PRIVATE error"},503);
    if (providerFailure==="denied") return json({error:"PRIVATE"},401);
    if (providerFailure==="limited") return new Response("PRIVATE",{status:429,headers:{"Retry-After":"1"}});
    if (providerFailure==="no-content") return new Response(null,{status:204});
    if (providerFailure==="empty-choices") return json({choices:[]});
    if (providerFailure==="refused") return json({choices:[{message:{refusal:"PRIVATE"}}]});
    if (providerFailure==="lost-body") return new Response("{");
    prompt=JSON.stringify(body);return json({choices:[{message:{content:JSON.stringify(scenario==="bad-model"?{raw:"Unstructured"}:output())}}]});
  }
  if(target.origin!==url){unexpected.push(target.origin);throw Error("Unexpected network destination");}
  if(target.pathname==="/rest/v1/ai_jobs"){
    if(method==="GET"){
      queueReads++;
      const match=target.searchParams;
      if (match.get("status")!=="eq.queued" || (bounded ?
        match.get("id")!=="eq."+uuid(1)||match.get("job_type")!=="eq.document_summary"||
        match.get("attempts")!=="eq.0"||match.get("limit")!=="1" :
        match.get("limit")!=="5")) unexpected.push("incorrect queue selection");
      const row={status,...{id:uuid(1),student_id:uuid(3),triggered_by_user_id:uuid(4),job_type:"document_summary",input_source:{document_id:uuid(2),title:"UNTRUSTED TITLE",document_text:"UNTRUSTED QUEUED TEXT",storage_path:"untrusted/path"},attempts:attempt}};
      if(mismatch==="empty"||status!=="queued") return json([]);
      if(mismatch==="multiple") return json([row,row]);
      if(mismatch==="error") return json({message:"PRIVATE queue error"},500);
      if(mismatch==="id") row.id=uuid(9);
      if(mismatch==="type") row.job_type="other";
      if(mismatch==="attempt") row.attempts=1;
      if(mismatch==="state") row.status="processing";
      return json([row]);
    }
    if(method==="PATCH"&&body.status==="processing"){unexpected.push("legacy summary claim");throw Error("Legacy PATCH claim is forbidden");}
    if(method==="PATCH"){
      if(target.searchParams.get("status")!=="eq.processing"||target.searchParams.get("locked_at")!==`eq.${at}`||target.searchParams.get("attempts")!==`eq.${attempt}`)throw Error("Missing completion-race filters");
      if(status==="processing"){status=body.status;at="";}
      return new Response(null,{status:204});
    }
  }
  if(target.pathname==="/rest/v1/rpc/claim_admitted_document_summary"){
    claims++;if(body._job_id!==uuid(1)||body._expected_attempt!==attempt||status!=="queued")throw Error("Wrong atomic claim identity");
    if(scenario==="paused"||scenario==="missing-handoff")return json({code:scenario==="paused"?"55000":"PGRST202",message:"PRIVATE handoff detail"},400);
    // Model the committed SQL transaction: job claim and admission both exist
    // even when the response is lost or invalid. No provider work occurs here.
    status="processing";at="2026-10-30T12:00:00.000Z";attempt++;begins++;operation=uuid(7);operationState="active";
    if(scenario==="lost-atomic-claim"||scenario==="lost-claim")throw Error("PRIVATE lost atomic handoff reply");
    return json({schema:"document-summary-operation-claim-v1",job_id:scenario==="foreign-claim"?uuid(9):uuid(1),claim_at:at,claim_attempt:attempt,actor_id:scenario==="foreign-actor-claim"?uuid(9):uuid(4),student_id:scenario==="foreign-student-claim"?uuid(9):uuid(3),document_id:uuid(2),object_id:uuid(5),object_version:"version-one",storage_path:path,content_sha256:hash,...(scenario==="extra-claim-field"?{context:"PRIVATE"}:{}),operation_id:operation,receipt_id:scenario==="malformed-atomic-claim"?"invalid":uuid(8),revision:2});
  }
  if(target.pathname==="/rest/v1/rpc/begin_document_operation"){unexpected.push("second admission");throw Error("A claimed summary cannot begin another operation");}
  if(target.pathname==="/rest/v1/rpc/finish_document_operation"){
    finishes++;if(body._actor_id!==uuid(4)||body._operation_id!==operation||body._receipt_id!==uuid(8))throw Error("Wrong summary completion identity");
    operationState=body._outcome;
    if(scenario==="lost-finish")throw Error("PRIVATE lost finish reply");
    return json(scenario==="malformed-finish"?{}:{schema:"document-operation-finished-v1",operation_id:operation,state:body._outcome});
  }
  if(target.pathname==="/rest/v1/rpc/read_verified_document_summary_source"){
    reads++;if(operationState!=="active")throw Error("Source metadata read outside admitted work");
    if(scenario==="missing-rpc")return json({code:"PGRST202",message:"PRIVATE missing RPC details"},404);
    if(scenario==="revoked-after-ai"&&ai>0)return json({code:"42501",message:"PRIVATE access details"},403);
    if(body._claim_at!==at||body._attempt!==attempt||body._job_id!==uuid(1))throw Error("Wrong source lease");
    return json(scenario==="changed-source-after-claim"?{...source(),document_id:uuid(9)}:source());
  }
  if(target.pathname.startsWith("/storage/v1/object/info/student-documents/")){files++;return json({id:uuid(5),version:"version-one",name:path,bucket_id:"student-documents",size:new Blob([text]).size,content_type:scenario==="missing-mime"?undefined:"text/plain; charset=utf-8",archived_at:scenario==="retired-object"?"2026-10-27T12:00:00Z":null,is_delete_marker:false,is_versioned:true});}
  if(target.pathname===`/storage/v1/object/student-documents/${path}`||target.pathname===`/storage/v1/object/authenticated/student-documents/${path}`){files++;return new Response(scenario==="changed-bytes"?"x".repeat(new Blob([text]).size):text);}
  if(target.pathname==="/rest/v1/rpc/complete_verified_document_summary"){
    commits++;if(body._claim_at!==at||body._attempt!==attempt)throw Error("Wrong completion lease");
    status="completed";stored=body._payload;
    if(scenario==="uncertain-commit")throw Error("PRIVATE transport lost after commit");
    return json({schema:"verified-document-summary-commit-v1",job_id:uuid(1),status:"completed",document_id:uuid(2),student_id:uuid(3),actor_id:uuid(4),content_sha256:hash});
  }
  if(["/rest/v1/document_pipeline_runs","/rest/v1/feed_events","/rest/v1/notifications"].includes(target.pathname)){if(JSON.stringify(body).includes(uuid(7))||JSON.stringify(body).includes(uuid(8))||JSON.stringify(body).includes("receipt_id")||JSON.stringify(body).includes("summary_operation"))throw Error("Private capability in bookkeeping");return new Response(null,{status:204});}
  unexpected.push(`${method} ${target.pathname}`);throw Error("Unexpected request");
};
await import("../../supabase/functions/ai-job-processor/index.ts");
const batchHandler=handler!;
const fixtureURL=url;
const stagingURL="https://qgrertkqbwanerqqemph.supabase.co";
Deno.env.set("SUPABASE_URL",stagingURL);
await import("../../supabase/functions/ai-job-processor/index.ts?isolated");
const selectedHandler=handler!;
handler=batchHandler;
Deno.env.set("SUPABASE_URL",fixtureURL);
const invoke=()=>handler(new Request("https://worker.invalid",{method:"POST",headers:{Authorization:`Bearer ${key}`}}));
function assert(value:unknown,message:string){if(!value)throw Error(message);}
Deno.test("actual handler submits verified redacted text and commits once",async()=>{
  reset("success");const response=await invoke();const result=await response.json();assert(result.processed[0]?.ok===true,"Expected success");assert(status==="completed"&&ai===1&&commits===1,"Expected one generation/commit");
  assert(prompt.includes("4 of 5 tasks"),"Missing actual file text");for(const privateText of ["Jamie Example","jamie@example.test","UNTRUSTED TITLE","UNTRUSTED QUEUED TEXT","untrusted/path",path,uuid(2)])assert(!prompt.includes(privateText),"Untrusted/private metadata reached provider");
  assert(stored?._source?.content_sha256===hash,"Missing source lineage");assert(unexpected.length===0,"Unexpected IO");
});
for(const next of ["missing-rpc","changed-bytes","retired-object","missing-mime"] as const)Deno.test(`actual handler stops ${next} before AI and does not requeue`,async()=>{
  reset(next);const result=await (await invoke()).json();assert(result.processed[0]?.ok===false,"Expected failure");assert(ai===0&&commits===0&&status==="needs_review","Expected no AI and manual review");
  const again=await(await invoke()).json();assert(again.count===0&&ai===0,"Must not auto-repeat");assert(!JSON.stringify(result).includes("PRIVATE"),"Private diagnostics leaked");assert(unexpected.length===0,"Unexpected IO");
});
Deno.test("actual handler refuses completion after noticed access loss",async()=>{
  reset("revoked-after-ai");await invoke();assert(ai===1&&commits===0&&status==="needs_review","Must stop without committing or retrying AI");assert(unexpected.length===0,"Unexpected IO");
});
Deno.test("actual handler preserves uncertain-but-completed state and does not repeat AI",async()=>{
  reset("uncertain-commit");const result=await(await invoke()).json();assert(result.processed[0]?.ok===false,"Completion must be uncertain");assert(status==="completed"&&ai===1&&commits===1,"Must preserve completed server state");
  await invoke();assert(ai===1&&commits===1,"Must not auto-repeat");assert(!JSON.stringify(result).includes("PRIVATE"),"Private diagnostics leaked");assert(unexpected.length===0,"Unexpected IO");
});
Deno.test("actual handler rejects unstructured model output",async()=>{
  reset("bad-model");await invoke();assert(ai===1&&commits===0&&status==="needs_review","Must not store unstructured output");assert(unexpected.length===0,"Unexpected IO");
});
Deno.test("actual handler requires service authorization before reading jobs",async()=>{
  reset("success");const response=await handler(new Request("https://worker.invalid",{method:"POST"}));assert(response.status===401&&reads===0&&ai===0,"Authorization must fail before processing");
});

Deno.test("actual handler completes the summary admission only after the verified commit",async()=>{
  reset("success");await invoke();assert(begins===1&&finishes===1&&operationState==="completed"&&status==="completed","Expected one settled operation");assert(unexpected.length===0,"Unexpected IO");
});
for(const next of ["paused","missing-handoff"] as const)Deno.test(`actual handler keeps ${next} queued before any file/provider work`,async()=>{
  reset(next);const result=await(await invoke()).json();assert(result.count===0,"No confirmed claim may dispatch");
  assert(claims===1&&begins===0&&finishes===0&&files===0&&ai===0&&commits===0&&status==="queued","Refused atomic claim must not mutate or dispatch");
  await invoke();assert(begins===0&&files===0&&ai===0,"Readiness checks cannot start work while refused");assert(!JSON.stringify(result).includes("PRIVATE")&&unexpected.length===0,"Unexpected/private IO");
});
for(const next of ["lost-atomic-claim","malformed-atomic-claim"] as const)Deno.test(`actual handler retains ${next} without file/provider work`,async()=>{
  reset(next);const result=await(await invoke()).json();assert(result.count===0,"Unconfirmed claim cannot dispatch");
  assert(claims===1&&begins===1&&finishes===0&&files===0&&ai===0&&commits===0&&status==="processing"&&operationState==="active","Committed admission must remain retained");
  await invoke();assert(claims===1&&begins===1&&ai===0,"Never reclaim a potentially committed handoff");assert(!JSON.stringify(result).includes("PRIVATE")&&unexpected.length===0,"Unexpected/private IO");
});
for(const next of ["lost-finish","malformed-finish"] as const)Deno.test(`actual handler preserves committed work after ${next}`,async()=>{
  reset(next);const result=await(await invoke()).json();assert(result.processed[0]?.ok===false,"Must not claim settled success");
  assert(begins===1&&finishes===1&&commits===1&&ai===1&&status==="completed","Never overwrite the verified server commit");
  await invoke();assert(commits===1&&ai===1&&finishes===1,"Never repeat provider, commit or finish");assert(unexpected.length===0,"Unexpected IO");
});
for(const next of ["lost-claim","foreign-claim"] as const)Deno.test(`actual handler retains ${next} without processing or replay`,async()=>{
  reset(next);await invoke();assert(status==="processing"&&begins===1&&claims===1&&files===0&&ai===0,"Unconfirmed claim must not dispatch");
  await invoke();assert(attempt===1&&begins===1&&claims===1&&ai===0,"No automatic claim replay");assert(unexpected.length===0,"Unexpected IO");
});
Deno.test("actual handler holds operation uncertainty when generation cannot commit",async()=>{
  reset("bad-model");await invoke();assert(status==="needs_review"&&operationState==="needs_review"&&begins===1&&finishes===1&&ai===1,"Both job and admitted work require review");assert(unexpected.length===0,"Unexpected IO");
});


for(const next of ["foreign-actor-claim","foreign-student-claim","extra-claim-field"] as const)Deno.test(`actual handler rejects ${next} before all source/file IO`,async()=>{
 reset(next);const result=await(await invoke()).json();assert(result.count===0&&reads===0&&files===0&&ai===0&&finishes===0,"Invalid atomic capability cannot dispatch or finish");assert(status==="processing"&&operationState==="active"&&claims===1&&begins===1,"Retain committed uncertain claim");await invoke();assert(claims===1&&ai===0,"No reattachment or provider replay");assert(!JSON.stringify(result).includes("PRIVATE")&&unexpected.length===0,"No private output or legacy IO");
});
Deno.test("actual handler holds source mismatch after claim without reading files",async()=>{
 reset("changed-source-after-claim");const result=await(await invoke()).json();assert(result.processed[0]?.ok===false&&reads===1&&files===0&&ai===0&&commits===0,"Source must match atomic binding before file IO");assert(begins===1&&finishes===1&&operationState==="needs_review"&&status==="needs_review","Retain both work and job for review");assert(unexpected.length===0,"Unexpected IO");
});

function selected(id:string|null=uuid(1), method="POST"){
  const headers=new Headers({Authorization:"Bearer "+key});
  if(id!==null)headers.set("X-Document-Summary-Job",id);
  return selectedHandler(new Request("https://worker.invalid",{headers,method}));
}
function isolated(name:string, check:()=>Promise<void>){
  Deno.test(name,async()=>{
    reset("success");url=stagingURL;bounded=true;queueReads=0;transportFaults=0;
    try {
      await check();
      assert(transportFaults===0 && unexpected.length===0,"Unexpected transport or queue scope");
    } finally {url=fixtureURL;bounded=false;mismatch="";providerFailure="";}
  });
}
isolated("staging requires an explicit first-attempt summary selector before reading the queue",async()=>{
  for(const id of [null,"","bad-id",uuid(1)+","+uuid(2)]) assert((await selected(id)).status===400,"Invalid selector");
  assert((await selected(uuid(1),"GET")).status===405,"Only POST may dispatch");
  assert(queueReads===0&&claims===0&&files===0&&ai===0,"No work before selection");
});
for(const kind of ["empty","multiple","error","id","type","attempt","state"])isolated("staging refuses queue mismatch "+kind,async()=>{
  mismatch=kind;
  const res=await selected();
  assert(res.status===(kind==="error"?503:409)&&!(await res.text()).includes("PRIVATE"),"Queue rejection");
  assert(queueReads===1&&claims===0&&files===0&&ai===0&&commits===0,"No fallback or mutation");
});
isolated("staging dispatches only the requested job once",async()=>{
  const res=await selected();
  assert(res.ok&&status==="completed"&&ai===1&&commits===1&&claims===1&&finishes===1,"One complete operation");
  assert((await selected()).status===409&&claims===1&&ai===1,"No replay");
});
isolated("uncertain targeted claim stops without a success response",async()=>{
  reset("lost-atomic-claim");
  assert((await selected()).status===409&&claims===1&&operationState==="active"&&ai===0&&files===0,"Hold lost claim");
});
for(const kind of ["timeout","redirect","gateway","lost-body","denied","limited","no-content","empty-choices","refused"])isolated("staging holds provider "+kind+" without dispatching again",async()=>{
  providerFailure=kind;
  const res=await selected();
  const result=await res.json();
  assert(res.status===409&&!JSON.stringify(result).includes("PRIVATE")&&!result.processed,"No private or successful response");
  assert(status==="needs_review"&&operationState==="needs_review"&&ai===1&&commits===0&&finishes===1,"Retain uncertain work");
  assert((await selected()).status===409&&claims===1&&ai===1,"No automatic repeat");
});

Deno.test("targeted acceptance refuses a different backend without falling back to batch",async()=>{
  reset("success");queueReads=0;
  const res=await batchHandler(new Request("https://worker.invalid",{method:"POST",
    headers:{Authorization:"Bearer "+key,"X-Document-Summary-Job":uuid(1)}}));
  assert(res.status===403&&queueReads===0&&claims===0&&ai===0,"Incorrect backend");
});

// Keep the intercepted provider request open while another delivery occurs.
// No clock sleeps and no real network access.
for (const outcome of ["success", "revoked-after-ai", "changed-source-after-claim", "lost-response"] as const) {
  isolated("in-flight summary resists duplicate delivery and handles " + outcome, async () => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const intercepted = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const result = await intercepted(input, init);
      const destination = input instanceof Request ? input.url : String(input);
      if (destination === "https://ai.gateway.lovable.dev/v1/chat/completions") {
        started.resolve();
        await release.promise;
        if (outcome === "lost-response") throw Error("PRIVATE provider response lost");
      }
      return result;
    };
    const original = selected();
    try {
      await Promise.race([started.promise, original.then(() => {throw Error("Dispatch stopped before provider");})]);
      assert(status === "processing" && operationState === "active", "Keep work counted until the response");
      assert((await selected()).status === 409, "Reject a second delivery during generation");
      assert(ai === 1 && claims === 1 && finishes === 0 && commits === 0, "No additional work while pending");
      if (outcome === "revoked-after-ai" || outcome === "changed-source-after-claim") scenario = outcome;
      release.resolve();
      const res = await original;
      if (outcome === "success") {
        assert(res.ok && status === "completed" && commits === 1 && operationState === "completed", "One settled save");
      } else {
        assert(res.status === 409 && status === "needs_review" && operationState === "needs_review", "Preserve uncertain work");
        assert(commits === 0 && stored === null && !(await res.text()).includes("PRIVATE"), "No stale save or private diagnostics");
      }
      assert((await selected()).status === 409 && ai === 1 && claims === 1 && finishes === 1, "No re-dispatch after settlement");
    } finally {
      release.resolve();
      globalThis.fetch = intercepted;
      await original;
    }
  });
}

// Exercise the three version checks surrounding actual download and generation.
// The SDK is real, but the only responses here come from the in-memory fixture.
for (const [stage, changes] of [
  [1, {id: uuid(9)}], [1, {bucket_id: "other"}], [1, {name: "other.txt"}],
  [1, {version: null}], [1, {size: 0}], [1, {is_delete_marker: true}],
  [2, {version: "replaced"}], [2, {size: new Blob([text]).size + 1}],
  [2, {archived_at: "2026-12-16T00:00:00Z"}], [2, {is_delete_marker: true}],
  [3, {id: uuid(9)}], [3, {version: "replaced"}], [3, {is_delete_marker: true}],
  [3, {content_type: "application/pdf"}], [3, {size: new Blob([text]).size + 1}],
] as const) {
  isolated("storage check " + stage + " rejects changed " + Object.keys(changes)[0], async () => {
    const intercepted = globalThis.fetch;
    let infoReads = 0, downloads = 0;
    globalThis.fetch = async (input, init) => {
      const res = await intercepted(input, init);
      const endpoint = new URL(input instanceof Request ? input.url : String(input));
      if (endpoint.pathname.startsWith("/storage/v1/object/info/")) {
        infoReads++;
        if (infoReads === stage) return json({ ...await res.json(), ...changes });
      } else if (endpoint.pathname.startsWith("/storage/v1/object/")) downloads++;
      return res;
    };
    try {
      const response = await selected();
      assert(response.status === 409 && infoReads === stage, "Refuse at first mismatch");
      assert(downloads === (stage === 1 ? 0 : 1), "No repeat download");
      assert(ai === (stage === 3 ? 1 : 0) && commits === 0 && stored === null, "No unauthorized dispatch or stale save");
      assert(status === "needs_review" && operationState === "needs_review", "Preserve both holds");
      assert((await selected()).status === 409 && claims === 1 && infoReads === stage, "No repeat claim or file request");
    } finally { globalThis.fetch = intercepted; }
  });
}

// The gateway can deliver a valid body after the caller has stopped waiting.
// Simulate that boundary without real time, network access or a second dispatch.
isolated("late valid summary stays held when the provider ignores cancellation", async () => {
  const intercepted = globalThis.fetch;
  const timeout = AbortSignal.timeout;
  const deadline = new AbortController();
  let late = false;
  try {
    AbortSignal.timeout = ms => ms === 60_000 ? deadline.signal : timeout.call(AbortSignal, ms);
    globalThis.fetch = async (input, init) => {
      const response = await intercepted(input, init);
      if (String(input) === "https://ai.gateway.lovable.dev/v1/chat/completions") {
        assert(init?.signal === deadline.signal, "Deadline must reach the gateway");
        const read = response.json.bind(response);
        response.json = async () => {
          const body = await read();
          deadline.abort();
          late = true;
          return body;
        };
      }
      return response;
    };
    const result = await selected();
    assert(late && result.status === 409 && commits === 0 && stored === null, "No late save");
    assert(status === "needs_review" && operationState === "needs_review", "Retain the hold");
    assert((await selected()).status === 409 && claims === 1 && ai === 1, "No replay");
  } finally {
    AbortSignal.timeout = timeout;
    globalThis.fetch = intercepted;
  }
});

for (const variable of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "LOVABLE_API_KEY"]) {
  isolated("missing " + variable + " stops staging before queue access", async () => {
    const original = Deno.env.get(variable)!;
    const previous = handler;
    const transport = globalThis.fetch;
    let requests = 0;
    try {
      Deno.env.set("SUPABASE_URL", stagingURL);
      Deno.env.set(variable, " ");
      globalThis.fetch = () => { requests++; throw Error("Unexpected request"); };
      if (variable === "SUPABASE_URL") await import("../../supabase/functions/ai-job-processor/index.ts?missing=url");
      else if (variable === "SUPABASE_SERVICE_ROLE_KEY") await import("../../supabase/functions/ai-job-processor/index.ts?missing=service");
      else await import("../../supabase/functions/ai-job-processor/index.ts?missing=gateway");
      const result = await invoke();
      assert(result.status === 503 && requests === 0, "Configuration failure must precede all requests");
      assert(!(await result.text()).includes("fictional"), "Keep credentials private");
    } finally {
      Deno.env.set(variable, original);
      Deno.env.set("SUPABASE_URL", fixtureURL);
      handler = previous;
      globalThis.fetch = transport;
    }
  });
}

// Reuse the exact proposed storage bytes only in the intercepted worker.
// The hosted storage observation itself must never enqueue a summary.
for (const variant of ["exact", "same-size replacement", "short", "extended", "missing", "redirected", "lost"]) {
  isolated("offline planned sample download: " + variant, async () => {
    const previous = {text, hash, path, fetch: globalThis.fetch};
    const sample = plan.stage_a.payload;
    let downloads = 0;
    try {
      text = sample.text;
      hash = sample.sha256;
      path = `${uuid(3)}/${uuid(6)}-privacy-safe-document.txt`;
      assert(sample.utf8_bytes === 135 && new Blob([text]).size === 135 &&
        hash === "a8f2d76ef2539b5a780da339e51d770bc7571bc338cd7b41c728112b030aa372", "Sample drift");
      globalThis.fetch = async (input, init) => {
        const endpoint = new URL(input instanceof Request ? input.url : String(input));
        const response = await previous.fetch(input, init);
        if (!endpoint.pathname.startsWith("/storage/v1/object/") ||
            endpoint.pathname.startsWith("/storage/v1/object/info/")) return response;
        downloads++;
        if (variant === "lost") throw Error("PRIVATE");
        if (variant === "missing") return new Response("PRIVATE", {status:404});
        if (variant === "redirected") return new Response(null, {status:307});
        if (variant === "short") return new Response(text.slice(1));
        if (variant === "extended") return new Response(text + "!");
        if (variant === "same-size replacement") return new Response("X" + text.slice(1));
        return response;
      };
      const response = await selected();
      if (variant === "exact") {
        assert(response.ok && ai === 1 && commits === 1 && stored?._source?.content_sha256 === hash,
          "Exact bytes must produce one simulated completion bound to the sample");
        assert(prompt.includes("TransitionForward Storage Canary") && !prompt.includes(path), "Verify source");
      } else {
        assert(response.status === 409 && ai === 0 && commits === 0 && stored === null, "Stop before generation");
        assert(operationState === "needs_review" && status === "needs_review", "Keep both holds");
      }
      assert((await selected()).status === 409 && claims === 1 && downloads === 1, "No replay or duplicate download");
    } finally {
      text = previous.text;
      hash = previous.hash;
      path = previous.path;
      globalThis.fetch = previous.fetch;
    }
  });
}
