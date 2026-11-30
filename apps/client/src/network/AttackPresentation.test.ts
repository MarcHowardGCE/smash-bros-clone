import { it, expect } from 'vitest';
import { GameEngine } from '@smash/server/engine';
import { getMoveDataForCharacter } from '@smash/engine';
import { getCharacterStats, INPUT_BITS as B, type CharacterId, type InputEvent } from '@smash/shared';
import { AttackPresentation } from './AttackPresentation';
const ids: CharacterId[] = ['all-rounder', 'abe-lincoln', 'swift', 'moonshine', 'hulk-hoagie', 'mr-wrong', 'loopy', 'mrs-tasselbottom', 'zane-corvo', 'velvet-reply'];
function seed(id: CharacterId = 'all-rounder', air = false) { const engine = new GameEngine({ playerIds: ['a', 'b'], characterIds: { a: id, b: 'all-rounder' } }), state = (engine as any).state; Object.assign(state.players.a, { x: 500, y: air ? 220 : 500 - getCharacterStats(id).hurtboxRadius, state: air ? 'AIRBORNE' : 'IDLE', stateFrame: 0, isGrounded: !air, respawnTimer: 0, hitlagFramesRemaining: 0, hitstunFramesRemaining: 0, isInvincible: false, vx: 0, vy: 0 }); return { engine, player: { ...state.players.a }, view: new AttackPresentation() }; }
for (const id of ids)
    for (const facing of [1, -1] as const)
        for (const [name, held, extra] of [['jab', B.ATTACK, {}], ['up tilt', B.UP | B.ATTACK, {}], ['down tilt', B.DOWN | B.ATTACK, {}], ['side special', B.RIGHT | B.SPECIAL, {}], ['neutral special', B.SPECIAL, {}], ['up special', B.UP | B.SPECIAL, {}], ['down special', B.DOWN | B.SPECIAL, {}], ['right-stick tilt', B.ATTACK, { cStickX: -1, cStickY: 0, cStickTilt: true }], ['right-stick smash', B.ATTACK, { cStickX: 0, cStickY: -1 }], ['left-stick smash', B.RIGHT | B.ATTACK, { stickX: 1, stickY: 0 }], ['neutral air', B.ATTACK, { air: true }], ['back/forward air', B.LEFT | B.ATTACK, { air: true }], ['up air', B.UP | B.ATTACK, { air: true }], ['down air', B.DOWN | B.ATTACK, { air: true }]] as const) {
            it(id + ' ' + facing + ' shows ' + name + ' windup immediately using the server move choice', () => {
                const { engine, player, view } = seed(id, 'air' in extra);
                player.facing = facing;
                (engine as any).state.players.a.facing = facing;
                const input: InputEvent = { playerId: 'a', tick: 1, seq: 7, held, pressed: held, released: 0, ...extra };
                view.onInput(player, input, 100);
                const authoritative = engine.tickGame(new Map([['a', input]])).players.a!, rendered = view.present(player, 100), late = view.present(player, 300);
                expect(rendered.currentMoveId).toBe(authoritative.currentMoveId);
                expect(rendered.state).toBe(authoritative.state);
                expect(rendered.facing).toBe(authoritative.facing);
                expect(rendered.stateFrame).toBe(0);
                expect(late.stateFrame).toBeLessThan(getMoveDataForCharacter(id, rendered.currentMoveId!).startupFrames);
                expect(player.currentMoveId).toBeNull();
                expect(rendered.activeHitbox).toBeNull();
                expect(rendered.percent).toBe(0);
                expect(rendered.x).toBe(player.x);
            });
        }
it('advances confirmed normal attack artwork every tick without advancing authoritative combat', () => { const { engine, player, view } = seed(); const input = { playerId: 'a', tick: 1, seq: 1, held: B.ATTACK, pressed: B.ATTACK, released: 0 }; const p = engine.tickGame(new Map([['a', input]])).players.a!; view.onSnapshot(engine.getSnapshot(0, { a: 1 }), 'a', 100); expect(view.present(p, 100 + 1000 / 60).stateFrame).toBe(1); expect(view.present(p, 100 + 2000 / 60).stateFrame).toBe(2); expect(p.stateFrame).toBe(0); expect(p.activeHitbox).toBeNull(); });
it('drops windup when acknowledged but rejected, expires stalls, and cancels hit/KO interruptions', () => { for (const change of [{}, { state: 'HITSTUN', hitstunFramesRemaining: 10 }, { isKnockedOut: true }]) {
    const { engine, player, view } = seed();
    const input = { playerId: 'a', tick: 1, seq: 1, held: B.ATTACK, pressed: B.ATTACK, released: 0 };
    view.onInput(player, input, 0);
    Object.assign((engine as any).state.players.a, change);
    view.onSnapshot(engine.getSnapshot(0, { a: 1 }), 'a', 30);
    expect(view.present({ ...player, ...change }, 31).currentMoveId).toBeNull();
} const { player, view } = seed(); view.onInput(player, { playerId: 'a', tick: 1, seq: 1, held: B.ATTACK, pressed: B.ATTACK, released: 0 }, 0); expect(view.present(player, 501).currentMoveId).toBeNull(); });
it('does not show attack previews during hitstun, recovery, grabs, jump shortcuts or pause', () => { for (const change of [{ state: 'HITSTUN', hitstunFramesRemaining: 5 }, { state: 'ATTACK' }, { state: 'LANDING_LAG', landingLagFrames: 5 }, { isGrabbing: true }, { respawnTimer: 4 }]) {
    const { player, view } = seed();
    const p = { ...player, ...change };
    view.onInput(p, { playerId: 'a', tick: 1, seq: 1, held: B.ATTACK, pressed: B.ATTACK, released: 0 }, 0);
    expect(view.present(p, 0).currentMoveId).toBeNull();
} const { player, view } = seed(); view.setPaused(true, 0); view.onInput(player, { playerId: 'a', tick: 1, seq: 1, held: B.ATTACK, pressed: B.ATTACK, released: 0 }, 1); expect(view.present(player, 1)).toBe(player); });
it('holds hitlag and charged smash frames and resets on a new room', () => { const { engine, player, view } = seed(); const p = { ...player, state: 'ATTACK', stateFrame: 4, currentMoveId: 'FORWARD_SMASH' as any, chargeFrames: 3 }; const snapshot = engine.getSnapshot(0, { a: 1 }); snapshot.players.a = p; view.onSnapshot(snapshot, 'a', 0); expect(view.present(p, 100).stateFrame).toBe(4); expect(view.present({ ...p, hitlagFramesRemaining: 3 }, 100).stateFrame).toBe(4); view.clear(); expect(view.present(player, 110)).toBe(player); });
it('does not rewind visual windup when the first confirmation arrives', () => { const { engine, player, view } = seed(); const input = { playerId: 'a', tick: 1, seq: 1, held: B.ATTACK, pressed: B.ATTACK, released: 0 }; view.onInput(player, input, 0); const before = view.present(player, 150); const actual = engine.tickGame(new Map([['a', input]])).players.a!; view.onSnapshot(engine.getSnapshot(0, { a: 1 }), 'a', 150); expect(view.present(actual, 150).stateFrame).toBeGreaterThanOrEqual(before.stateFrame); expect(actual.stateFrame).toBe(0); });
it('advances a confirmed released smash while holding the charge pose until release confirmation', () => { const { engine, player, view } = seed(); const p = { ...player, state: 'ATTACK', currentMoveId: 'FORWARD_SMASH' as any, stateFrame: 20, chargeFrames: 2 }; const snap = engine.getSnapshot(0, { a: 1 }); snap.players.a = p; view.onSnapshot(snap, 'a', 0); expect(view.present(p, 1000 / 60).stateFrame).toBe(21); });

it('resets a repeated identical move after an unsampled recovery gap',()=>{const {engine,player,view}=seed();const p={...player,state:'ATTACK',currentMoveId:'JAB' as any,stateFrame:3};const first={...engine.getSnapshot(0,{a:1}),tick:10,players:{a:p}};view.onSnapshot(first,'a',0);view.present(p,80);const next={...p,stateFrame:0};view.onSnapshot({...first,tick:30,players:{a:next}},'a',100);expect(view.present(next,100).stateFrame).toBe(0);});
