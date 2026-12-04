// @vitest-environment jsdom
import React from 'react';import {it,expect,vi,beforeEach,afterEach} from 'vitest';import{render,screen,fireEvent,waitFor,cleanup}from'@testing-library/react';
const api=vi.hoisted(()=>({resources:vi.fn(),partners:vi.fn(),add:vi.fn(),check:vi.fn(),other:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({useServerFn:(fn:any)=>fn}));vi.mock('@/hooks/use-auth',()=>({useAuth:()=>({user:{id:'actor'},loading:false})}));
vi.mock('@/lib/resource-recommender.functions',()=>({recommendResourcesForStudent:api.resources}));
vi.mock('@/lib/partner-matching.functions',()=>({matchPartnersForStudent:api.partners,persistPartnerMatch:api.other}));
vi.mock('@/lib/saved-resources.functions',()=>({saveResource:api.other}));
vi.mock('@/lib/action-items.functions',()=>({listStudentActionItems:api.check}));
vi.mock('@/lib/recommendation-actions.functions',()=>({addRecommendationToActionItems:api.add,addRecommendationToCalendar:api.other,addRecommendationToNextMeetingPrep:api.other}));
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn(),message:vi.fn()}}));
import {RecommendedResourcesPanel} from '@/components/students/RecommendedResourcesPanel';import {RecommendedPartnersPanel} from '@/components/students/RecommendedPartnersPanel';
beforeEach(()=>{sessionStorage.clear();vi.clearAllMocks();api.resources.mockResolvedValue({items:[{id:'resource',title:'Fictional resource',resource_type:'guide',reasons:[],review_status:'verified'}]});api.partners.mockResolvedValue({matches:[{partner_id:'partner',organization_name:'Fictional partner',reasons:[],explanation:{confidence:'medium',reasons:[],conflicts:[]},audience:'student',suggested_next_step:'Review this fictional partner',verification_status:'verified'}]});api.add.mockRejectedValue(Error('Unconfirmed'));});afterEach(cleanup);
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
