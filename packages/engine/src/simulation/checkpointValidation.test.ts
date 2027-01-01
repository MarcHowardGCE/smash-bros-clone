import { describe, expect, it } from 'vitest';
import { GameEngine } from './GameEngine.js';
import { encodeCheckpoint } from '../checkpointCodec.js';
import { PlayerStateEnum } from '@smash/shared';

describe('validated simulation restore boundary',()=>{
  it('accepts the lossless format through the public restore API',()=>{
    const source=new GameEngine({playerIds:['a','b']});
    source.tickGame(new Map());const checkpoint=source.createCheckpoint();
    const destination=new GameEngine({playerIds:['a','b']});
    destination.restoreEncodedCheckpoint(encodeCheckpoint(checkpoint));
    expect(destination.createCheckpoint()).toStrictEqual(checkpoint);
  });
  const corruptions: [string,(checkpoint:any)=>void][]=[
    ['missing data',c=>delete c.data],
    ['wrong state map',c=>c.data.state.players=[]],
    ['missing player flag',c=>delete c.data.state.players.a.isGrounded],
    ['invalid optional combat field',c=>c.data.state.players.a.shieldGrabStartup='bad'],
    ['nonfinite position',c=>c.data.state.players.a.x=NaN],
    ['wrong nested grab timer',c=>c.data.grabClocks.set('a',{victimId:'b',startTick:0,passiveTicks:90,remainingTenths:'bad',stickDirection:0})],
    ['wrong ledge cooldown type',c=>c.data.ledgeState.get('left').cooldowns=[]],
    ['unknown top field',c=>c.extra=1],
    ['wrong FSM scalar cache',c=>c.controllers[0][1].states.find(([name]:[string])=>name===PlayerStateEnum.ATTACK)[1].totalFrames='bad'],
    ['extra FSM field',c=>c.controllers[0][1].states[0][1].untracked=1],
    ['fractional simulation tick',c=>c.data.tick=0.5],
    ['negative simulation tick',c=>c.data.tick=-1],
  ];
  it.each(corruptions)('rejects %s before changing the running simulation',(_,mutate)=>{
    const engine=new GameEngine({playerIds:['a','b']});engine.tickGame(new Map());
    const before=engine.createCheckpoint(),bad=structuredClone(before);mutate(bad);
    expect(()=>engine.restoreEncodedCheckpoint(encodeCheckpoint(bad))).toThrow();
    expect(engine.createCheckpoint()).toStrictEqual(before);
  });
});
