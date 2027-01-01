import { expect, test } from '@playwright/test';
import { INPUT_BITS as B } from '@smash/shared';

import { installFixture } from './helpers/localContact';

for (const count of [2,4]) {
  test('final hit, victory and rematch for ' + count + ' seats', async ({page}, info) => {
    test.setTimeout(120_000);
    page.setDefaultTimeout(13_000);
    const silent = count === 4;
    const width = silent ? 1920 : 1280;
    await page.setViewportSize({width,height:width * 9/16});
    await page.emulateMedia({reducedMotion:silent ? 'reduce' : 'no-preference'});
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await installFixture(page, silent);
    const capture = (name:string) => page.screenshot({path:info.outputPath(name + '-' + count + '.jpg'),quality:92});
    await page.goto('/');
    await page.click('#splash-screen');
    await page.click('#local-play-btn');
    await page.click('[data-count="' + count + '"]');
    await page.locator('#lps-start-btn').press('Enter');
    for (let i = 0; i < count; i++) {
      await page.click('[data-inspect-seat="' + i + '"]');
      await page.click('.fighter-option[data-id="' + (i%2 ? 'velvet-reply' : 'zane-corvo') + '"]');
    }
    await page.locator('[data-ready-slot="0"]').press('Enter');
    await page.click('[data-stage-idx="' + (silent ? 9 : 0) + '"]');
    await page.waitForFunction(() => {
      const snapshot = window.__smashDebug?.getSnapshot();
      return snapshot?.matchPhase === 'match';
    });
    const step = (frames:number[][], positions?:number[], start = false) =>
      page.evaluate(data => (window as any).__smashDebug.testContact(data), {frames,positions,start});
    const rest = (n:number) => Array.from({length:n},() => [] as number[]);
    const line = [618,662,470,810];
    await step(rest(50), line, true);
    const contacts = [];
    for (const kind of ['light', 'block', 'parry']) {
      await step(rest(60), line);
      const guard = kind === 'light' ? 0 : B.SHIELD;
      await step(Array.from({length:7}, () => [0,guard]));
      const batch = await step([[B.ATTACK,guard], ...Array.from({length:9}, () => [0,kind === 'block' ? B.SHIELD : 0])]);
      expect(batch.hits.map((hit:any) => hit.contact)).toEqual([kind]);
      contacts.push(...batch.hits);
    }
    const winner = count === 2 ? 0 : 1;
    const victim = 1 - winner;
    await step(rest(60), count === 2 ? [980,1024] : [398,442,650,840]);
    await page.evaluate(target => {
      const debug = window.__smashDebug!;
      for (const player of Object.values(debug.getSnapshot()!.players)) {
        player.stocks = 1;
        player.percent = player.slotIndex === target ? 250 : 0;
        if (player.slotIndex >= 2) debug.forcePosition!(player.id,9999,9999);
      }
      const history = (window as any).victoryFrames = [] as string[];
      const watch = new MutationObserver(() => {
        const pose = document.querySelector<HTMLCanvasElement>('.result-pose canvas')?.dataset.pose;
        if (pose && pose !== history.at(-1)) history.push(pose);
      });
      watch.observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-pose']});
    },victim);
    const strike = B.SHIELD | B.ATTACK | (winner === 0 ? B.RIGHT : B.LEFT);
    const finish = await step([winner === 0 ? [strike,0] : [0,strike], ...rest(16)]);
    expect(finish.hits.map((hit:any) => hit.contact),JSON.stringify(finish)).toEqual(['heavy']);
    contacts.push(...finish.hits);
    await capture('final-hit');
    const end = await page.evaluate(() => {
      const debug = (window as any).__smashDebug;
      let ticks = 0;
      while (debug.getSnapshot().matchPhase === 'match' && ++ticks < 130) debug.testContact({frames:[[]]});
      const final = debug.getSnapshot();
      return {winner:final.players[final.winnerId]?.slotIndex, ticks,
        menu:!!document.querySelector('.match-result'),last:debug.getArtState().players.map((p:any)=>p.clip)};
    });
    expect(end,JSON.stringify(end)).toMatchObject({winner,menu:false});
    expect(end.last[winner]).not.toContain('victory');
    const pose = page.locator('.result-pose canvas');
    await expect(pose).toHaveAttribute('data-clip', 'victory_' + (winner+1));
    await expect(pose).toHaveAttribute('data-pose','5');
    await expect(pose).toHaveAttribute('data-source','strip');
    expect(await page.evaluate(() => (window as any).victoryFrames)).toEqual(silent ? ['5'] : ['0','1','2','3','4','5']);
    expect(await pose.evaluate(canvas => {
      const c = canvas as HTMLCanvasElement;
      const pixels = c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;
      return pixels.filter((v,i)=>i%4 === 3 && v > 128).length / (c.width*c.height);
    })).toBeGreaterThan(.1);
    await expect(page.locator('.result-seat')).toHaveCount(count);
    for (let i = 0; i < count; i++) {
      const row = page.locator('.result-seat[data-slot="' + i + '"]');
      const id = 'local-p' + (i+1);
      const hits = contacts.filter(h => h.attackerId === id && (h.contact === 'light' || h.contact === 'heavy'));
      const guards = contacts.filter(h => h.defenderId === id);
      await expect(row.locator('td')).toHaveText([hits, guards.filter(h=>h.contact==='block'),
        guards.filter(h=>h.contact==='parry')].map(group=>String(group.length)));
      await expect(row).toContainText(i === winner ? 'Winner · 1 stock left' : '0 stocks left');
    }
    const signals = await page.evaluate(() => (window as any).sounds.filter(([file]:[string]) => file === 'finish.wav'));
    expect(signals).toEqual(silent ? [] : [['finish.wav',0.65]]);
    await expect(page.locator('.result-hint [data-controller-prompt="confirm"]')).toBeVisible();
    await expect(page.locator('#local-play-again-btn')).toBeFocused();
    await capture('score');
    for (const [w,h] of [[1024,576],[854,480],[800,450]]) {
      await page.setViewportSize({width:w,height:h});
      expect(await page.locator('.match-result').evaluate(el => el.scrollWidth <= el.clientWidth &&
        el.scrollHeight <= el.clientHeight && el.querySelector('footer')!.getBoundingClientRect().bottom <= innerHeight),
        'Scoreboard overflow ' + w + 'x' + h).toBe(true);
    }
    await page.setViewportSize({width,height:width * 9/16});
    await page.keyboard.press('Enter');
    await expect(page.locator('.match-intro-count')).toHaveText(/[123]/);
    await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match');
    // Interrupt the optional large art. A second win must still animate
    // from the resident atlas and show zero hits carried from the first round.
    await page.route('**/menu-art/victories/*', route => route.abort());
    const special = silent ? 'screen' : 'star';
    const exit = await page.evaluate(({seat,kind}) => {
      const debug = (window as any).__smashDebug;
      // The simulation alternates Screen and Star by top-exit tick.
      debug.testContact({start:true,frames:[[]]});
      if ((debug.getSnapshot().tick + 1) % 2 !== (kind === 'screen' ? 1 : 0)) debug.testContact({frames:[[]]});
      for (const p of Object.values(debug.getSnapshot().players) as any[]) {
        p.stocks = 1;
        if (p.slotIndex !== seat) debug.forcePosition(p.id,640,-999);
      }
      debug.testContact({frames:[[]]});
      return debug.getArtState().ko.map((k:any) => k.kind);
    }, {seat:victim,kind:special});
    expect(exit).toEqual(Array(count-1).fill(special));
    await page.waitForTimeout(550);
    await expect(page.locator('.match-result')).toHaveCount(0);
    await expect(pose).toHaveAttribute('data-source','atlas');
    expect(await page.evaluate(() => (window as any).__smashDebug.getArtState().ko)).toEqual([]);
    await expect(pose).toHaveAttribute('data-clip','victory_' + (victim + 1));
    await expect(pose).toHaveAttribute('data-pose','5');
    await expect(page.locator('.result-seat td')).toHaveText(Array(count*3).fill('0'));
    await page.click('#result-change-fighters-btn');
    await expect(page.locator('.fighter-seat-title')).toHaveCount(count);
    expect(errors).toEqual([]);
  });
}
