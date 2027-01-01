import {it,expect} from 'vitest';
import {GameEngine} from './GameEngine.js';
import {INPUT_BITS as B,PlayerStateEnum as S,type CharacterId} from '@smash/shared';

const roster:CharacterId[]=['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie','mr-wrong','loopy','mrs-tasselbottom','zane-corvo','velvet-reply'];
for(const characterId of roster)it(characterId+' starts a fresh aerial at the walk-off handoff and keeps it on the following tick',()=>{
 for(const facing of [1,-1] as const){
  const engine=new GameEngine({playerIds:['a','b'],characterIds:{a:characterId,b:'all-rounder'}}),cp=engine.createCheckpoint();
  Object.assign(cp.data.state.players.a!,{x:640,y:180,vx:0,vy:0,facing,state:S.WALK,stateFrame:0,isGrounded:false,isInvincible:false,invincibilityFrames:0,respawnTimer:0});
  cp.controllers.find(([id])=>id==='a')![1].stateName=S.WALK;engine.restoreCheckpoint(cp);
  const input={playerId:'a',tick:1,seq:1,held:B.ATTACK|(facing===1?B.RIGHT:B.LEFT),pressed:B.ATTACK,released:0,faceAttackHeld:true,faceAttackPressed:true};
  const first=engine.tickGame(new Map([['a',input]])).players.a!;expect(first.state).toBe(S.AIR_ATTACK);expect(first.currentMoveId).not.toBeNull();
  const second=engine.tickGame(new Map([['a',{...input,tick:2,seq:2,pressed:0,faceAttackPressed:false}]])).players.a!;expect(second.state).toBe(S.AIR_ATTACK);expect(second.currentMoveId).toBe(first.currentMoveId);
 }
});
