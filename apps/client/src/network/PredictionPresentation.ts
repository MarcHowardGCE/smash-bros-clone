import type {PlayerState} from '@smash/shared';

const LOCOMOTION = new Set(['IDLE','WALK','DASH','RUN','RUN_BRAKE','RUN_TURN','JUMPSQUAT','AIRBORNE','DOUBLE_JUMP','CROUCH']);
/** Render-only reconciliation. Never feed these positions into physics or input replay. */
export class PredictionPresentation {
 private x=0;
 private y=0;
 private time:number|undefined;
 private safe(player:PlayerState):boolean {
  return LOCOMOTION.has(player.state) && !player.isKnockedOut && player.stocks>0 &&
   !player.isGrabbing && !player.grabbedPlayerId && !player.hitlagFramesRemaining && !player.hitstunFramesRemaining;
 }
 private decay(now:number):void {
  const elapsed=this.time===undefined?0:Math.max(0,now-this.time);
  const factor=Math.exp(-elapsed/40);
  this.x*=factor;this.y*=factor;this.time=now;
  if(Math.abs(this.x)<.01)this.x=0;if(Math.abs(this.y)<.01)this.y=0;
 }
 reconcile(before:PlayerState|null,after:PlayerState|null,now:number):void {
  this.decay(now);
  if(!before||!after||!this.safe(before)||!this.safe(after)||before.stocks!==after.stocks||
   before.percent!==after.percent||before.isGrounded!==after.isGrounded||Math.hypot(before.x-after.x,before.y-after.y)>64){this.clear();return;}
  this.x+=before.x-after.x;
  this.y=after.isGrounded?0:this.y+before.y-after.y;
  if(Math.hypot(this.x,this.y)>64)this.clear();
 }
 present(player:PlayerState,now:number):PlayerState {
  if(!this.safe(player)){this.clear();return player;}
  this.decay(now);
  // Floor contact must not interpolate a fighter through the platform.
  if(player.isGrounded)this.y=0;
  return {...player,x:player.x+this.x,y:player.y+this.y};
 }
 clear():void {this.x=0;this.y=0;this.time=undefined;}
}
