import {it,expect}from'vitest';
import{CanonicalInputClock}from'@smash/engine';
import{CanonicalProbeTracker}from'./CanonicalProbeTracker.js';
function setup(){const clock=new CanonicalInputClock('a');clock.begin({version:2,epoch:'one',generation:1,playerId:'a',tickRate:60,startTick:0,nextSeq:0});return {clock,tracker:new CanonicalProbeTracker(clock,'one',1)};}
it('matches a reply to locally recorded send time and accepts it only once',()=>{
 const {clock,tracker}=setup(),request=tracker.request(100);
 const reply={...request,ok:true,serverTick:10,serverProcessingMs:0,clientSentMs:-999999};
 expect(tracker.receive(reply,200)).toBe(true);expect(clock.target(200)?.tick).toBe(13);expect(tracker.receive(reply,201)).toBe(false);
});
it('rejects unsolicited, old-epoch, expired and cleared probes',()=>{
 const {tracker}=setup();const reply={id:'missing',epoch:'one',generation:1,ok:true,serverTick:1,serverProcessingMs:0};
 expect(tracker.receive(reply,10)).toBe(false);const request=tracker.request(0);
 expect(tracker.receive({...reply,...request,epoch:'old'},10)).toBe(false);
 expect(tracker.receive({...reply,...request},2001)).toBe(false);
 const next=tracker.request(3000);tracker.clear();expect(tracker.receive({...reply,...next},3100)).toBe(false);
});
it('bounds outstanding requests',()=>{const {tracker}=setup();for(let i=0;i<8;i++)tracker.request(i);expect(()=>tracker.request(9)).toThrow();expect(()=>tracker.request(3000)).not.toThrow();});
