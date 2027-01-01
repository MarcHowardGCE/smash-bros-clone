# Canonical pilot Linux qualification

This is a local, isolated release gate for the experimental canonical-input pilot. It does not enable the pilot in production or qualify Internet play. Run browser and scheduler measurements serially, without concurrent builds or test jobs. Keep failed captures and use fresh output directories for reruns.

## Prepare the source and container

From the repository root, with Node, Docker and a running Docker engine:

```sh
node scripts/bench/prepare-linux-qualification.cjs /absolute/path/outside-repo/eth-linux-context
docker build --progress plain -t eth-canonical-linux-qualification -f /absolute/path/outside-repo/eth-linux-context/Dockerfile /absolute/path/outside-repo/eth-linux-context
docker run -d --name eth-canonical-linux-check --network none --cpus 8 --memory 8g --shm-size 1g eth-canonical-linux-qualification
docker exec eth-canonical-linux-check node scripts/bench/run-linux-canonical.cjs
docker cp eth-canonical-linux-check:/qualification/test-results-linux-canonical-2026-12-03 ./test-results-linux-canonical-2026-12-03
docker cp eth-canonical-linux-check:/qualification/test-results-simulation-replay ./test-results-linux-simulation-replay
docker stop eth-canonical-linux-check
docker rm eth-canonical-linux-check
```

Replace names and paths as appropriate; PowerShell paths containing spaces need quotes. Build needs network access for dependencies and browser installation. The test container has no external network or published ports; its browsers and servers communicate on internal loopback. Never substitute a production URL. `ETH_LINUX_OUT` can select another fresh repository-local output directory (pass with `docker exec -e`). The default output name is fixed for the original qualification, not automatically dated.

The preparer copies the current worktree, including untracked source, rather than claiming a clean checkout. It excludes environment filenames before reading content, `bonney/`, dependencies, generated build output, test results and private tool directories. It includes shipped art, the raw fighter fixtures and the documentation contract required by client tests. Every copied file is hashed in `qualification-source.json`. Inspect the manifest and record the source revision and dirty state separately. Do not reuse a destination or silently substitute a different candidate.

The test Dockerfile installs frozen-lockfile dependencies and both branded Chrome (pilot fixtures) and Playwright Chromium (client tests). It uses Node 24 and pnpm 11.20.0; record actual versions and image ID because mutable base tags and browser packages can change. A verified cached Node base can be supplied through `--build-arg QUALIFICATION_BASE=...`. This Dockerfile is a test appliance, separate from the production backend image.

## Gates and interpretation

The runner records logs and exit codes for the build, engine/server/client suites, deterministic replay, scheduler cadence, full-main negotiation/reconnect, startup, full-roster response, slow-seat extension and sustained combat. Server tests run with one worker because two existing static-serving fixtures build into the same shared `dist` directory; concurrent builds can erase each other's input atlases. This serialization preserves both tests. Other suites use four workers. All timing jobs then run serially. A failure remains a failure; later jobs continue to collect evidence.

For a cross-OS reference, run the following against the identical candidate on the other OS before comparing all case fingerprints and delivery counts:

```sh
pnpm --filter @smash/server... build
node scripts/bench/canonical-os-determinism.cjs test-results-linux-reference/windows.json
```

`os-determinism.json` contains 30 cases (all ten fighters, 2/3/4 players) and 5,760 complete-checkpoint fingerprints. Compare the complete `cases` arrays exactly, rather than treating two successful exits as equivalence. The separate browser replay checks Node versus Chrome on Linux. The cadence probe uses the real MatchSession scheduler with neutral canonical drivers but no sockets or publication encoding; its five-second samples are a scheduling smoke check, not a capacity forecast.

Run `node scripts/bench/roster-response-analysis.cjs <roster/report.json> <summary.json>` and the independent roster gate described in the [testing guide](TESTING.md). Inspect raw acknowledgements for original press/release commands, not only visible predicted reactions. Check convergence, missing artwork, confirmed-event deduplication, paired timing, hitlag and remote platform corrections. Do not count an unobserved action or an unarmed hitlag control as a pass. Preserve thresholds and original failed reports when investigating a rerun.

Record CPU/memory limits, native versus mounted filesystem, kernel, Node/pnpm/browser versions, WebGL renderer and texture limits. SwiftShader measurements describe a software renderer sharing the test host; they do not establish GPU frame rate, scanout latency or controller feel. Docker Desktop Linux is also not an independent physical machine.

## Remaining release gates

1. Resolve any Linux original-command rejection, missing release, convergence or functional failure before treating this gate as passed. Trace response outliers through sampling, tick assignment, pacing and acknowledgement; retain unexplained historical spikes.
2. Test independent machines on independent networks with 2-, 3- and 4-player rooms, mixed host performance, real asymmetric RTT/jitter/loss and different regions. Compare with each machine's local-play baseline. Exercise startup, held and tapped inputs, continuous combat, grabs/throws, platforms/ledges, pause/resume, live and paused reconnect, and fresh-page reconnect. Check authoritative acceptance and final convergence as well as presentation.
3. Only after those gates pass, prepare an isolated controlled-staging artifact with matching client/server revisions and explicit pilot opt-in. Validate TLS/WebSocket proxy behavior, tick cadence under representative room load, cold start, fresh-page recovery, monitoring and rollback. Confirm the public production default remains unchanged. Staging opt-in wiring and deployment require their own reviewed implementation; the private in-memory benchmark opt-in is not a deployment configuration.

See the [current Linux results](../plans/ONLINE-LOCAL-PARITY.md#linux-canonical-pilot-qualification--december-3-2026) and [active-work index](../plans/ACTIVE-WORK.md) for the actual signoff state. Completing this local recipe alone does not authorize deployment.

## Startup and between-poll tap regression

For a focused follow-up after changing startup calibration or input capture, use a fresh filtered snapshot/image as above, then run:

```sh
docker exec -e ETH_STARTUP_FIX_OUT=test-results-linux-startup-followup eth-canonical-linux-check node scripts/bench/run-linux-startup-fix.cjs
```

This runner rebuilds the workspace, runs the full engine/client suites and focused server canonical transport test, repeats the eight-room first-canonical startup matrix twice, checks full-main 2p/4p negotiation and reconnect, runs a deterministic between-poll direction tap in full-main 4p, and checks all ten fighters in a nine-lineup local/online 4p response subset (seeds 83 and 86). The subset is not the full 60-lineup gate. Keep these jobs serial and retain nonzero exits; an accepted input can still fail its response-time or visible-state check.

`GameClient` enables `InputManager`'s `preserveShortTaps` option only for the canonical pilot. A keyboard tap completed between polls is represented by a sampled hold/press followed by a release, so held-driven directions and Shield do not disappear. Face-Attack source metadata follows that sampled hold. Blur/menu expiry, gamepad overlap and analog axes have separate regression checks. Legacy/default input behavior stays unchanged. This covers observed keyboard edges, not physical gamepad transitions that the browser never exposes between polls.

Before activation, the first correlated neutral input receipt initializes the clock toward the center of its causal input-path interval if the probe left it low. This one-time forward correction changes no issued tick/sequence. Subsequent live receipt corrections retain their bounded slew. The same measured RTT seeds the existing six-to-eight-tick transit reserve before the first live command; RTT is not an exact one-way-delay measurement. Neither server deadline nor future-input allowance is expanded. Capture `startupRttMs`, original command identities and actual server receipts when validating this path.

`canonical-short-tap.cjs` runs the standard full-main fixture with native keyboard down/up dispatched in one callback for the resume-Move trial. It preserves the normal acceptance, timely movement, artwork and convergence checks. Both full-main fixtures wait for the Home control after dismissing Splash before creating/joining a room: Splash's completion callback can otherwise race direct benchmark API calls and re-enter the joining screen. This fixture prerequisite does not alter the application's splash timing.

## Input polling independent of rendering

The opt-in canonical GameClient owns a roughly 60 Hz input timer independently of animation-frame presentation. A real mapped keyboard transition also requests a coalesced microtask wake-up. InputManager only notifies; GameClient still checks mode, pause and pacing before allocating a command. If the slot is closed, the normalized unissued sample is retained in the existing bounded queue. The timer subsequently flushes it using the canonical clock, preserving original command identity once assigned. Gamepad/held-state sampling continues on the timer.

The timer is created with the match render loop, has one owner, and is cleared on stop/disconnect/leave. A generation guard cancels stale queued wakes. The legacy/default client keeps its existing animation-frame sampling and has no added timer or keyboard wake callback. Input ticks do not directly invoke rendering or drain hit effects; a scene-owned scheduler handles presentation, including bounded real draws after fresh input. Do not add synthetic render callbacks just to improve the response benchmark.

Run `pnpm --filter @smash/client exec vitest run src/network/GameClient.polling.test.ts` for the timer/event, pacing, short-tap and stop/pause/legacy regressions. Run `node scripts/bench/startup-pose-response.test.cjs` for startup pose detection: a grounded takeoff may be first drawn as ascending AIRBORNE when the brief squat occurs between render frames. Existing airborne ascent, ordinary falling, hitstun and unrelated later motion must not count as a fresh Jump.

Use the startup/reconnect driver above and retain the existing 50 ms fresh-Attack gate. Report key-to-first-poll, poll-to-send and key-to-first-observed-Attack separately. `canonical-polling-probe.cjs` is an optional read-only diagnostic around model preparation, with a fresh `ETH_NEGOTIATION_OUT`; it adds model snapshots on edges and is not an uninstrumented timing sample. Neither that probe nor onRenderState timing measures display scanout. A fast poll is not proof of a fast visible frame.

Faster sampling exposed a walk-off handoff: physics could report airborne while the previous locomotion label remained for one tick. A fresh offensive input must enter AIR_ATTACK at that handoff, rather than creating an aerial move in grounded ATTACK and cancelling it on the next tick. The roster-wide engine regression checks both facings and persistence through the following tick; the FSM regression also covers fresh Attack/Special/Grab from locomotion labels. Re-run engine and focused server gates when changing this path.

## Canonical input-to-presentation checks

For changes to the opt-in scene scheduler, use a fresh filtered Linux snapshot/image, then run:

```sh
docker exec -e ETH_PRESENTATION_OUT=test-results-linux-presentation-followup eth-canonical-linux-check node scripts/bench/run-linux-presentation.cjs
```

This focused driver rebuilds the workspace, runs the full client suite, repeats the eight-room startup matrix twice, checks normal 2p/4p and forced-short-tap reconnect scenarios, and runs a separate traced 4p room. It preserves the 50 ms fresh-Attack gate, original press/release acceptance, artwork and exact convergence checks. It does not rerun unchanged engine/server unit suites or claim sustained-combat/WAN signoff.

Main supplies a scene-owned presentation factory, which GameClient uses only when the canonical pilot is enabled. Normal updates run at Pixi `UPDATE_PRIORITY.HIGH`, before the application's low-priority draw. Fresh issued local edges and independent face/right-stick source changes invalidate the scene. An owned, coalesced timer can then present **and call `app.render()`**, without waiting for a long animation-frame interval. Normal input redraws are bounded by approximately one 60 Hz interval; idle polling does not request draws. A live-contact request can borrow one early draw, then delays the next scheduled update to repay that budget. Authority-triggered eligible contact draws run synchronously before the next packet, with input polling suppressed during that draw. A closely following normal update can be deferred to the bounded timer rather than double-advancing presentation or waiting another long animation frame. Stop unsubscribes and cancels pending work.

Run `pnpm --filter @smash/client exec vitest run src/renderer/CanonicalPresentationLoop.test.ts src/network/GameClient.polling.test.ts` for ordering, real-draw invocation, coalescing, pacing, source-release invalidation, timer cancellation and unchanged legacy scheduling. The scheduler never advances simulation time or allocates an input tick. Keep lifecycle and confirmation-deduplication checks when altering presentation frequency.

`canonical-presentation-probe.cjs` adds observational wrappers around the real renderer, presentation callback and client render method. Select a fresh `ETH_NEGOTIATION_OUT` and set `ETH_MAIN_SEATS=4`; use the same probe for baseline/candidate comparisons. Report first observed Attack state and first renderer draw submission carrying that state separately. This probe does not force a game state, call an extra draw itself, or measure monitor scanout. Keep uninstrumented rooms alongside it so trace overhead is not confused with response improvements.

## Sustained combat and hitlag checks

After preparing a fresh filtered Linux source snapshot as above, run `node scripts/bench/run-linux-combat.cjs` inside the isolated container. Set `ETH_COMBAT_QUAL_OUT` to a fresh repository-local output path for subsequent runs. The runner rebuilds, then runs serial 2p/4p full-main combat with seed 84, asymmetric uplinks, delayed packets and hitlag input probes. It records build/room exit codes and verifies snapshot hashes before and after. Do not overwrite failed results or run other timing/build jobs concurrently.

The workload alternates two active fighters; 4p adds two observers. Report contacts and effect callbacks per observer, pair coherence, frozen-pose violations, missing artwork, accepted original edges, recovery events and exact settled convergence separately. Run `node --test scripts/bench/canonical-hitlag-input-analysis.test.cjs` when changing the analyzer. Ordered frozen samples and accepted original identities are required; model preparation may advance more than two ticks after dispatch. Record unavailable arms as uncovered, not passed. The historical jitter runner permits half the arms unavailable, so its zero exit is not strict all-arm completion. A complete qualification must also resolve late/thawed probes and cover both roles.

Canonical keyboard wake-ups skip work if the regular timer already consumed that transition. Preserve that lifecycle regression when changing polling; do not replace timer-based gamepad sampling or fabricate input/render callbacks to improve measurements. The December 3 combat evidence retains a nonzero final 4p hitlag gate despite passing pair/effect checks. Consult the active plan before calling this production-ready.

## Hitlag command-entry and drain checks

Run `node --test scripts/bench/canonical-hitlag-probe.test.mjs scripts/bench/canonical-hitlag-input-analysis.test.cjs` and the client queue/polling regressions before the sustained Linux runner above. The browser probe imports the ES-module helper through Vite; do not substitute a named CommonJS export. The helper observes prepared commands and waits for the sampled preceding edge before dispatching the next keyboard transition. It does not inject from pacing checks or advance the model.

Captures record `sampleBoundary: 'command-entry'`, `sampledEntryHitlag` from checkpoint command-tick minus one, and the post-tick `sampledHitlag`. Require positive entry hitlag and accepted original tick/sequence for each of the three ordered edges; a post-tick zero is valid only when entry was positive. Missing entry evidence in the new schema must fail, as must entry zero. Keep raw reports and any corrected reanalysis separate.

The opt-in queue drain avoids appending identical held/analog/source state behind an edge. Preserve already-captured tap durations, fresh edges, shortcuts and source/axis changes when modifying this path. The test-only trace records queue-before, live, taken and queue-after samples for hitlag diagnosis. It adds instrumentation overhead and is not an uninstrumented latency benchmark.

After a runtime queue change, rebuild and rerun the client suite, full-main startup and negotiation/reconnect checks in addition to 2p/4p sustained combat. Report completed, failed and unavailable arms separately: zero exit from the historical half-coverage jitter gate does not mean every defender was tested while frozen. The December 3 entry-boundary pass leaves strict all-arm coverage open.

## Remote contact causality checks

Run the sustained driver above for the jitter matrix, then a separate unthrottled 2p control with ETH_MAIN_JITTER=0, ETH_MAIN_SEATS=2, ETH_MAIN_COMBAT=1, ETH_MAIN_SUSTAINED=1, ETH_SUSTAINED_ROUNDS=1, ETH_HITLAG_INPUTS=1 and a fresh ETH_MAIN_OUT. Run jobs serially in the isolated container. The existing non-jitter analyzer requires all arms; do not allow half coverage for the control.

Run node --test scripts/bench/remote-contact-analysis.test.cjs. Its analyze(traces) accepts the exported sustained-seat JSON arrays. Keep commandRelays, packetTransits and contactAvailability in the chunked pre-export capture; raw rendered frames alone cannot attribute model discovery delay. First-model availability observes existing history after ordinary operations and does not step simulation. Match canonical player/tick identities, compatible payload/epoch, retained command-entry hitlag, original server acceptance and exact settled convergence.

Report owner, defender and observer roles separately. Exclude zero-hitlag contacts from expired-freeze counts. Separate issued-command-to-relay, relay-to-model and model-to-render-observation intervals, keeping authority-first negative intervals and unknown evidence visible. Browser wall-time conversion is valid only within this same-host diagnostic; it is not a cross-machine clock-sync protocol. Sub-millisecond negatives can reflect clock resolution. Instrumentation overhead and SwiftShader observations do not qualify native GPU or WAN latency. Do not add independent percentile values or rewrite failed raw reports after reanalysis.

## Concurrent four-player envelope

Run node scripts/bench/run-linux-latency-envelope.cjs in a fresh isolated Linux source overlay with qualification-source.json. ETH_ENVELOPE_OUT selects a fresh repository-local output directory. It rebuilds, then serially runs 2p/4p unthrottled controls and four-player quarter/half/full injected profiles with seeds 17/83/86. A four-player prelude setup failure stops later profiles. Keep nonzero exits and the source verification report; no published ports or production enablement are needed.

ETH_FOUR_ACTIVE=1 enables the native two-pair prelude in the sustained fixture. Require the expected slot 0→1 and 2→3 holder/victim links in the same recorded frame on every client, four distinct participants, prelude input edges from every seat, 32 contacts per observer, accepted checked controls and exact convergence. This covers concurrent pairs with fixed attack roles, not all four attacking or all-roster free-for-all play.

ETH_JITTER_SCALE accepts 0–1 and scales every injected packet delay; ETH_MAIN_JITTER=0 disables injection for controls. Do not interpret scales as measured WAN RTT, or compare different-seed profiles as an isolated threshold. The jitter hitlag gate still allows unavailable arms; report strict completion separately. Review available-missed visual classifications even when the raw room passes. For the December 3 observer Shield misses, inspect the historical presented ticks, the next frames and up to 1,500 ms of later frames before classifying the gap. Keep expired-before-discovery and zero-hitlag contacts separate.

## Observer contact handoff gate

After RemoteRecovery changes, rerun the recovery/authority/guard test files and the full Linux latency-envelope driver in a fresh output directory. It now runs the full client suite and enables ETH_AVAILABLE_HITLAG_GATE=1 in every room. Run node --test scripts/bench/available-hitlag-gate.test.cjs with the existing probe and causality checkers. The new visual checker must fail the preserved earlier 4p control with two known missed contacts; do not weaken it to obtain a zero exit.

At a lag-boundary handoff, preserve remote-only eligibility, local proximity/stock safeguards, the existing 24-tick budget, actual recorded freeze values, intermediate contact/landing frames and one-time lifecycle behavior. Test a newer contact at both historical and live-head ticks. A pending future contact must not be marked permanently seen before ordinary catch-up reaches it. Never restart a finished owner reaction or add a replacement hitlag timer.

Keep visual, input acceptance, model recovery, convergence and strict hitlag-arm coverage as separate gates. A passing repeat does not waive an earlier failure. For the December 3 half-strength failure, retain the five unaccepted original commands, all six hard-recovery samples and the raw nonzero driver. Track model head versus confirmed authority and canonical clock before/after recovery, then server receipt age for the same player/tick/sequence. Do not widen acceptance windows to conceal a missed deadline.

## Authority budget and held delivery

Run node scripts/bench/run-linux-authority-budget.cjs inside a fresh isolated Linux source overlay; ETH_BUDGET_OUT selects a new repository-local output directory. It rebuilds, runs the full client suite, checks 4p control plus two half-strength seed-83 concurrent-pair rooms, then full-main negotiation/reconnect and the eight-room startup matrix. Keep raw probe, visual, input-acceptance and recovery failures separate. A raw nonzero exit must not be replaced by a passing repeat.

For the controlled application-dispatch hold, run canonical-main-scene.cjs with ETH_MAIN_SEATS=4, ETH_MAIN_COMBAT=1, ETH_MAIN_SUSTAINED=1, ETH_SUSTAINED_ROUNDS=1, ETH_MAIN_JITTER=0, ETH_FOUR_ACTIVE=1, ETH_HITLAG_INPUTS=1, ETH_AVAILABLE_HITLAG_GATE=1 and ETH_AUTHORITY_HOLD=1, using a fresh ETH_MAIN_OUT. The fixture holds only authority callbacks for 1,400 ms and performs a native Attack tap after authorityBudgetWaits increases. Require a prediction gap at most 60, one ordered press/release with accepted original identities, no hard recovery, full control hitlag coverage, visual checks and exact convergence. This is not a network-stall or physical-controller signoff.

Preserve clock numbering and the existing server windows. Wait before advanceTo when the requested slot would exceed accepted-authority tick plus the same replay budget used by the model. Probes and authority delivery must remain active; do not suspend the whole socket. Long pacing waits must retain unissued keyboard edges, and physical gamepad tap coverage remains a separate gate. Inspect authorityTimeline, pacing, clockChanges, receiptClockChanges and sampledConfirmed in the pre-export traces. Receipt refinements and publication delay must not be conflated with an exact one-way clock measurement.

## Delivery-stage calibration

Run node scripts/bench/run-linux-delivery-trace.cjs in a fresh isolated Linux source overlay. ETH_DELIVERY_OUT chooses a fresh repository-local output directory. It builds, then runs half-strength seed-83 cases before, during and after a deliberate 450 ms queued-edge browser block. Raw nonzero exits remain nonzero. This driver is a diagnostic/fault matrix, not an unconditional qualification pass.

Set ETH_UPLINK_AT_SERVER=1 for transport qualification: canonical input/probe/resync delays are applied by the server fixture after native browser emission, using the shared deterministic pattern and per-socket FIFO. Set it to 0 for the legacy pre-emit main-thread fault mode. The env value is inherited by the trace driver; other private drivers may need the same explicit flag. Do not mix modes in timing comparisons or silently relabel historical results. Direct canonical-main-scene runs also support ETH_QUEUED_EDGE_STALL=1 with four seats, sustained/four-active combat and packet delay enabled. It blocks the third client immediately after its first post-prelude positioning edge is queued. This fault is deliberate and must be labeled as such.

Run node --test scripts/bench/delivery-stage-analysis.test.cjs scripts/bench/packet-delay-pattern.test.mjs, plus the OrderedDelayQueue checks. Inspect deliveryCosts, injectedStalls, edge packetTransits, authorityTimeline.processingMs, serverUplinkTrace and the same player/tick/sequence in receipt summaries. Requested delay + timer lateness + FIFO wait must account for queue residence; callback duration is subsequent work. Retain retry attempts, signed clock-resolution effects and missing measurements. Browser source clocks and server wall times are comparable here only because all processes share one host.

The server proxy fixes a benchmark placement problem, not production network latency. A pre-emit timer blocked by JS must not be reported as already-sent WAN traffic. Keep downstream handler scheduling and native GPU/independent-machine verification separate. Existing defaults remain legacy for compatibility until the new matrix is qualified; use the explicit server-side flag for the next transport gate.

## Server-owned uplink matrix

Run the latency-envelope driver with ETH_UPLINK_AT_SERVER=1 and a fresh ETH_ENVELOPE_OUT. This inherited environment flag selects server-side upstream FIFO timing in every jitter case; unthrottled controls still disable injection. Verify network.uplinkAtServer, nonempty serverUplinkTrace for jitter cases, and zero nonzero requested upstream delay in browser deliveryCosts. Do not add both delays.

Keep original matrix exits separate from corrected-observer follow-ups. contactAvailability now retains measured initial counters; unseen first-model contacts can cross the diagnostic render gap without being fabricated as drawn hitlag. Records remain bounded to 120 ticks, epoch scoped and explicitly marked retained-first-model. Run node --test scripts/bench/retained-contact-observations.test.mjs with the existing visual-gate checkers. Available-but-never-shown evidence must still fail.

For the December 4 full-strength failure, correlate player/tick/sequence with sampled serverEstimate/issuedLead, receiptClockChanges, clockChanges, serverUplinkTrace and rejectedEdges. The 4397/4397 identity arrived 18 and 12 ticks ahead despite short proxy residence; do not report it as a late-delivery failure. A conforming prediction gap alone is insufficient. Preserve the original command through retries; fixes must act on unissued pacing or validated clock/rejection feedback, not re-date an assigned input or relax server deadlines. Raw jab-positioning timeouts and incomplete contact counts must remain failures even when the visual gate passes.


## Clock feedback verification

Use the server-owned uplink matrix above and repeat the full-strength seed-86 case with fresh outputs. Preserve server future/late windows 8/12 and replay bound 60; never re-date assigned commands. The receipt lower bound cannot be projected at 60 Hz through server stalls. Downward refinement requires validated too-future feedback and shares an elapsed-time allowance across receipt batches. Run the full engine/client suites, then the four-player canonical-negotiation fixture with ETH_NEG_READY_DELAY=1. Retain checked-input acceptance separately from attempt-level neutral/retry rejections, hitlag arms and the available-contact visual gate.

[December 4 clock feedback results](../plans/ONLINE-LOCAL-PARITY.md#clock-and-issuance-feedback--december-4-2026): both full-strength rooms accepted every checked control; one missed a genuinely available jab visual and remains a raw failure. A passing repeat does not erase it. Response/reconnect passed 15 checks; native GPU/controller, independent-machine WAN, fresh-page recovery and staging remain open. Production unchanged.


## Fresh contact draw verification

Keep the available-hitlag visual gate and analyzer unchanged when testing contact scheduling. Use full-strength server-owned upstream timing, ETH_AVAILABLE_HITLAG_GATE=1, ETH_HITLAG_INPUTS=1, sustained combat and four-active coverage for four-player rooms. Repeat seed 86 with 80,20,20,20 uplinks and test two players at seed 83 with 20,80 uplinks, using fresh output directories. Run jobs serially after a full build/client suite. Require original checked-control acceptance, exact convergence, artwork, no hard recovery and the original visual classifications. Preserve unavailable probe windows, attempt-level rejections and all failed raw runs.

The opt-in input-preparation contact wake uses the existing real-draw scheduler. Test that fresh contacts request a draw without a new button edge, revised contact identity does not retrigger it, and expired/unmeasured/resync contacts do not restart reactions. Check the separate four-player negotiation response fixture for regressions. [December 4 contact drawing results](../plans/ONLINE-LOCAL-PARITY.md#fresh-jab-contact-drawing--december-4-2026) passed three full-strength rooms and 15 response checks. Native GPU, independent-machine WAN, fresh-page recovery and staging remain separate. Production unchanged.


## Cross-pair and complete hitlag probes

For canonical-main-scene.cjs sustained rooms, set ETH_MAIN_SEATS=4, ETH_MAIN_COMBAT=1, ETH_MAIN_SUSTAINED=1, ETH_SUSTAINED_ROUNDS=2, ETH_MAIN_JITTER=1, ETH_JITTER_SCALE=1, ETH_PACKET_DELAY=1, ETH_UPLINK_AT_SERVER=1, ETH_MAIN_UPLINKS=80,20,20,20, ETH_FOUR_ACTIVE=1, ETH_HITLAG_INPUTS=1, ETH_AVAILABLE_HITLAG_GATE=1 and ETH_LATE_TICKS=12. Use fresh ETH_MAIN_OUT values and run rooms serially. ETH_COMBAT_PAIRS must be a four-seat permutation written as two semicolon-separated pairs; quote that value in the shell. Test seed 86 with 2,3;0,1, seed 17 with 0,3;2,1 and seed 83 with 0,2;3,1.

ETH_HITLAG_HEAVY=1 replaces each first jab with a verified, briefly held single-contact forward smash using a temporary simulated analog source plus native keyboard Attack. It is not a physical controller or guaranteed full-charge test. The temporary source must be disconnected after the probe and in cleanup. Require the authoritative smash contact; damage-only predicates are unsuitable when the native Shield probe can parry. Contact totals, event versions, visual and freeze-continuity requirements stay unchanged. For complete role coverage, require expectedArms=8, completed=8, failed=0 and unavailable=0 in addition to every normal raw gate. The older jitter threshold alone does not establish completion.

Run node --test scripts/bench/canonical-hitlag-input-analysis.test.cjs scripts/bench/canonical-hitlag-probe.test.mjs scripts/bench/available-hitlag-gate.test.cjs. Inspect all matched original identities and positive command-entry counters. Keep unavailable short-jab probes separate from completed longer-contact probes, and never turn a failed room into a pass because individual arms completed. [December 4 cross-pair findings](../plans/ONLINE-LOCAL-PARITY.md#cross-pair-seeds-and-hitlag-input-coverage--december-4-2026) retain the full 8/8 room's continuity failure and seed-83 partial failures. Production unchanged.


## Stationary smash and frozen pose regression

For the full-strength cross-pair commands above, the heavy probe must use right-stick smash intent with neutral left-stick/movement axes; supplying a horizontal left-stick flick can start a dash and move through the victim. Release the simulated stick and disconnect the temporary source before subsequent keyboard positioning, including exception cleanup. Wait for the verified smash move and the authoritative contact without forcing player state. A brief held smash is not full-charge verification.

Keep the original visual/contact/freeze/matcher gates and require 8 completed, 0 failed, 0 unavailable arms per two-round four-player room. Run the full client suite, seeds 17 and 83 with the documented pair permutations, then the four-player negotiation/reconnect fixture, serially. The frozen-pose regression must include replacement of contact tick 4584 by 4579 while stateFrame changes 24→19, plus thaw, later new contact and model isolation. Input probe counters must come from the model/checkpoint, never the retained render pose. [December 4 final correction results](../plans/ONLINE-LOCAL-PARITY.md#frozen-attack-pose-and-stationary-smash-corrections--december-4-2026) passed both rooms and all 16 arms. Production unchanged; long-charge and external release gates remain separate.


## Sustained charge and release-order qualification

Run canonical-main-scene.cjs with ETH_MAIN_COMBAT=1, ETH_CHARGE_REVIEW=1, ETH_MAIN_CONTROL_REVIEW=1, ETH_MAIN_JITTER=1, ETH_JITTER_SCALE=1, ETH_PACKET_DELAY=1, ETH_UPLINK_AT_SERVER=1 and ETH_LATE_TICKS=12. Use fresh ETH_MAIN_OUT directories. Do not set ETH_MAIN_SUSTAINED for these charge rooms: their observer audit needs the full frame fields. Test ETH_MAIN_SEATS/ETH_MAIN_JITTER_SEED/ETH_MAIN_UPLINKS as 4/83/80,20,20,20; 2/17/80,20; and 3/86/80,20,20. Default ETH_CHARGE_LIMIT=16 covers both owners/release orders/facings at two endpoints. Add ETH_CHARGE_AUTO=1 and ETH_CHARGE_LIMIT=8 for full held-charge execution in the four-player seed-83 profile.

Require exact entry/applied checkpoint ownership, both actual source releases, continuous held charging, cap 60 and real execution/held-idle completion. Observer checks must use each fighter's presented tick and the initiating client's actual release/cap-completion timeline; require observed charging and end, no premature end and the existing 60-tick replay bound. An API call timestamp before keyboard dispatch is unsuitable for deciding whether charge stopped on its release tick. Retain partial failures rather than counting their untested phases as passes. Run node --test scripts/bench/charge-release-analysis.test.cjs.

Canonical peers explicitly enable preserveChargeIntent together on RollbackMatch. Its default stays false. The policy infers only the existing active smash owner's explicitly held source flag for at most 60 ticks since the last real input; buttons/edges/movement remain neutral after normal six-tick expiry. Actual command records and input deadlines are unchanged. Test real releases, delayed-release convergence, bounded silence, movement expiry and reset/epoch behavior before changing this policy. Rerun full engine/client tests and focused canonical server tests, then strict cross-pair reliability and the separate four-player response fixture, serially.

[December 4 charge qualification](../plans/ONLINE-LOCAL-PARITY.md#sustained-charge-intent-and-release-audit--december-4-2026) passed 48 release-order cases, eight full charges and 120 observer checks after correcting premature remote expiry. One deferred reliability recovery and buffered startup results over 50 ms remain recorded; native hardware, WAN, fresh-page recovery and staging are separate. Production unchanged.

## Buffered activation response verification

Run canonical-negotiation.cjs serially in three fresh output directories with ETH_MAIN_SEATS=4, ETH_NEG_READY_DELAY=1 and ETH_NEGOTIATION_OUT set per run. Rebuild and run the full client suite first. Run node scripts/bench/negotiation-response-window.test.cjs, then node scripts/bench/startup-response.cjs with a new ETH_STARTUP_OUT for the eight-room first-frame matrix. Preserve all raw exits and latencyFlags separately from functional passed results.

The negotiation fixture records actual validated activation through the existing settled callback, before the new activated callback drains eligible unissued input. Inspect activationToFirstInputMs, activationToResponseMs and activationToDrawEndMs; canonicalAt remains the older first-render timestamp. A zero responseAfterCanonicalMs may merely mean the first frame already contains the action. Buffered Move/Attack must respond within 50 ms of actual activation, with exactly one accepted press/release each. Keep pause/pacing priority and delayed readiness intact. Draw end measures real renderer submission completion, not physical scanout. Do not subtract deliberate negotiation waits from fresh live input results.

[December 4 startup results](../plans/ONLINE-LOCAL-PARITY.md#buffered-startup-activation-handoff--december-4-2026) passed 45 negotiation/reconnect checks and 26 startup controls, but retained six fresh post-activation first-frame response flags above 50 ms. Those flags remain a performance follow-up. Source overlays were verified before/after; native GPU, independent-machine WAN, fresh-page recovery and staging remain open. Production unchanged.

## Fresh delivered-input and first-frame timing

The roster-response and startup-response browser fixtures now use the same canonical ticker/requested-draw scheduler as main.ts by default. ETH_RESPONSE_PLAIN_RAF=1 is a diagnostic fallback, not the production-equivalent mode. Startup keys are synthetic DOM events delivered in a separate task after the first actual submitted canonical draw. Preserve firstFrameToKeyMs (startup.keyAt minus startup.firstFrameAt) separately from responseMs; neither is physical OS-input/scanout timing. Record complete requested and actual FIFO residence. Existing pre-emit upstream injection includes browser timer lateness and must not be labeled server-owned/WAN timing.

To replay the affected cases, run roster-response.cjs serially with ETH_RESPONSE_STARTUP=1, ETH_RESPONSE_MODES=online, ETH_RESPONSE_SEATS=4, ETH_RESPONSE_LIMIT=1, ETH_RESPONSE_PREUPLOAD=1, ETH_RESPONSE_RECEIPT_CLOCK=1, ETH_RESPONSE_ARRIVAL_TRACE=1, ETH_RESPONSE_TRACE=1 and ETH_LATE_TICKS=12. Use fresh ETH_RESPONSE_OUT for every room. Seed/offset/action lists are 84 / 0 / Jump,Move,Attack,Shield; 17 / 8 / Move,Attack,Shield,Jump; 83 / 0 / Attack,Shield,Jump,Move. Run each twice, then the eight-room startup-response.cjs matrix and four-player canonical-negotiation.cjs with delayed last readiness. Keep raw nonzero exits and over-50-ms flags separate from functional success.

[December 4 fresh-input findings](../plans/ONLINE-LOCAL-PARITY.md#fresh-input-scheduling-trace--december-4-2026) retain one unaccepted Move and three final timing flags despite the scheduling fix and passing build/client/full-game checks. Qualification is open. Native GPU, WAN, fresh-page recovery and staging remain separate; production unchanged.

## Server-owned startup transport and browser-task attribution

For the roster-response/startup-response fixture, set ETH_UPLINK_AT_SERVER=1 to emit immediately from browsers and inject upstream FIFO timing at the server. The same seed/seat pattern covers input, probe and resync; do not add browser upstream delay. Require transportVerification.passed and complete serverUplinkTrace accounting. Timer lateness is signed; slightly early timers do not invalidate otherwise balanced residence. Run node --test scripts/bench/response-transport-analysis.test.cjs scripts/bench/packet-delay-pattern.test.mjs scripts/bench/ordered-delay-queue.test.cjs.

Use the affected seed/offset/action commands above, with ETH_RESPONSE_MODES=online. ETH_JITTER_SCALE=0 provides a zero-delay control; 1 is full strength. Optional ETH_RESPONSE_CPU_PROFILE=1 captures per-seat CPU profiles, and ETH_RESPONSE_TASK_TRACE=1 captures Chromium task/GPU timelines and startup-key-seat markers. Use profiling only in separate online diagnostic runs, never as the final timing matrix. Profiles include NavigationStart for clock alignment; task traces can be large. Keep final performance runs unprofiled. All output directories must be fresh and repository-local.

Compare actual browser renderer strings. The December 4 Windows run used RTX 5080 Direct3D11, while Linux used SwiftShader. Trace the marked renderer thread, then compare RunTask duration with compositor ReadPixels and command-buffer waits; CPU program samples alone do not attribute native stalls. Do not disable compositing, artwork or the input gates to manufacture a pass. These tests measure delivered DOM-key to render submission, not physical input/scanout latency.

[December 4 isolation results](../plans/ONLINE-LOCAL-PARITY.md#browser-task-and-upstream-isolation--december-4-2026) passed native affected/response checks but retain Linux seed-83 original-input losses and a software-rendering latency outlier. Correlate sample wall time with the nearest prior serverTimeline tick, exact original identity, queue arrival, timer lateness/FIFO wait and receipt. A predicted action or final convergence cannot override an unaccepted original input. Production unchanged.

## Clock freshness and assignment-age audit

CanonicalInputClock.isFresh(now) authorizes issuance only within its existing 500 ms extrapolation horizon. serverTarget remains capped for diagnostics. The canonical client waits for validated clock evidence and retains unissued input on a stale clock; it does not re-date an issued command. The latest accepted authoritative tick supplies a non-projected lower floor, still bounded by committed tick plus 60. Run the clock and pilot/polling/receipt regressions before changing either rule.

Repeat the affected four-player server-owned startup scenarios twice on Linux and the native GPU, followed by the zero-delay control, eight-room Linux startup matrix and full-game response/reconnect fixture. Record anchorAgeMs, clockFresh and committedTick from the pacing decision. Match original startup edges to arrival.prepares.beginWallMs for assignment time and arrival.samples.wallMs for post-prediction dispatch time; correlate each separately with the nearest preceding serverTimeline tick. Preserve long preparation costs, stale-clock wait counts, original receipts and all over-50-ms flags. The old samples timestamp alone must not be described as exact assignment time.

[December 4 clock results](../plans/ONLINE-LOCAL-PARITY.md#fresh-clock-evidence-before-input-assignment--december-4-2026) accepted 164 original startup edges with no observed stale or expired assignments. Linux functional passes retain presentation outliers; native-GPU passes are automated render-submission evidence, not physical input/scanout or WAN qualification. Full-strength combat, broader native roster response, physical controls, fresh-page recovery and staging remain open. Production unchanged.

## Clock-fix sustained combat and broader native roster gate

Use the full-strength sustained settings above, with two rounds, ETH_HITLAG_HEAVY=1, ETH_HITLAG_INPUTS=1, ETH_AVAILABLE_HITLAG_GATE=1, ETH_UPLINK_AT_SERVER=1, ETH_PACKET_DELAY=1, ETH_JITTER_SCALE=1 and ETH_LATE_TICKS=12. Run four players at seed 83 / pair order 0,2;3,1 and seed 86 / 2,3;0,1 with 80,20,20,20 uplinks. Native also runs two players at seed 83 with 20,80 uplinks; disable ETH_FOUR_ACTIVE there. Set ETH_FOUR_ACTIVE=1 for four players. Quote pair-order values. Keep every raw exit and require complete 8/8 probe coverage in addition to the existing raw gate, not merely its jitter partial-coverage threshold. Verify exact convergence, original-control acceptance, expected per-observer contact counts, paired/frozen coherence and the unchanged visual classifications.

For the broader native comparison, run roster-response.cjs with ETH_RESPONSE_MODES=local,online, ETH_RESPONSE_SEATS=2,3,4, ETH_RESPONSE_SEEDS=83,86, ETH_RESPONSE_PREUPLOAD=1, ETH_RESPONSE_RECEIPT_CLOCK=1, ETH_RESPONSE_ARRIVAL_TRACE=1, ETH_RESPONSE_TRACE=0, ETH_UPLINK_AT_SERVER=1, ETH_JITTER_SCALE=1 and ETH_LATE_TICKS=12. Leave offsets and case limit unset for the full matrix. Use a fresh ETH_RESPONSE_OUT. Expect 12 local plus 24 online rooms, 816 responses, all ten fighters and both facings. Run jobs serially, unprofiled, and record actual GPU strings. Match local baselines by size/slot/character/facing/action. Keep over-50-ms samples and local/online timing differences separate from functional passed.

Use arrival.prepares.beginWallMs for preparation start and arrival.samples.wallMs for post-preparation sampling/dispatch; align them with the same key action and original tick/sequence. Report pre-preparation wait, preparation work and sample-to-draw time separately. Audit all sampled edge-bearing inputs against receipts as well as the fixture's narrower action-window check. A room's functional pass does not establish local-response parity.

[December 4 rerun](../plans/ONLINE-LOCAL-PARITY.md#clock-fix-combat-and-native-roster-rerun--december-4-2026) retains one Linux frozen-press failure, while native combat and the full roster comparison passed. The remaining timing target is the paced-input wake/draw gap; preserve freshness, assigned identities, 8/12 deadlines and the existing gates. Production unchanged.


## Pending-input slot wake qualification

The canonical pilot now forecasts the next eligible input slot only within fresh clock evidence. A bounded one-shot callback wakes retained keyboard intent, then rechecks canSample; it must never allocate from the hint or bypass the committed replay ceiling. Keep only one wake, cancel on pause/reset/negotiation/teardown, and avoid repeatedly capturing held snapshots while waiting. Preserve the periodic held/gamepad loop and rendering policy.

Run clock, pilot and polling tests (including distinct press/release slots, early wake revalidation and lifecycle cancellation), full-strength four-player seed-83 combat with strict 8/8 coverage, and the full-game delayed negotiation/pause/reconnect fixture. For the selected native comparison use ETH_RESPONSE_MODES=local,online, ETH_RESPONSE_SEATS=2,4, ETH_RESPONSE_SEEDS=83 and ETH_RESPONSE_OFFSETS=0,4,8 with the earlier full-strength preupload/receipt/arrival settings. Expect 12 rooms / 288 actions; this subset does not replace the full 36-room gate. Compare exact room/seat/fighter/facing/action cells against saved baselines. Preserve deferred visual records even when recovery satisfies the raw gate, and record actual hitlag at probe dispatch rather than assuming identical freeze boundaries between repeats.

[December 4 qualification](../plans/ONLINE-LOCAL-PARITY.md#precise-pending-input-wake-up--december-4-2026) passed both affected combat rooms and full-game fixtures. One native jab was deferred then shown during recovery. Tight boundary repeats, render-delay investigation, broader seeds/three-player coverage and independent WAN/staging remain open. Production unchanged.


## Frame-boundary input and revision evidence

Canonical rendering checks retained/pending keyboard intent through normal sampling eligibility immediately before snapshotting a real frame. Suppress redundant input-triggered draw requests only during that check; never bypass freshness, server windows or replay bounds. Idle frames must not become input polling frames. Regress pacing denial, press/release slot separation, pause/suspension and existing presentation draw limits.

For native comparison, repeat the 12-room size 2/4 seed 83 subset above, then run roster-response.cjs with ETH_RESPONSE_MODES=local,online, ETH_RESPONSE_SEATS=3 and ETH_RESPONSE_SEEDS=86, leaving offsets unset. Keep prepared textures, receipt clock, arrival tracing, server-owned full-strength uplink and unprofiled timings. Expect 8 three-player rooms / 192 actions, for 20 total rooms / 480 actions. Match exact cells against saved baselines; do not report this as the full 36-room matrix. Run full client tests, strict 8/8 sustained-combat probes and the delayed full-game startup/pause/reconnect fixture serially.

When a contact changes damage or hitlag before draw, retain its entire availability timeline, actual displayed head/state/hitlag and settled payload. The original hitlag analyzer's recoveryShown flag is not payload-version attribution. Do not relabel an unrelated shield freeze as confirmed damaging-hit playback or restore an expired local reaction just to satisfy a visual check. [December 4 frame and jab evidence](../plans/ONLINE-LOCAL-PARITY.md#frame-boundary-input-and-revised-jab-audit--december-4-2026) retains that limitation. Linux was not rerun for this candidate. Production unchanged.


## Payload-version visual qualification

For new sustained main-game combat captures, enable ETH_CONTACT_VERSION_GATE=1 together with ETH_AVAILABLE_HITLAG_GATE=1, ETH_MAIN_COMBAT=1 and ETH_MAIN_SUSTAINED=1. Keep the existing full-strength, server-owned uplink, heavy/frozen probes and strict 8/8 settings. The additional gate consumes frame schema 1 payload/state/counter evidence and writes report.contactVersionVerification. Unknown or available-but-unrendered gameplay versions fail; a generic recovery frame does not prove payload identity. The old visual gate remains independently required.

Run node --test scripts/bench/contact-version-analysis.test.cjs scripts/bench/available-hitlag-gate.test.cjs scripts/bench/canonical-hitlag-analysis.test.cjs scripts/bench/retained-contact-observations.test.mjs before qualification. Current coverage is 23 Node test entries. Inspect both report-level gates, all 8 frozen probes, original-input acceptance, convergence, artwork and paired/freeze coherence. Keep raw captures and source hashes. If only the offline analyzer changes, record those exact differences and hashes and reanalyze unchanged captures; do not claim a new browser run.

Inspect revision sequences across model availability, frame payloads and settled effects. Geometry correction alone is separate from damage/knockback changes. Matching state evidence may precede final confirmation; never restart an expired local reaction to manufacture a visual pass. Legacy traces without frame schema 1 remain unverified. [Native December 4 version results](../plans/ONLINE-LOCAL-PARITY.md#payload-version-contact-visual-gate--december-4-2026) passed 232 contacts including seven revised sequences; current frame-input runtime still needs Linux/tight-boundary qualification before WAN/staging. Production unchanged.


## Exact terminal-hitlag qualification

Add ETH_HITLAG_BOUNDARY=3 to the two-round heavy sustained fixture, keeping ETH_HITLAG_INPUTS=1, ETH_HITLAG_HEAVY=1, ETH_AVAILABLE_HITLAG_GATE=1 and ETH_CONTACT_VERSION_GATE=1. The additional report.hitlagBoundaryVerification requires accepted command-entry counters 3/2/1, even though the final post-tick counter is zero. The driver can start from a real completed sample with post-tick hitlag three and sampledHead equal to that command tick, or forecast the next pacing-authorized command-entry counter using model head and next unissued slot. Both paths dispatch ordinary keyboard events and leave eligibility to the client; neither advances the model or rewrites the clock. Record missedStart and boundaryObservations, and verify actual accepted 3/2/1 entries after prediction. An unissued-slot catch-up can still skip the eligible entry-three slot without losing a dispatched input. Retain that as uncovered, not passed or lost.

Run node --test scripts/bench/canonical-hitlag-probe.test.mjs scripts/bench/canonical-hitlag-input-analysis.test.cjs scripts/bench/canonical-hitlag-boundary-analysis.test.cjs scripts/bench/contact-version-analysis.test.cjs scripts/bench/available-hitlag-gate.test.cjs scripts/bench/canonical-hitlag-analysis.test.cjs scripts/bench/retained-contact-observations.test.mjs. Expect 44 Node test entries. Require all 36 workload checks, all eight planned terminal probes, both visual gates, original acceptance and convergence; early aborts must not reduce the planned target. A raw expected count based on reached checks is not full coverage.

For deadline failures, preserve the original tick/sequence and correlate canSample's decision, pre-send inputSamples.sampledAt, committed/model heads, server-owned receipt tick and upstream timing. A long prepare-to-send interval can consume an otherwise valid assignment's deadline. Never re-date it after the fact or extend policy windows to manufacture acceptance. For startup actions, retain initial airborne/grounded state and the first canonical frame; accepted input plus landing recovery is a different investigation from packet loss.

[December 4 Linux/native results](../plans/ONLINE-LOCAL-PARITY.md#terminal-hitlag-linux-and-native-qualification--december-4-2026) failed qualification: Linux includes a real expired direction and visual/startup failures; native has two uncovered terminal starts with no checked-input loss. Fix dispatch ordering and improve entry-slot targeting, then repeat both platforms before promoting the pilot. Production unchanged.


## Early dispatch and post-prediction evidence

CanonicalClientPilot.prepare(sample, dispatch, prepared) allocates once and dispatches that original input before prediction. Estimated multi-tick work yields on a microtask so Engine.IO's binary attachment can drain first; one-tick work stays synchronous. pendingReplayTicks is a read-only work estimate, not a new replay bound or CPU-time guarantee. Sampling waits while deferred prediction is outstanding; epoch/model/mode changes cancel stale work without resending it. Legacy preparation remains synchronous.

Every wrapper must forward both callbacks. Record wire emission at dispatch and command-entry/post-tick counters only in prepared, after prediction actually completes. Do not infer a prepared model from prepare's synchronous return. Combat traces expose inputSamples.wireSentAt/wireWallMs/preparedAt; arrival traces expose arrival.wires and retain post-preparation arrival.samples/prepares. Preserve original tick/sequence joins and audit emitted edges for missing prepared evidence.

Run node scripts/bench/canonical-dispatch-drain.cjs with a fresh output; ETH_DISPATCH_DRAIN_OUT optionally chooses a repository-local directory. It is portable and isolates real Socket.IO binary framing around a controlled 300 ms task, checking identical payload bytes and identities across synchronous/yielding cases. It does not test MatchSession deadlines, game input latency or scanout. Run it separately from timed browser qualifications. Installed Engine.IO 6.6.6 drains binary attachments on a microtask; verify the mechanism again after dependency changes.

[December 4 early-dispatch results](../plans/ONLINE-LOCAL-PARITY.md#early-wire-dispatch-before-prediction--december-4-2026) accept all checked controls on Linux/native and pass startup/reconnect, but retain 6/8 terminal coverage on both and one native payload-version failure. Keep both visual gates and exact command-entry counters mandatory. The broader roster response matrix still needs repeating for this runtime change. Production unchanged.


## Completion wake and missed probe starts

After deferred prediction, GameClient requests a coalesced wake if retained NegotiationInputs or pending keyboard intent remains. The wake executes after pending prediction clears and reuses normal pacing/lifecycle checks. Test retained intent when InputManager itself is empty; verify pause, suspension and stop still block sampling. Do not issue commands from a completion callback directly.

The [December 4 Linux repeat](../plans/ONLINE-LOCAL-PARITY.md#completion-wake-linux-qualification--december-4-2026) passed all 607 checked controls, both visual gates and 15 startup/reconnect checks, but failed terminal coverage at 2/8. All six skipped starts emitted no probe edges. Trace the last forecast and pacing nextBefore/nextAfter alongside actual prepared samples. Do not report an empty emitted-edge list as a dropped key, or reduce expected coverage to reached probes. The next driver audit must use ordinary keyboard events and unchanged eligibility, never fabricated simulation ticks or retimed identities.


The [prepared-three Linux/native qualification](../plans/ONLINE-LOCAL-PARITY.md#prepared-terminal-probe-and-queued-slot-diagnosis--december-4-2026) starts all planned probes but retains one Linux queued-edge timing failure and one payload-version JAB failure per platform. A started probe is not a passed probe. Preserve command-entry and post-tick evidence through completion, plus nextBefore/nextAfter, wire/prepared timestamps and queues. Test authority-discovered contacts independently from damaging-hit/Shield revisions; never restore an expired reaction to fabricate frame proof.


## Admissible queued slots and live contact handoffs

Pass pending intent through canSample(now, pendingIntent) before polling, including already-captured NegotiationInputs when InputManager itself is empty. Timing wrappers must forward the flag. Retain only the next unissued slot while it is ahead of the model and within the existing six-to-eight tick lead range; stale clock, replay ceiling and ordinary rebase conditions still apply. Receipt feedback uses the actual issued lead. Never re-date a sent command to rescue an edge.

The contact wake scans at most 32 ticks and applies the original per-contact expiry. Track the last gameplay payload per identity, including hit/Shield/hit returns, rather than treating geometry movement as a new impact. Authority-triggered live contacts request an eligible draw before returning from the packet callback; suppress input polling during that synchronous presentation. Preparation uses the asynchronous path. The contact scheduler can borrow one early frame and must repay it; synchronous requests cannot bypass existing draw debt. Never revive a historical reaction or extend simulation hitlag.

Run the pilot, polling, negotiation and presentation-loop regressions; the final candidate has 114 focused cases. Keep all 44 Node boundary/version/retention entries, both visual gates, 36 workload checks and all eight actual accepted 3/2/1 sequences mandatory. Retain the first failed report rather than reducing the target or substituting generic recovery frames. See the [Linux/native handoff results](../plans/ONLINE-LOCAL-PARITY.md#queued-slot-and-live-contact-handoffs--december-4-2026). Broader roster response, seeds, frame cost, WAN and staging remain separate.


## Broader response and contact-cost capture

The native full response matrix uses the earlier local/online, seats 2/3/4, seeds 83/86, preupload, receipt/arrival-trace and full-strength server-owned upstream settings. Keep trace and CPU/task profiles off for response comparisons. The response presentation factory must forward requestContact(immediate) as well as request/stop. Run node --test scripts/bench/contact-draw-costs.test.mjs and node scripts/bench/roster-response-analysis.test.cjs for the observers and existing coverage analysis. Cost rows distinguish contact-request scheduling, actual presentation and renderer submission; these overlap and are not GPU elapsed time. Check contactDrawCostsDropped in every capture.

Use node --max-old-space-size=12288 scripts/bench/broader-response-analysis.cjs test-results-broader-2026-12-05 test-results-broader-2026-12-05/analysis.json to reproduce the dated combined analysis. It preserves original failures, finite-only latency distributions, exact matched cells, all retained edge receipts and separate diagnostic-rerun coverage. A completed cell on retry must not relabel the original matrix pass.

For future failure-state capture, invoke scripts/bench/roster-failure-diagnostic.cjs with a fresh ETH_RESPONSE_OUT and the same matrix variables. To isolate this timeout set ETH_RESPONSE_MODES=online, ETH_RESPONSE_SEATS=2, ETH_RESPONSE_SEEDS=83, ETH_RESPONSE_OFFSETS=6 and ETH_RESPONSE_LIMIT=1, retaining all delay/preupload/arrival settings. It records the exact in-memory error-capture transform and original hash; successful-path timing checks are unchanged. Failure statuses, partial views and receipts are saved only if the failure recurs. For two-player sustained combat, leave ETH_COMBAT_PAIRS unset or use its validated default 0,1;2,3: the shared validator requires four distinct indices although the two-player workload internally selects 0,1. Do not use the unsupported single-pair value.

[December 5 broader evidence](../plans/ONLINE-LOCAL-PARITY.md#broader-native-jitter-roster-response-and-contact-costs--december-5-2026) passes all three additional combat jobs but retains the original response timeout and a 20 ms p95 matched online/local response gap. Resolve and retest those before treating the broader release gate as clean. These loopback/high-end-GPU captures do not replace independent-machine WAN, controller or scanout signoff.

## Fresh-input headroom and draw scheduling

Adaptive quiet polling targets 6/6/7 future ticks for arrival reserve 6/7/8; known fresh or retained intent can use 7/7/8. Fixed-lead experiments stay at six. Sent identities, eight-future/twelve-late admission, 500 ms freshness and 60-tick replay bounds are unchanged.

requestInput() now uses regular bounded presentation cadence. It does not borrow an early frame. Ordinary input borrowing in the earlier candidate produced repayment gaps; retain that result as history, not current guidance. Live contact requests retain their existing early-contact allowance, synchronous authority ordering and input-poll suppression. Forward requestInput/requestContact through test factories. No faster gamepad polling is claimed.

Active canonical FighterRenderers opt into keepAtlasResident. retainFighterTextures leases the selected body pages and shared effects, deduplicates sources, reference-counts overlap and restores each source's prior autoGarbageCollect value on last release. Legacy/previews default off. Do not disable GC globally or pin the full roster cache. Installed ImageSource sets collection on after construction; verify installed behavior rather than relying on an options flag alone. Keep the real-collector and renderer-cleanup regressions. Preparation still awaits uploads and can recover missing GPU resources; residency does not replace Ready or context-loss recovery.

Final regressions include 157 focused native cases and 1,828 full Linux client cases. Keep 36 sustained workload checks, all eight actual terminal probes, both visual gates, original identity acceptance and convergence mandatory. Inspect textureResidency snapshots and initialization observation coverage; zero callbacks alone is not startup-upload proof. Check cost-observer drops. Keep uninstrumented qualification separate from profiling.

For source attribution, use canonical-upload-profile.cjs with the existing full-strength two-round four-player settings, ETH_RENDER_PROFILE=1 and a fresh nested ETH_MAIN_OUT under an existing repository-local parent. It records the exact in-memory profiler import substitution and source hash. The diagnostic-only observer records upload payload dimensions, source identity, natural unloads and initialization count without adding GPU synchronization. Profiled elapsed GL time is not GPU duration. Retain raw failures and both profiled/unprofiled manifests.

Reproduce retained evidence with node --max-old-space-size=12288 scripts/bench/cadence-residency-analysis.cjs after the referenced capture directories exist. cadence-cpu-analysis.cjs summarizes the separate native CPU/phase capture; its nested timers and samples are diagnostic hints. Analyzers were finalized after timed captures. The final response scope is nine rooms, not the full 36-room matrix.

The failure-only roster wrapper still records the active action, recent five seconds of actor frames, partial actions/arrival traces, receipts and server timing on the unchanged 3,000 ms precondition. Successful retries do not explain the original Loopy/Mrs. Tasselbottom timeout. See [cadence, residency and next CPU work](../plans/ONLINE-LOCAL-PARITY.md#presentation-cadence-and-atlas-residency--december-5-2026). Production remains unchanged. The checkpoint optimization and subsequent bounded hitlag-wake fix are documented below; broader final coverage and WAN/staging remain open.

## Checkpoint copy qualification

GameEngine clones the complete engine-data inventory once and appends already-detached FSM checkpoints. RollbackMatch.checkpointPlayersAt(tick) clones only players from an existing retained checkpoint for presentation reads. Keep checkpointAt detached and complete, keep every required retained tick, and preserve retired-history fallback semantics. Never return mutable engine or stored checkpoint graphs to save clone time.

After building the engine, run the portable model-only benchmark from the repository root with a fresh output path:

```powershell
pnpm --filter @smash/engine... build
$env:ETH_CP_OUT = 'test-results-checkpoint-cost/local.json'
node scripts/bench/checkpoint-cost.cjs
```

Linux uses the same ETH_CP_OUT environment variable and node command. Compare the 20 proof rows exactly between baseline and candidate before interpreting timings. They cover all 25 retained checkpoints, outputs and original inputs in each 24-tick replay. The benchmark does not exercise server admission, browser drawing, physical controllers or WAN. Keep browser CPU tracing separate from uninstrumented response and strict sustained-combat qualification.

The December 5 checkpoint candidate initially completed 7/8 Linux terminal sequences and its unchanged repeat passed 8/8. Preserve both reports. The later bounded hitlag-wake fix addresses the traced quiet-poll gap and passed 16/16 terminal sequences in two fresh Linux rooms. See [checkpoint measurements and original failure](../plans/ONLINE-LOCAL-PARITY.md#checkpoint-copy-and-replay-cost--december-5-2026) and the current fix below. Production remains unchanged.

## Frozen local input wakes

GameClient schedules the existing bounded next-slot timer for pending intent **or a local player with hitlag**. CanonicalClientPilot.hasFrozenLocalInput() is a detached, read-only demand query. After prepared prediction, inspect the completed model on the next microtask; do not bypass pendingPrediction from the completion callback. Timer callbacks re-enter normal inputTick/canSample with quiet pendingIntent=false, retaining all pacing, pause, suspension, freshness and replay guards. Coalesce timers, invalidate the loop generation on stop and cancel quiet wakes at thaw. Keep legacy/ordinary idle behavior unchanged. Do not issue a command directly from a wake or re-date it to fill a missed window.

Run the pilot/polling regressions and verify the quiet-boundary press/release/press case at exact entry 3/2/1. Keep the unmodified boundary driver/analyzer: all 36 workload checks, eight actual accepted terminal sequences per room, both visual gates and convergence remain mandatory. For an intermittent failure, use more than one fresh Linux room, preserving every failed capture. A missing opportunity remains a failure even if no issued edge was lost.

The current candidate passed eight native and 16 Linux terminal sequences in three full-strength rooms, plus 15 startup/pause/reconnect checks per platform. Builds, 163 focused native client cases, 1,834 full Linux client cases and the engine suite passed. [Trace, negative control and qualification](../plans/ONLINE-LOCAL-PARITY.md#frozen-input-boundary-sampling--december-5-2026) retain the original 38.9 ms poll gap. Broader size/seed coverage, independent-machine WAN and staging remain open; production is unchanged.

## Scalar FSM checkpoint headroom

FSMController.createCheckpoint returns freshly allocated wrappers/memory directly when every state memory value is scalar and symbol keys are absent. Retain every active/inactive state and field. Complex/unsupported data must use the full structuredClone fallback so aliases, cycles, symbol filtering and clone errors preserve existing behavior. Keep restore validation unchanged; a creation fallback does not authorize new restore schemas.

Run FSMController.checkpoint.test.ts plus the full engine suite after changing this path. Compare all 20 exact retained-history/input/output proof rows from the portable checkpoint benchmark before accepting timing improvements. Benchmark reports now include FSMController.ts in sourceHashes; preserve source snapshots when comparing older reports that omitted it. Keep profiled phase timing separate from uninstrumented browser qualification.

The current candidate passed builds, 163 focused native / 1,834 full Linux client cases, 1,314 engine cases plus one existing skip, all 24 strict terminal sequences in three rooms, both visual gates and convergence, and 15 startup/pause/reconnect checks per platform. Nine native response rooms measured a 25.4 ms maximum per-action presentation gap versus the prior 43.7 ms outlier. [Evidence and limitations](../plans/ONLINE-LOCAL-PARITY.md#fsm-checkpoint-copies-and-presentation-headroom--december-5-2026) preserve that original unprofiled window and the separate CPU traces. Broader size/seed coverage, independent-machine WAN and staging remain open. Production remains unchanged.

## Full-roster qualification and bounded capture

ETH_MAIN_CHARACTERS accepts exactly one supported fighter ID per ETH_MAIN_SEATS seat, comma-separated without spaces. Unset preserves the established Zane/Velvet/All-Rounder/Loopy order. Record requested IDs and verify actual model slot assignments; selecting all roster groups matters as much as rotating network seeds. Run node --test scripts/bench/canonical-main-roster.test.cjs scripts/bench/canonical-grab-station.test.cjs after building the engine.

Grab setup uses each shipped move's getActiveHitboxWorldPos, including legacy geometry scaling, relative to the holder's observed position. Do not assume authored offsetX equals world distance or use one close-range station for every fighter. The saved Hoagie/Swift negative control must still miss; its centered setup must connect in both facings. A missed setup remains a failed workload, not a reason to lower expected contacts, skip pummel/throws, retry an exact-boundary probe or extend a deadline. Three-player rounds use pairs 0/1 then 1/2.

Collect response in bounded mode/seed/room-size batches, using explicit ETH_RESPONSE_OFFSETS and fresh ETH_RESPONSE_OUT paths. Keep all raw per-room traces and the original FIFO/server-owned timing settings. The combined coverage analyzer must reject duplicates, missing fighter/action/facing/size/seed cells, original-input losses and ordering violations. A partial report is not a matrix pass. If resuming a large collector, hash its validated completed-case snapshot, import only those exact case names, and revalidate them with the remaining batches. Never stringify a fused raw report beyond Node's string-size limit.

Run native and Linux browser jobs serially. Keep response results separate from sustained workload results and diagnostic profiling; preserve original failures even after corrected-fixture qualification. The [December 5 expanded matrix](../plans/ONLINE-LOCAL-PARITY.md#expanded-roster-and-jitter-matrix--december-5-2026) tracks coverage, fixture history and remaining WAN/staging work. Production defaults stay unchanged.

Reproduce the complete dated aggregate from its retained raw directories:

```powershell
node --max-old-space-size=12288 scripts/bench/roster-jitter-analysis.cjs test-results-roster-jitter-2026-12-05
```

The analyzer validates the imported snapshot hash, exact room/cell union, original-input acceptance, ordering and full sustained targets. Its strict pass does not mean releaseReady: cadence flags and diagnostic failures remain separate. The original failed three-player workload is a negative control and must still fail. Preserve reports before reruns.

For software-rendered Linux, compare local and online completion cadence. CPU render submission can be short while Chromium Commit/GLES2::ReadPixels blocks the browser. Keep full task traces and distinguish profiled evidence from unprofiled qualification; do not attribute an old window solely from a later profile. The December 5 evidence retains 70.6 ms online presentation gaps, a 75 ms local completion gap and a profiled late release, alongside two clean unprofiled repeats. At that checkpoint GPU-backed Linux / independent-machine WAN and stress-case clock/headroom remained open. The arrival-floor qualification below resolves the sampled release defect; cadence and WAN remain open. No workload, visual target, identity or server deadline was relaxed.

## Pending input and arrival-floor preservation

For adaptive input, quiet polling targets max(6, reserve - 1), and fresh input targets max(7, reserve), within the existing six-to-eight range. A pending next unissued slot is retained only while ahead of the model and at or above that **current quiet floor**, not a constant six-tick floor. At reserve 8, keep a valid seven-ahead slot; rebase a decayed six-ahead slot to the normal eight-ahead fresh target before polling. Existing command identities, sequence-minus-tick offset, server admission, freshness/replay guards and fixed-lead experiments remain unchanged. Never re-date an issued packet to rescue it.

Run the baseline-failing release-floor regression in CanonicalClientPilot.test.ts and the pilot/reserve/receipt/retry, polling and negotiation suites. Then keep all eight actual terminal sequences per sustained room, both visual gates, complete workload counts, original-input acceptance and convergence mandatory. Preserve profiled failures and separate profile overhead from unprofiled response timing. The recorded seed-17 loss remains a negative control; the final profile analyzer must still reject it.

Reproduce the dated qualification from its retained raw directories:

```powershell
node scripts/bench/attack-release-profile-analysis.cjs test-results-attack-release-2026-12-05
node scripts/bench/attack-release-floor-analysis.cjs test-results-attack-release-2026-12-05
```

The full server suite serializes files by default because its production fixtures share build output. Keep the original parallel-build failure and the full replacement gate visible. The serial stage may differ only in the verified test-parallelism setting; all gameplay and assertion sources must match. A serial rerun cannot excuse a failed gameplay/visual gate or reduce coverage. See the [arrival-floor results](../plans/ONLINE-LOCAL-PARITY.md#pending-input-arrival-floor--december-5-2026). Production remains unchanged; software-compositor cadence and independent-machine WAN/staging remain separate release gates.

## Verified WSL GPU compositor runs

Browser benchmarks accept `ETH_BENCH_GRAPHICS=wsl-d3d12` as an explicit **test-only** launch mode. Default runs retain headless Chrome. The hardware mode requires `DISPLAY`, launches headed Chrome through ANGLE's EGL/OpenGL backend by default (or verified headless GPU with `ETH_BENCH_HEADLESS=1`), and records CDP GPU feature status plus a real WebGL2 renderer. It rejects SwiftShader, llvmpipe, softpipe, missing WebGL2, or disabled GPU compositing before running the workload. `nvidia-smi` alone is insufficient. Each response canvas must also report the hardware renderer in the saved result. These settings never configure the shipped application.

On this Windows Docker/WSL host, CUDA-only `--gpus all` exposed the RTX but omitted the graphics user-mode driver files. The working isolated container exposes `/dev/dxg` and mounts **both** `/usr/lib/wsl/lib` and `/usr/lib/wsl/drivers` read-only at their original paths. Use the existing cached qualification image; no host driver installation is needed. Verify those paths exist on the Docker daemon host first. Do not assume this setup is portable to a native Linux machine.

Start an isolated Xvfb display (for example `Xvfb :99 -screen 0 1280x720x24`) and set `DISPLAY=:99`. The benchmark helper selects `GALLIUM_DRIVER=d3d12`, `LIBGL_ALWAYS_SOFTWARE=1`, and the WSL library directory. The Mesa variable chooses the loader path; the **actual renderer**, not that variable's name, establishes whether execution is hardware-backed. Do not set `MESA_LOADER_DRIVER_OVERRIDE=d3d12`; that failed context initialization on the sampled image.

Run the same response, sustained-combat and negotiation commands used for normal qualification, with fresh output directories and the hardware mode added. Keep full-strength jitter, original input identities/deadlines, both visual gates, eight terminal sequences per sustained room, and checkpoint convergence unchanged. Preserve a source manifest and failed renderer probes. Compare profiled traces separately from unprofiled timing. GPU-backed Xvfb is still a virtual-display, same-machine test, not physical scanout or independent-machine WAN evidence.

The [December 9 qualification](../plans/ONLINE-LOCAL-PARITY.md#gpu-backed-linux-compositor-qualification) preserves GPU and software controls, source-phase proofs and strict results. Task traces now emit pre-match eth-bench-seat-N marks; use their renderer PIDs when correlating callback gaps instead of assigning another client's task to a seat. Readback removal does not itself close cadence signoff: the software control still has two latency alerts, and GPU local/online outliers remain. Reproduce the dated aggregate with `node --max-old-space-size=8192 scripts/bench/compositor-cadence-analysis.cjs test-results-compositor-2026-12-09`.

## Timer and browser-frame tracing

Use `ETH_RESPONSE_SCHEDULER=1`, `ETH_RESPONSE_TRACE=1` and `ETH_RESPONSE_TASK_TRACE=1` with the roster-response harness for **diagnostic** timer/rAF capture. Keep `ETH_RESPONSE_CPU_PROFILE=0` unless sampling CPU separately. Traces now start for local as well as online rooms and record monotonic navigation origins plus seat-to-renderer PID marks. The callback observer preserves native IDs, arguments, cancellation, receivers and exceptions; six Node regressions cover those semantics. A capture with dropped rows is incomplete. Analyze the capture directory with `node scripts/bench/frame-scheduling-analysis.cjs <phase-directory>`.

Timer requested delays are observations, not browser execution guarantees. Compare requested time, rAF timestamp, callback start/end, actual draws and same-PID Chromium tasks. Do not sum nested task durations or assign a different client's task to a seat. Keep instrumented captures separate from unprofiled response qualification (`ETH_RESPONSE_SCHEDULER=0`, trace/profile flags off).

The local response fixture now follows main.ts: every simulation snapshot updates artwork, while Pixi paints the latest pose once per ticker frame. Physics, input polling and per-tick snapshots remain unchanged. `ETH_RESPONSE_LOCAL_DRAW=snapshot` retains the previous draw-on-every-snapshot behavior as a labeled legacy control; it cannot qualify the corrected local pipeline. Three Node regressions verify catch-up updates, repeated draws without a new simulation tick, and teardown. Preserve the older local measurements; do not present new draw CPU costs as a like-for-like optimization because snapshot updates now occur outside the paint callback.

The explicit `ETH_BENCH_HEADLESS=1` GPU control retains the same hardware renderer proof and launch arguments; it changes no frame-rate cap, command identity, input lead or server deadline. Record the headless flag in every report. Windowed Chrome/Xvfb and headless GPU have different frame delivery on this host, so retain both controls and never claim a virtual-display result establishes physical scanout or independent-machine WAN behavior.

See the [December 9 scheduling findings and strict retest](../plans/ONLINE-LOCAL-PARITY.md#timer-and-browser-frame-scheduling). Reproduce the retained aggregate with `node --max-old-space-size=8192 scripts/bench/frame-scheduling-qualification.cjs test-results-frame-scheduling-2026-12-09`. The aggregate rejects legacy local drawing, instrumented qualification timing and GPU fallback. Paint cadence includes repeated latest-pose frames; evaluate model/pose advancement and physical scanout separately. The six windowed response alerts remain recorded.

The separate [Windows display and independent-machine procedure](NATIVE-DISPLAY-AND-WAN.md) documents the Windows evidence and what still requires real Linux hardware and a second network.
