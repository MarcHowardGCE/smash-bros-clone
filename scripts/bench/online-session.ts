import { performance } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';
import { MatchSession } from '../../apps/server/src/MatchSession';
const percentile = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))] ?? 0;
async function main() { const results = []; for (const [name, rooms, seats, paused] of [['one-room', 1, 2, false], ['paused-room', 1, 2, true], ['four-rooms', 4, 4, false]] as const) {
    const sessions: MatchSession[] = [], ticks: number[][] = [];
    let loops = 0, broadcasts = 0, bytes = 0;
    for (let i = 0; i < rooms; i++) {
        const ids = Array.from({ length: seats }, (_, n) => 'p' + n), s = new MatchSession({ playerIds: ids, characterIds: Object.fromEntries(ids.map(id => [id, 'all-rounder'])), onBroadcast: data => { broadcasts++; bytes += data.byteLength; }, onMatchOver: () => { } }), internal = s as any;
        const loop = internal.loop.bind(s), tick = internal.processTick.bind(s);
        ticks.push([]);
        internal.loop = () => { loops++; loop(); };
        internal.processTick = () => { ticks[i].push(performance.now()); tick(); };
        sessions.push(s);
        s.start();
        if (paused)
            s.pause();
    }
    const cpu = process.cpuUsage(), elu = performance.eventLoopUtilization(), start = performance.now();
    await new Promise(r => setTimeout(r, 1500));
    const elapsedMs = performance.now() - start, used = process.cpuUsage(cpu), util = performance.eventLoopUtilization(elu);
    sessions.forEach(s => s.stop());
    const gaps = ticks.flatMap(t => t.slice(1).map((v, i) => v - t[i]));
    results.push({ name, rooms, seats, paused, elapsedMs, cpuPercent: (used.user + used.system) / 1000 / elapsedMs * 100, eventLoopUtilization: util.utilization, loopCallbacks: loops, ticks: ticks.map(t => t.length), tickGapP50: percentile(gaps, .5), tickGapP95: percentile(gaps, .95), tickGapMax: Math.max(0, ...gaps), broadcasts, bytes });
} const output = process.argv[2]; if (output)
    writeFileSync(output, JSON.stringify({ platform: process.platform, node: process.version, results }, null, 2)); console.log(JSON.stringify(results, null, 2)); }
main();
