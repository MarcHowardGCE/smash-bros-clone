import {checkpointFingerprint} from '../checkpointCodec.js';
import {it,expect} from 'vitest';
import {GameEngine} from './GameEngine.js';import {RollbackMatch} from './RollbackMatch.js';import {INPUT_BITS as B,getCharacterStats} from '@smash/shared';
function setup(enabled=true){const e=new GameEngine({playerIds:['a','b']}),cp=e.createCheckpoint();for(const [id,p]of Object.entries(cp.data.state.players))Object.assign(p,{x:id==='a'?400:1000,y:500-getCharacterStats(p.characterId).hurtboxRadius,vx:0,vy:0,isGrounded:true,state:'IDLE',stateFrame:0,respawnTimer:0,invincibilityFrames:0,isInvincible:false});return new RollbackMatch(cp,'one',120,60,6,true,true,enabled);}
const command=(tick:number,owner:'face'|'stick',release=false)=>({version:2 as const,epoch:'one',playerId:'a',tick,seq:tick,input:{playerId:'a',tick,seq:tick,held:B.ATTACK,pressed:tick===1?B.ATTACK:0,released:0,faceAttackHeld:owner==='face'?!release:release,rightStickHeld:owner==='stick'?!release:release,...(tick===1?owner==='stick'?{cStickX:1,cStickY:0}:{smashAttack:true}:{})}});
for(const owner of ['face','stick'] as const)it(owner+' survives a missing-input gap and stops on its explicit release with the other source held',()=>{
 const m=setup();m.submit('a',command(1,owner));for(let n=0;n<11;n++)m.advance();const before=m.snapshot().players.a!;expect(before.smashChargeSource).toBe(owner);expect(before.chargeFrames).toBeGreaterThan(6);
 expect(m.inputAt('a',8)).toBeUndefined();expect(m.checkpoint().held.get('a')!.tick).toBe(1);
 m.submit('a',command(12,owner,true));m.advance();const after=m.snapshot().players.a!;expect(after.smashChargeSource).toBe('released');expect(after.chargeFrames).toBe(before.chargeFrames);
});
it('retains legacy expiry by default and bounds the canonical hold at the existing full charge',()=>{
 const old=setup(false);old.submit('a',command(1,'stick'));for(let i=0;i<12;i++)old.advance();expect(old.snapshot().players.a!.smashChargeSource).toBe('released');
 const m=setup();m.submit('a',command(1,'stick'));let max=0,active=false;for(let i=0;i<115;i++){m.advance();const a=m.snapshot().players.a!;max=Math.max(max,a.chargeFrames);active ||= !!a.activeHitbox;}expect(max).toBe(60);expect(active).toBe(true);expect(m.snapshot().players.a!.state).toBe('IDLE');
});
it('does not extend a missing movement hold',()=>{const m=setup();const c=command(1,'face');Object.assign(c.input,{held:B.RIGHT,pressed:B.RIGHT,faceAttackHeld:false,smashAttack:false});m.submit('a',c);for(let i=0;i<40;i++)m.advance();expect(Math.abs(m.snapshot().players.a!.vx)).toBeLessThan(.01);expect(m.snapshot().players.a!.currentMoveId).toBeNull();});

it('reconciles a delayed real release to the same result without changing its assigned identity',()=>{
 const early=setup(),late=setup();for(const m of [early,late])m.submit('a',command(1,'stick'));
 const release=command(12,'stick',true);for(let tick=1;tick<=20;tick++){
  if(tick===12)early.submit('a',release);if(tick===18){late.submit('a',release);expect(late.reconcileInputs().status).toBe('replayed');}early.advance();late.advance();
 }
 expect(late.inputAt('a',12)).toMatchObject({tick:12,seq:12});expect(checkpointFingerprint(late.checkpoint())).toBe(checkpointFingerprint(early.checkpoint()));
});
