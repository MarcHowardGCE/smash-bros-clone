import { expect, test, type Page } from '@playwright/test';

async function visibleLevels(page: Page, music: string, effects: string) {
  for (const [name, value] of [['Music', music], ['Effects', effects]]) {
    const row = page.getByRole('slider', { name: name + ' volume' });
    await expect(row).toHaveAttribute('aria-valuetext', value!);
    await expect(row).toBeInViewport({ratio:1});
  }
}

test('separate sound levels survive mute, reload and both pause menus',async ({page}, info) => {
  test.setTimeout(110_000);
  await page.setViewportSize({width:1280,height:720});
  const still = (name:string) => page.screenshot({path:info.outputPath(name + '.jpg'), quality:92});
  await page.addInitScript(() => {
    if (!localStorage.getItem('smash:audio-prefs'))
      localStorage.setItem('smash:audio-prefs',JSON.stringify({volume:0.4,muted:false}));
  });
  await page.goto('/');
  await page.click('#splash-screen');
  await page.click('#home-audio-btn');
  await visibleLevels(page, '40%', '40%');
  await page.locator('#volume-row').focus();
  await page.keyboard.press('ArrowLeft');
  await visibleLevels(page, '35%', '40%');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#effects-row')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await visibleLevels(page, '35%', '45%');
  await page.click('#mute-btn');
  await expect(page.locator('#mute-btn')).toHaveText('Sound: Muted');
  await page.reload();
  await page.click('#splash-screen');
  await page.click('#home-audio-btn');
  await expect(page.locator('#mute-btn')).toHaveText('Sound: Muted');
  await visibleLevels(page,'35%','45%');
  await page.click('#mute-btn');
  const box = (await page.locator('#effects-row').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
  await visibleLevels(page,'35%','75%');
  await still('mix');
  // Exercise the actual browser decoder, including both light-hit variations.
  const decoded = await page.evaluate(async () => {
    const context = new OfflineAudioContext(1, 44100, 44100);
    return Promise.all(['hit-1','hit-2','heavy','block','parry'].map(async name => {
      const data = await (await fetch('/audio/sfx/' + name + '.wav')).arrayBuffer();
      const audio = await context.decodeAudioData(data);
      const channel = audio.getChannelData(0);
      const peak = channel.reduce((v,x) => Math.max(v,Math.abs(x)), 0);
      return {name, peak, duration:audio.duration};
    }));
  });
  for (const cue of decoded) {
    expect(cue.peak).toBeGreaterThan(0.04);
    expect(cue.duration).toBeGreaterThan(0.05);
    if (!cue.name.startsWith('hit')) expect(cue.peak).toBeLessThan(1);
  }
  await page.keyboard.press('Escape');
  await page.click('#practice-btn');
  await page.click('#practice-free');
  await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match');
  await page.keyboard.press('Escape');
  await page.click('#dojo-tab-3');
  await visibleLevels(page,'35%','75%');
  await page.locator('#effects-row').focus();
  await page.keyboard.press('ArrowLeft');
  await visibleLevels(page,'35%','70%');
  await still('dojo');
  await page.reload();
  await page.click('#splash-screen');
  await page.click('#local-play-btn');
  await page.click('[data-count="2"]');
  await page.click('#lps-start-btn');
  await page.click('[data-ready-slot="0"]');
  await page.click('[data-stage-idx="0"]');
  await page.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match');
  await page.keyboard.press('Escape');
  await visibleLevels(page,'35%','70%');
  await page.locator('#volume-row').focus();
  await page.keyboard.press('ArrowRight');
  await visibleLevels(page,'40%','70%');
  await still('pause');
});
