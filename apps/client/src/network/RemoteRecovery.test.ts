import {it,expect} from 'vitest';
import {GameEngine} from '@smash/engine/simulation';
import {RemoteRecovery} from './RemoteRecovery.js';
const seed=()=>{const s=new GameEngine({playerIds:['a','b','observer']}).getSnapshot(0,{});for(const [id,p]of Object.entries(s.players)){p.x=id==='observer'?100:id==='a'?600:640;p.y=322;p.isGrounded=true;p.state='IDLE' as any;}return s;};
it('plays a late platform drop from real history and catches up without changing local or history',()=>{
 const r=new RemoteRecovery(),s=seed();s.tick=20;r.project(s,'observer',()=>undefined,()=>undefined);
 const sample=(t:number)=>{const p=seed().players;p.a!.y=Math.min(472,322+Math.max(0,t-10)**2*.6);p.a!.isGrounded=t<10;p.a!.state=(t<10?'IDLE':'AIRBORNE') as any;return p;};
 s.tick=21;s.players=sample(21);const untouched=structuredClone(s);expect(r.project(s,'observer',sample,()=>undefined)).toBe(10);expect(s).toEqual(untouched);expect(r.metrics.drops).toBe(1);
 for(let t=22;t<50;t++){s.tick=t;s.players=sample(t);r.project(s,'observer',sample,()=>undefined);}expect(r.tick).toBeUndefined();expect(r.metrics.drops).toBe(1);
});
it('shows newly discovered remote hitlag at its recorded tick once, with no new freeze timer',()=>{
 const r=new RemoteRecovery(),s=seed();s.tick=20;r.project(s,'observer',()=>undefined,()=>undefined);
 const sample=(t:number)=>{const p=seed().players;for(const id of ['a','b']){p[id]!.hitlagFramesRemaining=Math.max(0,4-(t-12));p[id]!.state=(id==='a'?'ATTACK':'HITSTUN') as any;}return p;};
 const hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3,knockbackMagnitude:10,worldX:620,worldY:300} as any,events=(t:number)=>t===12?{hits:[hit]}:undefined;
 s.tick=21;s.players=sample(21);expect(r.project(s,'observer',sample,events)).toBe(12);s.tick=22;expect(r.project(s,'observer',sample,events)).toBe(13);
 for(let t=23;t<50;t++){s.tick=t;r.project(s,'observer',sample,events);}expect(r.metrics.contacts).toBe(1);expect(r.tick).toBeUndefined();
});
it('snaps on local proximity, stock changes, missing history, and clears on lifecycle reset',()=>{
 const r=new RemoteRecovery(),s=seed();s.tick=20;r.project(s,'observer',()=>undefined,()=>undefined);s.tick=21;s.players.a!.y=472;
 const sample=(t:number)=>{const p=seed().players;p.a!.y=t===10?322:472;p.a!.isGrounded=false;p.a!.state='AIRBORNE' as any;return p;};
 expect(r.project(s,'observer',sample,()=>undefined)).toBe(10);s.tick=22;s.players.observer!.x=610;expect(r.project(s,'observer',sample,()=>undefined)).toBe(22);expect(r.tick).toBeUndefined();
 r.clear();expect(r.project(s,'observer',sample,()=>undefined)).toBe(22);
});
it('does not replay a contact involving the local player or a reaction already displayed',()=>{
 for(const local of ['a','observer']){const r=new RemoteRecovery(),s=seed();s.tick=20;if(local==='observer')s.players.a!.state='ATTACK' as any;r.project(s,local,()=>undefined,()=>undefined);
  const sample=()=>{const p=seed().players;p.a!.hitlagFramesRemaining=4;return p;};s.tick=21;const hit={attackerId:'a',defenderId:'b',moveId:'JAB'} as any;expect(r.project(s,local,sample,t=>t===12?{hits:[hit]}:undefined)).toBe(21);expect(r.metrics.contacts).toBe(0);
 }
});

it('does not revive an old stock or use unavailable recovery history',()=>{
 for(const missing of [false,true]){const r=new RemoteRecovery(),s=seed();s.tick=20;r.project(s,'observer',()=>undefined,()=>undefined);
 const sample=(t:number)=>{if(missing)return undefined;const p=seed().players;p.a!.isGrounded=false;p.a!.y=t===10?322:472;p.a!.state='AIRBORNE' as any;return p;};
 s.tick=21;s.players.a!.y=472;s.players.a!.stocks--;expect(r.project(s,'observer',sample,()=>undefined)).toBe(21);expect(r.tick).toBeUndefined();
 }
});
it('keeps a remote throw pair on the same actual contact tick',()=>{
 const r=new RemoteRecovery(),s=seed();s.tick=20;s.players.a!.state=s.players.b!.state='GRAB_HOLDING' as any;r.project(s,'observer',()=>undefined,()=>undefined);
 const sample=(t:number)=>{const p=seed().players;p.a!.state='ATTACK' as any;p.a!.currentMoveId='UP_THROW' as any;p.b!.state='HITSTUN' as any;p.a!.hitlagFramesRemaining=p.b!.hitlagFramesRemaining=t===12?5:0;return p;};
 const hit={attackerId:'a',defenderId:'b',moveId:'UP_THROW'} as any;s.tick=21;expect(r.project(s,'observer',sample,t=>t===12?{hits:[hit]}:undefined)).toBe(12);expect(r.metrics.contacts).toBe(1);
});

it('recovers a new hit discovered during shield release without restarting an existing shield impact',()=>{
 for(const reaction of ['drop','hit']){const r=new RemoteRecovery(),s=seed();s.tick=20;s.players.b!.state='SHIELD' as any;s.players.b!.shieldReaction=reaction as any;r.project(s,'observer',()=>undefined,()=>undefined);
 const sample=()=>{const p=seed().players;p.a!.state='ATTACK' as any;p.b!.state='HITSTUN' as any;p.a!.hitlagFramesRemaining=p.b!.hitlagFramesRemaining=4;return p;};s.tick=21;const hit={attackerId:'a',defenderId:'b',moveId:'JAB'} as any;
 expect(r.project(s,'observer',sample,t=>t===12?{hits:[hit]}:undefined)).toBe(reaction==='drop'?12:21);
 }
});

function smoothDrop(){
 const r=new RemoteRecovery(),s=seed();for(const p of Object.values(s.players)){p.invincibilityFrames=0;p.respawnTimer=0;}s.tick=20;r.project(s,'observer',()=>undefined,()=>undefined);
 const sample=(t:number)=>{const p=structuredClone(s.players);p.a!.x=600+Math.max(0,t-10)*2;p.a!.y=322+Math.max(0,t-10)*2;p.a!.isGrounded=t<10;p.a!.state=(t<10?'IDLE':'AIRBORNE') as any;return p;};
 s.tick=21;s.players=sample(21);expect(r.project(s,'observer',sample,()=>undefined)).toBe(10);return {r,s,sample};
}
it('uses continuous 1.5x positions instead of alternating one/two-tick locomotion steps',()=>{
 const {r,s,sample}=smoothDrop(),positions:number[]=[];
 for(let t=22;t<=26;t++){s.tick=t;s.players=sample(t);const local=structuredClone(s.players.observer),tick=r.project(s,'observer',sample,()=>undefined),shown=sample(tick),original=structuredClone(shown);shown.observer=s.players.observer!;r.blend(shown,'observer',sample);positions.push(shown.a!.x);expect(shown.observer).toEqual(local);expect(sample(tick)).toEqual(original);}
 expect(positions).toEqual([603,606,609,612,615]);expect(r.metrics.maxLag).toBeLessThanOrEqual(24);
});
it('does not blend floor transitions, contact states or unavailable adjacent history',()=>{
 for(const change of ['floor','hit','missing']){const {r,s,sample}=smoothDrop();s.tick=22;s.players=sample(22);const tick=r.project(s,'observer',sample,()=>undefined),shown=sample(tick),before=structuredClone(shown.a);
 const changed=(t:number)=>{if(t===tick+1&&change==='missing')return undefined;const p=sample(t);if(t===tick+1){if(change==='floor')p.a!.isGrounded=true;else if(change==='hit'){p.a!.state='HITSTUN' as any;p.a!.hitstunFramesRemaining=10;}}return p;};
 r.blend(shown,'observer',changed);expect(shown.a).toEqual(before);expect(r.fractionFor('a')).toBe(0);
 }
});
it('checks the historical position against the live local player before starting recovery',()=>{
 const r=new RemoteRecovery(),s=seed();s.tick=20;r.project(s,'observer',()=>undefined,()=>undefined);
 const sample=()=>{const p=seed().players;p.a!.hitlagFramesRemaining=4;return p;};s.tick=21;s.players.observer!.x=450;s.players.a!.x=800;s.players.b!.x=840;
 const hit={attackerId:'a',defenderId:'b',moveId:'JAB'} as any;expect(r.project(s,'observer',sample,t=>t===12?{hits:[hit]}:undefined)).toBe(21);expect(r.metrics.historicalProximityAborts).toBe(1);expect(r.tick).toBeUndefined();
});
it('lands on the next recorded contact instead of skipping a one-tick hitlag during catch-up',()=>{
 const {r,s,sample}=smoothDrop(),events=(t:number)=>t===12?{hits:[{attackerId:'a',defenderId:'b',moveId:'JAB'} as any]}:undefined;
 const withHit=(t:number)=>{const p=sample(t);if(t===12){p.a!.hitlagFramesRemaining=1;p.a!.state='ATTACK' as any;}return p;};
 s.tick=22;s.players=sample(22);expect(r.project(s,'observer',withHit,events)).toBe(11);s.tick=23;s.players=sample(23);expect(r.project(s,'observer',withHit,events)).toBe(12);expect(withHit(12).a!.hitlagFramesRemaining).toBe(1);const shown=withHit(12);r.blend(shown,'observer',withHit);expect(r.fractionFor('a')).toBe(0);
});

it('shows the final airborne sample before landing when the head advances two ticks',()=>{
 const {r,s,sample}=smoothDrop();
 const history=(t:number)=>{const p=sample(t);p.a!.x=620;p.a!.y=t<17?322+(t-10)*10:t===17?433.15:t===18?445.5:t===19?458.5:472;p.a!.isGrounded=t>=20;p.a!.state='AIRBORNE' as any;return p;};
 for(let head=22;head<=26;head++){s.tick=head;s.players=history(head);r.project(s,'observer',history,()=>undefined);}
 expect(r.tick).toBe(17);
 s.tick=28;s.players=history(28);const untouched=structuredClone(s);
 const beforeLanding=r.project(s,'observer',history,()=>undefined);
 expect(beforeLanding).toBe(19);expect(history(beforeLanding).a!.isGrounded).toBe(false);
 const shown=history(beforeLanding);r.blend(shown,'observer',history);expect(shown.a!.y).toBe(458.5);expect(r.fractionFor('a')).toBe(0);expect(s).toEqual(untouched);
 s.tick=29;s.players=history(29);expect(r.project(s,'observer',history,()=>undefined)).toBe(20);expect(history(20).a!.isGrounded).toBe(true);
 for(let head=30;head<65;head++){s.tick=head;s.players=history(head);r.project(s,'observer',history,()=>undefined);}
 expect(r.tick).toBeUndefined();expect(r.metrics.aborts).toBe(0);
});


it('hands active remote catch-up to a newer shield contact before lag-budget abort',()=>{
 const r=new RemoteRecovery(),s=seed();s.tick=30;r.project(s,'observer',()=>undefined,()=>undefined);
 const sample=(tick:number)=>{const p=seed().players;p.a!.state=tick===10||tick>=35?'ATTACK' as any:'IDLE' as any;p.a!.currentMoveId=p.a!.state==='ATTACK'?'JAB' as any:undefined;p.b!.state='SHIELD' as any;p.b!.shieldReaction='hit' as any;
  for(const id of ['a','b'])p[id]!.hitlagFramesRemaining=tick===10?4:tick>=35?Math.max(0,4-(tick-35)):0;return p;};
 const hit={attackerId:'a',defenderId:'b',moveId:'JAB'} as any;
 s.tick=31;s.players=sample(31);expect(r.project(s,'observer',sample,t=>t===10?{hits:[hit]}:undefined)).toBe(10);
 s.tick=34;s.players=sample(34);expect(r.project(s,'observer',sample,t=>t===10?{hits:[hit]}:undefined)).toBe(12);
 s.tick=36;s.players=sample(36);const untouched=structuredClone(s),events=(t:number)=>t===35?{hits:[hit]}:undefined;
 expect(r.project(s,'observer',sample,events)).toBe(35);expect(sample(35).a!.hitlagFramesRemaining).toBe(4);expect(r.metrics.aborts).toBe(0);expect(s).toEqual(untouched);
 s.tick=40;s.players=sample(40);expect(r.project(s,'observer',sample,events)).toBe(37);expect(r.metrics.contacts).toBe(2);
});

it('hands a lag-boundary cursor directly to a new live-head contact without replaying it again',()=>{
 const r=new RemoteRecovery(),s=seed();s.tick=30;r.project(s,'observer',()=>undefined,()=>undefined);
 const hit={attackerId:'a',defenderId:'b',moveId:'JAB'} as any;
 const sample=(tick:number)=>{const p=seed().players;p.a!.state=tick===10||tick>=36?'ATTACK' as any:'IDLE' as any;p.a!.currentMoveId=p.a!.state==='ATTACK'?'JAB' as any:undefined;p.b!.state='SHIELD' as any;p.b!.shieldReaction='hit' as any;for(const id of ['a','b'])p[id]!.hitlagFramesRemaining=tick===10?4:tick>=36?Math.max(0,4-(tick-36)):0;return p;};
 s.tick=31;s.players=sample(31);expect(r.project(s,'observer',sample,t=>t===10?{hits:[hit]}:undefined)).toBe(10);
 s.tick=34;s.players=sample(34);r.project(s,'observer',sample,()=>undefined);
 s.tick=36;s.players=sample(36);const events=(t:number)=>t===36?{hits:[hit]}:undefined;expect(r.project(s,'observer',sample,events)).toBe(36);expect(r.tick).toBeUndefined();
 s.tick=37;s.players=sample(37);expect(r.project(s,'observer',sample,events)).toBe(37);expect(r.metrics.aborts).toBe(0);
});
