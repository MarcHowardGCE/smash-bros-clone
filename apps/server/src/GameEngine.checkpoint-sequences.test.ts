import { describe, expect, it } from 'vitest';
import { getCharacterStats, INPUT_BITS, PlayerStateEnum, type CharacterId, type InputEvent } from '@smash/shared';
import { encodeCheckpoint, decodeCheckpoint, checkpointFingerprint } from '@smash/engine';
import { GameEngine } from './GameEngine.js';

const fighters: CharacterId[]=['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie','mr-wrong','loopy','mrs-tasselbottom','zane-corvo','velvet-reply'];
type Checkpoint=ReturnType<GameEngine['createCheckpoint']>;
function step(engine:GameEngine,bits=0){
  const before=engine.createCheckpoint();
  const wire=encodeCheckpoint(before);
  // Fixture-only cast after exact schema/value comparison. Production schema validation is separate.
  const restored=decodeCheckpoint(wire) as Checkpoint;
  expect(restored).toStrictEqual(before);
  const copy=new GameEngine({playerIds:['a','b']});copy.restoreCheckpoint(restored);
  const input:InputEvent={playerId:'a',tick:before.data.tick,seq:before.data.tick,held:bits,pressed:bits,released:0};
  const inputs=new Map<string,InputEvent|null>([['a',input],['b',null]]);
  engine.tickGame(inputs);copy.tickGame(inputs);
  expect(checkpointFingerprint(copy.createCheckpoint())).toBe(checkpointFingerprint(engine.createCheckpoint()));
  return engine.createCheckpoint();
}
function position(engine:GameEngine,id:string,x:number,y:number,grounded=false,facing:1|-1=1){
  const checkpoint=engine.createCheckpoint();
  Object.assign(checkpoint.data.state.players[id]!,{x,y,vx:0,vy:0,facing,
    state:grounded?PlayerStateEnum.IDLE:PlayerStateEnum.AIRBORNE,stateFrame:0,isGrounded:grounded,
    isInvincible:false,invincibilityFrames:0,artCue:undefined,ledgeId:null});
  engine.restoreCheckpoint(checkpoint);
}

describe('wire checkpoint replay during paired and ledge gameplay',()=>{
  for(const fighter of fighters)for(const facing of [-1,1] as const){
    it.each([INPUT_BITS.RIGHT,INPUT_BITS.LEFT,INPUT_BITS.UP,INPUT_BITS.DOWN])(`${fighter} facing ${facing}: grab, pummel and throw %i`,direction=>{
      const engine=new GameEngine({playerIds:['a','b'],characterIds:{a:fighter}});
      position(engine,'a',640,500-getCharacterStats(fighter).hurtboxRadius,true,facing);position(engine,'b',640+30*facing,472,true,-facing as 1|-1);
      let state=step(engine,INPUT_BITS.GRAB);
      for(let t=0;t<30&&!state.data.state.players.a!.isGrabbing;t++)state=step(engine);
      expect(state.data.state.players.a!.isGrabbing).toBe(true);
      for(let t=0;t<12;t++)state=step(engine);
      const percent=state.data.state.players.b!.percent;
      state=step(engine,INPUT_BITS.ATTACK);
      for(let t=0;t<35;t++)state=step(engine);
      expect(state.data.state.players.b!.percent).toBeGreaterThan(percent);
      expect(state.data.state.players.a!.state).toBe(PlayerStateEnum.GRAB_HOLDING);
      state=step(engine,direction);
      let released=false;
      for(let t=0;t<55;t++){
        state=step(engine);
        released ||= !state.data.state.players.a!.isGrabbing && state.data.state.players.b!.hitstunFramesRemaining>0;
      }
      expect(released).toBe(true);
    });
  }
  for(const edge of ['left','right'] as const){
    const x=edge==='left'?150:1130;
    it.each([INPUT_BITS.UP,INPUT_BITS.JUMP,INPUT_BITS.ATTACK,INPUT_BITS.SHIELD,INPUT_BITS.DOWN])(`${edge} catch through getup/drop %i`,option=>{
      const engine=new GameEngine({playerIds:['a','b']});position(engine,'a',x,505);
      let state=step(engine);expect(state.data.state.players.a!.state).toBe(PlayerStateEnum.LEDGE_HANG);
      for(let t=0;t<22;t++)state=step(engine);
      state=step(engine,option);
      expect(state.data.state.players.a!.state).not.toBe(PlayerStateEnum.LEDGE_HANG);
      let released=state.data.ledgeState.get(edge)!.occupantId!=='a';
      for(let t=0;t<100;t++){state=step(engine);released ||= state.data.ledgeState.get(edge)!.occupantId!=='a';}
      expect(released).toBe(true);
    });
    it(`${edge} trump transfers ownership and releases the old occupant`,()=>{
      const engine=new GameEngine({playerIds:['a','b']});position(engine,'a',x,505);step(engine);
      position(engine,'b',x,505);let state=step(engine);let trumped=false;
      for(let t=0;t<42;t++){
        state=step(engine);trumped ||= state.data.state.players.a!.state===PlayerStateEnum.LEDGE_TRUMP;
      }
      expect(trumped).toBe(true);expect(state.data.ledgeState.get(edge)!.occupantId).toBe('b');
    });
  }
});
