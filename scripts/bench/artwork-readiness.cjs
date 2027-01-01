// Run after building the client and server. No external server or production URL.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const out = path.resolve(process.env.ARTWORK_RESULTS || 'test-results-artwork');
const ids = ['zane-corvo', 'velvet-reply', 'loopy', 'hulk-hoagie'];
const first = /\/atlas-zane-corvo-live-0[^/]*\.webp$/;
const later = /\/atlas-zane-corvo-live-1[^/]*\.webp$/;
const manifest = /\/fighter-art-pack-04-v1\/production\/manifest.json$/;
const rows = [];
let url;
let browser;

async function newPage(context, constrained = false) {
  const page = await context.newPage();
  page.setDefaultTimeout(45_000);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  const atlasRequests = new Set();
  const revalidated = new Set();
  cdp.on('Network.requestWillBeSent', ({ requestId, request }) => {
    if (request.url.includes('/atlas-')) atlasRequests.add(requestId);
  });
  // Express serves max-age=0. Chrome reports a synthesized 200 and a nonzero
  // header transfer in Resource Timing even when the wire response was 304.
  cdp.on('Network.responseReceivedExtraInfo', ({ requestId, statusCode }) => {
    if (statusCode === 304 && atlasRequests.has(requestId)) revalidated.add(requestId);
  });
  await cdp.send('Network.setBlockedURLs', { urls: ['https://*', 'wss://*'] });
  if (constrained) await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 40, downloadThroughput: 1_000_000, uploadThroughput: 500_000,
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (/\[(artwork|arena)\]/.test(msg.text())) console.log(msg.text().split('\n')[0]);
  });
  await page.addInitScript(() => {
    window.plays = [];
    window.counts = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.loop && this.src.includes('/audio/stage')) window.plays.push(this.src);
      return play.call(this);
    };
    new MutationObserver(() => {
      const text = document.querySelector('.match-intro-count')?.textContent;
      if (text && /^(3|2|1|GO!)$/.test(text) && window.counts.at(-1) !== text) window.counts.push(text);
    }).observe(document, { childList: true, subtree: true });
  });
  return { page, errors, revalidated };
}

async function select(page, lineup) {
  for (const [i, id] of lineup.entries()) {
    await page.click('[data-inspect-seat="' + i + '"]');
    await page.click('.fighter-option[data-id="' + id + '"]');
  }
  await page.click('[data-ready-slot="0"]');
  await page.click('[data-stage-idx="0"]');
}

async function checkBlocked(page) {
  const report = await page.evaluate(() => ({
    snapshot: !!window.__smashDebug.getSnapshot(), music: window.plays.length, countdown: window.counts,
  }));
  assert.deepEqual(report, { snapshot: false, music: 0, countdown: [] });
}

async function live(page, lineup, dojo = false) {
  await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match'
    || !!document.querySelector('#artwork-error'));
  assert.equal(await page.locator('#artwork-error').count(), 0, 'Unexpected artwork failure');
  const result = await page.evaluate(() => {
    const atlas = performance.getEntriesByType('resource').filter(x => x.name.includes('/atlas-'));
    return {
      fighters: Object.values(window.__smashDebug.getSnapshot().players).sort((a,b) => a.slotIndex - b.slotIndex).map(p => p.characterId),
      music: window.plays.length, countdown: window.counts, atlasRequests: atlas.length,
      cached: atlas.filter(x => x.transferSize === 0 && x.decodedBodySize > 0).length,
    };
  });
  assert.deepEqual(result.fighters, lineup);
  assert.equal(result.music, 1);
  assert.deepEqual(result.countdown, dojo ? [] : ['3','2','1','GO!']);
  return result;
}

async function run(name, fn) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) return;
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    await fn(context);
    console.log('PASS', name);
  } catch (error) {
    for (const [i, p] of context.pages().entries()) {
      await p.screenshot({ path: path.join(out, name + '-failed-' + i + '.png') }).catch(() => {});
    }
    console.error('FAIL', name, error);
    rows.push({ name, error: String(error) });
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(rows, null, 2));
    await context.close();
  }
}

async function local(context, name, count, fault, options = {}) {
  const lineup = ids.slice(0, count);
  const { page, errors, revalidated } = await newPage(context, options.slow);
  let attempts = 0, healthyPage = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  page.on('request', r => { if (/atlas-velvet-reply-live-0/.test(r.url())) ++healthyPage; });
  if (fault) await page.route(fault, async route => {
    ++attempts;
    if (attempts > 1 && !options.background) return route.continue();
    if (options.change) { await gate; return route.abort(); }
    if (options.badAttack && attempts === 1) {
      const response = await route.fetch();
      const json = await response.json();
      json.characters['zane-corvo'].clips.jab.frames[2].rect[0] = 100_000;
      return route.fulfill({ response, json });
    }
    return route.abort('connectionreset');
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.click('#splash-screen');
  let started;
  if (options.dojo) {
    await page.evaluate(([fighter, dummy]) => localStorage.setItem('eth:dojo:setup:v1',
      JSON.stringify({ fighter, dummy, stageId:'stage1' })), lineup);
    await page.click('#practice-btn');
    started = Date.now();
    await page.click('#practice-free');
  } else {
    await page.click('#local-play-btn');
    await page.click('[data-count="' + count + '"]');
    await page.click('#lps-start-btn');
    started = Date.now();
    await select(page, lineup);
  }
  let alertMs;
  if (options.change) {
    await page.click('#artwork-back');
    await checkBlocked(page);
    lineup[0] = 'swift';
    await select(page, lineup);
    release();
  } else if (fault) {
    await page.waitForSelector('#artwork-retry', { timeout: 12_000 });
    alertMs = Date.now() - started;
    assert.ok(attempts > 0);
    assert.match(await page.innerText('#artwork-error'), /artwork could not load/i);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'artwork-retry');
    if (name === 'first') {
      await page.screenshot({ path: path.join(out, 'blocked.png') });
      await page.waitForTimeout(4300);
    }
    await checkBlocked(page);
    if (options.background) await page.unroute(fault);
    await page.keyboard.press('Enter');
  }
  const result = await live(page, lineup, options.dojo);
  if (fault && !options.change && !options.background) assert.equal(attempts, 2);
  if (!options.badAttack) assert.equal(healthyPage, 1);
  assert.deepEqual(errors, []);
  result.revalidated = revalidated.size;
  if (name.startsWith('warm')) {
    console.log('Warm atlas reuse', name, result);
    assert.ok(result.atlasRequests > 0);
    assert.equal(result.cached + result.revalidated, result.atlasRequests);
  }
  rows.push({ name, attempts, healthyPage, alertMs, ...result });
  if (fault) await page.screenshot({ path: path.join(out, name + '-live.png') });
  await page.close();
}

async function main() {
  process.env.NODE_ENV = 'production';
  delete process.env.RENDER;
  delete process.env.SMASH_BACKEND_ONLY;
  fs.mkdirSync(out, { recursive: true });
  const { createApp } = await import('../../apps/server/dist/createApp.js');
  const { httpServer, io } = createApp();
  try {
    await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
    url = 'http://127.0.0.1:' + httpServer.address().port;
    browser = await chromium.launch({ headless: true, channel: process.env.ARTWORK_BROWSER || 'chrome' });
    for (const [name, count, fault, options] of [
      ['first', 2, first], ['later', 4, later], ['dojo', 2, later, { dojo: true }],
      ['attack', 2, manifest, { badAttack: true }], ['platform', 4, /\/platform-art\/stage1-main.webp$/],
      ['background', 2, /\/backgrounds\/stage1.webp$/, { background: true }],
      ['change', 2, first, { change: true }],
      ['slow2', 2, first, { slow: true }], ['slow4', 4, later, { slow: true }],
    ]) await run(name, context => local(context, name, count, fault, options));
    for (const count of [2,4]) await run('cache' + count, async context => {
      await local(context, 'cold' + count, count);
      await local(context, 'warm' + count, count);
    });
  } finally {
    await browser?.close();
    io.close();
    httpServer.close();
  }
}
main().then(() => process.exit(process.exitCode || 0)).catch(error => { console.error(error); process.exit(1); });
