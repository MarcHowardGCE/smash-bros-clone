import {it,expect} from 'vitest';
import {GameEngine} from '@smash/server/engine';
import {PredictionPresentation} from './PredictionPresentation';
const seed=()=>({...new GameEngine({playerIds:['a','b']}).getSnapshot(0,{}).players.a!,state:'WALK',x:500,y:472,respawnTimer:0,hitlagFramesRemaining:0,hitstunFramesRemaining:0});
it('keeps a small reconciliation continuous and converges without modifying simulation',()=>{
 const view=new PredictionPresentation(),before=seed(),after={...before,x:487};view.reconcile(before,after,100);
 expect(view.present(after,100).x).toBe(500);expect(view.present(after,140).x).toBeGreaterThan(487);
 expect(view.present(after,300).x).toBeCloseTo(487,0);expect(after.x).toBe(487);
});
it('preserves forward input motion while repeated batched acknowledgements arrive',()=>{
 const view=new PredictionPresentation();let player=seed();view.present(player,0);
 for(let tick=1;tick<=30;tick++){
  player={...player,x:player.x+6.5};const before=view.present(player,tick*16);
  if(tick%3===0){const corrected={...player,x:player.x-6.5};view.reconcile(player,corrected,tick*16);player=corrected;expect(view.present(player,tick*16).x).toBeCloseTo(before.x,8);}
 }
});
for(const change of [{state:'HITSTUN',hitstunFramesRemaining:10},{state:'GRAB_HOLDING',isGrabbing:true},{isKnockedOut:true},{stocks:2},{percent:10},{x:700},{state:'LEDGE_HANG'}])it('snaps authoritative interaction '+JSON.stringify(change),()=>{
 const view=new PredictionPresentation(),before=seed(),after={...before,x:490};view.reconcile(before,after,0);
 const changed={...after,...change};view.reconcile(after,changed,1);expect(view.present(changed,1).x).toBe(changed.x);
});
it('snaps floor contact and clears on reconnect',()=>{const view=new PredictionPresentation(),a={...seed(),state:'AIRBORNE',isGrounded:false,y:200},b={...a,y:210};view.reconcile(a,b,0);expect(view.present(b,0).y).toBe(200);expect(view.present({...b,isGrounded:true,y:472},1).y).toBe(472);view.clear();expect(view.present(b,2).y).toBe(210);});
