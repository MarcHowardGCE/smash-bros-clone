import {it,expect} from 'vitest';
import {GameEngine} from '@smash/server/engine';
import {INPUT_BITS as B, getCharacterStats, type CharacterId, type InputEvent} from '@smash/shared';
import {LocalPredictor} from './LocalPredictor';
const fighters:CharacterId[]=['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie','mr-wrong','loopy','mrs-tasselbottom','zane-corvo','velvet-reply'];
for(const characterId of fighters)for(const kind of ['digital-run','analog-walk-run','tap-jump','held-jump','double-jump'] as const){
 it(characterId+' predicts '+kind+' on the authoritative movement timeline',()=>{
  const engine=new GameEngine({playerIds:['a','b'],characterIds:{a:characterId,b:'all-rounder'}}),state=(engine as any).state;
  Object.assign(state.players.a,{x:500,y:500-getCharacterStats(characterId).hurtboxRadius,vx:0,vy:0,isGrounded:true,state:'IDLE',stateFrame:0,respawnTimer:0});
  engine.tickGame(new Map());
  const predictor=new LocalPredictor('a');predictor.initialize({...state.players.a});
  let heldBefore=0;const snapshots:ReturnType<GameEngine["getSnapshot"]>[]=[];
  for(let t=0;t<65;t++){
   const jump=kind==='tap-jump'?t===0:kind==='held-jump'?t<8:kind==='double-jump'?(t<8||t===14):false;
   const axis=kind==='analog-walk-run'?(t<15?.3:t<35?1:t<50?-.4:0):kind==='digital-run'?(t<30?1:t<45?-1:0):0;
   const held=(jump?B.JUMP:0)|(axis>=.5?B.RIGHT:axis<=-.5?B.LEFT:0);
   const input:InputEvent={playerId:'a',tick:t,seq:t,held,pressed:held&~heldBefore,released:heldBefore&~held,...(kind==='analog-walk-run'?{stickX:axis,stickY:0}:{})};heldBefore=held;
   const actual=engine.tickGame(new Map([['a',input]])).players.a!;predictor.onInput(input);const predicted=predictor.getPredictedState()!;
   snapshots.push(engine.getSnapshot(t*1000/60,{a:t}));
   if(t>=6&&t%3===0){predictor.onServerSnapshot(snapshots[t-6]!);const replay=predictor.getPredictedState()!;expect(replay.x,'delayed replay x '+t).toBeCloseTo(actual.x,7);expect(replay.y,'delayed replay y '+t).toBeCloseTo(actual.y,7);expect(replay.stateFrame,'delayed replay frame '+t).toBe(actual.stateFrame);}
   expect(predicted.x,'x at tick '+t).toBeCloseTo(actual.x,7);expect(predicted.y,'y at tick '+t).toBeCloseTo(actual.y,7);
   expect(predicted.vx,'vx at tick '+t).toBeCloseTo(actual.vx,7);expect(predicted.vy,'vy at tick '+t).toBeCloseTo(actual.vy,7);
   expect(predicted.state,'state at tick '+t).toBe(actual.state);expect(predicted.stateFrame,'animation frame at tick '+t).toBe(actual.stateFrame);
  }
 });
}
