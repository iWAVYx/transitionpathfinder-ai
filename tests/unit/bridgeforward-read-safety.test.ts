import {it,expect,vi} from 'vitest';
import {readBridgeRecords,BRIDGE_LOAD_FAILED} from '@/lib/bridgeforward-read.server';
const tables=['bridgeforward_profiles','high_school_options','high_school_fit_reviews','bridgeforward_readiness_snapshots']as const;
function fixture(rows:any[]=[{id:'r',student_id:'s'}]){const db:any={rpc:vi.fn(async(name:string)=>({data:name==='is_partner_only'?false:true,error:null})),from:vi.fn()};const query:any={select:vi.fn(()=>query),eq:vi.fn(()=>query),order:vi.fn(()=>query),maybeSingle:vi.fn(async()=>({data:rows[0]??null,error:null})),range:vi.fn(async(from:number,to:number)=>({data:rows.slice(from,to+1),count:rows.length,error:null}))};db.from.mockReturnValue(query);return{db,query,context:{supabase:db,userId:'actor'}};}
for(const table of tables){
 it(`${table}: checks current access before and after a complete read`,async()=>{const f=fixture();expect(await readBridgeRecords(f.context,{studentId:'s',expected_viewer_id:'actor'},table)).toEqual([{id:'r',student_id:'s'}]);expect(f.db.rpc.mock.calls.map((c:any)=>c[0])).toEqual(['can_access_student','is_partner_only','can_access_student','is_partner_only']);});
 it(`${table}: rejects another initiating account before reads`,async()=>{const f=fixture();await expect(readBridgeRecords(f.context,{studentId:'s',expected_viewer_id:'other'},table)).rejects.toThrow(BRIDGE_LOAD_FAILED);expect(f.db.from).not.toHaveBeenCalled();});
 it(`${table}: genuine absence remains empty`,async()=>{const f=fixture([]);expect(await readBridgeRecords(f.context,{studentId:'s'},table)).toEqual([]);});
 it(`${table}: errors never become empty success`,async()=>{const f=fixture();f.query.maybeSingle.mockResolvedValue({data:null,error:Error('private')});f.query.range.mockResolvedValue({data:null,count:null,error:Error('private')});await expect(readBridgeRecords(f.context,{studentId:'s'},table)).rejects.toThrow(BRIDGE_LOAD_FAILED);});
 it(`${table}: rejects a different parent`,async()=>{const f=fixture([{id:'r',student_id:'other'}]);await expect(readBridgeRecords(f.context,{studentId:'s'},table)).rejects.toThrow(BRIDGE_LOAD_FAILED);});
 it(`${table}: rejects revoked access after reading`,async()=>{const f=fixture();let reads=0;f.db.rpc.mockImplementation(async(name:string)=>({data:name==='is_partner_only'?false:++reads===1,error:null}));await expect(readBridgeRecords(f.context,{studentId:'s'},table)).rejects.toThrow(BRIDGE_LOAD_FAILED);});
 it(`${table}: partner-only status never passes`,async()=>{const f=fixture();f.db.rpc.mockResolvedValue({data:true,error:null});await expect(readBridgeRecords(f.context,{studentId:'s'},table)).rejects.toThrow();expect(f.db.from).not.toHaveBeenCalled();});
}
for(const table of ['high_school_options','bridgeforward_readiness_snapshots']as const){
 it(`${table}: reads beyond one server page`,async()=>{const f=fixture(Array.from({length:501},(_,i)=>({id:String(i),student_id:'s'})));expect(await readBridgeRecords(f.context,{studentId:'s'},table)).toHaveLength(501);expect(f.query.range).toHaveBeenCalledTimes(2);});
 it(`${table}: duplicates are not a complete list`,async()=>{const f=fixture([{id:'same',student_id:'s'},{id:'same',student_id:'s'}]);await expect(readBridgeRecords(f.context,{studentId:'s'},table)).rejects.toThrow();});
 it(`${table}: partial pages fail closed`,async()=>{const f=fixture();f.query.range.mockResolvedValueOnce({data:[{id:'r',student_id:'s'}],count:2,error:null}).mockResolvedValueOnce({data:[],count:2,error:null});await expect(readBridgeRecords(f.context,{studentId:'s'},table)).rejects.toThrow();});
}
for(const table of tables){
 it(`${table}: changing to partner-only during the read discards the result`,async()=>{const f=fixture();let roles=0;f.db.rpc.mockImplementation(async(name:string)=>({data:name==='is_partner_only'?++roles>1:true,error:null}));await expect(readBridgeRecords(f.context,{studentId:'s'},table)).rejects.toThrow(BRIDGE_LOAD_FAILED);});
 it(`${table}: unavailable authority is not permission`,async()=>{const f=fixture();f.db.rpc.mockResolvedValue({data:true,error:{message:'private authority failure'}});await expect(readBridgeRecords(f.context,{studentId:'s'},table)).rejects.toThrow(BRIDGE_LOAD_FAILED);expect(f.db.from).not.toHaveBeenCalled();});
}
