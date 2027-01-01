import { expect, it } from 'vitest';
import { STAGE_LAYOUTS } from '@smash/shared';
import { GameEngine } from './GameEngine.js';

const ids = ['one', 'two', 'three', 'four'];

it.each(Object.keys(STAGE_LAYOUTS))('keeps four idle players apart on %s at entry, landing and respawn', stageId => {
  const engine = new GameEngine({ stageId, playerIds: ids });
  const entry = engine.createCheckpoint().data.state.players;
  const positions = ids.map(id => entry[id]!.x);
  const sorted = [...positions].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) {
    expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThanOrEqual(100);
  }
  for (let tick = 0; tick < 90; tick++) engine.tickGame(new Map());
  const checkpoint = engine.createCheckpoint();
  for (const id of ids) {
    const player = checkpoint.data.state.players[id]!;
    expect(player.isGrounded).toBe(true);
    expect(player.x).toBe(entry[id]!.x);
    player.y = STAGE_LAYOUTS[stageId]!.blastBottom + 100;
    player.isGrounded = false;
  }
  engine.restoreCheckpoint(checkpoint);
  const respawning = engine.tickGame(new Map()).players;
  for (const id of ids) {
    expect(respawning[id]!.respawnTimer).toBeGreaterThan(0);
    expect(respawning[id]!.x).toBe(entry[id]!.x);
  }
});

it('preserves the original two- and three-seat Neighborhood starts', () => {
  const expected = [[415, 400], [865, 400], [640, 300]];
  for (const count of [2, 3]) {
    const playerIds = ids.slice(0, count);
    const engine = new GameEngine({ playerIds });
    const players = engine.createCheckpoint().data.state.players;
    expect(playerIds.map(id => [players[id]!.x, players[id]!.y])).toEqual(expected.slice(0, count));
  }
});
