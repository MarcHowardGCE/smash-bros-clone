import {it,expect,vi} from 'vitest';
import {decode} from '@msgpack/msgpack';
import {decodeCheckpointGraph} from '@smash/engine';
import {PlayerStateEnum as S} from '@smash/shared';
import {CanonicalRoomPilot} from './CanonicalRoomPilot.js';
import {GameEngine} from './GameEngine.js';
it('publishes a natural final KO even inside the six-tick anchor interval',()=>{
 const engine=new GameEngine({playerIds:['a','b']}),initial=engine.createCheckpoint();
 Object.assign(initial.data.state.players.b!,{y:815,vy:20,state:S.AIRBORNE,isGrounded:false,stocks:1,isInvincible:false,invincibilityFrames:0});engine.restoreCheckpoint(initial);
 let checkpoint=engine.createCheckpoint(),driver:any,after:any;const sent:{name:string;data:any}[]=[];
 const session={pause:vi.fn(),resume:vi.fn(),canonicalCheckpoint:()=>checkpoint,setCanonicalInputSource:(_source:any,callback:any)=>{after=callback;},setCanonicalDriver:(callback:any)=>{driver=callback;}};
 const io={to:()=>({emit:(name:string,data:any)=>sent.push({name,data})})};const pilot=new CanonicalRoomPilot(session as any,io as any,'TEST',['a','b']);
 Object.defineProperty((pilot as any).transport,'ready',{get:()=>true});(pilot as any).transport.consume=()=>new Map();(pilot as any).lastAnchorTick=0;
 try{
  for(let i=0;i<20&&checkpoint.data.state.matchPhase!=='result';i++){const frame=driver();checkpoint=frame.simulation;if(checkpoint.data.state.matchPhase==='result'||i%3===2)after();}
  expect(checkpoint.data.state.matchPhase).toBe('result');expect(checkpoint.data.tick).toBeLessThan(6);
  const packets=sent.filter(p=>p.name==='canonical:authority');expect(packets).toHaveLength(1);
  const final=decodeCheckpointGraph((decode(packets[0]!.data) as any).graph) as any;expect(final.simulation.data.state.matchPhase).toBe('result');expect(final.simulation.data.state.players.b.stocks).toBe(0);
 }finally{pilot.dispose();}
});
