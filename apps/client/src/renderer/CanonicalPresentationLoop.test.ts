import {it,expect,vi} from 'vitest';
import {UPDATE_PRIORITY} from 'pixi.js';
import {createCanonicalPresentationLoop} from './CanonicalPresentationLoop.js';

function fixture(){
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance','queueMicrotask']});
 const ticker={add:vi.fn(),remove:vi.fn()},present=vi.fn(),draw=vi.fn();
 const loop=createCanonicalPresentationLoop(ticker as any,present,draw);
 return {ticker,present,draw,loop,frame:()=>ticker.add.mock.calls[0][0](),close:()=>{loop.stop();vi.useRealTimers();}};
}
it('updates at Pixi high priority before its normal low-priority draw',()=>{
 const f=fixture();try{expect(f.ticker.add.mock.calls[0][2]).toBe(UPDATE_PRIORITY.HIGH);expect(UPDATE_PRIORITY.HIGH).toBeGreaterThan(UPDATE_PRIORITY.LOW);f.frame();expect(f.present).toHaveBeenCalledOnce();expect(f.draw).not.toHaveBeenCalled();}finally{f.close();}
});
it('coalesces fresh intent into a real present-then-draw, without waiting for rAF',()=>{
 const f=fixture(),order:string[]=[];try{f.present.mockImplementation(()=>order.push('present'));f.draw.mockImplementation(()=>order.push('draw'));f.loop.request();f.loop.request();expect(vi.getTimerCount()).toBe(1);expect(order).toEqual([]);vi.advanceTimersByTime(0);expect(order).toEqual(['present','draw']);}finally{f.close();}
});
it('does not draw from idle polling and bounds requested redraws to the frame interval',()=>{
 const f=fixture();try{vi.advanceTimersByTime(1000);expect(f.draw).not.toHaveBeenCalled();f.loop.request();vi.advanceTimersByTime(0);expect(f.draw).toHaveBeenCalledOnce();for(let n=0;n<20;n++)f.loop.request();vi.advanceTimersByTime(16);expect(f.draw).toHaveBeenCalledOnce();vi.advanceTimersByTime(1);expect(f.draw).toHaveBeenCalledTimes(2);}finally{f.close();}
});
it('lets the normal frame satisfy a pending request without an extra draw',()=>{
 const f=fixture();try{f.frame();vi.advanceTimersByTime(1);f.loop.request();vi.advanceTimersByTime(14);f.frame();vi.advanceTimersByTime(100);expect(f.present).toHaveBeenCalledTimes(2);expect(f.draw).not.toHaveBeenCalled();}finally{f.close();}
});
it('defers an immediately following normal frame by at most one interval, not another rAF',()=>{
 const f=fixture();try{f.loop.request();vi.advanceTimersByTime(0);f.frame();expect(f.present).toHaveBeenCalledOnce();vi.advanceTimersByTime(17);expect(f.present).toHaveBeenCalledTimes(2);expect(f.draw).toHaveBeenCalledTimes(2);vi.advanceTimersByTime(100);expect(f.present).toHaveBeenCalledTimes(2);}finally{f.close();}
});
it('cancels pending work and unsubscribes exactly once on stop',()=>{
 const f=fixture();try{f.loop.request();f.loop.stop();f.loop.stop();f.frame();vi.advanceTimersByTime(100);f.loop.request();expect(f.present).not.toHaveBeenCalled();expect(f.draw).not.toHaveBeenCalled();expect(f.ticker.remove).toHaveBeenCalledOnce();expect(f.ticker.remove.mock.calls[0][0]).toBe(f.ticker.add.mock.calls[0][0]);}finally{f.close();}
});
it('does not draw a destroyed scene if presentation stops the loop',()=>{
 const f=fixture();try{f.present.mockImplementation(()=>f.loop.stop());f.loop.request();vi.advanceTimersByTime(0);expect(f.present).toHaveBeenCalledOnce();expect(f.draw).not.toHaveBeenCalled();}finally{f.close();}
});

it('presents overdue intent before another timer task without reentering the caller',()=>{
 const f=fixture(),order:string[]=[];try{
  f.present.mockImplementation(()=>order.push('present'));f.draw.mockImplementation(()=>order.push('draw'));
  f.loop.request();f.loop.request();order.push('input-complete');
  expect(order).toEqual(['input-complete']);vi.runAllTicks();
  expect(order).toEqual(['input-complete','present','draw']);
  f.loop.request();vi.runAllTicks();expect(f.draw).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(17);expect(f.draw).toHaveBeenCalledTimes(2);
 }finally{f.close();}
});
it('replaces a late timer with one overdue microtask and preserves the draw cap',()=>{
 const f=fixture();try{
  f.frame();f.loop.request();const now=vi.spyOn(performance,'now').mockReturnValue(40);
  f.loop.request();f.loop.request();vi.runAllTicks();expect(f.draw).toHaveBeenCalledOnce();
  f.loop.request();vi.runAllTicks();expect(f.draw).toHaveBeenCalledOnce();now.mockRestore();
 }finally{f.close();}
});
it('a normal frame or stop can satisfy/cancel a queued microtask',()=>{
 const f=fixture();try{
  f.loop.request();f.frame();vi.runAllTicks();expect(f.present).toHaveBeenCalledOnce();expect(f.draw).not.toHaveBeenCalled();
  vi.advanceTimersByTime(20);f.loop.request();f.loop.stop();vi.runAllTicks();expect(f.present).toHaveBeenCalledOnce();
 }finally{f.close();}
});


it('draws a fresh contact before another task and repays its early frame budget',()=>{
 const f=fixture();try{f.frame();vi.advanceTimersByTime(5);f.loop.requestContact!();expect(f.draw).not.toHaveBeenCalled();vi.runAllTicks();expect(f.present).toHaveBeenCalledTimes(2);expect(f.draw).toHaveBeenCalledOnce();
 for(let i=0;i<20;i++)f.loop.requestContact!();vi.runAllTicks();expect(f.draw).toHaveBeenCalledOnce();f.frame();vi.advanceTimersByTime(28);expect(f.draw).toHaveBeenCalledOnce();vi.advanceTimersByTime(1);expect(f.draw).toHaveBeenCalledTimes(2);
 }finally{f.close();}
});
it('coalesces contact and normal requests and cancels an early contact on stop',()=>{
 const f=fixture();try{f.frame();vi.advanceTimersByTime(5);f.loop.request();f.loop.requestContact!();f.loop.request();vi.runAllTicks();expect(f.draw).toHaveBeenCalledOnce();vi.advanceTimersByTime(40);f.loop.requestContact!();f.loop.stop();vi.runAllTicks();expect(f.draw).toHaveBeenCalledOnce();}finally{f.close();}
});
it('keeps repeated early contacts within the repaid frame budget',()=>{
 const f=fixture();try{f.frame();for(let i=0;i<1000;i++){vi.advanceTimersByTime(1);f.loop.requestContact!();vi.runAllTicks();}expect(f.present.mock.calls.length).toBeLessThanOrEqual(61);}finally{f.close();}
});


it('can show a fresh authority contact before the next packet without bypassing draw debt',()=>{
 const f=fixture(),order:string[]=[];try{f.frame();f.present.mockImplementation(()=>order.push('present'));f.draw.mockImplementation(()=>order.push('draw'));vi.advanceTimersByTime(5);f.loop.requestContact!(true);order.push('next-packet');expect(order).toEqual(['present','draw','next-packet']);
 f.loop.requestContact!(true);expect(f.draw).toHaveBeenCalledOnce();vi.advanceTimersByTime(29);expect(f.draw).toHaveBeenCalledTimes(2);
 }finally{f.close();}
});


it('keeps input on cadence while a live contact can preempt its wait',()=>{
 const f=fixture();try{f.frame();vi.advanceTimersByTime(5);f.loop.requestInput!();expect(f.draw).not.toHaveBeenCalled();vi.runAllTicks();expect(f.draw).not.toHaveBeenCalled();f.loop.requestContact!(true);expect(f.draw).toHaveBeenCalledOnce();f.loop.requestContact!(true);vi.advanceTimersByTime(29);expect(f.draw).toHaveBeenCalledTimes(2);}finally{f.close();}
});
it('bounds repeated input draws by regular cadence',()=>{
 const f=fixture();try{f.frame();for(let i=0;i<1000;i++){vi.advanceTimersByTime(1);f.loop.requestInput!();vi.runAllTicks();}expect(f.present.mock.calls.length).toBeLessThanOrEqual(61);}finally{f.close();}
});

it('does not borrow a following frame for input press or release',()=>{
 const f=fixture(),times:number[]=[];try{f.present.mockImplementation(()=>times.push(performance.now()));f.frame();vi.advanceTimersByTime(4);f.loop.requestInput!();vi.runAllTicks();expect(times).toEqual([0]);vi.advanceTimersByTime(13);expect(times).toEqual([0,17]);vi.advanceTimersByTime(4);f.loop.requestInput!();vi.advanceTimersByTime(13);expect(times).toEqual([0,17,34]);}finally{f.close();}
});
