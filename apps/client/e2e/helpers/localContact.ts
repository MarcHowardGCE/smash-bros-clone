import { expect, type Page } from '@playwright/test';

// Step the real local match at contact boundaries. Only the Vite test response
// replaces the controllers' input stream. Physics, events, sound and drawing run normally.
export async function installFixture(page: Page, muted: boolean) {
  await page.addInitScript(silent => {
    localStorage.setItem('smash:audio-prefs', JSON.stringify({volume:0.2, effectsVolume:0.65, muted:silent}));
    const play = HTMLMediaElement.prototype.play;
    (window as any).sounds = [];
    HTMLMediaElement.prototype.play = function () {
      if (this.src.includes('/audio/sfx/')) (window as any).sounds.push([this.src.split('/').pop(),this.volume]);
      return play.call(this);
    };
  }, muted);
  await page.route('**/src/main.ts', async route => {
    const response = await route.fetch();
    const source = await response.text();
    const fixture = `testContact: ({start, positions, frames}) => {
      const match = localMatch;
      if (start) {
        match.stop();
        for (const controller of match.controllers) {
          controller.held = 0;
          controller.observe = undefined;
          controller.pollInput = () => {
            const held = controller.buttons || 0, previous = controller.held;
            controller.held = held;
            const tick = match.engine.getCurrentTick();
            return {tick, seq:tick, playerId:controller.playerId, held, pressed:held & ~previous, released:previous & ~held};
          };
        }
      }
      const floor = getStageLayout(selectedStage.id).mainPlatform;
      const players = Object.values(match.engine.state.players);
      if (positions) {
        for (const p of players) {
          const slot = p.slotIndex;
          match.forcePosition(p.id, positions[slot], floor.y - getCharacterStats(p.characterId).hurtboxRadius - 2);
          Object.assign(match.engine.state.players[p.id], {
            facing:slot%2 ? -1 : 1, isInvincible:false, invincibilityFrames:0,
            percent: slot === 1 ? 0 : 110 + slot, stocks:3-slot%3,
          });
        }
      }
      const hits = [];
      for (const buttons of frames) {
        match.controllers.forEach((c,i) => c.buttons = buttons[i] || 0);
        match.tick();
        hits.push(...match.getLatestSnapshot().hitEvents);
      }
      const art = window.__smashDebug.getArtState();
      return {
        hits, impacts:art.impacts, sounds:window.sounds.splice(0), markers:art.players,
        states:Object.values(match.getLatestSnapshot().players).map(p => [p.state,p.x,p.y,p.currentMoveId,p.shieldReaction])
      };
    },`;
    const injected = source.replace('getArtState:',fixture + 'getArtState:');
    expect(injected).not.toBe(source);
    await route.fulfill({response, body:injected});
  });
}
