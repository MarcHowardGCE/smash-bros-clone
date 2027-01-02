import { LedgeMotion } from './LedgeMotion.js';
import type {PairedPoseCue} from '../../network/PairedPoseTimeline.js';
import {dodgeAnimationFrame,dodgeTiming} from '@smash/engine';
import{selectResultFrame}from'./presentationTimeline.js';
import {footstoolFrameIndex,footstoolPoint} from './footstoolPose.js';
import {PREPARED_LIVE_CLIPS,selectPreparedFrame,type PreparedContext} from './preparedHooks.js';
import {getMoveDataForCharacter} from '@smash/engine';
import {grabHoldFrameIndex,contactSockets,solveGrabContact} from "./contactPose.js";
import { loadArtworkTexture } from '../artworkTexture.js';
import { Rectangle, Sprite, Texture } from 'pixi.js';
import { getCharacterStats, isPack03PilotId, isPack04FighterId, type CharacterId, type MoveId, type Pack03PilotId, type PlayerId } from '@smash/shared';
import { REQUIRED_LIVE_CLIPS, selectPilotFrame, type PilotClip } from './pilotTimeline.js';
export interface GrabContactContext {artId?:DojoArtId;characterId:CharacterId;state:string;frame:number;move:MoveId|null;dx:number;dy:number;facing:1|-1}
interface Frame { scale?: number; mirrorSource?:boolean;image?:string; sockets?:Record<string,number[]>; rect: number[]; root: number[]; offsetY?: number; airRoot?: number[] }
interface Clip { durations?:number[]; activeWindow?:[number,number]; rotationPeriod?:number; previewOnly?:boolean; mirrorSource?: boolean; image: string; scale: number; frames: Frame[] }
interface CharacterManifest { clips: Partial<Record<PilotClip, Clip>> }
export type DojoArtId = 'moonshine' | 'hulk-hoagie' | Pack03PilotId | 'zane-corvo' | 'velvet-reply';
type FighterArtId = CharacterId | DojoArtId;
interface Manifest extends CharacterManifest { revision?:number;production?:{sourceRevision:number}; effects?:Record<string,Clip & {rotation?:number;durations:number[]}>; version: number; characters?: Partial<Record<FighterArtId, CharacterManifest>> }
type LoadedClip = { durations?:number[]; activeWindow?:[number,number]; rotationPeriod?:number; mirrorSource?: boolean; scale: number; frames: { texture: Texture; scale?: number;mirrorSource?:boolean; root: number[]; offsetY: number; sockets?:Record<string,number[]>; airRoot?: number[] }[] };
export interface FullBodyPilotAssets {
 readonly packing?:"atlas"|"source";
 readonly effects?:Record<string,{scale:number;rotation:number;durations:number[];frames:{texture:Texture;root:number[]}[]}>;
 readonly characters: Partial<Record<FighterArtId, Partial<Record<PilotClip, LoadedClip>>>>;
}

const manifestLoads = new Map<string, Promise<Manifest>>();
function loadManifest(url: string): Promise<Manifest> {
  let pending = manifestLoads.get(url);
  if (!pending) {
    pending = fetch(url, { signal: AbortSignal.timeout(20_000) }).then(response => {
      if (!response.ok) throw new Error('Pilot manifest unavailable');
      return response.json() as Promise<Manifest>;
    }).then(manifest => {
      if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('Invalid artwork manifest');
      return manifest;
    }).catch(error => {
      if (manifestLoads.get(url) === pending) manifestLoads.delete(url);
      throw error;
    });
    manifestLoads.set(url, pending);
  }
  return pending;
}

/** Omit the selection for the full review pack, or pass an empty selection for shared effects. */
export async function preloadFullBodyPilot(dojo=false, selected?: readonly CharacterId[], includeEffects = true, requireComplete = false): Promise<FullBodyPilotAssets | undefined> {
 if(new URLSearchParams(window.location.search).get('renderer')==='legacy')return undefined;
 try {
  const pack04 = dojo && selected?.some(isPack04FighterId);
  const pack03 = dojo && selected?.some(isPack03PilotId);
  const base = import.meta.env.BASE_URL + (pack04 ? 'fighter-art-pack-04-v1/' : pack03 ? 'fighter-art-pack-03-v1/' : dojo ? 'fighter-art-newcomers-v1/' : 'fighter-art-pilot-v1/');
  const sourceUrl = base + (dojo && !pack03 && !pack04 ? 'dojo/manifest.json' : 'manifest.json');
  let manifest: Manifest | undefined;
  if ((!dojo || pack03 || pack04) && new URLSearchParams(window.location.search).get('atlas') !== 'source') {
    try {
      const revisionUrl = import.meta.env.PROD ? base + 'source-revision.json' : sourceUrl;
      const [candidate, source] = await Promise.all([
        loadManifest(base + 'production/manifest.json'),
        requireComplete ? loadManifest(revisionUrl) : loadManifest(revisionUrl).catch(() => loadManifest(sourceUrl)),
      ]);
      if (candidate.version === 1 && Number.isInteger(source.revision) &&
          candidate.production?.sourceRevision === source.revision) manifest = candidate;
      else if (requireComplete) {
        manifestLoads.delete(base + 'production/manifest.json');
        manifestLoads.delete(revisionUrl);
        throw new Error('Fighter artwork revision mismatch');
      }
    } catch (error) {
      if (requireComplete) throw error;
      console.warn('[fighter-art-pilot] Atlas unavailable; using source sheets', error);
    }
  }
  manifest ??= await loadManifest(sourceUrl);
  const packaged = Boolean(manifest.production);
  const textureTimeoutMs=packaged?60_000:15_000;
  const manifestUrl = packaged ? base + 'production/manifest.json' : sourceUrl;
  const selectedManifest = manifestLoads.get(manifestUrl);
  const invalid = (detail: string): never => {
    // A structurally bad manifest must be replaceable on retry. Keep successful pages.
    if (manifestLoads.get(manifestUrl) === selectedManifest) manifestLoads.delete(manifestUrl);
    throw new Error('Invalid fighter artwork: ' + detail);
  };
  if (manifest.version !== 1) invalid('unsupported version');
  const characters = manifest.characters ?? { 'all-rounder': { clips: manifest.clips } };
  if (requireComplete) {
    for (const id of selected ?? []) {
      const clips = characters[id]?.clips;
      const missing = REQUIRED_LIVE_CLIPS.find(name => {
        const clip = clips?.[name];
        return !clip?.frames?.length || (clip.previewOnly && !PREPARED_LIVE_CLIPS.includes(name));
      });
      if (missing) invalid(id + '/' + missing);
    }
  }
  function loadPage(file: string): Promise<Texture> {
    if (!file) invalid('missing image path');
    return loadArtworkTexture(base + file, textureTimeoutMs);
  }

  const entries=await Promise.all((Object.entries(characters) as [FighterArtId,CharacterManifest][]).filter(([id])=>!selected||selected.includes(id)).map(async([characterId,character])=>{
   const clips=await Promise.all((Object.entries(character.clips) as [PilotClip,Clip][]).filter(([name,clip])=>!clip.previewOnly||PREPARED_LIVE_CLIPS.includes(name)).map(async([name,clip])=>{
    try {
     if (requireComplete && (!Array.isArray(clip.frames) || !clip.frames.length ||
         !Number.isFinite(clip.scale) || clip.scale <= 0)) invalid(characterId + '/' + name);
     const bases = await Promise.all(clip.frames.map(frame => {
       if (!frame) invalid(characterId + '/' + name + ' missing frame');
       return loadPage(frame.image ?? clip.image);
     }));
     if (requireComplete) clip.frames.forEach((frame, index) => {
       if (!Array.isArray(frame.rect) || frame.rect.length !== 4) invalid(characterId + '/' + name + ' crop');
       const [x, y, w, h] = frame.rect as [number, number, number, number];
       const source = bases[index]!.source;
       if (![x,y,w,h].every(Number.isInteger) || x < 0 || y < 0 || w <= 0 || h <= 0 ||
           x + w > source.width || y + h > source.height ||
           !Number.isFinite(frame.root?.[0]) || !Number.isFinite(frame.root?.[1]) ||
           (frame.scale !== undefined && (!Number.isFinite(frame.scale) || frame.scale <= 0))) {
         invalid(characterId + '/' + name + ' frame ' + index);
       }
     });
     return [name, {
      durations: clip.durations, activeWindow: clip.activeWindow, rotationPeriod: clip.rotationPeriod,
      mirrorSource: clip.mirrorSource, scale: clip.scale,
      frames: clip.frames.map((frame, i) => ({
       texture: new Texture({ source: bases[i]!.source, frame: new Rectangle(frame.rect[0], frame.rect[1], frame.rect[2], frame.rect[3]) }),
       root: frame.root, scale: frame.scale, mirrorSource: frame.mirrorSource,
       sockets: contactSockets(frame, frame.scale ?? clip.scale, characterId, name, i),
       offsetY: dojo ? getCharacterStats(characterId).hurtboxRadius : frame.offsetY ?? 28,
       airRoot: frame.airRoot,
      })),
     }] as const;
    } catch (error) {
     if (requireComplete) throw error;
     console.warn('[fighter-art-pilot] Missing clip; using existing artwork', characterId, name, error);
     return null;
    }
   }));
   return [characterId,Object.fromEntries(clips.filter((entry):entry is NonNullable<typeof entry>=>entry!==null))] as const;
  }));
  if(selected?.length!==0&&!entries.some(([,clips])=>Object.keys(clips).length>0))return undefined;
  const effects:NonNullable<FullBodyPilotAssets['effects']>={};
  for(const[name,e]of Object.entries(includeEffects?manifest.effects??{}:{})){let timer:ReturnType<typeof setTimeout>|undefined;try{const bases=await Promise.race([Promise.all(e.frames.map(f=>loadPage(f.image??e.image))),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Effect timeout')),textureTimeoutMs);})]);effects[name]={scale:e.scale,rotation:e.rotation??0,durations:e.durations,frames:e.frames.map((f,i)=>({texture:new Texture({source:bases[i]!.source,frame:new Rectangle(...f.rect as [number,number,number,number])}),root:f.root}))};}catch(error){console.warn('[fighter-art-pilot] Effect unavailable',name,error);}finally{if(timer!==undefined)clearTimeout(timer);}}
  if (selected?.length===0 && !Object.keys(effects).length) return undefined;
  return {characters:Object.fromEntries(entries),effects,packing:manifest.production?"atlas":"source"};
 } catch (error) {
   if (requireComplete) throw error;
   console.warn('[fighter-art-pilot] Using existing fighter artwork', error);
   return undefined;
 }
}
function authoredAttackFrame(clip: LoadedClip, age: number, startup: number, activeFrames: number): number {
 const window = clip.activeWindow;
 if (!window) return dojoFrame(clip, age);
 const [start, end] = window;
 const active = Math.max(1, activeFrames);
 if (age < startup) return dojoFrame(clip, age * start / Math.max(1, startup));
 if (age < startup + active) return dojoFrame(clip, start + (age - startup) * (end - start) / active);
 return dojoFrame(clip, end + age - startup - active);
}

function dojoFrame(clip:LoadedClip,age:number):number{
  for(const [index,ticks] of (clip.durations??[]).entries()){
    if(age<ticks)return index;
    age-=ticks;
  }
  return clip.frames.length-1;
}
function throwReleaseIndex(clip: LoadedClip): number | undefined {
  return clip.activeWindow ? dojoFrame(clip, clip.activeWindow[0]) : undefined;
}

export class FullBodyPilot {
 readonly sprite=new Sprite();
 readonly effectSprite=new Sprite();
 private reaction: { move: MoveId; facing: 1 | -1; start: number | null; ownerId?: PlayerId; age: number; waitAge: number; lastState?: string; lastFrame?: number } | null = null;
 private timelineId:string|undefined;
 private timelineAge=0;
 private timelineFacing:1|-1|undefined;
 clearPairedTimeline():void{this.timelineId=undefined;this.timelineAge=0;this.timelineFacing=undefined;this.contactRebase=false;this.reaction=null;this.throwRelease=null;this.lastHolder=null;this.lastContact=[0,0];this.releaseStart=null;this.wasVictim=false;}
 setPairedTimeline(state:string,frame:number,cue?:PairedPoseCue,release?:PairedPoseCue):void{
  const changed=this.timelineId!==cue?.id||!!cue&&(cue.age<this.timelineAge||cue.facing!==this.timelineFacing);
  if(changed){this.contactRebase=!!cue;this.releaseStart=null;this.wasVictim=false;}
  this.timelineId=cue?.id;this.timelineAge=cue?.age??0;this.timelineFacing=cue?.facing;
  this.reaction=cue?{move:cue.move,facing:cue.facing,ownerId:cue.move==='PUMMEL'?undefined:cue.ownerId,start:frame-cue.age,age:cue.age,waitAge:0,lastState:state,lastFrame:frame}:null;
  this.throwRelease=release?{move:release.move,start:frame-release.age}:null;
 }
 private wasVictim=false;private lastVictimFlip=1;private releaseStart:number|null=null;
 get throwOwnerId(): PlayerId | undefined { return this.reaction?.ownerId; }
 startGrabReaction(move: MoveId, facing: 1 | -1, ownerId?: PlayerId): void {
  this.reaction = { move, facing, start: null, ownerId: move === 'PUMMEL' ? undefined : ownerId, age: 0, waitAge: 0 };
  this.contactRebase = true;
 }
 private lastContact:[number,number]=[0,0];private lastContactFacing:1|-1=1;private contactRebase=false;private lastHolder:{clip:LoadedClip;index:number;owner:GrabContactContext}|null=null;
 private readonly ledgeMotion = new LedgeMotion();
 private ledgeFacing:1|-1=1;private previousState="";private ledgeRelease:{clip:PilotClip;start:number}|null=null;
 private contactExit?:{kind:"ledge"|"footstool";x:number;y:number;state?:string;start?:number;baseY?:number};
 private previousDoubleJump:boolean|undefined;
 private resultStart:number|null=null;private resultKind:string|undefined;
 private doubleJumpCue:{state:string;frame:number;elapsed:number}|null=null;
 private fastFallStart?:number;
 private airMotionClip?:string;
 private airMotionStart=0;
 private dojoProneFrame=0;
 private shieldBreakGroundStart?:number;
 private lastFrame=0;private counterStart:number|null=null;
 startCounterReaction(frame = this.lastFrame):void{this.counterStart=frame;}
 constructor(private assets:FullBodyPilotAssets,private readonly characterId:CharacterId='all-rounder',readonly artId?:DojoArtId){this.sprite.visible=false;this.effectSprite.visible=false;}
 private throwRelease: { move: MoveId; start: number | null } | null = null;
 startThrowRelease(move: MoveId): void {
  this.throwRelease = { move, start: null };
 }
 setAssets(assets: FullBodyPilotAssets): void { this.assets = assets; }
 update(state:string,frame:number,move:MoveId|null,enabled:boolean,vy?:number,hasDoubleJump=true,isTumbling=false,rollDirection:1|-1=1,chargeFrames=0,grabVictim=false,victimFlip=1,facing:1|-1=1,grabOwner?:GrabContactContext,ledgeId?:string|null,prepared:PreparedContext={}):boolean {
  enabled=enabled||Boolean(prepared.result);
  const pack03 = isPack03PilotId(this.artId);
  const pack02 = this.artId === 'moonshine' || this.artId === 'hulk-hoagie';
  if (this.throwRelease && (!enabled || state !== 'ATTACK' || move !== this.throwRelease.move)) {
   this.throwRelease = null;
  }
  if(this.previousState==="LEDGE_HANG"&&state==="AIRBORNE")this.ledgeRelease={clip:(vy??0)<-1?"ledge_trump":"ledge_drop",start:frame};this.previousState=state;
  let selected=enabled?selectPilotFrame(state,(state==='ROLL'||state==='SPOT_DODGE')?dodgeAnimationFrame({...prepared,characterId:this.characterId,state},frame):frame,move,vy,hasDoubleJump,isTumbling,this.characterId,chargeFrames,grabVictim):null;
  if(enabled)selected=selectPreparedFrame(state,frame,vy,{...prepared,facing})??selected;
  const shieldBreak = pack03 && enabled && state === 'HITSTUN' && prepared.shieldReaction === 'break';
  const shieldBreakAge = prepared.shieldReactionFrame ?? 0;
  const shieldBreakGrounded = shieldBreak && (prepared.isGrounded ?? shieldBreakAge >= 18);
  if (shieldBreakGrounded) {
   if (this.shieldBreakGroundStart === undefined || shieldBreakAge < this.shieldBreakGroundStart) {
    this.shieldBreakGroundStart = shieldBreakAge;
   }
   const remaining = prepared.hitstunFramesRemaining ?? 19;
   selected = { clip: remaining <= 18 ? 'shield_break_recover' : 'shield_break_dizzy', index: 0 };
  } else {
   this.shieldBreakGroundStart = undefined;
   if (shieldBreak) selected = { clip: 'shield_break_launch', index: 0 };
   // The simulation passes through grounded AIRBORNE for one tick when the stun clears.
   else if (pack03 && enabled && state === 'AIRBORNE' && prepared.isGrounded && prepared.shieldReaction === 'break') {
    selected = { clip: 'idle', index: 0 };
   }
  }
  const doubleJumpWasActive = this.doubleJumpCue !== null;
  const airborne=state==='AIRBORNE'||state==='DOUBLE_JUMP';
  if(enabled&&airborne&&this.previousDoubleJump===true&&!hasDoubleJump)this.doubleJumpCue={state,frame,elapsed:0};
  else if(this.doubleJumpCue){const cue=this.doubleJumpCue;if(!enabled||!airborne)this.doubleJumpCue=null;else{cue.elapsed+=cue.state===state?Math.max(0,frame-cue.frame):Math.max(1,frame);cue.state=state;cue.frame=frame;if(cue.elapsed>=12)this.doubleJumpCue=null;}}
  this.previousDoubleJump=hasDoubleJump;
  if(prepared.footstoolRole)this.doubleJumpCue=null;
  if(this.doubleJumpCue)selected={clip:'double_jump_transition',index:Math.min(5,Math.floor(this.doubleJumpCue.elapsed/2))};
  if(this.ledgeRelease){const t=frame-this.ledgeRelease.start;if(enabled&&state==="AIRBORNE"&&t>=0&&t<12)selected={clip:this.ledgeRelease.clip,index:Math.min(3,Math.floor(t/3))};else this.ledgeRelease=null;}
  if(this.counterStart!==null){const elapsed=frame-this.counterStart;if(enabled&&move==='DOWN_SPECIAL'&&(state==='ATTACK'||state==='AIR_ATTACK')&&elapsed>=0&&(pack03||elapsed<12))selected={clip:'counter_success',index:Math.floor(elapsed/3)};else this.counterStart=null;}this.lastFrame=frame;
  let reactionFlip=1;
  if(grabVictim&&state==='GRAB_HOLDING')this.lastVictimFlip=victimFlip;
  const releaseState=state==='IDLE'||state==='AIRBORNE';
  const releaseCue=prepared.artCue==='grab_release'||prepared.artCue==='grab_escape';
  if(releaseCue)this.releaseStart=null;
  else if(this.wasVictim&&!grabVictim&&releaseState)this.releaseStart=frame;
  this.wasVictim=grabVictim&&state==='GRAB_HOLDING';
  const releaseAge=releaseCue?prepared.artCueFrame??0:this.releaseStart===null?null:frame-this.releaseStart;
  const showingRelease=enabled&&releaseState&&releaseAge!==null&&releaseAge>=0&&releaseAge<12;
  if(showingRelease)selected={clip:'grab_release',index:Math.floor(releaseAge/3)};
  else this.releaseStart=null;
  if (this.reaction) {
   const r = this.reaction, previousReactionState = r.lastState, pummel = r.move === 'PUMMEL';
   const step = r.lastFrame === undefined ? 0 : r.lastState === state
    ? Math.max(0, frame - r.lastFrame) : Math.max(1, frame);
   r.lastState = state;
   r.lastFrame = frame;
   const waitingForRelease = !pummel && r.start === null && state === 'GRAB_HOLDING';
   if (enabled && waitingForRelease && (r.waitAge += step) <= 6) {
    // The confirmed event can precede the interpolated release state briefly.
   } else if (waitingForRelease || !enabled) this.reaction = null;
   else {
    const freshTakeoff = state === 'AIRBORNE' && (previousReactionState === 'IDLE' || previousReactionState === 'HARD_LANDING' || prepared.artCue?.startsWith('takeoff_') === true);
    const passiveRecovery = state === 'IDLE' || (state === 'AIRBORNE' && !freshTakeoff) || state === 'HARD_LANDING';
    if (r.start === null) {
     r.start = frame;
     if (!pummel && passiveRecovery) {
      // A late event must not pull an already released victim back to an old grip.
      this.lastHolder = null;
      this.lastContact = [0, 0];
      this.contactRebase = false;
     }
    } else if (!pummel) r.age += step;
    if (pummel) r.age = frame - r.start;
    // Six presentation ticks survive recovery, but fresh actions always win.
    // This changes artwork only; gameplay hitstun and input unlocks are untouched.
    const valid = pummel ? state === 'GRAB_HOLDING' : state === 'HITSTUN' || (passiveRecovery && r.age < 6);
    if (valid && r.age >= 0 && r.age < (pummel ? 8 : 18)) {
     const direction = r.move === 'FORWARD_THROW' ? 0 : r.move === 'BACK_THROW' ? 1 : r.move === 'UP_THROW' ? 2 : 3;
     selected = pummel ? {clip:'pummel_victim',index:Math.min(3,Math.floor(r.age/2))}
      : {clip:'throw_victim',index:r.age<6?direction:r.move==='DOWN_THROW'&&r.age<12?4:5};
     reactionFlip = r.facing * facing;
     if (!pummel) this.releaseStart = null;
    } else this.reaction = null;
   }
  }
  this.effectSprite.visible=false;
  if(enabled&&selected&&(state==='ATTACK'||state==='AIR_ATTACK')&&move){
   const key=selected.clip==='neutral_special'?'neutral_burst':selected.clip==='side_special'?'side_trail':selected.clip==='up_special'?'recovery_trail':selected.clip==='counter_success'?'counter_flash':null;
   const effect=key?this.assets.effects?.[key]:undefined;
   const start=selected.clip==='counter_success'?this.counterStart??frame:getMoveDataForCharacter(this.characterId,move).startupFrames;
   let t=frame-start;
   if(effect&&t>=0){let index=0;while(index<effect.durations.length&&t>=effect.durations[index]!)t-=effect.durations[index++]!;const f=effect.frames[index];if(f){this.effectSprite.texture=f.texture;this.effectSprite.pivot.set(f.root[0],f.root[1]);this.effectSprite.scale.set(effect.scale);this.effectSprite.rotation=effect.rotation;this.effectSprite.position.set(key==='recovery_trail'?0:key==='side_trail'?18:22,key==='recovery_trail'?-25:key==='side_trail'?-10:this.characterId==='abe-lincoln'?-30:-22);this.effectSprite.visible=true;}}
  }
  if(prepared.result){if(this.resultStart===null||this.resultKind!==prepared.result){this.resultStart=performance.now();this.resultKind=prepared.result;}selected=selectResultFrame(prepared.result,prepared.presentationVariant??0,(performance.now()-this.resultStart)*.06);this.effectSprite.visible=false;}
  else{this.resultStart=null;this.resultKind=undefined;}
  const art = this.assets.characters[this.artId??this.characterId];
  if (enabled && state === "LANDING_LAG" && isPack04FighterId(this.artId) && art?.land_soft && selected?.clip !== "air_dodge_land" && selected?.clip !== "land_heavy") {
   selected = { clip: "land_soft", index: Math.floor(Math.max(0, frame) / 3) };
  }
  if(this.artId&&selected?.clip.startsWith('takeoff_')&&state==='AIRBORNE'&&(prepared.artCueFrame??0)>=6){
   selected=selectPreparedFrame(state,frame,vy,{...prepared,artCue:undefined,facing})??selected;
  }
  if (pack03 && selected?.clip === 'helpless_enter' && frame >= 6) {
   selected = { clip: 'helpless_loop', index: 0 };
  }
  // The pilot's authored turn is shorter than the shared presentation cue.
  if (pack03 && state !== 'RUN_TURN' && selected?.clip === prepared.artCue &&
      (selected?.clip === 'turn_run' || selected?.clip === 'turn_stand') && (prepared.artCueFrame ?? 0) >= 6) {
   selected = selectPilotFrame(state, frame, move, vy, hasDoubleJump, isTumbling, this.characterId, chargeFrames, grabVictim);
  }
  // One published pose covers the initial platform clearance in Pack 02.
  // Use the authored duration before handing off to the live fall animation.
  const shortDrop = selected?.clip === 'platform_drop' && art?.platform_drop?.frames.length === 1;
  if (selected && (shortDrop || (pack03 && (selected.clip === 'platform_drop' || selected.clip === 'tumble_recover')))) {
   const duration = art?.[selected.clip]?.durations?.reduce((sum, ticks) => sum + ticks, 0);
   if (selected.clip === 'tumble_recover' && prepared.isGrounded) {
    selected = { clip: 'idle', index: 0 };
   } else if (duration !== undefined && (prepared.artCueFrame ?? 0) >= duration) {
    selected = selectPreparedFrame(state, frame, vy, { ...prepared, artCue: undefined, facing }) ?? selected;
   }
  }
  // Pack 03's four trump slots hold one reaction. The pop ends before
  // the lockout does. Show descent once the twelve-tick reaction finishes.
  if (pack03 && state === 'LEDGE_TRUMP' && selected?.clip === 'ledge_trump' &&
      frame >= 12 && (vy ?? 0) > 0 && art?.air_fall_loop) {
    selected = { clip:'air_fall_loop', index:0 };
  }
  if (pack03 && selected?.clip === 'air_fastfall_loop') {
   if (this.fastFallStart === undefined || frame < this.fastFallStart) this.fastFallStart = frame;
  } else {
   this.fastFallStart = undefined;
  }
  if ((pack03 || isPack04FighterId(this.artId)) && selected?.clip === 'roll' && (prepared.dodgeKind === 'backward' ||
      (prepared.dodgeKind === undefined && rollDirection === -1)) && art?.roll_back) {
   selected = { ...selected, clip: 'roll_back' };
  }
  if (pack03 && selected?.clip.startsWith('air_dodge_') && state === 'AIR_DODGE' &&
      !art?.[selected.clip] && art?.air_dodge_neutral) {
   selected = { ...selected, clip: 'air_dodge_neutral' };
  }
  const launchDuration = art?.hit_launch?.durations?.reduce((total, ticks) => total + ticks, 0) ?? 0;
  const launch = art?.hit_launch;
  if (launch && selected?.clip === 'tumble' && frame < launchDuration) {
   selected = { clip: 'hit_launch', index: dojoFrame(launch, frame) };
  }
  // Reserve a readable twelve-tick apex presentation around the crest.
  // This changes art selection only; authoritative velocity and input windows are untouched.
  if ((isPack04FighterId(this.artId) || this.artId==='moonshine' || this.artId==='mr-wrong' || this.artId==='loopy') && selected && Number.isFinite(vy) &&
      ['air_rise_loop', 'air_apex_loop', 'air_fall_loop'].includes(selected.clip) && Math.abs(vy!) <= 4) {
   selected = { clip: 'air_apex_loop', index: 0 };
  }
  // Hoagie's asymmetric crest band preserves twelve full-rise ticks for six poses.
  if (this.artId==='hulk-hoagie' && selected && Number.isFinite(vy) &&
      ['air_rise_loop','air_apex_loop','air_fall_loop'].includes(selected.clip) && vy! >= -3.5 && vy! <= 4.5) {
   selected = {clip:'air_apex_loop',index:0};
  }
  // Tasselbottom preserves her eight rise ticks; apex art continues into early descent.
  if (this.artId==='mrs-tasselbottom' && selected && Number.isFinite(vy) &&
      ['air_rise_loop','air_apex_loop','air_fall_loop'].includes(selected.clip) && vy! >= -2 && vy! <= 6.75) {
   selected = {clip:'air_apex_loop',index:0};
  }
  if (!selected || !['air_rise_loop','air_apex_loop','air_fall_loop','air_fastfall_loop'].includes(selected.clip)) {
   this.airMotionClip = undefined;
  }
  if (selected?.clip === 'reaction' && !art?.reaction && art?.hit_mid) {
   selected = { clip: 'hit_mid', index: selected.index };
  }
  let clip=selected?art?.[selected.clip]:undefined;
  if(this.artId&&selected&&clip){
   if(selected.clip==='hit_launch'){
    selected={...selected,index:dojoFrame(clip,frame)};
   }else if(selected.clip==='grab_hold'){
    selected={...selected,index:grabHoldFrameIndex(frame,clip.frames.length)};
   }else if(selected.clip==='grabbed'&&clip.frames.length>=4){
    selected={...selected,index:grabHoldFrameIndex(frame,clip.frames.length)};
   }else if(selected.clip==='grabbed'){
    const name=frame<5?'grabbed':'grabbed_hold_preview';
    clip=(art as Record<string,LoadedClip>)[name]??clip;
    selected={...selected,index:frame<5?1:0};
   }else if(selected.clip==='grab_release'&&showingRelease){
    clip=(art as Record<string,LoadedClip>).grab_release_victim_preview??clip;
    selected={...selected,index:clip.frames.length>=4?Math.floor(releaseAge/3):releaseAge<5?1:2};
   }else if(selected.clip==='pummel_victim'&&this.reaction&&clip.frames.length<4){
    selected={...selected,index:frame-(this.reaction.start??frame)<4?1:2};
   }else if(selected.clip==='throw_victim'&&this.reaction){
    const name={BACK_THROW:'back_throw_victim_preview',UP_THROW:'up_throw_victim_preview',DOWN_THROW:'down_throw_victim_preview'}[this.reaction.move as 'BACK_THROW'|'UP_THROW'|'DOWN_THROW'];
    if(name)clip=(art as Record<string,LoadedClip>)[name]??clip;
    const age=this.reaction.age;
    const index=clip.frames.length>=4&&clip.durations
     ?dojoFrame(clip,age)
     :isPack04FighterId(this.artId)?selected.index:Math.min(2,1+Math.floor(age/6));
    selected={...selected,index};
   }else if(move&&clip.activeWindow&&(state==='ATTACK'||state==='AIR_ATTACK')){
    const data=getMoveDataForCharacter(this.characterId,move);
    const age=Math.max(0,frame-(data.chargeMax?Math.min(chargeFrames,data.chargeMax):0));
    const [start]=clip.activeWindow;
    const floorAttack=selected.clip.startsWith('floor_attack_');
    let index=authoredAttackFrame(clip, age, data.startupFrames, data.activeFrames);
    if (pack03 && move === 'FORWARD_SMASH' && chargeFrames > 0 && age < data.startupFrames) {
     index = Math.max(1, index);
    }
    if(floorAttack&&age<data.startupFrames){
     const hold=clip.durations![0]!+clip.durations![1]!;
     const prone = selected.clip==='floor_attack_trip' ? art?.trip_prone
      : art?.[selected.clip.endsWith('_down') ? 'prone_down' : 'prone_up'];
     if(age<2 && prone)clip=prone;
     index=age<2?this.dojoProneFrame:dojoFrame(clip,hold+(age-2)*(start-hold)/Math.max(1,data.startupFrames-2));
    }
    selected={...selected,index};
   }else if(pack03 && (state === 'AIR_DODGE' || ['dodge','roll','roll_back'].includes(selected.clip)) && clip.frames.length === 3){
    const dodgeKind = prepared.dodgeKind ?? (state === 'ROLL' ? (rollDirection === -1 ? 'backward' : 'forward') : undefined);
    const timing = dodgeTiming({ ...prepared, characterId: this.characterId, state, dodgeKind });
    selected = { ...selected, index: frame < timing.intangibleStart ? 0 : frame < timing.intangibleEnd ? 1 : 2 };
   }else if(pack03 && clip.durations && ['shield_raise','shield','shield_hit','shield_drop','parry','air_dodge_land'].includes(selected.clip)){
    const age = selected.clip === 'air_dodge_land' ? prepared.artCueFrame ?? frame :
     selected.clip === 'shield' ? Math.max(0, frame - 6) :
     selected.clip === 'shield_raise' ? frame : prepared.shieldReactionFrame ?? 0;
    selected = { ...selected, index: dojoFrame(clip, age) };
   }else if(shieldBreak && clip.durations && selected.clip.startsWith('shield_break_')){
    const period = clip.durations.reduce((total, ticks) => total + ticks, 0);
    const age = selected.clip === 'shield_break_launch' ? shieldBreakAge :
     selected.clip === 'shield_break_recover' ? 18 - Math.max(0, prepared.hitstunFramesRemaining ?? 18) :
     (shieldBreakAge - (this.shieldBreakGroundStart ?? shieldBreakAge)) % period;
    selected = { ...selected, index: dojoFrame(clip, age) };
   }else if(clip.durations && ((pack03 && (selected.clip.startsWith('hit_') || selected.clip === 'tumble')) ||
    ((this.artId === 'moonshine' || this.artId === 'hulk-hoagie') && ['hit_high','hit_mid','hit_low','hit_heavy','hit_air'].includes(selected.clip) && clip.frames.length >= 4))){
    const period = clip.durations.reduce((total, ticks) => total + ticks, 0);
    const age = selected.clip === 'tumble' ? (frame - launchDuration) % period : frame;
    selected = { ...selected, index: dojoFrame(clip, age) };
   }else if((this.artId === 'moonshine' || this.artId === 'hulk-hoagie') && clip.durations && selected.clip === 'tumble_recover' && clip.frames.length === 6){
    selected = { ...selected, index: dojoFrame(clip, prepared.artCueFrame ?? frame) };
   }else if(pack03 && clip.durations && selected.clip === 'counter_success'){
    selected = { ...selected, index: dojoFrame(clip, frame - (this.counterStart ?? frame)) };
   }else if(pack03 && clip.durations && selected.clip === 'double_jump_transition'){
    selected = { ...selected, index: dojoFrame(clip, this.doubleJumpCue?.elapsed ?? frame) };
   }else if((this.artId==='mrs-tasselbottom' && ['air_rise_loop','air_apex_loop','air_fall_loop'].includes(selected.clip)) || (isPack04FighterId(this.artId) && ['air_rise_loop','air_apex_loop','air_fall_loop','air_fastfall_loop'].includes(selected.clip)) || (this.artId==='moonshine' && ['air_rise_loop','air_apex_loop','air_fall_loop','air_fastfall_loop'].includes(selected.clip)) || (this.artId==='hulk-hoagie' && ['air_rise_loop','air_apex_loop','air_fall_loop','air_fastfall_loop'].includes(selected.clip)) || (this.artId==='mr-wrong' && ['air_rise_loop','air_apex_loop','air_fall_loop','air_fastfall_loop'].includes(selected.clip)) || (this.artId==='loopy' && ['air_rise_loop','air_apex_loop','air_fall_loop','air_fastfall_loop'].includes(selected.clip))){
    if (this.airMotionClip !== selected.clip || frame < this.airMotionStart) {
     this.airMotionClip = selected.clip;
     this.airMotionStart = frame;
     // The double-jump clip already ends in the rise tuck; do not reopen its legs.
     if (this.artId !== 'mr-wrong' && this.artId !== 'loopy' && doubleJumpWasActive && !this.doubleJumpCue && selected.clip === 'air_rise_loop') {
      this.airMotionStart -= clip.durations?.reduce((sum, ticks) => sum + ticks, 0) ?? 0;
     }
    }
    // Progress into the phase and hold its final pose instead of rocking between endpoints.
    selected = { ...selected, index: dojoFrame(clip, frame - this.airMotionStart) };   }else if(pack03 && selected.clip === 'air_apex_loop'){
    // Advance once as vertical motion changes from rising to falling.
    selected = { ...selected, index: (vy ?? 0) < 0 ? 0 : Math.min(1, clip.frames.length - 1) };
   }else if(pack03 && clip.durations && selected.clip === 'air_fastfall_loop'){
    selected = { ...selected, index: dojoFrame(clip, frame - (this.fastFallStart ?? frame)) };
   }else if(clip.durations && ((isPack04FighterId(this.artId) && ['land_soft','land_heavy'].includes(selected.clip)) || (pack02 && selected.clip==='land_soft') || ((this.artId==='moonshine'||this.artId==='hulk-hoagie') && selected.clip==='land_heavy'))){
    selected = { ...selected, index: dojoFrame(clip, selected.clip === prepared.artCue ? prepared.artCueFrame ?? 0 : frame) };
   }else if(pack03 && clip.durations && (
    selected.clip.startsWith('takeoff_') || selected.clip === 'dash_start' || selected.clip === 'land_soft' ||
    ['land_heavy','brake','turn_stand','turn_run','platform_drop','tumble_recover','down_special','helpless_land','knockdown_up','knockdown_down'].includes(selected.clip)
   )){
    const age = selected.clip === prepared.artCue ? prepared.artCueFrame ?? 0 : frame;
    selected = { ...selected, index: dojoFrame(clip, age) };
   }else if(clip.durations&&['idle','walk','run','jump_squat','tumble','air_rise_loop','air_apex_loop','air_fall_loop','air_fastfall_loop'].includes(selected.clip)){
    const period=clip.durations.reduce((sum,ticks)=>sum+ticks,0);
    const age=selected.clip==='air_rise_loop'&&prepared.artCue?.startsWith('takeoff_')?Math.max(0,frame-6):frame;
    selected={...selected,index:dojoFrame(clip,selected.clip==='jump_squat'?age:age%period)};
   }else if(selected.clip.startsWith('footstool_')){
    selected={...selected,index:footstoolFrameIndex(prepared.footstoolFrame??0,clip.frames.length,true)};
   }else if(clip.durations&&selected.clip.startsWith('takeoff_')&&state==='AIRBORNE'){
    selected={...selected,index:(isPack04FighterId(this.artId)||pack02) ? dojoFrame(clip,prepared.artCueFrame??frame) : clip.frames.length-1};
   }else if(clip.durations&&(selected.clip==='prone_up'||selected.clip==='prone_down'||selected.clip==='trip_prone')){
    const period=clip.durations.reduce((sum,ticks)=>sum+ticks,0);
    const age=selected.clip==='trip_prone'?frame:Math.max(0,frame-18);
    this.dojoProneFrame=dojoFrame(clip,age%period);
    selected={...selected,index:this.dojoProneFrame};
   }else if(clip.durations&&(state==='GETUP'||state==='GETUP_ROLL'||state==='TRIP_GETUP'||state==='TRIP_ROLL')){
    const hold=clip.durations[0]!+clip.durations[1]!;
    const prone = state === 'GETUP' || state === 'GETUP_ROLL'
     ? art?.[selected.clip.endsWith('_down') ? 'prone_down' : 'prone_up'] : art?.trip_prone;
    if(frame<2 && prone)clip=prone;
    selected={...selected,index:frame<2?this.dojoProneFrame:dojoFrame(clip,hold+frame-2)};
   }else if(clip.durations&&(selected.clip==='teeter_front'||(pack03&&selected.clip==='teeter_back'))){
    const period=clip.durations.reduce((sum,ticks)=>sum+ticks,0);
    selected={...selected,index:dojoFrame(clip,(prepared.artCueFrame??frame)%period)};
   }else if(selected.clip==='double_jump_transition'){
    selected={...selected,index:Math.min(clip.frames.length-1,selected.index)};
   }else{
    // Match the canonical ledge timeline even when its reference fighter is off the lineup.
    const ledgeFrames = selected.clip === 'ledge_climb' || selected.clip === 'ledge_roll' ||
      selected.clip === 'ledge_attack' || selected.clip === 'ledge_jump' ? 6 :
      selected.clip.startsWith('ledge_') ? 4 : undefined;
    const reference = ledgeFrames ?? this.assets.characters[this.artId==='moonshine'?'swift':'abe-lincoln']?.[selected.clip]?.frames.length ?? clip.frames.length;
    selected={...selected,index:Math.round(selected.index*(clip.frames.length-1)/Math.max(1,reference-1))};
   }
  }
  if (this.throwRelease && selected && clip) {
   this.throwRelease.start ??= frame;
   const index = throwReleaseIndex(clip);
   if (index !== undefined && frame - this.throwRelease.start < 2) {
    selected = { ...selected, index };
   } else {
    this.throwRelease = null;
   }
  }
  const rotatingTumble = selected?.clip === 'tumble' && clip?.rotationPeriod;
  const rotationAge = Math.max(0, Math.floor(Number.isFinite(frame) ? frame : 0) - (rotatingTumble ? launchDuration : 0));
  if (selected && clip?.durations && rotatingTumble) {
   selected = { ...selected, index: dojoFrame(clip, rotationAge % rotatingTumble) };
  }
  let drawing=selected&&clip?clip.frames[Math.max(0,Math.min(clip.frames.length-1,selected.index))]:undefined;
  if(enabled&&!drawing){
   // Keep the equipped art during incomplete transition snapshots.
   const fallback=state==='AIR_ATTACK'||airborne?'air_fall_loop':'idle';
   const fallbackClip=art?.[fallback]?.frames.length?fallback:'idle';
   selected={clip:fallbackClip,index:0};
   clip=art?.[fallbackClip];
   drawing=clip?.frames[0];
  }
  this.sprite.visible=Boolean(drawing);
  if(!selected||!clip||!drawing){this.ledgeMotion.reset();this.contactExit=undefined;return false;}
  this.sprite.label=selected.clip;
  this.sprite.texture=drawing.texture;
  this.sprite.rotation=clip.rotationPeriod?(rotationAge%clip.rotationPeriod)/clip.rotationPeriod*Math.PI*2:0;
  const impactVx = prepared.impactVx ?? 0;
  const launchFlip = (pack03 || isPack04FighterId(this.artId)) && (selected.clip === 'hit_launch' || selected.clip === 'tumble') &&
    Math.abs(impactVx) > 0.2 ? -Math.sign(impactVx)*facing : 1;
  // The wall side identifies the contacted face of the platform.
  const wallSide = prepared.wallTechSide;
  const wallFlip = (pack03 || isPack04FighterId(this.artId)) && wallSide && selected.index < 5 &&
    (selected.clip === 'wall_tech' || selected.clip === 'wall_tech_jump')
    ? (wallSide === 'left' ? 1 : -1) * facing : 1;
  const drawingScale = drawing.scale ?? clip.scale;
  this.sprite.scale.set(wallFlip*launchFlip*drawingScale*(clip.mirrorSource?-1:1)*(drawing.mirrorSource?-1:1)*(this.reaction?reactionFlip:selected.clip==='grab_release'?this.lastVictimFlip:['grabbed','pummel_victim'].includes(selected.clip)?victimFlip:((selected.clip==='roll'&&!pack03)||selected.clip==='tech_roll')?rollDirection:1),drawingScale);
  const newcomerHeld=this.artId&&['grabbed','pummel_victim','grab_release'].includes(selected.clip);
  if(newcomerHeld)this.sprite.scale.x*=-1;
  const airRoot = state === 'AIR_ATTACK' || (isPack04FighterId(this.artId) && (state === 'AIR_DODGE' || state === 'HELPLESS' || state === 'HITSTUN' || selected.clip === 'tumble' || (selected.clip === 'tumble_recover' && !prepared.isGrounded) || selected.clip === 'wall_tech' || selected.clip === 'wall_tech_jump' || selected.clip === 'ceiling_tech' || selected.clip === 'ledge_jump' || selected.clip === 'ledge_drop' || selected.clip === 'ledge_trump')) || (pack03 && (airborne || selected.clip === 'air_fall_loop' || state === 'HELPLESS' || state === 'AIR_DODGE' || selected.clip === 'shield_break_launch' ||
      (state === 'HITSTUN' && ['hit_air','hit_launch','tumble','footstool_air_victim'].includes(selected.clip)))) ? drawing.airRoot : undefined;
  const fallRoot = isPack04FighterId(this.artId) && (['air_rise_loop','air_apex_loop','air_fall_loop','air_fastfall_loop','double_jump_transition'].includes(selected.clip))
    ? [drawing.root[0], Math.round(drawing.texture.frame.height * 0.54)] : undefined;
  const takeoffBlend = isPack04FighterId(this.artId) && selected.clip.startsWith('takeoff_')
    ? Math.min(1, Math.max(0, (prepared.artCueFrame ?? frame) / 5)) : undefined;
  const takeoffRoot = takeoffBlend === undefined ? undefined
    : [drawing.root[0], drawing.root[1]! + (Math.round(drawing.texture.frame.height * 0.54) - drawing.root[1]!) * takeoffBlend];
  const root = airRoot ?? fallRoot ?? takeoffRoot ?? drawing.root;
  this.sprite.pivot.set(root[0],root[1]);
  const floorOffset=this.artId?getCharacterStats(this.characterId).hurtboxRadius:drawing.offsetY;
  this.sprite.position.set(0,airRoot || fallRoot ? 0 : floorOffset * (1 - (takeoffBlend ?? 0)));
  if(grabVictim&&grabOwner){
   const owner=selectPilotFrame(grabOwner.state,grabOwner.frame,grabOwner.move,0,true,false,grabOwner.characterId);
   const holder=owner?this.assets.characters[grabOwner.artId??grabOwner.characterId]?.[owner.clip]:undefined;
   if(owner&&holder){
    const authoredPummel = grabOwner.artId && owner.clip === 'pummel' && holder.activeWindow;
    const authoredThrow = (isPack03PilotId(grabOwner.artId) || isPack04FighterId(grabOwner.artId)) && owner.clip.endsWith('_throw');
    const startup = grabOwner.move ? getMoveDataForCharacter(grabOwner.characterId, grabOwner.move).startupFrames : 1;
    const heldThrowAge = Math.min(grabOwner.frame / Math.max(1, startup), 0.999) * (holder.activeWindow?.[0] ?? 0);
    const hi=owner.clip==='grab_hold'?grabHoldFrameIndex(grabOwner.frame,holder.frames.length):authoredThrow?dojoFrame(holder,heldThrowAge):authoredPummel?authoredAttackFrame(holder,Math.max(0,grabOwner.frame),startup,getMoveDataForCharacter(grabOwner.characterId,grabOwner.move!).activeFrames):grabOwner.artId?(owner.index>=3?1:0):owner.index;
    const receiver=newcomerHeld?{...clip,mirrorSource:!clip.mirrorSource}:clip;
    this.lastHolder={clip:holder,index:hi,owner:grabOwner};
    this.lastContactFacing=grabOwner.facing;
    this.contactRebase=false;
    const lift = !authoredThrow && owner.clip.endsWith('_throw');
    this.lastContact=solveGrabContact(holder,hi,receiver,selected.index,grabOwner.dx,grabOwner.dy,lift);
    if (lift && prepared.isGrounded && this.lastContact[1] > 0) {
     // Before release a low hand slides down the torso instead of
     // pulling the midpoint of the chest below the platform.
     this.lastContact=solveGrabContact(holder,hi,receiver,selected.index,grabOwner.dx,grabOwner.dy);
    }
    // A short holder can reach below a tall victim's authored chest rail.
    // Keep the horizontal attachment, but never pull grounded feet through the
    // floor. Save the constrained offset for escapes and interrupted holds too.
    if (prepared.isGrounded) {
     this.lastContact[1] = isPack04FighterId(this.artId) && authoredPummel
      ? 0 : Math.min(0, this.lastContact[1]);
    }
    this.sprite.position.x=this.lastContact[0]*grabOwner.facing*facing;
    this.sprite.position.y+=this.lastContact[1];
   }
  }else if(this.reaction||showingRelease){
   if (this.contactRebase && this.reaction) {
    const held = this.lastHolder;
    const { move: contactMove, facing: reactionFacing } = this.reaction;
    const owner = grabOwner?.move === contactMove ? grabOwner : held?.owner;
    if (owner && contactMove !== 'PUMMEL') {
     const pose = selectPilotFrame('ATTACK', 0, contactMove, 0, true, false, owner.characterId);
     const throwClip = pose && this.assets.characters[owner.artId ?? owner.characterId]?.[pose.clip];
     let index = throwClip ? throwReleaseIndex(throwClip) : undefined;
     // Pack 04 release drawings can omit the grip after separation. Reconstruct
     // the last authored held grip instead of retaining the last rendered pose,
     // which may differ when normal playback skips a simulation tick.
     if (throwClip && index !== undefined && !throwClip.frames[index]?.sockets?.grabGrip && isPack04FighterId(owner.artId)) {
      for (let heldIndex = index - 1; heldIndex >= 0; heldIndex--) {
       if (throwClip.frames[heldIndex]?.sockets?.grabGrip) { index = heldIndex; break; }
      }
     }
     if (throwClip && index !== undefined && throwClip.frames[index]?.sockets?.grabGrip) {
      // Solve in the thrower's facing using the displayed pivot. Airborne
      // receivers can use a different root and offset from their held pose.
      const receiver = {
       ...clip,
       mirrorSource: reactionFacing === owner.facing ? clip.mirrorSource : !clip.mirrorSource,
       frames: [{ ...drawing, root: [this.sprite.pivot.x, this.sprite.pivot.y], offsetY: this.sprite.position.y }],
      };
      this.lastContact = solveGrabContact(throwClip, index, receiver, 0, owner.dx, owner.dy, true);
      this.lastContactFacing = owner.facing;
     }
    } else if (held && !this.artId) {
     this.lastContact = solveGrabContact(held.clip, held.index, clip, selected.index, held.owner.dx, held.owner.dy, true);
    }
    this.contactRebase = false;
   }
   const start=this.reaction?.start;
   const t=this.reaction?this.reaction.age:start==null?(showingRelease?releaseAge:12):frame-start;
   const attachmentWeight = Math.max(0, 1 - t / 12);
   const remaining = prepared.hitstunFramesRemaining;
   // Short low-percent back throws can return to idle before the usual blend ends.
   const weight = isPack04FighterId(this.artId) && this.reaction?.move === 'BACK_THROW' && remaining !== undefined
     ? Math.min(attachmentWeight, Math.max(0, (remaining - 1) / 4))
     : attachmentWeight;
   // Keep the release grip on its first tick, then clear the horizontal overlap.
   const horizontalWeight = isPack04FighterId(this.artId) && this.reaction?.move === 'BACK_THROW'
     ? Math.min(weight, Math.max(0, 1 - t / 5))
     : weight;
   this.sprite.position.x=this.lastContact[0]*this.lastContactFacing*facing*horizontalWeight;
   this.sprite.position.y+=this.lastContact[1]*weight;
  }else {
   this.lastContact=[0,0];
   this.lastHolder=null;
   this.contactRebase=false;
  }
  let contactCorrection:{kind:'ledge'|'footstool';x:number;y:number}|undefined;
  if(selected.clip==='footstool_attacker'&&prepared.footstoolContact){
   const contact=prepared.footstoolContact,victim=this.assets.characters[contact.artId??contact.characterId]?.[contact.role==='ground'?'footstool_ground_victim':'footstool_air_victim'];
   const vi=footstoolFrameIndex(contact.frame,victim?.frames.length??0,Boolean(contact.artId)),sole=footstoolPoint(clip,selected.index,'footstoolSole',facing),head=victim?footstoolPoint(victim,vi,'footstoolHead',contact.facing):null;
   // The engine advances the pair to age one on the bounce tick. All packs
   // share the first drawing through age two, then the sole leaves the head.
   // Use the same exit blend even when only the contact drawing has sockets.
   if(sole && head && (prepared.footstoolFrame ?? 0) < 3){
    contactCorrection={kind:"footstool",x:contact.dx+head[0]-sole[0],y:contact.dy+head[1]-sole[1]};
   }
  }
  const floorRoll=selected.clip.startsWith('getup_roll')||selected.clip==='trip_roll';
  if(floorRoll&&(!this.artId||selected.index===(selected.clip==='trip_roll'||isPack04FighterId(this.artId)?2:3)))this.sprite.scale.x=Math.abs(this.sprite.scale.x)*(prepared.floorRollDirection??facing)*facing*(drawing.mirrorSource?-1:1);
  // The vulnerable approach faces inward before the engine assigns ledgeId.
  if(state==='LEDGE_APPROACH')this.ledgeFacing=facing;
  else if(ledgeId)this.ledgeFacing=ledgeId==='left'?1:-1;
  if(selected.clip.startsWith('ledge_')){
   const inward=this.ledgeFacing;
   this.sprite.scale.x=Math.abs(this.sprite.scale.x)*inward*facing;
   const contact=prepared.ledgeContact ?? (state==='LEDGE_APPROACH' ? {dx:0,dy:0} : undefined);
   const grip=this.artId&&contact?footstoolPoint(clip,Math.max(0,Math.min(clip.frames.length-1,selected.index)),'ledgeGrip',inward):null;
   if(contact&&grip){
    contactCorrection={kind:"ledge",x:contact.dx-grip[0],y:contact.dy-grip[1]};
   }else if((pack03 || isPack04FighterId(this.artId) || (this.artId && selected.clip==='ledge_climb')) &&
       contact && selected.index>=2 &&
       (selected.clip==='ledge_climb' || selected.clip==='ledge_roll' || selected.clip==='ledge_attack')){
    // The simulation holds its ledge position until the getup completes.
    contactCorrection={kind:'ledge',x:0,y:contact.dy-floorOffset};

   }
  }
  if(contactCorrection)this.contactExit={
   ...contactCorrection,
   baseY:this.sprite.position.y,
  };
  const exit=this.contactExit;
  if(exit){
   const followsContact=exit.kind==='ledge'?selected.clip.startsWith('ledge_'):selected.clip==='footstool_attacker'||state==='AIRBORNE'||state==='DOUBLE_JUMP';
   if(!contactCorrection&&followsContact&&exit.state!==state){exit.state=state;exit.start=frame;}
   const pack04LedgeRelease=isPack04FighterId(this.artId) && exit.kind==='ledge' &&
     (selected.clip==='ledge_drop' || selected.clip==='ledge_trump');
   const elapsed=frame-(exit.start??frame);
   const weight=contactCorrection?1:followsContact?Math.max(0,1-(elapsed+(pack04LedgeRelease?0:1))/6):0;
   if(weight>0){this.sprite.position.x+=exit.x*facing*weight;this.sprite.position.y+=(exit.y+(pack04LedgeRelease?(exit.baseY??0)-this.sprite.position.y:0))*weight;}
   else this.contactExit=undefined;
  }
  this.ledgeMotion.apply(this.sprite,facing,selected.clip,frame);
  return true;
 }
}
