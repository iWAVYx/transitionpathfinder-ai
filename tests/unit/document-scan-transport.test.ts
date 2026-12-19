import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scanUploadedDocument } from "@/lib/document-av-scan.server";

const source = { storage_path: "fictional/student-private-name.txt", declared_mime: "text/plain" };
const contents = new Blob(["Fictional text for the review."]);
const scan = () => scanUploadedDocument(source, contents);
const send = vi.fn<typeof fetch>();

describe("Scanner transport with intercepted requests", () => {
  beforeEach(() => {
    send.mockReset();
    vi.stubEnv("CLOUDMERSIVE_API_KEY", "fictional");
    vi.stubEnv("CLOUDMERSIVE_MAX_SCAN_BYTES", "1000");
    vi.stubGlobal("fetch", send);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("sends the reviewed bytes without a private name or path and disables redirects", async () => {
    send.mockResolvedValue(Response.json({ CleanResult:true, FoundViruses:[] }));
    expect((await scan()).ok).toBe(true);
    expect(send).toHaveBeenCalledOnce();
    const [endpoint, init] = send.mock.calls[0];
    expect(endpoint).toBe("https://api.cloudmersive.com/virus/scan/file/advanced");
    expect(init).toMatchObject({method:"POST", redirect:"error"});
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const headers = new Headers(init?.headers);
    expect(headers.get("filename")).toBe("upload.txt");
    expect(headers.get("apikey")).toBe("fictional");
    const data = init?.body as FormData;
    expect([...data.keys()]).toEqual(["inputFile"]);
    const file = data.get("inputFile") as File;
    expect(file.name).toBe("upload.txt");
    expect(await file.arrayBuffer()).toEqual(await contents.arrayBuffer());
  });
  it("refuses a missing key before sending any bytes", async () => {
    vi.stubEnv("CLOUDMERSIVE_API_KEY"," ");
    expect((await scan()).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
  it("keeps blank or oversized actual bytes out of provider requests", async () => {
    for (const blob of [new Blob(),new Blob(["x".repeat(1001)])]) {
      expect((await scanUploadedDocument({...source,declared_size:1},blob)).ok).toBe(false);
    }
    expect(send).not.toHaveBeenCalled();
  });
  for (const [reason, respond] of [
    ["redirect", () => new Response(null,{status:307})],
    ["unavailable", () => new Response("PRIVATE",{status:503})],
    ["transport", () => {throw Error("PRIVATE");}],
    ["invalid JSON", () => new Response("PRIVATE")],
    ["missing list", () => Response.json({CleanResult:true})],
    ["invalid threat", () => Response.json({CleanResult:true,FoundViruses:[null]})],
    ["policy block", () => Response.json({CleanResult:true,FoundViruses:[],ContainsMacros:true})],
    ["contradiction", () => Response.json({CleanResult:true,FoundViruses:[{VirusName:"Sample",FileName:"PRIVATE"}]})],
  ] as const) {
    it("quarantines without retry or private diagnostics on "+reason, async () => {
      send.mockImplementation(async () => respond());
      const result = await scan();
      expect(result.ok).toBe(false);
      expect(JSON.stringify(result)).not.toContain("PRIVATE");
      expect(send).toHaveBeenCalledOnce();
    });
  }
  it("does not release a late clean body even if the transport ignores abort", async () => {
    vi.useFakeTimers();
    send.mockImplementation(async () => ({
      ok:true, json:async () => {
        await new Promise(resolve=>setTimeout(resolve,61000));
        return {CleanResult:true,FoundViruses:[]};
      },
    } as Response));
    const pending=scan();
    await vi.advanceTimersByTimeAsync(62000);
    expect(await pending).toMatchObject({ok:false,code:"timeout"});
    expect(send).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
