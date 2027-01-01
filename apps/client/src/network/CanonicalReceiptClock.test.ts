import {it,expect,vi} from 'vitest';
import {CanonicalInputClock} from '@smash/engine';
import {observeReceiptClock} from './CanonicalReceiptClock.js';
const offer={version:2 as const,epoch:'one',generation:0,playerId:'a',tickRate:60 as const,startTick:0,nextSeq:0};
const setup=()=>{const c=new CanonicalInputClock('a');c.begin(offer);return c;};
it('corrects a seven-tick-low consistent estimate using an authenticated receipt lower bound',()=>{
 const c=setup();c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:250,serverTick:1,serverProcessingMs:0});
 const command=c.next({held:4,pressed:4,released:0});expect(c.serverTarget(600)).toBe(29);
 expect(observeReceiptClock(c,offer,500,600,{ok:true,result:'accepted',serverTick:34,clientSentMs:-999})).toBe(true);
 expect(c.serverTarget(600)).toBe(34);expect(command).toMatchObject({tick:0,seq:0,input:{pressed:4}});expect(c.nextTick).toBe(1);
});
it.each([{ok:false,result:'invalid',serverTick:5},{ok:true,result:'accepted',serverTick:NaN},{ok:false,result:'too-old',serverTick:-1},null,{}])('ignores invalid receipts %j',reply=>{const c=setup(),spy=vi.spyOn(c,'observe');expect(observeReceiptClock(c,offer,1,2,reply)).toBe(false);expect(spy).not.toHaveBeenCalled();});
it.each([[NaN,10],[10,9],[-1,10],[0,2001]])('rejects invalid or expired local intervals %s %s',(sent,received)=>{const c=setup();expect(observeReceiptClock(c,offer,sent,received,{ok:true,result:'accepted',serverTick:1})).toBe(false);expect(c.serverTarget(3000)).toBeUndefined();});
it.each([{ok:true,result:'duplicate'},{ok:false,result:'too-old'},{ok:false,result:'too-future'}])('uses genuine terminal receipt clock evidence %j',reply=>{const c=setup();expect(observeReceiptClock(c,offer,0,100,{...reply,serverTick:10})).toBe(true);expect(c.serverTarget(100)).toBe(13);});

it('centers a low but causally possible initial input-path estimate before live activation',()=>{
 const live=setup(),startup=setup();const probe={epoch:'one',generation:0,clientSentMs:1000,clientReceivedMs:1000,serverTick:39,serverProcessingMs:0};
 for(const c of [live,startup]){c.observe(probe);c.next({held:0,pressed:0,released:0});}
 const reply={ok:true,result:'duplicate',serverTick:38};
 expect(observeReceiptClock(live,offer,750,1000,reply)).toBe(true);expect(live.serverTarget(1000)).toBe(39);
 expect(observeReceiptClock(startup,offer,750,1000,reply,true)).toBe(true);expect(startup.serverTarget(1000)).toBe(45);expect(startup.nextTick).toBe(1);
});

it.each([[true,'accepted',false],[false,'too-future',true]] as const)('limits downward refinement to validated future feedback: %s %s',(ok,result,future)=>{
 const c=setup(),spy=vi.spyOn(c,'observeReceipt');
 expect(observeReceiptClock(c,offer,100,200,{ok,result,serverTick:10})).toBe(true);
 expect(spy).toHaveBeenCalledWith(expect.objectContaining({serverTick:10,clientSentMs:100,clientReceivedMs:200}),false,future);
});
