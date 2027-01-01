# Online smoothness audit

## November 30 local checkpoint

The user reports delayed controls and requests direct testing. The first measured fix reduces server scheduler contention. The scheduler fix was released as `ea339fe` on November 30; the original local branch was `fix/online-smoothness-audit`. Both production revision markers match. Online smoothness is not fully signed off. See the hosted checkpoint below.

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

## November 30 deployed checkpoint

Pushed main and completed the [coordinated release](https://github.com/MarcHowardGCE/smash-bros-clone/actions/runs/46412949058). CI passed 3,194 tests with 14 existing skips. Render healthz and Bluehost eth-release both report ea339fe97d1a215f033b172e8b5566002408ad39. The documentation-only follow-up records the results without redeploying unchanged runtime files.

### Hosted checks

- A direct, unmodified two-client Stage 10 room used Zane and Velvet. Movement reached both clients. Live refresh restored the same seat in 886 ms; paused refresh took 997 ms and kept the simulation paused. Guest resume advanced both clients; confirmed Leave cleared the guest identity and returned the host to results. Zero page errors.
- A separate two-client room and a four-client room each completed normal delivery, added 40 ms per direction, ordered variable delay and an ordered 250 ms stall. Keyboard movement and jump were exercised. Zane/Velvet were used in the two-seat room; All-Rounder/Swift/Zane/Velvet in the four-seat room.
- After resetting delivery, those rooms passed live refresh (1,095 / 1,520 ms), paused refresh (977 / 987 ms), resume and confirmed Leave. No page errors or failed fighter/atlas image responses were observed. No parse errors or unexpected transport-close logs appeared in the final run.

Faults were injected through a browser-only WebSocket subclass, delaying outgoing sends and incoming message callbacks with FIFO queues. This is application-layer delay on a real hosted connection, not a measured geographic RTT or a loss test. An initial interception harness allowed queued binary-event fragments to be overtaken while switching profiles, causing invalid parse-error results. Those trials were discarded; final queues preserve order while changing profiles. No game code was changed to accommodate that harness.

### Smoothness result remains open

The hosted stress runs used multiple 1280×720 headless browsers with video recording on one Windows computer. Two-client rAF gap p95 was approximately 50–83 ms; four-client values were 133–200 ms. Snapshot-change gaps were measured by a rAF sampler and therefore include that sampling delay. These figures are not representative of four players on four computers, and are not comparable with the earlier smaller, unrecorded browser baseline. They do not establish that the video-reported jitter is fixed.

The supplied recordings were reviewed using overview frames and consecutive 30 Hz excerpts. The first shows Zane jumping among platforms; the second shows All-Rounder running past Swift on Zanda Infinity. Artwork stays visible in reviewed frames. Motion and camera framing are the relevant symptoms; the recordings contain no input, acknowledgement or server timing trace, so they cannot identify which correction caused a particular jerk. No costume or sprite change is justified from this evidence alone.

Next priority remains a deterministic prediction/reconciliation reproduction and rendered-position trace, particularly during jumps and low-frame-rate input batching. Then validate on separate machines against this deployed revision. The server contention fix is deployed; the broader jitter issue is **not closed**.

[Hosted measurements, revision checks and recording-review metadata](../assets/reviews/online-hosted-ea339fe-2026-11-30.json). Raw videos and browser traces remain local and excluded from Git.

## Movement prediction correction — November 30

The user still reported walking, running and jumping jitter after the scheduler release. The next pass found two concrete prediction problems and a dropped-input problem:

- Digital movement was rendered as WALK even after the authoritative FSM entered DASH/RUN. The approximation also rebuilt animation state/frame independently from the server.
- Predicted jumps launched on the press tick, bypassing the authoritative jump squat and short/full-hop choice. Double-jump and grounded-arrival state frames were approximated too.
- Keyboard press/release between render polls disappeared because input edges were derived only from the currently held mask. The browser jump fixture reproduced this without an artificial packet fault.

LocalPredictor now runs the shared movement FSM, grounded action handoff, physics and movement-art cues. Jump squat, tap/hold decisions, double jump, direction changes and locomotion frames follow the authoritative timeline. Combat and defensive state changes remain server authoritative; wall/ledge/paired interactions still reconcile from snapshots. No character stats, server input merging, server tick rate or snapshot cadence changed.

PredictionPresentation handles only rendered positions. Small safe locomotion corrections preserve the displayed position at receipt and decay with a 40 ms time constant (about 95% convergence in 120 ms), capped at 64 world units. Simulation positions always reconcile immediately. Hits, grabs, KOs, stock/damage changes, large teleports and grounding changes clear the blend; grounded vertical position is never blended through a floor. The camera receives the same presented positions as the fighter art. This removes correction discontinuities without adding a buffer to initial movement input.

Keyboard taps retain their press/release edges for the next poll, expire after 250 ms and clear on blur/keymap reset. Face Attack remains distinct from right-stick input. This cannot recover a physical gamepad transition that the browser never sampled.

### Verification

- Fifty deterministic scenarios cover all ten fighters: digital run/reversal, analog walk/run, tapped jump, held jump and double jump. Each checks position, velocity, state and animation frame for 65 ticks, including snapshots delayed six ticks and replayed every third tick. All pass against GameEngine.
- Presentation regressions cover small correction continuity, repeated batched acknowledgements, authoritative interaction snaps, landing and reset. Tap regressions cover Jump, Attack, Shield, expiration and focus loss. Input/network checks: 186 passed. Full client suite: 1,284 passed. Workspace type check passed.
- Two/four-client browser cases passed all four delivery profiles, actual keyboard jumps seen by every client, live/paused refresh and resume. Small same-ground corrections below 32 units had presentation-discontinuity p95 below 0.002 world units in all eight samples; raw correction p95 remained 6.5–19.5 units. This is continuity at correction receipt, not a claim of zero network error or perfect frame rate.
- Sampled local input-to-first-motion was 5–24 ms with two clients and 23–48 ms with four. These short same-machine runs are not controlled before/after latency statistics. The earlier uploaded videos remain evidence of the old deployed build, not evidence of the new result.

[Movement and browser measurements](../assets/reviews/predicted-movement-2026-11-30.json). Raw traces and jump screenshots remain in ignored test outputs. The first expanded browser fixture exposed its instantaneous jump tap being dropped; retaining keyboard edges fixed the actual missed input rather than weakening the jump assertion.

This correction is deployed as 7d1349b and passed the hosted checks below. Long-stall recovery beyond the sampled 250 ms stall, independent-machine frame rate and geographic internet latency remain open.

### Movement correction release and hosted check

Released 7d1349ba2bbbd9763a05442163b98853bf11534e through [the coordinated workflow](https://github.com/MarcHowardGCE/smash-bros-clone/actions/runs/46420453397). The clean runner passed 3,258 tests with 14 existing skips. Local production build, workspace type check and documentation checks passed. Both host revision markers match.

Fresh two- and four-seat Stage 10 rooms passed walking/running direction changes and an actual keyboard jump in every delivery profile: normal, added 40 ms each way, ordered jitter and ordered 250 ms stalls. Every client observed the jump. Zane/Velvet were used in the two-seat room; All-Rounder/Swift/Zane/Velvet in the four-seat room. Both rooms passed live refresh (1,461 / 1,494 ms), paused refresh (945 / 979 ms), same-seat restoration, resume and confirmed Leave. No page exceptions or failed HTTP asset responses were observed.

Five atlas fallback console warnings appeared during the first four-client quick refresh/leave sequence. A settled four-client repeat waited three seconds after each reload, passed live and paused reconnect (1,011 / 1,167 ms), resume and Leave, emitted no atlas warning, and showed all four fighter skins in the [rejoined frame](../assets/reviews/movement-hosted-four-seat-rejoin-2026-11-30.png). These checks do not claim that every interrupted asset fetch is eliminated.

Reviewed sampled hosted Zane/Velvet playback frames and the settled four-seat rejoin image. They establish present artwork and sampled poses, not perfect gameplay-speed smoothness on independent machines. The correction-continuity numbers above come from local instrumented rendering; the hosted sampler only observes authoritative snapshots and browser frame cadence. Do not describe its snapshot gaps as pure server/network gaps.

[Hosted evidence and measurements](../assets/reviews/movement-hosted-7d1349b-2026-11-30.json). The documentation-only follow-up does not redeploy unchanged runtime files. The previous scheduler checkpoint and supplied pre-fix recordings remain preserved. Next signoff is real separate-machine play, with a rendered-position/input trace if jitter persists; high-latency combat, long stalls and remote interpolation still need their own measurements.

## Attack responsiveness — November 30

After movement improved, the user reported delayed attacks. Two separate causes were confirmed in GameClient/LocalPredictor: local art waited for authoritative attack snapshots before starting, and the movement predictor deliberately froze combat stateFrame between 20 Hz snapshots. The rendered local attack therefore also advanced at 20 Hz.

AttackPresentation is a render-only layer. Eligible fresh normal/special inputs show their windup immediately, using the shared move-selection and controller-flick rules. Unacknowledged visuals stop before the first active frame, expire at 500 ms, and cancel on acknowledgement/rejection, interruption, stock/damage change, pause or room reset. The confirmed handoff preserves the windup frame to avoid rewinding. It does not create hitboxes, hits, damage, resource consumption, movement or earlier action unlocks.

Once a normal attack is confirmed, its art clock advances at 60 Hz between snapshots, bounded to six extrapolated ticks and the last move frame. Hitlag freezes immediately. Smash charge stays authoritative; confirmed release/recovery art can advance. Grab/throw/pummel pairing and unavailable-action states remain on authoritative timing. Jump+attack shortcuts and buffered follow-ups are not speculatively started. This reduces visual response delay; it does not remove real round-trip delay from confirmed hits.

The server's existing selectMoveId and controller-flick logic were extracted into pure engine helpers and delegated unchanged, rather than writing a competing visual move table. Existing engine/server input-priority tests passed. Neither 60 Hz simulation nor 20 Hz snapshot cadence changed.

### Local validation

- 287 presentation checks: all ten fighters, both facings, jabs, tilts, four specials, aerials, right-stick tilt/smash and left-stick flick intent; immediate windup matches the authoritative move choice. Additional guards cover rejection, expiry, hit/KO interruption, recovery, grab/charge/hitlag/pause, confirmed clock advancement, room reset and non-rewinding handoff.
- Focused input/network suite passed 472 checks before the final identical-move restart guard; the final presentation suite contains 287 cases. Full client run before the final two handoff/released-smash checks: 1,568 passed. The final 287 presentation checks passed in the focused rerun. Full server: 756 passed, 16 existing skips. Engine: 1,106 passed, one existing skip. Workspace type check passed.
- Browser tests used two/four actual clients and keyboard jabs at close spacing. The baseline disables only the new art layer while preserving the same movement/netcode. With added 80 ms outbound + 120 ms inbound delay, two sampled runs measured 245–249 ms baseline versus 9–39 ms responsive for two clients, and 269–314 ms versus 9–25 ms for four. An ordered-jitter trial measured 17 / 33 ms responsive visual startup, while confirmation still took 302 / 347 ms. These are short single-machine samples, not latency guarantees.
- Each responsive browser trial showed windup before confirmation, stayed in startup frames while unconfirmed, and received real damage only through later server snapshots. An initial fixture had incorrect victim spacing/facing and whiffed; the corrected close-range fixture passed rather than dropping the confirmed-damage check.
- The existing two/four-client walking, direction-change, jump, delay/jitter, live/paused refresh and resume suite also passed.

Run the focused attack browser checks with `pnpm exec playwright test --config playwright.attacks.config.ts --output test-results-online-attacks`. That config uses the dedicated port 5197 and an ephemeral test server, like the movement audit. [Recorded measurements](../assets/reviews/attack-response-2026-11-30.json). Raw traces and screenshots remain in ignored test folders.

This correction is deployed as 1ac7448 and passed the hosted checks below. Actual cross-machine hit-confirm latency, long stalls and physical controller feel remain separate.

### Attack correction release and hosted check

Released 1ac7448821e7cf5f14e9878c972f56182ea9dfdd through [the coordinated workflow](https://github.com/MarcHowardGCE/smash-bros-clone/actions/runs/46428101325). Clean CI passed 3,545 tests with 14 existing skips, including all 1,571 client tests. Both Render healthz and Bluehost eth-release report this revision. Documentation-only follow-up commits do not redeploy unchanged runtime files.

In a fresh hosted Zane/Velvet Stage 10 room, keyboard movement approached to a recorded 55.355-unit gap. A ground strike changed the defender from 0 to 8.82 percent through authoritative snapshots; a subsequent jump and attack confirmed NEUTRAL_AIR. The sampled screenshot showed the fighter artwork and airborne punch. Live refresh restored the same seat in 973 ms; paused refresh took 1,001 ms and held the paused tick. Resume advanced both clients; confirmed Leave cleared the guest identity and returned the host to results. No uncaught page errors.

The first hosted ground-hit attempt timed out and did not capture pre-strike telemetry. It is retained as a failed trial, not claimed as a pass or attributed to a specific cause. The fresh diagnostic run recorded positions and passed the hit check; no game code was changed between these trials. The hosted sampler verifies real moves, damage and room behavior, not the production render-start milliseconds. Those latency comparisons come from the local instrumented baseline/responsive/jitter trials above.

[Release and hosted evidence](../assets/reviews/attack-hosted-1ac7448-2026-11-30.json). Existing game pages must reload to receive the new client. This closes the identified snapshot-bound local-art response defect; real network round trip, remote interpolation, paired-action timing and separate-machine feel are not claimed solved.


## November 30 live root-cause audit

The hardware-rendered production audit supersedes earlier claims that startup artwork and movement smoothing complete online parity. See the [local-parity diagnosis and implementation gates](ONLINE-LOCAL-PARITY.md) for isolated latency, real two/three/four-browser rooms, the private buffer experiment, methodology corrections and the next checkpoint/replay work. Production runtime is unchanged.
