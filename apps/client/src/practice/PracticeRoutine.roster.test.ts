import { describe, expect, it } from 'vitest';
import { CHARACTER_REGISTRY, INPUT_BITS as B, type CharacterId } from '@smash/shared';
import { decodeRoutine, MAX_ROUTINE_TICKS, PracticeRoutine, type RoutineFrame } from './PracticeRoutine.js';
import { dojoSimulationProfile } from './curriculum.js';

const neutral = { held: 0, pressed: 0, released: 0 };

// Each slot releases the two Attack sources in a different order.
function sequence(slot: number, mirrored: boolean): RoutineFrame[] {
  const direction = mirrored ? B.LEFT : B.RIGHT;
  const held = direction | B.ATTACK;
  const charge = {
    held, pressed: 0, released: 0, stickX: mirrored ? -.8 : .8, stickY: -.2,
    cStickX: mirrored ? -1 : 1, cStickY: .1, cStickTilt: false,
    faceAttackHeld: true, faceAttackPressed: false, rightStickHeld: true,
    smashAttack: true, smashSensitivity: -1 as const, jumpButtons: 0,
  };
  return [
    neutral,
    { ...charge, pressed: held, faceAttackPressed: true },
    ...Array.from({ length: 12 + slot }, () => charge),
    ...(slot === 1 ? [{ ...charge, faceAttackHeld: false }] :
        slot === 2 ? [{ ...charge, rightStickHeld: false, cStickX: undefined, cStickY: undefined }] : []),
    { ...neutral, released: held, faceAttackHeld: false, rightStickHeld: false },
    neutral,
  ];
}

describe.each(Object.keys(CHARACTER_REGISTRY) as CharacterId[])('%s Dojo version-1 routines', fighter => {
  it.each([1, 2, 3])('round-trips slot %i with exact charge and release ticks in both orientations', slot => {
    expect(dojoSimulationProfile(fighter)).toBe(fighter);
    const recorder = new PracticeRoutine();
    recorder.startRecording(fighter);
    const frames = sequence(slot, false);
    frames.forEach((frame, tick) => recorder.capture({ ...frame, playerId: 'local-p1', tick, seq: tick }));
    recorder.stop();
    const raw = JSON.stringify(recorder.tape);
    const tape = decodeRoutine(raw);
    expect(tape).toEqual({ version: 1, fighter, frames });
    const partner = new PracticeRoutine();
    partner.load(tape);
    for (const mirror of [false, true]) {
      partner.mirror = mirror;
      expect(partner.play()).toBe(true);
      sequence(slot, mirror).forEach((frame, i) => {
        const tick = 300 + i;
        expect(partner.next('local-p2', tick)).toEqual({ ...frame, playerId: 'local-p2', tick, seq: tick });
      });
    }
    expect(JSON.stringify(partner.tape)).toBe(raw);
  });
});

const legacy = { version: 1, fighter: 'velvet-reply', frames: [neutral] };

it('accepts old digital tapes at the limit, stripping unrelated state', () => {
  const frame = { ...neutral, tick: 200, playerId: 'wrong', stocks: 99, attackAim: { held: B.LEFT } };
  const frames = Array(MAX_ROUTINE_TICKS).fill(frame);
  const tape = decodeRoutine(JSON.stringify({ ...legacy, frames }));
  expect(tape?.frames).toHaveLength(MAX_ROUTINE_TICKS);
  expect(tape?.frames[0]).toStrictEqual(neutral);
  expect(decodeRoutine(JSON.stringify({ ...legacy, frames: [...frames, frame] }))).toBeNull();
  expect(decodeRoutine(' '.repeat(500_000) + JSON.stringify(legacy))).toBeNull();
});

it('rejects broken envelopes, unknown fighters, prototype keys and invalid input fields', () => {
  for (const raw of [null, '', '{', 'null', '42', '[]']) expect(decodeRoutine(raw)).toBeNull();
  for (const fighter of ['unknown', 'constructor', 'toString', '__proto__', null, ['swift'], 1]) {
    expect(decodeRoutine(JSON.stringify({ ...legacy, fighter }))).toBeNull();
  }
  for (const patch of [{ version: 2 }, { frames: null }, { frames: {} }]) {
    expect(decodeRoutine(JSON.stringify({ ...legacy, ...patch }))).toBeNull();
  }
  for (const patch of [
    { held: -1 }, { released: 4096 }, { pressed: .5 }, { stickX: '1' }, { stickY: 1.01 },
    { cStickX: -2 }, { cStickY: null }, { jumpButtons: 4 }, { smashSensitivity: 2 },
    { cStickTilt: 0 }, { rightStickHeld: 1 }, { faceAttackHeld: {} }, { faceAttackPressed: 'true' },
    { smashAttack: 1 },
  ]) {
    expect(decodeRoutine(JSON.stringify({ ...legacy, frames: [neutral, { ...neutral, ...patch }] }))).toBeNull();
  }
  for (const frame of [null, [], {}, { held: 0 }, false]) {
    expect(decodeRoutine(JSON.stringify({ ...legacy, frames: [frame] }))).toBeNull();
  }
});
