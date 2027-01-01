import { test, expect } from '@playwright/test';

const rosters = [
  ['zane-corvo', 'velvet-reply'],
  ['all-rounder', 'abe-lincoln', 'swift', 'moonshine'],
  ['mr-wrong', 'loopy', 'mrs-tasselbottom', 'hulk-hoagie'],
];

for (const lineup of rosters) {
  test('interrupted page blocks every body until retry for ' + lineup.join(', '), async ({ page }) => {
    test.setTimeout(60_000);
    const target = new RegExp('/atlas-' + lineup[0] + '-live-0[^/]*[.](webp|png)$');
    let requests = 0;
    await page.route(target, route => ++requests === 1 ? route.abort('connectionreset') : route.continue());
    await page.goto('/');
    await page.click('#splash-screen');
    await page.click('#local-play-btn');
    await page.click('[data-count="' + lineup.length + '"]');
    await page.click('#lps-start-btn');
    for (const [seat, fighter] of lineup.entries()) {
      await page.click('[data-inspect-seat="' + seat + '"]');
      await page.click('.fighter-option[data-id="' + fighter + '"]');
    }
    await page.click('[data-ready-slot="0"]');
    await page.click('[data-stage-idx="0"]');
    await expect(page.locator('#artwork-retry')).toBeFocused({ timeout: 10_000 });
    expect(await page.evaluate(() => window.__smashDebug.getSnapshot())).toBeNull();
    expect(await page.evaluate(() => window.__smashDebug.getArtState().players)).toEqual([]);
    expect(requests).toBe(1);
    await page.click('#artwork-retry');
    await page.waitForFunction(() => window.__smashDebug.getArtState().players.length > 0);
    const samples = await page.evaluate(async () => {
      const samples: string[][] = [];
      for (let i = 0; i < 30; i++) {
        const players = window.__smashDebug.getArtState().players;
        samples.push(players.filter(player => player.bodyVisible && player.clip)
          .sort((a, b) => a.slot - b.slot).map(player => player.character));
        await new Promise(requestAnimationFrame);
      }
      return samples;
    });
    expect(requests).toBe(2);
    for (const bodies of samples) expect(bodies).toEqual(lineup);
  });
}

test('explicit legacy selection still starts with the original three choices and no full-body requests', async ({ page }) => {
  let atlases = 0;
  page.on('request', request => { if (request.url().includes('/atlas-')) atlases++; });
  await page.goto('/?renderer=legacy');
  await page.click('#splash-screen');
  await page.click('#local-play-btn');
  await page.click('[data-count="2"]');
  await page.click('#lps-start-btn');
  await expect(page.locator('.fighter-option')).toHaveCount(3);
  await page.click('[data-ready-slot="0"]');
  await page.click('[data-stage-idx="0"]');
  await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match');
  expect(atlases).toBe(0);
});
