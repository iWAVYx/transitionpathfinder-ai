// @vitest-environment jsdom
import{it,expect,beforeEach}from'vitest';import{pendingMeetingCreation,beginMeetingCreation,confirmMeetingCreation}from'@/lib/meeting-creation-intent';
beforeEach(()=>sessionStorage.clear());
it('retains only opaque identities through remount and refuses a duplicate',()=>{const i=beginMeetingCreation('actor','student');expect(pendingMeetingCreation('actor')).toEqual(i);expect(Object.keys(i).sort()).toEqual(['request_id','student_id']);expect(()=>beginMeetingCreation('actor','student')).toThrow();});
it('requires matching account, student and request before clearing',()=>{const i=beginMeetingCreation('actor','student');expect(pendingMeetingCreation('other')).toBeNull();expect(()=>confirmMeetingCreation('actor',{...i,student_id:'other'})).toThrow();expect(pendingMeetingCreation('actor')).toEqual(i);confirmMeetingCreation('actor',i);expect(pendingMeetingCreation('actor')).toBeNull();});
it('malformed pending state never silently allows another creation',()=>{sessionStorage.setItem('tf:meeting-create:actor','{}');expect(()=>beginMeetingCreation('actor','student')).toThrow();});
