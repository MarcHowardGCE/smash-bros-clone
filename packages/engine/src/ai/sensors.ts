/**
 * @fileoverview Pure sensor functions used by the bot AI decision loop.
 *
 * Each function takes immutable game-state snapshots and returns a boolean or
 * numeric reading. No state is mutated. Sensors are kept separate from botAI.ts
 * so they can be unit-tested in isolation and reused by future AI variants.
 *
 * Return ranges:
 *   - {@link distanceBetween} — pixels, [0, ∞)
 *   - {@link isOffStage} — boolean
 *   - {@link isThreatIncoming} — boolean
 *   - {@link isPunishWindow} — boolean
 *   - {@link platformJumpNeeded} — boolean
 */

import type { PlayerState } from '@smash/shared';
import { MoveId } from '@smash/shared';
import { getActiveHitboxWorldPos, getDamageHurtbox } from '../hitbox/index.js';
import { getMoveDataForCharacter } from '../moves/index.js';
import { isSmashMoveId, resolveMoveTotalFrames } from '../fsm/states/utils.js';

const THREAT_RANGE = 150;

/**
 * Calculate Euclidean distance between two players.
 * Pure function, no side effects.
 */
export function distanceBetween(a: PlayerState, b: PlayerState): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Determine if a player is off-stage and should trigger recovery.
 * Fires BEFORE the fighter reaches the blast zone.
 * Pure function, no side effects.
 */
export function isOffStage(player: PlayerState, stage: {MAIN_PLATFORM:{x:number;y:number;width:number}}): boolean {
  const mainPlatform = stage.MAIN_PLATFORM;
  const leftBound = mainPlatform.x - 40;
  const rightBound = mainPlatform.x + mainPlatform.width + 40;
  const bottomBound = mainPlatform.y + 60;

  return (
    player.x < leftBound ||
    player.x > rightBound ||
    player.y > bottomBound
  );
}

/**
 * Determine if an opponent's hitbox is incoming and within reaction range.
 * Measures frames since the opponent's hitbox actually BECAME active,
 * not raw move-age.
 * Pure function, no side effects.
 */
export function isThreatIncoming(
  self: PlayerState,
  opponent: PlayerState,
  reactionDelayFrames: number
): boolean {
  // No active hitbox = no threat
  if (opponent.activeHitbox === null || opponent.currentMoveId === null) {
    return false;
  }

  const moveData = getMoveDataForCharacter(opponent.characterId, opponent.currentMoveId);
  const framesSinceActive = attackFrame(opponent) - moveData.startupFrames;

  // Check if hitbox has been active long enough and is in range
  return (
    framesSinceActive >= reactionDelayFrames &&
    distanceBetween(self, opponent) <= THREAT_RANGE
  );
}

/**
 * Determine if an opponent is in their punish window (recovery frames).
 * True when the opponent's move is in recovery phase.
 * Pure function, no side effects.
 */
export function isPunishWindow(opponent: PlayerState): boolean {
  // No active move = not in punish window
  if (opponent.currentMoveId === null) {
    return false;
  }

  // The engine reads the per-fighter hitbox array, but the FSM owns the exit.
  // In particular, neutral special lists zero active frames and still strikes.
  if (opponent.activeHitbox || opponent.shieldGrabStartup) return false;
  const move = getMoveDataForCharacter(opponent.characterId, opponent.currentMoveId);
  const frame = attackFrame(opponent);
  return frame >= move.startupFrames + move.hitboxPerActiveFrame.length
    && frame < resolveMoveTotalFrames(opponent.currentMoveId);
}

function attackFrame(player: PlayerState): number {
  return player.stateFrame - (isSmashMoveId(player.currentMoveId) ? player.chargeFrames : 0);
}

/** Check a stationary grounded opening using the same reach scale as a live
 * strike. Prefer the quicker jab when it already reaches the opponent. */
export function inTiltRange(self: PlayerState, opponent: PlayerState): boolean {
  const gap = (opponent.x - self.x) * self.facing;
  if (gap <= 0 || !self.isGrounded || !opponent.isGrounded || Math.abs(opponent.y - self.y) > 20) return false;
  const body = getDamageHurtbox(opponent);
  function reaches(id: MoveId): boolean {
    const hit = getMoveDataForCharacter(self.characterId, id).hitboxPerActiveFrame[0];
    if (!hit) return false;
    const tip = getActiveHitboxWorldPos({ ...self, currentMoveId: id }, hit);
    const dy = Math.max(0, body.top - tip.y, tip.y - body.bottom);
    return (opponent.x - tip.x) ** 2 + dy ** 2 < (tip.radius + body.radius) ** 2;
  }
  return !reaches(MoveId.JAB) && reaches(MoveId.FORWARD_TILT);
}

/**
 * Determine whether jumping is needed to reach a grounded opponent on a platform.
 * Pure function, no side effects.
 */
export function platformJumpNeeded(self: PlayerState, opponent: PlayerState): boolean {
  const verticalDelta = opponent.y - self.y;
  const horizontalDelta = Math.abs(opponent.x - self.x);

  return (
    verticalDelta < -90 &&
    opponent.isGrounded === true &&
    horizontalDelta <= 260
  );
}
