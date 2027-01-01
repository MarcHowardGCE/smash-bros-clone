import {it,expect} from 'vitest';
import {Texture} from 'pixi.js';
import {MoveId} from '@smash/shared';
import {FullBodyPilot} from './FullBodyPilot.js';
function fixture(){const clip={scale:1,frames:Array.from({length:6},(_,i)=>({texture:Texture.EMPTY,root:[i,0],offsetY:0}))};return new FullBodyPilot({characters:{'all-rounder':{idle:clip,grabbed:clip,pummel_victim:clip,throw_victim:clip}}});}
it('renders a reversible throw at the supplied age and clears it on idle, without a late restart',()=>{
 const p=fixture(),cue={id:'one/10',move:MoveId.UP_THROW,ownerId:'a',facing:1 as const,age:5};
 p.setPairedTimeline('HITSTUN',5,cue);p.update('HITSTUN',5,null,true);expect(p.sprite.label).toBe('throw_victim');
 p.setPairedTimeline('IDLE',0);p.update('IDLE',0,null,true);expect(p.sprite.label).toBe('idle');
 p.setPairedTimeline('IDLE',1);p.update('IDLE',1,null,true);expect(p.sprite.label).toBe('idle');
});
it('rewinds pummel age after rollback and keeps frozen frames on the same drawing',()=>{
 const p=fixture(),cue={id:'one/10',move:MoveId.PUMMEL,ownerId:'a',facing:1 as const,age:5};
 p.setPairedTimeline('GRAB_HOLDING',25,cue);p.update('GRAB_HOLDING',25,null,true);const older=p.sprite.pivot.x;
 p.setPairedTimeline('GRAB_HOLDING',25,cue);p.update('GRAB_HOLDING',25,null,true);expect(p.sprite.pivot.x).toBe(older);
 p.setPairedTimeline('GRAB_HOLDING',21,{...cue,age:1});p.update('GRAB_HOLDING',21,null,true);expect(p.sprite.pivot.x).not.toBe(older);
 p.clearPairedTimeline();p.update('IDLE',0,null,true);expect(p.sprite.label).toBe('idle');
});
