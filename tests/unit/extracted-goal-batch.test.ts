// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { readGoalBatch, beginGoalBatch, confirmGoalBatch } from "../../src/lib/extracted-goal-batch-intent";
import { resolveGoalBatch, saveGoalBatch } from "../../src/lib/extracted-goal-batch.server";
const student = "11111111-1111-4111-8111-111111111111";
const request = "22222222-2222-4222-8222-222222222222";
beforeEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });
it("stores only a request identity and isolates students and viewers", () => {
 const id = beginGoalBatch("a",student); expect(readGoalBatch("a",student)).toBe(id); expect(readGoalBatch("b",student)).toBeNull(); expect(readGoalBatch("a","other")).toBeNull();
 expect(() => beginGoalBatch("a",student)).toThrow(); expect(() => confirmGoalBatch("a",student,request)).toThrow();
 confirmGoalBatch("a",student,id); expect(readGoalBatch("a",student)).toBeNull();
});
it("blocks a write when the recovery marker cannot be retained", () => {
 vi.spyOn(Storage.prototype,"setItem").mockImplementation(() => {}); expect(() => beginGoalBatch("a",student)).toThrow();
});
it.each(["committed","cancelled"])("confirms %s without recreating goals", async state => {
 const data = {schema:"extracted-goal-batch-outcome-v1",actor_id:"actor",student_id:student,request_id:request,state,saved_count:state === "committed" ? 2 : 0,remaining_count:0};
 const rpc = vi.fn().mockResolvedValue({data,error:null}); expect(await resolveGoalBatch({rpc},"actor",{student_id:student,request_id:request})).toEqual(data); expect(rpc).toHaveBeenCalledExactlyOnceWith("resolve_extracted_goal_batch",{_actor:"actor",_student:student,_request:request});
});
it.each([{saved_count:0},{remaining_count:3},{actor_id:"other"},{request_id:student},{state:"pending"},{schema:"old"}])("rejects unverifiable recovery %j",async patch=>{
 const rpc=vi.fn().mockResolvedValue({error:null,data:{schema:"extracted-goal-batch-outcome-v1",actor_id:"actor",student_id:student,request_id:request,state:"committed",saved_count:2,remaining_count:1,...patch}});
 await expect(resolveGoalBatch({rpc},"actor",{student_id:student,request_id:request})).rejects.toThrow("couldn't check"); expect(rpc).toHaveBeenCalledOnce();
});
it.each(["duplicate","order"])("rejects %s batch rows",async mode=>{
 const goals=[{title:"First",category:"general"},{title:"Second",category:"career"}];
 const rows=goals.map((g,i)=>({...g,id:i===0?student:request,student_id:student,created_by:"actor",description:null,measurable_criteria:null,status:"not-started",target_date:null}));
 if(mode==="duplicate")rows[1].id=rows[0].id;else rows.reverse();
 const rpc=vi.fn().mockResolvedValue({error:null,data:{schema:"extracted-goal-batch-v1",actor_id:"actor",student_id:student,request_id:request,inserted:2,goals:rows}});
 await expect(saveGoalBatch({rpc},"actor",{student_id:student,request_id:request,goals})).rejects.toThrow("couldn't confirm");expect(rpc).toHaveBeenCalledOnce();
});
