import {it,expect}from'vitest';
import{CanonicalInputClock,type InputEpochOffer}from'./CanonicalInputClock.js';
const offer=(generation=0,startTick=10,nextSeq=100):InputEpochOffer=>({version:2,epoch:'epoch-'+generation,generation,startTick,nextSeq,playerId:'a',tickRate:60});
const neutral={held:0,pressed:0,released:0};
it('advances canonical ticks independently of snapshot arrivals',()=>{const c=new CanonicalInputClock('a');c.begin(offer());expect([c.next(neutral).tick,c.next(neutral).tick,c.next(neutral).tick]).toEqual([10,11,12]);});
it('uses local elapsed RTT and reports uncertainty rather than comparing server/browser origins',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());
 expect(c.observe({epoch:'epoch-0',generation:0,clientSentMs:10000,clientReceivedMs:10120,serverTick:20,serverProcessingMs:20})).toBe(true);
 expect(c.target(10120)).toEqual({tick:23,uncertaintyMs:50+1000/60});
 expect(c.target(10220)?.tick).toBe(29);
});
it('does not select a slower consistent probe and cannot rewind command numbering',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());
 const p={epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:100,serverTick:0,serverProcessingMs:0};
 expect(c.observe(p)).toBe(true);expect(c.target(100)?.tick).toBe(10);
 expect(c.observe({...p,clientReceivedMs:150})).toBe(false);
 expect(c.observe({...p,epoch:'old'})).toBe(false);expect(c.next(neutral).tick).toBe(10);
});
it('requires a newer epoch on resume/reconnect and rejects backwards sequence offers',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());c.next(neutral);c.suspend();
 expect(()=>c.next(neutral)).toThrow();expect(c.target(1000)).toBeUndefined();
 expect(()=>c.begin(offer())).toThrow();expect(()=>c.begin(offer(1,11,100))).toThrow();
 c.begin(offer(1,11,101));expect(c.next(neutral)).toMatchObject({epoch:'epoch-1',tick:11,seq:101});
});
it('resuming after a long pause does not generate a wall-time catch-up burst',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());c.next(neutral);c.suspend();c.begin(offer(1,11,101));
 expect(c.target(999999)).toBeUndefined();expect(c.next(neutral).tick).toBe(11);
});
it.each([NaN,Infinity,-1,0.5])('rejects invalid negotiated counters %s',n=>{const c=new CanonicalInputClock('a');expect(()=>c.begin({...offer(),generation:n})).toThrow();});
it('rejects impossible and excessively delayed clock probes',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());const p={epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:100,serverTick:10,serverProcessingMs:101};
 expect(c.observe(p)).toBe(false);expect(c.observe({...p,clientReceivedMs:3000,serverProcessingMs:0})).toBe(false);
});

it('does not consume sequence numbers for malformed sampled input',()=>{const c=new CanonicalInputClock('a');c.begin(offer());expect(()=>c.next({...neutral,stickX:NaN})).toThrow();expect(c.next(neutral).seq).toBe(100);});

it.each([2,3,4])('rebases %i player clocks and rejects old-epoch packets after pause/reconnect',async count=>{
 const {TickInputScheduler}=await import('./TickInputScheduler.js');const ids=['a','b','c','d'].slice(0,count);
 const clocks=ids.map(id=>new CanonicalInputClock(id));const old=clocks.map((c,i)=>{c.begin({...offer(),playerId:ids[i]!});return c.next(neutral);});
 const baselines=Object.fromEntries(ids.map(id=>[id,{tick:11,seq:101}]));const s=new TickInputScheduler('epoch-1',ids,11,6,baselines);
 clocks.forEach((c,i)=>{c.suspend();c.begin({...offer(1,11,101),playerId:ids[i]!});expect(s.receive(ids[i]!,old[i])).toBe('invalid');expect(s.receive(ids[i]!,c.next(neutral))).toBe('accepted');});
 for(const frame of s.consume(11).values())expect(frame).toMatchObject({predicted:false,input:{tick:11,seq:101,held:0}});
});

it('paces against an unclamped server estimate and stops extrapolating stale probes',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:1,serverProcessingMs:0});
 expect(c.serverTarget(0)).toBe(1);expect(c.target(0)?.tick).toBe(10);
 expect(c.serverTarget(5000)).toBe(c.serverTarget(500));
});
it('advances only unissued slots while preserving sequence/tick offset and immutable commands',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());const before=c.next({held:16,pressed:16,released:0});
 c.advanceTo(40);const after=c.next({held:0,pressed:0,released:16});
 expect(before).toMatchObject({tick:10,seq:100,input:{pressed:16}});
 expect(after).toMatchObject({tick:40,seq:130,input:{released:16}});
 expect(()=>c.advanceTo(39)).toThrow();expect(()=>c.advanceTo(Infinity)).toThrow();
});

it('refreshes equal-RTT pacing time before the extrapolation limit and rejects older observations',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());
 const p={epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:10,serverTick:10,serverProcessingMs:0};
 expect(c.observe(p)).toBe(true);
 expect(c.observe({...p,clientSentMs:300,clientReceivedMs:310,serverTick:28})).toBe(true);
 expect(c.serverTarget(900)).toBeGreaterThan(50);
 expect(c.observe({...p,clientSentMs:100,clientReceivedMs:110,serverTick:16})).toBe(false);
});

it('does not rewind a consistent pacing clock when asymmetric probe midpoints jump backwards',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:600,clientReceivedMs:1000,serverTick:50,serverProcessingMs:0});
 expect(c.serverTarget(1300)).toBe(80);
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:1000,clientReceivedMs:1300,serverTick:64,serverProcessingMs:0});
 expect(c.serverTarget(1300)).toBe(80);expect(c.serverTarget(1317)).toBe(81);
 expect(c.next(neutral)).toMatchObject({tick:10,seq:100});
 expect(c.target(1300)!.uncertaintyMs).toBeGreaterThan(150);
});
it('accepts a real server-clock correction outside the RTT bounds instead of running away monotonically',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:50,serverProcessingMs:0});expect(c.serverTarget(200)).toBe(62);
 expect(c.observe({epoch:'epoch-0',generation:0,clientSentMs:200,clientReceivedMs:200,serverTick:50,serverProcessingMs:0})).toBe(true);expect(c.serverTarget(200)).toBe(50);
});
it('refreshes extrapolation freshness with valid noisy probes and still stops on missing control traffic',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:0,serverProcessingMs:0});
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:400,serverTick:0,serverProcessingMs:0});
 expect(c.serverTarget(800)).toBe(48);expect(c.serverTarget(2000)).toBe(c.serverTarget(900));
});

it('makes only the correction required by a tighter causal interval, not a jump to its midpoint',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:600,clientReceivedMs:1000,serverTick:50,serverProcessingMs:0});expect(c.serverTarget(1300)).toBe(80);
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:1050,clientReceivedMs:1300,serverTick:63,serverProcessingMs:0});expect(c.serverTarget(1300)).toBe(78);
});

it('tightens correlated receipt ranges with bounded forward correction and immutable sent commands',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());c.observe({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:250,serverTick:1,serverProcessingMs:0});const sent=c.next(neutral);
 for(const p of [{clientSentMs:500,clientReceivedMs:700,serverTick:32},{clientSentMs:750,clientReceivedMs:850,serverTick:49},{clientSentMs:1000,clientReceivedMs:1200,serverTick:62}]){const before=c.serverTarget(p.clientReceivedMs)!;c.observeReceipt({...p,epoch:'epoch-0',generation:0,serverProcessingMs:0});expect(c.serverTarget(p.clientReceivedMs)!).toBeGreaterThanOrEqual(Math.min(before,p.serverTick));}
 expect(c.serverTarget(1200)).toBeGreaterThanOrEqual(71);expect(sent).toMatchObject({tick:10,seq:100});expect(c.nextTick).toBe(11);
});

it('resets incompatible receipt bounds on a real server correction and clears them across epochs',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());c.observeReceipt({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:100,serverTick:1,serverProcessingMs:0});c.observeReceipt({epoch:'epoch-0',generation:0,clientSentMs:200,clientReceivedMs:200,serverTick:20,serverProcessingMs:0});expect(c.serverTarget(200)).toBe(20);c.suspend();c.begin(offer(1));expect(c.serverTarget(300)).toBeUndefined();c.observeReceipt({epoch:'epoch-1',generation:1,clientSentMs:300,clientReceivedMs:300,serverTick:5,serverProcessingMs:0});expect(c.serverTarget(300)).toBe(5);
});

it('does not accumulate additional forward correction from a same-time receipt batch',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());c.observe({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:250,serverTick:1,serverProcessingMs:0});const p={epoch:'epoch-0',generation:0,clientSentMs:500,clientReceivedMs:700,serverTick:32,serverProcessingMs:0};c.observeReceipt(p);const next={...p,clientSentMs:750,clientReceivedMs:850,serverTick:49};c.observeReceipt(next);const after=c.serverTarget(850);for(let n=0;n<10;n++)c.observeReceipt(next);expect(c.serverTarget(850)).toBe(after);c.observeReceipt({...next,clientSentMs:751,clientReceivedMs:851});expect(c.serverTarget(851)).toBe(after);
});

it('initializes once without retiming counters, then retains the live same-time slew bound',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());const sent=c.next(neutral);
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:1000,clientReceivedMs:1000,serverTick:39,serverProcessingMs:0});
 const receipt={epoch:'epoch-0',generation:0,clientSentMs:750,clientReceivedMs:1000,serverTick:38,serverProcessingMs:0};
 c.observeReceipt(receipt,true);expect(c.serverTarget(1000)).toBe(45);expect(c.nextTick).toBe(11);expect(sent).toMatchObject({tick:10,seq:100});
 c.observeReceipt({...receipt,clientSentMs:500},true);expect(c.serverTarget(1000)).toBe(45);
});

it('does not project a receipt lower bound through a stalled server, and slews future feedback once per elapsed tick',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());
 c.observeReceipt({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:200,serverTick:100,serverProcessingMs:0});
 const command=c.next(neutral);
 const p={epoch:'epoch-0',generation:0,clientSentMs:200,clientReceivedMs:500,serverTick:100,serverProcessingMs:0};
 c.observeReceipt(p,false,true);
 const next={...p,clientSentMs:220,clientReceivedMs:520,serverTick:101};
 const before=c.serverTarget(520)!;c.observeReceipt(next,false,true);
 expect(c.serverTarget(520)).toBeLessThan(before);
 const after=c.serverTarget(520);for(let n=0;n<20;n++)c.observeReceipt(next,false,true);
 expect(c.serverTarget(520)).toBe(after);
 expect(command).toMatchObject({tick:10,seq:100});expect(c.nextTick).toBe(11);
});

it('distinguishes a stale capped estimate from fresh issuance evidence without moving counters',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());const command=c.next(neutral);
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:100,serverProcessingMs:0});
 expect(c.isFresh(500)).toBe(true);expect(c.isFresh(501)).toBe(false);expect(c.isFresh(-1)).toBe(false);expect(c.isFresh(NaN)).toBe(false);
 expect(c.serverTarget(900)).toBe(130);expect(command).toMatchObject({tick:10,seq:100});expect(c.nextTick).toBe(11);
 c.observe({epoch:'epoch-0',generation:0,clientSentMs:900,clientReceivedMs:900,serverTick:154,serverProcessingMs:0});expect(c.isFresh(900)).toBe(true);expect(c.serverTarget(900)).toBe(154);expect(c.nextTick).toBe(11);
 c.suspend();expect(c.isFresh(900)).toBe(false);c.begin(offer(1,11,101));expect(c.isFresh(900)).toBe(false);
});

it('predicts only the next fresh tick boundary without consuming or retiming input',()=>{
 const c=new CanonicalInputClock('a');c.begin(offer());c.observe({epoch:'epoch-0',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:100,serverProcessingMs:0});const command=c.next(neutral);
 expect(c.millisecondsUntilServerTick(101,10)).toBeCloseTo(1000/60-10);expect(c.millisecondsUntilServerTick(100,10)).toBe(0);expect(c.millisecondsUntilServerTick(131,490)).toBeUndefined();expect(c.millisecondsUntilServerTick(140,501)).toBeUndefined();expect(c.millisecondsUntilServerTick(NaN,10)).toBeUndefined();expect(command).toMatchObject({tick:10,seq:100});expect(c.nextTick).toBe(11);
});
