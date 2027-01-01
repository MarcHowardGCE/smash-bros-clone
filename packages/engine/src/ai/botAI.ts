/**
 * @fileoverview Reactive bot AI — frame-by-frame input decision engine.
 *
 * The bot runs a priority-ordered decision loop each game tick:
 *   1. Hitstun / respawn — output no input.
 *   2. Off-stage — recover toward center, use double-jump or up-special.
 *   3. On ledge — probabilistically choose climb, roll, or ledge attack.
 *   4. Threat incoming — shield (reaction gated by `reactionDelayFrames`).
 *   5. Opponent in punish window — attack or grab.
 *   5.5. Edge-guard offense — challenge opponent off-stage or wait at ledge.
 *   6. Neutral — approach, commit to a platform landing or contest at close range.
 *
 * Difficulty tiers are controlled via {@link BotDifficultyConfig}:
 *   - `reactionDelayFrames` — how many frames after a hitbox becomes active
 *     before the bot reacts (higher = slower).
 *   - `decisionQuality` — 0–1 float; values >= 0.75 unlock better weighted
 *     decision branches (shield more, punish more reliably, edge-guard more
 *     aggressively).
 *   - `executionErrorRate` — probability per decision that the intended input
 *     is dropped entirely, simulating human execution mistakes.
 *
 * All randomness flows through a deterministic LCG ({@link nextRandom}) seeded
 * per-bot via {@link createBotMemory}, so replays are reproducible.
 */

import {
  INPUT_BITS,
  PlayerStateEnum,
  getStageLayout, getCharacterStats,
  type GameState,
  type InputBitmask,
  type PlayerId,
} from '@smash/shared';
import * as sensors from './sensors.js';
import { platformPursuit, type Pursuit } from './platformPursuit.js';

/** Only the platform branch carries a landing plan into the next decision. */
export interface BotMemory {
  rngState: number;
  pursuit?: Pursuit;
}

/**
 * Create initial bot memory seeded with a deterministic value.
 *
 * @param seed - Integer seed; use a stable per-player value (e.g. player index)
 *   so replays reproduce the same bot behaviour.
 * @returns A fresh {@link BotMemory} ready for the first tick.
 */
export function createBotMemory(seed: number): BotMemory {
  return { rngState: seed };
}

function nextRandom(memory: BotMemory): { value: number; nextMemory: BotMemory } {
  const nextState = (memory.rngState + 0x6D2B79F5) | 0; // the persisted state advances by this constant every call
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextMemory: { rngState: nextState } }; // persist nextState, NEVER the scrambled t
}

interface BotDifficultyConfig {
  reactionDelayFrames: number;
  decisionQuality: number;
  executionErrorRate: number;
}

const APPROACH_DEADZONE_X = 36;

function applyExecutionError(
  intendedBits: InputBitmask,
  executionErrorRate: number,
  memory: BotMemory
): { bits: InputBitmask; memory: BotMemory } {
  const executionRoll = nextRandom(memory);
  if (executionRoll.value < executionErrorRate) {
    return { bits: 0, memory: executionRoll.nextMemory };
  }

  return { bits: intendedBits, memory: executionRoll.nextMemory };
}

function jumpInputForState(selfState: string, directionBits: InputBitmask): InputBitmask {
  return selfState === PlayerStateEnum.IDLE
    ? INPUT_BITS.JUMP
    : (directionBits | INPUT_BITS.JUMP);
}

/**
 * Select the highest-priority target for the bot to pursue.
 *
 * Scores each candidate by proximity, incoming threat status, current damage
 * percent, and remaining stocks. Ties are broken by ascending player ID so
 * the choice is deterministic.
 *
 * @param state - Current full game state.
 * @param botPlayerId - The ID of the bot making the decision.
 * @param candidateIds - Pool of player IDs to evaluate (typically all opponents).
 * @param reactionDelayFrames - Frames of reaction latency forwarded to the
 *   threat sensor; matches the difficulty config value.
 * @returns The chosen target's {@link PlayerId}, or `null` if no valid
 *   target exists (all knocked out or respawning).
 */
export function selectTarget(
  state: GameState,
  botPlayerId: PlayerId,
  candidateIds: PlayerId[],
  reactionDelayFrames: number
): PlayerId | null {
  const self = state.players[botPlayerId];
  if (self === undefined) {
    throw new Error(`Bot player not found in GameState: ${botPlayerId}`);
  }

  let bestTargetId: PlayerId | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const candidateId of candidateIds) {
    const candidate = state.players[candidateId];
    if (
      candidate === undefined ||
      candidate.isKnockedOut ||
      candidate.respawnTimer > 0
    ) {
      continue;
    }

    const score =
      1000 / (1 + sensors.distanceBetween(self, candidate)) +
      (sensors.isThreatIncoming(self, candidate, reactionDelayFrames) ? 500 : 0) +
      candidate.percent * 0.5 -
      candidate.stocks * 20;

    if (
      score > bestScore ||
      (score === bestScore && (bestTargetId === null || candidateId < bestTargetId))
    ) {
      bestScore = score;
      bestTargetId = candidateId;
    }
  }

  return bestTargetId;
}

/**
 * Compute the bot's input bitmask for one game tick.
 *
 * Runs the priority-ordered decision loop described in the file overview and
 * returns both the chosen input bits and an updated {@link BotMemory} (RNG
 * state advanced by however many random rolls were consumed this tick).
 *
 * @param state - Current full game state snapshot.
 * @param botPlayerId - The ID of the bot player.
 * @param opponentPlayerId - The target from {@link selectTarget}, or null while all opponents respawn.
 * @param difficultyConfig - Reaction delay, decision quality, and execution
 *   error rate for this bot's difficulty tier.
 * @param memory - Bot's current RNG memory; pass the value returned by the
 *   previous tick (or {@link createBotMemory} on the first tick).
 * @returns `{ bits, memory }` — the input bitmask to inject this tick and the
 *   updated memory to thread into the next tick.
 */
export function decideBotInput(
  state: GameState,
  botPlayerId: PlayerId,
  opponentPlayerId: PlayerId | null,
  difficultyConfig: BotDifficultyConfig,
  memory: BotMemory
): { bits: InputBitmask; memory: BotMemory } {
  const layout = getStageLayout(state.stageId);
  const stage = { MAIN_PLATFORM: layout.mainPlatform };
  const self = state.players[botPlayerId];
  const opponent = opponentPlayerId === null ? null : state.players[opponentPlayerId];

  if (self === undefined) {
    throw new Error(`Bot player not found in GameState: ${botPlayerId}`);
  }
  if (opponent === undefined) {
    throw new Error(`Opponent player not found in GameState: ${opponentPlayerId}`);
  }

  // (1)
  if (self.hitstunFramesRemaining > 0 || self.respawnTimer > 0 || self.isKnockedOut) {
    return { bits: 0, memory: createBotMemory(memory.rngState) };
  }

  // (2) Recovery is independent of target selection. The old offstage
  // threshold alone left a strip beside the deck where a falling bot could
  // buffer down-air and lock itself out of both recovery options.
  const deck = layout.mainPlatform;
  const edge = Math.min(self.x - deck.x, deck.x + deck.width - self.x);
  const inward = self.x < deck.x + deck.width / 2 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;
  const feet = self.y + getCharacterStats(self.characterId).hurtboxRadius;
  const steer = (bits: InputBitmask) => applyExecutionError(bits, difficultyConfig.executionErrorRate, memory);
  if (self.ledgeId === null && (sensors.isOffStage(self, stage) ||
      (!self.isGrounded && (self.y > deck.y || (edge < 0 && feet > deck.y)) && self.vy >= 0))) {
    // Keep the special in reserve on the ascent. Pressing it on the tick
    // after double jump cuts off the jump before it can gain height.
    if (self.vy < 0) return steer(inward);
    return steer(inward | (self.hasDoubleJump ? INPUT_BITS.JUMP : INPUT_BITS.UP | INPUT_BITS.SPECIAL));
  }

  // (3)
  if (self.ledgeId !== null) {
    const decisionRoll = nextRandom(memory);
    const isHighQuality = difficultyConfig.decisionQuality >= 0.75;
    const climbWeight = isHighQuality ? 0.5 : 1 / 3;
    const rollWeight = isHighQuality ? 0.25 : 1 / 3;

    let intendedBits: InputBitmask;
    if (decisionRoll.value < climbWeight) {
      intendedBits = inward;
    } else if (decisionRoll.value < climbWeight + rollWeight) {
      intendedBits = INPUT_BITS.SHIELD;
    } else {
      intendedBits = INPUT_BITS.ATTACK;
    }

    return applyExecutionError(
      intendedBits,
      difficultyConfig.executionErrorRate,
      decisionRoll.nextMemory
    );
  }

  const outward = inward === INPUT_BITS.RIGHT ? INPUT_BITS.LEFT : INPUT_BITS.RIGHT;
  const driftingOut = inward === INPUT_BITS.RIGHT ? self.vx < 0 : self.vx > 0;
  const braking = driftingOut && edge < Math.abs(self.vx) * 10 + 12;
  if (!opponent) {
    if (edge < 0 || braking) return steer(inward);
    return { bits: 0, memory: createBotMemory(memory.rngState) };
  }

  // Choose from the holder's position and facing, not the target score.
  // A held victim is placed in front even when our back is to the edge.
  if (self.state === PlayerStateEnum.GRAB_HOLDING && self.grabbedPlayerId) {
    if (self.stateFrame === 0) return { bits: 0, memory: createBotMemory(memory.rngState) };
    return steer(edge < 120 ? outward : self.facing > 0 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT);
  }

  const dx = opponent.x - self.x;
  const dy = opponent.y - self.y;
  const toward = dx < 0 ? INPUT_BITS.LEFT : INPUT_BITS.RIGHT;
  const brakeInAir = driftingOut && edge < Math.abs(self.vx) * 20 + 12;

  // Down must survive the first airborne tick while the feet still touch
  // the platform. Otherwise the next collision re-lands and accelerates
  // the bot toward the edge on each repeated drop attempt.
  if (dy > 45 && layout.platforms.some(platform =>
    !platform.solid && self.x >= platform.x && self.x <= platform.x + platform.width &&
    (self.isGrounded ? Math.abs(feet - platform.y) <= 3 :
      self.state === PlayerStateEnum.AIRBORNE && self.vy >= 0 && feet >= platform.y && feet <= platform.y + 3))) {
    const chase = Math.abs(dx) > APPROACH_DEADZONE_X ? toward : 0;
    return steer(INPUT_BITS.DOWN | (brakeInAir ? inward : chase));
  }

  // Project ahead through an aerial commitment. Braking only when the
  // opponent is already outside is too late after a fast platform drop.
  if (!self.isGrounded && (edge < 0 || brakeInAir)) {
    return steer(inward);
  }

  // (4) Weight raising a fresh shield. Do not reroll an established guard.
  if (sensors.isThreatIncoming(self, opponent, difficultyConfig.reactionDelayFrames)) {
    const decisionRoll = nextRandom(memory);
    const shieldWeight = difficultyConfig.decisionQuality >= 0.75 ? 0.7 : 0.5;
    const guard = self.isShielding || decisionRoll.value < shieldWeight;
    const intendedBits = guard ? INPUT_BITS.SHIELD : 0;

    return applyExecutionError(
      intendedBits,
      difficultyConfig.executionErrorRate,
      decisionRoll.nextMemory
    );
  }

  // Use a poke from outside jab range. A neutral attack or grab at this
  // spacing whiffs, especially for the long-reach fighters.
  if (!opponent.isInvincible && !opponent.isShielding &&
      (self.state === PlayerStateEnum.IDLE || self.state === PlayerStateEnum.WALK) &&
      Math.abs(opponent.x - self.x) > APPROACH_DEADZONE_X && sensors.inTiltRange(self, opponent)) {
    return steer(INPUT_BITS.ATTACK | (self.facing === 1 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT));
  }

  // (5)
  if (sensors.isPunishWindow(opponent) && !opponent.isInvincible &&
      Math.abs(opponent.x - self.x) <= 55 && Math.abs(opponent.y - self.y) <= 45) {
    const decisionRoll = nextRandom(memory);
    const attackWeight = difficultyConfig.decisionQuality >= 0.75 ? 0.6 : 0.5;
    const intendedBits =
      decisionRoll.value < attackWeight ? INPUT_BITS.ATTACK : INPUT_BITS.GRAB;

    return applyExecutionError(
      intendedBits,
      difficultyConfig.executionErrorRate,
      decisionRoll.nextMemory
    );
  }

  // Do not chase a falling body through the edge or fast-fall past the
  // platform while approaching a ledge occupant. Keep attacks in reach.
  const targetAtEdge = opponent.x <= deck.x + 16 || opponent.x >= deck.x + deck.width - 16;
  const towardEdge = outward === INPUT_BITS.LEFT ? opponent.x <= self.x : opponent.x >= self.x;
  if (targetAtEdge && (towardEdge || opponent.ledgeId != null) && edge < 100) {
    if (braking) return steer(inward);
    if (edge < 30 && (Math.abs(opponent.x - self.x) > 36 || opponent.y > deck.y)) {
      return { bits: 0, memory: createBotMemory(memory.rngState) };
    }
  }

  // (5.5) edge-guard offense: challenge opponent off-stage or wait at ledge
  if (
    sensors.isOffStage(opponent, stage) &&
    !sensors.isOffStage(self, stage) &&
    self.isGrounded
  ) {
    const decisionRoll = nextRandom(memory);
    const aggressiveWeight = difficultyConfig.decisionQuality >= 0.75 ? 0.7 : 0.3;
    const directionBits = (opponent.x - self.x) > 0 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;

    const intendedBits = decisionRoll.value < aggressiveWeight
      ? jumpInputForState(self.state, directionBits)
      : directionBits;

    return applyExecutionError(
      intendedBits,
      difficultyConfig.executionErrorRate,
      decisionRoll.nextMemory
    );
  }

  // Down bypasses soft-platform collision. Keep steering until the feet touch
  // on a descending transfer, even if the opponent is already in attack range.
  const plan = platformPursuit(layout, self, opponent, memory.pursuit);
  const finishLanding = plan && !self.isGrounded && dy > 0;
  if (!finishLanding && !self.isGrounded && dy > 30 && Math.abs(dx) <= 55 && !opponent.isInvincible) {
    const roll = nextRandom(memory);
    return applyExecutionError(INPUT_BITS.DOWN | (roll.value < 0.6 ? INPUT_BITS.ATTACK : 0),
      difficultyConfig.executionErrorRate, roll.nextMemory);
  }
  const canClimb = opponent.isGrounded && dy < -12 && self.hasDoubleJump && !self.isGrounded;
  if (!finishLanding && !canClimb && !opponent.isInvincible &&
      Math.abs(dx) <= APPROACH_DEADZONE_X && Math.abs(dy) <= 45) {
    if (Math.abs(dx) > 1 && Math.sign(dx) !== self.facing) return steer(toward);
    const roll = nextRandom(memory);
    const weight = difficultyConfig.decisionQuality >= 0.75 ? 0.45 : 0.25;
    return applyExecutionError(roll.value < weight ? INPUT_BITS.ATTACK : 0,
      difficultyConfig.executionErrorRate, roll.nextMemory);
  }

  if (plan) {
    const result = steer(plan.bits);
    return { bits: result.bits, memory: { ...result.memory, pursuit: plan.pursuit } };
  }

  // Fallback for an unrecognized support or an already airborne pursuer.
  if (opponent.isGrounded && dy < (self.isGrounded ? -90 : -12) && Math.abs(dx) <= 95) {
    const direction = Math.abs(dx) <= 12 ? 0 : toward;
    if (self.isGrounded) return steer(jumpInputForState(self.state, direction));
    if (self.state === PlayerStateEnum.AIRBORNE && self.hasDoubleJump && self.vy >= -2) {
      return steer(direction | INPUT_BITS.JUMP);
    }
    return steer(direction);
  }
  if (Math.abs(dx) > APPROACH_DEADZONE_X) return steer(toward);

  return { bits: 0, memory: createBotMemory(memory.rngState) };
}
