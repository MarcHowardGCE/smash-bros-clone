// Run from the project root after pnpm build. No I/O from simulation.
const { createRequire } = require('node:module');
const client = process.cwd() + '/apps/client/package.json';
const load = createRequire(client);
const { AIPlayerController } = load('tsx/cjs/api').require('./src/local/AIPlayerController.ts', client);
const { GameEngine } = load('@smash/engine/simulation');
const { CHARACTER_REGISTRY, STAGE_LAYOUTS, BOT_DIFFICULTY_PRESETS, INPUT_BITS, PlayerStateEnum } = load('@smash/shared');
const roster = Object.keys(CHARACTER_REGISTRY);
const ids = ['left', 'right'];
const stages = Object.keys(STAGE_LAYOUTS);
const difficulties = Object.keys(BOT_DIFFICULTY_PRESETS);
const HZ = 60;

function run({ stageId, fighters, difficulty, setup, seed, seconds, facing=1 }) {
  const engine = new GameEngine({ stageId, playerIds: ids, characterIds: {left: fighters[0], right: fighters[1]} });
  const cpu = ids.map((playerId, i) => new AIPlayerController({
    playerId, slotIndex: i, difficulty, seed: seed + i, opponentPlayerIds: [ids[1-i]]
  }));
  let state = engine.state;
  if (setup !== 'duel') {
    const stage = STAGE_LAYOUTS[stageId];
    const perch = [...stage.platforms].sort((a,b) => a.y - b.y)[0];
    for (const [i, id] of ids.entries()) {
      const atTop = setup === (i ? 'targetAbove' : 'targetBelow');
      const x = perch.x + perch.width / 2;
      Object.assign(state.players[id], {
        x, y: (atTop ? perch : stage.mainPlatform).y - CHARACTER_REGISTRY[fighters[i]].hurtboxRadius,
        vx:0, vy:0, facing: i ? -facing : facing, isGrounded:true, state:PlayerStateEnum.IDLE, stateFrame:0,
        isInvincible:false, invincibilityFrames:0, artCue:null, artCueFrame:0
      });
    }
  }
  let firstDamage = null, last = 0, maxQuiet = 0, ticks = 0;
  const damage = [0,0];
  const before = [0,0];
  const stocks = ids.map(id=>state.players[id].stocks);
  const states = {};
  let minY = state.players.left.y, maxTravel = 0;
  const startX = state.players.left.x;
  for (let t=1; t<=seconds*HZ; t++) {
    const inputs = new Map();
    for (const [i,id] of ids.entries()) {
      cpu[i].observe(state);
      inputs.set(id, i && setup !== 'duel' ? null : cpu[i].pollInput());
    }
    state = engine.tickGame(inputs);
    const actor = state.players.left;
    states[actor.state] = 1 + (states[actor.state] || 0);
    minY = Math.min(minY,actor.y);
    maxTravel = Math.max(maxTravel,Math.abs(actor.x - startX));
    ticks = t;
    engine.clearHitEvents();
    for (const [i,id] of ids.entries()) {
      const p = state.players[id];
      if (![p.x,p.y,p.percent,p.stocks].every(Number.isFinite)) throw Error('Nonfinite state');
      if (p.percent > before[i]) {
        damage[i] += p.percent - before[i];
        if (firstDamage === null) firstDamage = t;
      }
      if (p.percent > before[i] || stocks[i] !== p.stocks) {
        maxQuiet = Math.max(maxQuiet, t - last);
        last = t;
      }
      before[i] = p.percent;
      stocks[i] = p.stocks;
    }
    if (state.matchPhase === 'result' || (setup !== 'duel' && damage[1] > 0)) break;
  }
  return {stageId, fighters, difficulty, setup, seed, firstDamage, maxQuiet: Math.max(maxQuiet,ticks-last),
    facing, states, minY, maxTravel, ticks, damageTaken:damage.map(x=>Number(x.toFixed(1))), stocks, finished:state.matchPhase==='result'};
}

// Re-arm the original failure in the same match without reseeding the bot. Test
// separate offset, combat interruption and stock-loss fixtures with the same presets.
function challenge({ stageId, fighters, difficulty, seed, facing, seat }, scenario) {
  const engine = new GameEngine({ stageId, playerIds: ids, characterIds: { left: fighters[0], right: fighters[1] } });
  const cpu = new AIPlayerController({ playerId: 'left', slotIndex: seat ?? 0, difficulty, seed,
    elevatedOpponentIds: seat ? ['right'] : [], opponentPlayerIds: ['right'] });
  const stage = STAGE_LAYOUTS[stageId];
  const perch = [...stage.platforms].sort((a, b) => a.y - b.y)[0];
  const x = perch.x + perch.width / 2;
  const offset = scenario === 'offsetLeft' ? -45 : scenario === 'offsetRight' ? 45 : 0;
  const radius = CHARACTER_REGISTRY[fighters[0]].hurtboxRadius;
  const targetRadius = CHARACTER_REGISTRY[fighters[1]].hurtboxRadius;
  let state = engine.state;
  const initial = { left: { ...state.players.left }, right: { ...state.players.right } };
  function place(id, px, py, direction) {
    engine.forcePosition(id, px, py);
    state.players[id] = { ...initial[id], x: px, y: py, vx: 0, vy: 0, facing: direction,
      isGrounded: true, state: PlayerStateEnum.IDLE, stateFrame: 0, isInvincible: false,
      invincibilityFrames: 0, artCue: null, artCueFrame: 0, hitPlayerIds: new Set() };
  }
  const placeTarget = () => place('right', x + offset, perch.y - targetRadius, -facing);
  const reset = () => {
    placeTarget();
    place('left', x, stage.mainPlatform.y - radius, facing);
  };
  reset();
  const hits = [];
  let jabAt = 0, interrupted = false, stockLost = false, ready = 0;
  const expectedHits = scenario === 'repeat' ? 3 : 1;
  const limit = HZ * 10;
  let elapsed = 0;
  while (elapsed < limit && hits.length < expectedHits) {
    const actor = state.players.left;
    if (scenario === 'jab' && !jabAt && actor.state === PlayerStateEnum.JUMPSQUAT) {
      // Let the challenger land before Jab. Its real startup overlaps the CPU's ascent.
      place('right', actor.x + 45 * facing, stage.mainPlatform.y - targetRadius, -facing);
      jabAt = state.tick + 1;
    }
    if (scenario === 'respawn' && !stockLost && !actor.isGrounded) {
      engine.forcePosition('left', actor.x, stage.blastBottom + 50);
      stockLost = true;
    }
    cpu.observe(state);
    const jab = jabAt && state.tick === jabAt ? { playerId: 'right', tick: state.tick, seq: state.tick,
      held: INPUT_BITS.ATTACK, pressed: INPUT_BITS.ATTACK, released: 0 } : null;
    state = engine.tickGame(new Map([['left', cpu.pollInput()], ['right', jab]]));
    engine.clearHitEvents();
    elapsed++;
    const bot = state.players.left;
    if (!Number.isFinite(bot.x) || !Number.isFinite(bot.y)) throw Error('Nonfinite bot position');
    if (scenario === 'jab' && !interrupted && bot.percent > 0 && bot.hitstunFramesRemaining > 0) {
      interrupted = true;
      placeTarget();
    }
    if (stockLost && !ready && bot.stocks === initial.left.stocks - 1 && !bot.respawnTimer) ready = elapsed;
    if (state.players.right.percent > 0) {
      hits.push(elapsed);
      if (hits.length < expectedHits) {
        reset();
        elapsed = 0;
      }
    }
  }
  const ok = hits.length === expectedHits && (scenario !== 'jab' || interrupted) &&
    (scenario !== 'respawn' || ready > 0) && state.players.left.stocks === initial.left.stocks - Number(stockLost);
  return { stageId, fighter: fighters[0], difficulty, seed, facing, seat, scenario, hits, ok,
    ...(scenario === 'jab' ? { jabAt, interrupted } : {}), ...(stockLost ? { ready } : {}) };
}

const probes = [], duels = [];
for (const difficulty of difficulties) {
  for (const [i,fighter] of roster.entries()) {
    for (const [j,stageId] of stages.entries()) {
      for (const setup of ['overlap','targetBelow','targetAbove']) {
        probes.push(run({stageId, fighters:[fighter,'all-rounder'], difficulty, setup, seed:1337, seconds:10}));
      }
    }
    for (const [j,other] of roster.entries()) {
      if (i === j) continue;
      duels.push(run({stageId:stages[(i+j)%stages.length], fighters:[fighter,other], difficulty, setup:'duel', seed:1337, seconds:30}));
    }
  }
}
const counts = (a,key) => Object.fromEntries([...new Set(a.map(x=>x[key]))].map(k=>[k,a.filter(x=>x[key]===k).length]));
const misses = probes.filter(x=>!x.damageTaken[1]);
const quiet = duels.filter(x=>x.maxQuiet>=10*HZ);
// Freeze the original adverse cases. A fix that clears all current misses
// must still exercise the same facings, difficulty tiers and seeds.
const baseline = require('../../docs/assets/reviews/game-audit-2026-12-18.json').cpu.firstMisses;
function cases(seeds) {
  return baseline.flatMap(m => seeds.flatMap(seed => [1, -1].map(facing => ({ ...m, seed, facing }))));
}
const original = cases([1337, 17, 211]);
const followup = original.map(m => run({ ...m, setup: 'targetAbove', seconds: 30 }));
const late = followup.filter(a => !a.damageTaken[1] || a.firstDamage > 10 * HZ);
// Probe the usual CPU seed and elevated-target priority for each additional seat.
// Each trial still isolates a single pursuer and one target.
const seats = cases([1001, 2001, 3001]).map(m => ({ ...m, seat: Math.floor(m.seed / 1000) }));
const challenges = [...original, ...seats].flatMap(m =>
  ['repeat', 'offsetLeft', 'offsetRight', 'jab', 'respawn'].map(scenario => challenge(m, scenario)));
const challengeMisses = challenges.filter(c => !c.ok);
const result = {
  method:'60 Hz. Real local CPU controllers, seed 1337 + seat. First hit within 600 ticks against idle All-Rounder at the top platform center line. Duels are 1800-tick samples or until result, one stage per pair mirrored by slot. Quiet means no damage increase or stock change for 600 ticks. First hits beyond 600 ticks fail even on the 30 s follow-up. Challenges include three consecutive climbs, two offsets, a Jab and a stock loss. Each attempt has a separate 600-tick limit.',
  counts:{probes:probes.length, missed:misses.length, bySetup:counts(misses,'setup'), byFighter:counts(misses.map(p=>({fighter:p.fighters[0]})),'fighter'),byStage:counts(misses,'stageId'),byDifficulty:counts(misses,'difficulty'), duels:duels.length,quiet:quiet.length,noDamage:duels.filter(d=>!d.firstDamage).length,finished:duels.filter(d=>d.finished).length},
  followupCount:followup.length, stillMissed:followup.filter(a=>!a.damageTaken[1]).length,
  lateCount: late.length, challengeCount: challenges.length, challengeMisses: challengeMisses.length,
  probes,duels,followup,challenges
};
console.log(JSON.stringify(result));

if (process.argv.includes('--strict') && (
  probes.length !== 900 || followup.length !== 126 || duels.length !== 270 || challenges.length !== 1260 ||
  misses.length || late.length || quiet.length || result.counts.noDamage || challengeMisses.length
)) {
  console.error('CPU check failed. Inspect counts, followup and challenges in the JSON report.');
  process.exitCode = 1;
}
