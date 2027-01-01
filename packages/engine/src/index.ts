/**
 * @fileoverview Entry point for the `@smash/engine` package.
 *
 * Re-exports everything the server and client need from the deterministic game
 * simulation layer: physics, finite-state machine, hitbox resolution, move data,
 * and bot AI. No Node.js or browser APIs are used anywhere in this package — all
 * code is pure TypeScript safe to run in any environment.
 */

export type { FSMContext, FSMTransition, IFSMState } from "./fsm/index.js";
export { createFSM, FSMController, tickFSM } from "./fsm/index.js";
export type { HitResult } from "./hitbox/index.js";
export {
	getActiveHitboxWorldPos, getDamageHurtbox, getHurtbox,
	calculateKnockback,
	checkHitboxCollision,
	NO_HIT,
	resolveHit,
	resolveHitTrade,
} from "./hitbox/index.js";
export { getMoveData, getMoveDataForCharacter } from "./moves/index.js";
export {
	applyFastFall,
	applyGravity,
	applyDI,
	applyKnockbackDecay,
	applyMovement,
	applyMovementInput,
	advanceTrackedLaunch,
	checkLedgeGrab,
	checkPlatformCollision,
	checkWallCollision,
	DEFAULT_STAGE,
	resolveJump,
	startJump,
} from "./physics/index.js";
export type { StageData } from "./physics/types.js";
export type { BotMemory } from "./ai/botAI.js";
export { createBotMemory, decideBotInput, selectTarget } from "./ai/botAI.js";

export {advanceJabChain} from "./moves/jabChain.js";

export {resolveFootstools} from './physics/footstool.js';

export {withMovementArt} from './physics/movementArt.js';

export {resolveCeilingTech}from'./physics/ceilingTech.js';

export{resolveFloorHit}from'./physics/floorHit.js';

export{isDamageImmune}from'./hitbox/immunity.js';

export { launchSpeedInfluence } from './physics/launchInfluence.js';

export { findLaunchSurface, bounceFromLaunchSurface, type LaunchSurface } from './physics/launchContact.js';
export { LAUNCH, launchWorldSpeed, strongLaunchTiming, initializeLaunch, clearLaunch, hasLaunch, applyLaunchGravity, decayLaunch } from './physics/launchMotion.js';

export {GROUND_INPUT,horizontalMovementInput,updateGroundIntent,wantsGroundDash,predictedGroundState,runTransitionAge,RUN_BRAKE_EARLY_AGE,RUN_TRANSITION_ACTION_AGE} from './physics/groundIntent.js';

export {airStats} from './physics/airMotion.js';

export {ACTION_BUFFER_TICKS,prepareActionInput} from './physics/actionBuffer.js';

export {dodgeDurationScale,finishDodge} from './physics/dodgeFatigue.js';

export {freshDodgeProfile,DODGE_PROFILES} from './physics/dodgeProfiles.js';
export {dodgeTiming,dodgeAnimationFrame,recoverDodge} from './physics/dodgeFatigue.js';

export{airDodgeLandingLag}from'./physics/airDodgeLanding.js';

export{canHitContact,recordHitContact,contactStaleMultiplier}from'./hitbox/contactHistory.js';

export {airDodgeTravelScale,airDodgeTravelSpeed,airDodgeAllowsLedge} from './physics/airDodgeMotion.js';

export {selectAttackMove,resolveAttackFlick,type AttackFlickMemory} from './moves/inputSelection.js';

export { encodeCheckpoint, decodeCheckpoint, checkpointFingerprint } from './checkpointCodec.js';

export { TickInputHistory, type TickCommand, type CommandResult } from './TickInputHistory.js';
export { parseTickCommand } from './TickCommandValidation.js';
export { TickInputScheduler } from './TickInputScheduler.js';

export { CanonicalInputClock, type InputEpochOffer, type TickProbe } from './CanonicalInputClock.js';

export { encodeCheckpointGraph, decodeCheckpointGraph } from './checkpointCodec.js';
