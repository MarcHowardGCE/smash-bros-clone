import { describe, expect, it } from 'vitest';
import {
  BOT_DIFFICULTY_PRESETS,
  INPUT_BITS,
  MoveId,
  PlayerStateEnum,
  type GameState,
  type PlayerState,
} from '@smash/shared';
import { createBotMemory, decideBotInput, selectTarget, type BotMemory } from './botAI.js';

function createPlayerFixture(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 'player',
    slotIndex: 0,
    x: 640,
    y: 400,
    vx: 0,
    vy: 0,
    facing: 1,
    state: 'Idle',
    stateFrame: 0,
    hitlagFramesRemaining: 0,
    hitstunFramesRemaining: 0,
    isTumbling: false,
    techWindowFrames: 0,
    techLockoutFrames: 0,

    landingLagFrames: 0,
    percent: 0,
    stocks: 3,
    isGrounded: true,
    isKnockedOut: false,
    hasDoubleJump: true,
    hasAirDodge: true,
    wallJumpStreak: 0,
    isFastFalling: false,
    isInvincible: false,
    invincibilityFrames: 0,
    isShielding: false,
    shieldHealth: 100,
    shieldStunFrames: 0,
    isGrabbing: false,
    grabbedPlayerId: null,
    ledgeId: null,
    activeHitbox: null,
    currentMoveId: null,
    staleMoveQueue: [],
    hitPlayerIds: new Set(),
    chargeFrames: 0,
    respawnTimer: 0,
    airDodgeDirection: null,
    ...overrides,
  };
}

function createState(self: PlayerState, opponent: PlayerState): GameState {
  return {
    tick: 0,
    players: {
      [self.id]: self,
      [opponent.id]: opponent,
    },
    matchPhase: 'match',
    winnerId: null,
    ledges: {},
  };
}

function createStateWithPlayers(players: PlayerState[]): GameState {
  return {
    tick: 0,
    players: Object.fromEntries(players.map((player) => [player.id, player])),
    matchPhase: 'match',
    winnerId: null,
    ledges: {},
  };
}

function makeHitbox(): NonNullable<PlayerState['activeHitbox']> {
  return {
    offsetX: 0,
    offsetY: 0,
    radius: 20,
    damage: 3,
    baseKnockback: 2,
    knockbackGrowth: 30,
    knockbackAngle: 30,
    hitlagFrames: 3,
    priority: 1,
  };
}

describe('createBotMemory', () => {
  it('returns seed-backed rng state', () => {
    expect(createBotMemory(1234)).toEqual({ rngState: 1234 });
  });
});

describe('decideBotInput', () => {
  it('continues the drop while braking on the first airborne tick on World 6', () => {
    const self = createPlayerFixture({ id:'bot', characterId:'mrs-tasselbottom', x:945, y:331,
      vx:5, vy:0, isGrounded:false, state:PlayerStateEnum.AIRBORNE });
    const opponent = createPlayerFixture({ id:'opponent', x:1025, y:490 });
    const pick = (y:number) => decideBotInput(
      { ...createState({ ...self,y },opponent), stageId:'stage6' }, self.id, opponent.id,
      { ...BOT_DIFFICULTY_PRESETS.medium, executionErrorRate:0 }, createBotMemory(18)).bits;
    expect(pick(331)).toBe(INPUT_BITS.DOWN | INPUT_BITS.LEFT);
    expect(pick(337)).toBe(INPUT_BITS.LEFT);
    expect(pick(320)).toBe(INPUT_BITS.LEFT);
  });

  it.each([1,-1] as const)('uses the actual tilt reach from a standing start (%i)', facing => {
    const decide = (characterId: PlayerState['characterId'], gap: number) => {
      const self = createPlayerFixture({ id:'bot', characterId, state:PlayerStateEnum.IDLE, x:640, y:472, facing });
      const opponent = createPlayerFixture({ id:'opponent', characterId:'all-rounder', x:640+gap*facing, y:472 });
      return decideBotInput(createState(self,opponent), self.id, opponent.id,
        { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate:0 }, createBotMemory(18)).bits;
    };
    const toward = facing === 1 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;
    expect(decide('mr-wrong', 64)).toBe(toward | INPUT_BITS.ATTACK);
    expect(decide('velvet-reply', 56)).toBe(toward | INPUT_BITS.ATTACK);
    expect(decide('zane-corvo', 56)).toBe(toward);
    expect(decide('velvet-reply', 42)).toBe(toward);
  });

  it.each([1,-1] as const)('protects the edge and throws outward on side %i', facing => {
    const self = createPlayerFixture({ id:'bot', facing, x:640 - facing*426, y:472 });
    const opponent = createPlayerFixture({ id:'opponent', x:640 - facing*480, y:610, isGrounded:false });
    const decide = (changes:Partial<PlayerState>) => decideBotInput(
      { ...createState({ ...self, ...changes }, opponent), stageId:'stage1' }, self.id, opponent.id,
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate:0 }, createBotMemory(18)).bits;
    const inward = facing > 0 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;
    const outward = facing > 0 ? INPUT_BITS.LEFT : INPUT_BITS.RIGHT;
    expect(decide({})).toBe(0);
    expect(decide({vx:-5*facing})).toBe(inward);
    expect(decide({isGrounded:false, y:355, vx:-5*facing})).toBe(inward);
    expect(decide({isGrounded:false, x:opponent.x, vy:-4, hasDoubleJump:false})).toBe(inward);
    const hold = { state:PlayerStateEnum.GRAB_HOLDING, isGrabbing:true, grabbedPlayerId:opponent.id };
    expect(decide(hold)).toBe(0);
    expect(decide({ ...hold, stateFrame:1 })).toBe(outward);
    expect(decide({ ...hold, stateFrame:1, x:640 })).toBe(inward);
  });

  it('returns no input and unchanged memory during self hitstun (rule 1)', () => {
    const self = createPlayerFixture({ id: 'bot', hitstunFramesRemaining: 5 });
    const opponent = createPlayerFixture({ id: 'opponent' });
    const state = createState(self, opponent);
    const memory = createBotMemory(7);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      BOT_DIFFICULTY_PRESETS.hard,
      memory
    );

    expect(result).toEqual({ bits: 0, memory });
  });

  it('returns no input and unchanged memory during self respawn (rule 1)', () => {
    const self = createPlayerFixture({ id: 'bot', respawnTimer: 60 });
    const opponent = createPlayerFixture({ id: 'opponent' });
    const state = createState(self, opponent);
    const memory = createBotMemory(7);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      BOT_DIFFICULTY_PRESETS.hard,
      memory
    );

    expect(result).toEqual({ bits: 0, memory });
  });

  it('recovers toward center with jump when off-stage and double jump is available (rule 2)', () => {
    const self = createPlayerFixture({ id: 'bot', x: 100, y: 600, hasDoubleJump: true });
    const opponent = createPlayerFixture({ id: 'opponent' });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(7)
    );

    expect((result.bits & INPUT_BITS.RIGHT) !== 0).toBe(true);
    expect((result.bits & INPUT_BITS.JUMP) !== 0).toBe(true);
  });

  it('recovers toward center with special when off-stage and no double jump (rule 2)', () => {
    const self = createPlayerFixture({ id: 'bot', x: 100, y: 600, hasDoubleJump: false });
    const opponent = createPlayerFixture({ id: 'opponent' });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(7)
    );

    expect((result.bits & INPUT_BITS.RIGHT) !== 0).toBe(true);
    expect((result.bits & INPUT_BITS.SPECIAL) !== 0).toBe(true);
  });

  it('uses ledge climb directional mapping on high quality when roll falls into climb bucket (rule 3)', () => {
    const self = createPlayerFixture({ id: 'bot', x: 500, ledgeId: 'ledge-left' });
    const opponent = createPlayerFixture({ id: 'opponent' });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(0)
    );

    expect(result.bits).toBe(INPUT_BITS.RIGHT);
  });

  it('uses ledge shield mapping when decision roll is in roll bucket (rule 3)', () => {
    const self = createPlayerFixture({ id: 'bot', x: 500, ledgeId: 'ledge-left' });
    const opponent = createPlayerFixture({ id: 'opponent' });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(1)
    );

    expect(result.bits).toBe(INPUT_BITS.SHIELD);
  });

  it('uses ledge attack mapping when decision roll is in attack bucket (rule 3)', () => {
    const self = createPlayerFixture({ id: 'bot', x: 500, ledgeId: 'ledge-left' });
    const opponent = createPlayerFixture({ id: 'opponent' });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(4)
    );

    expect(result.bits).toBe(INPUT_BITS.ATTACK);
  });

  it('shields when incoming threat reaches hard reaction delay and no fumble occurs (rule 4)', () => {
    const self = createPlayerFixture({ id: 'bot', x: 640, y: 400 });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 700,
      y: 400,
      currentMoveId: MoveId.JAB,
      stateFrame: 6,
      activeHitbox: makeHitbox(),
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(7)
    );

    expect((result.bits & INPUT_BITS.SHIELD) !== 0).toBe(true);
  });

  it('weights a fresh guard by difficulty, respects reaction delay and keeps an existing guard', () => {
    const self = createPlayerFixture({ id: 'bot', x: 640 });
    const threat = createPlayerFixture({
      id: 'opponent', x: 700, currentMoveId: MoveId.JAB, activeHitbox: makeHitbox(),
    });
    function defend(level: keyof typeof BOT_DIFFICULTY_PRESETS, age: number, seed: number, guarding = false) {
      // Isolate the decision with a sustained threat. Jab startup is three ticks.
      const state = createState({ ...self, isShielding: guarding }, { ...threat, stateFrame: age + 3 });
      return decideBotInput(state, 'bot', 'opponent', BOT_DIFFICULTY_PRESETS[level], createBotMemory(seed)).bits;
    }
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const delay = BOT_DIFFICULTY_PRESETS[level].reactionDelayFrames;
      expect(defend(level, delay - 1, 18) & INPUT_BITS.SHIELD).toBe(0);
      expect(defend(level, delay, 18)).toBe(INPUT_BITS.SHIELD);
      // Seed 134 draws 0.63 for the choice and 0.68 for execution.
      expect(defend(level, delay, 134)).toBe(level === 'easy' ? 0 : INPUT_BITS.SHIELD);
      expect(defend(level, delay, 123)).toBe(0);
      expect(defend(level, delay, 134, true)).toBe(INPUT_BITS.SHIELD);
      expect(defend(level, delay, 0)).toBe(0); // A shield choice can still fumble.
    }
  });

  it('commits to a reachable platform, changes sides after misses and forgets interrupted routes', () => {
    const start = createPlayerFixture({ id: 'bot', characterId: 'mrs-tasselbottom', x: 640, y: 486 });
    const top = createPlayerFixture({ id: 'opponent', x: 640, y: 232 });
    function step(self: PlayerState, memory: BotMemory, opponent = top) {
      return decideBotInput({ ...createState(self, opponent), stageId: 'stage4' }, self.id, opponent.id,
        BOT_DIFFICULTY_PRESETS.hard, memory);
    }
    const first = step(start, createBotMemory(1337));
    expect(first.bits).toBe(INPUT_BITS.LEFT);
    expect(first.memory.pursuit?.landing).toBe('platform-0');
    const air = { ...start, isGrounded: false, state: PlayerStateEnum.AIRBORNE, vy: -1, y: 386, x: 440 };
    const mid = step(air, first.memory);
    expect(mid.memory.pursuit?.landing).toBe('platform-0');
    expect(mid.bits & INPUT_BITS.RIGHT).toBe(0);
    const retry = step(start, mid.memory);
    expect(retry.memory.pursuit?.misses).toBe(1);
    const otherSide = step(start, step(air, retry.memory).memory);
    expect(otherSide.memory.pursuit?.landing).toBe('platform-2');
    const landed = step({ ...start, x: 365, y: 321 }, mid.memory);
    expect(landed.memory.pursuit).toMatchObject({ landing: 'platform-1', misses: 0 });

    for (const changed of [{ hitstunFramesRemaining: 6 }, { respawnTimer: 6 }, { isKnockedOut: true }]) {
      expect(step({ ...air, ...changed }, mid.memory)).toEqual({ bits: 0, memory: { rngState: mid.memory.rngState } });
    }
    expect(step(air, mid.memory, { ...top, id: 'new' }).memory.pursuit).toBeUndefined();
    expect(step(air, mid.memory, { ...top, isGrounded: false }).memory.pursuit).toBeUndefined();
  });

  it('does not dive through the destination or spend up special on a safe landing', () => {
    const self = createPlayerFixture({ id: 'bot', characterId: 'mrs-tasselbottom', x: 591, y: 194,
      isGrounded: false, hasDoubleJump: false, vy: 8, state: PlayerStateEnum.AIRBORNE });
    const opponent = createPlayerFixture({ id: 'opponent', x: 595, y: 232 });
    const memory = { rngState: 18, pursuit: { targetId: opponent.id, landing: 'platform-1',
      goal: 'platform-1', airborne: true, misses: 0 } };
    const decide = (p: PlayerState) => decideBotInput({ ...createState(p, opponent), stageId: 'stage4' },
      p.id, opponent.id, BOT_DIFFICULTY_PRESETS.hard, memory);
    expect(decide(self).memory.pursuit).toEqual(memory.pursuit);
    expect(decide(self).bits & (INPUT_BITS.DOWN | INPUT_BITS.SPECIAL)).toBe(0);
    expect(decide({ ...self, y: 225 }).bits & INPUT_BITS.SPECIAL).toBe(0);
    expect(decide({ ...self, x: 520, y: 225 }).bits).toBe(INPUT_BITS.RIGHT | INPUT_BITS.UP | INPUT_BITS.SPECIAL);
  });

  it('can choose punish grab branch for high quality when in punish window (rule 5)', () => {
    const self = createPlayerFixture({ id: 'bot' });
    const opponent = createPlayerFixture({
      id: 'opponent',
      currentMoveId: MoveId.JAB,
      stateFrame: 5,
      isInvincible: false,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(4)
    );

    expect(result.bits).toBe(INPUT_BITS.GRAB);
  });

  it('does not punish invincible opponent even in punish window', () => {
    const self = createPlayerFixture({ id: 'bot' });
    const opponent = createPlayerFixture({
      id: 'opponent',
      currentMoveId: MoveId.JAB,
      stateFrame: 5,
      isInvincible: true,
    });
    const state = createState(self, opponent);
    const memory = createBotMemory(12);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      BOT_DIFFICULTY_PRESETS.hard,
      memory
    );

    expect(result).toEqual({ bits: 0, memory });
    expect(result.bits).not.toBe(INPUT_BITS.ATTACK);
  });

  it('edge-guard offense: high-quality aggressive roll jumps from IDLE with jump-only input', () => {
    const self = createPlayerFixture({
      id: 'bot',
      state: PlayerStateEnum.IDLE,
      x: 640,
      y: 500,
      isGrounded: true,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 100,
      y: 600,
      state: PlayerStateEnum.AIRBORNE,
      isGrounded: false,
      respawnTimer: 60,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(0)
    );

    expect(result.bits).toBe(INPUT_BITS.JUMP);
  });

  it('edge-guard offense: high-quality aggressive roll jumps from RUN with direction|jump input', () => {
    const self = createPlayerFixture({
      id: 'bot',
      state: PlayerStateEnum.RUN,
      x: 640,
      y: 500,
      isGrounded: true,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 100,
      y: 600,
      state: PlayerStateEnum.AIRBORNE,
      isGrounded: false,
      respawnTimer: 60,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(0)
    );

    expect(result.bits).toBe(INPUT_BITS.LEFT | INPUT_BITS.JUMP);
  });

  it('edge-guard offense: passive roll walks to ledge with direction-only input', () => {
    const self = createPlayerFixture({
      id: 'bot',
      state: PlayerStateEnum.RUN,
      x: 640,
      y: 500,
      isGrounded: true,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 100,
      y: 600,
      state: PlayerStateEnum.AIRBORNE,
      isGrounded: false,
      respawnTimer: 60,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(4)
    );

    expect(result.bits).toBe(INPUT_BITS.LEFT);
  });

  it('edge-guard offense safety gate: airborne self does not trigger jump while opponent is off-stage', () => {
    const self = createPlayerFixture({
      id: 'bot',
      state: PlayerStateEnum.AIRBORNE,
      x: 640,
      y: 480,
      isGrounded: false,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 100,
      y: 600,
      state: PlayerStateEnum.AIRBORNE,
      isGrounded: false,
      respawnTimer: 60,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(0)
    );

    expect((result.bits & INPUT_BITS.JUMP) !== 0).toBe(false);
  });

  it('approaches opponent when no higher-priority rule matches (rule 6)', () => {
    const self = createPlayerFixture({ id: 'bot', x: 640, y: 400 });
    const opponent = createPlayerFixture({ id: 'opponent', x: 900, y: 400, respawnTimer: 60 });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.medium, executionErrorRate: 0 },
      createBotMemory(10)
    );

    expect(result.bits).toBe(INPUT_BITS.RIGHT);
    expect((result.bits & INPUT_BITS.JUMP) !== 0).toBe(false);
  });

  it('platform jump: IDLE state outputs jump only when opponent is 150px above and reachable', () => {
    const self = createPlayerFixture({
      id: 'bot',
      state: PlayerStateEnum.IDLE,
      x: 640,
      y: 500,
      isGrounded: true,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 700,
      y: 350,
      isGrounded: true,
      respawnTimer: 60,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(22)
    );

    expect(result.bits).toBe(INPUT_BITS.JUMP);
  });

  it('platform jump: RUN state outputs direction|jump when opponent is 150px above and reachable', () => {
    const self = createPlayerFixture({
      id: 'bot',
      state: PlayerStateEnum.RUN,
      x: 640,
      y: 500,
      isGrounded: true,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 700,
      y: 350,
      isGrounded: true,
      respawnTimer: 60,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(23)
    );

    expect(result.bits).toBe(INPUT_BITS.RIGHT | INPUT_BITS.JUMP);
  });

  it('platform jump: flat ground does not jump and keeps normal approach direction', () => {
    const self = createPlayerFixture({
      id: 'bot',
      state: PlayerStateEnum.IDLE,
      x: 640,
      y: 500,
      isGrounded: true,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 900,
      y: 500,
      isGrounded: true,
      respawnTimer: 60,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(24)
    );

    expect(result.bits).toBe(INPUT_BITS.RIGHT);
  });

  it('platform jump: airborne opponent above does not trigger jump', () => {
    const self = createPlayerFixture({
      id: 'bot',
      state: PlayerStateEnum.IDLE,
      x: 640,
      y: 500,
      isGrounded: true,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 900,
      y: 350,
      isGrounded: false,
      respawnTimer: 60,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(25)
    );

    expect(result.bits).toBe(INPUT_BITS.RIGHT);
  });

  it('platform jump: opponent only 77px above does not trigger jump', () => {
    const self = createPlayerFixture({
      id: 'bot',
      state: PlayerStateEnum.IDLE,
      x: 640,
      y: 500,
      isGrounded: true,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 900,
      y: 423,
      isGrounded: true,
      respawnTimer: 60,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 0 },
      createBotMemory(26)
    );

    expect(result.bits).toBe(INPUT_BITS.RIGHT);
  });

  it('fumbles to neutral input when executionErrorRate is 1.0', () => {
    const self = createPlayerFixture({ id: 'bot' });
    const opponent = createPlayerFixture({
      id: 'opponent',
      currentMoveId: MoveId.JAB,
      stateFrame: 5,
      isInvincible: false,
    });
    const state = createState(self, opponent);

    const result = decideBotInput(
      state,
      'bot',
      'opponent',
      { ...BOT_DIFFICULTY_PRESETS.hard, executionErrorRate: 1 },
      createBotMemory(0)
    );

    expect(result.bits).toBe(0);
  });

  it('is deterministic for byte-identical input state and memory', () => {
    const self = createPlayerFixture({
      id: 'bot',
      x: 640,
      y: 400,
    });
    const opponent = createPlayerFixture({
      id: 'opponent',
      x: 700,
      y: 400,
      currentMoveId: MoveId.JAB,
      stateFrame: 6,
      activeHitbox: makeHitbox(),
    });
    const state = createState(self, opponent);
    const memory: BotMemory = { rngState: 7 };

    const resultA = decideBotInput(
      state,
      'bot',
      'opponent',
      BOT_DIFFICULTY_PRESETS.hard,
      memory
    );
    const resultB = decideBotInput(
      state,
      'bot',
      'opponent',
      BOT_DIFFICULTY_PRESETS.hard,
      memory
    );

    expect(resultA).toEqual(resultB);
  });
});

describe('selectTarget', () => {
  it('selects nearest alive candidate when other factors are equal', () => {
    const bot = createPlayerFixture({ id: 'bot', x: 640, y: 400 });
    const near = createPlayerFixture({ id: 'p1', x: 660, y: 400, percent: 0, stocks: 3 });
    const mid = createPlayerFixture({ id: 'p2', x: 760, y: 400, percent: 0, stocks: 3 });
    const far = createPlayerFixture({ id: 'p3', x: 940, y: 400, percent: 0, stocks: 3 });

    const state = createStateWithPlayers([bot, near, mid, far]);

    expect(selectTarget(state, 'bot', ['p1', 'p2', 'p3'], 3)).toBe('p1');
  });

  it('prefers threatening candidate over slightly nearer non-threatening candidate', () => {
    const bot = createPlayerFixture({ id: 'bot', x: 640, y: 400 });
    const nearNonThreat = createPlayerFixture({
      id: 'p1',
      x: 660,
      y: 400,
      percent: 10,
      stocks: 3,
      currentMoveId: null,
      activeHitbox: null,
    });
    const threat = createPlayerFixture({
      id: 'p2',
      x: 700,
      y: 400,
      percent: 10,
      stocks: 3,
      currentMoveId: MoveId.JAB,
      stateFrame: 10,
      activeHitbox: makeHitbox(),
    });

    const state = createStateWithPlayers([bot, nearNonThreat, threat]);

    expect(selectTarget(state, 'bot', ['p1', 'p2'], 3)).toBe('p2');
  });

  it('ignores knocked-out or respawning candidates even if they are nearest', () => {
    const bot = createPlayerFixture({ id: 'bot', x: 640, y: 400 });
    const nearestRespawning = createPlayerFixture({
      id: 'p1',
      x: 645,
      y: 400,
      isKnockedOut: false,
      respawnTimer: 120,
    });
    const nearestKnockedOut = createPlayerFixture({
      id: 'p2',
      x: 650,
      y: 400,
      isKnockedOut: true,
      respawnTimer: 0,
    });
    const aliveFarther = createPlayerFixture({
      id: 'p3',
      x: 760,
      y: 400,
      isKnockedOut: false,
      respawnTimer: 0,
    });

    const state = createStateWithPlayers([bot, nearestRespawning, nearestKnockedOut, aliveFarther]);

    expect(selectTarget(state, 'bot', ['p1', 'p2', 'p3'], 3)).toBe('p3');
  });

  it('returns null when no alive candidates exist', () => {
    const bot = createPlayerFixture({ id: 'bot', x: 640, y: 400 });
    const downed = createPlayerFixture({ id: 'p1', isKnockedOut: true, respawnTimer: 60 });
    const state = createStateWithPlayers([bot, downed]);

    expect(selectTarget(state, 'bot', [], 3)).toBeNull();
    expect(selectTarget(state, 'bot', ['p1'], 3)).toBeNull();
  });

  it('is deterministic for identical input state and candidates', () => {
    const bot = createPlayerFixture({ id: 'bot', x: 640, y: 400 });
    const a = createPlayerFixture({ id: 'p1', x: 740, y: 400, percent: 20, stocks: 2 });
    const b = createPlayerFixture({ id: 'p2', x: 740, y: 400, percent: 20, stocks: 2 });
    const state = createStateWithPlayers([bot, a, b]);

    const resultA = selectTarget(state, 'bot', ['p1', 'p2'], 3);
    const resultB = selectTarget(state, 'bot', ['p1', 'p2'], 3);

    expect(resultA).toBe(resultB);
  });
});
