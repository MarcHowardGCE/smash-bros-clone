import { test, expect, type Page } from '@playwright/test';

async function seats(page: Page, selector: string, count: number) {
  const badges = page.locator(selector + ' .seat-badge');
  await expect(badges).toHaveCount(count);
  const slots = await badges.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-badge')).sort());
  expect(slots).toEqual(Array.from({length:count}, (_,i) => String(i)));
}

for (const count of [2, 4]) {
  test('cabinet through rematch with ' + count + ' seats', async ({page}, info) => {
    test.setTimeout(120_000);
    const width = count === 2 ? 1280 : 1920;
    await page.setViewportSize({width, height:width * 9 / 16});
    if (count === 4) await page.emulateMedia({reducedMotion:'reduce'});
    const capture = async (name: string) => {
      await page.screenshot({path:info.outputPath(name + '.jpg'),type:'jpeg',quality:92});
    };
    await page.goto('/');
    await page.click('#splash-screen');
    const home = page.locator('.home-menu');
    await expect(home).toBeVisible();
    for (const mode of [0,1,2]) {
      await expect(home).toHaveAttribute('data-mode', String(mode));
      const art = home.locator('.home-feature[data-mode="' + mode + '"] img');
      await expect(art).toHaveCount(3);
      await art.evaluateAll(images => Promise.all(images.map(img => (img as HTMLImageElement).decode())));
      await expect(home.locator('.home-feature[data-mode="' + mode + '"]')).toHaveCSS('opacity','1');
      const logo = home.locator('.home-logo');
      await expect(logo).toBeVisible();
      const box = (await logo.boundingBox())!;
      const hero = (await art.nth(1).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(hero.y);
      expect(await logo.evaluate(el => {
        const r = el.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width/2, r.y + r.height/2) === el;
      })).toBe(true);
      await capture('home-' + mode);
      if (mode === 2) break;
      await page.keyboard.press('ArrowDown');
    }
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(home).toHaveAttribute('data-mode','0');
    await page.keyboard.press('Enter');
    await page.click('[data-count="' + count + '"]');
    await seats(page, '#lps-seats', count);
    await capture('join');
    await page.locator('#lps-start-btn').press('Enter');
    await seats(page, '.fighter-seat-title', count);
    const lineup = ['zane-corvo','velvet-reply','zane-corvo','velvet-reply'].slice(0,count);
    for (const [i,id] of lineup.entries()) {
      await page.click('[data-inspect-seat="' + i + '"]');
      await page.click('.fighter-option[data-id="' + id + '"]');
    }
    await capture('select');
    await page.locator('[data-ready-slot="0"]').press('Enter');
    await page.click('[data-stage-idx="' + (count === 2 ? 0 : 9) + '"]');
    await seats(page, '.match-intro-fighter', count);
    await expect(page.locator('.match-intro h1')).toContainText(count === 2 ? 'Neighborhood' : 'Zanda');
    await expect(page.locator('.match-intro-count')).toHaveText(/[123]/);
    await capture('intro');
    await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match');
    await seats(page, '#hud-panel', count);
    await expect(page.locator('.combat-name span')).toHaveText(lineup.map(id => id === 'zane-corvo' ? 'Zane Corvo' : 'The Velvet Reply'));
    await expect(page.locator('.combat-stocks i:not(.spent)')).toHaveCount(3 * count);
    await page.locator('.combat-face img').evaluateAll(images => Promise.all(images.map(img => (img as HTMLImageElement).decode())));
    await page.waitForFunction(() => Object.values(window.__smashDebug!.getSnapshot().players).every(p => p.isGrounded));
    await capture('fight');
    if (count === 4) {
      await page.evaluate(() => {
        const debug = window.__smashDebug!;
        const players = Object.values(debug.getSnapshot().players);
        const x = players.reduce((sum,p) => sum + p.x,0) / players.length;
        for (const p of players) debug.forcePosition(p.id, x, players[0]!.y);
      });
      await expect.poll(() => page.evaluate(() => {
        const markers = window.__smashDebug!.getArtState!().players;
        return markers.length === 4 && Math.max(...markers.map(m=>m.markerX))-Math.min(...markers.map(m=>m.markerX)) < 110 && markers.every(m => m.markerVisible && m.markerFacing === 1 &&
          markers.every(n => n.slot === m.slot || Math.abs(n.markerY-m.markerY) >= 30 || Math.abs(n.markerX-m.markerX) >= 29.9));
      })).toBe(true);
      await capture('overlap');
    }
    await page.evaluate(() => {
      const debug = window.__smashDebug!;
      for (const p of Object.values(debug.getSnapshot().players)) p.percent = 127;
    });
    await expect(page.locator('.combat-readout strong').first()).toHaveText(/\d{3}%/);
    const readoutsFit = await page.locator('.combat-readout').evaluateAll(rows => rows.every(row => {
      const value = row.querySelector('strong')!.getBoundingClientRect();
      const stocks = row.querySelector('.combat-stocks')!.getBoundingClientRect();
      return value.right <= stocks.left && stocks.right <= row.parentElement!.getBoundingClientRect().right - 4;
    }));
    expect(readoutsFit).toBe(true);
    const winner = count === 2 ? 0 : 1;
    const forced = await page.evaluate(slot => {
      const debug = window.__smashDebug!;
      return Object.values(debug.getSnapshot().players).filter(p => p.slotIndex !== slot).map(p => {
        p.stocks = 1;
        p.isInvincible = false;
        return debug.forcePosition(p.id,9999,9999);
      });
    }, winner);
    expect(forced).toEqual(Array(count - 1).fill(true));
    await seats(page, '.result-seat', count);
    await expect(page.locator('.result-seat[data-winner="true"] .seat-badge')).toHaveAttribute('data-badge', String(winner));
    await capture('result');
    await page.locator('#local-play-again-btn').press('Enter');
    await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match');
    await seats(page, '#hud-panel', count);
    await expect(page.locator('.combat-stocks i:not(.spent)')).toHaveCount(3 * count);
    await capture('rematch');
  });
}

test('Home keeps the selector and prompts visible on small screens', async ({page}) => {
  await page.goto('/');
  await page.click('#splash-screen');
  await expect(page.locator('.home-menu')).toBeVisible();
  for (const [width,height] of [[640,360],[390,844],[1024,576],[1280,720]] as const) {
    await page.setViewportSize({width,height});
    for (const target of ['#online-play-btn','#practice-btn','#local-play-btn']) {
      await page.hover(target);
      await expect(page.locator(target)).toHaveClass(/menu-selected/);
      const fits = await page.locator('.home-menu').evaluate(home => {
        const controls = home.querySelectorAll('button, .menu-hint');
        return home.scrollWidth <= home.clientWidth + 1 && [...controls].every(el => {
          const bounds = el.getBoundingClientRect();
          return bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight;
        });
      });
      expect(fits, width + 'px ' + target).toBe(true);
    }
  }
});

for (const muted of [false, true]) {
  test('cabinet sound and first fight with mute ' + muted, async ({page}) => {
    await page.addInitScript(silent => {
      localStorage.setItem('smash:audio-prefs', JSON.stringify({volume:.5, muted:silent}));
      const original = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (this.src.endsWith('/sfx/land.wav')) {
          const root = document.documentElement;
          root.dataset.cues = String(Number(root.dataset.cues ?? 0) + 1);
        }
        return original.call(this);
      };
    }, muted);
    await page.goto('/');
    await page.click('#splash-screen');
    const home = page.locator('.home-menu');
    await expect(home).toBeVisible();
    const cues = () => page.evaluate(() => Number(document.documentElement.dataset.cues ?? 0));
    expect(await cues()).toBe(0);
    await page.keyboard.press('ArrowDown');
    await expect(home).toHaveAttribute('data-mode','1');
    await page.keyboard.press('ArrowUp');
    await expect(home).toHaveAttribute('data-mode','0');
    expect(await cues()).toBe(muted ? 0 : 2);
    await page.keyboard.press('Enter');
    await page.click('#lps-start-btn');
    for (const [slot,id] of ['zane-corvo','velvet-reply'].entries()) {
      await page.click('[data-inspect-seat="' + slot + '"]');
      await page.click('.fighter-option[data-id="' + id + '"]');
    }
    await page.click('[data-ready-slot="0"]');
    await page.click('[data-stage-idx="0"]');
    await seats(page, '.match-intro-fighter', 2);
    await expect(page.locator('#hud-panel')).toBeVisible({timeout:30_000});
    await seats(page,'#hud-panel',2);
    await expect(page.locator('.combat-name span')).toHaveText(['Zane Corvo','The Velvet Reply']);
    await expect(page.locator('.combat-stocks i:not(.spent)')).toHaveCount(6);
  });
}
