import { expect, test } from '@playwright/test';
import { INPUT_BITS as B } from '@smash/shared';

import { installFixture } from './helpers/localContact';

for (const count of [2,4]) {
  test('contact, stock and recovery cues for ' + count + ' seats', async ({page}, info) => {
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
    const center = [618,662,470,810];
    const overlap = await step(rest(40),[640,640,640,640],true);
    for (const marker of overlap.markers) {
      expect(marker.markerVisible).toBe(true);
      for (const other of overlap.markers) {
        if (other.slot !== marker.slot && Math.abs(other.markerY-marker.markerY)<30)
          expect(Math.abs(other.markerX-marker.markerX)).toBeGreaterThanOrEqual(29.9);
      }
    }
    for (let i = 0; i < count; i++) {
      const seat = page.locator('.combat-seat[data-seat="' + i + '"]');
      await expect(seat.locator('.combat-stocks i:not(.spent)')).toHaveCount(3-i%3);
      await expect(seat.locator('.combat-name b')).toContainText('P'+(i+1));
      expect(await seat.evaluate(root => {
        const value = root.querySelector('strong')!.getBoundingClientRect();
        const stocks = root.querySelector('.combat-stocks')!.getBoundingClientRect();
        return stocks.left > value.right && stocks.right <= root.getBoundingClientRect().right;
      })).toBe(true);
    }
    await capture('overlap');
    const edge = silent ? 230 : 190;
    const outside = [edge-85,1280-edge+85,535,745];
    const ledges = await step(rest(4),outside);
    expect(ledges.markers.map((m:any) => m.recovery)).toEqual([1,-1,0,0].slice(0,count));
    expect(ledges.markers.slice(0,2).every((m:any) => m.spareJump)).toBe(true);
    await capture('return');
    const spent = await step([[B.JUMP,B.JUMP],[],[]]);
    expect(spent.markers.slice(0,2).map((m:any) => [m.recovery,m.spareJump])).toEqual([[1,false],[-1,false]]);
    await capture('spent');
    const ready = await step(rest(25),center);
    expect(ready.markers.every((m:any) => !m.recovery)).toBe(true);
    await step(rest(16),[480,790,390,900]);
    const miss = await step([[B.ATTACK],...rest(6)]);
    expect(miss.states[0][3]).toBe('JAB');
    expect(miss.hits).toEqual([]);
    expect(miss.impacts).toEqual([]);
    await capture('miss');
    for (const kind of ['light','block','parry','heavy']) {
      await step(rest(50),center);
      const shield = kind === 'parry' || kind === 'block' ? B.SHIELD : 0;
      await step(Array.from({length:7},() => [0,shield]));
      const attack = kind === 'heavy' ? B.RIGHT | B.SHIELD | B.ATTACK : B.ATTACK;
      const hold = kind === 'block' ? B.SHIELD : 0;
      const frames = [[attack,shield],...Array.from({length:kind === 'heavy' ? 16 : 4},() => [0,hold])];
      const result = await step(frames);
      expect(result.hits.map((hit:any) => hit.contact), JSON.stringify(result)).toEqual([kind]);
      expect(result.hits[0].moveId).toBe(kind === 'heavy' ? 'FORWARD_SMASH' : 'JAB');
      expect(result.impacts).toEqual(['impact-' + kind]);
      await capture(kind);
      const after = await step(rest(13));
      expect(after.impacts).toEqual([]);
      const sounds = [...result.sounds,...after.sounds].filter(([name]) => /^(heavy|hit-[12]|block|parry)\.wav$/.test(name));
      if (silent) expect(sounds).toEqual([]);
      else {
        expect(sounds).toHaveLength(1);
        expect(sounds[0][0]).toMatch(kind === 'light' ? /^hit-[12]\.wav$/ : new RegExp('^' + kind + '\\.wav$'));
        expect(sounds[0][1]).toBeCloseTo(0.65);
      }
    }
    // Throws are presented on the paired release pose, after both renderers update.
    await step(rest(50),[624,655,450,820]);
    const grab = await step([[B.GRAB],...rest(11)]);
    expect(grab.markers[1].clip).toBe('grabbed');
    let release = await step([[B.RIGHT]]);
    for (let i = 0; i < 15 && !release.hits.length; i++) release = await step([[]]);
    expect(release.hits.map((hit:any) => hit.moveId)).toEqual(['FORWARD_THROW']);
    expect(release.impacts).toEqual(['impact-' + release.hits[0].contact]);
    await capture('throw');
    expect((await step(rest(12))).impacts).toEqual([]);
    expect(errors).toEqual([]);
  });
}
