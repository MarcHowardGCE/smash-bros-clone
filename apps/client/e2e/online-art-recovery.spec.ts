import { expect, test, type Page } from '@playwright/test';

async function confirmFighter(page: Page, id: string) {
  await page.locator(`.network-fighter-option[data-id="${id}"]`).click();
  await page.locator('#network-charselect-confirm-btn').click();
}

async function openSelection(host: Page, guest: Page, origin: string) {
  await host.goto(origin);
  await host.locator('#splash-screen').click();
  await host.locator('#online-play-btn').click();
  await host.locator('#create-btn').click();
  await host.waitForURL(/room=/);
  await guest.goto(host.url());
  await guest.locator('#splash-screen').click();
  await expect(host.locator('#player-list > div')).toHaveCount(2);
  for (const page of [host, guest]) await page.locator('#ready-btn').click();
}

const abeIdleAtlas = /\/production\/atlas-abe-lincoln-live-0(?:-q\d+)?\.(png|webp)$/;
const selectStage = (host: Page) => host.locator('[data-stage-idx="0"]').click();
const waitForLive = (page: Page) => page.waitForFunction(
  () => window.__smashDebug?.getSnapshot()?.matchPhase === 'match',
);

test('live refresh restores the fighter before a pending atlas and then attaches its art', async ({ page: host, browser, baseURL }, info) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: info.project.use.deviceScaleFactor });
  test.setTimeout(90_000);
  const guest = await context.newPage();
  let releaseAtlas!: () => void;
  const atlasGate = new Promise<void>(resolve => { releaseAtlas = resolve; });
  try {
    await openSelection(host, guest, baseURL!);
    await confirmFighter(host, 'abe-lincoln');
    await confirmFighter(guest, 'swift');
    await selectStage(host);
    await Promise.all([waitForLive(host), waitForLive(guest)]);
    const slot = await guest.evaluate(() =>
      Object.values(window.__smashDebug.getSnapshot().players).find(player => player.characterId === 'swift')?.slotIndex,
    );
    expect(slot).toBe(1);

    let requested = false;
    await guest.route(abeIdleAtlas, async route => {
      requested = true;
      await atlasGate;
      await route.continue();
    });
    await guest.reload({ waitUntil: 'domcontentloaded' });
    await waitForLive(guest);
    await expect.poll(() => requested).toBe(true);
    await expect.poll(() => guest.evaluate(() =>
      Object.values(window.__smashDebug.getSnapshot().players).find(player => player.characterId === 'swift')?.slotIndex,
    )).toBe(slot);
    await expect(guest.locator('#artwork-back')).toBeVisible();
    expect(await guest.evaluate(() => window.__smashDebug.getArtState().players)).toEqual([]);
    releaseAtlas();
    await expect.poll(() => guest.evaluate(() =>
      window.__smashDebug.getArtState().players.filter(player => player.bodyVisible).length,
    )).toBe(2);
  } finally {
    releaseAtlas();
    await context.close();
  }
});

test('an interrupted fighter atlas can be retried with the same lineup', async ({ page: host, browser, baseURL }, info) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: info.project.use.deviceScaleFactor });
  test.setTimeout(90_000);
  const guest = await context.newPage();
  let releaseOtherPage!: () => void;
  const otherPageGate = new Promise<void>(resolve => { releaseOtherPage = resolve; });
  try {
    await openSelection(host, guest, baseURL!);
    let interrupted = false;
    await guest.route(abeIdleAtlas, async route => {
      if (interrupted) {
        await route.continue();
        return;
      }
      interrupted = true;
      await route.abort('connectionreset');
    });
    let otherPageRequested = false;
    await guest.route(/\/production\/atlas-abe-lincoln-live-1(?:-q\d+)?\.(png|webp)$/, async route => {
      otherPageRequested = true;
      await otherPageGate;
      await route.continue();
    });
    await confirmFighter(host, 'abe-lincoln');
    await confirmFighter(guest, 'swift');
    await selectStage(host);
    await expect(guest.locator('#network-charselect-error')).toHaveText(/Fighter artwork could not load/, { timeout: 5000 });
    await expect.poll(() => otherPageRequested).toBe(true);
    await expect(host.locator('#guest-world-status')).toHaveText(/1 \/ 2 ready/);

    const retried = guest.waitForResponse(response => abeIdleAtlas.test(response.url()) && response.ok());
    await guest.locator('#online-change-fighter').click();
    await confirmFighter(guest, 'swift');
    await selectStage(host);
    await retried;
    releaseOtherPage();
    await Promise.all([waitForLive(host), waitForLive(guest)]);
  } finally {
    releaseOtherPage();
    await context.close();
  }
});

test('reloading a prepared seat revokes its readiness until a successful direct retry', async ({ page: host, browser, baseURL }) => {
  test.setTimeout(90_000);
  const guest = await browser.newPage();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  try {
    await openSelection(host, guest, baseURL!);
    await host.route(abeIdleAtlas, async route => { await pending; await route.continue(); });
    await confirmFighter(host, 'abe-lincoln');
    await confirmFighter(guest, 'swift');
    await selectStage(host);
    await expect(host.locator('#guest-world-status')).toHaveText(/1 \/ 2 ready/, { timeout: 15_000 });
    await guest.route(abeIdleAtlas, route => route.abort('connectionreset'), { times: 1 });
    await guest.reload({ waitUntil: 'domcontentloaded' });
    await expect(guest.locator('#artwork-retry')).toBeVisible({ timeout: 15_000 });
    await expect(host.locator('#guest-world-status')).toHaveText(/0 \/ 2 ready/);
    release();
    await expect(host.locator('#guest-world-status')).toHaveText(/1 \/ 2 ready/, { timeout: 15_000 });
    await expect(guest.locator('#artwork-retry')).toBeFocused();
    for (const page of [host, guest]) {
      await expect(page.locator('.match-intro')).toHaveCount(0);
      expect(await page.evaluate(() => window.__smashDebug.getArtState().players)).toEqual([]);
    }
    await guest.locator('#artwork-retry').click();
    await Promise.all([waitForLive(host), waitForLive(guest)]);
    for (const page of [host, guest]) {
      await expect.poll(() => page.evaluate(() => window.__smashDebug.getArtState().players
        .filter(p => p.bodyVisible).map(p => p.character).sort())).toEqual(['abe-lincoln', 'swift']);
    }
    // A second refresh during the fight keeps the server seat, but no polygon
    // renderer can be exposed while the replacement browser lacks its atlas.
    await guest.route(abeIdleAtlas, route => route.abort('connectionreset'), { times: 1 });
    await guest.reload({ waitUntil: 'domcontentloaded' });
    await waitForLive(guest);
    await expect(guest.locator('#artwork-retry')).toBeVisible();
    expect(await guest.evaluate(() => window.__smashDebug.getArtState().players)).toEqual([]);
    await guest.locator('#artwork-retry').click();
    await expect.poll(() => guest.evaluate(() => window.__smashDebug.getArtState().players
      .filter(p => p.bodyVisible).map(p => p.character).sort())).toEqual(['abe-lincoln', 'swift']);
  } finally {
    release();
    await guest.close();
  }
});

test('four-client room waits for the last guest to retry the exact lineup', async ({ browser, baseURL }) => {
  test.setTimeout(100_000);
  const lineup = ['zane-corvo', 'velvet-reply', 'hulk-hoagie', 'loopy'];
  const pages = await Promise.all(lineup.map(() => browser.newPage()));
  const host = pages[0]!, guest = pages[3]!;
  try {
    await host.goto(baseURL!);
    await host.click('#splash-screen');
    await host.click('#online-play-btn');
    await host.click('#create-btn');
    await host.waitForURL(/room=/);
    for (let i = 1; i < pages.length; i++) {
      const page = pages[i]!;
      await page.goto(host.url());
      await page.click('#splash-screen');
      await expect(host.locator('#player-list > div')).toHaveCount(i + 1);
    }
    for (const page of pages) await page.click('#ready-btn');
    let requests = 0;
    await guest.route(/atlas-zane-corvo-live-1[^/]*[.](webp|png)$/, route =>
      ++requests === 1 ? route.abort('connectionreset') : route.continue());
    await Promise.all(pages.map((page, seat) => confirmFighter(page, lineup[seat]!)));
    await selectStage(host);
    await expect(guest.locator('#artwork-retry')).toBeVisible({ timeout: 15_000 });
    await expect(host.locator('#guest-world-status')).toHaveText(/3 \/ 4 ready/, { timeout: 20_000 });
    for (const page of pages) {
      await expect(page.locator('.match-intro')).toHaveCount(0);
      expect(await page.evaluate(() => window.__smashDebug.getArtState().players)).toEqual([]);
    }
    expect(requests).toBe(1);
    await guest.click('#artwork-retry');
    await Promise.all(pages.map(waitForLive));
    expect(requests).toBe(2);
    for (const page of pages) {
      await expect.poll(() => page.evaluate(() => window.__smashDebug.getArtState().players
        .filter(p => p.bodyVisible).sort((a, b) => a.slot - b.slot).map(p => p.character))).toEqual(lineup);
    }
  } finally {
    await Promise.all(pages.map(page => page.close()));
  }
});
