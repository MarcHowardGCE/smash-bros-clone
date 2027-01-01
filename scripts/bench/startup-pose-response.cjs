/** Match an observed action, including grounded jumps whose short squat wasn't drawn. */
function findStartupActionFrame(startup,action){
 return startup.frames.find(frame=>frame.time>=action.time&&frame.time<action.time+700&&(
  action.action==='Attack'?['ATTACK','AIR_ATTACK'].includes(frame.state):
  action.action==='Shield'?['SHIELD','AIR_DODGE'].includes(frame.state):
  action.action==='Jump'?['JUMPSQUAT','DOUBLE_JUMP'].includes(frame.state)||
    frame.state==='AIRBORNE'&&(startup.initialGrounded&&frame.vy<0||startup.initialHasDoubleJump&&frame.hasDoubleJump===false):false
 ));
}
module.exports={findStartupActionFrame};
