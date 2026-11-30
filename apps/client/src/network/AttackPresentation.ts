import { FSMController, getMoveDataForCharacter, prepareActionInput, resolveAttackFlick, selectAttackMove, type AttackFlickMemory } from '@smash/engine';
import { INPUT_BITS as B, MoveId, type InputEvent, type PlayerState, type StateSnapshot } from '@smash/shared';
const STEP = 1000 / 60;
const READY = new Set(['IDLE', 'WALK', 'DASH', 'RUN', 'CROUCH', 'AIRBORNE', 'DOUBLE_JUMP']);
/** Local animation only: no hitboxes, damage, velocity, resource use or action unlocks. */
export class AttackPresentation {
    private pending: {
        seq: number;
        move: MoveId;
        state: string;
        time: number;
        facing: 1 | -1;
        stocks: number;
        percent: number;
    } | undefined;
    private confirmed: {
        player: PlayerState;
        time: number;
        tick: number;
        shown: number;
    } | undefined;
    private flick: AttackFlickMemory | undefined;
    private paused = false;
    onInput(player: PlayerState | null, raw: InputEvent, now: number): void {
        const resolved = resolveAttackFlick(raw, this.flick);
        this.flick = resolved.memory;
        const input = resolved.input;
        if (this.paused || this.pending || !player || !READY.has(player.state) || player.isKnockedOut || player.respawnTimer > 0 || player.hitlagFramesRemaining > 0 || player.hitstunFramesRemaining > 0 || player.isGrabbing || player.grabbedPlayerId)
            return;
        if (!(input.pressed & (B.ATTACK | B.SPECIAL)) || (input.pressed & (B.GRAB | B.JUMP)) || (input.held & B.SHIELD))
            return;
        const prepared = prepareActionInput({ ...player }, input), next = new FSMController().tick(prepared.player, prepared.input);
        if (next.state !== 'ATTACK' && next.state !== 'AIR_ATTACK')
            return;
        const running = player.state === 'DASH' || player.state === 'RUN';
        const dash = next.state === 'ATTACK' && running && (input.pressed & B.ATTACK) && !(input.pressed & B.SPECIAL) && !input.smashAttack && Math.hypot(input.cStickX ?? 0, input.cStickY ?? 0) < .55;
        const move = dash ? MoveId.DASH_ATTACK : selectAttackMove(next, input);
        if (getMoveDataForCharacter(player.characterId, move).isGrab)
            return;
        const facing = next.isGrounded && Math.abs(input.cStickX ?? 0) > Math.abs(input.cStickY ?? 0) && Math.hypot(input.cStickX ?? 0, input.cStickY ?? 0) >= .55 ? ((input.cStickX ?? 0) < 0 ? -1 : 1) : next.isGrounded && Boolean(input.held & B.LEFT) !== Boolean(input.held & B.RIGHT) ? ((input.held & B.LEFT) ? -1 : 1) : next.facing;
        this.pending = { seq: raw.seq, move, state: next.state, time: now, facing, stocks: player.stocks, percent: player.percent };
    }
    onSnapshot(snapshot: StateSnapshot, id: string, now: number): void {
        const p = snapshot.players[id];
        if (!p)
            return;
        const pendingFrame = this.pending && p.currentMoveId === this.pending.move && p.state === this.pending.state ? Math.min(Math.max(0, getMoveDataForCharacter(p.characterId, this.pending.move).startupFrames - 1), Math.max(0, Math.floor((now - this.pending.time) / STEP))) : 0;
        if (this.pending && ((snapshot.lastConfirmedSeq[id] ?? -1) >= this.pending.seq || p.isKnockedOut || p.respawnTimer > 0 || p.stocks !== this.pending.stocks || p.percent !== this.pending.percent || p.hitlagFramesRemaining > 0 || p.hitstunFramesRemaining > 0 || p.isGrabbing || p.grabbedPlayerId))
            this.pending = undefined;
        const previous = this.confirmed;
        if (previous && snapshot.tick < previous.tick)
            return;
        const continuing = previous && previous.player.currentMoveId === p.currentMoveId && previous.player.state === p.state && p.stateFrame >= previous.player.stateFrame && p.stocks === previous.player.stocks && snapshot.tick-p.stateFrame===previous.tick-previous.player.stateFrame && p.hitlagFramesRemaining === 0 && previous.player.hitlagFramesRemaining === 0;
        this.confirmed = { player: p, time: now, tick: snapshot.tick, shown: Math.max(pendingFrame, continuing ? previous.shown : p.stateFrame) };
    }
    present(player: PlayerState, now: number): PlayerState {
        if (this.paused || player.isKnockedOut || player.respawnTimer > 0 || player.hitlagFramesRemaining > 0 || player.hitstunFramesRemaining > 0 || player.isGrabbing || player.grabbedPlayerId)
            return player;
        const confirmed = this.confirmed;
        if ((player.state === 'ATTACK' || player.state === 'AIR_ATTACK') && player.currentMoveId && confirmed && confirmed.player.currentMoveId === player.currentMoveId && confirmed.player.state === player.state) {
            const data = getMoveDataForCharacter(player.characterId, player.currentMoveId);
            // Paired interactions and smash charge stay on the authoritative frame.
            if (data.isGrab || (data.chargeMax && player.stateFrame - (player.chargeFrames ?? 0) < data.startupFrames) || ['PUMMEL', 'FORWARD_THROW', 'BACK_THROW', 'UP_THROW', 'DOWN_THROW'].includes(player.currentMoveId))
                return player;
            const ahead = Math.min(6, Math.max(0, Math.floor((now - confirmed.time) / STEP + 1e-6)));
            const frame = Math.min(data.startupFrames + data.activeFrames + data.recoveryFrames + (data.chargeMax ? (player.chargeFrames ?? 0) : 0) - 1, Math.max(confirmed.shown, player.stateFrame + ahead));
            confirmed.shown = frame;
            return { ...player, stateFrame: frame };
        }
        const pending = this.pending;
        if (!pending || !READY.has(player.state) || pending.stocks !== player.stocks || pending.percent !== player.percent || (pending.state === 'AIR_ATTACK' && player.isGrounded) || now - pending.time > 500) {
            if (pending && now - pending.time > 500)
                this.pending = undefined;
            return player;
        }
        const data = getMoveDataForCharacter(player.characterId, pending.move);
        return { ...player, state: pending.state, stateFrame: Math.min(Math.max(0, data.startupFrames - 1), Math.max(0, Math.floor((now - pending.time) / STEP))), currentMoveId: pending.move, facing: pending.facing, chargeFrames: 0, activeHitbox: null, artCue: undefined, artCueFrame: undefined };
    }
    setPaused(value: boolean, now: number): void { this.paused = value; this.pending = undefined; if (this.confirmed) {
        this.confirmed.time = now;
        this.confirmed.shown = this.confirmed.player.stateFrame;
    } }
    clear(): void { this.pending = undefined; this.confirmed = undefined; this.flick = undefined; this.paused = false; }
}
