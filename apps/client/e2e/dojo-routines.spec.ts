import { expect, test, type Page } from '@playwright/test';
import { CHARACTER_REGISTRY, INPUT_BITS as B } from '@smash/shared';

async function openLab(page: Page) {
  await page.locator('#splash-screen').click();
  await page.locator('#practice-btn').click();
  await page.locator('#practice-free').click();
  await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match');
  await page.keyboard.press('F6');
  await expect(page.locator('#dojo-lab-status')).toContainText('Frozen');
}

async function step(page: Page, player: string, count: number) {
  return page.evaluate(({ player, count }) => Array.from({ length: count }, () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F7', key: 'F7', cancelable: true }));
    const p = window.__smashDebug!.getSnapshot()!.players[player]!;
    return { move: p.currentMoveId, charge: p.chargeFrames, source: p.smashChargeSource, facing: p.facing };
  }), { player, count });
}

function savedSlots(page: Page) {
  return page.evaluate(() => [0, 1, 2].map(i => localStorage.getItem('eth:dojo:routine:v1:' + i)));
}

for (const fighter of Object.keys(CHARACTER_REGISTRY)) {
  test(fighter + ' records all three slots and replays each after a page reload', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await page.goto('/');
    // Seed once only. Reload must restore the actual saved setup, progress and routines.
    await page.evaluate(id => {
      localStorage.setItem('eth:dojo:setup:v1', JSON.stringify({ fighter: id, dummy: id, dummyMode: 'still' }));
      localStorage.setItem('eth:dojo:v1:' + id + ':jab', 'complete');
    }, fighter);
    await openLab(page);
    const lineup = () => page.evaluate(() => Object.values(window.__smashDebug!.getSnapshot()!.players)
      .map(player => player.characterId));
    expect(await lineup()).toEqual([fighter, fighter]);
    const status = page.locator('#dojo-routine-status');
    const nextSlot = page.locator('#dojo-lab-slot');
    const mirrorButton = page.locator('#dojo-lab-mirror');
    const results = [];
    for (const slot of [1, 2, 3]) {
      if (slot > 1) await nextSlot.click();
      await expect(status).toContainText('Slot ' + slot + ': Empty routine');
      await page.keyboard.press('F8');
      await step(page, 'local-p1', 1);
      await page.keyboard.down('ArrowRight');
      await page.keyboard.down('Shift');
      await page.keyboard.down('z');
      const hold = await step(page, 'local-p1', 6 + slot);
      await page.keyboard.up('z');
      await page.keyboard.up('Shift');
      await page.keyboard.up('ArrowRight');
      const release = await step(page, 'local-p1', 2);
      await page.keyboard.press('F8');
      await expect(status).toContainText('recorded as ' + fighter);
      expect(hold[0]).toMatchObject({ move: 'FORWARD_SMASH', facing: 1 });
      expect(hold.at(-1)!.charge).toBeGreaterThan(0);
      expect(release[0]).toMatchObject({ source: 'released', charge: hold.at(-1)!.charge });
      results.push([...hold, ...release]);
    }

    const saved = await savedSlots(page);
    await page.reload();
    await openLab(page);
    expect(await lineup()).toEqual([fighter, fighter]);
    const checks = [];
    for (const slot of [1, 2, 3]) {
      if (slot > 1) await nextSlot.click();
      const recorded = results[slot - 1]!;
      const tape = JSON.parse(saved[slot - 1]!);
      expect(tape).toMatchObject({ version: 1, fighter });
      expect(tape.frames).toHaveLength(recorded.length + 1);
      expect(tape.frames[1].pressed & B.ATTACK).toBe(B.ATTACK);
      expect(tape.frames.at(-2).released & B.ATTACK).toBe(B.ATTACK);
      await expect(status).toContainText('Slot ' + slot + ': Saved ' + tape.frames.length + ' ticks');
      await expect(status).toContainText('recorded as ' + fighter);
      await expect(page.locator('#dojo-lab-play')).toBeEnabled();
      for (const mirror of [true, false]) {
        if (mirror !== (await mirrorButton.innerText()).endsWith('On')) await mirrorButton.click();
        await expect(mirrorButton).toContainText(mirror ? 'On' : 'Off');
        await page.keyboard.press('F9');
        const replay = await step(page, 'local-p2', tape.frames.length);
        expect(replay.slice(1)).toEqual(recorded.map(frame => ({ ...frame, facing: mirror ? -1 : 1 })));
        await page.keyboard.press('F9');
        checks.push({ slot, mirror, ticks: tape.frames.length, charge: replay.at(-2)!.charge,
          releaseTick: replay.findIndex(frame => frame.source === 'released') + 1 });
      }
    }
    await nextSlot.click();
    await expect(status).toContainText('Slot 1: Saved');
    expect(await savedSlots(page)).toEqual(saved);
    expect(await page.evaluate(id => localStorage.getItem('eth:dojo:v1:' + id + ':jab'), fighter)).toBe('complete');
    await testInfo.attach('routines', { body: JSON.stringify({ fighter, checks }), contentType: 'application/json' });
  });
}

test('old v1 slots survive bad neighbors and use the selected partner', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(({ attack, right }) => {
    const frame = { held: right | attack, pressed: right | attack, released: 0 };
    const tape = { version: 1, fighter: 'velvet-reply', frames: [frame] };
    localStorage.setItem('eth:dojo:setup:v1', JSON.stringify({ fighter: 'swift', dummy: 'all-rounder' }));
    localStorage.setItem('eth:dojo:routine:v1:0', JSON.stringify({ ...tape, fighter: 'constructor' }));
    localStorage.setItem('eth:dojo:routine:v1:1', JSON.stringify(tape));
    localStorage.setItem('eth:dojo:routine:v1:2', JSON.stringify({ ...tape, frames: [frame, { ...frame, held: -1 }] }));
  }, { attack: B.ATTACK, right: B.RIGHT });
  const before = await savedSlots(page);
  await openLab(page);
  const slot = page.locator('#dojo-lab-slot');
  const play = page.locator('#dojo-lab-play');
  await expect(play).toBeDisabled();
  await slot.click();
  await expect(page.locator('#dojo-routine-status')).toContainText('recorded as velvet-reply');
  await play.click();
  const [strike] = await step(page, 'local-p2', 1);
  // This digital frame has no smash modifier, so it must stay a tilt.
  expect(strike).toMatchObject({ move: 'FORWARD_TILT', facing: -1 });
  expect(await page.evaluate(() => window.__smashDebug!.getSnapshot()!.players['local-p2']!.characterId))
    .toBe('all-rounder');
  await slot.click();
  await expect(play).toBeDisabled();
  await expect(page.locator('#dojo-routine-status')).toContainText('Slot 3: Empty routine');
  expect(await savedSlots(page)).toEqual(before);
});
