import { describe, expect, it } from 'vitest';
import { INPUT_BITS, PlayerStateEnum, type CharacterId, type InputEvent } from '@smash/shared';
import { GameEngine } from './GameEngine.js';

const fighters: CharacterId[] = ['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie','mr-wrong','loopy','mrs-tasselbottom','zane-corvo','velvet-reply'];
function command(id: string, tick: number): InputEvent {
  const phase=tick%180;
  const held=phase<35?INPUT_BITS.RIGHT:phase<70?INPUT_BITS.LEFT:phase<90?INPUT_BITS.SHIELD:0;
  const pressed=phase===95?INPUT_BITS.JUMP:phase===108||phase===140?INPUT_BITS.ATTACK:phase===155?INPUT_BITS.GRAB:0;
  return {playerId:id,tick,seq:tick,held:held|pressed,pressed,released:0};
}
function advance(engine: GameEngine, start: number, count: number, ids=['a','b']) {
  for(let t=start;t<start+count;t++)engine.tickGame(new Map(ids.map(id=>[id,command(id,t)])));
}

describe('complete simulation checkpoints',()=>{
  it.each(fighters)('restores and replays every tick exactly for %s',characterId=>{
    const original=new GameEngine({playerIds:['a','b'],characterIds:{a:characterId,b:'all-rounder'}});
    advance(original,0,112);
    const checkpoint=original.createCheckpoint();
    const restored=new GameEngine({playerIds:['a','b']});
    restored.restoreCheckpoint(checkpoint);
    for(let t=112;t<400;t++){
      advance(original,t,1);advance(restored,t,1);
      expect(restored.createCheckpoint()).toStrictEqual(original.createCheckpoint());
    }
    // Restore on the same instance after substantial divergent advancement.
    restored.restoreCheckpoint(checkpoint);
    expect(restored.createCheckpoint()).toStrictEqual(checkpoint);
  });

  it.each([2,3,4])('replays %i-player contact, shield and stock-loss state',count=>{
    const ids=['a','b','c','d'].slice(0,count);
    const original=new GameEngine({playerIds:ids});
    const seed=original.createCheckpoint();
    for(const [i,id]of ids.entries())Object.assign(seed.data.state.players[id]!,{
      x:500+i*35,y:seed.data.state.players[id]!.y,isGrounded:true,state:PlayerStateEnum.IDLE,
      artCue:undefined,invincibilityFrames:0,isInvincible:false,facing:i%2===0?1:-1,
    });
    original.restoreCheckpoint(seed);
    const copy=new GameEngine({playerIds:ids});
    for(let t=0;t<240;t++){
      if(t%17===0)copy.restoreCheckpoint(original.createCheckpoint());
      advance(original,t,1,ids);advance(copy,t,1,ids);
      expect(copy.createCheckpoint()).toStrictEqual(original.createCheckpoint());
    }
    const ko=original.createCheckpoint();ko.data.state.players.a!.y=100000;
    original.restoreCheckpoint(ko);copy.restoreCheckpoint(ko);
    advance(original,240,1,ids);advance(copy,240,1,ids);
    expect(copy.createCheckpoint()).toStrictEqual(original.createCheckpoint());
    expect(original.createCheckpoint().data.state.players.a!.stocks).toBeLessThan(3);
  });

  it.each(['hit','shield','grab'] as const)('replays a confirmed %s across the contact tick',kind=>{
    const engine=new GameEngine({playerIds:['a','b']});
    const seed=engine.createCheckpoint();
    for(const [i,id] of ['a','b'].entries())Object.assign(seed.data.state.players[id]!,{
      x:640+i*30,y:472,vx:0,vy:0,isGrounded:true,state:PlayerStateEnum.IDLE,
      artCue:undefined,isInvincible:false,invincibilityFrames:0,facing:i===0?1:-1,
    });
    engine.restoreCheckpoint(seed);
    let observed=false;
    for(let t=0;t<35;t++){
      const input=(id:string,bits:number):InputEvent=>({playerId:id,tick:t,seq:t,held:bits,pressed:t===0?bits:0,released:0});
      const inputs=new Map([['a',input('a',t===0?(kind==='grab'?INPUT_BITS.GRAB:INPUT_BITS.ATTACK):0)],['b',input('b',kind==='shield'?INPUT_BITS.SHIELD:0)]]);
      const before=engine.createCheckpoint();
      engine.tickGame(inputs);
      const after=engine.createCheckpoint();
      const replay=new GameEngine({playerIds:['a','b']});replay.restoreCheckpoint(before);replay.tickGame(inputs);
      expect(replay.createCheckpoint()).toStrictEqual(after);
      observed ||= kind==='hit'?after.data.state.players.b!.percent>0:
        kind==='shield'?after.data.state.players.b!.shieldStunFrames>0:after.data.grabClocks.size>0;
      // Pending events must also survive a checkpoint after actual contact.
      if(after.data.hitEvents.length){replay.restoreCheckpoint(after);expect(replay.createCheckpoint()).toStrictEqual(after);}
    }
    expect(observed).toBe(true);
  });

  it('has no mutable field omitted from the checkpoint inventory',()=>{
    const engine=new GameEngine({playerIds:['a','b']});
    const checkpoint=engine.createCheckpoint();
    expect(Object.keys(engine).sort()).toEqual([
      ...Object.keys(checkpoint.data),'fsmControllers','practice','stage','matchPlayerCount',
    ].sort());
  });

  it('round-trips nested ledge/grab maps, pending events and cached FSM memory without aliases',()=>{
    const engine=new GameEngine({playerIds:['a','b'],practice:true});
    const checkpoint=engine.createCheckpoint();
    checkpoint.data.grabProtectedUntil.set('a',71);
    checkpoint.data.grabClocks.set('a',{victimId:'b',startTick:3,passiveTicks:70,remainingTenths:410,stickDirection:1});
    checkpoint.data.ledgeState.set('test',{occupantId:'a',cooldowns:new Map([['b',30]])});
    checkpoint.data.ledgeCatches.set('a',{unlockTick:19,input:command('a',95)});
    checkpoint.data.ledgeApproaches.set('b',{ledgeId:'test',startX:12,startY:20,ticks:2,state:PlayerStateEnum.AIRBORNE,stateFrame:4});
    checkpoint.data.ledgeTrumps.set('b',{ledgeId:'test',popTick:23});
    checkpoint.data.techAttemptBuffered.set('a',true);
    checkpoint.data.consecutiveLedgeGrabs.set('a:test',3);
    checkpoint.data.practicePercents.set('a',100);
    checkpoint.data.controllerFlick.set('a',{x:1,y:0,h:2,v:0});
    const attack=checkpoint.controllers[0]![1].states.find(([name])=>name===PlayerStateEnum.ATTACK)!;
    attack[1].totalFrames=123;
    engine.restoreCheckpoint(checkpoint);
    const roundTrip=engine.createCheckpoint();
    expect(roundTrip).toStrictEqual(checkpoint);
    checkpoint.data.grabClocks.get('a')!.remainingTenths=0;
    checkpoint.data.ledgeState.get('test')!.cooldowns.clear();
    attack[1].totalFrames=0;
    expect(engine.createCheckpoint()).toStrictEqual(roundTrip);
    roundTrip.data.state.players.a!.hitPlayerIds.add('mutation');
    expect(engine.createCheckpoint().data.state.players.a!.hitPlayerIds.has('mutation')).toBe(false);
  });

  it('rejects incompatible configuration and corrupt registries before mutation',()=>{
    const engine=new GameEngine({playerIds:['a','b']});const before=engine.createCheckpoint();
    const wrong=new GameEngine({playerIds:['a','b'],practice:true}).createCheckpoint();
    expect(()=>engine.restoreCheckpoint(wrong)).toThrow('Incompatible');
    const bad=structuredClone(before);bad.controllers[0]![1].states.pop();
    expect(()=>engine.restoreCheckpoint(bad)).toThrow('Incompatible FSM');
    expect(engine.createCheckpoint()).toStrictEqual(before);
  });
});
