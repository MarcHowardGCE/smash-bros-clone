// Exercise the same held/pressed/released edges and error rates as a local CPU seat.
import { expect, it } from 'vitest';
import { GameEngine } from '@smash/engine/simulation';
import { getCharacterStats, getStageLayout, PlayerStateEnum, type GameState } from '@smash/shared';
import { AIPlayerController } from '../AIPlayerController.js';

for (const difficulty of ['easy', 'medium', 'hard'] as const) {
  it.each(['stage2', 'stage3', 'stage4', 'stage6', 'stage7', 'stage9', 'stage10'])(
    difficulty + ' CPU reaches the highest occupied platform on %s', stageId => {
      const fighter = stageId === 'stage3' ? 'abe-lincoln' : 'mrs-tasselbottom';
      const stage = getStageLayout(stageId);
      const top = [...stage.platforms].sort((a, b) => a.y - b.y)[0]!;
      const engine = new GameEngine({ stageId, playerIds: ['bot', 'target'],
        characterIds: { bot: fighter, target: 'all-rounder' } });
      const cpu = new AIPlayerController({ playerId: 'bot', slotIndex: 1, difficulty, seed: 1337,
        opponentPlayerIds: ['target'] });
      let state = (engine as unknown as { state: GameState }).state;
      for (const id of ['bot', 'target']) {
        const player = state.players[id]!;
        Object.assign(player, { state: PlayerStateEnum.IDLE, isGrounded: true,
          isInvincible: false, invincibilityFrames: 0, x: top.x + top.width / 2,
          y: (id === 'bot' ? stage.mainPlatform.y : top.y) - getCharacterStats(player.characterId).hurtboxRadius });
      }
      let intermediate = false;
      const radius = getCharacterStats(fighter).hurtboxRadius;
      for (let tick = 0; tick < 600 && !state.players.target!.percent; tick++) {
        cpu.observe(state);
        state = engine.tickGame(new Map([['bot', cpu.pollInput()], ['target', null]]));
        engine.clearHitEvents();
        const p = state.players.bot!;
        if (p.isGrounded && p.y + radius > top.y && p.y + radius < stage.mainPlatform.y) intermediate = true;
      }
      expect(state.players.target!.percent).toBeGreaterThan(0);
      expect(intermediate).toBe(fighter === 'mrs-tasselbottom');
      expect(state.players.bot!.stocks).toBe(3);
    },
  );
}
