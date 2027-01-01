// Bound an action's observation to its own activation; later hits are not movement responses.
function findTrialResponse(trial) {
  const canonicalAt = trial.activatedAt ?? trial.frames.find(frame => frame.at >= trial.keyAt && frame.mode === 'canonical')?.at;
  if (!Number.isFinite(canonicalAt)) return undefined;
  return trial.frames.find(frame => frame.at >= (Number.isFinite(trial.activatedAt)?Math.max(trial.keyAt,trial.activatedAt):trial.keyAt) && frame.mode==='canonical' && frame.at <= canonicalAt + 500 && (
    trial.action === 'Move' ? Math.abs(frame.x - trial.baselineX) > .1 && !['HITSTUN', 'TUMBLE', 'LAUNCHED', 'GRABBED', 'THROWN'].includes(frame.state) :
    trial.action === 'Attack' ? ['ATTACK', 'AIR_ATTACK'].includes(frame.state) :
    trial.action === 'Shield' ? ['SHIELD', 'AIR_DODGE'].includes(frame.state) :
    ['JUMPSQUAT', 'DOUBLE_JUMP'].includes(frame.state) || frame.vy < 0
  ));
}
module.exports = { findTrialResponse };
