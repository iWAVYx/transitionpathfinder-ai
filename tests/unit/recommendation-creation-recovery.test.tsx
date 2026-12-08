// @vitest-environment jsdom
import React from 'react';import {it,expect,vi,beforeEach,afterEach} from 'vitest';import{render,screen,fireEvent,waitFor,cleanup}from'@testing-library/react';
const api=vi.hoisted(()=>({resources:vi.fn(),partners:vi.fn(),add:vi.fn(),check:vi.fn(),other:vi.fn(),followup:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({useServerFn:(fn:any)=>fn}));vi.mock('@/hooks/use-auth',()=>({useAuth:()=>({user:{id:'actor'},loading:false})}));
vi.mock('@/lib/resource-recommender.functions',()=>({recommendResourcesForStudent:api.resources}));
vi.mock('@/lib/partner-matching.functions',()=>({matchPartnersForStudent:api.partners,persistPartnerMatch:api.other}));
vi.mock('@/lib/saved-resources.functions',()=>({saveResource:api.other}));
vi.mock('@/lib/action-items.functions',()=>({listStudentActionItems:api.check}));
vi.mock('@/lib/recommendation-actions.functions',()=>({addRecommendationToActionItems:api.add,addRecommendationToCalendar:api.other,addRecommendationToNextMeetingPrep:api.other,checkRecommendationFollowup:api.followup}));
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn(),message:vi.fn()}}));
import {RecommendedResourcesPanel} from '@/components/students/RecommendedResourcesPanel';import {RecommendedPartnersPanel} from '@/components/students/RecommendedPartnersPanel';
beforeEach(()=>{sessionStorage.clear();vi.clearAllMocks();api.resources.mockResolvedValue({items:[{id:'resource',title:'Fictional resource',resource_type:'guide',reasons:[],review_status:'verified',discuss_at_next_meeting:true}]});api.partners.mockResolvedValue({matches:[{partner_id:'partner',organization_name:'Fictional partner',reasons:[],explanation:{confidence:'medium',reasons:[],conflicts:[]},audience:'student',suggested_next_step:'Review this fictional partner',verification_status:'verified',discuss_at_next_meeting:true}]});api.add.mockRejectedValue(Error('Unconfirmed'));});afterEach(cleanup);
for(const Component of [RecommendedResourcesPanel,RecommendedPartnersPanel])it('retains an uncertain recommended action across remount and checks it without repeating the save',async()=>{
 const view=render(<Component studentId="student"/>);fireEvent.click(await screen.findByTitle('Add to action items'));
 await screen.findByRole('button',{name:'Check Saved Action Items'});
 const request=api.add.mock.calls[0][0].data.request_id;
 expect(sessionStorage.getItem('tf:planning-create:action_items:actor:student')).toBe(request);
 view.unmount();render(<Component studentId="student"/>);const check=await screen.findByRole('button',{name:'Check Saved Action Items'});
 expect((await screen.findByTitle('Add to action items')).matches(':disabled')).toBe(true);
 api.check.mockResolvedValue({items:[],canEdit:true,confirmed_request_id:request});fireEvent.click(check);
 await waitFor(()=>expect(screen.getByTitle('Add to action items').matches(':disabled')).toBe(false));expect(api.add).toHaveBeenCalledTimes(1);
});

for(const Component of [RecommendedResourcesPanel,RecommendedPartnersPanel])for(const kind of ['calendar','prep']as const)it(`${Component.name} recovers ${kind} across refresh without another write`,async()=>{
 api.other.mockRejectedValueOnce(Error('Uncertain'));
 const title=kind==='calendar'?'Add follow-up to calendar':'Discuss at next meeting';
 const view=render(<Component studentId="student"/>);fireEvent.click(await screen.findByTitle(title));await screen.findByRole('button',{name:'Check Earlier Recommendation Save'});
 const intent=JSON.parse(sessionStorage.getItem('tf:recommendation-save:actor:student')!);expect(intent.kind).toBe(kind);
 view.unmount();render(<Component studentId="student"/>);const check=await screen.findByRole('button',{name:'Check Earlier Recommendation Save'});
 api.followup.mockResolvedValue({schema:'recommendation-outcome-v1',actor_id:'actor',student_id:'student',...intent,state:'committed',remaining:false});fireEvent.click(check);
 await waitFor(()=>expect(screen.queryByRole('button',{name:'Check Earlier Recommendation Save'})).toBeNull());expect(api.other).toHaveBeenCalledOnce();expect(sessionStorage.getItem('tf:recommendation-save:actor:student')).toBeNull();
});
for(const state of ['committed','cancelled'])it(`keeps recovery when a ${state} outcome belongs to another student`,async()=>{
 const intent={request_id:'11111111-1111-4111-8111-111111111111',kind:'calendar'};sessionStorage.setItem('tf:recommendation-save:actor:student',JSON.stringify(intent));api.followup.mockResolvedValue({schema:'recommendation-outcome-v1',actor_id:'actor',student_id:'other',...intent,state,remaining:false});render(<RecommendedResourcesPanel studentId="student"/>);fireEvent.click(await screen.findByRole('button',{name:'Check Earlier Recommendation Save'}));await waitFor(()=>expect(api.followup).toHaveBeenCalledOnce());expect(sessionStorage.getItem('tf:recommendation-save:actor:student')).not.toBeNull();expect(api.other).not.toHaveBeenCalled();
});
