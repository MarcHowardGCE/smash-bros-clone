import type { MatchTotals } from '@smash/shared';
import type {CanonicalPresentationHandle} from '../renderer/CanonicalPresentationLoop.js';
import {NegotiationInputs} from './NegotiationInputs.js';
import {SettledSnapshotCache} from './SettledSnapshotCache.js';
import {CanonicalClientPilot} from './CanonicalClientPilot.js';
/**
 * @fileoverview GameClient - top-level network facade for the smash-bros-clone client.
 *
 * Data flow overview:
 *   INPUT  → InputManager polls keyboard state each rAF tick → InputEvent (seq-stamped)
 *          → LocalPredictor.onInput() applies movement immediately (no server wait)
 *          → encode() serialises to binary msgpack → socket.emit('game:input')
 *
 *   SERVER → 'game:state' binary msgpack frame arrives at ~20 Hz
 *          → decode() → StateSnapshot
 *          → InterpolationBuffer.pushSnapshot() queues it for lerp
 *          → LocalPredictor.onServerSnapshot() reconciles prediction:
 *              prune confirmed inputs, replay unconfirmed on top of server state
 *
 *   RENDER → rAF loop calls renderTick() at 60 fps
 *          → InterpolationBuffer.getInterpolatedState() lerps remote players
 *          → LocalPredictor.getPredictedState() overrides the local player entry
 *          → onRenderState() callback hands the merged RenderState to PixiJS
 */
import { decode, encode, ExtensionCodec } from "@msgpack/msgpack";
import type { Socket } from "socket.io-client";
import { io } from "socket.io-client";
import type {
  InputEvent,
  PlayerId,
  StateSnapshot,
  HitEventData,
} from "@smash/shared";
import type { GamepadInputSource } from "../input/GamepadInputSource.js";
import { InputManager } from "../input/InputManager.js";
import {
  DEFAULT_KEYMAP_P1,
  loadSlotKeymap,
} from "../input/keymaps.js";
import {
  InterpolationBuffer,
  type RenderState,
} from "./InterpolationBuffer.js";
import { LocalPredictor } from "./LocalPredictor.js";
import { AttackPresentation } from "./AttackPresentation.js";
import { PredictionPresentation } from "./PredictionPresentation.js";

const extensionCodec = new ExtensionCodec();
extensionCodec.register({
  type: 1,
  encode: (input: unknown): Uint8Array | null => {
    if (!(input instanceof Set)) {
      return null;
    }

    return encode(Array.from(input), { extensionCodec });
  },
  decode: (data: Uint8Array): Set<string> =>
    new Set<string>(decode(data, { extensionCodec }) as string[]),
});

export interface OnlineSelectionState {phase:string;hostPlayerId:string;stageId:string;stageBackgroundVariant?:number;preparation?:{id:number;readyPlayerIds:PlayerId[]};players:{playerId:PlayerId;slotIndex:number;characterId:string;confirmed:boolean;ready?:boolean}[];}
type RejoinIdentity = { roomCode: string; playerId: PlayerId; rejoinToken: string };
type SeatAssignment = { playerId: PlayerId; slotIndex: number; rejoinToken: string };
const REJOIN_STORAGE_KEY = "smash:rejoin";

export interface GameClientOptions {
  /** Opt-in scene scheduler; must present actual state and draw, not fabricate observations. */
  createCanonicalPresentation?:(present:()=>void)=>CanonicalPresentationHandle;
  onPredictedImpacts?:(cues:import('./PredictedImpacts.js').ImpactCue[])=>void;
  canonicalInputPilot?:boolean;
  /** Expensive checkpoint comparisons for explicit diagnostic sessions only. */
  canonicalInputDiagnostics?:boolean;
  onSelectionState?:(state:OnlineSelectionState)=>void;
  onStageChanged?:(stageId:string,backgroundVariant?:number)=>void;
  serverUrl: string;
  gamepadSource?: GamepadInputSource;
  onRejoined?: () => void;
  onConnected?: () => void;
  onPlayerAssigned?: (playerId: PlayerId, roomCode: string) => void;
  onRenderState: (state: RenderState, localPlayerId: PlayerId) => void;
  onMatchPhaseChange: (phase: string, winnerId?: PlayerId | null, scores?: Record<PlayerId, MatchTotals>) => void;
  onRoomJoinError?: (message: string) => void;
  onRoomCreated: (roomCode: string, playerId: PlayerId) => void;
  onPlayerJoined: (slotIndex: number) => void;
  onHitEvents?: (hitEvents: HitEventData[], players: RenderState["players"]) => void;
  onPaused?: () => void;
  onResumed?: () => void;
  onCharacterSelectStart?: (playerIds: PlayerId[]) => void;
  onCharacterUpdated?: (data: {
    playerId: PlayerId;
    characterId: string;
    confirmed: boolean;
  }) => void;
  onPlayerLeft?: (playerId: PlayerId) => void;
}

/**
 * Top-level network facade. One instance per game session.
 *
 * @remarks
 * Data flow:
 * - **Input path**: Each rAF tick, `InputManager` polls keyboard state and produces
 *   a seq-stamped `InputEvent`. The event is applied immediately by `LocalPredictor`
 *   (client-side prediction), then encoded to binary msgpack and sent to the server
 *   via `socket.emit('game:input')`.
 * - **Snapshot path**: The server broadcasts `game:state` at ~20 Hz as a binary
 *   msgpack `StateSnapshot`. On receipt, the snapshot is pushed into
 *   `InterpolationBuffer` (for remote players) and handed to `LocalPredictor` for
 *   reconciliation (prune confirmed inputs, replay unconfirmed on top of server state).
 * - **Render path**: `requestAnimationFrame` drives `renderTick` at 60 fps.
 *   `InterpolationBuffer.getInterpolatedState()` lerps remote player positions.
 *   `LocalPredictor.getPredictedState()` overrides the local player entry so it
 *   reflects prediction rather than interpolation. The merged `RenderState` is
 *   forwarded to PixiJS via the `onRenderState` callback.
 */
export class GameClient {
  private readonly canonicalPilot?:CanonicalClientPilot;
  private readonly settledCanonical=new SettledSnapshotCache();
  private readonly socket: Socket;
  private readonly interpolationBuffer = new InterpolationBuffer();
  private readonly inputManager: InputManager;
  private predictor: LocalPredictor | null = null;
  private readonly attackPresentation = new AttackPresentation();
  private readonly predictionPresentation = new PredictionPresentation();
  private myPlayerId: PlayerId | null = null;
  private myRoomCode: string | null = null;
  private rejoinIdentity: RejoinIdentity | null = null;
  private currentTick = 0;
  private readonly options: GameClientOptions;
  private rafHandle: number | null = null;
  private canonicalInputTimer:ReturnType<typeof setInterval>|null=null;
  private canonicalSlotWake:ReturnType<typeof setTimeout>|null=null;
  private canonicalSlotWakeAt=0;
  private inputLoopGeneration=0;
  private inputWakeQueued=false;
  private canonicalPresentation:CanonicalPresentationHandle|null=null;
  private canonicalFrameSampling=false;
  private canonicalContactDrawing=false;
  private lastPresentationSources:{face:boolean|undefined;stick:boolean|undefined}|null=null;
  private paused = false;
  private lastInputTime: number | null = null;
  private inputAccumulator = 0;
  private canonicalInputWaiting = false;
  private readonly negotiationInputs=new NegotiationInputs();

  constructor(options: GameClientOptions) {
    this.options = options;
    this.socket = io(options.serverUrl, {
      transports: ["websocket"],
      reconnection: true,
    });

    const keymap = loadSlotKeymap(0, DEFAULT_KEYMAP_P1);

    this.inputManager = new InputManager(keymap, '', options.gamepadSource,{preserveShortTaps:options.canonicalInputPilot===true,onInputChanged:options.canonicalInputPilot?()=>this.wakeCanonicalInput():undefined,onResetHeld:()=>{this.negotiationInputs.clear();this.cancelCanonicalSlotWake();}});
    this.setupSocketHandlers();
    if(options.canonicalInputPilot)this.canonicalPilot=new CanonicalClientPilot(this.socket,{
      activated:()=>this.flushCanonicalActivation(),
      requestPresentation:immediate=>this.requestCanonicalPresentation(true,immediate),
      predictedImpacts:!!this.options.onPredictedImpacts,clearImpacts:()=>this.options.onPredictedImpacts?.([]),
      diagnostics:options.canonicalInputDiagnostics===true,
      clearSettled:preserve=>this.settledCanonical.clear(preserve),
      settled:snapshot=>{this.settledCanonical.publish(snapshot);this.currentTick=snapshot.tick;this.inputManager.setCurrentTick(snapshot.tick);this.inputManager.setSequenceNumber((snapshot.lastConfirmedSeq[this.myPlayerId??'']??-1)+1);},
      negotiating:()=>{this.negotiationInputs.clear();this.cancelCanonicalSlotWake();this.inputManager.pollInput(true);},
      playerId:()=>this.myPlayerId,nextSeq:()=>this.inputManager.getSequenceNumber(),setSeq:seq=>this.inputManager.setSequenceNumber(seq),
      adopt:snapshot=>{
        this.currentTick=snapshot.tick;this.inputManager.setCurrentTick(snapshot.tick);
        this.interpolationBuffer.clear();this.attackPresentation.clear();this.predictionPresentation.clear();
        if(this.myPlayerId){this.predictor=new LocalPredictor(this.myPlayerId);this.predictor.initialize(snapshot.players[this.myPlayerId]!,snapshot.stageId);}
        this.inputAccumulator=0;this.canonicalInputWaiting=false;this.lastInputTime=null;
      },reset:preserve=>{this.negotiationInputs.clear();this.cancelCanonicalSlotWake();if(preserve&&this.settledCanonical.read()?.matchPhase!=='result'){const final=this.interpolationBuffer.getLatestSnapshot();if(final?.matchPhase==='result')this.settledCanonical.publish(final);}this.settledCanonical.clear(preserve);this.interpolationBuffer.clear();this.inputManager.pollInput(true);this.predictor=null;this.attackPresentation.clear();this.predictionPresentation.clear();this.inputAccumulator=0;this.canonicalInputWaiting=false;this.lastInputTime=null;},
    });
  }

  /**
   * Asks the server to create a new room and assigns this client as the host.
   *
   * @remarks
   * On success the server returns a short alphanumeric `roomCode` that the host
   * can share with other players. The assigned `playerId` is stored locally so
   * all subsequent input events and snapshot lookups are keyed to the right slot.
   */
  createRoom(): void {
    this.inputManager.setKeymap(loadSlotKeymap(0, DEFAULT_KEYMAP_P1));
    this.socket.emit(
      "room:create",
      (data: SeatAssignment & { roomCode: string }) => {
        this.myPlayerId = data.playerId;
        this.myRoomCode = data.roomCode;
        this.inputManager.setPlayerId(data.playerId);
        this.saveRejoinIdentity({ roomCode: data.roomCode, playerId: data.playerId, rejoinToken: data.rejoinToken });
        this.options.onPlayerAssigned?.(data.playerId, data.roomCode);
        this.options.onRoomCreated(data.roomCode, data.playerId);
        this.options.onPlayerJoined(data.slotIndex);
      },
    );
  }

  /**
   * Joins an existing room by its room code.
   *
   * @param roomCode - The short alphanumeric code shared by the host.
   *
   * @remarks
   * The server validates the code, assigns a `playerId` and slot index, then
   * fires the `onPlayerAssigned` and `onPlayerJoined` callbacks so the UI can
   * transition into the lobby. An `error` response is logged and silently
   * ignored so the caller can surface it through UI state instead.
   */
  joinRoom(roomCode: string): void {
    this.inputManager.setKeymap(loadSlotKeymap(0, DEFAULT_KEYMAP_P1));
    this.socket.emit(
      "room:join",
      roomCode,
      (data: SeatAssignment | { error: string }) => {
        if ("error" in data) {
          this.options.onRoomJoinError?.(data.error);
          return;
        }

        this.myPlayerId = data.playerId;
        this.myRoomCode = roomCode.toUpperCase();
        this.inputManager.setPlayerId(data.playerId);
        this.saveRejoinIdentity({ roomCode: this.myRoomCode, playerId: data.playerId, rejoinToken: data.rejoinToken });
        this.options.onPlayerAssigned?.(data.playerId, this.myRoomCode);
        this.options.onPlayerJoined(data.slotIndex);
      },
    );
  }

  /** Signals to the server that this player is ready to start the match. */
  markReady(): void {
    if (this.myRoomCode) {
      this.socket.emit("player:ready", this.myRoomCode);
    }
  }

  /**
   * Selects a character during the character-select phase.
   *
   * @param characterId - The identifier of the chosen character.
   * @param callback - Optional acknowledgement from the server.
   */
  selectCharacter(
    characterId: string,
    callback?: (result: { ok: true } | { error: string }) => void,
  ): void {
    if (!this.myRoomCode) {
      return;
    }
    this.socket.emit(
      "character:select",
      this.myRoomCode,
      characterId,
      callback,
    );
  }

  /**
   * Confirms the currently selected character, locking in the choice.
   *
   * @param callback - Optional acknowledgement; `allConfirmed` is true when every
   *   player in the room has confirmed, which triggers match start on the server.
   */
  confirmCharacter(
    callback?: (
      result: { ok: true; allConfirmed: boolean } | { error: string },
    ) => void,
  ): void {
    if (!this.myRoomCode) {
      return;
    }
    this.socket.emit("character:confirm", this.myRoomCode, callback);
  }

  private selectionRequest(event:string,args:unknown[],callback?:(result:{ok:true}|{error:string})=>void):void {
    if(!this.myRoomCode){callback?.({error:'Not in a room'});return;}
    this.socket.timeout(5000).emit(event,this.myRoomCode,...args,(error:Error|null,result:{ok:true}|{error:string})=>callback?.(error?{error:'Request timed out. Please try again.'}:result));
  }
  readyForRematch(callback: (result: {ok:true}|{error:string}) => void): void {
    this.selectionRequest('game:rematch', [], callback);
  }
  refreshSelectionState():void {this.socket.emit('selection:sync');}
  unconfirmCharacter(callback?:(result:{ok:true}|{error:string})=>void):void {this.selectionRequest('character:unconfirm',[],callback);}
  selectionBack(callback?:(result:{ok:true}|{error:string})=>void):void {this.selectionRequest('selection:back',[],callback);}
  selectStage(stageId:string,callback?:(result:{ok:true}|{error:string})=>void,backgroundVariant?:number):void {this.selectionRequest('stage:select',[backgroundVariant===undefined?stageId:{id:stageId,backgroundVariant}],callback);}
  confirmStage(callback?:(result:{ok:true}|{error:string})=>void):void {this.selectionRequest('stage:confirm',[],callback);}
  markStagePrepared(id:number, callback?:(result:{ok:true}|{error:string})=>void):void {this.selectionRequest('stage:prepared',[id],callback);}

  /** Whether the game is currently paused. */
  get isPaused(): boolean {
    return this.paused;
  }

  /** Requests a pause from the server. No-op if already paused. */
  emitPause(): void {
    if (this.paused) return;
    this.socket.emit("game:pause");
  }

  /** Requests a resume from the server. No-op if not currently paused. */
  emitResume(): void {
    if (!this.paused) return;
    this.socket.emit("game:resume");
  }

  /** Deliberate departure forfeits immediately, unlike a transient transport drop. */
  leaveRoom(): void {
    this.canonicalPilot?.reset();
    this.socket.emit("room:leave");
    this.saveRejoinIdentity(null);
    this.stopRenderLoop();this.negotiationInputs.clear();
    this.interpolationBuffer.clear();
    this.predictor = null;
    this.predictionPresentation.clear();
    this.attackPresentation.clear();
    this.myRoomCode = null;
    this.myPlayerId = null;
    this.paused = false;
  }

  /** Stops the render loop and closes the socket connection. */
  disconnect(): void {
    this.stopRenderLoop();this.negotiationInputs.clear();
    this.socket.disconnect();
  }

  /** Manually connects the socket if it is not already connected. */
  connect(): void {
    if (this.socket.connected) {
      return;
    }
    this.socket.connect();
  }

  /**
   * Injects a synthetic input event, bypassing `InputManager`. Used in tests and
   * debug tooling to drive the game without real keyboard events.
   *
   * @param input - Partial input with only the held/pressed/released bitmasks required.
   */
  debugSendInput(
    input: Pick<InputEvent, "held" | "pressed" | "released" | "stickX" | "stickY" | "cStickX" | "cStickY" | "jumpButtons" | "smashAttack">,
  ): void {
    if (!this.myPlayerId) {
      return;
    }

    const sampleEvent: InputEvent = {
      tick: this.currentTick,
      seq: this.inputManager.pollInput(true)!.seq,
      playerId: this.myPlayerId,
      ...(input.jumpButtons!==undefined?{jumpButtons:input.jumpButtons}:{}),...(input.smashAttack!==undefined?{smashAttack:input.smashAttack}:{}),
      ...(input.stickX!==undefined?{stickX:input.stickX,stickY:input.stickY}:{}),...(input.cStickX!==undefined?{cStickX:input.cStickX,cStickY:input.cStickY}:{}),
      held: input.held,
      pressed: input.pressed,
      released: input.released,
    };

    let dispatched=false;
    const event=this.canonicalPilot?this.canonicalPilot.prepare(sampleEvent,issued=>{dispatched=true;this.sendInput(issued);},ready=>this.noteCanonicalPrepared(ready)):sampleEvent;if(!event)return;
    this.attackPresentation.onInput(this.predictor?.getPredictedState()??null,event,performance.now());
    this.predictor?.onInput(event);
    if(!dispatched)this.sendInput(event);
  }

  /** Returns the active authoritative stream snapshot: settled canonical state, or raw legacy/fallback state. */
  getLatestSnapshot(): StateSnapshot | null {
    const settled=this.settledCanonical.read();
    return settled&&(this.canonicalPilot?.mode!=='legacy'||settled.matchPhase==='result')?settled:this.interpolationBuffer.getLatestSnapshot();
  }

  private saveRejoinIdentity(identity: RejoinIdentity | null): void {
    this.rejoinIdentity = identity;
    try {
      if (identity) sessionStorage.setItem(REJOIN_STORAGE_KEY, JSON.stringify(identity));
      else sessionStorage.removeItem(REJOIN_STORAGE_KEY);
    } catch { /* The current tab can still reconnect using memory. */ }
  }

  private getRejoinIdentity(): RejoinIdentity | null {
    if (this.rejoinIdentity) return this.rejoinIdentity;
    try {
      const raw = sessionStorage.getItem(REJOIN_STORAGE_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw) as Partial<RejoinIdentity> | null;
      if (value && typeof value.roomCode === "string" && typeof value.playerId === "string"
          && typeof value.rejoinToken === "string" && /^[a-f0-9]{64}$/.test(value.rejoinToken)) {
        const { roomCode, playerId, rejoinToken } = value;
        this.rejoinIdentity = { roomCode, playerId, rejoinToken };
        return this.rejoinIdentity;
      }
    } catch { /* Storage may be unavailable or malformed. */ }
    this.saveRejoinIdentity(null);
    return null;
  }

  private setupSocketHandlers(): void {
    this.socket.on("connect", () => {
      console.log("[client] connected to server:", this.socket.id);

      const identity = this.getRejoinIdentity();
      if (!identity) { this.options.onConnected?.(); return; }
      this.socket.emit("room:rejoin", identity,
        (response: { ok: boolean; phase?: string; stageId?:string; stageBackgroundVariant?:number; paused?: boolean }) => {
          if (!response.ok) {
            this.saveRejoinIdentity(null);
            this.options.onConnected?.();
            return;
          }
          this.myPlayerId = identity.playerId;
          this.myRoomCode = identity.roomCode;
          this.inputManager.setPlayerId(identity.playerId);
          this.options.onPlayerAssigned?.(identity.playerId, identity.roomCode);
          if(response.stageId)this.options.onStageChanged?.(response.stageId,response.stageBackgroundVariant);
          this.paused = response.paused ?? false;
          this.options.onRejoined?.();
          if (response.phase === "MATCH") {
            this.options.onMatchPhaseChange("match");
            this.startRenderLoop();
            if (this.paused) this.options.onPaused?.();
          } else if(response.phase!=="CHARACTER_SELECT"&&response.phase!=="STAGE_SELECT"&&response.phase!=="RESULT") {
            this.options.onConnected?.();
          }
        });
    });

    this.socket.on("connect_error", (error) => {
      console.error("[client] connect error:", error.message);
    });

    this.socket.on("disconnect", (reason) => {
      console.log("[client] disconnected:", reason);
      this.stopRenderLoop();this.negotiationInputs.clear();
      this.interpolationBuffer.clear();
      this.predictor = null;
      this.predictionPresentation.clear();
      this.attackPresentation.clear();
    });

    this.socket.on(
      "room:playerJoined",
      (data: { playerId: PlayerId; slotIndex: number }) => {
        console.log("[client] player joined:", data);
        this.options.onPlayerJoined(data.slotIndex);
      },
    );

    this.socket.on("room:selectionState",(data:OnlineSelectionState)=>{if(!data)return;if(data.phase!=='RESULT')this.options.onStageChanged?.(data.stageId,data.stageBackgroundVariant);this.options.onSelectionState?.(data);});
    this.socket.on("room:stage",(data:{stageId:string;stageBackgroundVariant?:number})=>this.options.onStageChanged?.(data.stageId,data.stageBackgroundVariant));
    this.socket.on("game:countdown", (data: { seconds: number;stageId?:string;stageBackgroundVariant?:number }) => {
      if(data.stageId)this.options.onStageChanged?.(data.stageId,data.stageBackgroundVariant);
      console.log("[client] countdown:", data.seconds);
      this.options.onMatchPhaseChange("countdown");
    });

    this.socket.on("game:start", (data: { playerIds: PlayerId[];stageId?:string;stageBackgroundVariant?:number }) => {
      if(data.stageId)this.options.onStageChanged?.(data.stageId,data.stageBackgroundVariant);
      this.canonicalPilot?.reset();
      console.log("[client] match started, players:", data.playerIds);
      this.currentTick = 0;
      this.inputManager.setCurrentTick(0);
      this.interpolationBuffer.clear();
      this.predictor = null;
      this.predictionPresentation.clear();
      this.attackPresentation.clear();
      this.options.onMatchPhaseChange("match");
      this.startRenderLoop();
    });

    // 'game:state' arrives at ~20 Hz as a binary msgpack-encoded StateSnapshot.
    // Local player: the snapshot is forwarded to LocalPredictor for reconciliation
    //   (prune confirmed inputs, replay unconfirmed on top of the authoritative state).
    // Remote players: the snapshot is queued in InterpolationBuffer; getInterpolatedState()
    //   lerps between the two most recent snapshots each rAF tick for smooth 60 fps visuals.
    this.socket.on("game:state", (binaryData: ArrayBuffer | Uint8Array) => {
      try {
        const data =
          binaryData instanceof Uint8Array
            ? binaryData
            : new Uint8Array(binaryData);
        const snapshot = decode(data, { extensionCodec }) as StateSnapshot;
        this.inputManager.setSequenceNumber((snapshot.lastConfirmedSeq[this.myPlayerId ?? ''] ?? -1) + 1);
        this.currentTick = snapshot.tick;
        this.inputManager.setCurrentTick(this.currentTick);
        this.interpolationBuffer.pushSnapshot(snapshot);
        if (snapshot.tick > 0 && snapshot.tick % 60 === 0) {
          console.log(
            `[state-hash][client] tick=${snapshot.tick} ${this.getStateHash(snapshot)}`,
          );
        }

        if(this.canonicalPilot&&this.canonicalPilot.mode!=='legacy')return;
        if(this.myPlayerId)this.attackPresentation.onSnapshot(snapshot,this.myPlayerId,performance.now());
        if (this.predictor) {
          const before = this.predictor.getPredictedState();
          this.predictor.onServerSnapshot(snapshot);
          this.predictionPresentation.reconcile(before, this.predictor.getPredictedState(), performance.now());
        } else if (this.myPlayerId) {
          const playerState = snapshot.players[this.myPlayerId];
          if (!playerState) {
            return;
          }

          this.predictor = new LocalPredictor(this.myPlayerId);
          this.predictor.initialize(playerState,snapshot.stageId);
        }
      } catch (error) {
        console.error("[client] failed to decode game state:", error);
      }
    });

    this.socket.on("game:paused", () => {
      console.log("[client] game paused by server");
      this.paused = true;this.negotiationInputs.clear();this.cancelCanonicalSlotWake();
      this.attackPresentation.setPaused(true,performance.now());
      this.options.onPaused?.();
    });

    this.socket.on("game:resumed", () => {
      console.log("[client] game resumed by server");
      this.paused = false;
      this.attackPresentation.setPaused(false,performance.now());
      this.flushCanonicalActivation();
      this.options.onResumed?.();
    });

    this.socket.on("game:over", (data: { winnerId: PlayerId | null; scores?: Record<PlayerId, MatchTotals> }) => {
      if (!this.myRoomCode) return;
      this.canonicalPilot?.reset(true);
      console.log("[client] match over, winner:", data.winnerId);
      this.paused = false;
      this.options.onMatchPhaseChange("result", data.winnerId, data.scores);
      this.stopRenderLoop();this.negotiationInputs.clear();
    });

    this.socket.on(
      "room:characterSelectStart",
      (data: { playerIds: PlayerId[] }) => {
        console.log(
          "[client] character select started, players:",
          data.playerIds,
        );
        this.options.onCharacterSelectStart?.(data.playerIds);
      },
    );

    this.socket.on(
      "character:updated",
      (data: {
        playerId: PlayerId;
        characterId: string;
        confirmed: boolean;
      }) => {
        console.log("[client] character updated:", data);
        this.options.onCharacterUpdated?.(data);
      },
    );

    this.socket.on("room:playerLeft", (data: { playerId: PlayerId }) => {
      console.log("[client] player left:", data.playerId);
      this.options.onPlayerLeft?.(data.playerId);
    });

    this.socket.on('room:playerDisconnected', (data: { playerId: PlayerId; graceSeconds: number }) => {
      console.log('[client] player disconnected (grace window:', data.graceSeconds + 's):', data.playerId);
      // Optionally display UI notification for grace window
    });

    this.socket.on('room:playerRejoined', (data: { playerId: PlayerId }) => {
      console.log('[client] player rejoined:', data.playerId);
      // Optionally clear UI notification
    });
  }

  private startRenderLoop(): void {
    this.lastInputTime = null;
    this.inputAccumulator = 0;
    this.canonicalInputWaiting = false;
    if (this.rafHandle !== null||this.canonicalPresentation) {
      return;
    }

    const loop = () => {
      this.renderTick();
      this.rafHandle = requestAnimationFrame(loop);
    };

    if(this.canonicalPilot&&this.options.createCanonicalPresentation){
      this.canonicalPresentation=this.options.createCanonicalPresentation(()=>this.renderTick());
    }else this.rafHandle = requestAnimationFrame(loop);
    // Experimental canonical sampling must not wait for a slow GPU animation frame.
    if(this.canonicalPilot){this.canonicalInputTimer=setInterval(()=>this.inputTick(),1000/60);this.flushCanonicalActivation();}
  }

  private stopRenderLoop(): void {
    this.inputLoopGeneration++;this.inputWakeQueued=false;this.cancelCanonicalSlotWake();
    const presentation=this.canonicalPresentation;this.canonicalPresentation=null;presentation?.stop();
    this.lastPresentationSources=null;
    if(this.canonicalInputTimer!=null){clearInterval(this.canonicalInputTimer);this.canonicalInputTimer=null;}
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
  }

  /** Drain one eligible unissued intent at the validated readiness handoff.
   * Do not wait for a timer behind the first GPU frame; never bypass pause/pacing. */
  private flushCanonicalActivation():void{
    if(this.canonicalInputTimer==null||this.paused||this.canonicalPilot?.mode!=='canonical'||!this.myPlayerId)return;
    if(!this.negotiationInputs.size&&!this.inputManager.hasPendingKeyboardInput())return;
    const now=performance.now();this.inputAccumulator=0;this.lastInputTime=now;this.canonicalInputWaiting=false;
    this.inputTick(now,true);
  }

  private cancelCanonicalSlotWake():void{
    if(this.canonicalSlotWake!=null)clearTimeout(this.canonicalSlotWake);
    this.canonicalSlotWake=null;this.canonicalSlotWakeAt=0;
  }

  private needsCanonicalSlotWake():boolean{
    return !!(this.negotiationInputs.size||this.inputManager.hasPendingKeyboardInput?.()||
      this.canonicalPilot?.hasFrozenLocalInput?.());
  }

  /** Wake retained intent or a frozen local actor at the next eligible boundary. */
  private scheduleCanonicalSlotWake(now=performance.now()):void{
    if(this.canonicalInputTimer==null||this.paused||this.canonicalPilot?.mode!=='canonical'||
       !this.needsCanonicalSlotWake()){this.cancelCanonicalSlotWake();return;}
    const hint=this.canonicalPilot.nextSampleDelay?.(now);
    const delay=Math.max(1,Math.min(1000/60,Number.isFinite(hint)?hint!:1000/60));
    const at=now+delay;
    if(this.canonicalSlotWake!=null&&this.canonicalSlotWakeAt<=at)return;
    this.cancelCanonicalSlotWake();const generation=this.inputLoopGeneration;this.canonicalSlotWakeAt=at;
    this.canonicalSlotWake=setTimeout(()=>{
      this.canonicalSlotWake=null;this.canonicalSlotWakeAt=0;
      if(generation!==this.inputLoopGeneration||this.canonicalInputTimer==null)return;
      if(!this.paused&&this.canonicalPilot?.mode==='canonical'&&
         this.needsCanonicalSlotWake())this.inputTick(performance.now(),true);
    },Math.ceil(delay));
  }

  private wakeCanonicalInput():void{
    if(this.canonicalInputTimer==null||this.inputWakeQueued||!this.myPlayerId)return;
    this.inputWakeQueued=true;const generation=this.inputLoopGeneration;
    queueMicrotask(()=>{
      if(generation!==this.inputLoopGeneration)return;
      this.inputWakeQueued=false;
      if(this.canonicalInputTimer!=null&&(this.negotiationInputs.size||this.inputManager.hasPendingKeyboardInput())&&['canonical','negotiating'].includes(this.canonicalPilot?.mode??''))this.inputTick(performance.now(),true);
    });
  }

  private inputTick(now = performance.now(),urgent=false): void {
    if (!this.myPlayerId) {
      return;
    }

    const stepMs = 1000 / 60;
    const elapsed = this.lastInputTime === null ? stepMs : Math.max(0, Math.min(100, now - this.lastInputTime));
    this.lastInputTime = now;
    // Synchronization can retain the paused flag until all peers are ready.
    // Capture only unissued input during negotiation; menu-paused/suspended input stays discarded.
    if (this.paused && this.canonicalPilot?.mode!=='negotiating') {
      this.inputAccumulator = 0;this.negotiationInputs.clear();this.cancelCanonicalSlotWake();
      this.canonicalInputWaiting = false;
    } else {
      this.inputAccumulator += elapsed;
      if(urgent){
        this.inputAccumulator=Math.max(stepMs,this.inputAccumulator);
        // If the current slot is already issued, retain unissued edges until pacing opens.
        if(this.canonicalPilot?.mode==='canonical'&&!this.canonicalPilot.canSample(now,!!(this.negotiationInputs.size||this.inputManager.hasPendingKeyboardInput?.()))){
          const pending=this.inputManager.hasPendingKeyboardInput?.()?this.inputManager.pollInput(true):null;
          if(pending&&!this.negotiationInputs.capture(pending)){this.negotiationInputs.clear();this.canonicalPilot.abortBufferedInput();}
          this.inputAccumulator=0;this.canonicalInputWaiting=true;this.scheduleCanonicalSlotWake(now);return;
        }
      }
      // A pacing wait has already earned a sample. Retry on the next input tick,
      // without requiring another full fixed step or accumulating catch-up debt.
      if(this.canonicalInputWaiting){
        if(this.canonicalPilot?.mode==='canonical')this.inputAccumulator=stepMs;
        this.canonicalInputWaiting=false;
      }
      while (this.inputAccumulator + 1e-7 >= stepMs) {
        if(this.canonicalPilot?.mode==='negotiating'){
          const pending=this.inputManager.pollInput(true);
          if(pending&&!this.negotiationInputs.capture(pending)){this.negotiationInputs.clear();this.canonicalPilot.abortBufferedInput();}
          this.inputAccumulator-=stepMs;continue;
        }
        if(this.canonicalPilot&&!this.canonicalPilot.canSample(now,!!(this.negotiationInputs.size||this.inputManager.hasPendingKeyboardInput?.()))){this.inputAccumulator=0;this.canonicalInputWaiting=this.canonicalPilot.mode==='canonical';this.scheduleCanonicalSlotWake(now);break;}
        const live = this.inputManager.pollInput(true);
        const sample=live&&this.canonicalPilot?.mode==='canonical'?this.negotiationInputs.take(live):live;
        if(this.negotiationInputs.overflowed){this.negotiationInputs.clear();this.canonicalPilot?.abortBufferedInput();this.inputAccumulator=0;break;}
        let dispatched=false;
        const inputEvent=sample?(this.canonicalPilot?this.canonicalPilot.prepare(sample,issued=>{dispatched=true;this.sendInput(issued);},ready=>this.noteCanonicalPrepared(ready)):sample):null;
        if (inputEvent) {
          if(!this.canonicalPilot||this.canonicalPilot.mode==='legacy'){
            this.attackPresentation.onInput(this.predictor?.getPredictedState()??null,inputEvent,now);
            this.predictor?.onInput(inputEvent);
          }
          if(!dispatched)this.sendInput(inputEvent);
          if(!dispatched&&this.canonicalPilot?.mode==='canonical')this.noteCanonicalPrepared(inputEvent);
        }
        this.inputAccumulator -= stepMs;
      }
      this.scheduleCanonicalSlotWake(performance.now());
    }

  }

  private noteCanonicalPrepared(input:InputEvent):void{
    const sources={face:input.faceAttackHeld,stick:input.rightStickHeld};
    const changed=this.lastPresentationSources!=null&&(sources.face!==this.lastPresentationSources.face||sources.stick!==this.lastPresentationSources.stick);
    this.lastPresentationSources=sources;
    // A wake may have met the deferred-prediction barrier. Retry retained intent
    // after completion through normal pacing, without waiting a full poll.
    if(this.negotiationInputs.size||this.inputManager.hasPendingKeyboardInput?.())this.wakeCanonicalInput();
    // Deferred prediction clears its barrier after this callback. Inspect the
    // completed model on the following microtask, then wake through normal pacing.
    const generation=this.inputLoopGeneration;
    if(this.canonicalPilot?.hasFrozenLocalInput?.())
      queueMicrotask(()=>{if(generation===this.inputLoopGeneration)this.scheduleCanonicalSlotWake();});
    if(input.pressed||input.released||changed)this.requestCanonicalPresentation();
  }

  private requestCanonicalPresentation(contact=false,immediate=false):void{
    // The current present call will consume this input; avoid a redundant redraw.
    if(!this.canonicalFrameSampling){const before=this.canonicalContactDrawing;this.canonicalContactDrawing ||= immediate;try{if(contact&&this.canonicalPresentation?.requestContact)this.canonicalPresentation.requestContact(immediate);else if(this.canonicalPresentation?.requestInput)this.canonicalPresentation.requestInput();else this.canonicalPresentation?.request();}finally{this.canonicalContactDrawing=before;}}
  }

  private renderTick(now = performance.now()): void {
    if(!this.myPlayerId)return;
    // Production/legacy sampling retains its original rAF path. Manual tests can
    // drive a stopped canonical client explicitly; live canonical loops use the timer.
    if(!this.canonicalContactDrawing&&this.canonicalInputTimer==null)this.inputTick(now);
    // A pending edge may become eligible between the timer and this real frame.
    // Reuse normal pacing/identity allocation before taking the render snapshot.
    if(!this.canonicalContactDrawing&&this.canonicalInputTimer!=null&&!this.paused&&this.canonicalPilot?.mode==='canonical'&&
       (this.negotiationInputs.size||this.inputManager.hasPendingKeyboardInput())){
      this.canonicalFrameSampling=true;
      try{this.inputTick(performance.now(),true);}finally{this.canonicalFrameSampling=false;}
    }
    const canonical=this.canonicalPilot?.renderState();
    if(canonical){
      this.options.onPredictedImpacts?.(this.canonicalPilot!.impactState());
      const hits=this.canonicalPilot!.drainHits();
      if(hits.length)this.options.onHitEvents?.(hits,canonical.players);
      this.options.onRenderState(canonical,this.myPlayerId);
      return;
    }
    const interpolated = this.interpolationBuffer.getInterpolatedState(
      now,
      this.myPlayerId,
    );
    if (!interpolated) {
      return;
    }

    const predicted = this.predictor?.getPredictedState();
    const predictedLocal = predicted ? this.attackPresentation.present(this.predictionPresentation.present(predicted, now),now) : null;
    if (predictedLocal) {
      interpolated.players.set(this.myPlayerId, {
        id: predictedLocal.id,
        slotIndex: predictedLocal.slotIndex,
        x: predictedLocal.x,
        y: predictedLocal.y,
        vx: predictedLocal.vx,
        vy: predictedLocal.vy,
        isGrounded: predictedLocal.isGrounded,
        facing: predictedLocal.facing,
        state: predictedLocal.state,
        stateFrame: predictedLocal.stateFrame,
        percent: predictedLocal.percent,
        stocks: predictedLocal.stocks,
        isInvincible: predictedLocal.isInvincible,
        isKnockedOut: predictedLocal.isKnockedOut,
        isShielding: predictedLocal.isShielding,
        shieldHealth: predictedLocal.shieldHealth,
        currentMoveId: predictedLocal.currentMoveId,
        characterId: predictedLocal.characterId,
 dodgeLevel:predictedLocal.dodgeLevel,dodgeKind:predictedLocal.dodgeKind,koVisual:predictedLocal.koVisual,tauntKind:predictedLocal.tauntKind,hitReaction:predictedLocal.hitReaction,artCue:predictedLocal.artCue,artCueFrame:predictedLocal.artCueFrame,respawnTimer:predictedLocal.respawnTimer,footstoolRole:predictedLocal.footstoolRole,footstoolPartnerId:predictedLocal.footstoolPartnerId,footstoolFrame:predictedLocal.footstoolFrame,shieldReaction:predictedLocal.shieldReaction,shieldReactionFrame:predictedLocal.shieldReactionFrame,hitstunFramesRemaining:predictedLocal.hitstunFramesRemaining,floorOrientation:predictedLocal.floorOrientation,floorRollDirection:predictedLocal.floorRollDirection,isFastFalling:predictedLocal.isFastFalling,airDodgeDirection:predictedLocal.airDodgeDirection,hasDoubleJump:predictedLocal.hasDoubleJump,isTumbling:predictedLocal.isTumbling,chargeFrames:predictedLocal.chargeFrames,isGrabbing:predictedLocal.isGrabbing,grabbedPlayerId:predictedLocal.grabbedPlayerId,ledgeId:predictedLocal.ledgeId,
      });
    }

    const hitEvents = this.interpolationBuffer.drainPresentedHits(now);
    if (hitEvents.length) this.options.onHitEvents?.(hitEvents, interpolated.players);
    this.options.onRenderState(interpolated, this.myPlayerId);
  }

  private sendInput(inputEvent: InputEvent): void {
    if(this.canonicalPilot?.send(inputEvent))return;
    const encoded = encode(inputEvent, { ignoreUndefined: true });
    this.socket.emit("game:input", encoded);
  }

  private getStateHash(snapshot: StateSnapshot): string {
    return Object.values(snapshot.players)
      .sort((left, right) => left.slotIndex - right.slotIndex)
      .map(
        (player) =>
          `${player.slotIndex}:${Math.round(player.x)},${Math.round(player.y)},${Math.round(
            player.vx,
          )},${Math.round(player.vy)},${Math.round(player.percent)},${player.stocks},${player.state}`,
      )
      .join("|");
  }
}
