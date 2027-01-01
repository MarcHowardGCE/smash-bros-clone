import {UPDATE_PRIORITY,type Ticker} from 'pixi.js';

export interface CanonicalPresentationHandle {request():void;requestInput?():void;requestContact?(immediate?:boolean):void;stop():void;}

/** Present before Pixi's normal draw. Live contact can borrow one early draw;
 * its next frame repays the budget. Input uses regular cadence to avoid repayment gaps. */
export function createCanonicalPresentationLoop(
 ticker:Pick<Ticker,'add'|'remove'>,present:()=>void,draw:()=>void,
):CanonicalPresentationHandle{
 const interval=1000/60;
 let microtaskPending=false,earlyPending=false,debtUntil=-Infinity;
 let stopped=false,dirty=false,deferredFrame=false,lastWasRequested=false,lastPresented=-Infinity,timer:ReturnType<typeof setTimeout>|undefined;
 const cancel=()=>{if(timer!==undefined){clearTimeout(timer);timer=undefined;}};
 const wait=(at:number)=>Math.max(interval-(at-lastPresented),debtUntil-at);
 const update=()=>{const at=performance.now(),borrow=earlyPending&&at>=debtUntil&&at-lastPresented<interval,previous=lastPresented;earlyPending=false;present();lastPresented=at;if(borrow)debtUntil=Math.max(debtUntil,previous+2*interval);};
 const onFrame=()=>{if(stopped)return;const at=performance.now();if(at<debtUntil||(lastWasRequested&&at-lastPresented<interval-.5)){dirty=true;deferredFrame=true;if(timer===undefined)timer=setTimeout(flush,Math.max(1,Math.ceil(wait(at))));return;}cancel();dirty=false;deferredFrame=false;lastWasRequested=false;update();};
 const flush=()=>{
  timer=undefined;if(stopped||!dirty)return;
  const at=performance.now(),borrow=earlyPending&&at>=debtUntil,delay=borrow?0:wait(at);
  if(delay>0){timer=setTimeout(flush,Math.ceil(delay));return;}
  dirty=false;lastWasRequested=!deferredFrame;deferredFrame=false;update();if(!stopped)draw();
 };
 const queue=()=>{cancel();if(!microtaskPending){microtaskPending=true;queueMicrotask(()=>{microtaskPending=false;flush();});}};
 const request=(early=false,immediate=false)=>{
  if(stopped)return;dirty=true;deferredFrame=false;earlyPending ||= early;
  const at=performance.now();
  if((earlyPending&&at>=debtUntil)||wait(at)<=0){if(immediate){cancel();flush();}else queue();}
  else if(timer===undefined)timer=setTimeout(flush,Math.max(1,Math.ceil(wait(at))));
 };
 ticker.add(onFrame,undefined,UPDATE_PRIORITY.HIGH);
 return {
  request:()=>request(),requestInput:()=>request(),requestContact:(immediate=false)=>request(true,immediate),
  stop(){if(stopped)return;stopped=true;dirty=false;earlyPending=false;cancel();ticker.remove(onFrame);},
 };
}
