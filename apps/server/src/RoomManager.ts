import {isStageBackgroundVariant} from '@smash/shared';
/**
 * @fileoverview Manages room lifecycle for the matchmaking layer.
 *
 * Rooms progress through a linear state machine:
 * `LOBBY → CHARACTER_SELECT → STAGE_SELECT → COUNTDOWN → MATCH → RESULT`
 *
 * Each room holds up to 4 player slots identified by a 6-character
 * alphanumeric code (ambiguous characters `O`, `0`, and `I` excluded).
 * `RoomManager` is pure in-memory state — no I/O, no timers. All socket
 * routing and countdown scheduling live in `createApp.ts`.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Room } from './types.js';
import { STAGE_LAYOUTS, type PlayerId, type CharacterId } from '@smash/shared';

const ROOM_CODE_CHARS = 'ABCDEFGHIJKLMNPQRSTUVWXYZ123456789';
const MAX_PLAYERS = 4;
const REJOIN_GRACE_MS = 30_000;

type DisconnectedPlayerRecord = {
  readonly roomCode: string;
  readonly disconnectedAt: number;
};

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return code;
}

function generatePlayerId(): PlayerId {
  return `player_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Manages room lifecycle and player slot bookkeeping for all active sessions.
 *
 * @remarks
 * **Room state machine**
 *
 * ```
 * LOBBY
 *   └─ all players ready → CHARACTER_SELECT
 *        └─ all characters confirmed → STAGE_SELECT → host confirms stage → all clients prepare art → COUNTDOWN
 *             └─ countdown elapses → MATCH
 *                  └─ match ends / last player disconnects → RESULT
 * ```
 *
 * Any disconnect during `CHARACTER_SELECT` or `COUNTDOWN` resets the room to
 * `LOBBY` and clears all ready/confirmed flags. An empty room is deleted
 * immediately.
 *
 * `RoomManager` is **pure state** — no timers, no socket references on the
 * manager itself. `createApp.ts` owns all I/O and calls these methods to
 * mutate state and read results.
 */
export class RoomManager {
  private rooms = new Map<string, Room>();
  private nextPreparationId = 0;
  private disconnectedPlayers = new Map<PlayerId, DisconnectedPlayerRecord>();

  /**
   * Creates a new room with a unique 6-character code and places the calling
   * socket into slot 0 as the host.
   *
   * @param socketId - socket.io socket ID of the creating player.
   * @returns The new room code, generated player ID, private rejoin token, and slot index (always 0).
   */
  createRoom(socketId: string): { roomCode: string; playerId: PlayerId; slotIndex: number; rejoinToken: string } {
    let roomCode: string;
    do {
      roomCode = generateRoomCode();
    } while (this.rooms.has(roomCode));

    const playerId = generatePlayerId();
    const rejoinToken = randomBytes(32).toString('hex');
    const room: Room = {
      code: roomCode,
      phase: 'LOBBY',
      players: new Map([
        [playerId, { playerId, rejoinToken, socketId, slotIndex: 0, isReady: false, characterId: 'all-rounder', characterConfirmed: false }]
      ]),
      createdAt: Date.now(),
      stageId: 'stage1',
    };
    this.rooms.set(roomCode, room);
    return { roomCode, playerId, slotIndex: 0, rejoinToken };
  }

  /**
   * Adds a player to an existing room.
   *
   * Fails if the room doesn't exist, is not in `LOBBY` phase, or is already
   * at the 4-player maximum.
   *
   * @param roomCode - 6-character room code (case-insensitive).
   * @param socketId - socket.io socket ID of the joining player.
   * @returns The generated player ID, private rejoin token, and slot index, or an `{ error }` object.
   */
  joinRoom(roomCode: string, socketId: string): { playerId: PlayerId; slotIndex: number; rejoinToken: string } | { error: string } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return { error: 'Room not found' };
    if (room.phase !== 'LOBBY') return { error: 'Game already in progress' };
    if (room.players.size >= MAX_PLAYERS) return { error: 'Room is full' };

    const occupied = new Set([...room.players.values()].map(p => p.slotIndex));
    const slotIndex = [0, 1, 2, 3].find(index => !occupied.has(index))!;
    const playerId = generatePlayerId();
    const rejoinToken = randomBytes(32).toString('hex');
    room.players.set(playerId, { playerId, rejoinToken, socketId, slotIndex, isReady: false, characterId: 'all-rounder', characterConfirmed: false });
    return { playerId, slotIndex, rejoinToken };
  }

  /**
   * Marks a player as ready. When all players (minimum 2) are ready, advances
   * the room phase to `CHARACTER_SELECT`.
   *
   * @param roomCode - 6-character room code.
   * @param playerId - Player marking themselves ready.
   * @returns `{ allReady }` flag, or an `{ error }` object.
   */
  setReady(roomCode: string, playerId: PlayerId): { allReady: boolean } | { error: string } {
    const room = this.rooms.get(roomCode);
    if (!room) return { error: 'Room not found' };
    const slot = room.players.get(playerId);
    if (!slot) return { error: 'Player not in room' };

    if (room.phase !== 'LOBBY') return { error: 'Not in lobby' };
    slot.isReady = true;
    const allReady = room.players.size >= 2 && [...room.players.values()].every(p => p.isReady);
    if (allReady) room.phase = 'CHARACTER_SELECT';
    return { allReady };
  }

  /**
   * Updates a player's character selection. Resets their `characterConfirmed`
   * flag so they must re-confirm after changing their pick.
   *
   * Only valid during `CHARACTER_SELECT` phase.
   *
   * @param roomCode - 6-character room code.
   * @param playerId - Player making the selection.
   * @param characterId - The chosen character.
   * @returns `{ ok: true }` or an `{ error }` object.
   */
  selectCharacter(roomCode: string, playerId: PlayerId, characterId: CharacterId): { ok: true } | { error: string } {
    const room = this.rooms.get(roomCode);
    if (!room) return { error: 'Room not found' };
    if (room.phase !== 'CHARACTER_SELECT') return { error: 'Not in character select phase' };

    const slot = room.players.get(playerId);
    if (!slot) return { error: 'Player not in room' };

    slot.characterId = characterId;
    slot.characterConfirmed = false;
    return { ok: true };
  }

  /**
   * Locks in a player's character selection. When all players (minimum 2)
   * have confirmed, advances the room phase to `STAGE_SELECT`.
   *
   * Only valid during `CHARACTER_SELECT` phase.
   *
   * @param roomCode - 6-character room code.
   * @param playerId - Player confirming their selection.
   * @returns `{ allConfirmed }` flag, or an `{ error }` object.
   */
  confirmCharacter(roomCode: string, playerId: PlayerId): { allConfirmed: boolean } | { error: string } {
    const room = this.rooms.get(roomCode);
    if (!room) return { error: 'Room not found' };
    if (room.phase !== 'CHARACTER_SELECT') return { error: 'Not in character select phase' };

    const slot = room.players.get(playerId);
    if (!slot) return { error: 'Player not in room' };

    slot.characterConfirmed = true;

    const allConfirmed =
      room.players.size >= 2 && [...room.players.values()].every((player) => player.characterConfirmed);

    if (allConfirmed) {
      room.phase = 'STAGE_SELECT';
    }

    return { allConfirmed };
  }

  getSelectionState(roomCode:string) {
    const room=this.rooms.get(roomCode);if(!room)return null;
    const players=[...room.players.values()].sort((a,b)=>a.slotIndex-b.slotIndex);
    const preparation = room.stagePreparation;
    return {phase:room.phase,hostPlayerId:players[0]?.playerId,stageId:room.stageId,stageBackgroundVariant:room.stageBackgroundVariant??0,players:players.map(p=>({playerId:p.playerId,slotIndex:p.slotIndex,characterId:p.characterId,confirmed:p.characterConfirmed,ready:p.isReady})), ...(preparation ? { preparation: { id: preparation.id, readyPlayerIds: [...preparation.readyPlayers] } } : {})};
  }
  unconfirmCharacter(code:string,id:PlayerId):{ok:true}|{error:string}{
    const room=this.rooms.get(code);if(!room)return {error:'Room not found'};
    const player=room.players.get(id);if(!player)return {error:'Player not in room'};
    if(room.phase!=='CHARACTER_SELECT'&&room.phase!=='STAGE_SELECT')return {error:'Selection is already closed'};
    delete room.stagePreparation;
    player.characterConfirmed=false;room.phase='CHARACTER_SELECT';return {ok:true};
  }
  selectionBack(code:string,id:PlayerId):{ok:true}|{error:string}{
    const room=this.rooms.get(code);if(!room||!room.players.has(id))return {error:'Player not in room'};
    if(room.phase==='STAGE_SELECT'){
      if(this.getSelectionState(code)?.hostPlayerId!==id)return {error:'Only the host can return everyone to fighters'};
      delete room.stagePreparation;
      room.phase='CHARACTER_SELECT';for(const p of room.players.values())p.characterConfirmed=false;
    }else if(room.phase==='CHARACTER_SELECT'){this.resetToLobby(code);}else return {error:'Cannot go back from this phase'};
    return {ok:true};
  }
  selectStage(code:string,id:PlayerId,stageId:unknown):{ok:true}|{error:string}{
    const room=this.rooms.get(code);if(!room||!room.players.has(id))return {error:'Player not in room'};
    if(room.phase!=='STAGE_SELECT')return {error:'Not in stage select'};
    if(this.getSelectionState(code)?.hostPlayerId!==id)return {error:'Only the host can choose the stage'};
    const selection=typeof stageId==='object'&&stageId!==null?stageId as {id?:unknown;backgroundVariant?:unknown}:null;
    const variant=selection?.backgroundVariant??0;
    stageId=selection?.id??stageId;
    if(typeof stageId!=='string'||!Object.hasOwn(STAGE_LAYOUTS,stageId))return {error:'Invalid stage'};
    if(!isStageBackgroundVariant(stageId,variant))return {error:'Invalid stage background'};
    if (room.stagePreparation && (room.stageId !== stageId || (room.stageBackgroundVariant??0)!==variant)) return {error:'The arena is already being prepared'};
    room.stageId=stageId;room.stageBackgroundVariant=variant;return {ok:true};
  }
  confirmStage(code:string,id:PlayerId):{ok:true}|{error:string}{
    const room=this.rooms.get(code);if(!room||!room.players.has(id))return {error:'Player not in room'};
    if(room.phase!=='STAGE_SELECT'||this.getSelectionState(code)?.hostPlayerId!==id)return {error:'Only the host can start from stage select'};
    if(room.players.size<2||![...room.players.values()].every(p=>p.characterConfirmed))return {error:'Players are not ready'};
    room.stagePreparation ??= { id: ++this.nextPreparationId, readyPlayers: new Set() };
    return {ok:true};
  }

  markStagePrepared(code: string, id: PlayerId, preparationId: unknown): { ok: true; allPrepared: boolean } | { error: string } {
    const room = this.rooms.get(code);
    const preparation = room?.stagePreparation;
    if (!room || !room.players.has(id)) return { error: 'Player not in room' };
    if (room.phase !== 'STAGE_SELECT' || !preparation || preparation.id !== preparationId) {
      return { error: 'Arena preparation has changed' };
    }
    if (this.disconnectedPlayers.has(id)) return { error: 'Player is disconnected' };
    preparation.readyPlayers.add(id);
    const allPrepared = preparation.readyPlayers.size === room.players.size;
    if (allPrepared) {
      delete room.stagePreparation;
      room.phase = 'COUNTDOWN';
    }
    return { ok: true, allPrepared };
  }

  /**
   * Returns a map of player ID to character ID for all players in the room.
   * Used to seed a new {@link MatchSession} with character selections just
   * before the match starts.
   *
   * @param roomCode - 6-character room code.
   * @returns Partial record of player ID to character ID; empty object if room not found.
   */
  getCharacterSelections(roomCode: string): Partial<Record<PlayerId, CharacterId>> {
    const room = this.rooms.get(roomCode);
    if (!room) return {};

    const selections: Partial<Record<PlayerId, CharacterId>> = {};
    for (const [playerId, slot] of room.players.entries()) {
      selections[playerId] = slot.characterId;
    }

    return selections;
  }

  /**
   * Marks a player as temporarily disconnected without removing their room slot.
   *
   * @param playerId - Player that disconnected mid-session.
   * @returns `{ ok: true }` when tracked, or `{ error }` if the player isn't present.
   */
  markDisconnected(playerId: PlayerId): { ok: true } | { error: string } {
    for (const [roomCode, room] of this.rooms.entries()) {
      const slot = room.players.get(playerId);
      if (slot) {
        if (room.phase === 'RESULT') slot.isReady = false;
        room.stagePreparation?.readyPlayers.delete(playerId);
        this.disconnectedPlayers.set(playerId, {
          roomCode,
          disconnectedAt: Date.now(),
        });
        return { ok: true };
      }
    }
    return { error: 'Player not in room' };
  }

  /**
   * Rebinds a disconnected player to a new socket ID when they reconnect.
   *
   * @param roomCode - 6-character room code.
   * @param playerId - Rejoining player ID.
   * @param rejoinToken - Private credential issued when the player took the seat.
   * @param newSocketId - New socket.io socket ID after reconnect.
   * @returns `{ ok: true, slotIndex }` on success, or `{ error }` when rejoin fails.
   */
  rejoinRoom(roomCode: string, playerId: PlayerId, rejoinToken: string, newSocketId: string): { ok: true; slotIndex: number } | { error: string } {
    const normalizedRoomCode = roomCode.toUpperCase();
    const room = this.rooms.get(normalizedRoomCode);
    if (!room) return { error: 'Room not found' };

    const slot = room.players.get(playerId);
    if (!slot) return { error: 'Player not in room' };

    const token = Buffer.from(rejoinToken);
    const expected = Buffer.from(slot.rejoinToken);
    if (token.length !== expected.length || !timingSafeEqual(token, expected)) {
      return { error: 'Invalid rejoin credential' };
    }

    const disconnected = this.disconnectedPlayers.get(playerId);
    if (!disconnected || disconnected.roomCode !== normalizedRoomCode) {
      return { error: 'Player is not disconnected' };
    }

    const elapsedMs = Date.now() - disconnected.disconnectedAt;
    if (elapsedMs > REJOIN_GRACE_MS) {
      this.disconnectedPlayers.delete(playerId);
      return { error: 'Rejoin grace window expired' };
    }

    slot.socketId = newSocketId;
    this.disconnectedPlayers.delete(playerId);
    return { ok: true, slotIndex: slot.slotIndex };
  }

  /**
   * Advances the room phase to `MATCH`. Called by `createApp.ts` when the
   * countdown timer elapses and the {@link MatchSession} is about to start.
   *
   * @param roomCode - 6-character room code.
   */
  startMatch(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (room) room.phase = 'MATCH';
  }

  /**
   * Advances the room phase to `RESULT`. Called by `createApp.ts` when the
   * {@link MatchSession} fires `onMatchOver` or a player disconnects mid-match.
   *
   * @param roomCode - 6-character room code.
   */
  endMatch(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    room.phase = 'RESULT';
    for (const player of room.players.values()) player.isReady = false;
  }

  /** Replay the same selections. Every seat must opt in again and acknowledge
   * a new artwork preparation before a countdown can begin. */
  readyForRematch(code: string, id: PlayerId): { ok: true } | { error: string } {
    const room = this.rooms.get(code);
    const player = room?.players.get(id);
    if (!room || !player || this.disconnectedPlayers.has(id)) return { error: 'Player not in room' };
    if (room.phase !== 'RESULT') return { error: 'This match has no pending rematch' };
    if (room.players.size < 2) return { error: 'No opponents left in this room' };
    player.isReady = true;
    if ([...room.players.values()].every(p => p.isReady && !this.disconnectedPlayers.has(p.playerId))) {
      // MatchSession assigns consecutive slots in getPlayerIds() order. If
      // someone left, update the new intro only after everyone has consented.
      let slot = 0;
      for (const seat of room.players.values()) seat.slotIndex = slot++;
      delete room.result;
      room.phase = 'STAGE_SELECT';
      room.stagePreparation = { id: ++this.nextPreparationId, readyPlayers: new Set() };
    }
    return { ok: true };
  }

  /**
   * Resets a room back to `LOBBY` phase and clears all ready/confirmed flags.
   * Used after a match ends to allow a rematch without re-creating the room.
   *
   * @param roomCode - 6-character room code.
   */
  resetToLobby(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    room.phase = 'LOBBY';
    delete room.result;
    delete room.stagePreparation;
    for (const player of room.players.values()) {
      player.isReady = false;
      player.characterConfirmed = false;
    }
  }

  /**
   * Removes a player by socket ID. If the room becomes empty it is deleted. If
   * the room was in `CHARACTER_SELECT` or `COUNTDOWN` phase it is reset to
   * `LOBBY` and all remaining players' ready/confirmed flags are cleared.
   *
   * @param socketId - socket.io socket ID of the disconnecting player.
   * @returns The room code and player ID that were removed, or `null` if the
   *   socket was not found in any room.
   */
  removePlayer(socketId: string): { roomCode: string; playerId: PlayerId } | null {
    for (const [roomCode, room] of this.rooms.entries()) {
      for (const [playerId, slot] of room.players.entries()) {
        if (slot.socketId === socketId) {
          this.disconnectedPlayers.delete(playerId);
          room.players.delete(playerId);
          // A changed lineup needs fresh consent from the remaining seats.
          if (room.phase === 'RESULT') {
            for (const player of room.players.values()) player.isReady = false;
          }
          if (room.phase === 'CHARACTER_SELECT' || room.phase === 'STAGE_SELECT' || room.phase === 'COUNTDOWN') {
            room.phase = 'LOBBY';
            delete room.stagePreparation;
            for (const remainingSlot of room.players.values()) {
              remainingSlot.isReady = false;
              remainingSlot.characterConfirmed = false;
            }
          }
          if (room.players.size === 0) {
            this.rooms.delete(roomCode);
          }
          return { roomCode, playerId };
        }
      }
    }
    return null;
  }

  /**
   * Looks up a room by its code.
   *
   * @param roomCode - 6-character room code.
   * @returns The {@link Room} object, or `undefined` if not found.
   */
  getRoom(roomCode: string): Room | undefined {
    return this.rooms.get(roomCode);
  }

  /**
   * Finds the room and player ID associated with a socket ID. Used on every
   * incoming socket event to resolve the caller's identity without requiring
   * the client to send their player ID in every message.
   *
   * @param socketId - socket.io socket ID to search for.
   * @returns The matching `{ room, playerId }` pair, or `null` if not found.
   */
  getRoomBySocketId(socketId: string): { room: Room; playerId: PlayerId } | null {
    for (const room of this.rooms.values()) {
      for (const [playerId, slot] of room.players.entries()) {
        if (slot.socketId === socketId) {
          return { room, playerId };
        }
      }
    }
    return null;
  }

  /**
   * Returns an ordered list of all player IDs in a room.
   * Used to seed a new {@link MatchSession} just before `game:start` is emitted.
   *
   * @param roomCode - 6-character room code.
   * @returns Array of player IDs in insertion order; empty array if room not found.
   */
  getPlayerIds(roomCode: string): PlayerId[] {
    return [...(this.rooms.get(roomCode)?.players.keys() ?? [])];
  }
}
