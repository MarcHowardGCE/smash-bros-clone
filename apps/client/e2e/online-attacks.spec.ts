import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { createApp } from '../../server/src/createApp';
import { MatchSession } from '../../server/src/MatchSession';
for (const seats of [2, 4])
    test(seats + ' clients show immediate attack windup without predicting hits', async ({ browser }, info) => {
        test.setTimeout(180000);
        const contexts: any[] = [], pages: any[] = [], sessions: any[] = [], timers = new Set<ReturnType<typeof setTimeout>>(), errors: string[] = [];
        let downPattern=[120],serial=0,lastDue=0;
        const start = MatchSession.prototype.start, queue = MatchSession.prototype.queueInput;
        const later = (fn: () => void, delay: number) => { const t = setTimeout(() => { timers.delete(t); fn(); }, delay); timers.add(t); };
        MatchSession.prototype.start = function () { const s = this as any, send = s.onBroadcast; s.onBroadcast = (data: any) => {const due=Math.max(Date.now()+downPattern[serial++%downPattern.length]!,lastDue+1);lastDue=due;later(()=>send(data),Math.max(0,due-Date.now()));}; sessions.push(this); start.call(this); };
        MatchSession.prototype.queueInput = function (id, input) { later(() => queue.call(this, id, input), 80); };
        const app = createApp();
        await new Promise<void>(r => app.httpServer.listen(0, '127.0.0.1', r));
        const port = (app.httpServer.address() as any).port, results = [];
        try {
            for (let i = 0; i < seats; i++) {
                const c = await browser.newContext({ viewport: { width: 960, height: 540 } }), p = await c.newPage();
                contexts.push(c);
                pages.push(p);
                p.on('pageerror', e => errors.push(e.message));
                await p.addInitScript(port => { const Native = window.WebSocket; window.WebSocket = class extends Native {
                    constructor(url: string | URL, protocols?: string | string[]) { super(String(url).replace('localhost:3001', '127.0.0.1:' + port), protocols); }
                }; }, port);
            }
            const host = pages[0];
            await host.goto('/');
            await host.locator('#splash-screen').click();
            await host.locator('#online-play-btn').click();
            await host.locator('#create-btn').click();
            await expect(host).toHaveURL(/room=/);
            for (const p of pages.slice(1)) {
                await p.goto(host.url());
                await p.locator('#splash-screen').click();
            }
            await expect(host.locator('#player-list > div')).toHaveCount(seats);
            await Promise.all(pages.map(p => p.locator('#ready-btn').click()));
            for (const p of pages) {
                await p.locator('.network-fighter-option[data-id="all-rounder"]').click();
                await p.locator('#network-charselect-confirm-btn').click();
            }
            await host.locator('[data-stage-idx="0"]').click();
            for (const p of pages)
                await p.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match', null, { timeout: 45000 });
            await host.evaluate(async () => {
                const url = performance.getEntriesByType('resource').map(e => e.name).find(u => new URL(u).pathname.endsWith('/network/GameClient.ts'))!;
                const { GameClient } = await import(/* @vite-ignore */ url), { AttackPresentation } = await import('/src/network/AttackPresentation.ts');
                const present = AttackPresentation.prototype.present;
                AttackPresentation.prototype.present = function (player: any, now: number) { return (window as any).attackMode === 'baseline' ? player : present.call(this, player, now); };
                (window as any).attackMode = 'baseline';
                (window as any).attackTrace = { frames: [], keys: [] };
                window.addEventListener('keydown', e => { if (e.code === 'KeyZ')
                    (window as any).attackTrace.keys.push(Date.now()); });
                const render = GameClient.prototype.renderTick;
                GameClient.prototype.renderTick = function (...args: any[]) { if (!this.attackTraceReady) {
                    this.attackTraceReady = true;
                    (window as any).attackClient = this;
                    const cb = this.options.onRenderState;
                    this.options.onRenderState = (state: any, id: any) => { const p = state.players.get(id), snapshot = this.interpolationBuffer.getLatestSnapshot(), raw = snapshot?.players[id]; (window as any).attackTrace.frames.push({ time: Date.now(), state: p?.state, move: p?.currentMoveId, frame: p?.stateFrame, confirmed: raw?.state, confirmedFrame: raw?.stateFrame, damage: Object.values(snapshot?.players ?? {}).map((p: any) => p.percent) }); cb(state, id); };
                } return render.apply(this, args); };
            });
            const session = sessions[0], engine = session.engine;
            for (const mode of ['baseline', 'responsive', 'jitter']) {
                session.pause();
                await host.waitForTimeout(350);
                for (const p of Object.values(engine.state.players) as any[])
                    Object.assign(engine.state.players[p.id], { x: [500, 540, 850, 950][p.slotIndex], y: 472, vx: 0, vy: 0, state: 'IDLE', stateFrame: 0, respawnTimer: 0, hitlagFramesRemaining: 0, hitstunFramesRemaining: 0, percent: 0, isGrounded: true, facing: p.slotIndex === 0 ? 1 : -1, isInvincible: false, invincibilityFrames: 0, currentMoveId: null, currentMove: undefined, actionBuffer: undefined, activeHitbox: null });
                downPattern=mode==='jitter'?[40,160,60,180]:[120];serial=0;lastDue=0;
                session.resume();
                await host.waitForTimeout(650);
                await host.evaluate(mode => { (window as any).attackMode = mode; (window as any).attackClient.attackPresentation.clear(); (window as any).attackTrace = { frames: [], keys: [] }; }, mode);
                await host.keyboard.press('KeyZ');
                await host.waitForTimeout(900);
                const trace = await host.evaluate(() => (window as any).attackTrace), time = trace.keys[0], first = trace.frames.find((f: any) => f.time >= time && f.state === 'ATTACK'), confirmation = trace.frames.find((f: any) => f.time >= time && f.confirmed === 'ATTACK');
                writeFileSync(info.outputPath(mode + '-trace.json'), JSON.stringify(trace));
                expect(first).toBeTruthy();
                expect(confirmation).toBeTruthy();
                if (mode !== 'baseline') {
                    expect(first.time).toBeLessThan(confirmation.time);
                    expect(first.damage.every((p: number) => p === 0)).toBe(true);
                    expect(first.frame).toBeLessThan(3);
                    expect(trace.frames.some((f: any) => f.damage.some((p: number) => p > 0))).toBe(true);
                }
                results.push({ mode, inputToAnimationMs: first.time - time, inputToConfirmationMs: confirmation.time - time, trace });
            }
            expect(results[1].inputToAnimationMs).toBeLessThan(results[0].inputToAnimationMs);
            expect(errors).toEqual([]);
            writeFileSync(info.outputPath('attack-latency.json'), JSON.stringify({ seats, upstreamMs: 80, downstreamMs: 120, errors, results }, null, 2));
            await host.screenshot({ path: info.outputPath('attack-room.png') });
        }
        finally {
            sessions.forEach(s => s.stop());
            timers.forEach(clearTimeout);
            MatchSession.prototype.start = start;
            MatchSession.prototype.queueInput = queue;
            await Promise.all(contexts.map(c => c.close()));
            await new Promise<void>(r => app.io.close(() => r()));
        }
    });
