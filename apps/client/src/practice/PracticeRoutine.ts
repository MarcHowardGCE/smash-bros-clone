import{INPUT_BITS as B,type InputEvent,type CharacterId,isPlayableCharacterId}from'@smash/shared';
export type RoutineFrame=Pick<InputEvent,'held'|'pressed'|'released'|'stickX'|'stickY'|'cStickX'|'cStickY'|'jumpButtons'|'smashAttack'|'smashSensitivity'|'cStickTilt'|'faceAttackHeld'|'faceAttackPressed'|'rightStickHeld'>;
export interface RoutineTape {version:1;fighter:CharacterId;frames:RoutineFrame[]}
const fields=['held','pressed','released','stickX','stickY','cStickX','cStickY','jumpButtons','smashAttack','smashSensitivity','cStickTilt','faceAttackHeld','faceAttackPressed','rightStickHeld']as const;
export const MAX_ROUTINE_TICKS=900;
function copy(input:RoutineFrame|null|undefined):RoutineFrame{const frame:RoutineFrame={held:0,pressed:0,released:0};if(input)for(const key of fields)if(input[key]!==undefined)(frame as any)[key]=input[key];return frame;}
function mirrorBits(n:number):number{return(n&~(B.LEFT|B.RIGHT))|((n&B.LEFT)?B.RIGHT:0)|((n&B.RIGHT)?B.LEFT:0);}
const maxMask = Object.values(B).reduce((mask, bit) => mask | bit, 0);

function isRoutineFrame(value: unknown): value is RoutineFrame {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const frame = value as Record<string, unknown>;
  for (const key of ['held', 'pressed', 'released']) {
    const bits = frame[key];
    if (typeof bits !== 'number' || !Number.isInteger(bits) || bits < 0 || bits > maxMask) return false;
  }
  for (const key of ['stickX', 'stickY', 'cStickX', 'cStickY']) {
    const axis = frame[key];
    if (axis !== undefined && (typeof axis !== 'number' || !Number.isFinite(axis) || Math.abs(axis) > 1)) return false;
  }
  for (const key of ['smashAttack', 'faceAttackHeld', 'faceAttackPressed', 'rightStickHeld', 'cStickTilt']) {
    if (frame[key] !== undefined && typeof frame[key] !== 'boolean') return false;
  }
  const { jumpButtons, smashSensitivity } = frame;
  if (jumpButtons !== undefined && (typeof jumpButtons !== 'number' || !Number.isInteger(jumpButtons) || jumpButtons < 0 || jumpButtons > 3)) return false;
  return smashSensitivity === undefined || smashSensitivity === -1 || smashSensitivity === 0 || smashSensitivity === 1;
}

/** Validate the whole v1 tape before copying input fields. Never restore player state. */
export function decodeRoutine(raw: string | null): RoutineTape | null {
  if (!raw || raw.length > 500_000) return null;
  try {
    const data = JSON.parse(raw);
    if (data?.version !== 1 || !isPlayableCharacterId(data.fighter) || !Array.isArray(data.frames)
        || data.frames.length > MAX_ROUTINE_TICKS || !data.frames.every(isRoutineFrame)) return null;
    return { version: 1, fighter: data.fighter, frames: data.frames.map(copy) };
  } catch {
    return null;
  }
}
/** Tick-indexed input recorder/player. Playback owns no clocks, collisions or fighter state. */
export class PracticeRoutine {
 private frames:RoutineFrame[]=[];private fighter:CharacterId='all-rounder';private cursor=0;private delay=0;private lastHeld=0;private _mode:'idle'|'recording'|'playing'='idle';
 mirror=true;loop=true;delayTicks=60;
 get sourceFighter(){return this.fighter;}
 get mode(){return this._mode;}get length(){return this.frames.length;}get position(){return this.cursor;}
 get tape():RoutineTape{return{version:1,fighter:this.fighter,frames:this.frames.map(f=>({...f}))};}
 get status():string{return this._mode==='recording'?'Recording '+this.length+' / 900 ticks':this._mode==='playing'?(this.delay?'Repeat in '+this.delay+' ticks':'Playing '+this.cursor+' / '+this.length+' ticks'):(this.length?'Saved '+this.length+' ticks ('+(this.length/60).toFixed(1)+' simulation seconds)':'Empty routine');}
 load(tape:RoutineTape|null):void{this.stop();this.frames=tape?.frames.map(f=>({...f}))??[];this.fighter=tape?.fighter??'all-rounder';}
 startRecording(fighter:CharacterId):void{this.stop();this.frames=[];this.fighter=fighter;this._mode='recording';}
 capture(input:InputEvent|null|undefined):boolean{if(this._mode!=='recording')return false;this.frames.push(copy(input));if(this.frames.length>=MAX_ROUTINE_TICKS){this.stop();return true;}return false;}
 play():boolean{if(!this.frames.length)return false;this.rewind();this._mode='playing';return true;}
 rewind():void{this.cursor=0;this.delay=0;this.lastHeld=0;}
 stop():void{this._mode='idle';this.rewind();}
 next(playerId:string,tick:number):InputEvent{
  const neutral=()=>{const released=this.lastHeld;this.lastHeld=0;return{playerId,tick,seq:tick,held:0,pressed:0,released};};
  if(this._mode!=='playing')return neutral();
  if(this.cursor>=this.frames.length){if(!this.loop){const released=this.lastHeld;this.stop();return{...neutral(),released};}this.cursor=0;this.delay=Math.max(0,Math.min(600,Math.floor(this.delayTicks)));}
  if(this.delay>0){this.delay--;return neutral();}
  const source=this.frames[this.cursor++]!,frame={...source};
  if(this.mirror){frame.held=mirrorBits(frame.held);frame.pressed=mirrorBits(frame.pressed);frame.released=mirrorBits(frame.released);if(frame.stickX!==undefined)frame.stickX=-frame.stickX;if(frame.cStickX!==undefined)frame.cStickX=-frame.cStickX;}
  // A recovering stick can raise the held Attack bit without emitting a new edge.
  const inferredPresses=frame.held&~this.lastHeld&~B.ATTACK;
  const result={...frame,playerId,tick,seq:tick,pressed:frame.pressed|inferredPresses,released:frame.released|(this.lastHeld&~frame.held)};this.lastHeld=frame.held;return result;
 }
}
