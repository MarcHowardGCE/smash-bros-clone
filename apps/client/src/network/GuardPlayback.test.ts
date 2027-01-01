import {it,expect} from 'vitest';
import {GameEngine} from '@smash/engine/simulation';
import {GuardPlayback} from './GuardPlayback.js';
function fixture(){const s=new GameEngine({playerIds:['local','guard','near']}).getSnapshot(0,{});for(const [id,p]of Object.entries(s.players))Object.assign(p,{x:id==='local'?100:id==='guard'?600:120,y:472,vx:0,vy:0,state:'IDLE',stateFrame:0,isGrounded:true,isInvincible:false,invincibilityFrames:0,respawnTimer:0});return s;}
function history(t:number){const p=fixture().players;if(t>=10&&t<29)Object.assign(p.guard!,{state:'SHIELD',stateFrame:t-10,isShielding:true});return p;}
it('plays a distant guard even when an unrelated third fighter is next to local',()=>{
 const g=new GuardPlayback(),s=fixture();s.tick=30;g.project(s,'local',()=>undefined,()=>undefined);g.noteGuard('guard',10);s.tick=31;const original=structuredClone(s);g.project(s,'local',history,()=>undefined);
 const players=structuredClone(s.players);g.apply(players);expect(players.guard!.state).toBe('SHIELD');expect(g.tickFor('guard')).toBe(10);expect(g.tickFor('near')).toBeUndefined();expect(players.local).toEqual(original.players.local);expect(players.near).toEqual(original.players.near);expect(s).toEqual(original);
 for(let t=32;t<=80;t++){s.tick=t;g.project(s,'local',history,()=>undefined);}expect(g.oldestTick).toBeUndefined();expect(g.metrics.guards).toBe(1);
});
it('uses live guard position and gameplay fields rather than replaying another fighter',()=>{
 const g=new GuardPlayback(),s=fixture();s.tick=30;g.project(s,'local',()=>undefined,()=>undefined);g.noteGuard('guard',10);s.tick=31;s.players.guard!.x=605;s.players.guard!.shieldHealth=77;g.project(s,'local',history,()=>undefined);const p=structuredClone(s.players);g.apply(p);expect(p.guard!.x).toBe(605);expect(p.guard!.shieldHealth).toBe(77);expect(p.guard!.stateFrame).toBe(0);
});
it('aborts when any fighter approaches the guarding actor, including a remote peer',()=>{
 const g=new GuardPlayback(),s=fixture();s.tick=30;g.project(s,'local',()=>undefined,()=>undefined);g.noteGuard('guard',10);s.tick=31;g.project(s,'local',history,()=>undefined);s.tick=32;s.players.near!.x=590;g.project(s,'local',history,()=>undefined);const p=structuredClone(s.players);g.apply(p);expect(p.guard!.state).toBe('IDLE');expect(g.oldestTick).toBeUndefined();expect(g.metrics.aborts).toBe(1);
});
it('rejects local, unavailable, old, contacted, airborne, changed-stock and active-attack guards',()=>{
 for(const mode of ['local','missing','old','contact','airborne','stock','attack','group','clear']){const g=new GuardPlayback(),s=fixture();s.tick=30;g.project(s,'local',()=>undefined,()=>undefined);g.noteGuard(mode==='local'?'local':'guard',mode==='old'?1:10);if(mode==='clear')g.clear();s.tick=31;if(mode==='airborne')s.players.guard!.isGrounded=false;if(mode==='stock')s.players.guard!.stocks--;if(mode==='attack')s.players.guard!.state='ATTACK' as any;g.project(s,'local',mode==='missing'?()=>undefined:history,t=>mode==='contact'&&t===12?{hits:[{attackerId:'near',defenderId:'guard'} as any]}:undefined,mode==='group'?20:31);expect(g.oldestTick,mode).toBeUndefined();}
});
it('does not replay duplicate guards and clears active playback on lifecycle reset',()=>{
 const g=new GuardPlayback(),s=fixture();s.tick=30;g.project(s,'local',()=>undefined,()=>undefined);g.noteGuard('guard',10);s.tick=31;g.project(s,'local',history,()=>undefined);g.clear();s.tick=32;g.project(s,'local',history,()=>undefined);expect(g.oldestTick).toBeUndefined();
});

it('rejects an extended active hitbox outside the ordinary distance boundary',()=>{const g=new GuardPlayback(),s=fixture();s.tick=30;g.project(s,'local',()=>undefined,()=>undefined);s.players.near!.x=360;s.players.near!.facing=1;s.players.near!.activeHitbox={offsetX:220,offsetY:0,radius:40} as any;g.noteGuard('guard',10);s.tick=31;g.project(s,'local',history,()=>undefined);expect(g.oldestTick).toBeUndefined();expect(g.status().lastSkip?.reason).toBe('contact-reach');});
it('stops on newly discovered contacts behind its current presentation source',()=>{const g=new GuardPlayback(),s=fixture();s.tick=30;g.project(s,'local',()=>undefined,()=>undefined);g.noteGuard('guard',10);s.tick=31;g.project(s,'local',history,()=>undefined);s.tick=32;g.project(s,'local',history,()=>undefined);s.tick=33;g.project(s,'local',history,t=>t===10?{hits:[{attackerId:'guard',defenderId:'near'} as any]}:undefined);expect(g.oldestTick).toBeUndefined();expect(g.status().lastSkip?.reason).toBe('contact');});
it('does not restart a completed duplicate or an already visible guard',()=>{const g=new GuardPlayback(),s=fixture(),short=(t:number)=>{const p=history(t);if(t>11)p.guard!.state='IDLE' as any;return p;};s.tick=30;g.project(s,'local',()=>undefined,()=>undefined);g.noteGuard('guard',10);s.tick=31;g.project(s,'local',short,()=>undefined);for(const t of [32,33,34]){s.tick=t;g.project(s,'local',short,()=>undefined);}g.noteGuard('guard',10);g.project(s,'local',short,()=>undefined);expect(g.metrics.guards).toBe(1);expect(g.oldestTick).toBeUndefined();
 const shown=new GuardPlayback(),other=fixture();other.tick=20;other.players.guard!.state='SHIELD' as any;shown.project(other,'local',history,()=>undefined);other.tick=21;other.players.guard!.state='IDLE' as any;shown.noteGuard('guard',10);shown.project(other,'local',history,()=>undefined);expect(shown.metrics.guards).toBe(0);});


it('hands active guard playback to group recovery without restarting the stale guard',()=>{
 const g=new GuardPlayback(),s=fixture();s.tick=30;g.project(s,'local',()=>undefined,()=>undefined);g.noteGuard('guard',10);s.tick=31;g.project(s,'local',history,()=>undefined);expect(g.tickFor('guard')).toBe(10);
 s.tick=32;const before=structuredClone(s.players);g.project(s,'local',history,()=>undefined,12);const shown=structuredClone(s.players);g.apply(shown);expect(shown).toEqual(before);expect(g.tickFor('guard')).toBeUndefined();expect(g.status().lastSkip?.reason).toBe('group-priority');expect(g.metrics.aborts).toBe(1);
 s.tick=33;g.noteGuard('guard',10);g.project(s,'local',history,()=>undefined);expect(g.metrics.guards).toBe(1);expect(g.tickFor('guard')).toBeUndefined();
});

import {RemoteRecovery} from './RemoteRecovery.js';

it('gives an actual remote-contact recovery priority over an already playing distant guard',()=>{
 const base=()=>{const s=new GameEngine({playerIds:['local','guard','attacker','victim']}).getSnapshot(0,{});for(const [id,p]of Object.entries(s.players))Object.assign(p,{x:id==='local'?100:id==='guard'?1000:id==='attacker'?600:640,y:472,vx:0,vy:0,state:'IDLE',stateFrame:0,isGrounded:true,isKnockedOut:false,respawnTimer:0});return s;};
 const sample=(t:number)=>{const p=base().players;if(t>=10&&t<29)Object.assign(p.guard!,{state:'SHIELD',stateFrame:t-10,isShielding:true});if(t>=20&&t<24)for(const id of ['attacker','victim'])Object.assign(p[id]!,{state:id==='attacker'?'ATTACK':'HITSTUN',hitlagFramesRemaining:24-t});return p;};
 const g=new GuardPlayback(),r=new RemoteRecovery(),s=base();s.tick=30;r.project(s,'local',sample,()=>undefined);g.project(s,'local',sample,()=>undefined);g.noteGuard('guard',10);s.tick=31;r.project(s,'local',sample,()=>undefined);g.project(s,'local',sample,()=>undefined);expect(g.tickFor('guard')).toBe(10);
 const hits=(t:number)=>t===20?{hits:[{attackerId:'attacker',defenderId:'victim',moveId:'JAB',damage:3,knockbackMagnitude:10,worldX:620,worldY:472} as any]}:undefined;
 s.tick=32;const groupTick=r.project(s,'local',sample,hits);expect(groupTick).toBe(20);expect(r.metrics.contacts).toBe(1);g.project(s,'local',sample,hits,groupTick);expect(g.tickFor('guard')).toBeUndefined();expect(g.status().lastSkip?.reason).toBe('group-priority');const shown=structuredClone(s.players);g.apply(shown);expect(shown).toEqual(s.players);
});
