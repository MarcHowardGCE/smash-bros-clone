/** Compare an actually drawn actor with revised history at that SAME tick.
 * Advancing movement is reported separately; this never changes presentation. */
export function measureDisplayedCorrection(previous:any,corrected:any,current:any){
 if(!previous||!corrected||!current)return undefined;
 const dx=corrected.x-previous.x,dy=corrected.y-previous.y;
 const motionX=current.x-corrected.x,motionY=current.y-corrected.y;
 return {id:previous.id,slot:previous.slot,dx,dy,distance:Math.hypot(dx,dy),motionX,motionY,
  displayedX:current.x-previous.x,displayedY:current.y-previous.y,
  previousState:previous.state,correctedState:corrected.state,currentState:current.state,
  previousMove:previous.move,correctedMove:corrected.currentMoveId,
  holder:current.isGrabbing?current.id:undefined,victim:current.grabbedPlayerId??undefined};
}
