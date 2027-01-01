import{it,expect}from'vitest';
import{canonicalLaunchAngle}from'./canonicalAngle.js';
import{initializeLaunch,applyLaunchGravity}from'./launchMotion.js';
import{GameEngine}from'../simulation/GameEngine.js';
import{HitstunState}from'../fsm/states/HitstunState.js';
import{INPUT_BITS as B,PlayerStateEnum as S}from'@smash/shared';
function player(){return new GameEngine({playerIds:['a','b']}).getSnapshot(0,{}).players.a!;}
it.each([[69,false],[70,true],[110,true],[111,false],[270,false]]as const)('keeps steep-gravity inclusivity at canonical %i degrees',(degrees,steep)=>{
 const angle=degrees*Math.PI/180,p=initializeLaunch({...player(),isTumbling:true,lastHitKnockbackAngle:canonicalLaunchAngle(angle)},100*Math.cos(angle),-100*Math.sin(angle));
 expect(applyLaunchGravity(p).launchFallVy).toBeCloseTo(steep?.3024:.65);
});
it.each([[259,false],[260,true],[280,true],[281,false]]as const)('keeps legacy meteor recovery inclusivity at canonical %i degrees',(degrees,cancel)=>{
 const p={...player(),state:S.HITSTUN,stateFrame:9,artCue:undefined,isGrounded:false,isTumbling:true,hitstunFramesRemaining:20,lastHitKnockbackAngle:canonicalLaunchAngle(degrees*Math.PI/180)};
 const result=new HitstunState().update({player:p,isGrounded:false,input:{playerId:'a',tick:1,seq:0,held:B.JUMP,pressed:B.JUMP,released:0}});
 expect(result?.nextState===S.AIRBORNE).toBe(cancel);
});
