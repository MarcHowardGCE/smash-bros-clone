# Online smoothness audit

## November 30 local checkpoint

The user reports delayed controls and requests direct testing. The first measured fix reduces server scheduler contention. This work is local on branch `fix/online-smoothness-audit`; it has not been deployed. Online smoothness is not fully signed off.

### Confirmed bottleneck and correction

MatchSession continuously rescheduled setImmediate even when no simulation tick was due or the room was paused. One idle active room occupied approximately one core. The scheduler now sleeps outside a precision window and polls near the deadline. Both handles are cancelled on stop. Paused rooms always sleep. The authoritative 60 Hz simulation, six-step catch-up bound, input merging and 20 Hz broadcasts are unchanged.

Windows required a 16 ms precision window in this environment; other platforms use 2 ms. A timer-only attempt and an overly narrow Windows window were rejected because they produced approximately 30 ms tick gaps. Recheck the timer window on the Linux host before claiming production CPU improvement.

Single 1.5-second samples, Windows, Node 24.13.0:

| Scenario | Before CPU, one-core equivalent | After CPU | Before tick-gap p95 | After tick-gap p95 |
| --- | --- | --- | --- | --- |
| One active room, two seats | 101.0% | 43.8% | 16.67 ms | 16.67 ms |
| One paused room | 100.1% | 0% measured | No ticks | No ticks |
| Four active rooms, four seats each | 102.2% | 73.0% | 16.80 ms | 16.98 ms |

CPU is process CPU divided by elapsed time, not percentage of the whole machine. Short samples and Windows CPU accounting limit precision. Rooms in this benchmark have passive inputs; this is not a production capacity test. The main supported conclusion is reduced busy polling without the rejected timer-only cadence regression.

### Browser audit

Real Socket.IO sessions and keyboard input were exercised in two and four browser clients. Profiles cover loopback, 40 ms each way, variable ordered downstream delay, and an ordered 250 ms stall. This models delay and TCP-style delivery stalls, not packet loss or independent regional internet routes. Every client must render movement and remain free of page errors. Raw traces remain in ignored test outputs; the compact [measurement record](../assets/reviews/online-smoothness-2026-11-30.json) preserves both samples.

Two-client input-to-local-motion after the fix measured 43 / 21 / 14 / 16 ms across those profiles. Remote motion measured 121 / 217 / 328 / 233 ms. The earlier remote values were 102 / 196 / 265 / 271 ms. These single samples do **not** establish a visible latency improvement. The server CPU improvement should not be presented as a lower network round trip.

Four browser clients on this single computer had frame-gap p95 values of 70–86 ms after the change. They compete for the same renderer and CPU; that is not evidence that four players on separate computers run at the same frame rate. Prediction corrections reached roughly 31 world units under jitter. Those corrections and frame-batched input replay remain specific follow-up targets.

Local movement is predicted; combat is server authoritative. Remote playback deliberately adds 100 ms interpolation delay. Changing attack prediction, input batching or that playback delay requires separate combat/paired-animation regressions; this pass does not silently change those rules.

### Reproduction

From the repository root:

```sh
pnpm -F @smash/server exec tsx ../../scripts/bench/online-session.ts online-session.json
pnpm -F @smash/server test -- MatchSession
pnpm exec playwright test --config playwright.network.config.ts --output test-results-network-audit
pnpm typecheck
pnpm docs:check
```

The dedicated browser config starts Vite on port 5197 and fails if another process owns it. The test starts its own server on an ephemeral port and redirects only its browser contexts. It leaves other local projects alone. Each browser case also checks live refresh, paused refresh and resume after restoring normal delivery.

### Remaining work and completion criteria

1. Investigate frame-batched input prediction/reconciliation using the recorded corrections. Add a deterministic reproduction before changing server input merging, because merged button edges and right-stick priority must survive stalls.
2. Measure movement and combat response on separate machines and on the deployed host. Record region, connection, RTT/jitter, frame gaps and input acknowledgement age. Acknowledgement age includes snapshot scheduling and is not a ping measurement.
3. Run the scheduler benchmark on Linux and a longer multi-room soak. Recheck paused/live reconnect, grab/throw synchronization and charge release under delay after any further netcode change.
4. Deploy only after the normal release gate. Repeat the same profiles against the new revision before declaring the lag work complete. Real packet loss, bandwidth restriction and geographic play remain unsampled.

### Validation

Targeted MatchSession regression: 16 passed. Server type check passed. Initial and revised two/four-client delay audits: two cases passed each, four profiles per case. Expanded two/four-client live refresh, paused refresh and resume regression: 2 passed (44.1 s). Full server suite: 756 passed, 16 existing skips, zero failures; its production-entry check also ran the workspace build. Workspace type check passed. The committed dedicated browser config also passed both cases (51.5 s), including starting and stopping its own Vite process. Documentation check: 1,483 links checked, zero broken.
