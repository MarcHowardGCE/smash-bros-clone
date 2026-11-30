import { INPUT_BITS, MoveId, PlayerStateEnum, inputVector, type InputEvent, type PlayerState } from '@smash/shared';
const isHeld = (input: InputEvent | null, bit: number) => Boolean((input?.held ?? 0) & bit);
const isPressed = (input: InputEvent | null, bit: number) => Boolean((input?.pressed ?? 0) & bit);
/** Pure move choice; callers retain authority over eligibility, hits and outcomes. */
export function selectAttackMove(player: PlayerState, input: InputEvent | null): MoveId {
    const attackDirection = isPressed(input, INPUT_BITS.ATTACK) &&
        !isPressed(input, INPUT_BITS.GRAB) && (!isPressed(input, INPUT_BITS.SPECIAL) || input?.smashAttack)
        ? input?.attackAim?.held : undefined;
    const aimingInput = attackDirection === undefined || !input ? input : { ...input, held: attackDirection };
    if (player.isGrounded && isHeld(input, INPUT_BITS.SHIELD) && isPressed(input, INPUT_BITS.ATTACK) && !isPressed(input, INPUT_BITS.GRAB) && ((input?.smashAttack && isHeld(aimingInput, INPUT_BITS.UP)) || (!input?.cStickTilt && (input?.cStickY ?? 0) <= -.55 && Math.abs(input?.cStickY ?? 0) > Math.abs(input?.cStickX ?? 0))))
        return MoveId.UP_SMASH;
    const cx = input?.cStickX ?? 0, cy = input?.cStickY ?? 0, cAttack = isPressed(input, INPUT_BITS.ATTACK) && Math.hypot(cx, cy) >= .55;
    if (input?.smashAttack && !isHeld(input, INPUT_BITS.SHIELD) && player.isGrounded) {
        const up = isHeld(aimingInput, INPUT_BITS.UP), down = isHeld(aimingInput, INPUT_BITS.DOWN);
        return up ? MoveId.UP_SMASH : down ? MoveId.DOWN_SMASH : MoveId.FORWARD_SMASH;
    }
    if (cAttack && !isPressed(input, INPUT_BITS.GRAB) && !isPressed(input, INPUT_BITS.SPECIAL) && !player.isGrabbing && player.state !== PlayerStateEnum.GRAB_HOLDING) {
        const vertical = Math.abs(cy) > Math.abs(cx);
        if (!player.isGrounded)
            return vertical ? (cy < 0 ? MoveId.UP_AIR : MoveId.DOWN_AIR) : (cx * player.facing < 0 ? MoveId.BACK_AIR : MoveId.FORWARD_AIR);
        if (input?.cStickTilt)
            return vertical ? (cy < 0 ? MoveId.UP_TILT : MoveId.DOWN_TILT) : MoveId.FORWARD_TILT;
        return vertical ? (cy < 0 ? MoveId.UP_SMASH : MoveId.DOWN_SMASH) : MoveId.FORWARD_SMASH;
    }
    const wantsUp = isHeld(aimingInput, INPUT_BITS.UP) || (attackDirection === undefined && isPressed(input, INPUT_BITS.UP));
    const wantsDown = isHeld(aimingInput, INPUT_BITS.DOWN);
    const wantsLeft = isHeld(aimingInput, INPUT_BITS.LEFT);
    const wantsRight = isHeld(aimingInput, INPUT_BITS.RIGHT);
    const pressedUp = isPressed(input, INPUT_BITS.UP);
    const pressedDown = isPressed(input, INPUT_BITS.DOWN);
    const pressedLeft = isPressed(input, INPUT_BITS.LEFT);
    const pressedRight = isPressed(input, INPUT_BITS.RIGHT);
    const pressedHorizontal = pressedLeft !== pressedRight;
    const wantsHorizontal = wantsLeft !== wantsRight;
    const wantsSpecial = isPressed(input, INPUT_BITS.SPECIAL);
    const wantsGrab = isPressed(input, INPUT_BITS.GRAB) || (input?.stickX !== undefined && isHeld(input, INPUT_BITS.SHIELD) && isPressed(input, INPUT_BITS.ATTACK));
    const wantsSmash = input?.stickX !== undefined ? input.smashAttack === true : isHeld(input, INPUT_BITS.SHIELD) && isPressed(input, INPUT_BITS.ATTACK);
    const wantsToward = (player.facing === 1 && wantsRight) || (player.facing === -1 && wantsLeft);
    const wantsAway = wantsHorizontal && !wantsToward;
    if (player.state === PlayerStateEnum.LEDGE_ATTACK) {
        return MoveId.LEDGE_ATTACK;
    }
    if (player.state === PlayerStateEnum.AIR_ATTACK || !player.isGrounded) {
        if (wantsSpecial) {
            if (wantsUp)
                return MoveId.UP_SPECIAL;
            if (wantsDown)
                return MoveId.DOWN_SPECIAL;
            if (wantsHorizontal)
                return MoveId.SIDE_SPECIAL;
            return MoveId.NEUTRAL_SPECIAL;
        }
        if (wantsUp)
            return MoveId.UP_AIR;
        if (wantsDown)
            return MoveId.DOWN_AIR;
        if (wantsAway)
            return MoveId.BACK_AIR;
        if (wantsToward || wantsHorizontal)
            return MoveId.FORWARD_AIR;
        return MoveId.NEUTRAL_AIR;
    }
    if (player.isGrabbing || player.state === PlayerStateEnum.GRAB_HOLDING) {
        if (isPressed(input, INPUT_BITS.ATTACK))
            return MoveId.PUMMEL;
        if (pressedUp)
            return MoveId.UP_THROW;
        if (pressedDown)
            return MoveId.DOWN_THROW;
        if (pressedHorizontal) {
            const pressedToward = (player.facing === 1 && pressedRight) ||
                (player.facing === -1 && pressedLeft);
            return pressedToward ? MoveId.FORWARD_THROW : MoveId.BACK_THROW;
        }
        return MoveId.GRAB;
    }
    if (wantsGrab)
        return MoveId.GRAB;
    if (wantsSpecial) {
        if (wantsUp)
            return MoveId.UP_SPECIAL;
        if (wantsDown)
            return MoveId.DOWN_SPECIAL;
        if (wantsHorizontal)
            return MoveId.SIDE_SPECIAL;
        return MoveId.NEUTRAL_SPECIAL;
    }
    if (wantsSmash) {
        if (wantsUp)
            return MoveId.UP_SMASH;
        if (wantsDown)
            return MoveId.DOWN_SMASH;
        return MoveId.FORWARD_SMASH;
    }
    if (wantsUp)
        return MoveId.UP_TILT;
    if (wantsDown)
        return MoveId.DOWN_TILT;
    if (wantsHorizontal)
        return MoveId.FORWARD_TILT;
    return MoveId.JAB;
}
export interface AttackFlickMemory {
    x: number;
    y: number;
    h: number;
    v: number;
}
/** Same sensitivity windows for authoritative input and local visual intent. */
export function resolveAttackFlick(input: InputEvent, memory?: AttackFlickMemory): {
    input: InputEvent;
    memory: AttackFlickMemory | undefined;
} {
    if (input.stickX === undefined)
        return { input, memory: undefined };
    const vec = inputVector(input), old = memory ?? { x: 0, y: 0, h: 999, v: 999 };
    const h = Math.abs(vec.x) >= .7 && (Math.abs(old.x) < .3 || Math.sign(vec.x) !== Math.sign(old.x)) ? 0 : Math.min(999, old.h + 1);
    const v = Math.abs(vec.y) >= .7 && (Math.abs(old.y) < .3 || Math.sign(vec.y) !== Math.sign(old.y)) ? 0 : Math.min(999, old.v + 1);
    const aim = input.attackAim ? inputVector({ ...input, ...input.attackAim }) : vec;
    const age = (value: number, previous: number, ticks: number) => Math.abs(previous) < .3 || Math.sign(value) !== Math.sign(previous) ? 0 : ticks + 1;
    const sensitivity = input.smashSensitivity ?? 0;
    const flick = Math.abs(aim.y) > Math.abs(aim.x) ? Math.abs(aim.y) >= .7 && age(aim.y, old.y, old.v) <= 4 + sensitivity : Math.abs(aim.x) >= .7 && age(aim.x, old.x, old.h) <= 6 + sensitivity;
    return { memory: { x: vec.x, y: vec.y, h, v }, input: { ...input, smashAttack: input.smashAttack || ((input.pressed & INPUT_BITS.ATTACK) !== 0 && flick && !input.jumpButtons && Math.hypot(input.cStickX ?? 0, input.cStickY ?? 0) < .55) } };
}
