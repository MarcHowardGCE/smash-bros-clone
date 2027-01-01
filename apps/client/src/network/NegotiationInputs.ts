import {INPUT_BITS,type InputEvent} from '@smash/shared';

const neutral=(s:InputEvent)=>!(s.held|s.pressed|s.released)&&!s.stickX&&!s.stickY&&!s.cStickX&&!s.cStickY;
/** Unissued samples only. Never stores wire commands or changes their identity. */
export class NegotiationInputs {
  private frames:InputEvent[]=[];
  private dropped=false;
  get size(){return this.frames.length;}
  get overflowed(){return this.dropped;}
  clear(){this.frames=[];this.dropped=false;}
  capture(sample:InputEvent):boolean{
    // Idle before the first intent and repeated trailing idle carry no intent.
    if(neutral(sample)&&(!this.frames.length||neutral(this.frames[this.frames.length-1]!)))return true;
    if(this.frames.length>=512){this.frames=[];this.dropped=true;return false;}
    this.frames.push({...sample});return true;
  }
  take(live:InputEvent):InputEvent|undefined{
    if(this.dropped)return;
    // Old copies of a still-physical hold need not delay fresh live edges.
    // Keep every edge and every completed tap; source changes are not redundant.
    while(this.frames.length){const q=this.frames[0]!;
      const held=!!(q.held||q.stickX||q.stickY)&&(q.held&live.held)===q.held;
      const axes=(!q.stickX||Math.sign(q.stickX)===Math.sign(live.stickX??0))&&(!q.stickY||Math.sign(q.stickY)===Math.sign(live.stickY??0));
      const sources=!(q.held&INPUT_BITS.ATTACK)||(Boolean(q.faceAttackHeld)===Boolean(live.faceAttackHeld)&&Boolean(q.rightStickHeld)===Boolean(live.rightStickHeld));
      if(q.pressed||q.released||!held||!axes||!sources)break;
      this.frames.shift();
    }
    if(!this.frames.length)return live;
    // Draining an edge must not append another copy of its held state. Otherwise
    // a later release/press waits behind samples manufactured by the drain itself.
    // Keep captured durations, fresh edges, analog changes and source transitions.
    const tail=this.frames[this.frames.length-1]!;
    const sameTail=!live.pressed&&!live.released&&!live.faceAttackPressed&&!live.smashAttack&&!live.attackAim&&
      (['held','stickX','stickY','cStickX','cStickY','jumpButtons','faceAttackHeld','rightStickHeld','smashSensitivity','cStickTilt'] as const)
        .every(key=>tail[key]===live[key]);
    if(!sameTail&&!this.capture(live))return;
    return this.frames.shift();
  }
}
