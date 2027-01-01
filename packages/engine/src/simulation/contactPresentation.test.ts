import { expect, it } from 'vitest';
import { INPUT_BITS as B, type InputEvent } from '@smash/shared';
import { GameEngine } from './GameEngine.js';
import { encodeCheckpoint } from '../checkpointCodec.js';

for (const kind of ['light', 'heavy', 'block', 'parry']) {
  it('keeps ' + kind + ' presentation through zero-damage practice and checkpoint restore', () => {
    const options = {
      playerIds: ['a','b'], practice: true,
      characterIds: {a: 'zane-corvo', b: 'velvet-reply'} as const,
    };
    const engine = new GameEngine(options);
    engine.setPracticeSpawn('close');
    engine.resetPractice();
    const last = new Map<string, number>();
    const step = (a: number, b: number) => {
      const tick = engine.getCurrentTick();
      const inputs = new Map<string,InputEvent>();
      for (const playerId of options.playerIds) {
        const held = playerId === 'a' ? a : b;
        const prior = last.get(playerId) ?? 0;
        inputs.set(playerId,{tick,seq:tick,playerId,held,pressed:held & ~prior,released:prior & ~held});
        last.set(playerId,held);
      }
      engine.tickGame(inputs);
    };
    const guarding = kind === 'block' || kind === 'parry';
    for (let i = 0; i < 8; i++) step(0, guarding ? B.SHIELD : 0);
    step(kind === 'heavy' ? B.RIGHT | B.SHIELD | B.ATTACK : B.ATTACK, guarding ? B.SHIELD : 0);
    for (let i = 0; i < 20 && !engine.getSnapshot(0,{}).hitEvents.length; i++) step(0,kind === 'block' ? B.SHIELD : 0);
    const hits = engine.getSnapshot(0,{}).hitEvents;
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({damage:0,contact:kind});
    if (guarding) expect(hits[0]?.impactPoint).toBeUndefined();
    else expect(hits[0]?.impactPoint?.y).toBeLessThan(hits[0]!.worldY);
    const restored = new GameEngine(options);
    restored.restoreEncodedCheckpoint(encodeCheckpoint(engine.createCheckpoint()));
    expect(restored.getSnapshot(0,{}).hitEvents).toStrictEqual(hits);
  });
}
