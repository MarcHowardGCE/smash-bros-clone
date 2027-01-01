import type {InputEvent} from './InputEvent.js';
/**
 * @fileoverview Core game state types shared between the engine, server, and client.
 * Defines the canonical shape of every player, the full game world, network snapshots,
 * and event payloads emitted on hit and KO.
 */

import type { MoveId } from './MoveData.js';
import type { CharacterId } from './Character.js';

/** Opaque string identifier for a connected player (socket id or similar). */
export type PlayerId = string;

/** A 2D position or velocity vector in pixel-space. */
export interface Vec2 {
  x: number;
  y: number;
}

/** A circle in pixel-space used for hitbox and hurtbox collision checks. */
export interface Circle {
  x: number;
  y: number;
  radius: number;
}

/**
 * All data needed to resolve a single active hitbox collision frame.
 * Offsets are relative to the attacking fighter's position; the engine
 * applies `attackerFacing` when computing world-space hit position.
 */
export interface HitboxData {
  /** Distinct hit wave within one move. Default group zero is once per victim. */
  hitGroup?:number;
  /** Blocks tech on the first launch collision. Floor-only still permits wall and ceiling tech. */
  techRestriction?: 'floor' | 'all';
  /** Optional action-frame gap before this group can hit the same victim again. */
  rehitFrames?:number;
  /** Multiplier for computed body-hit freeze; defaults to one. */
  hitlagMultiplier?:number;
  shieldstunMultiplier?:number;
  direct?:boolean;
  sdiMultiplier?:number;
  /** Explicit exit-shift opt-in; ordinary attacks default to zero. */
  asdiMultiplier?:number;
  electric?:boolean;
  /** Hit effect classification; ASDI does not implement paralysis/crumple status itself. */
  effect?:'normal'|'electric'|'paralyze'|'crumple'|'autoshift';
  projectileAttached?:boolean;
  isProjectile?:boolean;
  /** Horizontal offset from the fighter's origin in px (positive = forward). */
  offsetX: number;
  /** Vertical offset from the fighter's origin in px (positive = downward). */
  offsetY: number;
  /** Radius of the hitbox circle in px. */
  radius: number;
  /** Percent damage dealt to the defender on clean hit. */
  damage: number;
  /** Flat knockback added regardless of defender's percent (Smash Bros formula). */
  baseKnockback: number;
  /** Scaling factor applied to knockback as defender percent rises. */
  knockbackGrowth: number;
  /** Launch angle in degrees (0 = horizontal, 90 = straight up). */
  knockbackAngle: number;
  /** Fixed victim-only freeze for throw releases. For strikes, zero opts out unless a multiplier is supplied. */
  hitlagFrames: number;
  /**
   * Optional override for hitstun duration in frames.
   * When omitted, hitstun scales dynamically from the resulting knockback magnitude.
   */
  hitstunFrames?: number;
  /** Higher priority wins when two hitboxes trade on the same frame. */
  priority: number;
}

/**
 * Complete authoritative state for a single fighter at one simulation tick.
 * The server broadcasts this inside `StateSnapshot`; the client uses it for
 * rendering, prediction reconciliation, and interpolation.
 */
export interface PlayerState {
  id: PlayerId;
  /** Slot index (0–3) used for character colour/pattern assignment. */
  slotIndex: number;
  /** World-space x position in px. */
  x: number;
  /** World-space y position in px (positive = downward). */
  y: number;
  /** Horizontal velocity in px/frame. */
  vx: number;
  /** Vertical velocity in px/frame (negative = upward). */
  vy: number;
  /** Direction the fighter faces: 1 = right, -1 = left. */
  facing: 1 | -1;
  /** Current FSM state name (a `PlayerStateEnum` string value). */
  state: string;
  /** Frames spent in the current FSM state. Frozen during hitlag. */
  stateFrame: number;
  /** Hitlag frames remaining; both fighters freeze while this is non-zero. */
  hitlagFramesRemaining: number;
  /** SDI input cooldown; prevents double-dipping the same directional input. */
  sdiInputCooldown?: number;
  /** Frames the defender cannot act due to hitstun. */
  hitstunFramesRemaining: number;
  /** True while the fighter is in tumble (high-knockback hitstun). */
  isTumbling: boolean;
  /** Remaining frames inside the tech-input buffer window before landing. */
  techWindowFrames: number;
  /** Physical tech input history survives the start of a new hit. */
  techLastInputTick?: number;
  techAcceptedInputTick?: number;
  /** Last physical Shield edge during this tumble, independent of tech lockout. */
  tumbleShieldPressedTick?: number;
  techAirDodgeTick?: number;
  ceilingTechRecoveryFrames?: number;
  wallTechRecovery?: { side: 'left' | 'right'; remaining: number; jump: boolean };
  /** Cooldown frames after a failed tech before another buffer is accepted. */
  techLockoutFrames: number;
  /** Remaining locked ticks after an aerial attack or air-dodge landing. */
  landingLagFrames: number;
  /** Accumulated percent damage (no cap; higher = more knockback taken). */
  percent: number;
  /** Lives remaining. Reaching 0 ends the match for this player. */
  stocks: number;
  /** True when the fighter is standing on solid ground or a platform. */
  isGrounded: boolean;
  /** True while the fighter is off-screen being processed for respawn. */
  isKnockedOut: boolean;
  /** True if the double-jump resource has not yet been consumed this airborne stint. */
  hasDoubleJump: boolean;
  /** True if the air-dodge resource has not yet been consumed this airborne stint. */
  hasAirDodge: boolean;
  /** Consecutive wall-jump count without landing; used for velocity decay. */
  wallJumpStreak: number;
  /** True while the fighter is fast-falling (down input held in air). */
  isFastFalling: boolean;
  /** True while the fighter is invincible (respawn grace, ledge grab, etc.). */
  isInvincible: boolean;
  /** Remaining invincibility frames. */
  invincibilityFrames: number;
  /** True while the shield button is held and the shield FSM state is active. */
  isShielding: boolean;
  /** Shield HP (0–100). Reaching 0 triggers shield-break stun. */
  shieldHealth: number;
  /** Authoritative visual cue; does not change shield mechanics. */
  shieldReaction?: "hit" | "parry" | "break" | "drop";
  shieldReactionFrame?: number;
  /** Authoritative cosmetic movement cue and simulation age. */
  artCue?:string;
  artCueFrame?:number;
  jabLockCount?:number;
  shortHop?:boolean;
  queuedJumpMoveId?:MoveId;
  shieldReleaseFrame?:number;
  shieldReleaseEligible?:boolean;
  shieldParryConsumed?:boolean;
  shieldParryLockFrames?:number;
  /** Completed brake or turn ticks before switching to the current run transition. */
  runTransitionOffset?:number;
  /** The current jump squat started from a controller stick jump. */
  stickJumpSquat?:boolean;
  shieldDodgeIntent?:number;
  tauntKind?:'up'|'side'|'down';
  hitReaction?:'high'|'low'|'heavy'|'air';
  koVisual?:{id:number;kind:'launch'|'screen'|'star';x:number;y:number;facing:1|-1;exitVelocity?:{x:number;y:number}};
  footstoolRole?: 'attacker'|'ground'|'air';
  footstoolPartnerId?: PlayerId;
  footstoolFrame?: number;
  footstoolCooldownFrames?: number;

  /** Frames of shield-hit stun remaining. */
  shieldStunFrames: number;
  /** A blocked hit adds four startup ticks to a grab from this shield hold. */
  shieldWasHit?: boolean;
  shieldGrabStartup?: number;
  /** Shared dodge fatigue; tuning is project-specific, not certified Ultimate values. */
  dodgeFatigue?: number;
  dodgeRecoveryTicks?: number;
  dodgeLevel?: number;
  dodgeKind?: "spot"|"forward"|"backward"|"air";
  dodgeRefreshTicks?: number;
  /** Dodge was interrupted by a hit; arm the refresh clock after hitlag. */
  dodgeRefreshPending?:boolean;
  /** True while this fighter has an opponent grabbed. */
  isGrabbing: boolean;
  /** The PlayerId of the grabbed opponent, or null if not grabbing. */
  grabbedPlayerId: PlayerId | null;
  /** The ledge id this fighter is hanging from, or null. */
  ledgeId: string | null;
  /** The active hitbox for the current move frame, or null when inactive. */
  activeHitbox: HitboxData | null;
  /** The move currently being executed, or null when idle. */
  currentMoveId: MoveId | null;
  /** Authoritative fresh-press buffer for the next jab link. */
  jabQueued?: boolean;
  floorOrientation?: "up"|"down";
  floorRollDirection?:1|-1;
  /** Queue of recently used move ids for stale-move knockback decay (FIFO, max 9). */
  staleMoveQueue: MoveId[];
  /** Parallel oldest-first queue: true means the hit connected with a shield. */
  staleMoveShieldQueue?:boolean[];
  /** Landing-lag and special flag cached from the move that launched this aerial. */
  currentMove?: {
    landingLag: number;
    isSpecial: boolean;
  };
  /** Set of player ids this move instance has already hit (prevents multi-hit per swing). */
  hitPlayerIds: Set<string>;
  hitContactFrames?:Record<string,Record<string,number>>;
  /** Capture on first contact so later waves do not stale themselves. */
  moveStaleMultiplier?:number;
  /** Frames a smash attack has been charged (0 when not charging). */
  chargeFrames: number;
  /** Smash initiator owns the hold; released prevents another input from resuming it. */
  smashChargeSource?: 'face' | 'stick' | 'released';
  /** Last explicitly enabled hitlag-exit displacement; retained legacy field name. */
  asdiDriftAccumulated?: number;
  queuedShortHop?:boolean;
  sdiEligible?:boolean;
  sdiMode?:'body'|'shield';
  sdiPulseCount?:number;
  sdiLastDirection?:number;
  sdiBufferedDirection?:number;
  sdiBufferedX?:number;sdiBufferedY?:number;
  sdiMultiplier?:number;
  asdiMultiplier?:number;
  sdiGrounded?:boolean;
  /** Facing direction of the last attacker; used by counter resolution. */
  lastHitByFacing?: 1 | -1 | null;
  /** Knockback angle of the last hit; used by counter resolution. */
  lastHitKnockbackAngle?: number | null;
  /** Pending vx component of knockback to be applied on hitlag exit. */
  pendingKnockbackVx?: number | null;
  /** World-space launch momentum, separate from gravity; authoritative hit reactions only. */
  launchVx?: number;
  launchVy?: number;
  launchFallVy?: number;
  /** Virtual launch trajectory clock, advanced only on live physics ticks. */
  launchTiming?: { strength: number; end: number; elapsed: number; sampled?: number; lost?: number };
  /** Electric body hits delay the earliest launch cancel by one tick. */
  launchElectric?: true;
  /** Launch physics already ran on the hitlag exit tick before stateFrame advanced. */
  launchThawStep?: true;
  launchTechRestriction?: HitboxData['techRestriction'];
  launchImpact?: {surface: 'floor' | 'wall' | 'ceiling'; wall?: 'left' | 'right'; freeze: number; remaining: number; before: number; after: number; techable: boolean; teched: boolean; blockedByHitbox?: true};
  /** Analog ground intent history, retained in snapshots for deterministic replay. */
  movementStickX?: number;
  movementFlickAge?: number;
  /** Short edge buffer for grounded recovery; no repeated held actions. */
  actionBuffer?:{input:InputEvent;framesLeft:number;landingHold?:number;parryStickDirectionTicks?:number};
  /** Pending vy component of knockback to be applied on hitlag exit. */
  pendingKnockbackVy?: number | null;
  /** Frames remaining before this fighter respawns after a KO. */
  respawnTimer: number;
  /** Direction of an active air-dodge, or null. */
  airDodgeDirection: { x: number; y: number } | null;
  /** Which character skin/stats this player is using. */
  characterId?: CharacterId;
}

/**
 * Authoritative game world at a single simulation tick.
 * Owned by the server; never mutated by clients.
 */
export interface GameState {
  stageId?:string;
  /** Monotonically incrementing simulation tick counter (60 Hz). */
  tick: number;
  /** All active players keyed by PlayerId. */
  players: Record<PlayerId, PlayerState>;
  /** Current phase of the match lifecycle. */
  matchPhase: 'lobby' | 'countdown' | 'match' | 'result';
  /** PlayerId of the winner once `matchPhase === 'result'`, otherwise null. */
  winnerId: PlayerId | null;
  /** Maps each ledge id to the PlayerId currently hanging there, or null. */
  ledges: Record<string, string | null>;
}

/**
 * Payload emitted when a hitbox connects with a hurtbox.
 * Used by the client to trigger hit-effects and sound.
 */
export interface HitEventData {
  /** Resolved before practice damage is suppressed. Older snapshots can omit it. */
  contact?: 'light' | 'heavy' | 'block' | 'parry';
  /** Optional sprite contact, independent of the launch origin used by the Dojo. */
  impactPoint?: Vec2;
  attackerId: PlayerId;
  defenderId: PlayerId;
  moveId: MoveId;
  /** Percent damage dealt on this hit. */
  damage: number;
  /** Computed knockback magnitude after the Smash Bros formula. */
  knockbackMagnitude: number;
  /** World-space x coordinate of the hit (for particle/SFX placement). */
  worldX: number;
  /** World-space y coordinate of the hit (for particle/SFX placement). */
  worldY: number;
}

/**
 * Payload emitted when a fighter crosses a blast zone.
 * Used by the server to deduct stocks and by the client to show KO effects.
 */
export interface KOEventData {
  playerId: PlayerId;
  /** Which blast-zone boundary was crossed. */
  boundary: 'left' | 'right' | 'top' | 'bottom';
  /** Tick on which the KO occurred. */
  tick: number;
  /** Practice diagnostics capture the exit position before the arena resets. */
  exitPosition?: { x: number; y: number };
  exitVelocity?: { x: number; y: number };
  exitFacing?: 1 | -1;
}

/**
 * Binary network snapshot broadcast by the server at 20 Hz.
 * Carries the full game state plus hit events that occurred since the last
 * snapshot, and the highest confirmed input sequence per player for
 * client-side prediction reconciliation.
 */
export interface StateSnapshot {
  stageId?:string;
  /** Simulation tick this snapshot was captured at. */
  tick: number;
  /** Wall-clock timestamp (ms) when the snapshot was serialised. */
  timestamp: number;
  /** Highest input seq the server has processed for each player. */
  lastConfirmedSeq: Record<PlayerId, number>;
  players: Record<PlayerId, PlayerState>;
  matchPhase: 'lobby' | 'countdown' | 'match' | 'result';
  winnerId: PlayerId | null;
  ledges: Record<string, string | null>;
  /** All hit events that fired between the previous snapshot and this one. */
  hitEvents: HitEventData[];
}
