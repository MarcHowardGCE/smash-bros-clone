import {it,expect} from 'vitest';
import {GameEngine} from './GameEngine.js';
import {INPUT_BITS as B,getCharacterStats,type CharacterId} from '@smash/shared';
import {checkpointFingerprint} from '../checkpointCodec.js';
function fixture(characterId:CharacterId='zane-corvo'){
 const e=new GameEngine({playerIds:['a','b'],characterIds:{a:characterId,b:'all-rounder'}}),cp=e.createCheckpoint();
 for(const [id,p]of Object.entries(cp.data.state.players))Object.assign(p,{x:id==='a'?600:1000,y:500-getCharacterStats(p.characterId).hurtboxRadius,vx:0,vy:0,state:'IDLE',stateFrame:0,isGrounded:true,isInvincible:false,invincibilityFrames:0,respawnTimer:0});e.restoreCheckpoint(cp);return e;
}
function tick(e:GameEngine,extra:Record<string,unknown>={}){const n=e.getCurrentTick()+1;return e.tickGame(new Map([['a',{playerId:'a',tick:n,seq:n,held:B.ATTACK,pressed:0,released:0,...extra}]])).players.a!;}
it('releases a stick-origin smash while face Attack stays held, including after restore',()=>{
 const e=fixture();tick(e,{pressed:B.ATTACK,cStickX:1,cStickY:0,rightStickHeld:true,faceAttackHeld:false});let p;
 for(let i=0;i<12;i++)p=tick(e,{rightStickHeld:true,faceAttackHeld:false});const cp=e.createCheckpoint(),restored=fixture();restored.restoreCheckpoint(cp);
 const before=p!.chargeFrames;for(let i=0;i<5;i++){const input={rightStickHeld:false,faceAttackHeld:true};p=tick(e,input);tick(restored,input);expect(p.chargeFrames).toBe(before);expect(checkpointFingerprint(e.createCheckpoint())).toBe(checkpointFingerprint(restored.createCheckpoint()));}
});
it('releases a face-origin smash while the right stick stays held',()=>{
 const e=fixture();tick(e,{pressed:B.ATTACK,smashAttack:true,faceAttackHeld:true,rightStickHeld:false});let p;
 for(let i=0;i<12;i++)p=tick(e,{faceAttackHeld:true,rightStickHeld:false});const before=p!.chargeFrames;
 for(let i=0;i<5;i++){p=tick(e,{faceAttackHeld:false,rightStickHeld:true});expect(p.chargeFrames).toBe(before);}
});

for(const characterId of ['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie','mr-wrong','loopy','mrs-tasselbottom','zane-corvo','velvet-reply'] as CharacterId[])it(characterId+' keeps charge ownership across axes/facings and cannot resume after release',()=>{
 for(const facing of [1,-1])for(const axis of ['side','up','down'])for(const owner of ['face','stick']){
  const e=fixture(characterId),cp=e.createCheckpoint();cp.data.state.players.a!.facing=facing as 1|-1;e.restoreCheckpoint(cp);
  const x=axis==='side'?facing:0,y=axis==='up'?-1:axis==='down'?1:0,held=B.ATTACK|(axis==='up'?B.UP:axis==='down'?B.DOWN:0);
  tick(e,{held,pressed:held,faceAttackHeld:owner==='face',rightStickHeld:owner==='stick',...(owner==='stick'?{cStickX:x,cStickY:y}:{smashAttack:true})});let p;
  for(let n=0;n<12;n++)p=tick(e,{faceAttackHeld:owner==='face',rightStickHeld:owner==='stick'});const before=p!.chargeFrames;
  for(let n=0;n<3;n++)p=tick(e,{faceAttackHeld:owner==='face',rightStickHeld:owner==='stick'});expect(p!.chargeFrames).toBeGreaterThan(before);const released=p!.chargeFrames;
  for(let n=0;n<3;n++){p=tick(e,{faceAttackHeld:owner!=='face',rightStickHeld:owner!=='stick'});expect(p.chargeFrames).toBe(released);}
  for(let n=0;n<2;n++){p=tick(e,{faceAttackHeld:true,rightStickHeld:true});expect(p.chargeFrames).toBe(released);}
  let active=false;for(let n=0;n<100;n++){p=tick(e,{held:0,faceAttackHeld:false,rightStickHeld:false});active ||= p.activeHitbox!==null;if(p.state==='IDLE')break;}expect(active).toBe(true);expect(p!.smashChargeSource).toBeUndefined();
 }
});
it('legacy charge packets without split-source metadata keep held-bit compatibility',()=>{const e=fixture();tick(e,{pressed:B.ATTACK,smashAttack:true});let p;for(let i=0;i<8;i++)p=tick(e);expect(p!.chargeFrames).toBeGreaterThan(0);const before=p!.chargeFrames;for(let i=0;i<3;i++){p=tick(e,{held:0});expect(p.chargeFrames).toBe(before);}});
