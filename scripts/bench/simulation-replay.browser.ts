import { GameEngine } from '../../packages/engine/dist/simulation/GameEngine.js';
import { encodeCheckpoint, decodeCheckpoint, checkpointFingerprint } from '../../packages/engine/dist/checkpointCodec.js';
import type { InputEvent } from '../../packages/shared/dist/index.js';

// Private test bundle; never included by the application entry point.
(window as unknown as { replaySimulation: unknown }).replaySimulation = (wire: string, frames: [string, InputEvent | null][][]) => {
  const checkpoint = decodeCheckpoint(wire) as ReturnType<GameEngine['createCheckpoint']>;
  const engine = new GameEngine({ playerIds: Object.keys(checkpoint.data.state.players),
    stageId: checkpoint.config.stageId, practice: checkpoint.config.practice });
  engine.restoreEncodedCheckpoint(wire);
  const fingerprints: string[] = [];
  for (const frame of frames) {
    engine.tickGame(new Map(frame));
    fingerprints.push(checkpointFingerprint(engine.createCheckpoint()));
  }
  return { fingerprints, final: encodeCheckpoint(engine.createCheckpoint()) };
};
