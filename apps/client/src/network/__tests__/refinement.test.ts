import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decode } from "@msgpack/msgpack";
import type { InputEvent, PlayerState, StateSnapshot } from "@smash/shared";
import { MoveId, PlayerStateEnum } from "@smash/shared";
import { InterpolationBuffer } from "../InterpolationBuffer.js";
import { GameClient } from "../GameClient.js";
const { handlers, emit, disconnect } = vi.hoisted(() => ({
  handlers: {} as Record<string, (...args: any[]) => void>, emit: vi.fn(), disconnect: vi.fn(),
}));
vi.mock("socket.io-client", () => ({ io: () => ({
  on: (event: string, callback: (...args: any[]) => void) => { handlers[event] = callback; }, emit, disconnect,
}) }));
const player = (x: number): PlayerState => ({
  id: "remote", slotIndex: 1, x, y: 0, vx: 0, vy: 0, state: PlayerStateEnum.IDLE,
  stateFrame: 0, facing: 1, percent: 0, stocks: 3, characterId: "swift",
  hitPlayerIds: new Set(), staleMoveQueue: [],
} as unknown as PlayerState);
const snap = (tick: number, timestamp: number, x: number): StateSnapshot => ({
  tick, timestamp, players: { remote: player(x) }, lastConfirmedSeq: {},
  matchPhase: "match", winnerId: null, ledges: {}, hitEvents: [],
});
describe("interpolation receipt clock", () => {
  it.each([100_000, -100_000])("ignores server/browser time-origin offset %s", offset => {
    const buffer = new InterpolationBuffer();
    buffer.pushSnapshot(snap(1, offset, 0), 100); buffer.pushSnapshot(snap(4, offset+50, 100), 150);
    expect(buffer.getInterpolatedState(225, "local")?.players.get("remote")?.x).toBeCloseTo(50);
    expect(buffer.getInterpolatedState(250, "local")?.players.get("remote")?.x).toBe(100);
  });
  it("keeps moving through uneven arrivals and advances continuous poses", () => {
    const buffer = new InterpolationBuffer();
    const arrivals = [[0, 100], [3, 170], [6, 185], [9, 277]];
    for (const [now, frame] of [[217, 1], [250, 3], [267, 4], [283.34, 5]]) {
      while (arrivals.length && arrivals[0]![1]! <= now!) {
        const [tick, receivedAt] = arrivals.shift()!;
        const snapshot = snap(tick!, 0, tick! * 10);
        snapshot.players.remote!.stateFrame = tick!;
        buffer.pushSnapshot(snapshot, receivedAt);
      }
      const remote = buffer.getInterpolatedState(now!, "local")?.players.get("remote");
      expect(remote?.x).toBeCloseTo((now! - 200) * 0.6);
      expect(remote?.stateFrame).toBe(frame);
    }
  });
  it("releases each hit once when its remote pose becomes visible", () => {
    const buffer = new InterpolationBuffer();
    buffer.pushSnapshot(snap(0, 0, 0), 100);
    const impact = snap(3, 50, 20);
    impact.players.remote!.state = PlayerStateEnum.HITSTUN;
    impact.hitEvents = [{
      attackerId: "local", defenderId: "remote", moveId: MoveId.JAB,
      damage: 3, knockbackMagnitude: 2, worldX: 20, worldY: 0,
    }];
    buffer.pushSnapshot(impact, 170);
    expect(buffer.getInterpolatedState(249, "local")?.players.get("remote")?.state).toBe(PlayerStateEnum.IDLE);
    expect(buffer.drainPresentedHits(249)).toEqual([]);
    expect(buffer.getInterpolatedState(250, "local")?.players.get("remote")?.state).toBe(PlayerStateEnum.HITSTUN);
    expect(buffer.drainPresentedHits(250)).toEqual(impact.hitEvents);
    expect(buffer.drainPresentedHits(251)).toEqual([]);
    buffer.clear();
    expect(buffer.drainPresentedHits(500)).toEqual([]);
  });
  it("keeps remote grab contact positions until the release snapshot is visible", () => {
    const buffer = new InterpolationBuffer();
    buffer.pushSnapshot(snap(0, 0, 0), 100);
    const hold = snap(3, 50, 40);
    hold.players.remote!.state = PlayerStateEnum.GRAB_HOLDING;
    hold.players.remote!.grabbedPlayerId = "local";
    buffer.pushSnapshot(hold, 170);
    const release = snap(6, 100, 75);
    buffer.pushSnapshot(release, 185);

    const remoteAt = (now: number) => buffer.getInterpolatedState(now, "local")?.players.get("remote");
    expect(remoteAt(249)).toMatchObject({ x: 0, state: PlayerStateEnum.IDLE });
    expect(remoteAt(250)).toMatchObject({ x: 40, state: PlayerStateEnum.GRAB_HOLDING, grabbedPlayerId: "local" });
    expect(remoteAt(299)).toMatchObject({ x: 40, state: PlayerStateEnum.GRAB_HOLDING });
    expect(remoteAt(300)).toMatchObject({ x: 75, state: PlayerStateEnum.IDLE });
  });
  it("accepts only a terminal result at the paused tick and never replays the hit", () => {
    const buffer = new InterpolationBuffer();
    const match = snap(48, 800, 20);
    match.hitEvents = [{
      attackerId: "local", defenderId: "remote", moveId: MoveId.JAB,
      damage: 3, knockbackMagnitude: 2, worldX: 20, worldY: 0,
    }];
    buffer.pushSnapshot(match, 100);
    const result: StateSnapshot = {
      ...match, matchPhase: "result", winnerId: "local",
      players: { remote: { ...match.players.remote!, stocks: 0 } },
    };
    buffer.pushSnapshot({ ...result, tick: 47 }, 120);
    buffer.pushSnapshot(snap(48, 801, 90), 130);
    expect(buffer.getLatestSnapshot()).toBe(match);

    buffer.pushSnapshot(result, 2100);
    buffer.pushSnapshot(match, 2110);
    buffer.pushSnapshot({ ...result, winnerId: null }, 2120);
    expect(buffer.getLatestSnapshot()).toBe(result);
    const rendered = buffer.getInterpolatedState(2130, "local");
    expect(rendered).toMatchObject({ matchPhase: "result", winnerId: "local" });
    expect(rendered?.players.get("remote")?.stocks).toBe(0);
    expect(buffer.drainPresentedHits(2130)).toEqual(match.hitEvents);
    expect(buffer.drainPresentedHits(2140)).toEqual([]);
  });
  it("ignores old snapshots and resets on a new match", () => {
    const buffer = new InterpolationBuffer();
    buffer.pushSnapshot(snap(4, 50, 100), 150); buffer.pushSnapshot(snap(1, 0, 0), 160);
    expect(buffer.getLatestSnapshot()?.tick).toBe(4);
    buffer.clear(); buffer.pushSnapshot(snap(1, 0, 25), 200);
    expect(buffer.getLatestSnapshot()?.tick).toBe(1);
  });
});
describe("online recovery and input cadence", () => {
  const identity = { roomCode: "ABC123", playerId: "p1", rejoinToken: "a".repeat(64) };
  let client: GameClient;
  const onConnected = vi.fn(), onAssigned = vi.fn(), onPhase = vi.fn(), onRender = vi.fn();
  beforeEach(() => {
    for (const key of Object.keys(handlers)) delete handlers[key];
    vi.clearAllMocks(); sessionStorage.clear(); localStorage.clear();
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1)); vi.stubGlobal("cancelAnimationFrame", vi.fn());
    client = new GameClient({ serverUrl: "/", onConnected, onPlayerAssigned: onAssigned,
      onMatchPhaseChange: onPhase, onRenderState: onRender, onRoomCreated: vi.fn(), onPlayerJoined: vi.fn() });
  });
  afterEach(() => { client.disconnect(); vi.unstubAllGlobals(); });
  it.each([30, 60, 120, 144])("sends fixed-rate input independently of %s display Hz", hz => {
    const internal = client as unknown as { myPlayerId: string; renderTick(now: number): void };
    internal.myPlayerId = "p1";
    for (let frame=0;frame<=hz;frame++) internal.renderTick(frame*1000/hz);
    expect(emit.mock.calls.filter(c => c[0] === "game:input")).toHaveLength(61);
  });
  it("omits unset controller fields from binary match input", () => {
    const sender = client as unknown as { sendInput(event: InputEvent): void };
    sender.sendInput({playerId:"p1",tick:1,seq:1,held:16,pressed:16,released:0,
      cStickX:0,cStickY:-1,cStickTilt:undefined,faceAttackPressed:false,rightStickHeld:true});
    sender.sendInput({playerId:"p1",tick:2,seq:2,held:0,pressed:0,released:16,
      faceAttackPressed:undefined,rightStickHeld:false});
    const packets = emit.mock.calls.filter(call => call[0] === "game:input").map(call => decode(call[1]));
    expect(packets[0]).toMatchObject({cStickX:0,cStickY:-1,faceAttackPressed:false,rightStickHeld:true});
    expect(packets[0]).not.toHaveProperty("cStickTilt");
    expect(packets[1]).toMatchObject({rightStickHeld:false});
    expect(packets[1]).not.toHaveProperty("faceAttackPressed");
  });
  it("restores identity and rendering without opening the lobby", () => {
    sessionStorage.setItem("smash:rejoin", JSON.stringify(identity));
    handlers.connect!();
    const request = emit.mock.calls.find(c => c[0] === "room:rejoin")!;
    expect(request[1]).toEqual(identity);
    request[2]({ ok: true, phase: "MATCH", paused: false });
    expect(onAssigned).toHaveBeenCalledWith("p1", "ABC123"); expect(onConnected).not.toHaveBeenCalled();
    expect(onPhase).toHaveBeenCalledWith("match"); expect(requestAnimationFrame).toHaveBeenCalled();
  });
  it("discards saved seats from before private reconnect credentials", () => {
    sessionStorage.setItem("smash:rejoin", JSON.stringify({ roomCode: identity.roomCode, playerId: identity.playerId }));
    handlers.connect!();
    expect(emit).not.toHaveBeenCalledWith("room:rejoin", expect.anything(), expect.anything());
    expect(sessionStorage.getItem("smash:rejoin")).toBeNull();
    expect(onConnected).toHaveBeenCalledOnce();
  });
  it("clears expired identity and returns to normal connection flow", () => {
    sessionStorage.setItem("smash:rejoin", JSON.stringify(identity));
    handlers.connect!(); emit.mock.calls.find(c => c[0] === "room:rejoin")![2]({ ok: false });
    expect(sessionStorage.getItem("smash:rejoin")).toBeNull(); expect(onConnected).toHaveBeenCalledOnce();
  });
  it("keeps selected character identity in predicted rendering", () => {
    const internal = client as unknown as { myPlayerId: string; predictor: { getPredictedState(): PlayerState; onInput(): void }; interpolationBuffer: InterpolationBuffer; renderTick(now: number): void };
    internal.myPlayerId = "remote"; internal.interpolationBuffer.pushSnapshot(snap(1, 0, 10), 0);
    internal.predictor = { getPredictedState: () => player(10), onInput: () => {} };
    internal.renderTick(0);
    expect(onRender.mock.calls[0]?.[0].players.get("remote").characterId).toBe("swift");
  });
});
