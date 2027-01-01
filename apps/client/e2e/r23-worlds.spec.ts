import { expect, test, type Page } from '@playwright/test';

const editions = ['studio', 'archive', 'broadcast'];

async function observeMusic(page: Page, muted: boolean) {
  await page.addInitScript(silent => {
    localStorage.setItem('smash:audio-prefs', JSON.stringify({volume: .5, muted: silent}));
    const history: Record<string, number[]> = {};
    Object.assign(window, { musicLevels: history });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function() {
      if (this.loop && this.src.endsWith('.mp3')) {
        const track = new URL(this.src).pathname;
        const levels = history[track] ??= [];
        levels.push(this.volume);
        this.addEventListener('volumechange', () => levels.push(this.volume));
      }
      return play.call(this);
    };
  }, muted);
}

async function checkTrack(page: Page, track: string, muted: boolean) {
  const levels = () => page.evaluate(() => (window as Window & {
    musicLevels?: Record<string,number[]>
  }).musicLevels!);
  await expect.poll(async () => (await levels())[track]?.at(-1)).toBe(muted ? 0 : .5);
  const history = await levels();
  const menu = history['/audio/main-menu.mp3']!;
  const stage = history[track]!;
  expect(stage[0]).toBe(0);
  expect(menu.at(-1)).toBe(0);
  if (muted) expect([...stage,...menu].every(value => value === 0)).toBe(true);
  else {
    for (const samples of [stage,menu]) {
      expect(samples.some(value => value > 0 && value < .5)).toBe(true);
    }
    expect(stage).toEqual([...stage].sort((a,b) => a-b));
  }
}

async function checkArena(page: Page, file: string) {
  const poster = page.locator('.match-intro');
  await expect(poster.locator('.match-intro-count')).toHaveText(/[123]/);
  // Record the arena at the first presentation opportunity after the poster leaves.
  await poster.evaluate(el => {
    const observer = new MutationObserver(() => {
      if (el.isConnected) return;
      observer.disconnect();
      requestAnimationFrame(() => {
        const scene = document.querySelector('.scene-art')!;
        document.documentElement.dataset.firstArena = getComputedStyle(scene).backgroundImage;
      });
    });
    observer.observe(el.parentElement!,{childList:true});
  });
  const art = await poster.locator('.match-intro-art').evaluate(el => getComputedStyle(el).backgroundImage);
  expect(art).toContain('/backgrounds/' + file);
  expect(art).toContain('/menu-art/' + file);
  await expect(page.locator('.scene-art')).toHaveCSS('background-image', new RegExp('/backgrounds/' + file));
}

async function checkPlayable(page: Page, file: string, seats: number) {
  await expect(page.locator('.match-intro')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-first-arena',new RegExp('/backgrounds/' + file));
  await expect(page.locator('#hud-panel .combat-name')).toHaveCount(seats);
  await expect(page.locator('.scene-art')).toHaveCSS('background-image', new RegExp('/backgrounds/' + file));
  await expect(page.locator('#artwork-back')).toHaveCount(0);
}

for (const [variant, label] of ['neighborhood', ...editions].entries()) {
  test('local handoff keeps ' + label + ' from thumbnail through play', async ({page}, info) => {
    const zanda = variant > 0;
    const seats = zanda ? 4 : 2;
    const file = zanda ? 'stage10-' + label + '.webp' : 'stage1.webp';
    const muted = label === 'archive';
    const stage = zanda ? 'stage10' : 'stage1';
    const width = [1280,1024,1366,1920][variant]!;
    await page.setViewportSize({width,height:Math.round(width * 9/16)});
    if (muted) await page.emulateMedia({reducedMotion:'reduce'});
    await observeMusic(page,muted);
    await page.goto('/');
    await page.click('#splash-screen');
    await page.click('#local-play-btn');
    await page.click('[data-count="' + seats + '"]');
    await page.click('#lps-start-btn');
    for (let i=0; i<seats; i++) {
      await page.click('[data-inspect-seat="' + i + '"]');
      await page.click('.fighter-option[data-id="' + (i%2 ? 'velvet-reply' : 'zane-corvo') + '"]');
    }
    // Control the one cosmetic draw while the local picker opens, then restore randomness.
    if (zanda) await page.evaluate(index => {
      Object.assign(window, {restoreDraw:Math.random});
      Math.random = () => (index + .5) / 3;
    },variant-1);
    await page.locator('[data-ready-slot="0"]').press('Enter');
    const tile = page.locator('[data-stage-idx="' + (zanda ? 9 : 0) + '"]');
    await tile.waitFor();
    if (zanda) await page.evaluate(() => {
      Math.random = (window as Window & {restoreDraw?: typeof Math.random}).restoreDraw!;
    });
    await tile.focus();
    await expect(tile.locator('img')).toHaveAttribute('src','/menu-art/' + file);
    await expect(page.locator('#stage-preview .world-art-slot img')).toHaveAttribute('src','/menu-art/' + file);
    await expect(page.locator('#stage-story')).toBeInViewport({ratio:1});
    await expect(page.locator('.world-layout-map svg')).toBeInViewport({ratio:1});
    await page.locator('.world-selection img').evaluateAll(list =>
      Promise.all(list.map(image => (image as HTMLImageElement).decode())));
    const gaps = await page.locator('.world-tile').evaluateAll(tiles => tiles.flatMap(tile => {
      const art = tile.querySelector('img')!.getBoundingClientRect();
      const box = tile.getBoundingClientRect();
      return art.left > box.left+2 || art.top > box.top+2 || art.right < box.right-2 ||
        art.bottom < box.bottom-2 ? [tile.getAttribute('aria-label')] : [];
    }));
    expect(gaps).toEqual([]);
    await page.screenshot({path:info.outputPath(label + '-world.jpg'), quality:92});
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/backgrounds/' + file, async route => {
      await pending;
      await route.continue();
    }, {times:1});
    const intro = page.locator('.match-intro');
    // Exercise a real failed stage image and the same-choice retry on Studio.
    if (label === 'studio') {
      await page.route('**/backgrounds/' + file, route => route.abort('connectionreset'), {times:1});
    }
    try {
      await tile.press('Enter');
      if (label === 'studio') {
        await expect(page.locator('#artwork-retry')).toBeFocused();
        await expect(page.locator('#artwork-error')).toContainText('Arena artwork');
        await expect(intro).toHaveCount(0);
        await page.click('#artwork-retry');
      }
      await expect(intro.locator('.match-intro-count')).toHaveText('Loading arena…');
      await expect(page.locator('#artwork-back')).toBeFocused();
      await intro.evaluate(node => node.setAttribute('data-retained','yes'));
      expect(await intro.evaluate(el => el.style.getPropertyValue('--arena-art'))).toBe('');
      await expect(intro.locator('.match-intro-fighter img')).toHaveCount(seats);
      await intro.locator('img').evaluateAll(list => Promise.all(list.map(image => (image as HTMLImageElement).decode())));
      if (label === 'neighborhood') {
        await page.waitForTimeout(1100);
        await expect(intro.locator('.match-intro-count')).toHaveText('Loading arena…');
        await page.screenshot({path:info.outputPath('loading.jpg'),quality:92});
      }
    } finally { release(); }
    await checkArena(page,file);
    await expect(intro).toHaveAttribute('data-retained','yes');
    await expect(page.locator('#artwork-back')).toHaveCount(0);
    if (muted) expect(await intro.evaluate(el => el.getAnimations({subtree:true}).length)).toBe(0);
    await checkTrack(page,'/audio/' + stage + '.mp3',muted);
    await intro.evaluate(el => Promise.all(el.getAnimations({subtree:true}).map(animation => animation.finished)));
    await page.screenshot({path:info.outputPath(label + '-versus.jpg'),quality:92});
    const clipping = await intro.evaluate(el => {
      const bounds = [...el.querySelectorAll('.bout-name, .bout-name strong, h1, .match-intro-count, .match-intro-fighter img')];
      return bounds.filter(node => {
        const r = node.getBoundingClientRect();
        return r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth ||
          node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1;
      }).map(node => [node.className, node.clientWidth, node.scrollWidth, node.clientHeight, node.scrollHeight]);
    });
    expect(clipping).toEqual([]);
    await checkPlayable(page,file,seats);
    await page.screenshot({path:info.outputPath(label + '-live.jpg'),quality:92});
  });
}

test('the room keeps the host’s Zanda edition after going back to fighters and preparing', async ({page:host,browser},info) => {
  const guest = await browser.newPage();
  const confirm = '#network-charselect-confirm-btn';
  try {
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
    await host.click(confirm);
    await guest.click(confirm);
    const zanda = host.locator('[data-stage-idx="9"]');
    await zanda.focus();
    const src = (await zanda.locator('img').getAttribute('src'))!;
    expect(src).toMatch(/stage10-(archive|studio|broadcast)\.webp$/);
    const file = src.split('/').pop()!;
    const preview = guest.locator('#guest-world-preview .world-art-slot img');
    await expect(preview).toHaveAttribute('src',src);
    await guest.click('#online-change-fighter');
    await expect(guest.locator(confirm)).toHaveText('Confirm');
    // Force a different draw on a fresh picker. A restored preview must ignore it.
    await host.evaluate(value => {
      Object.assign(window,{restoreDraw:Math.random});
      Math.random = () => value;
    }, file.includes('studio') ? .9 : .05);
    await guest.click(confirm);
    await zanda.waitFor();
    await host.evaluate(() => {
      Math.random = (window as Window & {restoreDraw?: typeof Math.random}).restoreDraw!;
    });
    await expect(zanda).toHaveAttribute('data-previewed','');
    await expect(zanda.locator('img')).toHaveAttribute('src',src);
    await expect(preview).toHaveAttribute('src',src);
    await preview.evaluate(img => (img as HTMLImageElement).decode());
    await guest.screenshot({path:info.outputPath('guest.jpg'),quality:92});
    await zanda.press('Enter');
    await Promise.all([host,guest].map(page => checkArena(page, file)));
    await Promise.all([host,guest].map(page => checkPlayable(page, file, 2)));
  } finally { await guest.close(); }
});

test('World Select D-pad crosses the panorama and restores its column', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'getGamepads', {value:() => [{
      id:'Xbox 360 Controller fixture', index:0, mapping:'standard', connected:true,
      axes:[0,0,0,0], timestamp:0,
      buttons:Array.from({length:17}, (_,i) => {
        const pressed = document.documentElement.dataset.pad === String(i);
        return {pressed,touched:pressed,value:pressed?1:0};
      }),
    }]});
  });
  const step = async (button: number, expected: number) => {
    await page.evaluate(b => {document.documentElement.dataset.pad = String(b);},button);
    await expect(page.locator('[data-stage-idx="' + expected + '"]')).toHaveAttribute('data-previewed','');
    await page.evaluate(async () => {
      delete document.documentElement.dataset.pad;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
  };
  await page.goto('/');
  await page.click('#splash-screen');
  await page.click('#local-play-btn');
  await page.click('#lps-start-btn');
  await page.click('[data-ready-slot="0"]');
  await expect(page.locator('[data-stage-idx="0"]')).toHaveAttribute('data-previewed','');
  // Right, right, down through the third column to Zanda and Random, then back up.
  for (const [key,world] of [[15,1],[15,2],[13,5],[13,8],[13,9],[13,10],[12,9],[12,8]] as const) {
    await step(key,world);
  }
});
