// R3.4. Build shared and engine first. No browser, server or remote connection.
// node scripts/bench/full-stock.cjs test-results-stock [--trace matchId]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const client = path.join(process.cwd(), 'apps/client/package.json');
const load = require('node:module').createRequire(client);
const { GameEngine } = load('@smash/engine/simulation');
const { CHARACTER_REGISTRY, BOT_DIFFICULTY_PRESETS, MATCH_CONFIG, STAGE_LAYOUTS } = load('@smash/shared');
const roster = Object.keys(CHARACTER_REGISTRY);
const stages = Object.keys(STAGE_LAYOUTS);
const levels = Object.keys(BOT_DIFFICULTY_PRESETS);
const limit = 60 * 60 * 10;
const count = (map, name) => { map[name] = (map[name] || 0) + 1; };

function schedule() {
  assert.equal(roster.length, 10);
  assert.equal(stages.length, 10);
  assert.deepEqual([...levels].sort(), ['easy','hard','medium']);
  assert.equal(MATCH_CONFIG.STOCKS, 3);
  const jobs = [];
  const add = (fighters, difficulty, stageId, seed) => {
    jobs.push({ id: jobs.length, fighters, difficulty, stageId, seed });
  };
  for (const difficulty of levels) for (const stageId of stages) {
    for (let i = 0; i < roster.length; i++) for (let j = i + 1; j < roster.length; j++) {
      const seed = 1 + 10007 * jobs.length;
      add([roster[i],roster[j]], difficulty, stageId, seed);
      add([roster[j],roster[i]], difficulty, stageId, seed);
    }
  }
  for (const difficulty of levels) for (const [w, stageId] of stages.entries()) {
    for (const n of [3,4]) {
      const fighters = Array.from({length:n}, (_,i) => roster[(w + 3*i + levels.indexOf(difficulty)) % roster.length]);
      add(fighters, difficulty, stageId, 1 + 10007 * jobs.length);
    }
  }
  // Isolate difficulty in groups of four. Keep the same fighters, seats,
  // world and RNG streams for each crossover, then repeat on the other side.
  for (let d=0; d<levels.length; d++) for (const higher of levels.slice(d+1)) {
    let pair = 0;
    for (let i=0; i<roster.length; i++) for (let j=i+1; j<roster.length; j++) {
      const stage = stages[pair++ % stages.length];
      const seed = 1 + 10007 * jobs.length;
      for (const fighters of [[roster[i],roster[j]],[roster[j],roster[i]]]) {
        add(fighters, [levels[d],higher], stage, seed);
        add(fighters, [higher,levels[d]], stage, seed);
      }
    }
  }
  return jobs;
}

function play({fighters, difficulty, stageId, seed, id}, AI, log) {
  const ids = fighters.map((_,i) => 'local-p' + (i+1));
  const characterIds = Object.fromEntries(ids.map((p,i) => [p, fighters[i]]));
  const engine = new GameEngine({stageId, playerIds: ids, characterIds});
  const deck = STAGE_LAYOUTS[stageId].mainPlatform;
  const bots = ids.map((playerId, i) => new AI({
    playerId, slotIndex:i, difficulty:Array.isArray(difficulty) ? difficulty[i] : difficulty, seed:seed + i*1000,
    opponentPlayerIds:ids.filter(p => p !== playerId),
  }));
  let rear = 0, overEdge = 0;
  const result = ids.map(() => ({
    damage:0, openings:0, hits:0, moves:{}, connects:{}, states:{}, recoveries:0, failed:0, losses:[],
  }));
  const tracks = ids.map(() => ({born:0, lastHit:0, lastMove:null, chain:null, off:0}));
  let last = 0, quiet = 0, at = 0, state = engine.state;
  const inputs = new Map();
  function progress(t) {
    if (t - last > quiet) { quiet = t - last; at = last; }
    last = t;
  }
  for (let t = 1; t <= limit; t++) {
    for (let i=0; i<ids.length; i++) inputs.set(ids[i], bots[i].pollInput());
    const prev = state.players;
    state = engine.tickGame(inputs);
    const hits = engine.getSnapshot(0, {}).hitEvents;
    const exits = engine.getKOEvents();
    engine.clearHitEvents();
    for (const hit of hits) {
      if (hit.contact === 'block' || hit.contact === 'parry' || hit.damage <= 0) continue;
      // In a duel nobody else can displace the pair on the release tick.
      if (ids.length === 2 && hit.moveId === 'BACK_THROW') {
        const holder = state.players[hit.attackerId], victim = state.players[hit.defenderId];
        const expected = holder.x - 50 * holder.facing;
        assert.ok(Math.abs(hit.worldX - expected) < 1e-6 && Math.abs(victim.x - expected) < 1e-6,
          'Back throw side mismatch, match ' + id + ' tick ' + t);
        rear++;
        if (expected < deck.x || expected > deck.x + deck.width) overEdge++;
      }
      const attacker = result[ids.indexOf(hit.attackerId)];
      const victim = tracks[ids.indexOf(hit.defenderId)];
      if (victim.chain !== hit.attackerId) attacker.openings++;
      victim.chain = hit.attackerId;
      victim.lastHit = t;
      victim.lastMove = hit.moveId;
      count(attacker.connects, hit.moveId);
      attacker.hits++;
      attacker.damage += hit.damage;
      progress(t);
    }
    for (let i=0; i<ids.length; i++) {
      bots[i].observe(state);
      const p = state.players[ids[i]], old = prev[ids[i]], r = result[i], q = tracks[i];
      if (!Number.isFinite(p.x + p.y + p.percent + p.stocks)) throw Error('Invalid state in ' + id);
      if (old.stocks === 0) { assert.equal(p.stocks, 0); continue; }
      if (old.stocks !== p.stocks) {
        assert.equal(p.stocks, old.stocks - 1);
        const ko = exits.find(e => e.playerId === p.id);
        assert.ok(ko, 'Missing KO in ' + id);
        r.losses.push({t, duration:t-q.born, percent:old.percent, side:ko.boundary,
          last:q.lastHit ? t-q.lastHit : null, move:q.lastMove, off:q.off ? t-q.off : null});
        if (q.off) r.failed++;
        tracks[i] = {born:t + MATCH_CONFIG.RESPAWN_DELAY_FRAMES, lastHit:0, lastMove:null, chain:null, off:0};
        progress(t);
        continue;
      }
      if (p.respawnTimer > 0) continue;
      if (p.state !== old.state) count(r.states,p.state);
      if (p.currentMoveId && (p.currentMoveId !== old.currentMoveId || p.stateFrame < old.stateFrame)) {
        count(r.moves,p.currentMoveId);
      }
      if (!p.hitstunFramesRemaining && !p.hitlagFramesRemaining) q.chain = null;
      if (q.off) {
        if (p.isGrounded || p.ledgeId != null) { r.recoveries++; q.off = 0; }
      } else if (!p.isGrounded && p.ledgeId == null && (p.x < deck.x-40 || p.x > deck.x+deck.width+40 || p.y > deck.y+60)) {
        q.off = t;
      }
    }
    if (log) log({t, hits, exits, players:ids.map(key => {
      const p = state.players[key];
      return [p.state, p.currentMoveId, Math.round(p.x), Math.round(p.y), p.facing, p.percent, p.stocks,
        p.hitstunFramesRemaining, p.hasDoubleJump, inputs.get(key)?.held || 0, p.stateFrame, p.isGrounded];
    })});
    if (state.matchPhase === 'result') break;
  }
  progress(state.tick);
  const stocks = ids.map(p => state.players[p].stocks);
  const alive = ids.filter(p => state.players[p].stocks > 0);
  const done = state.matchPhase === 'result';
  assert.equal(done, alive.length <= 1);
  assert.equal(state.winnerId, done ? (alive[0] ?? null) : null);
  return {id, fighters, difficulty, stageId, seed, done, ticks:state.tick, stocks,
    winner:ids.indexOf(state.winnerId), quiet, at, rear, overEdge, result};
}

// Reduce the row log without rounding individual observations. Damage openings
// are delimited by a change of attacker or a tick clear of hitlag and hitstun.
function summarize(rows) {
  const round = value => Math.round(value*100)/100;
  const total = values => values.reduce((a,b) => a+b, 0);
  const mean = values => round(total(values) / values.length);
  const countBy = (records, key) => {
    const result = {};
    for (const item of records) count(result, item[key]);
    return result;
  };
  const aggregate = group => {
    const runs = group.flatMap(r => r.result);
    const losses = runs.flatMap(p => p.losses);
    const recovered = total(runs.map(p => p.recoveries));
    const failed = total(runs.map(p => p.failed));
    const moves = {}, connects = {};
    for (const p of runs) for (const [map, values] of [[moves,p.moves],[connects,p.connects]]) {
      for (const [key,n] of Object.entries(values)) map[key] = (map[key] || 0) + n;
    }
    const longest = group.reduce((a,b) => a.quiet > b.quiet ? a : b);
    return {
      matches:group.length, complete:group.filter(r=>r.done).length,
      ticks:total(group.map(r=>r.ticks)), seconds:mean(group.map(r=>r.ticks/60)),
      maxQuiet:longest.quiet, quietMatch:longest.id, quietStart:longest.at,
      stalls:group.filter(r=>r.quiet>=600).map(r=>r.id),
      rearChecked:total(group.map(r=>r.rear ?? 0)), rearBeyondEdge:total(group.map(r=>r.overEdge ?? 0)),
      seatWins:countBy(group,'winner'), stockLosses:losses.length,
      untouched:losses.filter(l=>l.last===null).length, boundaries:countBy(losses,'side'),
      stockSeconds:mean(losses.map(l=>l.duration/60)), koPercent:mean(losses.map(l=>l.percent)),
      damagePerOpening:round(total(runs.map(p=>p.damage))/total(runs.map(p=>p.openings))),
      recovered, failed, recoveryPct:round(100*recovered/(recovered+failed)), moves, connects,
    };
  };
  const duels = rows.filter(r=>r.fighters.length===2 && !Array.isArray(r.difficulty));
  const records = duels.flatMap(r=>r.result.map((p,i)=>({
    ...p, fighter:r.fighters[i], opponent:r.fighters[1-i], win:r.winner===i, level:r.difficulty,
  })));
  const fighters = roster.map(fighter => {
    const runs = records.filter(p=>p.fighter===fighter);
    const losses = runs.flatMap(p=>p.losses);
    const sum = key => total(runs.map(p=>p[key]));
    const wins = runs.filter(p=>p.win).length;
    return {
      fighter, wins, played:runs.length, winPct:round(100*wins/runs.length),
      stockSeconds:mean(losses.map(l=>l.duration/60)), koPercent:mean(losses.map(l=>l.percent)),
      damagePerOpening:round(sum('damage')/sum('openings')), untouched:losses.filter(l=>!l.last).length,
      recoveryPct:round(100*sum('recoveries')/(sum('recoveries')+sum('failed'))),
      tierWins:levels.map(level=>runs.filter(p=>p.level===level && p.win).length),
    };
  });
  const pairs = [];
  for (const [i,a] of roster.entries()) for (const b of roster.slice(i+1)) {
    const games = duels.filter(r=>r.fighters.includes(a) && r.fighters.includes(b));
    const wins = id => games.filter(r=>r.fighters[r.winner]===id).length;
    const coverage = new Set(games.map(r=>[r.fighters[0],r.difficulty,r.stageId].join('/')));
    assert.equal(games.length, 2*levels.length*stages.length);
    assert.equal(coverage.size, games.length);
    pairs.push({a,b, aWins:wins(a), bWins:wins(b), draws:games.length-wins(a)-wins(b),
      meanSeconds:mean(games.map(r=>r.ticks/60))});
  }
  const crossovers = {};
  for (const row of rows.filter(r=>Array.isArray(r.difficulty))) {
    const key = [...row.difficulty].sort((a,b)=>levels.indexOf(a)-levels.indexOf(b)).join('/');
    count(crossovers[key] ??= {}, row.difficulty[row.winner] ?? 'draw');
  }
  const groups = (keys, select) => Object.fromEntries(keys.map(k=>[k,aggregate(duels.filter(r=>select(r)===k))]));
  return {
    duels:aggregate(duels), fighters, pairs,
    difficulties:groups(levels,r=>r.difficulty), stages:groups(stages,r=>r.stageId),
    three:aggregate(rows.filter(r=>r.fighters.length===3)),
    four:aggregate(rows.filter(r=>r.fighters.length===4)), crossovers,
    all:aggregate(rows),
  };
}

if (!isMainThread) {
  const { AIPlayerController } = load('tsx/cjs/api').require('./src/local/AIPlayerController.ts', client);
  const trace = workerData.trace ? [] : null;
  for (const job of workerData.jobs) parentPort.postMessage(play(job, AIPlayerController, trace && (x => trace.push(x))));
  if (trace) fs.writeFileSync(workerData.trace, JSON.stringify(trace));
} else {
  const folder = process.argv[2] || 'test-results-stock';
  fs.mkdirSync(folder, {recursive:true});
  const jobs = schedule();
  const tracing = process.argv.includes('--trace');
  const filename = path.join(folder, 'matches.jsonl');
  const report = rows => fs.writeFileSync(path.join(folder,'summary.json'), JSON.stringify(summarize(rows), null, 2)+'\n');
  if (process.argv.includes('--summarize')) {
    report(fs.readFileSync(filename,'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line)));
  } else if (tracing) {
    const id = Number(process.argv[process.argv.indexOf('--trace') + 1]);
    assert.ok(jobs[id]);
    new Worker(__filename, {workerData:{jobs:[jobs[id]], trace:path.join(folder, id+'.json')}})
      .on('message', row => console.log(JSON.stringify(row)));
  } else {
    const n = Math.min(8, require('node:os').availableParallelism());
    const rows = [];
    fs.writeFileSync(filename, '');
    for (let i=0; i<n; i++) {
      const group = jobs.filter(job => job.id % n === i);
      new Worker(__filename, {workerData:{jobs:group}}).on('message', row => {
        fs.appendFileSync(filename, JSON.stringify(row)+'\n');
        rows.push(row);
        if (rows.length % 300 === 0) console.log(rows.length, '/', jobs.length);
      });
    }
    process.on('beforeExit', () => {
      rows.sort((a,b) => a.id-b.id);
      assert.deepEqual(rows.map(r=>r.id), jobs.map(j=>j.id));
      fs.writeFileSync(filename, rows.map(r=>JSON.stringify(r)+'\n').join(''));
      report(rows);
      const stalled = rows.filter(r=>r.quiet >= 600);
      const incomplete = rows.filter(r=>!r.done);
      console.log({total:rows.length, stalled:stalled.length, incomplete:incomplete.map(r=>r.id)});
      if (incomplete.length || stalled.length) process.exitCode = 1;
    });
  }
}
