import { describe, expect, it } from 'vitest';
import {
	INPUT_BITS,
	getCharacterStats,
	getStageLayout,
	MoveId,
	PHYSICS,
	type GameState,
	type InputEvent,
	type PlayerId,
	type PlayerState,
	PlayerStateEnum,
} from '@smash/shared';
import { getMoveData } from '@smash/engine';
import { GameEngine } from './GameEngine.js';

function makeInput(playerId: PlayerId, bits = 0): InputEvent {
	return {
		tick: 0,
		seq: 0,
		playerId,
		held: bits,
		pressed: bits,
		released: 0,
	};
}

function createEngine(playerIds: PlayerId[] = ['p1', 'p2']): GameEngine {
	return new GameEngine({ playerIds });
}

function getMutableState(engine: GameEngine): GameState {
	return (engine as unknown as { state: GameState }).state;
}

function primePlayer(
	engine: GameEngine,
	playerId: PlayerId,
	overrides: Partial<PlayerState>,
): void {
	const state = getMutableState(engine);
	const player = state.players[playerId];

	if (!player) {
		throw new Error(`Unknown player: ${playerId}`);
	}

	state.players[playerId] = {
		...player,
		...overrides,
	};
}

function tick(
	engine: GameEngine,
	inputs: Partial<Record<PlayerId, InputEvent | null>> = {},
): GameState {
	const playerIds = Object.keys(getMutableState(engine).players) as PlayerId[];
	const inputMap = new Map<PlayerId, InputEvent | null>();

	for (const playerId of playerIds) {
		inputMap.set(playerId, inputs[playerId] ?? null);
	}

	return engine.tickGame(inputMap);
}

function primeGrabHoldingPair(engine: GameEngine, attackerFacing: 1 | -1 = 1): void {
	primePlayer(engine, 'p1', {
		x: 640,
		y: 472,
		facing: attackerFacing,
		state: PlayerStateEnum.GRAB_HOLDING,
		stateFrame: 10,
		isGrounded: true,
		isGrabbing: true,
		grabbedPlayerId: 'p2',
		vx: 0,
		vy: 0,
		hitlagFramesRemaining: 0,
		hitstunFramesRemaining: 0,
		activeHitbox: null,
		currentMoveId: null,
		hitPlayerIds: new Set<string>(),
	});

	primePlayer(engine, 'p2', {
		x: 640 + PHYSICS.GRAB_OFFSET_X * attackerFacing,
		y: 472,
		state: PlayerStateEnum.GRAB_HOLDING,
		stateFrame: 10,
		isGrounded: true,
		isGrabbing: true,
		vx: 0,
		vy: 0,
		hitlagFramesRemaining: 0,
		hitstunFramesRemaining: 0,
		activeHitbox: null,
		currentMoveId: null,
		hitPlayerIds: new Set<string>(),
	});
}

function tickUntil(
	engine: GameEngine,
	predicate: (state: GameState) => boolean,
	maxTicks = 40,
): GameState {
	let state = tick(engine, { p1: null, p2: null });
	for (let i = 0; i < maxTicks; i += 1) {
		if (predicate(state)) {
			return state;
		}
		state = tick(engine, { p1: null, p2: null });
	}
	return state;
}

describe('GameEngine grab integration', () => {
	it('generates ATTACK-routed grab hitbox on active frames', () => {
		const engine = createEngine(['p1', 'p2']);

		primePlayer(engine, 'p1', {
			x: 640,
			y: 472,
			state: PlayerStateEnum.IDLE,
			stateFrame: 0,
			isGrounded: true,
			hitlagFramesRemaining: 0,
			hitstunFramesRemaining: 0,
			isInvincible: false,
			invincibilityFrames: 0,
			activeHitbox: null,
			currentMoveId: null,
		});

		let state = tick(engine, { p1: makeInput('p1', INPUT_BITS.GRAB) });
		let player = state.players.p1;
		expect(player?.state).toBe(PlayerStateEnum.ATTACK);
		expect(player?.currentMoveId).toBe(MoveId.GRAB);

		for (let frame = 0; frame < 8; frame += 1) {
			state = tick(engine, { p1: null, p2: null });
			player = state.players.p1;
			if (player?.activeHitbox) {
				break;
			}
		}

		expect(player?.currentMoveId).toBe(MoveId.GRAB);
		expect(player?.activeHitbox).not.toBeNull();
		expect(player?.activeHitbox?.offsetX).toBe(26);
	});

	it('connecting ATTACK-routed grab forces both players into GRAB_HOLDING', () => {
		const engine = createEngine(['p1', 'p2']);

		primePlayer(engine, 'p1', {
			x: 640,
			y: 300,
			facing: 1,
			state: PlayerStateEnum.ATTACK,
			stateFrame: 5,
			isGrounded: true,
			hitlagFramesRemaining: 0,
			hitstunFramesRemaining: 0,
			isInvincible: false,
			invincibilityFrames: 0,
			currentMoveId: MoveId.GRAB,
			activeHitbox: null,
			hitPlayerIds: new Set<string>(),
		});

		primePlayer(engine, 'p2', {
			x: 670,
			y: 300,
			state: PlayerStateEnum.IDLE,
			stateFrame: 0,
			isGrounded: true,
			hitlagFramesRemaining: 0,
			hitstunFramesRemaining: 0,
			isInvincible: false,
			invincibilityFrames: 0,
			isGrabbing: false,
		});

		const state = tick(engine, { p1: null, p2: null });
		const attacker = state.players.p1;
		const victim = state.players.p2;

		expect(attacker?.state).toBe(PlayerStateEnum.GRAB_HOLDING);
		expect(victim?.state).toBe(PlayerStateEnum.GRAB_HOLDING);
		expect(attacker?.stateFrame).toBe(0);
		expect(victim?.stateFrame).toBe(0);
		expect(attacker?.isGrabbing).toBe(true);
		expect(attacker?.grabbedPlayerId).toBe('p2');
		expect(victim?.isGrabbing).toBe(true);
	});

	it('pins victim position to attacker.x + GRAB_OFFSET_X * facing while holding', () => {
		const engine = createEngine(['p1', 'p2']);

		primePlayer(engine, 'p1', {
			x: 700,
			y: 320,
			facing: -1,
			state: PlayerStateEnum.GRAB_HOLDING,
			stateFrame: 10,
			isGrounded: true,
			isGrabbing: true,
			grabbedPlayerId: 'p2',
			vx: 0,
			vy: 0,
		});

		primePlayer(engine, 'p2', {
			x: 900,
			y: 120,
			state: PlayerStateEnum.GRAB_HOLDING,
			stateFrame: 10,
			isGrounded: true,
			isGrabbing: true,
			vx: 3,
			vy: -2,
		});

		const state = tick(engine, { p1: null, p2: null });
		const attacker = state.players.p1;
		const victim = state.players.p2;

		expect(attacker).toBeDefined();
		expect(victim).toBeDefined();
		if (!attacker || !victim) {
			throw new Error('Expected attacker and victim');
		}

		expect(victim.x).toBe(attacker.x + PHYSICS.GRAB_OFFSET_X * attacker.facing);
		expect(victim.y).toBe(attacker.y);
		expect(victim.vx).toBe(0);
		expect(victim.vy).toBe(0);
	});

	it('does not connect grab against ineligible victim', () => {
		const engine = createEngine(['p1', 'p2']);

		primePlayer(engine, 'p1', {
			x: 640,
			y: 300,
			facing: 1,
			state: PlayerStateEnum.ATTACK,
			stateFrame: 5,
			isGrounded: true,
			hitlagFramesRemaining: 0,
			hitstunFramesRemaining: 0,
			isInvincible: false,
			invincibilityFrames: 0,
			currentMoveId: MoveId.GRAB,
			activeHitbox: null,
			hitPlayerIds: new Set<string>(),
			isGrabbing: false,
			grabbedPlayerId: null,
		});

		primePlayer(engine, 'p2', {
			x: 670,
			y: 300,
			state: PlayerStateEnum.IDLE,
			stateFrame: 0,
			isGrounded: true,
			hitlagFramesRemaining: 0,
			hitstunFramesRemaining: 0,
			isInvincible: true,
			invincibilityFrames: 10,
			isGrabbing: false,
		});

		const state = tick(engine, { p1: null, p2: null });
		const attacker = state.players.p1;
		const victim = state.players.p2;

		expect(attacker?.state).toBe(PlayerStateEnum.ATTACK);
		expect(attacker?.isGrabbing).toBe(false);
		expect(attacker?.grabbedPlayerId).toBeNull();
		expect(victim?.state).not.toBe(PlayerStateEnum.GRAB_HOLDING);
		expect(victim?.isGrabbing).toBe(false);
	});

	it('forward throw from GRAB_HOLDING launches victim into HITSTUN and clears grab flags', () => {
		const engine = createEngine(['p1', 'p2']);
		primeGrabHoldingPair(engine, 1);

		let state = tick(engine, { p1: makeInput('p1', INPUT_BITS.RIGHT), p2: null });
		expect(state.players.p1?.state).toBe(PlayerStateEnum.ATTACK);
		expect(state.players.p1?.currentMoveId).toBe(MoveId.FORWARD_THROW);

		state = tickUntil(
			engine,
			(next) =>
				next.players.p2?.state === PlayerStateEnum.HITSTUN &&
				next.players.p1?.isGrabbing === false,
		);
		const attacker = state.players.p1;
		const victim = state.players.p2;

		expect(attacker?.isGrabbing).toBe(false);
		expect(attacker?.grabbedPlayerId).toBeNull();
		expect(victim?.isGrabbing).toBe(false);
		expect(victim?.state).toBe(PlayerStateEnum.HITSTUN);
		expect(victim?.vx ?? 0).toBeGreaterThan(0);
		expect(victim?.vy ?? 0).toBeLessThan(0);
		expect(victim?.hitstunFramesRemaining ?? 0).toBeGreaterThan(0);

		const recoveryState = tickUntil(engine, (next) => next.players.p1?.state === PlayerStateEnum.IDLE, 50);
		expect(recoveryState.players.p1?.state).toBe(PlayerStateEnum.IDLE);
	});

	it('back throw from GRAB_HOLDING launches victim backward and clears grab flags', () => {
		const engine = createEngine(['p1', 'p2']);
		primeGrabHoldingPair(engine, 1);

		let state = tick(engine, { p1: makeInput('p1', INPUT_BITS.LEFT), p2: null });
		expect(state.players.p1?.state).toBe(PlayerStateEnum.ATTACK);
		expect(state.players.p1?.currentMoveId).toBe(MoveId.BACK_THROW);

		state = tickUntil(
			engine,
			(next) =>
				next.players.p2?.state === PlayerStateEnum.HITSTUN &&
				next.players.p1?.isGrabbing === false,
		);
		const attacker = state.players.p1;
		const victim = state.players.p2;

		expect(attacker?.isGrabbing).toBe(false);
		expect(attacker?.grabbedPlayerId).toBeNull();
		expect(victim?.isGrabbing).toBe(false);
		expect(victim?.state).toBe(PlayerStateEnum.HITSTUN);
		expect((victim?.vx ?? 0) * (attacker?.facing ?? 1)).toBeLessThan(0);
		expect(victim?.vy ?? 0).toBeLessThan(0);
		expect(victim?.hitstunFramesRemaining ?? 0).toBeGreaterThan(0);
	});

	it.each([1,-1] as const)('releases behind the holder through recovery at zero percent facing %s', facing => {
		const engine = createEngine(['p1', 'p2']);
		primeGrabHoldingPair(engine, facing);
		const direction = facing === 1 ? INPUT_BITS.LEFT : INPUT_BITS.RIGHT;
		const move = getMoveData(MoveId.BACK_THROW);
		let state = tick(engine, {p1:makeInput('p1',direction), p2:null});
		for (let t=0;t<move.startupFrames;t++) {
			expect((state.players.p2!.x-state.players.p1!.x)*facing).toBeGreaterThan(0);
			state=tick(engine,{p1:null,p2:null});
		}
		const x=state.players.p1!.x+move.hitboxPerActiveFrame[0]!.offsetX*facing;
		expect(state.players.p2!.x).toBeCloseTo(x);
		expect(state.players.p2!.y).toBe(472);
		expect(engine.getSnapshot(0,{}).hitEvents?.[0]?.worldX).toBeCloseTo(x);
		state = tickUntil(engine, s=>s.players.p2?.state===PlayerStateEnum.IDLE);
		expect((state.players.p2!.x-state.players.p1!.x)*facing).toBeLessThan(-50);
	});

	it('up throw from GRAB_HOLDING launches victim upward into HITSTUN and clears grab flags', () => {
		const engine = createEngine(['p1', 'p2']);
		primeGrabHoldingPair(engine, 1);

		let state = tick(engine, { p1: makeInput('p1', INPUT_BITS.UP), p2: null });
		expect(state.players.p1?.state).toBe(PlayerStateEnum.ATTACK);
		expect(state.players.p1?.currentMoveId).toBe(MoveId.UP_THROW);

		state = tickUntil(
			engine,
			(next) =>
				next.players.p2?.state === PlayerStateEnum.HITSTUN &&
				next.players.p1?.isGrabbing === false,
		);
		const attacker = state.players.p1;
		const victim = state.players.p2;

		expect(attacker?.isGrabbing).toBe(false);
		expect(attacker?.grabbedPlayerId).toBeNull();
		expect(victim?.isGrabbing).toBe(false);
		expect(victim?.state).toBe(PlayerStateEnum.HITSTUN);
        expect(attacker?.staleMoveQueue?.at(-1)).toBe(MoveId.UP_THROW);
        expect(attacker?.staleMoveShieldQueue?.at(-1)).toBe(false);
		expect(victim?.vy ?? 0).toBeLessThan(0);
		expect(victim?.hitstunFramesRemaining ?? 0).toBeGreaterThan(0);
	});

	it('down throw from GRAB_HOLDING applies hitstun launch and clears grab flags', () => {
		const engine = createEngine(['p1', 'p2']);
		primeGrabHoldingPair(engine, 1);

		let state = tick(engine, { p1: makeInput('p1', INPUT_BITS.DOWN), p2: null });
		expect(state.players.p1?.state).toBe(PlayerStateEnum.ATTACK);
		expect(state.players.p1?.currentMoveId).toBe(MoveId.DOWN_THROW);

		state = tickUntil(
			engine,
			(next) =>
				next.players.p2?.state === PlayerStateEnum.HITSTUN &&
				next.players.p1?.isGrabbing === false,
		);
		const attacker = state.players.p1;
		const victim = state.players.p2;

		expect(attacker?.isGrabbing).toBe(false);
		expect(attacker?.grabbedPlayerId).toBeNull();
		expect(victim?.isGrabbing).toBe(false);
		expect(victim?.state).toBe(PlayerStateEnum.HITSTUN);
		expect(Math.abs(victim?.vx ?? 0)).toBeGreaterThan(0);
		expect(victim?.hitstunFramesRemaining ?? 0).toBeGreaterThan(0);
	});

	it('gracefully exits GRAB_HOLDING when grabbed victim is missing (desync safety)', () => {
		const engine = createEngine(['p1', 'p2']);
		primeGrabHoldingPair(engine, 1);

		const stateRef = getMutableState(engine);
		delete stateRef.players.p2;

		let state = tick(engine, { p1: null });
		expect(state.players.p1?.isGrabbing).toBe(false);
		expect(state.players.p1?.grabbedPlayerId).toBeNull();

		state = tick(engine, { p1: null });
		expect(state.players.p1?.state).toBe(PlayerStateEnum.IDLE);
	});

	it('pummel stale-move accumulation: 4 consecutive pummels decrease damage per stale formula', () => {
		const engine = createEngine(['p1', 'p2']);
		primeGrabHoldingPair(engine, 1);

		// Stale formula: Math.max(0.6, 1.05 - staleCount * 0.05)
		// PUMMEL base damage: 2
		// Expected damages:
		// Pummel 1 (staleCount=0): 2 * 1.05 = 2.1 → floor = 2
		// Pummel 2 (staleCount=1): 2 * 1.00 = 2.0 → floor = 2
		// Pummel 3 (staleCount=2): 2 * 0.95 = 1.9 → floor = 1
		// Pummel 4 (staleCount=3): 2 * 0.90 = 1.8 → floor = 1

		const damages: number[] = [];
		let state = tick(engine, { p1: null, p2: null });

		// Perform 4 pummels
		for (let i = 0; i < 4; i += 1) {
			// Record victim damage before pummel
			const damageBeforePummel = state.players.p2?.percent ?? 0;

			// Press ATTACK to start pummel
			state = tick(engine, { p1: makeInput('p1', INPUT_BITS.ATTACK), p2: null });

			// Tick until pummel connects (victim takes damage)
			let damageRecorded = false;
			for (let j = 0; j < 40; j += 1) {
				const damageAfter = state.players.p2?.percent ?? 0;
				if (damageAfter > damageBeforePummel && !damageRecorded) {
					damages.push(damageAfter - damageBeforePummel);
					damageRecorded = true;
				}
				state = tick(engine, { p1: null, p2: null });
				// Stop when back in GRAB_HOLDING (pummel recovery complete)
				if (state.players.p1?.state === PlayerStateEnum.GRAB_HOLDING) {
					break;
				}
			}

			// Verify victim stays in GRAB_HOLDING after pummel
			expect(state.players.p2?.state).toBe(PlayerStateEnum.GRAB_HOLDING);
			expect(state.players.p2?.isGrabbing).toBe(true);
		}

		// Verify 4 pummels connected
		expect(damages.length).toBe(4);

		// Verify damage decreases per stale formula
		// Pummel 1: fresh (1.05 multiplier) → 2 * 1.05 = 2.1 → floor = 2
		expect(damages[0]).toBeCloseTo(2*1.05*1.2);
		// Pummel 2: 1 stale (1.00 multiplier) → 2 * 1.00 = 2.0 → floor = 2
		expect(damages[1]).toBeCloseTo(2*.91*1.2);
		// Pummel 3: 2 stale (0.95 multiplier) → 2 * 0.95 = 1.9 → floor = 1
		expect(damages[2]).toBeCloseTo(2*.82455*1.2);
		// Pummel 4: 3 stale (0.90 multiplier) → 2 * 0.90 = 1.8 → floor = 1
		expect(damages[3]).toBeCloseTo(2*.7482*1.2);

		// Verify total damage accumulation
		const totalDamage = damages.reduce((a, b) => a + b, 0);
		expect(totalDamage).toBeCloseTo(2*(1.05+.91+.82455+.7482)*1.2); // 2 + 2 + 1 + 1

		// Verify attacker's staleMoveQueue has 4 PUMMEL entries
		expect(state.players.p1?.staleMoveQueue?.length).toBe(4);
		expect(state.players.p1?.staleMoveQueue?.every((moveId) => moveId === MoveId.PUMMEL)).toBe(true);
	});
});

describe('throw release timing', () => {
  const fighters = ['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie'] as const;
  const throws = [
    [MoveId.FORWARD_THROW, INPUT_BITS.RIGHT],
    [MoveId.BACK_THROW, INPUT_BITS.LEFT],
    [MoveId.UP_THROW, INPUT_BITS.UP],
    [MoveId.DOWN_THROW, INPUT_BITS.DOWN],
  ] as const;

  for (const fighter of fighters) {
    it.each(throws)(fighter + ' %s releases and starts motion without hitlag', (move, direction) => {
      const engine = new GameEngine({playerIds:['p1','p2'], characterIds:{p1:fighter,p2:fighter}, practice:true});
      engine.resetPractice();
      engine.setPracticePercent('p2',150);
      const groundY = getMutableState(engine).players.p1!.y;
      primeGrabHoldingPair(engine);
      primePlayer(engine,'p1',{y:groundY});
      primePlayer(engine,'p2',{y:groundY});
      expect(tick(engine, {p1:makeInput('p1',direction)}).players.p1?.currentMoveId).toBe(move);
      const release = tickUntil(engine, state => state.players.p2?.state === PlayerStateEnum.HITSTUN && !state.players.p2.isGrabbing);
      const attacker = release.players.p1!;
      const victim = release.players.p2!;
      expect(attacker.hitlagFramesRemaining).toBe(0);
      expect(victim.hitlagFramesRemaining).toBe(0);
      expect(victim.isGrabbing).toBe(false);
      const after = tick(engine);
      expect(after.players.p1?.stateFrame).toBe(attacker.stateFrame + 1);
      expect(after.players.p2?.hitstunFramesRemaining).toBe(victim.hitstunFramesRemaining - 1);
      expect(after.players.p2?.y).not.toBe(victim.y);
    });
  }

  it('applies an explicitly authored throw freeze to the victim only', () => {
    const engine = createEngine();
    primeGrabHoldingPair(engine);
    const hitbox = getMoveData(MoveId.FORWARD_THROW).hitboxPerActiveFrame[0]!;
    primePlayer(engine,'p1',{currentMoveId:MoveId.FORWARD_THROW,activeHitbox:{...hitbox,hitlagFrames:3}});
    const players = getMutableState(engine).players;
    const throwEngine = engine as unknown as {
      tryApplyThrowHit(players: GameState['players'], attackerId: PlayerId, victimId: PlayerId): boolean;
    };
    expect(throwEngine.tryApplyThrowHit(players,'p1','p2')).toBe(true);
    expect(players.p1?.hitlagFramesRemaining).toBe(0);
    expect(players.p2?.hitlagFramesRemaining).toBe(3);
    expect(players.p2?.sdiEligible).toBe(false);
  });
});


describe('grounded grab floor contact', () => {
  it.each([
    ['swift', 'abe-lincoln', 1, false],
    ['swift', 'abe-lincoln', -1, true],
    ['abe-lincoln', 'swift', 1, true],
    ['moonshine', 'hulk-hoagie', -1, false],
  ] as const)('%s holds %s above the main floor (facing %i, pummel %s)', (holder, grabbed, facing, pummel) => {
    const engine = new GameEngine({ playerIds: ['p1', 'p2'], characterIds: { p1: holder, p2: grabbed }, stageId: 'stage1' });
    const floor = getStageLayout('stage1').mainPlatform;
    const center = floor.x + floor.width / 2;
    const victimRadius = getCharacterStats(grabbed).hurtboxRadius;
    for (const [id, fighter, x, direction] of [
      ['p1', holder, center, facing], ['p2', grabbed, center + 24 * facing, -facing],
    ] as const) {
      primePlayer(engine, id, {
        x, y: floor.y - getCharacterStats(fighter).hurtboxRadius, facing: direction < 0 ? -1 : 1,
        state: PlayerStateEnum.IDLE, isGrounded: true, isInvincible: false, invincibilityFrames: 0,
      });
    }
    const initialStocks = getMutableState(engine).players.p2!.stocks;
    tick(engine, { p1: makeInput('p1', INPUT_BITS.GRAB) });
    const held = tickUntil(engine, state => state.players.p1?.grabbedPlayerId === 'p2');
    expect(held.players.p1?.grabbedPlayerId).toBe('p2');
    expect(held.players.p2!.y + victimRadius).toBe(floor.y);
    if (pummel) {
      const state = tick(engine, { p1: makeInput('p1', INPUT_BITS.ATTACK) });
      expect(state.players.p1?.currentMoveId).toBe(MoveId.PUMMEL);
      const afterPummel = tickUntil(engine, s => s.players.p1?.state === PlayerStateEnum.GRAB_HOLDING);
      expect(afterPummel.players.p2!.percent).toBeGreaterThan(0);
      expect(afterPummel.players.p2!.y + victimRadius).toBe(floor.y);
    }
    const throwStart = tick(engine, { p1: makeInput('p1', INPUT_BITS.DOWN) });
    expect(throwStart.players.p1?.currentMoveId).toBe(MoveId.DOWN_THROW);
    const released = tickUntil(engine, state => state.players.p2?.state === PlayerStateEnum.HITSTUN);
    expect(released.players.p2?.state).toBe(PlayerStateEnum.HITSTUN);
    expect(released.players.p2?.vy).toBeLessThan(0);
    for (let frame = 0; frame < 100; frame++) {
      const victim = tick(engine).players.p2!;
      expect(victim.stocks).toBe(initialStocks);
      expect(victim.y + victimRadius).toBeLessThanOrEqual(floor.y + 0.001);
    }
    expect(getMutableState(engine).players.p2?.isGrounded).toBe(true);
  });
});

it.each([-1, 1] as const)('holds the victim at floor height during an inward throw from ledge %i', facing => {
  const engine = new GameEngine({ playerIds: ['p1', 'p2'], characterIds: { p1: 'swift', p2: 'abe-lincoln' } });
  const floor = getStageLayout().mainPlatform;
  const edge = facing === 1 ? floor.x + floor.width : floor.x;
  const x = edge - 30 * facing;
  const victimFloorY = floor.y - getCharacterStats('abe-lincoln').hurtboxRadius;
  primePlayer(engine, 'p1', {
    x, y: floor.y - getCharacterStats('swift').hurtboxRadius, facing, state: PlayerStateEnum.IDLE,
    isGrounded: true, isInvincible: false, invincibilityFrames: 0,
  });
  primePlayer(engine, 'p2', {
    x: x + 18 * facing, y: victimFloorY, state: PlayerStateEnum.IDLE,
    isGrounded: true, isInvincible: false, invincibilityFrames: 0,
  });
  const initialStocks = getMutableState(engine).players.p2!.stocks;
  tick(engine, { p1: makeInput('p1', INPUT_BITS.GRAB) });
  const grabbed = tickUntil(engine, state => state.players.p1?.grabbedPlayerId === 'p2');
  expect((grabbed.players.p2!.x - edge) * facing).toBeGreaterThan(0);
  const first = tick(engine, {
    p1: makeInput('p1', facing === 1 ? INPUT_BITS.LEFT : INPUT_BITS.RIGHT),
    p2: makeInput('p2', INPUT_BITS.ATTACK | INPUT_BITS.DOWN),
  });
  expect(first.players.p1?.currentMoveId).toBe(MoveId.BACK_THROW);
  expect(first.players.p2?.state).toBe(PlayerStateEnum.GRAB_HOLDING);
  expect(first.players.p2?.y).toBe(victimFloorY);
  const released = tickUntil(engine, state => state.players.p2?.state === PlayerStateEnum.HITSTUN);
  expect(released.players.p2?.state).toBe(PlayerStateEnum.HITSTUN);
  expect(released.players.p2?.y).toBe(victimFloorY);
  expect(released.players.p2!.vx * facing).toBeLessThan(0);
  for (let frame = 0; frame < 100; frame++) {
    const victim = tick(engine).players.p2!;
    expect(victim.stocks).toBe(initialStocks);
    expect(victim.y).toBeLessThanOrEqual(victimFloorY + 1e-7);
  }
  expect(getMutableState(engine).players.p2?.isGrounded).toBe(true);
});

it('releases a held victim when the grabber is interrupted', () => {
  const engine = createEngine();
  primeGrabHoldingPair(engine);
  primePlayer(engine, 'p1', { state: PlayerStateEnum.HITSTUN, hitstunFramesRemaining: 5 });
  const state = tick(engine);
  expect(state.players.p1).toMatchObject({ state: PlayerStateEnum.HITSTUN, isGrabbing: false, grabbedPlayerId: null });
  expect(state.players.p2).toMatchObject({ state: PlayerStateEnum.IDLE, isGrabbing: false });
});


function connectTimedGrab(percent = 0, order: PlayerId[] = ['p1', 'p2']): GameEngine {
  const engine = createEngine(order);
  primePlayer(engine, 'p1', { x: 640, y: 472, isGrounded: true, state: PlayerStateEnum.IDLE, facing: 1 });
  primePlayer(engine, 'p2', { x: 675, y: 472, isGrounded: true, state: PlayerStateEnum.IDLE, percent });
  tick(engine, { p1: makeInput('p1', INPUT_BITS.GRAB) });
  tickUntil(engine, s => s.players.p2!.isGrabbing);
  return engine;
}

function holdAge(engine: GameEngine, inputs: (age: number) => InputEvent | null): number {
  for (let age = 1; age <= 300; age++) {
    if (!tick(engine, { p2: inputs(age) }).players.p2!.isGrabbing) return age;
  }
  throw new Error('Grab did not release');
}

describe('active grab escape', () => {
  it.each([[0, 90], [50, 175], [100, 260]])('times out at %i percent after %i ticks', (percent, expected) => {
    const engine = connectTimedGrab(percent);
    expect(holdAge(engine, () => null)).toBe(expected);
    expect(getMutableState(engine).players.p1!.state).toBe(PlayerStateEnum.IDLE);
    expect(getMutableState(engine).players.p2!.state).toBe(PlayerStateEnum.IDLE);
  });

  it('counts fresh button edges once per tick, even when the input batch contains a chord', () => {
    const buttons = INPUT_BITS.ATTACK | INPUT_BITS.JUMP | INPUT_BITS.SPECIAL;
    expect(holdAge(connectTimedGrab(), age => ({ ...makeInput('p2', buttons), pressed: age === 1 ? buttons : 0 }))).toBe(76);
    expect(holdAge(connectTimedGrab(), age => ({ ...makeInput('p2', buttons), pressed: age % 2 ? buttons : 0 }))).toBe(19);
  });

  it('credits analog direction changes and neutral rearming, with a smaller credit than buttons', () => {
    expect(holdAge(connectTimedGrab(), age => ({
      ...makeInput('p2'),
      stickX: age === 2 ? 0 : 1,
      stickY: 0,
    }))).toBe(74);
    expect(holdAge(connectTimedGrab(), age => ({
      ...makeInput('p2'),
      stickX: age === 1 ? 1 : -1,
      stickY: 0,
    }))).toBe(74);
  });

  it('plays the active release cue for an airborne victim and ages it through landing', () => {
    const engine = createEngine();
    primePlayer(engine, 'p1', { x: 640, y: 472, isGrounded: true, state: PlayerStateEnum.IDLE, facing: 1 });
    primePlayer(engine, 'p2', { x: 675, y: 445, isGrounded: false, state: PlayerStateEnum.AIRBORNE });
    tick(engine, { p1: makeInput('p1', INPUT_BITS.GRAB) });
    const held = tickUntil(engine, s => s.players.p2!.isGrabbing);
    expect(held.players.p2!.isGrounded).toBe(false);
    expect(holdAge(engine, age => age % 2 ? makeInput('p2', INPUT_BITS.JUMP) : null)).toBe(19);
    expect(getMutableState(engine).players.p2).toMatchObject({
      state: PlayerStateEnum.AIRBORNE, artCue: 'grab_escape', artCueFrame: 0, isGrabbing: false,
    });
    expect(tick(engine).players.p2).toMatchObject({ artCue: 'grab_escape', artCueFrame: 1 });
  });

  it.each([
    ['mash', 59], ['mash', 60], ['timeout', 59], ['timeout', 60],
  ] as const)('checks regrab eligibility after %s at tick %i', (releaseKind, contactTick) => {
    const engine = connectTimedGrab();
    const mash = releaseKind === 'mash';
    expect(holdAge(engine, age => mash && age % 2 ? makeInput('p2', INPUT_BITS.JUMP) : null))
      .toBe(mash ? 19 : 90);
    const releasedAt = engine.getCurrentTick();
    const startup = getMoveData(MoveId.GRAB).startupFrames;
    for (let age = 1; age <= contactTick; age++) {
      const attempt = age === 1 || age === contactTick - startup;
      const state = tick(engine, { p1: attempt ? makeInput('p1', INPUT_BITS.GRAB) : null });
      expect(engine.getCurrentTick() - releasedAt).toBe(age);
      expect(state.players.p2!.isGrabbing).toBe(age === 60);
      expect(state.players.p2!.percent).toBe(0);
      expect(state.players.p2!.state).not.toBe(PlayerStateEnum.HITSTUN);
    }
    if (contactTick === 60) expect(holdAge(engine, () => null)).toBe(90);
  });

  it('blocks a different grabber after a throw while allowing ordinary attacks', () => {
    const engine = connectTimedGrab(0, ['p1', 'p2', 'p3']);
    tick(engine, { p1: makeInput('p1', INPUT_BITS.UP) });
    const thrown = tickUntil(engine, state => state.players.p2!.state === PlayerStateEnum.HITSTUN);
    const damage = thrown.players.p2!.percent;
    expect(damage).toBeGreaterThan(0);
    engine.forcePosition('p2', 690, 471);
    primePlayer(engine, 'p3', { x: 722, y: 472, isGrounded: true, state: PlayerStateEnum.IDLE, facing: -1 });
    tick(engine, { p3: makeInput('p3', INPUT_BITS.GRAB) });
    for (let age = 0; age < 26; age++) {
      const victim = tick(engine).players.p2!;
      expect(victim.isGrabbing).toBe(false);
      expect(victim.percent).toBe(damage);
    }
    tickUntil(engine, state => state.players.p3!.state === PlayerStateEnum.IDLE);
    tick(engine, { p3: makeInput('p3', INPUT_BITS.ATTACK) });
    expect(tickUntil(engine, state => state.players.p2!.percent > damage).players.p2!.state)
      .toBe(PlayerStateEnum.HITSTUN);
  });

  it('protects the victim when the holder loses the grab without a throw', () => {
    const engine = connectTimedGrab(0, ['p1', 'p2', 'p3']);
    engine.forcePosition('p1', 500, 450);
    expect(tick(engine).players.p2!.isGrabbing).toBe(false);
    primePlayer(engine, 'p3', { x: 712, y: 472, isGrounded: true, state: PlayerStateEnum.IDLE, facing: -1 });
    tick(engine, { p3: makeInput('p3', INPUT_BITS.GRAB) });
    for (let age = 0; age < 26; age++) {
      const victim = tick(engine).players.p2!;
      expect(victim.isGrabbing).toBe(false);
      expect(victim.percent).toBe(0);
    }
  });

  it('ignores synthetic right-stick Attack edges and accepts a fresh face-button edge', () => {
    expect(holdAge(connectTimedGrab(), age => ({
      ...makeInput('p2', age === 1 ? INPUT_BITS.ATTACK : 0),
      faceAttackPressed: false,
    }))).toBe(90);
    expect(holdAge(connectTimedGrab(), age => ({
      ...makeInput('p2', age === 1 ? INPUT_BITS.ATTACK : 0),
      faceAttackPressed: age === 1,
    }))).toBe(76);
  });

  it.each([
    [MoveId.PUMMEL, INPUT_BITS.ATTACK, 0, true],
    [MoveId.UP_THROW, INPUT_BITS.UP, 0, true],
    [MoveId.UP_THROW, INPUT_BITS.UP, 1, false],
  ] as const)('resolves %s at the escape boundary (delay %i/%i)', (move, command, delay, connects) => {
    for (const order of [['p1', 'p2'], ['p2', 'p1']]) {
      const engine = connectTimedGrab(0, order);
      const actionTick = 19 - getMoveData(move).startupFrames + delay;
      let state = getMutableState(engine);
      for (let age = 1; age <= 19; age++) {
        state = tick(engine, {
          p1: age === actionTick ? makeInput('p1', command) : null,
          p2: age % 2 ? makeInput('p2', INPUT_BITS.JUMP) : null,
        });
        if (age < 19) expect(state.players.p2!.isGrabbing).toBe(true);
      }
      expect(state.players.p2!.isGrabbing).toBe(false);
      expect(state.players.p2!.percent > 0).toBe(connects);
      expect(state.players.p2!.state).toBe(move === MoveId.UP_THROW && connects
        ? PlayerStateEnum.HITSTUN : PlayerStateEnum.IDLE);
      if (!connects) {
        for (let i = 0; i < 10; i++) state = tick(engine);
        expect(state.players.p2!.percent).toBe(0);
      }
    }
  });
});
