// R3.1 • From the checkout root after building shared and engine.
// node scripts/bench/fighter-identity.cjs [--menu] [--out path.json]
// --inside runs just the R3.4 moving-target probes and writes to stdout.
// --menu requires --out and also needs the built client/server and Playwright Chrome. Loopback only.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');
const load = require('node:module').createRequire(process.cwd() + '/apps/client/package.json');
const { GameEngine } = load('@smash/engine/simulation');
const { getMoveDataForCharacter: move, getActiveHitboxWorldPos, getDamageHurtbox } = load('@smash/engine');
const { MoveId, INPUT_BITS: B, CHARACTER_REGISTRY: stats, STAGE_LAYOUTS } = load('@smash/shared');
const { isPunishWindow } = require('../../packages/engine/dist/ai/sensors.js');
const roster = Object.keys(stats), base = 'all-rounder', ids = Object.values(MoveId);
const stage = STAGE_LAYOUTS.stage1, center = stage.width / 2, floor = stage.mainPlatform.y;
const toward = face => face === 1 ? B.RIGHT : B.LEFT;
const round = n => Math.round(n * 100) / 100;

function fight(id, face, gap, percent = 0, target = base, bx = center) {
  const engine = new GameEngine({stageId:stage.id, playerIds:['a','b'], characterIds:{a:id,b:target}});
  const {a,b} = engine.state.players;
  for (const p of [a,b]) Object.assign(p, {
    x:p === b ? bx : bx - gap * face, y:floor - stats[p.characterId].hurtboxRadius,
    vx:0, vy:0, facing:p === a ? face : -face, isGrounded:true, state:'IDLE', stateFrame:0,
    isInvincible:false, invincibilityFrames:0, artCue:null, artCueFrame:0, percent:p === b ? percent : 0,
  });
  const last = {a:0,b:0};
  function input(playerId, held) {
    const tick = engine.getCurrentTick(), prev = last[playerId];
    last[playerId] = held;
    return {playerId,tick,seq:tick+1,held,pressed:held & ~prev,released:prev & ~held};
  }
  function tick(attack = 0, defend = 0) {
    return engine.tickGame(new Map([['a',input('a',attack)],['b',input('b',defend)]])).players;
  }
  return {a,b,tick};
}

const pulses = {
  JAB: () => B.ATTACK,
  FORWARD_TILT: face => B.ATTACK | toward(face),
  DOWN_TILT: () => B.ATTACK | B.DOWN,
  GRAB: () => B.GRAB,
  FORWARD_SMASH: face => B.SHIELD | B.ATTACK | toward(face),
  NEUTRAL_SPECIAL: () => B.SPECIAL,
  SIDE_SPECIAL: face => B.SPECIAL | toward(face),
};

// Separate the data record, the whiff timeline and actual contact on a standing body.
function ground(id, face, key) {
  const pulse = pulses[key](face);
  const {tick} = fight(id,face,160);
  let idle, extent = 0;
  const active = [], cpuDuringHit = [], cpuMissedRecovery = [];
  for (let t=1; t<=100; t++) {
    const {a,b} = tick(t === 1 ? pulse : 0);
    if (t === 1) assert.equal(a.currentMoveId,key);
    assert(!b.percent && !a.isGrabbing);
    // Compare the same post-tick player state the bot will see next tick.
    if (a.activeHitbox && isPunishWindow(a)) cpuDuringHit.push(t);
    if (!a.activeHitbox && active.length && a.currentMoveId === key && !isPunishWindow(a)) cpuMissedRecovery.push(t);
    if (a.activeHitbox) {
      active.push(t);
      const circle = getActiveHitboxWorldPos(a,a.activeHitbox);
      extent = Math.max(extent,(circle.x - a.x) * face + circle.radius);
    }
    if (a.state === 'IDLE') { idle = t; break; }
  }
  assert(idle && active.length, id + ' ' + key);
  const ranges = [];
  for (let gap=0; gap<=110; gap++) {
    const probe = fight(id,face,gap);
    for (let t=1; t<=active.at(-1); t++) {
      const {a,b} = probe.tick(t === 1 ? pulse : 0);
      if (b.percent > 0 || a.isGrabbing) {
        assert(active.includes(t));
        const last = ranges.at(-1);
        if (last && last[1] === gap-1) last[1] = gap;
        else ranges.push([gap,gap]);
        break;
      }
    }
  }
  assert(ranges.length && ranges.at(-1)[1] < 110);
  const data = move(id,key);
  const declared = [data.startupFrames,data.activeFrames,data.recoveryFrames];
  const result = {declared,active,idle,extent:round(extent),ranges,cpuDuringHit,cpuMissedRecovery};
  if (key === 'FORWARD_TILT' || key === 'GRAB') {
    // Start one unit beyond maximum range. Walk in for 0..7 ticks after
    // the last live hitbox, then press toward + Attack. Record actual move.
    result.punish = null;
    for (let steps=0; steps<=7 && !result.punish; steps++) {
      const probe = fight(id,face,ranges.at(-1)[1]+1);
      for (let t=1; t<idle; t++) {
        const delay = t-active.at(-1)-1;
        const response = delay < 0 || delay > steps ? 0 :
          delay === steps ? pulses.FORWARD_TILT(-face) : toward(-face);
        const {a,b} = probe.tick(t === 1 ? pulse : 0,response);
        assert(!b.percent && !a.isGrabbing);
        if (a.percent > 0) {
          result.punish = {steps,key:b.currentMoveId,t};
          break;
        }
      }
    }
  }
  // Retest the midpoint of any inside miss with an immediate jab after the whiff.
  if (ranges.length > 1 || ranges[0][0] > 0) {
    const end = ranges.at(-1)[0] - 1;
    const start = ranges.length > 1 ? ranges[0][1]+1 : 0;
    const gap = Math.floor((start+end)/2), probe = fight(id,face,gap);
    for (let t=1; t<idle; t++) {
      const {a,b} = probe.tick(t === 1 ? pulse : 0,t === active.at(-1)+1 ? B.ATTACK : 0);
      assert(!b.percent);
      if (a.percent > 0) {
        result.insidePunish = {gap,key:b.currentMoveId,t};
        break;
      }
    }
  }
  return result;
}

function mobility(id,face) {
  const jump = fight(id,face,125);
  const start = jump.a.y;
  let jumpRise = 0;
  for (let t=1; t<=90; t++) {
    const {a} = jump.tick(B.JUMP);
    jumpRise = Math.max(jumpRise,start-a.y);
    if (a.vy > 0) break;
  }
  assert(jumpRise > 0);
  const {a:initial,tick} = fight(id,face,125);
  const edge = stage.mainPlatform.x + (face === 1 ? 0 : stage.mainPlatform.width);
  Object.assign(initial,{x:edge-face*110,y:floor+120,isGrounded:false,state:'AIRBORNE'});
  let rise = 0, helpless;
  for (let t=1; t<=100; t++) {
    const {a} = tick(t === 1 ? B.UP | B.SPECIAL : toward(face));
    if (t === 1) assert.equal(a.currentMoveId,'UP_SPECIAL');
    if (a.state === 'HELPLESS') helpless ??= t;
    assert.equal(a.stocks,3);
    rise = Math.max(rise,floor+120-a.y);
    if (a.state === 'LEDGE_HANG') {
      assert(helpless);
      return {jumpRise:round(jumpRise),specialRise:round(rise),helpless,hang:t};
    }
  }
  throw Error('Failed recovery ' + id);
}

// Avoid touching platforms or the floor during the aerial whiff.
function whiff(id,face,key) {
  const {a:initial,tick} = fight(id,face,160);
  const dash = key === 'DASH_ATTACK';
  if (dash) Object.assign(initial,{state:'DASH',vx:face*5});
  else Object.assign(initial,{y:160,state:'AIRBORNE',isGrounded:false,vy:-6});
  const active = [];
  for (let t=1; t<=60; t++) {
    const dir = key === 'UP_AIR' ? B.UP : toward(face);
    const {a} = tick(t === 1 ? B.ATTACK | dir : 0);
    if (t === 1) assert.equal(a.currentMoveId,key);
    if (a.activeHitbox) active.push(t);
    if (a.state === (dash ? 'IDLE' : 'AIRBORNE')) {
      assert(active.length);
      return {active,exit:t};
    }
  }
  throw Error('Unexpected whiff ' + id + ' ' + key);
}

// First sampled stock loss. A coarse route comparison with no DI or recovery.
function route(id,face,key,offset,target=base) {
  const grab = key.endsWith('_THROW');
  const bx = center + offset * face;
  const sample = {anyLoss:null,blast:null};
  for (let percent=0; percent<=240; percent+=10) {
    const {tick} = fight(id,face,32,percent,target,bx);
    let connected = false;
    for (let t=1; t<=160; t++) {
      let held = 0;
      if (t === 1) held = grab ? B.GRAB : pulses[key](face);
      if (grab && t === 14) held = key === 'DOWN_THROW' ? B.DOWN : toward(key === 'BACK_THROW' ? -face : face);
      const {a,b} = tick(held);
      if (t === (grab ? 14 : 1)) assert.equal(a.currentMoveId,key);
      if (b.percent > percent && !connected) {
        connected = true;
        if (!percent) Object.assign(sample,{hit:t,damage:round(b.percent)});
      }
      if (b.stocks < 3) {
        assert(connected);
        const {x,y} = b.koVisual;
        const boundary = x < stage.blastLeft || x > stage.blastRight ? 'side' :
          y < stage.blastTop ? 'top' : 'bottom';
        if (boundary === 'bottom') assert(y >= stage.blastBottom);
        sample.anyLoss ??= {percent,t,boundary};
        if (boundary !== 'bottom') return {...sample,blast:{percent,t,boundary}};
        break;
      }
    }
    assert(connected,id + ' ' + key + ' missed at ' + percent);
  }
  return sample;
}

function sample(id,face) {
  return {
    ground:Object.fromEntries(Object.keys(pulses).map(key => [key,ground(id,face,key)])),
    whiffs:Object.fromEntries(['DASH_ATTACK','FORWARD_AIR','UP_AIR'].map(key => [key,whiff(id,face,key)])),
    recovery:mobility(id,face),
    routes:{
      center:route(id,face,'FORWARD_SMASH',0), edge:route(id,face,'FORWARD_SMASH',360),
      side:route(id,face,'SIDE_SPECIAL',360), forward:route(id,face,'FORWARD_THROW',360),
      back:route(id,face,'BACK_THROW',-360), down:route(id,face,'DOWN_THROW',360),
      incoming:route(base,face,'FORWARD_SMASH',0,id),
    },
  };
}

function audit(id) {
  const different = ids.filter(key => !isDeepStrictEqual(move(id,key),move(base,key)));
  const body = getDamageHurtbox(fight(id,1,100).a);
  const right = sample(id,1), left = sample(id,-1);
  assert.deepEqual(left,right,id + ' facing asymmetry');
  return {different,body:{radius:body.radius,height:body.bottom-body.top+2*body.radius},
    stats:stats[id],...right};
}

async function menu(fighters) {
  const {pathToFileURL} = require('node:url');
  const {chromium} = load('@playwright/test');
  const root = process.cwd();
  const origin = 'http://127.0.0.1:55493';
  Object.assign(process.env,{NODE_ENV:'production',RENDER:'false',SMASH_BACKEND_ONLY:'0',CLIENT_ORIGIN:origin});
  const {createApp} = await import(pathToFileURL(root+'/apps/server/dist/createApp.js'));
  const {httpServer,io} = createApp();
  let browser;
  try {
    await new Promise((resolve,reject) => {
      httpServer.once('error',reject);
      httpServer.listen(55493,'127.0.0.1',resolve);
    });
    browser = await chromium.launch({channel:'chrome',headless:true});
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    await page.goto(origin);
    for (const sel of ['#splash-screen','#local-play-btn','[data-count="2"]','#lps-start-btn']) await page.click(sel);
    const rows = {};
    for (const id of roster) {
      await page.click('[data-inspect-seat="0"]');
      await page.click('.fighter-option[data-id="'+id+'"]');
      const data = await page.locator('[data-comparison-values]').evaluate(table => {
        const text = selector => table.querySelector(selector).textContent.trim();
        const tr = Array.from(table.querySelectorAll('tbody tr'));
        return {
          name:text('thead th:nth-child(2)'),
          role:document.querySelector('.fighter-hero [data-role]').textContent.trim(),
          ...Object.fromEntries(tr.map(row => [
            row.querySelector('th').textContent,row.querySelector('td').textContent.trim().replace(/\s+/g,' '),
          ])),
          strength:text('.fighter-tradeoff span:first-child'),trade:text('.fighter-tradeoff span:last-child'),
        };
      });
      const tilt = move(id,'FORWARD_TILT');
      const expected = {
        Weight:String(stats[id].fighterWeight),'Run speed':stats[id].runSpeed.toFixed(2),
        'Air speed':stats[id].airSpeed.toFixed(2),
        'Forward tilt':tilt.startupFrames+'f start '+fighters[id].ground.FORWARD_TILT.extent+' reach',
      };
      rows[id] = {...data,expected,mismatches:Object.keys(expected).filter(key => data[key] !== expected[key])};
    }
    assert.equal(new Set(Object.values(rows).map(row => row.name)).size,roster.length);
    return rows;
  } finally {
    await browser?.close();
    io.close();
    httpServer.close();
  }
}

// Does a grounded target stay in front, inside the strike center and untouched
// through every live tick? Exclude exits through the back and high/low evasion.
function insideChecks() {
  const cases = [['abe-lincoln','NEUTRAL_SPECIAL'],['mr-wrong','FORWARD_TILT'],['velvet-reply','JAB']];
  const rows = [];
  for (const [id,key] of cases) for (const target of roster) for (const face of [1,-1]) {
    const data = move(id,key);
    for (const [mode,defend] of Object.entries({stand:0, inward:toward(-face), outward:toward(face), crouch:B.DOWN, guard:B.SHIELD})) {
      const misses = [];
      let touches = 0, maxStart = -1, trials = 0;
      for (let gap=0; gap<=90; gap++) {
        const {tick} = fight(id,face,gap,0,target);
        let inside = true, hit = false;
        trials++;
        for (let t=1; t<=data.startupFrames+data.hitboxPerActiveFrame.length; t++) {
          const {a,b} = tick(t === 1 ? pulses[key](face) : 0,defend);
          if (b.percent > 0 || b.shieldStunFrames > 0 || b.shieldReaction === 'hit') { hit = true; break; }
          if (t <= data.startupFrames) continue;
          assert(a.activeHitbox);
          const point = getActiveHitboxWorldPos(a,a.activeHitbox);
          const relative = (b.x-a.x)*face;
          const body = mode === 'guard' ? null : getDamageHurtbox(b);
          const yDistance = body ? Math.max(0,body.top-point.y,point.y-body.bottom) : Math.abs(point.y-b.y);
          if (relative < 0 || relative > (point.x-a.x)*face || !b.isGrounded ||
              yDistance >= (body?.radius ?? stats[target].hurtboxRadius) + 6) inside = false;
        }
        if (hit) { touches++; maxStart = gap; }
        else if (inside) misses.push(gap);
      }
      rows.push({id,key,target,face,mode,trials,touches,maxStart,misses});
    }
  }
  return rows;
}

async function main() {
  if (process.argv.includes('--inside')) {
    process.stdout.write(JSON.stringify(insideChecks()) + '\n');
    return;
  }
  const out = process.argv.indexOf('--out');
  const path = process.argv[out+1];
  if (out !== -1) {
    assert(path && !path.startsWith('--'), 'Pass a filename after --out');
    fs.mkdirSync(require('node:path').dirname(path),{recursive:true});
  } else if (process.argv.includes('--menu')) {
    throw Error('Use --out with --menu to keep server logs out of the JSON report');
  }
  const report = {stage:stage.id,facings:[1,-1],moveCount:ids.length,fighters:{}};
  report.sharedMoves = ids.filter(key => roster.every(id => isDeepStrictEqual(move(id,key),move(base,key))));
  for (const id of roster) report.fighters[id] = audit(id);
  if (process.argv.includes('--menu')) report.menu = await menu(report.fighters);
  const json = JSON.stringify(report,null,2)+'\n';
  if (out === -1) process.stdout.write(json);
  else fs.writeFileSync(path,json);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
