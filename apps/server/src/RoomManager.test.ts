import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomManager } from './RoomManager.js';

function createTwoPlayerRoom(manager: RoomManager): {
  roomCode: string;
  hostPlayerId: string;
  guestPlayerId: string;
} {
  const created = manager.createRoom('socket-host');
  const joined = manager.joinRoom(created.roomCode, 'socket-guest');

  if ('error' in joined) {
    throw new Error(`Failed to join room in test setup: ${joined.error}`);
  }

  return {
    roomCode: created.roomCode,
    hostPlayerId: created.playerId,
    guestPlayerId: joined.playerId,
  };
}

describe('RoomManager character select flow', () => {
  it('createRoom and joinRoom initialize character defaults', () => {
    const manager = new RoomManager();
    const created = manager.createRoom('socket-host');
    const joined = manager.joinRoom(created.roomCode, 'socket-guest');

    if ('error' in joined) {
      throw new Error(`Expected join to succeed: ${joined.error}`);
    }

    const room = manager.getRoom(created.roomCode);
    expect(room).toBeDefined();

    const hostSlot = room?.players.get(created.playerId);
    const guestSlot = room?.players.get(joined.playerId);

    expect(hostSlot?.characterId).toBe('all-rounder');
    expect(hostSlot?.characterConfirmed).toBe(false);
    expect(guestSlot?.characterId).toBe('all-rounder');
    expect(guestSlot?.characterConfirmed).toBe(false);
  });

  it('setReady transitions to CHARACTER_SELECT (not COUNTDOWN) when all players are ready', () => {
    const manager = new RoomManager();
    const setup = createTwoPlayerRoom(manager);

    const firstReady = manager.setReady(setup.roomCode, setup.hostPlayerId);
    const secondReady = manager.setReady(setup.roomCode, setup.guestPlayerId);

    expect('error' in firstReady).toBe(false);
    expect('error' in secondReady).toBe(false);

    const room = manager.getRoom(setup.roomCode);
    expect(room?.phase).toBe('CHARACTER_SELECT');
  });

  it('selectCharacter returns error outside CHARACTER_SELECT phase', () => {
    const manager = new RoomManager();
    const created = manager.createRoom('socket-host');

    const result = manager.selectCharacter(created.roomCode, created.playerId, 'abe-lincoln');
    expect(result).toEqual({ error: 'Not in character select phase' });
  });

  it('selectCharacter updates character and resets confirmation during CHARACTER_SELECT', () => {
    const manager = new RoomManager();
    const setup = createTwoPlayerRoom(manager);

    manager.setReady(setup.roomCode, setup.hostPlayerId);
    manager.setReady(setup.roomCode, setup.guestPlayerId);

    const firstConfirm = manager.confirmCharacter(setup.roomCode, setup.hostPlayerId);
    expect('error' in firstConfirm).toBe(false);

    const selectResult = manager.selectCharacter(setup.roomCode, setup.hostPlayerId, 'abe-lincoln');
    expect(selectResult).toEqual({ ok: true });

    const room = manager.getRoom(setup.roomCode);
    const slot = room?.players.get(setup.hostPlayerId);
    expect(slot?.characterId).toBe('abe-lincoln');
    expect(slot?.characterConfirmed).toBe(false);
  });

  it('confirmCharacter keeps CHARACTER_SELECT when only 1 of 2 players is confirmed', () => {
    const manager = new RoomManager();
    const setup = createTwoPlayerRoom(manager);

    manager.setReady(setup.roomCode, setup.hostPlayerId);
    manager.setReady(setup.roomCode, setup.guestPlayerId);

    const result = manager.confirmCharacter(setup.roomCode, setup.hostPlayerId);
    expect(result).toEqual({ allConfirmed: false });

    const room = manager.getRoom(setup.roomCode);
    expect(room?.phase).toBe('CHARACTER_SELECT');
  });

  it('confirmCharacter transitions to STAGE_SELECT when all players are confirmed', () => {
    const manager = new RoomManager();
    const setup = createTwoPlayerRoom(manager);

    manager.setReady(setup.roomCode, setup.hostPlayerId);
    manager.setReady(setup.roomCode, setup.guestPlayerId);

    const first = manager.confirmCharacter(setup.roomCode, setup.hostPlayerId);
    const second = manager.confirmCharacter(setup.roomCode, setup.guestPlayerId);

    expect(first).toEqual({ allConfirmed: false });
    expect(second).toEqual({ allConfirmed: true });

    const room = manager.getRoom(setup.roomCode);
    expect(room?.phase).toBe('STAGE_SELECT');
  });

  it('getCharacterSelections returns exact player-to-character map', () => {
    const manager = new RoomManager();
    const setup = createTwoPlayerRoom(manager);

    manager.setReady(setup.roomCode, setup.hostPlayerId);
    manager.setReady(setup.roomCode, setup.guestPlayerId);

    manager.selectCharacter(setup.roomCode, setup.hostPlayerId, 'abe-lincoln');
    manager.selectCharacter(setup.roomCode, setup.guestPlayerId, 'all-rounder');

    const selections = manager.getCharacterSelections(setup.roomCode);
    expect(selections).toEqual({
      [setup.hostPlayerId]: 'abe-lincoln',
      [setup.guestPlayerId]: 'all-rounder',
    });
  });

  it('resetToLobby clears characterConfirmed and preserves characterId', () => {
    const manager = new RoomManager();
    const setup = createTwoPlayerRoom(manager);

    manager.setReady(setup.roomCode, setup.hostPlayerId);
    manager.setReady(setup.roomCode, setup.guestPlayerId);
    manager.selectCharacter(setup.roomCode, setup.hostPlayerId, 'abe-lincoln');
    manager.confirmCharacter(setup.roomCode, setup.hostPlayerId);

    manager.resetToLobby(setup.roomCode);

    const room = manager.getRoom(setup.roomCode);
    const hostSlot = room?.players.get(setup.hostPlayerId);

    expect(room?.phase).toBe('LOBBY');
    expect(hostSlot?.characterId).toBe('abe-lincoln');
    expect(hostSlot?.characterConfirmed).toBe(false);
    expect(hostSlot?.isReady).toBe(false);
  });

  it('removePlayer during CHARACTER_SELECT resets phase to LOBBY and clears ready/confirmed for remaining players', () => {
    const manager = new RoomManager();
    const setup = createTwoPlayerRoom(manager);

    manager.setReady(setup.roomCode, setup.hostPlayerId);
    manager.setReady(setup.roomCode, setup.guestPlayerId);
    manager.selectCharacter(setup.roomCode, setup.hostPlayerId, 'abe-lincoln');
    manager.confirmCharacter(setup.roomCode, setup.hostPlayerId);

    const removed = manager.removePlayer('socket-host');
    expect(removed).not.toBeNull();

    const room = manager.getRoom(setup.roomCode);
    const guestSlot = room?.players.get(setup.guestPlayerId);
    expect(room?.phase).toBe('LOBBY');
    expect(guestSlot?.isReady).toBe(false);
    expect(guestSlot?.characterConfirmed).toBe(false);
    expect(guestSlot?.characterId).toBe('all-rounder');
  });

  it('removePlayer during COUNTDOWN resets phase to LOBBY and clears ready/confirmed for remaining players', () => {
    const manager = new RoomManager();
    const setup = createTwoPlayerRoom(manager);

    manager.setReady(setup.roomCode, setup.hostPlayerId);
    manager.setReady(setup.roomCode, setup.guestPlayerId);
    manager.confirmCharacter(setup.roomCode, setup.hostPlayerId);
    manager.confirmCharacter(setup.roomCode, setup.guestPlayerId);

    const before = manager.getRoom(setup.roomCode);
    expect(before?.phase).toBe('STAGE_SELECT');
    manager.confirmStage(setup.roomCode, setup.hostPlayerId);
    const preparationId = manager.getSelectionState(setup.roomCode)?.preparation?.id;
    manager.markStagePrepared(setup.roomCode, setup.hostPlayerId, preparationId);
    manager.markStagePrepared(setup.roomCode, setup.guestPlayerId, preparationId);
    expect(before?.phase).toBe('COUNTDOWN');

    const removed = manager.removePlayer('socket-host');
    expect(removed).not.toBeNull();

    const room = manager.getRoom(setup.roomCode);
    const guestSlot = room?.players.get(setup.guestPlayerId);
    expect(room?.phase).toBe('LOBBY');
    expect(guestSlot?.isReady).toBe(false);
    expect(guestSlot?.characterConfirmed).toBe(false);
    expect(guestSlot?.characterId).toBe('all-rounder');
  });
});

describe('RoomManager rejoin spike', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejoinRoom succeeds within grace window and rebinds socketId', () => {
    const manager = new RoomManager();
    const created = manager.createRoom('socket-host');

    const marked = manager.markDisconnected(created.playerId);
    expect(marked).toEqual({ ok: true });

    const rejoin = manager.rejoinRoom(created.roomCode, created.playerId, created.rejoinToken, 'socket-host-rejoin');
    expect(rejoin).toEqual({ ok: true, slotIndex: 0 });

    const room = manager.getRoom(created.roomCode);
    expect(room?.players.get(created.playerId)?.socketId).toBe('socket-host-rejoin');
  });

  it('rejoinRoom returns error for unknown playerId', () => {
    const manager = new RoomManager();
    const created = manager.createRoom('socket-host');

    const rejoin = manager.rejoinRoom(created.roomCode, 'player_unknown', created.rejoinToken, 'socket-new');
    expect(rejoin).toEqual({ error: 'Player not in room' });
  });

  it('rejoinRoom returns error after grace window expires', () => {
    const manager = new RoomManager();
    const created = manager.createRoom('socket-host');

    const marked = manager.markDisconnected(created.playerId);
    expect(marked).toEqual({ ok: true });

    vi.advanceTimersByTime(30_001);

    const rejoin = manager.rejoinRoom(created.roomCode, created.playerId, created.rejoinToken, 'socket-host-rejoin');
    expect(rejoin).toEqual({ error: 'Rejoin grace window expired' });
  });
});

describe('private rematch', () => {
  it('requires fresh votes and fresh artwork acknowledgements, preserving the stage and seats', () => {
    const manager = new RoomManager();
    const { roomCode: code, hostPlayerId: a, guestPlayerId: b } = createTwoPlayerRoom(manager);
    for (const id of [a, b]) manager.setReady(code, id);
    manager.selectCharacter(code, a, 'abe-lincoln');
    for (const id of [a, b]) manager.confirmCharacter(code, id);
    manager.selectStage(code, a, { id: 'stage10', backgroundVariant: 2 });
    manager.confirmStage(code, a);
    const old = manager.getSelectionState(code)!.preparation!.id;
    for (const id of [a, b]) manager.markStagePrepared(code, id, old);
    manager.startMatch(code);
    expect(manager.readyForRematch(code, a)).toHaveProperty('error');
    manager.endMatch(code);
    expect(manager.readyForRematch(code, 'outsider')).toHaveProperty('error');
    for (let i = 0; i < 2; i++) expect(manager.readyForRematch(code, b)).toEqual({ ok: true });
    expect(manager.getSelectionState(code)).toMatchObject({ phase: 'RESULT', players: [{ ready: false }, { ready: true }] });
    manager.readyForRematch(code, a);
    const next = manager.getSelectionState(code)!;
    expect(next).toMatchObject({ phase: 'STAGE_SELECT', stageId: 'stage10', stageBackgroundVariant: 2,
      players: [{ playerId: a, characterId: 'abe-lincoln' }, { playerId: b }], preparation: { readyPlayerIds: [] } });
    expect(manager.markStagePrepared(code, a, old)).toHaveProperty('error');
    expect(manager.markStagePrepared(code, b, next.preparation!.id)).toMatchObject({ allPrepared: false });
    expect(manager.markStagePrepared(code, a, next.preparation!.id)).toMatchObject({ allPrepared: true });
  });

  it('keeps the old result seats until consent and aligns a smaller rematch with the next simulation', () => {
    const manager = new RoomManager();
    const { roomCode: code } = createTwoPlayerRoom(manager);
    manager.joinRoom(code, 'third');
    manager.endMatch(code);
    manager.removePlayer('socket-guest');
    expect(manager.getSelectionState(code)!.players.map(p => p.slotIndex)).toEqual([0,2]);
    for (const id of manager.getPlayerIds(code)) manager.readyForRematch(code,id);
    expect(manager.getSelectionState(code)!.players.map(p => p.slotIndex)).toEqual([0,1]);
  });

  it('withdraws consent when a player leaves and disallows solo rematches', () => {
    const manager = new RoomManager();
    const { roomCode: code, hostPlayerId: a } = createTwoPlayerRoom(manager);
    manager.joinRoom(code, 'third');
    manager.endMatch(code);
    manager.readyForRematch(code, a);
    manager.removePlayer('third');
    expect(manager.getSelectionState(code)!.players.every(p => !p.ready)).toBe(true);
    manager.removePlayer('socket-guest');
    expect(manager.readyForRematch(code, a)).toHaveProperty('error');
  });
});
