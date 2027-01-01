import {afterEach,it,expect,vi} from 'vitest';
import {CanonicalCommandRetry} from './CanonicalCommandRetry.js';
afterEach(()=>{vi.useRealTimers();});
it('retries an identical detached command after too-future, then stops on acceptance',()=>{
 vi.useFakeTimers();const calls:{bytes:Uint8Array;ack?:((r:unknown)=>void)}[]=[];
 const q=new CanonicalCommandRetry((bytes,ack)=>calls.push({bytes,ack}));const wire=new Uint8Array([1,2,3]);
 q.send(wire);wire[0]=99;calls[0]!.ack!({ok:false,result:'too-future'});
 vi.advanceTimersByTime(49);expect(calls).toHaveLength(1);vi.advanceTimersByTime(1);
 expect(calls[1]!.bytes).toEqual(new Uint8Array([1,2,3]));calls[1]!.ack!({ok:true,result:'accepted'});
 vi.advanceTimersByTime(1000);expect(calls).toHaveLength(2);expect(q.size).toBe(0);expect(q.metrics.retried).toBe(1);
});
it('does not retry old, invalid, duplicate, timed-out or malformed replies',()=>{
 vi.useFakeTimers();const emit=vi.fn();const q=new CanonicalCommandRetry(emit);
 for(const r of [{ok:false,result:'too-old'},{ok:false,result:'invalid'},{ok:true,result:'duplicate'},undefined,{},null]){
  q.send(new Uint8Array([1]));emit.mock.calls.at(-1)![1](r);
 }
 vi.advanceTimersByTime(1000);expect(emit).toHaveBeenCalledTimes(6);expect(q.size).toBe(0);
});
it('bounds attempts and ignores duplicate acknowledgements',()=>{
 vi.useFakeTimers();const emit=vi.fn();const q=new CanonicalCommandRetry(emit);q.send(new Uint8Array([1]));
 for(let i=0;i<3;i++){const ack=emit.mock.calls.at(-1)![1];ack({ok:false,result:'too-future'});ack({ok:false,result:'too-future'});vi.advanceTimersByTime(150);}
 expect(emit).toHaveBeenCalledTimes(3);expect(q.metrics.exhausted).toBe(1);expect(q.size).toBe(0);
});
it('invalidates scheduled retries and stale acknowledgements on clear',()=>{
 vi.useFakeTimers();const emit=vi.fn();const q=new CanonicalCommandRetry(emit);q.send(new Uint8Array([1]));const old=emit.mock.calls[0]![1];
 old({ok:false,result:'too-future'});q.clear();q.send(new Uint8Array([2]));old({ok:false,result:'too-future'});
 vi.advanceTimersByTime(50);expect(emit).toHaveBeenCalledTimes(2);q.clear();expect(q.size).toBe(0);
});
it('expires unanswered commands and caps bookkeeping without dropping initial sends',()=>{
 vi.useFakeTimers();const emit=vi.fn();const q=new CanonicalCommandRetry(emit);
 for(let i=0;i<40;i++)q.send(new Uint8Array([i]));expect(q.size).toBe(32);expect(emit).toHaveBeenCalledTimes(40);expect(emit.mock.calls[39]![1]).toBeUndefined();
 vi.advanceTimersByTime(500);expect(q.size).toBe(0);expect(q.metrics.expired).toBe(32);expect(q.metrics.untracked).toBe(8);
});


it('reports each live receipt once and ignores receipts after epoch cleanup',()=>{vi.useFakeTimers();const emit=vi.fn(),receipt=vi.fn(),q=new CanonicalCommandRetry(emit);q.send(new Uint8Array([1]),receipt);const ack=emit.mock.calls[0]![1];ack({ok:false,result:'too-future',serverTick:1});ack({ok:false,result:'too-future',serverTick:1});expect(receipt).toHaveBeenCalledOnce();q.clear();ack({ok:true,result:'accepted',serverTick:2});expect(receipt).toHaveBeenCalledOnce();});

it('hedges an unanswered edge once with identical bytes and preserves attempt identity',()=>{
 vi.useFakeTimers();const emit=vi.fn(),receipt=vi.fn(),q=new CanonicalCommandRetry(emit);q.send(new Uint8Array([7]),receipt,true);
 vi.advanceTimersByTime(50);expect(emit).toHaveBeenCalledTimes(2);expect(emit.mock.calls[1]![0]).toEqual(new Uint8Array([7]));
 emit.mock.calls[0]![1]({ok:false,result:'too-future'});expect(receipt.mock.calls[0]![1]).toBe(1);
 emit.mock.calls[1]![1]({ok:true,result:'accepted'});expect(receipt.mock.calls[1]![1]).toBe(2);
 vi.advanceTimersByTime(1000);expect(emit).toHaveBeenCalledTimes(2);expect(q.metrics.hedged).toBe(1);expect(q.size).toBe(0);
});
it('cancels edge hedges after fast acceptance and epoch cleanup',()=>{
 vi.useFakeTimers();const emit=vi.fn(),q=new CanonicalCommandRetry(emit);q.send(new Uint8Array([1]),undefined,true);emit.mock.calls[0]![1]({ok:true,result:'accepted'});
 q.send(new Uint8Array([2]),undefined,true);q.clear();vi.advanceTimersByTime(1000);expect(emit).toHaveBeenCalledTimes(2);
});
it('shares the three-attempt budget between a hedge and explicit rejections',()=>{
 vi.useFakeTimers();const emit=vi.fn(),q=new CanonicalCommandRetry(emit);q.send(new Uint8Array([1]),undefined,true);vi.advanceTimersByTime(50);
 emit.mock.calls[0]![1]({ok:false,result:'too-future'});emit.mock.calls[1]![1]({ok:false,result:'too-future'});vi.advanceTimersByTime(149);expect(emit).toHaveBeenCalledTimes(2);vi.advanceTimersByTime(1);
 expect(emit).toHaveBeenCalledTimes(3);emit.mock.calls[2]![1]({ok:false,result:'too-future'});vi.advanceTimersByTime(1000);expect(emit).toHaveBeenCalledTimes(3);expect(q.size).toBe(0);
});

it('keeps a final identical-command attempt after a150ms authority stall',()=>{
 vi.useFakeTimers();const sent:{at:number;bytes:Uint8Array}[]=[];let elapsed=0;const q=new CanonicalCommandRetry((bytes,ack)=>{sent.push({at:elapsed,bytes});ack?.({ok:elapsed>=117,result:elapsed>=117?'accepted':'too-future'});});
 q.send(new Uint8Array([16,0,352%256]));for(let i=0;i<25;i++){elapsed+=10;vi.advanceTimersByTime(10);}
 expect(sent).toHaveLength(3);expect(sent[2]!.at).toBeGreaterThanOrEqual(117);expect(sent.every(s=>s.bytes.toString()===sent[0]!.bytes.toString())).toBe(true);expect(q.metrics.exhausted).toBe(0);expect(q.size).toBe(0);
});


it('counts a terminal too-old edge once across original and hedge receipts',()=>{
 vi.useFakeTimers();const emit=vi.fn(),q=new CanonicalCommandRetry(emit);q.send(new Uint8Array([4]),undefined,true);vi.advanceTimersByTime(50);expect(emit).toHaveBeenCalledTimes(2);emit.mock.calls[0]![1]({ok:false,result:'too-old'});emit.mock.calls[1]![1]({ok:false,result:'too-old'});vi.advanceTimersByTime(1000);expect(q.metrics.tooOld).toBe(1);expect(q.metrics.tooOldEdges).toBe(1);expect(q.metrics.exhausted).toBe(0);expect(q.metrics.expired).toBe(0);expect(q.size).toBe(0);
 q.send(new Uint8Array([0]));emit.mock.calls.at(-1)![1]({ok:false,result:'too-old'});expect(q.metrics.tooOld).toBe(2);expect(q.metrics.tooOldEdges).toBe(1);
});
