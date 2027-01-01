import { expect, test, type Page } from '@playwright/test';

async function instrument(page: Page, muted = false) {
  await page.addInitScript(silent => {
    localStorage.setItem('smash:audio-prefs', JSON.stringify({volume:.5, muted:silent}));
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.endsWith('/sfx/shield.wav')) {
        const root = document.documentElement;
        root.dataset.locks = String(Number(root.dataset.locks ?? 0) + 1);
      }
      return play.call(this);
    };
  }, muted);
}

async function setup(page: Page, count = 2) {
  await page.goto('/');
  await page.click('#splash-screen');
  await page.click('#local-play-btn');
  await page.click('[data-count="'+count+'"]');
  await page.click('#lps-start-btn');
}

async function pick(page: Page, seat: number, id: string) {
  await page.click('[data-inspect-seat="'+seat+'"]');
  await page.click('.fighter-option[data-id="'+id+'"]');
}

// Observe the transient strike in the page, without a long polling interval.
async function waitForPose(page: Page, selector: string, pose: string) {
  await page.waitForFunction(([target,value]) =>
    document.querySelector(target!)?.getAttribute('data-pose') === value,
    [selector,pose], {polling:'raf', timeout:5_000});
}

async function verifyFit(page: Page) {
  const errors = await page.locator('.fighter-picker').evaluate(picker => {
    const issues: string[] = [];
    for (const picture of picker.querySelectorAll<HTMLPictureElement>('.fighter-seat-preview[data-showcase]')) {
      const box = picture.getBoundingClientRect();
      const label = picture.parentElement!.querySelector('span')!.getBoundingClientRect();
      const plate = getComputedStyle(picture,'::before');
      if (box.bottom - parseFloat(plate.bottom) > label.top + .5) issues.push('seat overlap');
      if (picture.dataset.pose && parseFloat(getComputedStyle(picture,'::after').width) > box.width + 1) issues.push('strip width');
    }
    if (picker.scrollHeight > picker.clientHeight || picker.scrollWidth > picker.clientWidth) issues.push('picker');
    for (const el of picker.querySelectorAll<HTMLElement>('.tilt-comparison th,.tilt-comparison td,.fighter-tradeoff,.fighter-ready,[data-inspect-seat]')) {
      const r = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth+1 || el.scrollHeight > el.clientHeight+1 ||
          r.bottom > innerHeight || r.top < 0 || r.left < 0 || r.right > innerWidth) issues.push(el.innerText);
    }
    return issues;
  });
  expect(errors).toEqual([]);
}

test('the two forward tilts return to idle and local lock fires once', async ({page}, info) => {
  await instrument(page);
  const downloads: string[] = [];
  page.on('request', req => { if (req.url().includes('showcase.webp')) downloads.push(req.url()); });
  await setup(page);
  expect(downloads).toEqual([]);
  await pick(page,1,'velvet-reply');
  await pick(page,0,'zane-corvo');
  await expect(page.locator('.tilt-stats')).toHaveText(['6f start 73 reach','9f start 91 reach']);
  const hero = page.locator('.fighter-hero picture');
  const rival = page.locator('.fighter-rival picture');
  await Promise.all(['.fighter-hero picture','.fighter-rival picture'].map(selector => waitForPose(page,selector,'strike')));
  await expect(hero).not.toHaveAttribute('data-pose',/.+/);
  await expect(rival).not.toHaveAttribute('data-pose',/.+/);
  await verifyFit(page);
  await page.screenshot({path:info.outputPath('idle.jpg'),quality:92});
  // Selecting the same tile again replays the example without accepting a seat.
  await page.click('.fighter-option[data-id="zane-corvo"]');
  await waitForPose(page,'.fighter-rival picture','strike');
  await page.screenshot({path:info.outputPath('tilt.jpg'),quality:92});
  for (const picture of [hero,rival]) {
    await expect(picture).not.toHaveAttribute('data-pose',/.+/);
  }
  expect(new Set(downloads).size).toBe(2);
  await page.locator('[data-ready-slot="0"]').press('Enter');
  await waitForPose(page,'.fighter-hero picture','lock');
  await page.screenshot({path:info.outputPath('lock.jpg'),quality:92});
  await expect(page.locator('[data-stage-idx="0"]')).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-locks','1');
  await page.keyboard.press('Escape');
  await expect(hero).not.toHaveAttribute('data-confirmed','');
  await expect(page.locator('#p1-identity')).toHaveText('Zane Corvo');
  await expect(page.locator('#p2-identity')).toHaveText('The Velvet Reply');
});

test('four seat mirrors preserve independent lock, unlock and mute', async ({page}, info) => {
  await instrument(page,true);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'getGamepads', {value:() =>
      ['Xbox Wireless Controller','DualSense Wireless Controller'].map((id,index) => ({
        id, index, connected:true, mapping:'standard', timestamp:1, axes:[0,0,0,0],
        buttons:Array.from({length:17}, () => ({pressed:false, touched:false, value:0})),
      }))});
  });
  await page.goto('/');
  await page.click('#splash-screen');
  await page.click('#local-play-btn');
  await page.click('[data-count="4"]');
  await page.click('#lps-cycle-0');
  await page.click('#lps-cycle-0');
  await expect(page.locator('#lps-cycle-0')).toContainText('Human');
  await page.click('#lps-start-btn');
  for (const slot of [0,1,2,3]) await pick(page,slot,slot%2 ? 'zane-corvo' : 'velvet-reply');
  await page.click('[data-ready-slot="0"]');
  await expect(page.locator('#p1-panel [data-pose="lock"]')).toBeVisible();
  await expect(page.locator('[data-pose="lock"]')).toHaveCount(1);
  for (const [width,height] of [[1024,576],[1280,720],[1920,1080]] as const) {
    await page.setViewportSize({width,height});
    await verifyFit(page);
  }
  await page.screenshot({path:info.outputPath('four.jpg'),quality:92});
  await page.click('[data-ready-slot="0"]');
  await expect(page.locator('[data-pose="lock"]')).toHaveCount(0);
  await page.keyboard.press('KeyU');
  await expect(page.locator('#p2-panel [data-pose="lock"]')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-locks',/.+/);
});

test('reduced motion stays static and a failed strip leaves Ready usable', async ({page}) => {
  let failed = 0;
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('**/*-select-showcase.webp', async route => {failed++; await route.abort();});
  await setup(page);
  await pick(page,0,'velvet-reply');
  const hero = page.locator('.fighter-hero picture');
  await expect(hero.locator('img')).toHaveJSProperty('complete',true);
  expect(failed).toBe(0);
  await expect(hero).not.toHaveAttribute('data-pose',/.+/);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await pick(page,0,'zane-corvo');
  await expect.poll(()=>failed).toBeGreaterThan(0);
  await expect(hero.locator('img')).toHaveCSS('opacity','1');
  await page.click('[data-ready-slot="0"]');
  await expect(page.locator('[data-stage-idx="0"]')).toBeFocused();
});

test('private room waits for confirmation and never replays the peer cue', async ({page:host,browser}) => {
  const guest = await browser.newPage();
  try {
    for (const page of [host,guest]) await instrument(page);
    await host.goto('/');
    await host.click('#splash-screen');
    await host.click('#online-play-btn');
    await host.click('#create-btn');
    await host.waitForURL(/room=/);
    await guest.goto(host.url());
    await guest.click('#splash-screen');
    await expect(host.locator('#player-list > div')).toHaveCount(2);
    for (const page of [host,guest]) await page.click('#ready-btn');
    await host.click('#network-fighter-zane-corvo');
    await guest.click('#network-fighter-velvet-reply');
    await expect(host.locator('.tilt-stats')).toHaveText(['6f start 73 reach','9f start 91 reach']);
    const confirm = host.locator('#network-charselect-confirm-btn');
    await confirm.click();
    await expect(host.locator('.fighter-hero [data-pose="lock"]')).toBeVisible();
    await expect(guest.locator('.fighter-rival [data-pose="lock"]')).toBeVisible();
    await guest.click('#network-fighter-zane-corvo');
    await expect(guest.locator('.fighter-hero [data-pose="lock"]')).toHaveCount(0);
    await expect(host.locator('html')).toHaveAttribute('data-locks','1');
    await expect(guest.locator('html')).not.toHaveAttribute('data-locks',/.+/);
    await confirm.click();
    await expect(guest.locator('[data-pose="lock"]')).toHaveCount(0);
    await expect(host.locator('[data-pose="lock"]')).toHaveCount(0);
  } finally { await guest.close(); }
});
