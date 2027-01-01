import { expect, test, type Page, type TestInfo } from '@playwright/test';

const sizes = [[1024, 576], [1280, 720], [1366, 768], [1920, 1080]] as const;
const longPick = '[data-id="mrs-tasselbottom"]';
const ready = '[data-ready-slot="0"]';
const confirm = '#network-charselect-confirm-btn';

// Playwright's locator.click() scrolls before it acts. Send real pointer events at
// the measured center instead, after checking the initial, unscrolled layout.
async function press(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error('Missing control ' + selector);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function checkPicker(page: Page, count: number, label: string, info: TestInfo) {
  const result = await page.locator('.fighter-picker').evaluate(panel => {
    const rect = panel.getBoundingClientRect();
    const errors: string[] = [];
    const all = (selector: string) => [...panel.querySelectorAll<HTMLElement>(selector)];
    const outside = (r: DOMRect, box: DOMRect) => r.top < box.top - 1 || r.left < box.left - 1 ||
      r.bottom > box.bottom + 1 || r.right > box.right + 1;
    if (outside(rect, new DOMRect(0, 0, innerWidth, innerHeight))) errors.push('viewport');
    if (panel.scrollTop || panel.scrollLeft || panel.scrollHeight > panel.clientHeight ||
        panel.scrollWidth > panel.clientWidth) errors.push('scrolling');
    const portraits = panel.matches('.fighter-picker-multiplayer')
      ? '[data-seat-portrait]' : '.fighter-comparison :is(h2, img, small, p)';
    const required = [
      'button', '.fighter-cursors span', '.picker-help', '.network-seat-status', '[id$="-status"]',
      '[id$="-identity"]', '.fighter-stat-sheet', 'th', 'td', '.fighter-tradeoff', '.fighter-roster img', portraits,
    ];
    for (const el of all(required.join(','))) {
      const r = el.getBoundingClientRect();
      const name = el.id || el.dataset.id || el.className || el.textContent;
      if (!r.width || !r.height || outside(r, rect) || el.scrollWidth > el.clientWidth + 1 ||
          el.scrollHeight > el.clientHeight + 1) {
        errors.push('clipped ' + el.tagName + ' ' + name + ' ' +
          [el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight]);
      }
      if (el.matches('button') && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) {
        errors.push('obscured ' + name);
      }
      if (el.closest('.fighter-cursors')) {
        const tile = el.closest('button')!;
        if (outside(r, tile.getBoundingClientRect()) ||
            r.top < tile.querySelector('span')!.getBoundingClientRect().bottom) errors.push('overlapping cursor');
      }
    }
    return {
      viewport: [innerWidth, innerHeight], height: panel.clientHeight, content: panel.scrollHeight,
      seats: all('.fighter-player-panel').length || all('.network-seat-status').length + 1,
      tiles: all('.fighter-roster button').length,
      portraits: all(portraits).filter(el => el.tagName === 'IMG').length,
      profiles: panel.matches('.fighter-picker-multiplayer') ? all('.fighter-player-panel').length : 2,
      prompts: all('.picker-help, .fighter-ready, .fighter-player-panel [id$="-status"]').map(el => parseFloat(getComputedStyle(el).fontSize)),
      errors,
    };
  });
  if ((label === 'locked-guest-1024' && count === 4) || (label === 'initial-1024' && count === 2) ||
      (label === 'mirrors-1024' && count === 4) || label === 'human-locked-1024') {
    await page.locator('.fighter-picker img:visible').evaluateAll(imgs =>
      Promise.all(imgs.map(img => (img as HTMLImageElement).decode())));
    await page.screenshot({ path: info.outputPath(label + '.png') });
  }
  await info.attach(label, { contentType: 'application/json', body: JSON.stringify(result) });
  expect(result.errors, label + ' ' + JSON.stringify(result)).toEqual([]);
  expect(result.tiles).toBe(10);
  expect(result.portraits).toBe(result.profiles);
  expect(result.seats).toBe(count);
  expect(Math.min(...result.prompts)).toBeGreaterThanOrEqual(12);
}

async function stories(page: Page, guests: Page[] = []) {
  const worlds = page.locator('.world-tile');
  await expect(worlds).toHaveCount(10);
  for (const i of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]) {
    await worlds.nth(i).evaluate((tile: HTMLElement) => tile.focus({ preventScroll: true }));
    await expect(worlds.nth(i)).toHaveAttribute('data-previewed', '');
    const story = await page.locator('#stage-story').innerText();
    expect(story.length).toBeGreaterThan(0);
    await Promise.all([page, ...guests].map(async view => {
      await expect(view.locator('#stage-story')).toHaveText(story);
      await view.locator('.world-art-slot img').evaluate((img: HTMLImageElement) => img.decode());
      const visible = await view.locator('#stage-story').evaluate(el => {
        const r = el.getBoundingClientRect();
        const screen = el.closest('.world-selection')!;
        const frame = screen.getBoundingClientRect();
        if (frame.top < -1 || frame.bottom > innerHeight + 1 || frame.left < -1 || frame.right > innerWidth + 1 ||
            !screen.querySelector('.world-art-slot img')?.getClientRects().length) return false;
        for (let node: HTMLElement | null = el; node; node = node.parentElement) {
          const box = node.getBoundingClientRect();
          if (r.bottom > box.bottom + 1 || r.top < box.top - 1 || r.left < box.left - 1 || r.right > box.right + 1 ||
              node.matches('#stage-story,.world-preview-summary,.world-preview-panel') &&
              (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1)) return false;
        }
        return r.height > 0 && r.bottom <= innerHeight && r.top >= 0;
      });
      expect(visible, 'World ' + (i + 1) + ' at ' + view.viewportSize()?.width).toBe(true);
    }));
  }
}

for (const count of [2, 3, 4]) {
  test('local seats, mirrors and Back with ' + count + ' players', async ({ page }, info) => {
    await page.goto('/');
    await page.click('#splash-screen');
    await page.click('#local-play-btn');
    await page.click('[data-count="' + count + '"]');
    const identities = page.locator('.fighter-seat-title strong');
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.locator('#lps-start-btn').press('Enter');
      await expect(page.locator('.fighter-option:focus')).toHaveCount(1);
      await checkPicker(page, count, 'initial-' + width, info);
      if (width === sizes[0][0]) expect(new Set(await identities.allTextContents()).size).toBe(count);
      else await expect(identities).toHaveText(Array(count).fill('Mrs. Tasselbottom'));

      for (const tile of await page.locator('.fighter-option').all()) {
        const id = await tile.getAttribute('data-id');
        await press(page, '[data-id="' + id + '"]');
        await expect(tile).toHaveAttribute('aria-pressed', 'true');
        await checkPicker(page, count, 'browse-' + width + '-' + id, info);
      }
      for (let seat = 0; seat < count; seat++) {
        await press(page, '[data-inspect-seat="' + seat + '"]');
        if (seat === 1) await page.locator(longPick).press('Enter');
        else await press(page, longPick);
      }
      await expect(page.locator(longPick + ' [data-seat]')).toHaveCount(count);
      await expect(page.locator(longPick + ' [data-locked="true"]')).toHaveCount(count - 1);
      await checkPicker(page, count, 'mirrors-' + width, info);
      await page.locator('#fighter-compare-next').press('Enter');
      await expect(page.locator('.fighter-stat-sheet thead th').last()).not.toHaveText('Mrs. Tasselbottom');
      await expect(identities).toHaveText(Array(count).fill('Mrs. Tasselbottom'));
      await press(page, ready);
      await stories(page);
      if (count === 2 && width <= 1280) {
        await page.locator('[data-stage-idx="7"]').focus();
        await page.locator('.world-art-slot img').evaluate((img: HTMLImageElement) => img.decode());
        await page.screenshot({path: info.outputPath('world-' + width + '.png')});
      }
      await page.keyboard.press('Escape');
      await expect(page.locator(ready)).toBeFocused();
      await expect(identities).toHaveText(Array(count).fill('Mrs. Tasselbottom'));
      await checkPicker(page, count, 'restored-' + width, info);
      await press(page, '#charsel-back-btn');
      await expect(page.locator('#lps-start-btn')).toBeFocused();
    }
  });

  test('online host and guest with ' + count + ' players', async ({ page: host, browser }, info) => {
    test.setTimeout(120_000);
    const pages = [host];
    const assetErrors: string[] = [];
    const watchImages = (view: Page) => view.on('response', response => {
      if (response.request().resourceType() === 'image' && response.status() >= 400) {
        assetErrors.push(response.status() + ' ' + response.url());
      }
    });
    watchImages(host);
    try {
      await host.setViewportSize({width: 1024, height: 576});
      await host.goto('/');
      await host.click('#splash-screen');
      await host.click('#online-play-btn');
      await host.click('#create-btn');
      await host.waitForURL(/room=/);
      while (pages.length < count) {
        const guest = await browser.newPage({ viewport: host.viewportSize()!, deviceScaleFactor: info.project.use.deviceScaleFactor });
        pages.push(guest);
        watchImages(guest);
        await guest.goto(host.url());
        await guest.click('#splash-screen');
        await expect(host.locator('#player-list > div')).toHaveCount(pages.length);
      }
      const guest = pages[1]!;
      for (const page of pages) await page.click('#ready-btn');
      for (const page of pages) {
        await expect(page.locator('.network-fighter-option:focus')).toHaveCount(1);
        await checkPicker(page, count, 'initial-' + pages.indexOf(page), info);
        await press(page, longPick);
      }
      for (const [width, height] of sizes) {
        for (const page of pages) {
          await page.setViewportSize({width, height});
          await expect(page.locator(longPick + ' [data-seat]')).toHaveCount(count);
          await checkPicker(page, count, 'online-' + width + '-' + pages.indexOf(page), info);
        }
        for (const page of pages.slice(1)) await press(page, confirm);
        await expect(host.locator('.network-seat-status [data-ready="true"]')).toHaveCount(count - 1);
        await expect(guest.locator(confirm)).toContainText('Change fighter');
        await expect(guest.locator(confirm)).toBeFocused();
        await checkPicker(guest, count, 'locked-guest-' + width, info);
        await checkPicker(host, count, 'ready-host-' + width, info);
        await host.locator(confirm).press('Enter');
        await stories(host, pages.slice(1));
        await press(host, '#stage-back-btn');
        for (const page of pages) {
          await expect(page.locator(longPick)).toBeFocused();
          await expect(page.locator(longPick + ' [data-locked="false"]')).toHaveCount(count);
        }
      }
      expect(assetErrors).toEqual([]);
      await guest.locator('#network-charselect-back-btn').press('Enter');
      for (const page of pages) await expect(page.locator('#ready-btn')).toBeVisible();
    } finally {
      await Promise.all(pages.slice(1).map(page => page.context().close()));
    }
  });
}

test('four human seats keep all Ready and Change controls on screen', async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => ['Xbox 360 Controller', 'DualSense Wireless Controller', 'Switch Pro Controller', 'Xbox Wireless Controller']
        .map((id, index) => ({
          id, index, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
        })),
    });
  });
  await page.goto('/');
  await page.click('#splash-screen');
  await page.click('#local-play-btn');
  await page.click('[data-count="4"]');
  for (let seat = 0; seat < 3; seat++) {
    const cycle = page.locator('#lps-cycle-' + seat);
    await cycle.click();
    await cycle.click();
    await expect(cycle).toContainText('Human');
  }
  await page.click('#lps-start-btn');
  await expect(page.locator('[data-ready-slot]')).toHaveCount(4);
  for (const [width, height] of sizes) {
    await page.setViewportSize({width, height});
    await checkPicker(page, 4, 'human-' + width, info);
    for (let slot = 1; slot <= 3; slot++) {
      await press(page, '[data-inspect-seat="' + slot + '"]');
      await press(page, longPick);
      await press(page, '[data-ready-slot="' + slot + '"]');
    }
    await expect(page.locator(longPick + ' [data-locked="true"]')).toHaveCount(3);
    await checkPicker(page, 4, 'human-locked-' + width, info);
    for (let slot = 1; slot <= 3; slot++) await press(page, '[data-ready-slot="' + slot + '"]');
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#lps-start-btn')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator(longPick + ' [data-locked="false"]')).toHaveCount(3);
});
