// Single synthetic scan. No file storage, uploads to the application, or retries.
import {pathToFileURL} from "node:url";
import {scanUploadedDocument} from "../../src/lib/document-av-scan.server.ts";

const text="Fictional planning sample. Practice choosing a goal and reviewing progress.";
const flags=[
  "ContainsExecutable",
  "ContainsInvalidFile",
  "ContainsScript",
  "ContainsPasswordProtectedFile",
  "ContainsRestrictedFileFormat",
  "ContainsMacros",
  "ContainsXmlExternalEntities",
  "ContainsInsecureDeserialization",
  "ContainsHtml",
  "ContainsUnsafeArchive",
  "ContainsOleEmbeddedObject",
  "ContainsUnwantedAction"
];
const endpoint="https://api.cloudmersive.com/virus/scan/file/advanced";

export async function probe(send) {
  const original=globalThis.fetch;
  let negativeFlags=0, blockedFlags=0, malformedFlags=0;
  let calls=0, shape="unknown", clean="unknown";
  globalThis.fetch=async (url,init)=>{
    if (++calls!==1 || url!==endpoint || init?.method!=="POST" || init.redirect!=="error" ||
        !init.signal || !(init.body instanceof FormData)) throw Error("Request refused");
    const file=init.body.get("inputFile");
    if ([...init.body.keys()].length!==1 || file?.name!=="upload.txt" ||
        await file.text()!==text) throw Error("Fixture mismatch");
    const response=await send(url,init);
    if (!response.ok) return response;
    // Observe only fixed categories, using the same body and the scanner's deadline.
    return {ok:true,json:async()=>{
      const body=await response.json();
      clean=body?.CleanResult===true?"true":body?.CleanResult===false?"false":"unknown";
      for (const flag of flags) {
        if (!body || !Object.hasOwn(body,flag)) continue;
        if (body[flag]===false) negativeFlags++;
        else if (body[flag]===true) blockedFlags++;
        else malformedFlags++;
      }
      const list=body?.FoundViruses;
      shape=list===null?"null":list===undefined?"absent":Array.isArray(list)?
        (list.length===0?"empty":"nonempty"):"invalid";
      return body;
    }};
  };
  try {
    const result=await scanUploadedDocument(
      {storage_path:"sample.txt",declared_mime:"text/plain"},new Blob([text],{type:"text/plain"}));
    return {calls,clean,shape,negativeFlags,blockedFlags,malformedFlags,verdict:result.code,
      passed:calls===1 && clean==="true" && (shape==="empty" || (shape==="null" && negativeFlags===12)) && blockedFlags===0 && malformedFlags===0 && result.ok};
  } finally {globalThis.fetch=original;}
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  if (process.env.GITHUB_ACTIONS!=="true" || process.env.GITHUB_REPOSITORY!=="iWAVYx/transitionpathfinder-ai" ||
      process.env.GITHUB_REF!=="refs/heads/codex/ppt-output-quality-print" ||
      process.env.GITHUB_RUN_ATTEMPT!=="1" || process.env.R2_CHECK!=="one-staging-scan" ||
      !process.env.CLOUDMERSIVE_API_KEY?.trim()) throw Error("Protected staging job required");
  const result=await probe(globalThis.fetch);
  console.log(JSON.stringify(result));
  if (!result.passed) process.exitCode=1;
}
