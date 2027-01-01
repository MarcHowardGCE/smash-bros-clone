import {findStartupActionFrame} from './startup-pose-response.cjs';
import './roster-response.browser.ts';
const w=window as any,baseBoot=w.boot;
/** First canonical-frame keyboard input; no debug-send or state mutation. */
w.boot=async(...args:any[])=>{
 await baseBoot(...args);if(args[1]!=='online')throw Error('Startup fixture requires online mode');
 const client=w.client,pilot=client.canonicalPilot,actions=args[9]??['Move','Attack','Shield','Jump'];
 w.startup={fired:false};
 w.afterResponseDraw=(state:any)=>{const id=client.myPlayerId,p=state.players.get(id);if(!p)return;if(w.startup.fired){if(w.startup.frames.length<120)w.startup.frames.push({time:performance.now(),state:p.state,grounded:p.isGrounded,hasDoubleJump:p.hasDoubleJump,vy:p.vy});return;}if(pilot.mode!=='canonical')return;
  const at=performance.now(),action=actions[p.slotIndex%actions.length],code=action==='Move'?(p.x<640?'ArrowRight':'ArrowLeft'):({Attack:'KeyZ',Shield:'ShiftLeft',Jump:'Space'} as any)[action];if(!code)throw Error('Unsupported startup action');
  const facing=action==='Move'?(code==='ArrowRight'?1:-1):p.facing;
  w.startup={fired:true,action,code,playerId:id,firstFrameAt:at,firstFrameWallMs:performance.timeOrigin+at,modelTick:pilot.model.tick,clockNext:pilot.clock?.nextTick,serverEstimate:pilot.clock?.serverTarget(at),receiptClockSamples:pilot.shadowStatus().receiptClockSamples,initialState:p.state,initialGrounded:p.isGrounded,initialHasDoubleJump:p.hasDoubleJump,initialFacing:p.facing,frames:[]};
  // A native key is delivered as a separate task, never inside the draw callback.
  setTimeout(()=>{performance.mark('startup-key-seat'+p.slotIndex);w.arm(action,facing);window.dispatchEvent(new KeyboardEvent('keydown',{code,key:code,bubbles:true}));w.startup.keyAt=performance.now();
  setTimeout(()=>{window.dispatchEvent(new KeyboardEvent('keyup',{code,key:code,bubbles:true}));w.startup.releaseAt=performance.now();},75);},0);
 };
 const finish=w.finish;w.finish=()=>{const data=finish(),s=w.startup,bit=({ArrowLeft:1,ArrowRight:2,Space:4,KeyZ:16,ShiftLeft:64}as any)[s.code];
  const actions=data.actions.map((a:any)=>{const f=findStartupActionFrame(s,a);return a.action==='Move'?a:{...a,responseMs:f?f.time-a.time:null,state:f?.state,art:f?data.missingArt===0:false};});
  return {...data,actions,startup:{...s,edges:data.inputs.filter((i:any)=>(i.pressed|i.released)&bit)}};};
};
