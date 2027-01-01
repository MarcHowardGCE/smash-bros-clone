import {
  getCharacterStats, INPUT_BITS as B, PlayerStateEnum,
  type PlayerState, type StageLayout,
} from '@smash/shared';
import { airStats } from '../physics/airMotion.js';

type Platform = StageLayout['mainPlatform'];

/** One landing at a time. A different opponent, support or interruption invalidates the plan. */
export interface Pursuit {
  targetId: string;
  goal: string;
  landing: string;
  airborne: boolean;
  misses: number;
}

function support(layout: StageLayout, x: number, feet: number) {
  const on = (p: Platform) => Math.abs(p.y - feet) <= 3 && x >= p.x && x <= p.x + p.width;
  return on(layout.mainPlatform) ? layout.mainPlatform : layout.platforms.find(on);
}

// Gravity is applied before displacement. Sum only the ascending ticks.
function rise(velocity: number, gravity: number): number {
  const ticks = Math.floor(-velocity / gravity);
  return -velocity * ticks - gravity * ticks * (ticks + 1) / 2;
}

function distanceTo(p: Platform, x: number) {
  return Math.max(0, p.x - x, x - p.x - p.width);
}

function nextLanding(layout: StageLayout, feet: number, x: number, target: Platform,
                     reach: number, avoid?: string): Platform | undefined {
  if (feet - target.y <= reach) return target;
  // The shipped stages have at most one intermediate tier. Require both legs to clear.
  let best: Platform | undefined;
  let cost = Infinity;
  for (const p of layout.platforms) {
    if (p.y >= feet || p.y <= target.y || feet - p.y > reach || p.y - target.y > reach) continue;
    const gap = Math.max(0, p.x - target.x - target.width, target.x - p.x - p.width);
    const score = distanceTo(p, x) + gap + (p.id === avoid ? layout.width : 0);
    if (score < cost) {
      best = p;
      cost = score;
    }
  }
  return best;
}

function direction(dx: number) {
  return Math.abs(dx) <= 5 ? 0 : dx < 0 ? B.LEFT : B.RIGHT;
}

/** Choose ordinary controller inputs only. Execution errors are applied by the caller. */
export function platformPursuit(layout: StageLayout, self: PlayerState, target: PlayerState, previous?: Pursuit) {
  if (!target.isGrounded || target.isKnockedOut || target.respawnTimer > 0) return;
  const goal = support(layout, target.x, target.y + getCharacterStats(target.characterId).hurtboxRadius);
  if (!goal || goal.solid) return;

  const stats = getCharacterStats(self.characterId);
  const feet = self.y + stats.hurtboxRadius;
  if (self.isGrounded && feet - goal.y <= 45) return;
  const start = self.isGrounded ? support(layout, self.x, feet) : undefined;
  const prior = previous?.targetId === target.id && previous.goal === goal.id ? previous : undefined;
  if (!prior && !self.isGrounded) return;

  let landing = prior && layout.platforms.find(p => p.id === prior.landing);
  let misses = prior?.misses ?? 0;
  if (!landing || (self.isGrounded && prior?.airborne)) {
    const air = airStats(self);
    const reach = rise(stats.jumpVelocity, air.gravity) + rise(air.doubleJumpVelocity, air.gravity) - 3;
    // After a miss tighten takeoff. If the same approach fails twice, try the other side.
    misses = landing && landing !== start ? misses + 1 : 0;
    landing = nextLanding(layout, feet, self.x, goal, reach, misses >= 2 ? landing?.id : undefined);
  }
  if (!landing) return;
  const pursuit: Pursuit = { targetId: target.id, goal: goal.id, landing: landing.id,
    airborne: !self.isGrounded, misses };
  const aim = landing === goal
    ? Math.max(landing.x + 14, Math.min(landing.x + landing.width - 14, target.x))
    : landing.x + landing.width / 2;
  const dx = aim - self.x;
  if (start) {
    // Run up to the inside edge for a long transfer. Keep Jump held through squat.
    const launchX = Math.max(start.x, Math.min(start.x + start.width, aim));
    const transfer = distanceTo(start, aim) > 0;
    const tolerance = transfer ? 14 : misses ? 12 : 38;
    if (self.state !== PlayerStateEnum.JUMPSQUAT && Math.abs(launchX - self.x) > tolerance) {
      return { bits: direction(dx), pursuit };
    }
    return { bits: B.JUMP | (self.state === PlayerStateEnum.IDLE ? 0 : direction(dx)), pursuit };
  }

  const gap = distanceTo(landing, self.x);
  const height = feet - landing.y;
  // Once over the surface, brake for another ten ticks of horizontal drift.
  const steer = direction(gap ? dx : dx - self.vx * 10);
  // A long crossing needs airtime even when the first jump clears the lip.
  const needHeight = height >= 0;
  const needTime = gap > 12 && self.vy >= 3;
  const jump = self.state === PlayerStateEnum.AIRBORNE && self.hasDoubleJump &&
    self.vy >= -1.5 && (needHeight || needTime);
  // Rescue a fumbled short hop or a crossing that will fall short of the lip.
  const recover = self.state === PlayerStateEnum.AIRBORNE && !self.hasDoubleJump &&
    self.vy >= 0 && (height >= 0 || (gap > 4 && height > -12));
  return { bits: steer | (jump ? B.JUMP : recover ? B.UP | B.SPECIAL : 0), pursuit };
}
