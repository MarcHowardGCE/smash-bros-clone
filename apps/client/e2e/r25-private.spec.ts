import { expect, test, type Page } from '@playwright/test';

async function live(page: Page) {
  await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match');
}

test('private room replays after both votes and keeps the final scoreboard on departure', async ({browser, baseURL}, info) => {
  test.setTimeout(110_000);
  const host = await browser.newPage({ viewport: {width:1280, height:720} });
  const guest = await browser.newPage({ viewport: {width:1024, height:576} });
  const pages = [host, guest];
  const errors: string[] = [];
  for (const page of pages) page.on('pageerror', e => errors.push(e.message));
  try {
    await host.goto(baseURL!);
    await host.click('#splash-screen');
    await host.click('#online-play-btn');
    await host.click('#create-btn');
    await expect(host).toHaveURL(/room=/);
    const room = host.url();
    await guest.goto(room);
    await guest.click('#splash-screen');
    await Promise.all(pages.map(p => p.click('#ready-btn')));
    await host.click('.network-fighter-option[data-id="zane-corvo"]');
    await guest.click('.network-fighter-option[data-id="velvet-reply"]');
    await Promise.all(pages.map(p => p.click('#network-charselect-confirm-btn')));
    await host.click('[data-stage-idx="0"]');
    await Promise.all(pages.map(live));

    // Real input over two sockets. Walk into range, hit the guest, then
    // run off the right edge on each stock without any server test hooks.
    await host.keyboard.down('ArrowRight');
    await host.waitForFunction(() => Object.values(window.__smashDebug!.getSnapshot()!.players).some(p => p.slotIndex === 0 && p.x > 815));
    await host.keyboard.up('ArrowRight');
    await host.keyboard.press('KeyZ', {delay:60});
    await host.waitForFunction(() => Object.values(window.__smashDebug!.getSnapshot()!.players).some(p => p.slotIndex === 1 && p.percent > 0), null, {timeout:3000});
    await guest.keyboard.down('ArrowRight');
    await expect(host.locator('#play-again-btn')).toBeVisible({ timeout: 35000 });
    await guest.keyboard.up('ArrowRight');
    for (const page of pages) {
      await expect(page.locator('.result-seat[data-winner="true"]')).toContainText('Zane Corvo');
      await expect(page.locator('.result-seat[data-slot="0"] td')).toHaveText(['1','0','0']);
      await expect(page.locator('.result-seat[data-slot="1"]')).toContainText('0 stocks left');
      await expect(page.locator('.rematch-status')).toContainText('0 / 2 ready');
      await expect(page.locator('.result-pose canvas')).toHaveAttribute('data-clip','victory_1');
    }
    await expect(host.locator('#match-result-title')).toHaveText('You Win!');
    await expect(guest.locator('#match-result-title')).toHaveText('P1 Wins!');
    const board = await host.locator('.result-lineup').innerText();
    expect(await guest.locator('.result-lineup').innerText()).toBe(board);
    await guest.keyboard.press('Enter');
    await expect(guest.locator('#play-again-btn')).toHaveAttribute('aria-disabled','true');
    await guest.keyboard.press('Enter');
    await expect(host.locator('.rematch-status')).toContainText('1 / 2 ready');
    await expect(guest.locator('.result-pose canvas')).toHaveAttribute('data-pose','5');
    await guest.screenshot({path:info.outputPath('waiting.jpg'),quality:92});
    await host.click('#play-again-btn');
    for (const page of pages) await expect(page.locator('.match-intro-count')).toHaveText(/[123]/);
    await Promise.all(pages.map(live));
    for (const page of pages) {
      expect(page.url()).toBe(room);
      const fighters = await page.evaluate(() => Object.values(window.__smashDebug!.getSnapshot()!.players)
        .sort((a,b) => a.slotIndex - b.slotIndex).map(p => [p.characterId,p.stocks,p.percent]));
      expect(fighters).toEqual([['zane-corvo',3,0],['velvet-reply',3,0]]);
    }
    // A second result must have fresh scores, and a seat cannot rematch alone.
    await host.keyboard.press('Escape');
    await host.click('#main-menu-btn');
    await host.click('#confirm-leave-match-btn');
    await expect(guest.locator('#play-again-btn')).toHaveText('Online Play');
    await expect(guest.locator('.result-seat td')).toHaveText(Array(6).fill('0'));
    await expect(guest.locator('.result-pose canvas')).toHaveAttribute('data-clip','victory_2');
    await guest.click('#play-again-btn');
    await expect(guest.locator('#create-btn')).toBeVisible();
    await expect(guest).not.toHaveURL(/room=/);
    expect(errors).toEqual([]);
  } finally { await Promise.allSettled(pages.map(p => p.close())); }
});

test('four seats recover the result after refresh and replay the same Zanda edition', async ({browser,baseURL}, info) => {
  test.setTimeout(130_000);
  const lineup = ['zane-corvo','velvet-reply','zane-corvo','velvet-reply'];
  const pages = await Promise.all(lineup.map(() => browser.newPage({ viewport:{width:1024,height:576} })));
  const host = pages[0]!, last = pages[3]!;
  const errors: string[] = [];
  for (const page of pages) page.on('pageerror', e => errors.push(e.message));
  try {
    await host.goto(baseURL!);
    await host.click('#splash-screen');
    await host.click('#online-play-btn');
    await host.click('#create-btn');
    await host.waitForURL(/room=/);
    const room = host.url();
    for (let i = 1; i < pages.length; i++) {
      await pages[i]!.goto(room);
      await pages[i]!.click('#splash-screen');
      await expect(host.locator('#player-list > div')).toHaveCount(i+1);
    }
    for (const page of pages) await page.click('#ready-btn');
    await Promise.all(pages.map(async (p,i) => {
      await p.click('.network-fighter-option[data-id="'+lineup[i]+'"]');
      await p.click('#network-charselect-confirm-btn');
    }));
    await host.click('[data-stage-idx="9"]');
    const edition = await host.locator('.match-intro-art').evaluate(el => getComputedStyle(el).getPropertyValue('--intro-art'));
    expect(edition).toContain('stage10-');
    await Promise.all(pages.map(live));
    const guests = pages.slice(1);
    await Promise.all(guests.map((p,i) => p.keyboard.down(i===1 ? 'ArrowLeft' : 'ArrowRight')));
    await expect(host.locator('#play-again-btn')).toBeVisible({timeout:45_000});
    await Promise.all(guests.map((p,i) => p.keyboard.up(i===1 ? 'ArrowLeft' : 'ArrowRight')));
    const score = await host.locator('.result-lineup').innerText();
    for (const page of pages) {
      await expect(page.locator('.result-seat')).toHaveCount(4);
      await expect(page.locator('.result-seat[data-winner="true"]')).toContainText('P1 Zane Corvo');
      expect(await page.locator('.result-lineup').innerText()).toEqual(score);
      expect(await page.locator('.match-result').evaluate(el => getComputedStyle(el).getPropertyValue('--result-art'))).toBe(edition);
    }
    await last.click('#play-again-btn');
    await expect(host.locator('.rematch-status')).toContainText('1 / 4 ready');
    await last.reload();
    await expect(host.locator('.rematch-status')).toContainText('0 / 4 ready');
    await expect(last.locator('#play-again-btn')).toBeVisible({timeout:20_000});
    expect(await last.locator('.result-lineup').innerText()).toBe(score);
    await expect(last.locator('.result-pose canvas')).toHaveAttribute('data-clip','victory_1');
    await Promise.all(pages.slice(0,3).map(p => p.click('#play-again-btn')));
    await expect(last.locator('.rematch-status')).toContainText('3 / 4 ready');
    await expect(last.locator('.match-intro')).toHaveCount(0);
    await last.screenshot({path:info.outputPath('four-ready.jpg'),quality:92});
    await last.click('#play-again-btn');
    for (const page of pages) {
      const next = await page.locator('.match-intro-art').evaluate(el => getComputedStyle(el).getPropertyValue('--intro-art'));
      expect(next).toBe(edition);
    }
    await Promise.all(pages.map(live));
    for (const page of pages) {
      expect(page.url()).toBe(room);
      expect(await page.evaluate(() => Object.values(window.__smashDebug!.getSnapshot()!.players)
        .sort((a,b) => a.slotIndex-b.slotIndex).map(p => [p.characterId,p.stocks]))).toEqual(lineup.map(id => [id,3]));
    }
    expect(errors).toEqual([]);
  } finally { await Promise.allSettled(pages.map(p => p.close())); }
});
