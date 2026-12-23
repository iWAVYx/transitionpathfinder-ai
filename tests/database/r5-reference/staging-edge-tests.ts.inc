
const mockSecret = "sb_secret_" + "x".repeat(24);
const validEmail = "e2e.parent@staging.transitionforwardct.test";
for (const mode of ["correct","get","wrong-key","absent-key","default-only","no-session","bad-session","wrong-user","other-actor","no-job","bad-job","lost-auth","bad-config","no-config"]) {
  isolated("isolated named-key worker "+mode,async()=>{
    const previous=globalThis.fetch;
    let authReads=0;
    try {
      if(mode==="no-config") Deno.env.delete("SUPABASE_SECRET_KEYS");
      else Deno.env.set("SUPABASE_SECRET_KEYS",mode==="bad-config"?"{":JSON.stringify(mode==="default-only"?{default:mockSecret}:{supabase:mockSecret}));
      globalThis.fetch=async(input,init)=>{
        if(String(input)!==stagingURL+"/auth/v1/user")return previous(input,init);
        authReads++;
        const h=new Headers(init?.headers);
        assert(init?.redirect==="error" && h.get("authorization")==="Bearer qa-session" && h.get("apikey")===key,"auth headers");
        if(mode==="lost-auth") throw Error("private");
        if(mode==="bad-session") return json({},401);
        return json({email:mode==="wrong-user"?"other":validEmail,role:"authenticated",id:uuid(mode==="other-actor"?9:4)});
      };
      const headers=new Headers();
      if(mode!=="no-session")headers.set("Authorization","Bearer qa-session");
      if(mode!=="absent-key")headers.set("apikey",mode==="wrong-key"?mockSecret.slice(0,-1)+"z":mockSecret);
      if(mode!=="no-job")headers.set("X-Document-Summary-Job",mode==="bad-job"?"bad":uuid(1));
      const res=await selectedHandler(new Request("https://worker.invalid",{method:mode==="get"?"GET":"POST",headers}));
      const expected=mode==="correct"?200:mode==="get"?405:mode==="other-actor"?409:["no-job","bad-job"].includes(mode)?400:401;
      assert(res.status===expected,"unexpected status "+res.status);
      assert(queueReads===Number(mode==="correct"||mode==="other-actor"),"queue access");
      assert(claims===Number(mode==="correct") && ai===Number(mode==="correct") && commits===Number(mode==="correct"),"provider access");
      assert(authReads===Number(!["wrong-key","absent-key","no-session","bad-config","no-config","default-only"].includes(mode)),"auth reads");
      assert(!(await res.text()).includes(mockSecret),"secret in response");
    } finally {globalThis.fetch=previous;Deno.env.delete("SUPABASE_SECRET_KEYS");}
  });
}
