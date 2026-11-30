import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { createApp } from '../../server/src/createApp';
import { MatchSession } from '../../server/src/MatchSession';
const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0;
for (const seats of [2, 4])
    test(seats + ' clients latency and jitter audit', async ({ browser }, info) => {
        test.setTimeout(180000);
        const contexts: any[] = [], pages: any[] = [], sessions: any[] = [], timers = new Set<ReturnType<typeof setTimeout>>(), errors: string[] = [];
        let profile = { name: 'loopback', up: 0, down: [0] }, serial = 0, lastDue = 0;
        const start = MatchSession.prototype.start, queue = MatchSession.prototype.queueInput;
        const schedule = (fn: () => void, delay: number) => { if (!delay) {
            fn();
            return;
        } const t = setTimeout(() => { timers.delete(t); fn(); }, delay); timers.add(t); };
        MatchSession.prototype.start = function () { const s = this as any, send = s.onBroadcast; s.onBroadcast = (data: any) => { const delay = profile.down[serial++ % profile.down.length], due = Math.max(Date.now() + delay, lastDue + 1); lastDue = due; schedule(() => send(data), Math.max(0, due - Date.now())); }; sessions.push(this); start.call(this); };
        MatchSession.prototype.queueInput = function (id, input) { schedule(() => queue.call(this, id, input), profile.up); };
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
            await Promise.all(pages.map(p => p.evaluate(async () => {
                const url = performance.getEntriesByType('resource').map(e => e.name).find(u => new URL(u).pathname.endsWith('/network/GameClient.ts')) ?? '/src/network/GameClient.ts';
                const { GameClient } = await import(/* @vite-ignore */ url);
                const reset = () => ({ frames: [], events: [], acks: [], receipts: [], pending: [], sent: {}, corrections: [], presentation: [] });
                (window as any).netAudit = reset();
                window.addEventListener('keydown', e => { if (['ArrowRight', 'ArrowLeft'].includes(e.code))
                    (window as any).netAudit.events.push({ time: Date.now(), key: e.code }); });
                const render = GameClient.prototype.renderTick, send = GameClient.prototype.sendInput;
                GameClient.prototype.sendInput = function (input: any) { const a = (window as any).netAudit; a.sent[input.seq] = Date.now(); a.pending.push(this.socket.io.engine.transport?.ws?.bufferedAmount ?? 0); return send.call(this, input); };
                GameClient.prototype.renderTick = function (...args: any[]) {
                    if (!this.netAuditReady) {
                        this.netAuditReady = true;
                        const view = this.predictionPresentation, reconcile = view.reconcile.bind(view);
                        view.reconcile = (before: any, after: any, now: number) => {
                            const previous = before ? view.present(before, now) : null;
                            reconcile(before, after, now);
                            const next = after ? view.present(after, now) : null;
                            if (previous && next) (window as any).netAudit.presentation.push({raw: Math.hypot(after.x-before.x,after.y-before.y), jump:Math.hypot(next.x-previous.x,next.y-previous.y), sameGround:before.isGrounded===after.isGrounded, before:before.state,after:after.state});
                        };
                        const cb = this.options.onRenderState;
                        this.options.onRenderState = (state: any, id: any) => { (window as any).netAudit.frames.push({ time: Date.now(), id, players: [...state.players.values()].map((p: any) => ({ slot: p.slotIndex, x: p.x, y: p.y, state: p.state, frame: p.stateFrame })) }); cb(state, id); };
                        this.socket.on('game:state', (data: any) => { const a = (window as any).netAudit, s = this.interpolationBuffer.getLatestSnapshot(), seq = s?.lastConfirmedSeq[this.myPlayerId]; a.receipts.push({ time: Date.now(), bytes: data.byteLength }); if (a.sent[seq] !== undefined)
                            a.acks.push(Date.now() - a.sent[seq]); });
                    }
                    if (this.predictor && !this.predictor.netAuditReady) {
                        const predictor = this.predictor, update = predictor.onServerSnapshot.bind(predictor);
                        predictor.netAuditReady = true;
                        predictor.onServerSnapshot = (s: any) => { const before = predictor.getPredictedState(); update(s); const after = predictor.getPredictedState(); if (before && after)
                            (window as any).netAudit.corrections.push({ time: Date.now(), distance: Math.hypot(after.x - before.x, after.y - before.y), state: after.state }); };
                    }
                    return render.apply(this, args);
                };
            })));
            const session = sessions[0], engine = session.engine;
            for (const scenario of [{ name: 'loopback', up: 0, down: [0] }, { name: '80ms-round-trip', up: 40, down: [40] }, { name: 'jitter', up: 80, down: [40, 140, 70, 180] }, { name: 'ordered-stall', up: 40, down: [40, 40, 250, 40] }]) {
                session.pause();
                await host.waitForTimeout(300);
                profile = scenario;
                serial = 0;
                lastDue = 0;
                for (const p of Object.values(engine.state.players) as any[]) {
                    engine.forcePosition(p.id, [550, 1050, 260, 930][p.slotIndex], 472);
                    Object.assign(engine.state.players[p.id], { state: 'IDLE', stateFrame: 0, isGrounded: true, vx: 0, vy: 0, respawnTimer: 0, isInvincible: false, invincibilityFrames: 0 });
                }
                session.resume();
                await host.waitForTimeout(650);
                await Promise.all(pages.map(p => p.evaluate(() => { (window as any).netAudit = { frames: [], events: [], acks: [], receipts: [], pending: [], sent: {}, corrections: [], presentation: [] }; })));
                await host.waitForTimeout(80);
                for (let i = 0; i < 2; i++) {
                    await host.keyboard.down('ArrowRight');
                    await host.waitForTimeout(350);
                    await host.keyboard.up('ArrowRight');
                    await host.keyboard.down('ArrowLeft');
                    await host.waitForTimeout(350);
                    await host.keyboard.up('ArrowLeft');
                }
                await host.waitForTimeout(500);
                await host.keyboard.press('Space');
                await host.waitForTimeout(200);
                await host.screenshot({path:info.outputPath(scenario.name+'-jump.png')});
                await host.waitForTimeout(1000);
                const traces = await Promise.all(pages.map(p => p.evaluate(() => (window as any).netAudit))), inputAt = traces[0].events.find((e: any) => e.key === 'ArrowRight').time;
                const clients = traces.map((a: any, client: number) => { const initial = a.frames[0]?.players.find((p: any) => p.slot === 0)?.x, motion = a.frames.find((s: any) => s.time >= inputAt && s.players.find((p: any) => p.slot === 0)?.x > initial + 1), gaps = a.frames.slice(1).map((s: any, i: number) => s.time - a.frames[i].time), arrival = a.receipts.slice(1).map((s: any, i: number) => s.time - a.receipts[i].time); return { client, frames: a.frames.length, inputToMotionMs: motion ? motion.time - inputAt : null, frameGapP50: pct(gaps, .5), frameGapP95: pct(gaps, .95), snapshotGapP95: pct(arrival, .95), ackLatencyP50: pct(a.acks, .5), ackLatencyP95: pct(a.acks, .95), correctionP95: pct(a.corrections.map((c: any) => c.distance), .95), maxCorrection: Math.max(0, ...a.corrections.map((c: any) => c.distance)), presentationSamples: a.presentation.filter((c:any)=>c.sameGround&&c.raw<32&&c.jump<1e-6).length, presentationJumpP95:pct(a.presentation.filter((c:any)=>c.sameGround&&c.raw<32).map((c:any)=>c.jump),.95), maxBufferedBytes: Math.max(0, ...a.pending), snapshotBytes: a.receipts.reduce((n: number, r: any) => n + r.bytes, 0) }; });
                for (const trace of traces) expect(trace.frames.some((f:any)=>f.players.some((p:any)=>p.slot===0&&p.state==='AIRBORNE'&&p.y<450))).toBe(true);
                expect(clients[0].presentationSamples).toBeGreaterThan(0);
                expect(clients[0].presentationJumpP95).toBeLessThan(.01);
                for (const c of clients) {
                    expect(c.frames).toBeGreaterThan(10);
                    expect(c.inputToMotionMs).not.toBeNull();
                }
                results.push({ scenario, clients, traces });
            }
            profile = { name: 'loopback', up: 0, down: [0] };
            lastDue = 0;
            await host.waitForTimeout(500);
            const guest = pages[1];
            await guest.reload();
            await guest.waitForFunction(() => window.__smashDebug?.getSnapshot()?.matchPhase === 'match', null, { timeout: 30000 });
            await host.keyboard.press('Escape');
            await expect(guest.locator('#resume-btn')).toBeVisible();
            await guest.reload();
            await expect(guest.locator('#resume-btn')).toBeVisible();
            await guest.locator('#resume-btn').click();
            await expect(host.locator('#resume-btn')).toBeHidden();
            await expect(guest.locator('#resume-btn')).toBeHidden();
            expect(errors).toEqual([]);
            writeFileSync(info.outputPath('network-smoothness.json'), JSON.stringify({ seats, errors, results }));
            console.log(JSON.stringify({ seats, results: results.map(({ scenario, clients }) => ({ scenario, clients })) }));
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
