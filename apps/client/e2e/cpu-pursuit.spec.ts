import { expect, test } from '@playwright/test';
import { getCharacterStats, getStageLayout } from '@smash/shared';

for (const world of [2, 3, 4, 6, 7, 9, 10]) {
  const fighter = world === 3 ? 'abe-lincoln' : 'mrs-tasselbottom';
  test(fighter + ' pursues a stationary high target in local play on World ' + world, async ({ page }, info) => {
    test.setTimeout(60_000);
    const stage = getStageLayout('stage' + world);
    const top = [...stage.platforms].sort((a, b) => a.y - b.y)[0]!;
    await page.goto('/');
    await page.click('#splash-screen');
    await page.click('#local-play-btn');
    await page.click('#lps-start-btn');
    for (const [seat, id] of ['all-rounder', fighter].entries()) {
      await page.click('[data-inspect-seat="' + seat + '"]');
      await page.click('.fighter-option[data-id="' + id + '"]');
    }
    await page.click('[data-ready-slot="0"]');
    await page.click('[data-stage-idx="' + (world - 1) + '"]');
    await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match');
    const trace = await page.evaluate(async ({ x, y, floor, radius, targetRadius }) => {
      const debug = window.__smashDebug!;
      const start = debug.getSnapshot()!;
      if (!debug.forcePosition?.('local-p1', x, y - targetRadius - 1) ||
          !debug.forcePosition('local-p2', x, floor - radius - 1)) throw Error('Placement failed');
      const steps: { tick: number, state: string, x: number, feet: number }[] = [];
      let last = '';
      for (;;) {
        await new Promise(requestAnimationFrame);
        const snap = debug.getSnapshot()!;
        const cpu = snap.players['local-p2']!;
        const target = snap.players['local-p1']!;
        const tick = snap.tick - start.tick;
        if (cpu.state !== last || target.percent > 0) {
          steps.push({ tick, state: cpu.state, x: Math.round(cpu.x), feet: Math.round(cpu.y + radius) });
          last = cpu.state;
        }
        if (target.percent > 0 || tick >= 600) {
          return { fighter: cpu.characterId, stage: snap.stageId, tick, damage: target.percent, steps };
        }
      }
    }, { x: top.x + top.width / 2, y: top.y, floor: stage.mainPlatform.y,
      radius: getCharacterStats(fighter).hurtboxRadius, targetRadius: getCharacterStats('all-rounder').hurtboxRadius });
    await info.attach('pursuit', { body: JSON.stringify(trace), contentType: 'application/json' });
    expect(trace.fighter).toBe(fighter);
    expect(trace.stage).toBe(stage.id);
    expect(trace.tick).toBeLessThanOrEqual(600);
    expect(trace.damage).toBeGreaterThan(0);
  });
}
