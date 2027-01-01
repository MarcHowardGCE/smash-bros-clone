const assert = require('node:assert/strict');
const { findTrialResponse } = require('./negotiation-response-window.cjs');
const trial = { action: 'Move', keyAt: 10, baselineX: 100, frames: [
  { at: 300, mode: 'canonical', x: 100, state: 'IDLE' },
  { at: 16000, mode: 'canonical', x: 96, state: 'HITSTUN' },
] };
assert.equal(findTrialResponse(trial), undefined, 'a later unrelated hit cannot satisfy Move');
trial.frames.push({ at: 350, mode: 'canonical', x: 98, state: 'HITSTUN' });
assert.equal(findTrialResponse(trial), undefined, 'knockback is not a directional response');
trial.frames.push({ at: 370, mode: 'canonical', x: 105, state: 'RUN' });
assert.equal(findTrialResponse(trial).at, 370);
trial.action = 'Attack';
trial.frames.push({ at: 900, mode: 'canonical', state: 'ATTACK' });
assert.equal(findTrialResponse(trial), undefined, 'an unrelated later action cannot satisfy this trial');
trial.frames.push({ at: 400, mode: 'canonical', state: 'ATTACK' });
assert.equal(findTrialResponse(trial).at, 400);
console.log('Negotiation response window: 5 checks passed');

const actual={action:'Attack',keyAt:10,activatedAt:100,frames:[{at:90,mode:'negotiating',state:'ATTACK'},{at:610,mode:'canonical',state:'ATTACK'}]};
assert.equal(findTrialResponse(actual),undefined,'old poses and response after the real activation window do not count');
actual.frames.push({at:115,mode:'canonical',state:'ATTACK'});assert.equal(findTrialResponse(actual).at,115);
console.log('Actual activation window: 2 checks passed');
