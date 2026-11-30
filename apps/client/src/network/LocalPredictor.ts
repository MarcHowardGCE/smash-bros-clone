/**
 * @fileoverview LocalPredictor - client-side prediction and server reconciliation
 * for the local player in the smash-bros-clone netcode stack.
 *
 * Without prediction every keystroke would feel delayed by the full network
 * round-trip (~50-200 ms). This module applies the local player's inputs
 * immediately in the browser so movement feels instant, while the server
 * remains authoritative for everything that matters competitively (damage,
 * knockback, stocks, hit detection).
 *
 * See the class-level JSDoc for the full reconciliation algorithm.
 */
import { applyMovementInput, startJump, FSMController, horizontalMovementInput, withMovementArt, prepareActionInput } from '@smash/engine';
import { getStageLayout, getCharacterStats, PHYSICS, INPUT_BITS, PlayerStateEnum, type InputEvent, type PlayerId, type PlayerState, type StateSnapshot } from '@smash/shared';

// activeHitbox is a nested object; a plain spread of `player` would copy only the
// reference, meaning two cloned states would share the same hitbox object. Any mutation
// to one clone's hitbox (e.g. the prediction applying a new active hit) would silently
// corrupt the other. The explicit inner spread breaks that aliasing.
function clonePlayerState(player: PlayerState): PlayerState {
  return {
    ...player,
    activeHitbox: player.activeHitbox ? { ...player.activeHitbox } : null,
  };
}

/**
 * LocalPredictor — client-side prediction and server reconciliation for the local player.
 *
 * WHY client-side prediction exists:
 *   Without it every keystroke would feel delayed by the full network round-trip
 *   (~50–200 ms). Prediction applies the local player's inputs immediately in the
 *   browser so movement feels instant. The server remains authoritative for everything
 *   that matters competitively (damage, knockback, stocks, hit detection).
 *
 * HOW reconciliation works:
 *   The client maintains a `pendingInputs` queue — inputs that have been applied
 *   locally but not yet acknowledged by the server. On each server snapshot:
 *     1. The confirmed player state from the snapshot is accepted as ground truth.
 *     2. Inputs the server has already processed (seq <= lastConfirmedSeq) are discarded.
 *     3. The remaining pending inputs are replayed in order on top of the confirmed state.
 *   The result becomes the new `predictedState` shown to the renderer.
 *
 * WHY pendingInputs uses sequence numbers (seq):
 *   The server echoes back `lastConfirmedSeq` per player in every snapshot. Inputs with
 *   seq <= lastConfirmedSeq are already baked into the confirmed state we just received;
 *   keeping them would double-apply their movement effect. Sequence numbers let us trim
 *   exactly the right subset in O(n) without relying on wall-clock time or round-trip
 *   estimates.
 *
 * Locomotion runs the shared FSM, action handoff and movement physics, including
 * jump squat, short/full hop and double jump. Combat/defensive states and results
 * remain server authoritative. Small reconciliation errors are blended separately
 * by PredictionPresentation for rendering; this class always keeps the corrected
 * simulation position. Wall/ledge and paired interactions still come from snapshots.
 */
export class LocalPredictor {
  private stage=getStageLayout();
  private movementFSM = new FSMController();
  private confirmedState: PlayerState | null = null;
  private pendingInputs: InputEvent[] = [];
  private predictedState: PlayerState | null = null;
  private readonly playerId: PlayerId;

  constructor(playerId: PlayerId) {
    this.playerId = playerId;
  }

  /**
   * Registers a new input event, applies it to the predicted state immediately,
   * and queues it in `pendingInputs` for later reconciliation.
   *
   * @param input - The seq-stamped input event from `InputManager`.
   */
  onInput(input: InputEvent): void {
    if (!this.predictedState) {
      return;
    }

    this.pendingInputs.push(input);
    if (this.pendingInputs.length > 120) this.pendingInputs.shift();
    this.predictedState = this.applyLocalMovement(this.predictedState, input);
  }

  /**
   * Reconciles local prediction against the authoritative server snapshot.
   *
   * Client-side prediction + reconciliation:
   * 1. Apply input immediately to local state (no wait for server)
   * 2. On server snapshot: find the matching seq number in the pending-input buffer
   * 3. Prune all inputs <= confirmed seq
   * 4. Replay remaining unconfirmed inputs forward from the confirmed server state
   * 5. This ensures movement feels instant while the server remains authoritative for combat
   *
   * @param snapshot - The latest authoritative state broadcast by the server.
   */
  onServerSnapshot(snapshot: StateSnapshot): void {
    this.stage=getStageLayout(snapshot.stageId);
    const serverPlayerState = snapshot.players[this.playerId];
    if (!serverPlayerState) {
      return;
    }

    this.confirmedState = clonePlayerState(serverPlayerState);

    // Trim confirmed inputs — the server has already processed every input with
    // seq <= lastSeq and their effect is reflected in the snapshot state we just
    // received. Keeping them would cause those inputs to be replayed again on top
    // of confirmed state, double-applying their movement.
    const lastSeq = snapshot.lastConfirmedSeq[this.playerId] ?? -1;
    this.pendingInputs = this.pendingInputs.filter((input) => input.seq > lastSeq);
    this.predictedState = this.replayFromConfirmed();
  }

  /**
   * Seeds the predictor with an initial authoritative player state on first
   * snapshot receipt. Must be called before `onInput` or `onServerSnapshot`.
   *
   * @param playerState - The first authoritative state for this player from the server.
   */
  initialize(playerState: PlayerState,stageId?:string): void {
    this.stage=getStageLayout(stageId);
    this.confirmedState = clonePlayerState(playerState);
    this.predictedState = clonePlayerState(playerState);
    this.pendingInputs = [];
    this.movementFSM = new FSMController();
  }

  /**
   * Returns a defensive clone of the current predicted state for the renderer.
   * Returns `null` if the predictor has not yet been initialized.
   */
  getPredictedState(): PlayerState | null {
    return this.predictedState ? clonePlayerState(this.predictedState) : null;
  }

  private replayFromConfirmed(): PlayerState {
    const baseState = this.confirmedState ?? this.predictedState;
    if (!baseState) {
      throw new Error('LocalPredictor replay attempted before initialization');
    }

    // Replay all still-pending inputs from scratch on top of confirmed state.
    // Starting fresh from confirmed absorbs any server correction (position, velocity,
    // state) before layering on unacknowledged inputs. This keeps the prediction
    // visually consistent with the server's version of reality while preserving the
    // responsiveness of inputs the server hasn't seen yet.
    this.movementFSM = new FSMController();
    let state = clonePlayerState(baseState);
    for (const input of this.pendingInputs) {
      state = this.applyLocalMovement(state, input);
    }

    return state;
  }

  private applyLocalMovement(player: PlayerState, input: InputEvent): PlayerState {
    const states: string[] = [PlayerStateEnum.IDLE, PlayerStateEnum.WALK, PlayerStateEnum.DASH,
      PlayerStateEnum.RUN, PlayerStateEnum.RUN_BRAKE, PlayerStateEnum.RUN_TURN,
      PlayerStateEnum.JUMPSQUAT, PlayerStateEnum.AIRBORNE, PlayerStateEnum.DOUBLE_JUMP, PlayerStateEnum.CROUCH];
    if (player.isKnockedOut || player.hitlagFramesRemaining > 0 || player.hitstunFramesRemaining > 0 ||
        player.isGrabbing || player.grabbedPlayerId || !states.includes(player.state)) return clonePlayerState(player);
    // Predict only locomotion. Combat outcomes and defensive states remain authoritative.
    const movementBits = INPUT_BITS.LEFT | INPUT_BITS.RIGHT | INPUT_BITS.UP | INPUT_BITS.DOWN | INPUT_BITS.JUMP;
    const movementInput = {...input, held: input.held & movementBits, pressed: input.pressed & movementBits,
      released: input.released & movementBits};
    const prepared = prepareActionInput(clonePlayerState(player), movementInput);
    const command = {...(prepared.input ?? movementInput), held: (prepared.input?.held ?? 0) & movementBits, pressed: (prepared.input?.pressed ?? 0) & movementBits, released: (prepared.input?.released ?? 0) & movementBits};
    let next = this.movementFSM.tick(prepared.player, command);
    const startingSquat = player.state !== PlayerStateEnum.JUMPSQUAT && next.state === PlayerStateEnum.JUMPSQUAT;
    if (startingSquat) next = {...next, queuedShortHop: input.jumpButtons === 3};
    if (player.state === PlayerStateEnum.JUMPSQUAT && next.state === PlayerStateEnum.AIRBORNE) {
      const shortHop = player.queuedShortHop === true || input.jumpButtons === 3 || !(input.held & INPUT_BITS.JUMP);
      next = {...startJump(next, shortHop), shortHop};
    } else if (next.state === PlayerStateEnum.DOUBLE_JUMP && player.state !== PlayerStateEnum.DOUBLE_JUMP) {
      next = {...startJump(next, false), shortHop: false};
    }
    if (next.state === PlayerStateEnum.JUMPSQUAT) next = {...next, vx: next.vx * PHYSICS.GROUND_FRICTION};
    else if (next.state === PlayerStateEnum.CROUCH) {
      const feet=next.y+getCharacterStats(next.characterId).hurtboxRadius;
      const dropping=(command.held & INPUT_BITS.DOWN) && this.stage.platforms.some(p=>next.x>=p.x&&next.x<=p.x+p.width&&Math.abs(feet-p.y)<2);
      if(dropping){next=applyMovementInput(next,command,this.stage);if(!next.isGrounded)next={...next,state:PlayerStateEnum.AIRBORNE,stateFrame:0};}
      else next={...next,vx:0,vy:0};
    }
    else next = applyMovementInput(next, command, this.stage);
    next = {...next, facing: this.getFacing(player.facing, movementInput, next.isGrounded)};
    return withMovementArt(player, next, movementInput, this.stage);
  }

  private getFacing(currentFacing: 1 | -1, input: InputEvent, grounded: boolean): 1 | -1 {
    if(input.stickX!==undefined&&grounded){const x=horizontalMovementInput(input);return x===0?currentFacing:x<0?-1:1;}
		const movingLeft = (input.held & INPUT_BITS.LEFT) !== 0;
    const movingRight = (input.held & INPUT_BITS.RIGHT) !== 0;

    if (movingLeft && !movingRight) {
      return -1;
    }

    if (movingRight && !movingLeft) {
      return 1;
    }

    return currentFacing;
  }

}
