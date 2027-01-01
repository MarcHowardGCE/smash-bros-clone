# Online local-parity diagnosis and implementation plan

## Live audit — November 30, 2026

**The current online architecture does not deliver local-like combat response.** The audit is complete; the replacement netcode implementation is open. Production runtime remains 1ac7448821e7cf5f14e9878c972f56182ea9dfdd. No buffer or gameplay changes were deployed during this audit.

Tested https://play.zandarecords.com using installed Chrome with NVIDIA RTX 5080 hardware rendering, 1280 × 720, no recording and no injected network delay. Tested local Dojo Free Practice, an online browser with a lightweight protocol partner, and real two-, three- and four-browser rooms with confirmed damage. All clients ran on one computer against the actual hosted backend. These are measured samples, not separate-household or worldwide signoff. [Captured evidence](../assets/reviews/live-online-root-cause-2026-11-30.json).

| Measurement | Result | Meaning |
| --- | --- | --- |
| Local isolated jump/jab response | 2–14 ms | Full local simulation responds immediately |
| Online isolated owner artwork | 4–15 ms | Startup art prediction works |
| Online authoritative action response | 182–215 ms | Gameplay still waits for the server |
| Two-browser opponent input to visible motion | 275–331 ms | Observer sees an older timeline |
| Confirmed hit receipt to effect presentation | 98–116 ms | Extra client-side hold after delivery |
| Guarded application round trip | Protocol partner median 106 ms; browser median 126 ms in isolated run | Includes application scheduling; not a pure wire ping |
| Hardware-rendered frame interval p95 | About 16.8 ms, including three/four clients | No sampled main-thread long tasks; not primarily a rendering stall here |
| Isolated online server-send interval p95 | 50.14 ms | Existing 20 Hz snapshot cadence |

Earlier headless-shell measurements used SwiftShader software rendering. They remain functional checks but must not be presented as representative GPU frame performance. The new tools record the actual renderer. First-snapshot clock anchor excess was approximately 1.5 ms in the two-browser baseline, so it did not explain the dominant delay in that room.

The three/four-player tests also confirmed hits without page errors and maintained about 16.8 ms p95 frame intervals. Generic attack scans during active fighting are excluded from causal latency conclusions: inputs can occur in recovery or hitstun, so the next attack is not necessarily their result. The isolated action measurements above avoid that ambiguity.

## Root causes verified against implementation

1. LocalMatch runs the complete match simulation. Online LocalPredictor predicts locomotion, while AttackPresentation supplies bounded artwork windup and stops before unconfirmed active frames. Hit detection, hitlag, damage, knockback, grabs and resources still require authoritative results. Artwork responsiveness is not combat responsiveness.
2. InterpolationBuffer uses a fixed 100 ms playback delay. Confirmed hit effects are drained against that delayed timeline. The measured 98–116 ms post-receipt hold matches this behavior.
3. The owner is predicted toward the present while opponents are displayed in the past. Attack contact and victim response therefore do not share a simulation time.
4. Full snapshots arrive at 20 Hz from the 60 Hz server. This adds scheduling wait, although sampled server intervals were stable. Raising bandwidth alone cannot remove the round trip.
5. Inputs carry the last received server tick rather than a canonical independent command tick. MatchSession consumes/folds queued input into simulation updates. Local pending-input replay is not a complete deterministic match history.
6. Public snapshots omit mutable engine state needed for exact restore: grab clocks/protection, ledge occupancy and approach/catch/trump state, input flick/buffer state, FSM internal state and event queues. Existing coarse state hashes do not prove full replay equivalence.

Relevant implementation: apps/client/src/network/{GameClient,LocalPredictor,AttackPresentation,InterpolationBuffer}.ts, apps/server/src/{MatchSession,GameEngine}.ts and apps/client/src/local/LocalMatch.ts.

## Private buffer experiment

In private browser sessions only, changed the playback delay from 100 to 60 ms. Confirmed-hit effect hold fell to 58–77 ms; opponent movement still took about 215–269 ms from input. Server and production assets were unchanged. This small experiment demonstrates a removable component, not a safe release or local parity. Validate jitter tolerance, contact synchronization and monotonic playback before any adaptive-buffer release.

## Finite implementation gates

These are implementation targets, not completed work. Preserve server authority throughout. Current AGENTS.md explicitly prohibits client speculative combat; update that architectural invariant together with an approved prediction implementation, distinguishing untrusted speculative state from authoritative results. Do not quietly bypass the existing rule.

1. **Exact checkpoints and replay.** Extract an environment-independent complete match simulation/checkpoint boundary. Serialize all mutable simulation and FSM state, including hidden maps and event identities; exclude socket credentials and transport state. Restore and replay known input histories to exact canonical hashes. Cover hits, hitlag, grabs, throws, shields, ledges, stocks and stage state.
2. **Canonical per-tick input protocol.** Version the protocol; separate command ticks from snapshot receipt and render polling. Maintain immutable per-player input history, clock mapping, bounded late/future validation and duplicate handling. Preserve press/release order, face/right-stick priority, charge release and short taps. Do not collapse distinct logical ticks into one command. Retain a compatible reconnect path.
3. **Full-match prediction and reconciliation.** Run the shared full match for all participants, predict missing remote inputs and replay from authoritative checkpoints when inputs differ. Bound history and replay cost. Retire overlapping partial predictors for the negotiated mode so one match has one gameplay timeline. Start with two participants, then validate three/four.
4. **Unified presentation and event reconciliation.** Give events stable identities; suppress duplicate audio, sparks, rumble and stock transitions during replay. Render predicted contact/hitlag coherently for both actors. Confirm room results and irreversible match outcomes from server authority. Handle grabs and paired poses together, and reconcile corrections without hiding invalid gameplay behind animation.
5. **Release gate.** Compare local and online action response on actual GPU browsers. Target owner action startup within two render frames of the local baseline without waiting for RTT. Verify exact known-input replay, all ten fighters/both facings, jab chains, charge owners, jumps, defensive inputs and paired actions. Test 2/3/4 participants, controlled delay/jitter/stalls, paused/live reconnect and confirmed leave. Set and record replay/correction budgets before rollout; require independent machines/connections and sustained Linux server runs. Network delay cannot be eliminated; measure prediction corrections separately from startup latency.

Parallel infrastructure check: measure actual service region and representative player routes before considering migration. The current region is not verified. [Render documents](https://render.com/docs/regions) that an existing service cannot change region in place. No infrastructure changes were made. [GGPO's primary documentation](https://github.com/pond3r/ggpo/blob/master/doc/README.md) explains the prediction/restore/replay architecture; its C++ peer-to-peer SDK is not a drop-in replacement for this authoritative TypeScript browser game.

## Reproducing the live audit

Install repository dependencies and Chrome. From the repository root:

~~~powershell
node scripts/bench/live-online-audit.cjs
$env:ETH_AUDIT_SEATS='2' # repeat with 3 and 4
node scripts/bench/live-room-audit.cjs
~~~

Outputs go to ignored test-results-live-* directories. ETH_AUDIT_OUTPUT_DIR overrides the destination. ETH_AUDIT_MODES=online skips the local baseline. ETH_AUDIT_CHANNEL defaults to chrome; bundled selects Playwright Chromium, whose GPU renderer must be checked before interpreting frame performance. Tools inject private read-only constructor references into the served bundle and record its SHA-256; they use ordinary gameplay inputs and do not change server physics. The 60 ms experiment is separate from these baseline tools. Guarded room:rejoin probes with an empty payload measure the already-in-room rejection round trip without mutating the room. Never treat them as network-only latency.

**Next actionable item:** bounded server-side handling of upstream late commands and confirmation rules, then event identity/deduplication and predicted rendering. Command/anchor relay now drives the opt-in browser shadow model; rendering and production rollout remain gated.


## Checkpoint foundation — November 30, 2026

Implemented detached structured-clone checkpoints in GameEngine and FSMController. The explicit engine inventory includes simulation state/tick, practice configuration, flick memory, pending hit/KO queues, grab timers/protection, tech buffers, ledge approach/catch/trump state, occupancy/cooldowns and all controller state-instance data. Restore reconstructs FSM instances and their active registry references without replaying enter hooks. Compatibility and registry checks run before live mutation. No socket, room credential or wall-clock transport data is included. These are trusted in-process checkpoints, not a validated network payload.

Nineteen focused tests passed: all ten fighters replay from a checkpoint with exact complete-state comparisons on every subsequent tick; two/three/four-player replay; stock loss; actual hit, shield-contact and grab-connection ticks; hidden nested timer/ledge/FSM data; detached snapshots; invalid configuration/registry rejection. An engine-field inventory test fails when a new own field is omitted from the checkpoint/config lists. No coarse position hash or rounded comparison is used. Synthetic hidden-state round trips are not claimed as gameplay-speed throw/ledge validation.

This adds APIs and tests only. The production transport, input scheduling, combat authority and presentation are unchanged. No latency improvement is claimed or deployed from this foundation. Remaining Gate 1 work: lossless wire encoding with full-state fingerprint, actual paired/ledge restore fixtures, and a shared browser-safe simulation boundary with cross-runtime replay evidence. Stable event identity and replay-side-effect deduplication remain in Gate 4.


## Lossless codec and sequence replay — November 30, 2026

Added packages/engine/src/checkpointCodec.ts: a versioned JSON graph format that round-trips plain objects, arrays, Maps, Sets, undefined, exact floating-point values including negative zero and non-finite values, cycles and shared references. Object/collection insertion order is preserved because simulation traversal order can affect outcomes. The exact fingerprint is the complete encoded representation, not a rounded position digest or short collision-prone hash. It is intended for replay diagnostics, not authentication or compact network delivery. The implementation has no Node/browser imports, clock reads or randomness.

The decoder bounds input characters, node count and token work, rejects invalid references/tags/duplicate object keys, defines prototype-named keys safely, and returns unknown. The encoder rejects unsupported classes, functions, symbols, accessors, hidden fields and sparse/decorated arrays or collections rather than silently losing them. **Format validation is not simulation-schema validation.** Do not feed arbitrary decoded client data into authoritative restore. Production transport integration, schema validation and protocol negotiation remain open.

Twelve codec tests cover losslessness, alias/cycle identity, insertion order, subpixel distinctions, malformed data, size limits and unsupported values. Ninety-two server gameplay fixtures restore from encoded checkpoints before every tested tick and compare exact complete fingerprints afterward: 80 grab/pummel/throw cases (ten fighters × two facings × four directions), ten catch/getup/drop cases (five options × two edges), and two ledge-trump ownership-transfer cases. Each paired case asserts an actual grab, pummel damage and throw release; each ledge case asserts the corresponding departure/ownership outcome. These are deterministic automated engine fixtures, not live visual or independent-connection signoff.

Fixture corrections during development: use each fighter's hurtbox radius for floor placement; allow the full 60-frame ledge-attack recovery; observe release rather than prohibiting a later valid regrab. The earlier fixture failures did not show original-versus-replayed state divergence. No gameplay timing or physics was changed to make the tests pass.

No production runtime, packet cadence, interpolation delay or combat authority changed. The next Gate 1 work is a shared full-match simulation boundary with browser/server replay evidence and an explicitly validated checkpoint schema. Canonical command history remains Gate 2.


## Shared simulation and validated browser replay — November 30, 2026

The full GameEngine implementation now lives in packages/engine/src/simulation/GameEngine.ts and is exported as @smash/engine/simulation. Its engine imports resolve within the same package. apps/server/src/GameEngine.ts and @smash/server/engine remain compatibility re-exports; existing server callers keep their API. LocalMatch now imports the shared entry directly. No gameplay algorithm, server scheduling, packet format or online prediction behavior was changed by extraction. Online combat remains server-authoritative.

Every restore now validates the complete checkpoint data shape before cloning or mutating live state. The checked-in schema is generated from createCheckpoint's inferred TypeScript return type (230 schema nodes), including optional PlayerState combat fields and nested maps. FSM instance memory is checked against each registry instance's scalar caches/configuration before any registry mutation. The encoded restore API takes text, decodes to unknown, validates, and then performs compatibility checks. Thirteen focused tests cover valid encoded restore and atomic rejection of malformed flags, optional fields, positions, nested grab clocks, ledge cooldowns, unknown fields, FSM caches and invalid ticks. Schema checks do not authenticate a sender or make client-authored state authoritative.

A simulation-only Vite bundle was run in installed Chrome 158.0.8127.37 against Node 24.13.0. Thirty cases (all ten fighters × two/three/four participants) replayed 180 scripted input ticks each from serialized checkpoints. All **5,400 per-tick full-state fingerprints matched exactly**. Browser-produced final checkpoints also restored back into Node exactly, with no browser page errors. [Cross-runtime evidence](../assets/reviews/simulation-cross-runtime-2026-11-30.json). These are actual browser JavaScript execution results, not jsdom, but they are not a gameplay-speed visual review or network-latency test. The separately recorded 92 serialized paired/ledge fixtures run in Node; cross-runtime paired/ledge choreography and Firefox/WebKit remain release coverage rather than claims of this matrix.

Reproduce after building workspace dependencies:

~~~powershell
node scripts/bench/generate-checkpoint-schema.cjs --check
node scripts/bench/simulation-cross-runtime.cjs
~~~

Regenerate the checked-in schema with node scripts/bench/generate-checkpoint-schema.cjs after intentional checkpoint/type changes, review the diff, then rerun validation/replay tests. The runner creates an isolated HTTP server on an OS-assigned loopback port and a private bundle under ignored test-results-simulation-replay. It does not use application ports or production rooms. Chrome is the default; ETH_AUDIT_CHANNEL=bundled selects Playwright Chromium. Browser versions and exact results are recorded. The bundle references already-built engine exports, so rebuild the engine after source changes.

Gate 1 foundation is complete for the current Node/Chrome matrix. Gate 2 starts with input sequence/tick ownership, immutable history and late/duplicate/future command rules; do not enable speculative combat before that protocol and event reconciliation are ready. No deployment or latency reduction is claimed from this increment.


## Actual room lifecycle pilot

Added an explicit createApp({canonicalInputPilot:true}) server-test opt-in. The production entry calls createApp() with its default options, so deployed matches retain the existing input path. CanonicalRoomPilot coordinates the real RoomManager, MatchSession and transport adapter. It pauses at a complete checkpoint, sends the lossless checkpoint to authenticated roster sockets, waits for every peer to acknowledge its epoch, then resumes canonical per-tick consumption. Predicted input never advances lastConfirmedSeq; legacy input queues are ignored while canonical input is selected.

Actual createApp WebSocket tests cover two/three/four-player room creation, character/stage preparation, countdown, checkpoint handoff and engine acknowledgement of canonical tick commands. Additional fixtures cover menu pause/resume with stale-epoch rejection; an invalid then valid RoomManager rejoin credential and fresh handshake; confirmed leave with the correct winner; and incomplete-negotiation timeout fallback with functional legacy pause/resume. Teardown removes canonical socket handlers and negotiation timers. These are actual local app-server protocol tests, not browser gameplay or deployed signoff.

The pilot deliberately returns to legacy mode if a late accepted command needs rollback. It emits rollback-required instead of silently losing a late attack or pretending a correction was applied. This guard remains until Gate 3 implements actual full-match replay. Negotiation timeout, roster change, match end and server shutdown also dispose the adapter. A disposed pilot forwards menu pause/resume to the legacy session.

Remaining integration: browser GameClient mode/capability negotiation, checkpoint adoption and safe fallback sequence ownership; delayed-input full-match reconciliation; bounded binary command packaging; mixed-version browser clients and release tests. Do not enable the pilot in the production entry before those are verified. The pause during pilot negotiation is a test handoff contract, not the intended final reconnect experience. No online latency reduction or deployment is claimed by these server-side tests.


## Actual browser client pilot

Added explicit GameClientOptions.canonicalInputPilot, off by default. CanonicalClientPilot validates and adopts the complete shared checkpoint, negotiates the current epoch, tracks stale asynchronous acknowledgements, correlates clock probes and stamps independent tick/sequence commands before movement/art prediction. Canonical inputs are MessagePack bytes. InputManager sequence high-water marks advance alongside canonical numbering so fallback does not restart the legacy counter. Leave, match end and fallback reset pilot state; disconnect suspends it for credentialed rejoin. The old presentation pipeline is retained here; this is not full-match prediction.

The ready handshake atomically prefills four neutral commands before server resume. This provisional four-tick startup lead prevents the first rAF input from racing an already running server; it is not final input-delay tuning or a local-parity claim. Each command is validated for epoch, owner, tick and sequence before initialization. Mode negotiation, checkpoint adoption and readiness must complete before ordinary canonical sampling. Mixed-capability rooms time out into legacy mode.

An actual Chrome two-context GameClient test passed four scenarios: native ArrowRight/rAF movement with advancing authoritative acknowledgements; menu pause/resume with a new epoch; credentialed reconnect with the same player and a fresh epoch; and a new room containing one legacy client that falls back and resumes legacy simulation. [Browser evidence](../assets/reviews/canonical-browser-pilot-2026-11-30.json). The harness uses the real GameClient, InputManager, Socket.IO and createApp on isolated local ports, with no synthetic input calls. It omits Pixi and menu rendering and adds no network latency. It therefore verifies browser protocol/control integration, not visual combat feel, internet behavior, or deployed signoff.

The browser trace caught a real integration bug: input packets were sent without ack callbacks, but the prototype server handler discarded packets without callbacks. Canonical input now processes fire-and-forget packets while hello/ready/probe still require acknowledgements. A dedicated real-WebSocket regression protects this path. Earlier harness-only failures involved serving Vite .mjs chunks and resolving the private trace decoder; those are not game failures.

Four client unit tests passed for validated adoption/startup, malformed checkpoint rejection, stale hello responses and fallback. The actual-room and transport fixtures were rerun after the wire changes. The browser harness now waits for the character-select event instead of assuming a short delay.

**Next:** Gate 3 full-match speculative simulation with bounded authoritative restore/replay and per-player command delivery, followed by Gate 4 event identity/deduplication. Keep the late-correction fallback guard and both production opt-ins disabled until delayed-input replay and rendering are verified. Browser 3–4-player protocol coverage, full UI/Pixi playback and independent-connection checks remain release work. No production deployment or online/local latency parity is claimed.

Final validation for browser integration: full client suite **1,578 passed**; full server suite **879 passed / 16 existing skips**. Workspace typechecking and documentation/whitespace checks passed. The event-driven two-Chrome harness was rerun after regression workloads finished: all four scenarios passed with zero page errors. These checks do not measure improved internet latency; both production opt-ins remain disabled.


## Gate 3 full-match replay core

Added isolated @smash/engine/rollback (RollbackMatch), using the complete shared GameEngine. It keeps a bounded number of full checkpoints, immutable canonical input history, and the original tick/age of each player's last actual command. Missing inputs use bounded held prediction with no repeated action edges. A batch of delayed commands marks the earliest dirty tick; reconciliation restores the checkpoint before it and resimulates to the previous head. Rendering/audio/socket callbacks are absent, so replay cannot directly dispatch external effects.

Authoritative anchors include the simulation checkpoint **and held-input history**; the ordinary game snapshot alone is insufficient. Anchors are scoped to the match epoch and require a monotonic authority revision. The simulation schema, roster and held-input records are validated before adoption. An older revision cannot overwrite newer authority, including at the same simulation tick. Over-budget corrections block advancement and request a fresh authoritative anchor instead of running an unbounded catch-up loop. A valid fresh anchor recovers the blocked model. Returned state is detached.

Twenty-nine focused cases cover delayed actual attacks and jumps across all ten fighters in both facings, reordered batches for two/three/four participants, authoritative percent correction, stale/foreign authority, budget exhaustion/recovery and checkpoint retention. The attack fixtures explicitly observe a missed hit in the speculative branch and then require an exact full-state fingerprint match with an independent authoritative engine after delayed input is supplied. These are Node engine fixtures; no browser renderer, network packet relay or local-like latency claim is implied.

Bounds currently limit checkpoint count and replay ticks, not measured execution milliseconds or total checkpoint bytes. Simulation event queues are preserved as state; their publishing/draining lifecycle and deduplication remain Gate 4. Active grabs/throws, ledge contests, defensive sequences, speculative KO/result reversals and cross-runtime rollback choreography need additional coverage before release. Bootstrap from an in-progress match must supply a complete authoritative anchor with held-input ages rather than assuming an ordinary snapshot is sufficient.

**Next:** relay per-player canonical commands and complete epoch/revision anchors through the opt-in transport, connect authoritative correction to the browser model, and verify delayed input before replacing render prediction. The server's rollback-required fallback remains active. Client prediction never authorizes match results; production defaults remain unchanged.


## Shadow browser command and authority relay

The server now relays only validated accepted canonical commands to authenticated room peers, including startup frames. Complete authoritative anchors include epoch, monotonic revision, simulation state and last-actual held-input ages. They are sent as bounded MessagePack graph packets (512 KiB maximum) on canonical:authority, targeting one anchor per six simulation ticks after a broadcast, plus initial/resync anchors. Graph serialization preserves Map/Set, undefined, signed zero and shared references without JSON state serialization in the wire path. Resync requests are authenticated/scoped and rate-limited per socket. Ordinary command packets retain the 4 KiB limit.

The opt-in browser runs RollbackMatch as a **shadow model**. It submits local inputs immediately, accepts relayed remote commands, performs bounded replay and applies validated authoritative anchors. Diagnostic comparisons use the cached prediction for the authoritative tick **before** applying the correction. They are exact full-state comparisons, not rounded hashes. The renderer, effects and gameplay UI still use the prior presentation path; shadow outputs cannot authorize results.

Pending presentation outputs have an explicit pilot policy: the model captures hit/KO outputs per tick and clears their queues before saving simulation checkpoints. Server anchors normalize those output queues in copies after normal broadcast processing. This prevents the server's external broadcast/drain cadence from appearing as a gameplay-state divergence. Per-tick output storage is bounded by retention and remains undispatched; event identity, correction/retraction and deduplication are still Gate 4. This does not suppress the existing authoritative effects path.

Optional undefined input fields are normalized to absence before storage so local and MessagePack-decoded commands have the same representation. Held-history maps are ordered by roster identity for deterministic fingerprints. These changes do not merge separate logical ticks or alter input edges.

### Delayed two-Chrome results

The actual GameClient harness passed five scenarios with command relay delayed **120 ms** and authority delivery delayed **200 ms**: native movement, keyboard-driven confirmed hit, pause/resume, credentialed reconnect, and mixed-capability fallback. At the confirmed-hit sample the client had performed **1,533 input replay ticks**, received **31 anchors**, and matched all **31 cached predicted states** with **zero mismatches/resyncs**. Both authoritative and shadow state reflected **3.78%** damage. The sample received 207,448 anchor bytes; this is a sample total, not a throughput benchmark. [Compact evidence](../assets/reviews/shadow-rollback-relay-2026-11-30.json).

Delays are private receive-listener fault injection, not measured WAN RTT or upstream input delay. Tests use actual Chrome, GameClient, keyboard/rAF and local Socket.IO/createApp; they omit Pixi/menu rendering. The baseline movement run also matched 16 of 16 anchors. No deployed performance or visual signoff is implied.

### Cross-runtime hit-angle discrepancy

The first delayed combat run found two exact-state mismatches confined to stored lastHitKnockbackAngle: Node and Chrome produced 0.5235987755982983 versus 0.5235987755982991 radians from the same hit. Stored launch-angle metadata now uses a shared 1e-12-radian grid, including hit, DI metadata and bounce write sites. Maximum grid error is 5e-13 radians; launch velocities, damage, hitstun and fingerprint precision are unchanged. The delayed combat rerun then matched all 31 anchors. This is a targeted observed determinism fix, not a claim that all platform transcendental math paths are verified. DI/LSI angles, complex collisions, other browser engines and hardware remain release coverage. The metadata rule is shared code but has not been deployed.

### Remaining work

The server still explicitly falls back when upstream late input needs authoritative rollback; the receive-delay test does not close that gate. Implement bounded late-input authority and settled-result rules before removing the guard. Then add Gate 4 event identity/deduplication and replace partial prediction in the opt-in renderer. Cover all fighters, 3–4 browser participants, grabs/throws/ledges/KO reversals, jitter/stalls, byte/CPU budgets and separate connections before production enablement. Both opt-ins remain disabled in the production entry points.


## Bounded late-input authority and predicted presentation — November 30, 2026

This update supersedes the shadow-only rendering and rollback-required fallback notes above. **Local opt-in pilot only; not deployed.** Server and browser production entry points still use their existing defaults.

The server now replays missing commands in an uncommitted tail. Its provisional late-input budget is 12 logical ticks (200 ms at 60 Hz), configurable within 0–30 ticks in the isolated authority class. A tick settles when all participants supplied actual commands or its deadline expires. Only settled snapshots, hit/KO outputs and match results are published. Post-deadline commands cannot rewrite committed results. Pause/reconnect rebases from the settled checkpoint and discards the uncommitted tail. This budget is an experimental policy, not an Ultimate rule or a release latency guarantee.

Twenty-two authority cases cover six-tick-late attacks across all ten fighters in both facings, exact convergence against independent simulation, once-only hit publication, a late jump cancelling a tentative KO, and a real KO settling exactly once with later rewrites rejected. Actual room tests verify late-input acceptance without falling back to legacy mode.

The negotiated browser now renders all fighters from one complete predicted simulation tick. It bypasses the old partial movement/attack predictors and 100 ms interpolation path in canonical mode. Authoritative anchors still correct and replay the model. Stocks, match phase and winner remain settled; room results come only from the server. A suspended pilot freezes its last predicted frame, and legacy fallback clears the old interpolation/effect backlog.

Hit effects use settled server per-tick packets. A bounded ledger validates epoch, tick, participants and finite hit data, rejects duplicate/older ticks and drains accepted effects once. Socket.IO ordered delivery is required; multiple hits within a tick remain distinct entries. No speculative hit audio, sparks or camera shake are emitted. Jump/landing/shield sounds and the KO presenter receive a separate settled player timeline. This is a conservative event policy: it does not provide speculative effect cancellation, and settled state edges can miss short sound cues between anchors. Gate 4 remains open for that refinement and full visual verification.

Validation: engine **1,229 passed / one existing skip**, client **1,583 passed**, server **902 passed / 16 existing skips**. Workspace typechecking passed. The server suite includes a production build. Initial validation exposed a test-only undefined assertion and a relay fixture whose hard-coded command tick had expired under the new deadline; both were corrected before the passing rerun.

Two installed-Chrome clients also passed movement, confirmed hit, pause/resume, credentialed reconnect and mixed-capability fallback with 120 ms upstream command delay, 120 ms remote-command relay delay and 200 ms anchor delay. These are selective packet delays, not a whole-connection WAN emulator. The harness captures actual GameClient render callbacks and verifies predicted geometry plus exactly one confirmed hit callback. It does not render Pixi assets or establish visual smoothness/local-response parity. See [pilot evidence](../assets/reviews/late-input-predicted-render-2026-11-30.json).

**Next:** measure native action-to-render latency against local play with GPU/Pixi rendering, then exercise predicted contact, grabs/throws and KO correction under jitter/stalls in 2/3/4-client rooms. Record replay milliseconds and correction magnitudes, refine sound event identity, and retain independent-machine/Linux soak checks before rollout. Do not enable production based on the isolated protocol harness alone.

Final render/effect routing changes passed workspace typechecking and nine focused ledger/pilot tests. The browser rerun initially missed a jab because its approach script stopped outside reliable reach; tightening the native-keyboard approach to a 40-unit model gap produced the final five-scenario pass, including predicted-render geometry and one hit callback. No forced fighter positions were used.


## Gameplay-speed Pixi review and jitter rooms — November 30, 2026

**Review completed; jitter release signoff failed. Production unchanged.** A separate fixture now drives the shipped Pixi FighterRenderer and production atlas artwork from actual LocalMatch or the opt-in GameClient, using native keyboard input at normal simulation speed. It draws a fixed Stage 1 layout and samples takeoff, rise and jab frames. This is broader than the earlier callback-only harness, but excludes the main camera, menu, audio and full HUD wiring. [Measurements and replay diagnostics](../assets/reviews/predicted-gameplay-review-2026-11-30.json).

The primary completed run used installed Chrome 158 on the RTX 5080. Six owner action samples per condition (three jumps, three attacks) gave these **key-event to Pixi render-submission** results. These are small exploratory samples; display scanout and physical input latency are not measured.

| Condition | Owner action p95 | Frame gap p95 | Largest sampled correction | Resyncs by seat at end |
| --- | --- | --- | --- | --- |
| LocalMatch baseline | 20.6 ms | 16.9 ms | 0 | not applicable |
| Two-player loopback pilot | 18.6 ms | 17.0 ms | 0 | 0 / 0 |
| Three-player ordered jitter | 61.0 ms | 109.0 ms | 168.1 world units | 23 / 0 / 0 |
| Four-player ordered jitter | 26.2 ms | 116.5 ms | 206.2 world units | 59 / 0 / 0 / 45 |

Two-player server-state observations followed the owner input by 52.9–81.6 ms while predicted startup was 3.2–18.6 ms. This demonstrates that the sampled owner rendering did not wait for confirmation; it does not establish complete combat parity. Under jitter, several actions lacked an observed authoritative state within 500 ms. The state-based observer can miss short states between broadcasts, so these are unconfirmed observations rather than proof that the network dropped a specific input. They prevent signoff until command-level confirmation is added.

The jitter fixture preserves ordering within each direction while applying a repeating 0/35/80/15/120/40 ms variation, an additional 90 ms every 43 packets, 30 ms input/remote-command base delay and 70 ms anchor base delay. Negotiation/control packets remain undelayed. It is a selective-packet fault test, not a WAN emulator. All participants accepted keyboard exercise and stayed in canonical mode, but remaining in that mode alone is not a smoothness pass.

No missing full-body artwork frames were recorded. The sampled [two-player rise](../assets/reviews/predicted-online-2-rise-2026-11-30.png) and [jab](../assets/reviews/predicted-online-2-jab-2026-11-30.png), and [four-player rise](../assets/reviews/predicted-online-4-rise-2026-11-30.png) and [jab](../assets/reviews/predicted-online-4-jab-2026-11-30.png), retain the expected artwork and sampled floor contacts. The four-player fixture begins with overlapping central spawn positions; it is not evidence that an actor is missing. Frame traces, rather than these stills, expose the uneven delivery and position corrections. Full video/main-scene visual signoff remains open.

A focused four-player repeat reproduced the failure after disabling the leftover legacy input predictor calls in canonical mode. Its owner frame gap p95 was 55.3 ms and largest correction 189 world units; two other seats finished with 52 and 68 resyncs. Diagnostic samples show a dirty command more than 60 ticks behind the speculative head (for example, head 479, dirty 419, confirmed 412). The bounded core correctly refuses that replay; the client then requests anchors repeatedly without reliably escaping the condition. Client input-clock pacing and over-budget recovery need a defined policy; increasing the replay budget alone is not a demonstrated remedy.

Harness setup initially omitted required room callbacks and collided with the native window.status property; those fixture errors were fixed before the completed run. Room cleanup now explicitly leaves rather than relying on disconnect grace. The private pilot records a bounded last-resync reason for diagnosis. No production option, server deadline or gameplay physics was changed.

**Next:** bound canonical client lead/drift against server time and implement a recovery path for over-budget replay without skipping or duplicating input edges. Add per-command accepted/settled observations, rerun the same jitter rooms and require no resync storm, then profile replay batching/cost. After that, review the main Pixi camera/effects integration, paired combat and independent-machine/Linux behavior before deployment.


## Tick pacing and bounded replay recovery — November 30, 2026

**The repeated 3–4-player jitter fixture now passes; production remains unchanged.** This supersedes the failed tick-drift signoff above, without closing the broader release gate. [Dated measurements and command coverage](../assets/reviews/canonical-pacing-recovery-2026-11-30.json).

The client now limits command submission to a provisional four-tick lead over the authenticated server-time estimate. Probe requests run every 250 ms while active; newer samples refresh the clock even when their RTT is slightly worse. Estimates stop extrapolating after 500 ms without a fresh observation. The pacing check runs **before** InputManager polling, so waiting does not consume keyboard edges. A stalled clock can advance only its unissued tick/sequence slots, preserving the negotiated sequence-minus-tick offset and never renumbering an already-issued command. Missing elapsed slots remain missing inputs under the existing server prediction policy; no attacks or other pressed edges are invented for them. No unissued slots needed advancement in the final normal-jitter runs.

Incoming peer commands are retained individually but their replay work is coalesced before simulation/rendering, rather than rerunning the same tail separately for every packet. This does not combine canonical inputs or repeat press/release edges. When the existing 60-tick replay budget is exceeded, the client can explicitly discard visible prediction at a validated authoritative anchor, retain its bounded command history, and resume within the normal budget. Epoch, roster, schema, revision and confirmed-tick checks still apply. Settled hit effects and outcomes remain server-authoritative and deduplicated; discarded prediction never publishes replay effects. The replay limit was not increased.

### Final repeated jitter measurements

Installed Chrome 158 on the RTX 5080, normal-speed shipped Pixi fighter artwork, native keyboard inputs and the same ordered jitter pattern were used. These are six owner action samples per condition, measured from key event to Pixi render submission.

| Condition | Owner action p95 | Frame gap p95 | Normal resyncs / hard recoveries | Accepted and settled jump/attack commands |
| --- | --- | --- | --- | --- |
| Local baseline | 14.8 ms | 17.0 ms | not applicable | not applicable |
| Three-player jitter | 15.6 ms | 22.1 ms | 0 / 0 on every seat | 10 / 10 across all seats |
| Four-player jitter | 24.1 ms | 24.2 ms | 0 / 0 on every seat | 12 / 12 across all seats |

No missing artwork frames or same-head position corrections were recorded in the measured owner response windows. This is not a sustained combat/no-correction guarantee. Every seat received over 100 authoritative anchors, so the result does not rely on an uncorrected local-only model. Command acceptance is observed through the authenticated server echo; settlement requires that echo plus an authoritative snapshot whose tick and confirmed sequence cover the command. Legacy diagnostic snapshots are not artificially delayed, so their settlement observation can arrive before the deliberately delayed command echo. The earlier state-only confirmation measurement remains included for comparison but is no longer the sole input-delivery check.

An additional four-player test held **11 anchor packets for up to 1.3 seconds**, while command relay and control probes continued. Exactly **one hard recovery** occurred. The owner advanced from tick 858 to 996 and then 1048 after the next attack; needsResync returned false and network resync requests remained zero. The unit suite separately verifies that discarded oversized prediction retains known commands, converges exactly after replay, and rejects invalid/stale recovery anchors.

Intermediate runs caught a mismatched pacing refresh/extrapolation timeout, which could pause submission, and a fault-injection listener-array mutation. Both were corrected. Runs affected by those defects are not used as passing evidence. The harness now copies listener arrays before replacement, delays each packet once while preserving callback order, records actual accepted/settled commands and explicitly leaves every seat during cleanup.

Validation: **1,233 engine tests passed / one existing skip; 1,587 client tests passed; 902 server tests passed / 16 existing skips**. The server suite includes the production build. Workspace typechecking passed. Tests include a keyboard press/release pair retained across a pacing wait, no legacy predictor calls in canonical mode, coalesced peer replay, periodic clock refresh, unissued-slot numbering and bounded recovery. The fixture remains on one Windows machine with a fixed stage; full main-scene camera/audio/HUD, sustained contact/paired actions, independent connections and Linux soak coverage remain open.

**Next:** review sustained predicted combat (hitlag, shield, grabs/throws and paired poses) under jitter, including correction magnitude, hit-effect timing and command confirmation. Then exercise the main scene and independent-machine/Linux release checks. Keep the pilot opt-in until those checks pass.


## Sustained combat and paired-pose jitter audit — November 30, 2026

**Coverage completed; presentation signoff failed. Production remains unchanged.** The clock/resync fix held during combat, but the earlier movement-only pass did not establish combat presentation parity. [Detailed results and a late-reaction frame example](../assets/reviews/canonical-combat-jitter-2026-11-30.json).

The actual GameClient/Pixi fixture ran approximately one minute of normal-speed keyboard combat in each of two rooms: Zane versus Velvet in a two-player room, then the same active pair in a four-player room with All-Rounder and Loopy parked as observers. Each fighter delivered three jabs, two attacks into a held shield, four grabs/pummels and all four throws. Zane held facing right; Velvet held facing left. These are two active fighters in both room sizes, not four simultaneous combatants or full-roster signoff. The existing ordered selective-packet jitter remained enabled: 30 ms input/remote-command base, 70 ms anchor base, 0/35/80/15/120/40 ms variation, and an extra 90 ms every 43 packets. Control and legacy diagnostic snapshots remained undelayed.

The fixture now supplies the main scene's grab-owner and throw-owner context and invokes the same confirmed startGrabReaction/startThrowRelease/flash hooks. This matters: the previous movement fixture did not exercise those event-driven animation hooks. Early automation could send a throw direction during pummel recovery; it now waits for the holder's actual return to GRAB_HOLDING and requires a throw state. Only the completed runs are evidence.

| Check | Two-player room | Four-player room |
| --- | --- | --- |
| Resyncs / hard recoveries | 0 on both clients | 0 on all four clients |
| Confirmed hit callbacks | 26 unique events, played once per client | 26 unique events, played once per client |
| Active-view frame-gap p95 | 21.1 ms | 26.0–26.1 ms |
| Same-tick position correction maximum | 52.7 world units | 65.7 world units across all views |
| Hit event delivery to callback p95 | 20.1–20.5 ms | 23.1–25.1 ms |
| First observed simulated hit to callback p95 | 336.3–337.5 ms | 270.6–433.5 ms |
| Callback arriving after victim returned to idle | All 8 throws in each viewport | All 8 throws in each viewport |

Event matching uses tick/ordinal identity and hit content, rather than collapsing repeated equal-damage hits. Across six browser perspectives, all 156 callbacks matched the 52 room-unique hit events without duplicates or unmatched callbacks. Both shield sequences kept the defender's percent unchanged and rendered shield impacts in the two active clients. All four throws were confirmed twice in each viewport, once per holder/facing. No full-body fallback frames or incoherent holder/victim simulation links were observed.

Hitlag checks found **440 adjacent-tick freeze samples** in the active views, with zero FSM-frame or selected-texture changes while freeze remained active. However, neither parked observer rendered a hitlag or shield-impact frame in the four-player run. Brief states could be fully replayed before the observer's current render head. The observers did render released throw clips; the missing observation is short contact/freeze and held throw-windup presentation, not missing artwork files.

The key presentation defect is confirmed-event timing. The main callback starts pummel/throw reactions at receipt time, even when the predicted release has finished. The stored example shows a victim already in IDLE/idle, switching to throw_victim for roughly 100 ms after the delayed callback, then returning to idle. All eight throw callbacks in every viewport arrived after the victim had returned to IDLE. Four-player paired callbacks also generally arrived after the holder's move had finished (15–16 of 16 paired callbacks per view). Callback dispatch itself is approximately one render interval; most separation from contact comes before delivery. The first-observed-hit metric can begin during remote-input replay and must not be presented as physical input latency. Audio and spark display latency were not measured.

Actual sprite grip-rail measurements were available for every sampled held pair. Ordinary holds and held throw windups remained within approximately **2.65 world units**. Pummel samples reached **15.03 units**, requiring a recoil/contact review; Pack 04 deliberately plants pummel recoil vertically, so this diagnostic alone is not proof of a bad grip drawing. [Right-facing hold](../assets/reviews/combat-jitter-2p-0-forward-hold-2026-11-30.png), [left-facing hold](../assets/reviews/combat-jitter-2p-1-forward-hold-2026-11-30.png), and [four-player release](../assets/reviews/combat-jitter-4p-1-up-release-2026-11-30.png) retain the shipped art. Corrections of 46–66 world units across some views remain visually material despite stable frame delivery and zero resyncs.

This pass adds audit instrumentation and documentation, with no new production game behavior. Installed Chrome 158 used the RTX 5080. Full traces/screenshots stay in ignored test-results-canonical-combat; compact dated evidence is linked above. Main camera, audio playback, complete HUD/sparks, independent connections, full-roster exchanges and a Linux soak remain open.

**Next:** drive reversible paired reactions from tick-indexed simulation/presentation cues and rebuild those cues after replay. Confirmed audio/effect callbacks must remain once-only and must not restart an expired pose. Define and test short remote-contact presentation and coordinated paired corrections without changing authoritative hitlag/hitstun or hiding invalid gameplay. Rerun this combat fixture before proceeding to main-scene and independent-machine/Linux release checks.


## Reversible paired-pose timing fix — November 30, 2026

**Paired-pose timing and expired-confirmation restart checks now pass in the local pilot. Nothing was deployed.** This fixes the specific stale reaction defect from the preceding combat audit; it does not close the broader presentation/release gate. [Rerun results and cue/frame checks](../assets/reviews/paired-pose-timing-2026-11-30.json).

Canonical render players now carry an explicit simulation-timeline marker and reversible paired cues. The cue projector combines a bounded 32-tick output window with settled event history, preferring confirmed events and ignoring speculative outputs already covered by authority. Contact facing and victim FSM age determine the reaction, including hitlag pauses. It rebuilds the active selection after replay, so removed/interrupted hits remove their cue and rollback can rewind the pose. Confirmed history preserves the age when older checkpoints are pruned. Pummel cues require the live holder/victim relationship; throw cues require HITSTUN and expire when that state ends. The holder's release drawing is pinned only on the actual two release ticks.

The renderer accepts this declarative age rather than starting age zero on event receipt. Canonical confirmed callbacks still deliver their existing once-only effects, but skip starting paired pose timers. The main scene and private fixture both use this guard and obtain the throw owner from the active cue. Default production, local/offline and legacy rendering retain their existing event-based path. Pose fields are render-only; simulation state, packet schema, physics, input timing, stocks and server authority were not changed.

The repeated native-keyboard fixture completed roughly **64 seconds** of two-client combat and **62 seconds** in the four-client room. Zane and Velvet each performed repeated jabs, shield blocks, grabs, pummels and all four throws; the extra clients observed. Setup now verifies facing instead of relying on a short tap and uses a tighter actual grab distance. Earlier attempts with a facing/range miss are not treated as valid coverage.

| Check | Two-client room | Four-client room |
| --- | --- | --- |
| Resyncs / hard recoveries | 0 across both seats | 0 across all four seats |
| Confirmed hit callbacks | 26 per seat; none duplicated/unmatched | 26 per seat; none duplicated/unmatched |
| Expired paired pose restarts | 0 | 0 |
| Idle frames showing throw/pummel victim reaction | 0 | 0 |
| Cue samples selecting the wrong drawing | 0 / 324 samples | 0 / 422 samples |
| Pummel victim cue with mismatched holder drawing | 0 / 140 samples | 0 / 139 samples |
| Frame-gap p95 | 21.1 ms | 25.4–25.7 ms |
| Largest same-head position correction | 60.9 world units | 66.0 world units |

Delayed callbacks still arrive after moves finish (8–9 paired callbacks per active two-client view; 14 per four-client view). They no longer restart the pose. All 26 effects still dispatch once per viewport. Cue/texture checks found no hitlag freeze violations, incoherent simulation pairs or missing full-body frames. The captured pummel cue always selected pummel_victim while the holder showed pummel. Unit tests cover age through freeze, predicted-to-confirmed handoff, pruned checkpoints, rollback/removal, settled interruption priority, expired idle reactions and fallback clearing.

Remaining findings are materially unchanged: contact corrections still approach 66 world units; neither parked observer rendered the short hitlag/shield-impact states; confirmed effect delivery remains separated from first-observed simulated contact by roughly 280–394 ms at p95 across views. This metric includes contacts discovered during replay and is not physical input latency. Pummel grip/recoil residuals still reach 15.03 world units and need their separate contact/recoil review. This pass does not claim to solve those issues or all-fighter/both-facing signoff.

Validation: **1,600 client tests passed**, including the existing throw-release contact cases, and the full local production build passed. Engine/server logic was not changed. The browser fixture and production entry points remain explicitly separate; the game entry does not enable canonicalInputPilot.

**Next:** define and test coordinated contact correction and short remote-state presentation, then review confirmed effect freshness/location and pummel recoil/grip alignment. Rerun combat before main-scene integration and independent-machine/Linux release checks. Do not extend authoritative hitlag or hitstun to hide a presentation gap.

## Shared presentation-delay experiment — December 1, 2026

**Rejected a fixed whole-match buffer as the contact-presentation solution. Production remains unchanged.** The private fixture now supports a bounded historical render experiment; every fighter is drawn from the same simulation tick, paired cues are projected at that tick, and stocks/results remain current committed authority. This is test instrumentation only. [Measured evidence](../assets/reviews/contact-policy-2026-12-01.json).

Installed Chrome on RTX 5080 ran three sequential four-client rooms with ordered synthetic packet jitter: Zane and Velvet active, All-Rounder and Loopy observing. Each included owner jump/attack, three jabs, two shield contacts, a pummel and forward throw.

| Whole-match delay | Initial owner jump / attack to render submission | Observer hitlag render observations | Observer shield-impact observations |
| --- | --- | --- | --- |
| 0 ticks | 4.4 / 13.0 ms | 0 / 0 | 0 / 0 |
| 4 ticks (~67 ms) | 67.0 / 72.7 ms | 2 / 3 | 0 / 0 |
| 8 ticks (~133 ms) | 172.8 / 140.9 ms | 7 / 0 | 2 / 4 |

All twelve clients completed without resyncs, expired paired-pose restarts, or browser errors. Each viewport received the same unique confirmed-event count within its room (7, 7, and 6 respectively). The eight-tick condition therefore did not reproduce identical contact coverage. No historical checkpoint fallback occurred at zero/four ticks; eight ticks recorded 3–4 fallbacks per client, including startup. Render frame-gap p95 stayed around 24–27 ms. Counts above are observed render frames, not distinct freeze ticks.

The buffered conditions sacrifice owner responsiveness and still fail to reliably expose brief remote contact states. Retain immediate rendering as the opt-in pilot default. Do not independently interpolate interacting fighters or extend authoritative hitlag to hide missing history. Raw correction telemetry still measures the model head; it cannot prove a reduction in displayed correction. Large corrections remain open. This small, variable-jitter experiment is a policy rejection, not visual or release signoff.

Validation: three GPU browser conditions completed; combat analysis regression checks passed. The experiment touches only private bench fixtures, so the prior product test/build results remain historical rather than a new full-suite claim.

**Next:** audit confirmed-effect freshness and contact coordinates against the shown timeline, then implement bounded coordinated contact presentation with direct same-tick visible-correction telemetry. Review pummel recoil/grip separately. Rerun full 2/4-client combat and actual main-scene rendering before independent-machine/Linux release checks. Keep production unchanged.

## Confirmed effect freshness and location — December 1, 2026

**Local pilot fix implemented; combat release gate remains open. Nothing deployed.** [Evidence and failed coverage results](../assets/reviews/effect-freshness-2026-12-01.json).

The confirmed ledger previously discarded contact ticks. Main-scene callbacks then flashed the defender at its current pose, shook the camera, and relocated throw sparks to a current hand socket even after the contact had finished. The ledger now carries client-only contact tick/age metadata. Canonical visual impacts older than a provisional **12 simulation ticks (200 ms)** are suppressed; confirmed audio callbacks remain once-only. Fresh canonical sparks retain server world coordinates, including throws, rather than being moved to a later socket. Expired events do not start hit flash, counter flash or camera shake. Legacy/local events retain existing behavior. No gameplay timings or authority changed. This budget is a presentation experiment, not an Ultimate rule or production release decision.

All **1,602 client tests** and the client production build passed. Boundary tests cover age 12 versus 13, future contacts, preserved coordinates and duplicate drains. The full browser audit did **not** pass: initial attempts missed a keyboard jab; the fixture now checks settled facing after a predicted turn. Final two- and four-client runs connected all six planned jabs but each emitted only **25 of 26 required confirmed hits**. Velvet's down throw was missing in two clients; Zane's up throw was missing in four clients. Predicted throw entry was observed, but it did not establish settled contact. Keep these failures open; do not loosen the coverage assertion.

Every viewport received its room's same 25 events once, with no unmatched callbacks, resyncs or expired paired restarts. All delivered impacts exceeded the provisional visual-age budget under this jitter profile, so the fix suppresses belated visuals rather than achieving timely contact feedback. Two-client ages ranged 16–22 ticks. Contact-to-current-feet distances reached roughly 58 world units; that is contextual movement, not a precise anatomical contact error. Main-scene sound/camera/sparks were compiled and inspected in code, not visually signed off. Concurrent regression/build work means these browser runs are correctness evidence only, not new performance measurements.

**Next priority:** trace both missing throws from native input through accepted command, replay, settled state and contact event. Make the harness wait for settled release/contact rather than predicted move entry; fix any underlying lost transition and rerun strict 26-event coverage in 2/4-client rooms. Then implement coordinated contact correction with direct same-tick visible-correction measurements and review pummel recoil/grip. Timely remote impacts and actual main-scene integration remain open before independent-machine/Linux release checks.

## Throw confirmation and input deadline trace — December 1, 2026

**Strict 26-contact coverage passes again in both two- and four-client jitter rooms. Production unchanged.** [Acknowledgement trace and results](../assets/reviews/throw-confirmation-2026-12-01.json).

The saved missing Velvet down-throw trace contains a native DOWN press at command tick 4046 (sequence 4047) and held samples through tick 4048. None appears in the accepted-command relay. Prediction showed DOWN_THROW before correcting back to GRAB_HOLDING; the settled snapshot advanced past those ticks without the throw. Old traces lacked negative acknowledgements, so the exact rejection reason for that historical case cannot be proven. New fixture acknowledgements directly show **too-old** rejections; a focused pre-fix diagnostic confirmed all four up/down throws while still encountering rejected neutral commands. This is intermittent deadline pressure, not evidence of a missing throw clip.

Previously the client tolerated sampling up to six ticks behind estimated server time. That spends half of the server's 12-tick late-input budget before transit. The local pilot now rebases **unissued** slots to its existing four-tick lead whenever the next sample is behind server time. Sent commands and sequence/tick identity remain immutable; the server deadline, authoritative rules and committed history are unchanged. A deterministic server regression reproduces rejection at server-minus-six after eight transit ticks versus acceptance at server-plus-four. The client clock test verifies preserved press/release edges and numbering across rebasing.

The combat harness records every input acknowledgement and now requires a confirmed contact matching owner and throw direction before advancing. It retains the strict total and per-move assertions. Both final rooms passed: all six jabs, shield checks, eight pummels and eight throws; **26 unique callbacks per viewport**, every throw twice, no unmatched callbacks, resyncs or expired pose restarts. Four-client rebasing counts were 9–13 slots; the two-client run rebased zero slots, so its pass cannot be attributed solely to this change.

Deadline loss remains open: two clients each recorded four rejected commands with no rejected press; four clients recorded 26–29 rejected commands per viewport, including **one LEFT positioning edge**. This policy reduces avoidable stale sampling but does not guarantee lossless controls outside the bounded delivery deadline. Observer hitlag remained absent; correction maxima reached roughly 69 world units and pummel grip residuals roughly 15. Passing contact coverage does not close presentation signoff.

Validation: 13 client pilot tests, 23 server authority tests, client typecheck and combat analysis checks passed. Prior 1,602-test/full client build evidence is historical; no new full-suite claim in this pass.

**Next:** measure remaining input deadline headroom and the rejected LEFT edge before selecting adaptive lead or other bounded delivery changes. Preserve strict settled-contact coverage. Then coordinated contact correction with direct same-tick visual measurements, pummel recoil/grip, main-scene and independent-machine/Linux release checks. Keep production disabled for the pilot.

## Maintained input transit reserve — December 1, 2026

**The local pilot now maintains a six-tick reserve after clock correlation. Production unchanged.** [Measured four/six-tick comparison and response results](../assets/reviews/input-headroom-2026-12-01.json).

The prior behind-clock repair allowed its four-tick reserve to decay toward zero. A maintained four-tick comparison improved that but still rejected **10 non-press commands** across two-/four-client rooms (the intermediate commentary estimate of 11 was incorrect). Actual injected queue tails reached **251–258 ms**. At flush, rejected commands were estimated 12–13 ticks old, at/beyond the unchanged 12-tick server cutoff. Sampling/flush ages use the correlated client clock, not an exact server arrival timestamp.

The pilot now rebases only **unissued** slots to estimated server tick plus six before polling, and paces at that same bounded lead. This adds transit headroom without re-dating sent commands, resubmitting old edges, widening the server deadline or delaying the owner's displayed input behind a presentation buffer. Four neutral startup frames remain unchanged; the six-tick policy applies once server time is correlated. The lead remains provisional: more speculative time can increase correction risk.

| Maintained reserve | Rejections, 2 clients | Rejections, 4 clients | Strict confirmed contact coverage |
| --- | --- | --- | --- |
| 4 ticks | 1 / 2 | 5 / 1 / 1 / 0 | 26 per viewport |
| 6 ticks | 0 / 0 | 0 / 0 / 0 / 0 | 26 per viewport |

The six-tick run acknowledged **23,777 commands with zero rejection**, including all directional/action presses. Estimated sampling lead was 5–6 ticks and maximum estimated age at flush was 10 ticks. All six viewports confirmed every throw twice and showed no unmatched callbacks, resyncs or expired paired restarts. These are single synthetic-jitter runs, not a guarantee for slower WANs or longer stalls. Observers still missed short hitlag; model corrections reached about **65 world units** and grip residuals about **15**. Those findings remain open.

Installed-Chrome GPU response checks then compared six native jump/attack samples per condition: keydown-to-render-submission p95 was **21.9 ms local**, **19.3 ms two-client loopback**, and **23.1 ms three-client jitter**. No frame of added owner display delay was evident in this small sample; this is not physical input-to-photon timing. The fixture's scoped releaseGatePassed flag does not constitute production approval. Camera/audio/HUD and actual WAN presentation remain outside it.

Validation: **14 client pilot tests**, strict 2/4-client combat, local/2/3-client action response and client typecheck passed. The new regression covers rebasing an already-ahead but under-reserved directional edge and preserving its sequence/tick identity. No full-suite/build rerun is claimed for this pacing-only pass.

**Next:** coordinated contact correction with direct same-tick displayed-correction telemetry; test interacting actors on one presentation timeline without adding a fixed whole-match delay. Review pummel recoil/grip separately, then main-scene and independent-machine/Linux checks. Extend deadline/lead tests for real network asymmetry and longer stalls before rollout. Production stays on its existing path.

## Direct displayed-correction audit — December 1, 2026

**Measurement milestone complete; correction reduction remains open. Product rendering and production unchanged.** [Same-tick actor and held-pair evidence](../assets/reviews/displayed-correction-2026-12-01.json).

Previous correction counters measured model-head reconciliation, which may never have been drawn. The private fixture now stores actual fighter-container positions after each render and compares them with revised history at that **same last-drawn tick** on the next render. It separately reports normal progression from revised history to the current state. Thus total next-frame displacement equals same-tick correction plus ordinary motion; movement is not mislabeled as reconciliation. Missing history is counted rather than treated as a zero correction.

| Room / viewport | Largest correction in whole fixture | Largest in contact-related FSM states | Largest held-pair relative correction |
| --- | --- | --- | --- |
| 2 / owner 0 | 52.0 | 43.3 | 17.5 |
| 2 / owner 1 | 58.8 | 47.3 | 18.0 |
| 4 / owner 0 | 63.9 | 47.6 | 20.7 |
| 4 / owner 1 | 77.5 | 24.6 | 19.0 |
| 4 / observer 2 | 77.9 | 47.6 | 20.7 |
| 4 / observer 3 | 84.5 | 52.5 | 20.7 |

Units are stage pixels/world units in this fixed 1:1 fixture, not physical display pixels. Whole-fixture maxima include keyboard staging between attacks. Contact-related state filtering includes ATTACK/AIR_ATTACK, HITSTUN, GRAB_HOLDING and SHIELD and does not prove an exact collision-frame correction. All views had zero unavailable-history samples and zero decomposition errors. Body artwork offsets/pose changes and the real camera remain separate measurements.

The correction is not consistently a common translation: held-pair relative spacing can change by 20.7 units, while throw-release actors also receive different corrections. A single shared offset cannot preserve both old spacing and the newly corrected contact geometry. Independent smoothing would temporarily tear the pair apart; a fixed shared presentation buffer was already rejected for owner latency. Retain atomic corrected snapshots for now rather than enabling unvalidated smoothing. This decision does **not** claim the jumps are acceptable or resolve contact presentation.

The new strict GPU runs retained **26 unique confirmed contacts per viewport**, every throw twice, with zero input rejections, resyncs, unmatched callbacks or expired paired restarts in both rooms. Tests for same-tick motion decomposition, missing history, common versus differential pair shifts and analysis aggregation passed. Only bench instrumentation/analysis changed in this pass; no new full product suite/build is claimed.

**Next:** isolate the late grab/throw transitions using the recorded actor corrections, and review pummel grip/recoil registration separately from authoritative root corrections. Test any contact-specific presentation candidate against same-tick error, relative pair geometry and owner latency before main-scene integration. Coordinated visual correction, observer short-contact visibility and independent-machine/Linux release checks remain open. Keep production unchanged.

## Pummel registration and late throw attribution — December 1, 2026

**Sloped grip-rail registration fixed locally; late-command root corrections remain open. Production unchanged.** [Before/after measurements and transition traces](../assets/reviews/pummel-registration-2026-12-01.json).

The shared artwork solver selected an interior Y along the victim's chest rail but always used the top socket's X. On a sloped chest/recoil pose those values describe different points. It now interpolates X along the same rail point. Throw midpoint behavior, vertical attachment policy, mirrored source handling and simulation positions are preserved. Pack 04's explicit grounded-pummel foot planting remains intact; moving the victim vertically to eliminate every grip residual would float the feet.

In the Zane/Velvet fixed-stage GPU fixture, ordinary hold socket separation dropped from **2.65 stage pixels to numerical zero** in every viewport. Pummel horizontal residual likewise became numerical zero. Remaining pummel vertical separation reached **14.77 pixels**, with victim foot-root Y consistently **500**. That residual is the retained planted-foot/recoil policy, not an input-age measurement. It still merits artistic review rather than being mislabeled a solved total contact error. Fixture coverage is Zane/Velvet in both holder roles, not all-roster visual signoff.

Late throw attribution is separate: the pre-fix trace records directional command receipt **13–20 ticks behind the receiving model head**, followed by batched-command replay and simultaneous corrected holder/victim transitions out of GRAB_HOLDING. Representative forward/back throws have 16–20-tick receipt age and nonzero root jumps on both actors. This demonstrates late input discovery rather than a missing throw drawing or an expired confirmation restarting a pose. Re-registering artwork cannot remove that root-history correction; no speculative smoothing or extra owner display delay was introduced.

Before and after strict two-/four-client runs passed **26 confirmed contacts per viewport**, all eight throws, once-only callbacks and paired restart checks. All **1,604 client tests**, including 27 focused contact/throw/paired tests, and client typecheck passed. The before/after jitter paths are not identical deterministic replays. Portions of the post-fix browser run overlapped the full regression suite: no performance comparison is claimed.

The stressed four-client post-fix run recorded **five rejected non-press commands**: four too-future and one too-old (about 259 ms injected queue). Two-client rejection count was zero. Keep the six-tick reserve's behavior under host stalls/load open; the earlier zero-rejection run was a scoped result, not a guarantee. No pressed edge was rejected in this run and strict contact coverage remained complete.

**Next:** make the private jitter fixture support independently varied command and authority delivery, then quantify how much of the late throw handoff comes from command-channel head-of-line waiting versus unavoidable upstream transit. Recheck six-tick clock bounds under host stalls before choosing transport/presentation changes. Preserve the grip fix and owner responsiveness. Main-scene camera/audio/visual review, all-roster paired coverage and independent-machine/Linux checks remain open before rollout.

## Command delivery isolation and stalled-clock bounds — December 1, 2026

**Queue isolation measured; no product transport or production change.** [Three-condition evidence](../assets/reviews/delivery-isolation-2026-12-01.json).

The private fixture now supports independently varied canonical command versus authority/event delivery. Three sequential two-client GPU conditions use the same upstream jitter model and four native-keyboard up/down throws with four pummels per condition. Shared delivery preserves cross-event order. Split delivery preserves each event stream's order but relaxes cross-event waiting as a counterfactual. Fast-command additionally removes only injected downstream command delay; authority/events and upstream remain jittered. Control probes/acknowledgements remain outside those injected delays.

| Condition | Command queue p95, views 0 / 1 | Remote throw receipt age, sampled range | Settled contacts per viewport |
| --- | --- | --- | --- |
| Shared ordered jitter | 190.4 / 190.7 ms | 13–16 ticks | 8 |
| Split synthetic queues | 169.6 / 178.9 ms | 13–19 ticks | 8 |
| Fast downstream commands | 0.2 / 0.2 ms | 6–9 ticks | 8 |

All six viewports received eight unique events without unmatched callbacks, expired paired restarts, rejected inputs or resyncs. These focused tests do not replace full 26-contact or four-client coverage. Only two remote throw presses per viewport were sampled, and variable encounter timing prevents a statistical or deterministic A/B claim. Fast-command produced no measured already-drawn GRAB_HOLDING-to-HITSTUN correction row; that means this detector did not observe that specific correction, not that all visual discontinuities disappeared. Whole-fixture correction maxima remained about 36 pixels.

**Decision:** do not introduce a separate production transport on this evidence. Shared queue waiting accounts for some injected delay, but merely splitting it did not consistently reduce throw age. Near-zero downstream command injection illustrates the latency budget; it is not an achievable WAN guarantee. Upstream transit/relay discovery still leaves 6–9 ticks of remote uncertainty. Real socket queue/serialization and main-scene cost need measurement before selecting transport changes.

The new deterministic server regression reproduces the host-stall bound: at server tick 100 a six-tick-ahead input is accepted, but a subsequent command at tick 112 is too-future if server time remains stalled. After authority advances to 108, the **original** command is accepted, then deduplicated. Settled history remains immutable. All **24 server authority tests passed**. This explains why an extrapolating client can encounter too-future rejections under host load even with a fixed lead; no server window was widened.

**Next:** implement a bounded, epoch-safe retry of original commands rejected specifically as too-future, then verify stalled-server recovery and ordinary edge/callback deduplication. Never re-date rejected commands, retry too-old inputs into new ticks, or resend unboundedly. Keep longer-stall fallback explicit. Then profile real command/anchor queue cost in the main scene and revisit contact presentation using that evidence. All-roster paired review, independent-machine/Linux/WAN checks and production rollout remain open.

## Bounded original-command future retry — December 1, 2026

**Implemented in the opt-in local pilot. Production unchanged.** [Policy, lifecycle tests and verified browser results](../assets/reviews/future-command-retry-2026-12-01.json).

Canonical input now requests an acknowledgement. Only an explicit ok:false/result:too-future schedules a retry: **50 ms spacing, at most three total attempts, 500 ms command lifetime, and 32 tracked commands**. Every attempt uses detached copies of the identical encoded command, preserving epoch, tick, sequence and all input edges. Too-old, invalid, duplicate, malformed and timed-out replies are never moved into a new tick or retried indefinitely. Overflow still sends the original without retry tracking and increments a diagnostic counter. Socket acknowledgements have a 500 ms timeout. Longer stalls can exhaust/expire this bounded mechanism; existing authoritative correction remains in control.

Pause, disconnect, epoch notifications, new checkpoint adoption, fallback and reset clear pending timers and invalidate old callbacks. Diagnostics expose pending/retried/exhausted/expired/untracked counts. A duplicate acknowledgement cannot schedule a second retry. No speculative hit effect is emitted by the retry queue.

The deterministic test uses the actual server authority and simulation: an up-throw command is rejected twice while authority time is stalled, accepted unchanged on its third attempt after catch-up, and produces exactly **one settled UP_THROW hit**. A later identical command is a duplicate. Client tests cover immutable bytes, attempt/queue/time limits, clear/callback races and the pilot's actual lifecycle wiring.

Validation: **1,614 client tests**, **25 server authority tests**, client typecheck and **five delayed two-browser lifecycle checks** passed. The final strict installed-Chrome two-/four-client jitter rooms passed all **26 unique contacts per viewport**, every throw twice, without resyncs, unmatched callbacks or expired paired restarts. Across the six viewports, **23,303 acknowledgements** had a valid result, with zero rejection, expiry, exhaustion or untracked overflow. These ordinary runs exercised no retries; do not present them as a forced browser-stall recovery test. Snapshot pending counts of 6–9 represent in-flight commands before room leave; lifecycle cleanup is covered separately.

An earlier browser attempt exposed a fixture issue: artificial delayed emit allowed Socket.IO timeout flags to leak into unrelated packets, making acknowledgement traces invalid. Both private delay wrappers now preserve per-packet flags, and the combat wrapper composes caller and diagnostic acknowledgements with their correct timeout signature. The invalid-ack attempt is excluded from evidence. Real product sends are immediate and never use these injection wrappers. A subsequent fixture syntax error was corrected before the final successful build/run.

**Next:** profile real command/anchor serialization, queueing and main-scene rendering with the acknowledged pilot; quantify additional acknowledgement traffic and rare retry cost, and exercise an actual timed server stall in two browsers. Preserve owner response and strict contact coverage. Observer short-contact presentation, late grab/throw root corrections, all-roster paired coverage and independent-machine/Linux/WAN release checks remain open. Do not enable production yet.

## Actual main-scene stall recovery and traffic profile — December 1, 2026

**Actual two-/four-client game-scene profiling and timed logical-stall checks passed. Production unchanged.** [Reports, exact native-input acknowledgements and limits](../assets/reviews/main-scene-stall-profile-2026-12-01.json) · [Two-player scene](../assets/reviews/main-scene-two-player-2026-12-01.png) · [Four-player scene](../assets/reviews/main-scene-four-player-2026-12-01.png).

A private Vite transform enables the pilot in the real main.ts scene and exposes its client for orchestration; no product entry point was edited. These runs exercise shipped fighter rendering, camera, HUD and audio routing rather than the fixed-stage bench renderer. Native jump and whiff-attack inputs run against real rooms. There were zero confirmed combat effects, so this is not hit-spark/KO/audio-output signoff or a substitute for paired combat coverage.

The timed stall skips nine logical ticks for approximately **150 ms** while the server event loop/sockets stay responsive. The forced two-client case additionally creates a roughly **450 ms probe-quiet window**, allowing extrapolated inputs to run ahead. A native Attack at **tick/sequence 356** was rejected at server ticks 344 and 345, then accepted unchanged at tick 348. The owner recorded 30 retry attempts across commands, zero exhaustion/expiry/untracked overflow, and zero pending work after settling. The four-client ordinary-probe stall also recovered (four owner retries, zero exhaustion and resyncs). This is a logical simulation stall, not a complete process freeze.

| Metric | Two clients | Four clients |
| --- | --- | --- |
| Frame-gap p95 across views | 16.8 ms | 16.8 ms |
| Client authority handling p95 | 3.9–4.3 ms | 8.5–8.8 ms |
| Server checkpoint publication p95 | 0.71 ms | 1.27 ms |
| Canonical checkpoint bytes per view | 361,593 | 656,605 |
| Raw game:state bytes per view | 338,899 | 653,255 |
| Canonical command bytes per view | 184,378 | 361,002 |
| Socket.IO ack bytes per view, approximate | 20,600–20,976 | about 19,500 |
| Sample duration | 7.57 s | 7.72 s |

Total received application payload was about **0.93 Mbps per client** in two-player and **1.73 Mbps** in four-player. Including measured ack messages and multiplying by seats gives approximate aggregate rates of **1.91 / 7.01 Mbps**; these exclude full transport framing and are not provider-egress measurements. Raw snapshot and canonical checkpoint traffic are comparable. Do not simply remove raw snapshots: audit their HUD, phase, KO and reconnect consumers first.

Publication timing combines encode/broadcast invocation; authority timing includes decode, validation, replay and diagnostic fingerprints. The observed near-doubling of client cost with roster size warrants phase-level profiling before a codec/transport rewrite. Despite stable idle/movement frame gaps, this short loopback workload does not establish combat performance under load. Four actors loaded; stationary actors can overlap at spawn, so screenshots alone are not all-roster readability signoff.

An initial ordinary-probe stall passed but did not force an Attack rejection. An intermediate forced run observed retries at the client but its authority-level hook could not see transport-level rejections, so the exact native-edge assertion failed. The final harness wraps server socket acknowledgements before handlers and proves that edge's unchanged recovery. Only the final validated forced report is used above. Driver startup now writes an explicit incomplete report and exits on bootstrap failure to avoid stale-pass evidence or orphan helper servers.

**Next:** profile checkpoint handling by phase and remove/gate diagnostic fingerprint work from normal pilot rendering if it is material, preserving validation checks. Audit raw snapshot consumers before consolidating settled UI/KO state with canonical authority. Rerun main-scene timing and strict combat after changes. Late-contact presentation, sustained actual-scene combat, all-roster paired review and independent-machine/Linux/WAN release checks remain open before deployment.

## Checkpoint phases and raw snapshot consumer audit — December 1, 2026

**Optional comparison diagnostics are now off by default in the local pilot. Mandatory validation remains enabled. Production unchanged.** [Phase comparison and combat evidence](../assets/reviews/checkpoint-phases-2026-12-01.json).

Every accepted anchor previously cloned its retained checkpoint and encoded both checkpoints solely to count predicted matches/mismatches. GameClient now exposes an explicit canonicalInputDiagnostics option for those comparisons; normal pilot use skips them. shadowStatus labels whether diagnostics are enabled, so zero comparison counters cannot be mistaken for proof of perfect prediction. The private main-scene harness enables phase timing through an observational hook. Hook errors cannot invalidate accepted authority or trigger a resync.

Four-player main-scene phase p95 measurements:

| Phase | Diagnostics on | Diagnostics off |
| --- | --- | --- |
| Wire msgpack decode | about 0.2 ms | about 0.2 ms |
| Graph decode | about 0.2 ms | about 0.2 ms |
| Diagnostic retained-checkpoint capture | about 0.2 ms | 0 ms |
| Core authority reconcile/restore/replay | 6.1–6.8 ms | 6.6–7.7 ms |
| Committed player clone | about 0.1 ms | about 0.1 ms |
| Diagnostic comparison | 0.8–1.0 ms | 0 ms |
| Whole authority handler | 7.0–8.0 ms | 6.9–7.9 ms |

The removed work is real, but overall improvement is modest in these short sequential runs because replay load/publication timing differed. Independent phase p95 values cannot be summed into total p95. No statistical speedup or bit-identical replay comparison is claimed. Restore/replay dominates; a codec rewrite is not yet justified by decode cost. Server validation, epoch/revision guards, graph bounds, replay-budget checks and hard-recovery validation were not disabled.

### Raw snapshot consumer inventory

| Path | Current behavior | Requirement before suppressing canonical-room game:state |
| --- | --- | --- |
| [GameClient snapshot handler](../../apps/client/src/network/GameClient.ts) | Updates sequence/tick baselines and interpolation-buffer latest cache before canonical early return. | Populate a detached settled cache and confirmed sequence/tick metadata from validated authority. Keep legacy/fallback raw behavior. |
| [Main scene live HUD/camera](../../apps/client/src/main.ts) | Uses canonical render state; KO and gameplay SFX use committed effectPlayers. | Preserve committed effect state, never authorize irreversible effects from prediction. Raw stream is not directly the live canonical HUD source. |
| Main result callback and result ticker | Read getLatestSnapshot for final KO handling and result artwork replay. | Deliver/cache final settled result before game:over, and verify cache lifetime through canonical fallback/disposal. |
| Latest/debug snapshot and browser checks | Read getLatestSnapshot for stage, phase, player state and diagnostics. | Point at the settled canonical cache while preserving offline/legacy contracts. |
| [Server final broadcast](../../apps/server/src/MatchSession.ts) and [room lifecycle](../../apps/server/src/createApp.ts) | Final raw broadcast precedes pilot disposal and game:over; canonical publication is normally interval-gated. | Test a final result within the six-tick publication interval, plus fallback clearing of the latest cache. Do not assume the last interval anchor contains the final KO. |
| Rejoin/pause/fallback | Identity/stage/phase also have separate room events; adopted checkpoints reset client caches/input clocks. | Exercise active and paused rejoin, epoch changes and canonical-to-legacy fallback after cache migration. |

**Raw snapshots remain enabled.** Consumer inventory is a migration prerequisite, not proof they can be dropped. The final broadcast/disposal/cache ordering is a specific regression risk to reproduce before consolidation; no new lifecycle defect is claimed fixed here.

Validation: **1,617 client tests** and the client production build passed. Tests verify diagnostic on/off capture counts, unchanged stale/wrong-epoch authority rejection and a throwing profiling hook. Strict two-/four-client combat passed all 26 confirmed contacts per viewport with paired restart/deduplication assertions intact. Main-scene diagnostic on/off runs both passed. Client tests/build overlapped combat correctness checks, so no new combat frame-performance claim is made.

**Next priority:** prototype a validated exact matching-anchor fast path in the pure rollback core, retaining epoch/revision/schema/held-input validation and rejecting reuse when pending dirty history makes it unsafe. Compare saved replay work against exact comparison cost and rerun convergence/contact/recovery checks. Separately migrate the settled result/KO/latest-snapshot cache and test final-event ordering before suppressing duplicate raw traffic. Actual-scene sustained combat, observer contact visibility and roster/WAN/Linux release checks remain open.

## Validated exact authority reuse — December 1, 2026

**Exact matching anchors now avoid unnecessary restore/replay in the opt-in pilot. Production unchanged.** [Correctness, full gate and main-scene measurements](../assets/reviews/authority-reuse-2026-12-01.json).

The pure rollback core still validates epoch/revision, output policy, complete engine checkpoint/schema/roster, held-input records and replay budget before considering reuse. It only compares a retained past anchor when no input history is dirty, the model is not blocked, and discarded-prediction recovery was not requested. Equality uses the full lossless checkpoint representation, including held-input history, not a short hash, rounded positions or percent tolerance.

On equality, the core advances confirmation/revision, prunes checkpoints older than the confirmed anchor, and retains the current deterministic head, current held ages, future checkpoints and per-tick outputs. No simulation tick is rerun and no effect is emitted. The accepted result carries reused:true with zero replayed ticks. Different state/held records, pending dirty inputs, missing history, blocked recovery or explicit discard follow the original restore path. Budget failure still requests resync even if an old retained state might match. The constructor has a benchmark opt-out; normal validated reuse is enabled. Client diagnostics count authorityReuses separately from optional prediction-comparison counters.

The added regression coverage spans all ten fighters in both facings, compares against forced replay, checks unchanged head/output history and future commands, and proves zero tickGame calls on reuse. Boundary tests cover dirty late attacks, held-history differences, a 1e-10 percent correction, invalid epoch/held records, budget failure, blocked recovery and explicit discard. All **55 focused rollback tests** pass.

Four-player actual main-scene observations, with optional comparison diagnostics off in both runs:

| Observation | Forced restore/replay | Validated reuse enabled |
| --- | --- | --- |
| Whole authority handler p95, across views | 7.2–7.7 ms | 6.4–6.9 ms |
| Reused-anchor core median | unavailable | 1.2–1.3 ms |
| Reused-anchor core p95 | unavailable | 1.5–1.9 ms |
| Frame-gap p95 | 16.8 ms | 16.8 ms |

The enabled host's cumulative status recorded **34 reused / 53 accepted authorities**. The profiled windows contained 28–34 reused anchors per view; dirty/changed cases still took the restore path. Exact comparison work is now inside core reconciliation because it can save replay, rather than being duplicated just for diagnostics. These short sequential runs have differing replay/publication histories, so they do not establish a statistical speedup or guarantee worst-case correction latency. No raw-snapshot bandwidth reduction is claimed.

Validation: the repaired **full workspace gate passed 3,888 tests with 17 existing skips**, including production build/entrypoint preservation; a fresh workspace build after cleanup also passed. Strict two-/four-client combat passed all **26 unique confirmed contacts per viewport**, every throw twice, with no unmatched callbacks, expired paired restarts or resyncs. Main-scene baseline/enabled runs passed their logical-stall checks. Combat ran alongside regression work and is correctness evidence, not a new frame-performance comparison.

The first workspace gate exposed an earlier retry integration test's static import of client source outside the server rootDir. The test now loads that cross-package source only at test runtime; production compiler scope was not widened. Four accidental JS/declaration compiler outputs beside the client TS source were removed after verifying they were untracked. Retry unit/authority integration tests passed against the source after cleanup, followed by the fresh build. The initial failed gate is preserved in local logs and is not counted as a pass.

**Next:** implement a validated settled canonical snapshot cache for latest/result/KO consumers, and guarantee a final committed anchor reaches clients before result/fallback disposal. Test stock loss, special KO, final KO, active/paused reconnect and canonical-to-legacy fallback ordering. Only then suppress duplicate raw game:state traffic for ready canonical clients, retaining legacy/fallback delivery. Sustained actual-scene combat, observer contact presentation, all-roster paired and independent-machine/Linux/WAN release checks remain open.

## Settled canonical cache and final result ordering — December 1, 2026

**Canonical latest/result consumers now have a detached settled cache; final publication/disposal ordering is repaired. Raw delivery and production remain unchanged.** [Tests, actual-scene result proof and lifecycle evidence](../assets/reviews/settled-snapshot-cache-2026-12-01.json).

The cache is populated from validated initial checkpoints and accepted authoritative anchors, never from predicted render players. It retains full player/stock/KO metadata, stage, ledges and confirmed sequence data; reconstruction timestamps are local receipt times rather than a network latency measurement. Hit-event arrays stay empty because once-only effects use the separate confirmed ledger. Both publication and reads detach their data. Canonical getLatestSnapshot selects this cache; ordinary legacy/fallback operation retains its raw snapshot contract. It is the active authoritative stream's latest state, not necessarily the newest tick from the parallel raw stream.

Closed disposal and game:over preserve only a settled result. Deliberate leave, new-match reset and new checkpoint adoption clear old state. Pause/disconnect can retain the last valid settled state until validated adoption replaces it. When a suspended/negotiating client cannot accept a final anchor, the retained final raw result is copied before fallback clears interpolation. This compatibility path is still required.

The server now publishes final result authority even when the last KO occurs inside the six-tick normal anchor interval. Forfeits were previously applied after pilot disposal, making a canonical final forfeit impossible. Trusted forfeit now runs before disposal; the final session checkpoint is published, followed by closed fallback and game:over. Non-final roster departures still transition remaining players to legacy. Final canonical publication requires a ready transport; raw final compatibility delivery remains intact for other lifecycle states.

Validation:

- **Full workspace: 3,895 passed, 17 existing skips**, including the production build/entrypoint test.
- Cache/pilot tests cover detached copies, speculative damage isolation, stock loss, Star/Screen KO metadata, stale/wrong-epoch rejection, final retention and explicit clearing. KO metadata tests do not sign off cinematic animation timing.
- Natural final KO inside the normal publication interval is covered with real simulation/authority and a publication fixture. Real sockets verify final forfeit ordering: result anchor, fallback, game:over.
- **Six delayed browser lifecycle checks passed**, including pause/resume, credentialed reconnect, final snapshot access after disposal and mixed-capability legacy fallback.
- The actual main scene recorded **one accepted canonical result authority**, then accessed result/winner metadata with **mode legacy and an empty raw interpolation cache**.
- Strict two-/four-client combat passed **26 unique confirmed contacts per viewport**, with paired restart, duplication and resync checks intact.

The delayed lifecycle harness's old fixed-wait movement assertion failed because it had previously read an undelayed raw snapshot while authority was delayed 200 ms. It now waits for validated canonical position/sequence advancement and does not treat disabled fingerprint counters as prediction proof. The main-scene publication timing wrapper was updated to forward the new final-checkpoint argument; the final proof above uses that corrected wrapper. Delayed control versus authority injection may cause lifecycle results to use the final raw compatibility path, so that test is not a claim that final raw delivery can be removed.

**Next:** suppress only routine match snapshots for fully ready canonical clients, retaining final-result raw packets, initial/sync snapshots, suspended/negotiating peers and legacy/fallback delivery. Test readiness transitions, non-final three-/four-player departures and result/reconnect ordering, then remeasure four-player traffic and strict combat. No bandwidth reduction is claimed in this cache-only pass. Sustained actual-scene combat, observer contact presentation, roster and independent-machine/Linux/WAN release checks remain open.

## Ready-room raw snapshot suppression — December 1, 2026

**The opt-in canonical pilot now skips routine raw snapshot serialization only when every roster member is ready in the current epoch. Production defaults remain unchanged.** [Measurements and regression evidence](../assets/reviews/canonical-raw-suppression-2026-12-01.json).

MatchSession still clears pending hit output and publishes canonical authority on the usual cadence when raw delivery is skipped. Final-result snapshots and explicit initial/rejoin/sync packets bypass suppression. Paused, negotiating, disposed and legacy rooms retain their compatibility paths. A non-final roster departure now sends an explicit raw handoff after fallback, so paused survivors do not wait for a simulation tick to refresh stock/state. This is whole-room readiness, not per-peer filtering. The diagnostic factory option canonicalRawSnapshots:true retains routine raw delivery for comparisons.

Four-player actual main-scene comparison, installed Chrome, optional checkpoint diagnostics off and exact authority reuse enabled:

| Observation per client | Retained raw baseline | Ready-room suppression |
| --- | --- | --- |
| Routine raw packets | 151 / 652,952 bytes | 0 / 0 bytes |
| Total application payload rate | 1.930 Mbps | 1.048 Mbps |
| Frame-gap p95 | 16.8 ms | 16.8 ms |
| Authority-handler p95 across views | 2.0–2.4 ms | 7.5–8.5 ms |

These are short sequential samples, not a controlled CPU speedup result. Anchor counts differed (67 versus 51), so the observed 45.7% total-rate reduction cannot all be attributed to suppression. Raw packets alone were 34.94% of baseline payload. Socket framing, network overhead and acknowledgements are excluded from this application payload rate. No WAN or processing-speed claim is made.

Validation: **3,902 workspace tests passed, 17 existing skips**, including production build/entrypoint preservation. Server tests cover ready/unready delivery, final results, legacy defaults, explicit sync and active three-/four-player departures plus paused three-player fallback. **Seven delayed browser lifecycle checks passed**, including paused forfeit and reconnect. The actual two-client scene passed final canonical-result/cache access with routine raw delivery suppressed. Its first attempt timed out at fighter-select startup while the full regression suite was running; the isolated rerun passed. Both attempts are retained in evidence.

Strict two-/four-client combat passed all **26 unique confirmed contacts per viewport**, all throws twice, no unmatched callbacks, paired restarts or resyncs. This is correctness coverage: presentationSignoffPassed remains false because the two four-player observer views recorded zero hitlag frames, although both combat participants recorded hitlag and every view recorded reaction frames. Combat ran alongside workspace tests and is not frame-performance evidence.

**Next:** investigate observer hitlag/contact presentation under jitter, then exercise sustained combat in the actual main scene. Complete roster-wide paired review and independent-machine/Linux/WAN release checks before enabling the production pilot. No deployment, push or commit was performed.

## Observer hitlag discovery audit — December 1, 2026

**The four-player observer gap is reproduced and now measured per contact; it is not fixed or signed off. Gameplay and production are unchanged.** [Dated jitter/loopback evidence](../assets/reviews/canonical-observer-hitlag-2026-12-01.json).

The private renderer fixture records the model head when it first discovers each historical hit, the two actors' hitlag at contact and discovery, and the matching rendered frame. The analyzer matches those samples to confirmed event tick/ordinal/signature. It distinguishes available-and-shown, available-but-missed, expired-before-discovery, zero-hitlag, unmeasured and unobserved contacts. Historical events can disappear when authoritative anchors replace speculative output; absence is unknown coverage, never proof that hitlag was rendered. Seven focused analyzer checks cover these boundaries, including unrelated actors' hitlag. The existing presentationSignoffPassed gate was retained.

| Mode / seat | Frames showing hitlag | Available shown / missed contacts | Expired contacts | Unknown contacts |
| --- | --- | --- | --- | --- |
| Jitter / 0 | 73 | 7 / 0 | 11 | 0 |
| Jitter / 1 | 71 | 8 / 0 | 10 | 0 |
| Jitter / 0 | 72 | 9 / 0 | 9 | 0 |
| Jitter / 1 | 69 | 9 / 0 | 9 | 0 |
| Jitter / 2 | 104 | 0 / 0 | 2 | 0 |
| Jitter / 3 | 104 | 0 / 0 | 2 | 0 |
| Loopback / 0 | 110 | 18 / 0 | 0 | 0 |
| Loopback / 1 | 111 | 18 / 0 | 0 | 0 |
| Loopback / 2 | 110 | 18 / 0 | 0 | 0 |
| Loopback / 3 | 110 | 18 / 0 | 0 | 0 |

Seats 0 and 1 fight; seats 2 and 3 observe. Under injected upstream and ordered downstream jitter, sampled observer jab contacts were discovered roughly 13–16 ticks after contact, with initial hitlag of 4–7 ticks and zero remaining at discovery. This explains those missed freezes: rollback reconstructs the old contact then catches up beyond its hitlag before rendering. Local prediction lets the attacker show its own contact immediately. Do not restart elapsed hitlag from a delayed confirmation; that would produce a new freeze on an already advanced reaction. No synthetic freeze or global presentation delay was added.

Both four-client runs passed strict correctness: 26 unique confirmed contacts on every viewport, two of each throw, no unmatched callbacks, no paired-pose restarts and no resyncs. All available sampled hitlag was rendered; the unknown samples prevent a claim of exhaustive contact visibility. The loopback control establishes whether observers can display timely contacts; its exact original presentation flag is retained in the evidence. These are fixed-stage native-input/Pixi checks, not full main-scene camera/HUD/audio or WAN signoff. Only benchmark instrumentation and documentation changed, so the previous 3,902-pass workspace gate was not rerun; both focused analyzer checks and the displayed-correction checks passed.

**Next:** measure command-to-contact arrival and correction timing during sustained actual main-scene combat, then evaluate bounded lead/transport changes against local response, convergence and two-/four-player jitter. Observer contact visibility remains an explicit open release gate. Roster-wide paired review and independent-machine/Linux/WAN verification also remain open.

## Sustained actual-scene contact audit — December 1, 2026

**Actual main-scene sustained combat correctness passed; impact presentation remains a release blocker. Production and gameplay are unchanged.** [Reports and retained fixture failures](../assets/reviews/canonical-main-combat-2026-12-01.json).

The private main.ts harness now optionally loads combat tracing and native-input exchanges. It uses the actual menus, fighter renderer, camera, HUD and hit-effect/audio callback wiring. Twelve connecting jabs alternate six per active fighter; four-player extras observe. Measurements reset after parking the extras, separating this workload from earlier jump/whiff/stall probes. The workload still includes native movement and platform descent to set up exchanges. No teleports or simulation edits position fighters. The diagnostic-only Vite transform exposes renderer roots to compare actually drawn positions against revised history at the same tick; normal motion is recorded separately. The transport injection applies ordered upstream/downstream jitter and preserves Socket.IO acknowledgement timeout flags.

| Observation | Four clients, injected jitter | Two clients, undelayed loopback |
| --- | --- | --- |
| Combat workload duration | 40.43 s | 35.88 s |
| Confirmed / dispatched contacts per view | 12 / 12 | 12 / 12 |
| Native Attack to render callback, all 12 samples | 9.4–41.5 ms | 5.4–31.1 ms |
| Confirmed contact age at dispatch | 19–32 ticks | 6–18 ticks |
| Contact visuals permitted per view | 0 / 12 | 7 / 12 |
| Hitlag contacts shown, combat participants | 6 own contacts each | 12 each |
| Hitlag contacts shown, observers | 0 each | no observers |
| Frame-gap p95, all views | 16.8 ms | 16.8 ms |
| Resyncs / missing-art frames | 0 / 0 | 0 / 0 |

All 12 contacts per view had measured discovery evidence; there were no available-but-missed hitlag samples. Each jitter participant showed its own six predicted contacts and discovered the other six after hitlag expired. Observers discovered all twelve after expiry. Even the loopback control suppresses five confirmed impact visuals per view under the existing provisional 12-tick budget. The retained callback still dispatches confirmation once, but no claim of audible quality is made. These results isolate timely local attack art from late contact confirmation; they do not establish offline-local parity or screen scanout latency.

Jitter same-tick correction maxima were 37.5–150 world units across views. The large vertical corrections came from the remote platform descent during setup, and large horizontal corrections also occurred during repositioning. Contact-state corrections reached 5.12 units. Loopback maxima were 2.38 units with zero contact-state corrections. These remain visible-quality concerns; neither the passing correctness flag nor 16.8 ms frame-gap p95 establishes seamless online play. No smoothing or synthetic late freeze was introduced.

Both runs retained the ordinary stall recovery check and zero routine raw packets. The two-client control also accepted a canonical final-result authority, retained the result cache after fallback and emptied raw interpolation. Initial fixture failures (bad dynamic module path and a response count including earlier whiff probes) are preserved; only corrected scoped runs are counted as passes. The room-start test now waits for join acknowledgement before readiness, avoiding the earlier startup race. Focused hitlag analyzer and displayed-correction checks passed. Product source was unchanged, so the previous 3,902-pass / 17-skip workspace gate was not repeated.

**Next:** prototype reversible predicted contact visuals with rollback-aware identity/lifetime and confirmed deduplication. Keep audio, damage, stocks, results and other irreversible effects authoritative. Test false predictions, corrected contact location, duplicate/late confirmation, pause/epoch reset and both full-scene room sizes before considering release. Also measure/reduce the large remote platform/movement corrections; do not hide them by relabeling ordinary motion as correction-free. Roster-wide paired and independent-machine/Linux/WAN verification remain open.

## Reversible impacts and bounded remote correction prototype — December 1, 2026

**Implemented and tested in the opt-in canonical pilot. Production defaults, gameplay authority and deployment are unchanged. Presentation release signoff remains open.** [Dated comparison, contact and regression evidence](../assets/reviews/predicted-impacts-remote-corrections-2026-12-01.json).

PredictedImpacts projects a silent spark list from rollback events, using epoch/tick/ordinal/attacker/defender/move identity. Spark coordinates can be revised and age always comes from simulation tick, so correction does not restart an effect. Removed speculative contacts disappear; authoritative checkpoint boundaries cannot preserve an old unconfirmed guess. Confirmed contacts can retain their remaining lifetime, but never restart after ten ticks. Bounded shown-identity tombstones suppress the matching confirmed visual while the confirmed ledger still dispatches the event once for authoritative audio. No predicted hit flash, camera shake, damage, stocks, results or rewards were added. Only consumers with the predicted-impact callback enable this path.

GameClient sends the current cue list to the real main-scene spark map; absent IDs are destroyed and corrected positions update existing sparks. Pause, adoption, epoch suspension and fallback clear the list. The ledger can optionally retain original ordinals for visual deduplication, including when its 256-contact queue truncates a partial packet. Ordinary ledger consumers retain the existing metadata shape. Tests cover false prediction removal, corrected position, age/expiry, duplicate/late confirmation, simultaneous ordinals, tombstone bounds, epoch/reset, once-only confirmation, partial-queue identity, local-state isolation and unsafe correction guards.

RemotePresentation reuses the conservative existing locomotion presentation rules on remote actors only. It compares revised history at the previously rendered tick, stores raw model state before projection, and decays small offsets with the existing 40 ms time constant. It clears offsets for contacts/grabs/hitlag/hitstun, stock/damage/floor changes, missing history and corrections over 64 world units. Physics, command replay and settled data are unchanged. Local input/pose prediction gains no presentation delay.

Actual full-scene results:

- Four clients under jitter: both combatants displayed their own **six predicted contact identities**, with zero cue/container coordinate mismatches. All four clients received and dispatched **12 confirmations each**. Observers still learned all contacts after the spark lifetime, so they showed no immediate cue. This is not a solution to late observer information.
- Two-client loopback: both views showed **all 12 cue identities**, received/dispatched **12 confirmations**, and created **zero additional confirmed impact visuals**. Final canonical result/cache access still passed. These checks exercise actual renderer/camera/HUD/effect wiring; they do not provide human audible or display-scanout signoff.
- Four-client remote-offset comparison: over 40.36 s with offsets disabled, remote actor correction steps over 16 units totaled **147** across views (27/22/51/47). Over 40.86 s with offsets enabled they totaled **18** (1/5/6/6). Steps over 32 units were **53 versus 7**. Remaining enabled maxima were **16.96/88.4/99.45/78 units**; unsafe/large platform corrections intentionally remain. These short sequential samples have differing exact command histories and do not establish a statistical or WAN improvement.
- The visible-step metric subtracts revised model motion from the actual change in drawn position. It does not confuse the remaining smoothing offset with a new rendered jump. Smoothing creates more small correction samples, so percentiles over selected nonzero samples would have incompatible denominators; the comparison above uses threshold counts and workload duration instead. Frame-gap p95 stayed **16.8 ms** in these samples.

Validation: the corrected full workspace run passed **3,910 tests with 17 existing skips**, including the production build/default-preservation gate. After the partial-queue ordinal fix, the **entire client suite passed 1,631 tests** and the production-entrypoint test/build passed again; unchanged engine/server package gates were not repeated. All **seven delayed lifecycle checks** passed. Strict two-/four-client paired combat passed **26 unique confirmed contacts per viewport**, all throws twice, no restarted reactions, incoherent pairs or resyncs. The paired fixture does not install the spark callback and retains its independent observer presentation gate as false. Correctness browser checks ran alongside tests and are not new performance observations.

The first workspace attempt failed on the new test fixture's widened string move ID; it now uses MoveId.JAB. One early live run was invalidated by editing a served module and triggering Vite reload. Neither is counted as successful evidence. No commit, push or deployment was performed.

**Next:** reduce late observer contact discovery and large remote platform/movement corrections through bounded input-lead/transport experiments, measuring false prediction, local response, same-tick corrections and convergence in both room sizes. Retain the silent/reversible effect boundary and authoritative audio/results. Independent-machine/Linux/WAN and roster-wide release checks remain open. Do not enable the production pilot yet.

## Bounded lead and delivery-lane experiments — December 1, 2026

**Eight actual-scene cases completed. Seven passed correctness and exact settled convergence; the four-player two-tick/shared-lane case failed. No product setting, production default or deployment was changed.** [Per-case observations and rejected input edges](../assets/reviews/canonical-lead-transport-2026-12-01.json).

The benchmark's private in-memory transform substitutes lead 2 or 4 for the current six-tick transit reserve, bounded to integer 2–6. Commands already issued retain their tick/sequence; no engine timing or late-input window is changed. The original product source remains at six ticks. In the split experiment, input commands, authorities and confirmed events have separate application-delay ordering lanes while preserving ordering inside each event type. The same base delays and downward jitter-pattern counter are retained. This is a counterfactual for avoiding authority-induced application queue delay, not a new physical transport: the actual game still uses one ordered WebSocket, and these numbers cannot be claimed as a deployed network improvement.

Every successful case includes the native platform drop from y=322 to y=472, twelve connecting jab contacts per view, no missing artwork or combat resyncs, and a complete checkpoint-fingerprint match from every client to the server at a common settled tick. For that final comparison the fixture temporarily holds logical ticking while sockets continue and publishes the stable settled anchor. This verifies convergence after exchanges; it does not demand equality between differently timed speculative heads. Under independently delayed authority/control delivery, the final two-player result may correctly use retained raw compatibility data. The undelayed final-canonical-anchor requirement remains intact.

| Players | Lead ticks | Delay lane | Correctness / convergence | Contact age ticks | Own Attack response ms | Too-old button edges | Remote steps >16 units | Largest remote step |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 6 | shared | pass / exact match | 16.0–27.0 | 1.9–12.5 | 0 | 2 | 78.0 |
| 4 | 6 | shared | pass / exact match | 21.0–32.0 | 2.8–19.3 | 0 | 16 | 99.4 |
| 2 | 2 | shared | pass / exact match | 15.0–22.0 | 5.7–32.4 | 1 | 4 | 78.0 |
| 4 | 2 | shared | FAILED / not reached | — | — | 1 | — | — |
| 2 | 2 | split | pass / exact match | 9.0–20.0 | 2.2–26.8 | 0 | 2 | 68.3 |
| 4 | 2 | split | pass / exact match | 10.0–29.0 | 4.1–38.7 | 0 | 13 | 88.4 |
| 2 | 4 | split | pass / exact match | 8.0–27.0 | 2.6–18.4 | 0 | 3 | 78.0 |
| 4 | 4 | split | pass / exact match | 11.0–29.0 | 3.3–29.1 | 0 | 11 | 150.0 |

Response ends at the renderer callback, not display scanout, and is compared with network baseline rather than an offline local-play capture. Threshold counts cover each roughly 35–45-second combat/setup workload; durations and individual samples are in evidence. Exact command timing and setup trajectories vary, so differences are observations rather than statistical speedups. Frame-gap p95 remained about 16.8 ms in successful cases.

**Decision: do not promote the two-tick lead.** The two-player shared-lane case rejected a directional edge as too old. The four-player shared-lane case rejected an Attack edge as too old and failed the contact-delivery assertion; exact convergence was not reached, so it is not counted as a pass. Twelve predicted percent increases alone cannot establish authoritative contact coverage. Split lanes passed those particular two-tick samples, but a downstream delivery change does not eliminate upstream late-input risk.

The four-tick split-lane compromise passed in both room sizes; this makes it a candidate for repeated testing, not a new default. The four-player observer median confirmation age was 25.5 ticks with six-tick/shared delivery, 17.5 with two-tick/split and 18 with four-tick/split. All observer immediate-cue counts remained zero. The four-tick/split worst remote step reached 150 units, versus 99.45 in the six-tick/shared sample; this does not establish a platform-correction improvement. Observer immediate contact visibility and the large remote platform steps remain unresolved. Lower confirmation age in some lanes is not equivalent to timely discovery of remote hits or elimination of unsafe correction snaps. The bounded remote presentation guards were retained throughout.

Validation: seven hitlag-analysis checks, displayed-correction checks and Node syntax checks passed. Only benchmark instrumentation and current documentation changed this pass; the previous full-workspace, final client/production, lifecycle and paired-combat gates are retained rather than rerun. The harness now waits for room joins, distinguishes delayed raw final compatibility, records rejected button edges and makes the common-tick convergence assertion explicit. Whole-fixture receipt and skipped-tick totals include the initial logical stall and final convergence barrier; they must not be interpreted as active-combat-only loss or initial-stall duration. One early unextended baseline did not satisfy the old canonical-final-only assertion under jitter; it is excluded from this matrix, and the documented raw final path is tested instead.

**Next:** repeat the four-tick candidate across jitter seeds and asymmetric uplinks with phase-scoped rejected-input and axis-specific platform-step measurements. Preserve six ticks until that evidence passes. Then evaluate a real transport/application scheduling change on independent machines; the diagnostic split lanes alone are not shippable proof. Keep observer visibility, large corrections, roster-wide paired review and Linux/WAN release checks open. No commit, push or deployment occurred.

## Seeded asymmetric input-uplink retest — December 1, 2026

**The fixed four-tick candidate is not reliable enough to promote. Production and the six-tick product default remain unchanged.** [Eight-case results, phase-scoped input evidence and excluded startup attempt](../assets/reviews/canonical-seeded-uplinks-2026-12-01.json).

The actual main-scene fixture retested four ticks with split diagnostic lanes at seeds 17 and 83. Each seed used two and four players, with either seat 0 or seat 1 at an 80 ms input-uplink base and every other seat at 20 ms. The retained jitter samples are 0/35/80/15/120/40 ms plus a bounded 90 ms periodic burst. A seeded hash chooses samples; the schedule is repeatable for a given packet order, not a promise of identical full-game timing. Downward command/authority/event lanes remain separate ordering queues in the diagnostic. Probes, acknowledgements and room control are not physically WAN-throttled. These are asymmetric input-queue stress tests, not independent-machine or physical-network signoff.

Every sampled command is tagged outside the wire with player/tick/sequence and the phase where it was sampled. Receipt accounting joins back to that tag, so a delayed release is assigned to movement or Attack rather than whichever phase happens to be running at acknowledgement time. Later acceptance of the same command marks a rejection attempt recovered. Unique unrecovered button transitions are separate from neutral/held rejection attempts. Active findings use platform, movement and attack phases; setup, settle and the final test barrier remain separate and are not counted as active button loss. The data retains those other phases for inspection.

The explicit drop starts at y=322 and ends at y=472. Per-view platform metrics isolate that phase and actor, reporting vertical and horizontal corrections independently after subtracting revised simulation motion from actual rendered movement. This avoids attributing later horizontal positioning to a platform drop. Local-actor rows do not count toward remote maxima.

| Trial | Combat coverage | Settled convergence | Unrecovered active button inputs | Own Attack response ms | Largest remote vertical platform step |
| --- | --- | --- | --- | --- | --- |
| 2p-s17-slow-host | pass | match | 0 | 4.6–33.5 | 150.0 |
| 2p-s17-slow-guest | pass | match | 0 | 2.8–12.5 | 78.0 |
| 4p-s17-slow-host | pass | match | 0 | 1.7–21.0 | 123.5 |
| 4p-s17-slow-guest | pass | match | 0 | 1.7–37.3 | 99.4 |
| 2p-s83-slow-host | pass | match | 2 | 1.4–30.3 | 111.1 |
| 2p-s83-slow-guest | pass | match | 2 | 2.3–14.9 | 78.0 |
| 4p-s83-slow-host | pass | match | 0 | 2.6–26.3 | 136.5 |
| 4p-s83-slow-guest | pass | match | 0 | 2.5–29.5 | 68.3 |

All **8/8** completed workloads passed twelve confirmed/dispatched contacts per view, response/art checks and combat resync checks. All **8/8** matched the server's complete settled checkpoint at the common-tick publication barrier. That does not establish faithful input delivery: **4 unique button transitions were unrecovered**. Seed 83 with a slower host lost a Right press/release pair during movement; seed 83 with a slower guest lost a Left press/release pair. Both two-player matches still connected all planned jabs and converged. This is why convergence and percent increases cannot serve as the input-loss gate.

Own Attack-to-render callback response ranged **1.4–37.3 ms across 96 samples**. This excludes display scanout and is not an offline-local parity claim. Remote vertical platform steps ranged **59.15–150.00 world units**, with large visible snaps persisting. Immediate observer contact visibility and safe large-correction presentation remain open. These short sequential samples do not establish statistical or WAN guarantees.

One four-player seed-17/slow-host attempt timed out in fighter-select startup before entering the network workload. It is retained as an excluded preflight failure; the unchanged scenario was rerun and completed. A separate initial instrumentation scope error was corrected before this matrix and is not counted as a network result. Failed-run handling now preserves combat measurements when a coverage assertion fails, and convergence remains distinct from coverage. Phase/axis analyzer checks, hitlag/displayed-correction checks and Node syntax checks passed. Only benchmark instrumentation and documentation changed; the prior client, production-default, lifecycle and paired-combat gates were not rerun.

**Decision:** retain the six-tick default and reject promotion of the fixed four-tick candidate on the current evidence. The existing six-tick setting has not been signed off for these physical-network conditions either.

**Next:** replay the rejected directional pulses against the current default using a transport-level test that also delays clock probes and acknowledgements. Use that evidence to design a bounded transit-aware reserve without re-dating issued commands or hiding rejection. Independently trace the pass-through drop's correction handoff before changing floor/contact safety rules. Keep large corrections, observer visibility, roster-wide, Linux and independent-machine/WAN release gates open. No commit, push or deployment occurred.

## Six-tick replay with delayed probes and acknowledgements — December 1, 2026

**Targeted direction replay passed at six ticks, but broader input loss and response stalls remain. Production and product defaults are unchanged.** [Authoritative edge outcomes, RTTs and the focused response window](../assets/reviews/canonical-six-tick-packet-replay-2026-12-01.json).

Four actual main-scene trials used seed 83, two/four players and a slow host/guest input base of 80 ms versus 20 ms for other seats. Lead stayed at the existing six ticks. This is not an isolated four-versus-six comparison: probe/ack delays and queue semantics also changed. Unlike the previous input-only injection, packet mode intercepts outgoing active canonical input/probe/resync packets after Socket.IO registers acknowledgement timers. Incoming canonical event packets and acknowledgement packets are delayed before their normal Socket.IO handlers. All use shared FIFO lanes; later ready timers cannot overtake an earlier packet. Input acknowledgement timeouts therefore include both injected directions rather than starting after the uplink queue or ending before the downlink queue. Bootstrap and unrelated room control still bypass injection; this is local Socket.IO packet-level testing, not physical WAN signoff.

Each trial replayed three short pulses matching the lost direction: Right on the slower host or Left on the slower guest. The press enters through the real keyboard InputManager; release is delivered immediately after the first sampled press so it appears in the next sampled command. No issued command is re-dated. These are fresh epoch/tick/sequence identities, not an unsafe byte-for-byte resend of a previous room. Of twelve pulses, **ten had the original one-tick spacing** and two had two-tick spacing after an unissued pacing slot was skipped. Actual gaps are preserved in evidence.

The replay gate requires three observed responses and direct server acceptance of all six press/release edges, including at least one exact one-tick pulse per case. The server diagnostic middleware also observes results for inputs with no client ack callback, without creating a wire acknowledgement for them. This avoids treating retry-bookkeeping overflow as missing server telemetry. Phase/axis unit checks include that path.

| Trial | Replay edges accepted | Exact settled convergence | Direction response ms | Attack response ms | Other unrecovered active edges |
| --- | --- | --- | --- | --- | --- |
| 2p-s83-slow-host | 6/6 | match | 10.4–13.6 | 1.5–19.8 | 1 |
| 2p-s83-slow-guest | 6/6 | match | 8.3–13.2 | 4.4–25.3 | 0 |
| 4p-s83-slow-host | 6/6 | match | 7.5–80.9 | 2.2–58.9 | 2 |
| 4p-s83-slow-guest | 6/6 | match | 1.7–11.4 | 1.5–140.0 | 0 |

All **24/24 targeted direction edges** were accepted, and all four cases passed twelve confirmed/dispatched contacts per view plus exact settled convergence. The broader workload still lost **three release edges**: Attack release in the two-player slow-host case, and Right release plus Attack release in the four-player slow-host case. These were actual too-old rejections attributed to active sample phases, not the final convergence barrier. Passing the targeted replay cannot serve as a general input-loss signoff.

Measured acknowledgement RTT was **132.6–503.4 ms** and successful probe RTT was **132.7–501.4 ms**. The qualified matrix recorded no acknowledgement whose callback was already removed before delivery, although wall RTT can slightly exceed the nominal 500 ms timeout before the event loop runs its timer. An earlier smoke sample did exercise that expired-callback observation; it is not counted in matrix outcomes. RTT expiry and authoritative rejection are different conditions.

Direction response ranged **1.7–80.9 ms**, and Attack response **1.5–140.0 ms**. The 140 ms Attack sample is preserved frame by frame: the local fighter remained IDLE, stateFrame 72, at model tick 1849 for roughly 117 ms after the key, then entered JAB at tick 1850 at 140 ms. Render callbacks continued. This is consistent with a sampling/pacing stall rather than missing attack artwork or normal attack recovery; clock target and canSample decisions were not separately captured, so the exact cause is not signed off. The 80.9 ms directional sample is also retained. No offline-local or display-scanout parity claim is made. Large platform steps and delayed observer contacts remain open.

Validation: FIFO delay ordering/cancellation/bounds, phase/axis/replay receipt checks, hitlag analysis, displayed-correction checks and Node syntax passed. Only benchmark instrumentation/documentation changed, so the prior product workspace/build gates were retained. The matrix preserves each attempt and never reruns a completed workload solely to obtain a pass. An initial stage-audio read crash and the test runner's TypeScript parameter-property issue were fixed/excluded before the qualified matrix. No commit, push or deployment occurred.

**Next:** capture sampling time, canSample wait reasons, clock target/probe changes and server receipt age around the 140 ms freeze and the lost release edges. Use those measurements to correct pacing/transit handling while preserving issued tick/sequence identity and server authority; do not mask the issue by blindly increasing buffers or the late-input window. Keep the independent platform-drop handoff and real-machine/Linux/WAN release gates open.


## Clock pacing and release delivery fix — December 1, 2026

**The corrected local two/four-player matrix passed with no lost active button edges. Production is unchanged and the canonical pilot remains off by default.** [Timing, receipt and rejected-experiment evidence](../assets/reviews/canonical-clock-pacing-fix-2026-12-01.json).

New traces record each input sample, issued lead, canSample decision/wait reason, model head and clock-probe adjustment. The instrumented original four-player run showed backward clock changes up to seven ticks. Replacing an estimate with each selected half-RTT midpoint treated asymmetric queue changes as actual server time changes. That put already-issued input slots ahead of the revised target, stopped sampling, and left pending Attack/release edges waiting while render callbacks continued. The exact earlier 140 ms sample was not reproduced with the new tracing; this reproduced mechanism matches its frozen model-head signature, rather than proving a complete trace of that historical event.

The clock now retains its extrapolated estimate while it remains within the probe's causal interval (reported server tick through that tick plus the full network RTT, allowing tick quantization). An inconsistent probe corrects only to the nearest interval bound. Valid probes refresh freshness; missing probes still stop extrapolation after 500 ms. Genuine server stalls still correct the clock. Issued command tick/sequence identities never change.

Clock-only trials improved Attack response but retained late input loss. A subsequent twelve-tick receipt-driven reserve was rejected: it sent commands beyond the existing eight-tick future allowance, and delayed rejection acknowledgements made retries too old. Those completed failures remain in the evidence; no server deadline was widened to make them pass.

The retained candidate starts at six ticks and learns a bounded reserve up to eight from first-attempt authenticated receipt metadata. Retry receipts cannot inflate the reserve. Only future unissued slots move. Button transitions get one identical-byte hedge after 50 ms if still unacknowledged; held-only commands do not. The hedge shares the existing three-attempt/500 ms lifetime with explicit too-future retries. Epoch reset cancels all pending work. Server duplicate handling prevents a second action. Existing twelve-tick late and eight-tick future limits remain unchanged.

| Final seed-83 shared packet-delay trial | Target edges accepted | Attack response ms | Direction response ms | Lost active edge attempts | Convergence |
| --- | --- | --- | --- | --- | --- |
| Two players, slow host | 6/6 | 4.3–12.6 | 11.6–14.4 | 0 | exact |
| Two players, slow guest | 6/6 | 3.3–17.1 | 11.0–17.4 | 0 | exact |
| Four players, slow host | 6/6 | 1.3–15.6 | 7.0–14.7 | 0 | exact |
| Four players, slow guest | 6/6 | 3.6–22.4 | 8.0–16.2 | 0 | exact |

Each room passed twelve confirmed/dispatched contacts per viewport, all six measured Attack responses per active fighter, zero missing artwork and zero resyncs. The largest backward clock change fell to two ticks; completed pacing waits peaked at 39.1 ms across the recorded workload. Counts include platform, replay, movement and attack phases, but exclude the deliberate initial logical stall, settling and outside-workload traffic. Acknowledgement expiry and neutral rejection attempts still occur; zero lost active edges is not a claim of zero rejected packets. These are single completed trials per profile using injected FIFO input/probe/ack delays, not a statistical comparison, physical WAN test or offline-local scanout equivalence. Receipt serverTick now uses the same logical-plus-one convention as clock probes.

Validation: the full workspace passed **3,926 tests with 17 existing skips**, including production-default preservation. The full build passed with asset packing skipped as documented. Seven delayed lifecycle checks passed. Two/four-client paired combat passed 26 unique dispatched hits per view with zero unmatched callbacks, pose restarts or idle reaction leakage; pairedPoseFixPassed is true. The separate presentationSignoffPassed remains false because observers still miss visible hitlag, so this does not close that gate. The forced 150 ms logical-stall test recovered the rejected native Attack using the same tick/sequence and passed canonical result-cache checks. FIFO/receipt/hitlag/combat analyzers, documentation links and whitespace checks passed. Raw attempts are retained locally under test-results-causal-clock/, test-results-clock-transit-fix/ (rejected), and test-results-clock-edge-hedge/ (retained). The compact evidence preserves both successful and failed cases.

**Next:** trace the remote pass-through platform-drop correction handoff (remaining visible vertical steps were 78–150 pixels in these trials) and improve it without relaxing floor/contact safety. Observer contact/hitlag visibility, broader seeds/roster, Linux and independent-machine/WAN release gates remain open. No commit, push or deployment occurred.


## Remote drop and observer contact recovery — December 2, 2026

**The local candidate replaces isolated remote snap-throughs with bounded historical catch-up and shows previously expired observer jab hitlag. Production remains unchanged; the canonical pilot is still off by default.** [Trace, per-view metrics and limits](../assets/reviews/remote-recovery-2026-12-02.json).

The retained pre-fix platform trace shows the remote fighter at y322/IDLE/grounded at model tick1171, then y472/IDLE/grounded at tick1173: a 150-pixel visible jump. The drop edge for tick1145 arrived when the model was already at1171. Replay correctly reconstructed the fall but immediately advanced past it. The existing offset projector deliberately rejected floor-state/large corrections, so the renderer received the already-landed state. Observer combat has the same causal shape: many contacts were discovered 13–26 ticks late, beyond their original hitlag. Restarting a hitlag timer on confirmation would incorrectly freeze an advanced reaction.

RemoteRecovery now selects actual retained simulation states for a newly discovered remote drop or unshown contact. It begins close to the last visible platform position or at the actual contact tick, then catches up at at most twice normal locomotion speed; recorded hitlag advances at normal simulation rate. The entire remote group shares that historical tick, including grab/throw context. It introduces no fixed whole-match buffer, new physics state or synthetic hitlag timer. Local input and local rendering stay at the live head. Local proximity (180 units), stock/KO changes, missing history, an already-displayed reaction, or delays beyond24 ticks retain/snap to the live timeline. These safety fallbacks are intentional and mean arbitrary nearby/very-late corrections are not solved.

Paired pose fields and reversible sparks use the selected actor timeline. Current committed stocks/results and once-only confirmed effects remain on their authority path. Confirmed spark metadata is retained for64 ticks to support the bounded catch-up, without extending its ten-tick visible lifetime. Lifecycle reset clears recovery history and pending presentation state. No model checkpoint is modified.

| Main-scene seed83 shared packet-delay trial | Largest visible remote drop step | Target edges accepted | Lost active edges | Largest Attack response | Convergence |
| --- | --- | --- | --- | --- | --- |
| Two players, slow host | 32.5 px | 6/6 | 0 | 16.5 ms | exact |
| Two players, slow guest | 28.8 px | 6/6 | 0 | 15.2 ms | exact |
| Four players, slow host | 25.4 px | 6/6 | 0 | 19.8 ms | exact |
| Four players, slow guest | 25.4 px | 6/6 | 0 | 15.1 ms | exact |

All rooms passed twelve confirmed/dispatched jab contacts per viewport, finite owner response, zero missing art and zero resyncs. Both observer seats showed all12 contacts from their actual recorded hitlag states in each four-player trial: **48/48 observer contact presentations** across the two profiles. Two-player late local/victim reactions remain on the live head and are not retroactively frozen. The main matrix used conservative jab eligibility; the subsequent paired pass covers the extension for held/throwing actors and the additional head-rewind safety guard.

The benchmark now records per-actor presentation ticks and classifies recovery-shown only when the matching actor displays positive hitlag at that contact's historical tick range. Underlying same-tick correction remains measurable (up to99.5 pixels in the final main matrix); the new visible-step metric measures actual successive rendered positions independently. We do not relabel historical catch-up as zero reconciliation. Temporary playback can still look accelerated. These are single local injected-jitter samples, not a statistical performance improvement or WAN/local equivalence guarantee. One transient stage1.mp3 EPERM aborted the initial slow-host preflight; its log is retained, its copied JSON is excluded, and one unchanged retry completed.

Validation: the full workspace passed **3,932 tests with 17 existing skips** and the full build passed. The focused shield-release correction then passed all **1,648 client tests** and the client build (3,933 effective checks combined with the unchanged workspace packages). Seven delayed lifecycle checks and forced-stall unchanged-command/result-cache recovery passed. Final two/four-client paired combat passed all26 unique dispatched contacts per viewport, with zero unmatched callbacks, pose restarts, idle reaction leakage or freeze violations; both pairedPoseFixPassed and the existing per-view presentationSignoffPassed are true. The broader fixture initially exposed a shield-drop eligibility gap, which was fixed and covered by a regression test before the final replay. Final per-contact observer evidence: observer2: 16 recovered, 2 expired, 0 unobserved; observer3: 16 recovered, 2 expired, 0 unobserved. Unobserved contacts remain unknown, rather than being counted as shown hitlag; absent history/output cannot safely manufacture a freeze. The per-view presentation gate is therefore a narrower pass than complete per-contact/WAN signoff. FIFO/receipt/combat checks, ten hitlag analyzer checks, documentation links and whitespace verification passed.

**Superseding audit:** the seven observer contacts above are accounted for by the [contact-identity and retention audit](#observer-contact-identity-and-retention-audit--december-2-2026): their zero-hitlag samples existed, but corrected release coordinates defeated the old evidence match. The dated measurements above are preserved. **Next:** address late local/victim contacts, expand seeds and close-contact cases, and inspect temporary catch-up tempo without restarting completed reactions. Keep independent-machine/WAN, Linux, roster-wide and audible-effects signoff open. No commit, push or deployment occurred.


## Observer contact identity and retention audit — December 2, 2026

**Closed the seven reported observer data gaps. They were audit-matching errors, not discarded contact history. Product source and production remain unchanged.** [Seven original records, corrected classifications, fresh jitter and pruning traces](../assets/reviews/observer-contact-retention-2026-12-02.json).

All seven contacts already had sampled hitlag [0,0] at their actual contact ticks. They were Zane/Velvet forward/back throws; the confirmed damage and knockback agreed with the samples, while release X positions changed by18.4–26.2 world units during correction. The old analyzer included world position in its lookup signature and kept only the first observation per contact. It therefore labelled the corrected contact unobserved despite the available data. Generic side-throw victim hitstop is zero in the current move data, consistent with these samples; no freeze should be manufactured for them.

The analyzer now joins epoch/tick/ordinal/attacker/defender/move identity, checks gameplay payload compatibility (damage and knockback), and reports geometry corrections separately. Fresh traces retain revised observation variants rather than letting the first sample hide later corrections. Incompatible gameplay payload revisions remain revised-payload-unmeasured; missing samples remain unobserved and absent checkpoint data remains unmeasured. The stricter two-actor array validation prevents empty arrays from passing as measured hitlag. Geometry correction is not a license to join another actor, epoch, ordinal or damage value.

The new private ContactRetentionProbe records checkpoint, output and matching-event availability before/after input replay, authority replacement, rendering and confirmed-event delivery. It retains immutable evidence across later pruning, tracks64 ticks, and caps rows at4,096. It reads the fixture model's maps without copying full checkpoint graphs. Event-slot identity is checked independently of slot occupancy. Probe/analyzer regressions cover actual eviction, preserved pre-eviction samples, foreign event slots/epochs, confirmation, duplicate suppression and bounded tracking. This changes benchmark evidence retention, not the gameplay rollback window.

Fresh two/four-client ordered selective-jitter rooms both passed all26 unique dispatched contacts per viewport, zero unmatched callbacks, zero pose restarts/idle reaction leakage, zero freeze violations, zero missing art and zero resyncs. Paired pose and existing per-view presentation gates passed.

| View | Checkpoint plus matching output captured | Shown positive hitlag | Zero initial hitlag | Expired local reaction | Unobserved |
| --- | --- | --- | --- | --- | --- |
| Two players, seat0 | 26/26 | 8 | 8 | 10 | 0 |
| Two players, seat1 | 25/26 | 8 | 8 | 9 | 1 |
| Four players, seat0 | 26/26 | 9 | 8 | 9 | 0 |
| Four players, seat1 | 26/26 | 9 | 8 | 9 | 0 |
| Four players, observer2 | 26/26 | 18 | 8 | 0 | 0 |
| Four players, observer3 | 26/26 | 18 | 8 | 0 | 0 |

Thus **52/52 observer contacts are accounted for: 36 visible recorded-hitlag presentations and16 zero-hitlag throws**, with no unknown or available-but-missed observer contacts. All captured checkpoints were subsequently pruned as accepted authority advanced; that is expected rollback-base retirement, not loss before observation. No tracked contact output was removed during the probe's64-tick observation window. The post-run slot-identity guard was unit-tested and the qualified traces contained zero mismatched occupied slots, so it does not change these counts.

A separate two-player local-victim jab at tick981 remains unobserved. At confirmation (head1000, confirmed base976), its checkpoint and output slot existed, but the output had no matching hit and the checkpoint actors had no current hitlag. Authority then advanced to983 and retired the older checkpoint. No matching contact was captured before that retirement. Current zero hitlag cannot establish its initial duration: this is an unrepresented confirmed local contact in the captured replay, not proof that widening retention would recover it. It belongs to the already-open local/victim contact-presentation policy; the exact speculative miss still needs tracing. The evidence preserves its two availability records and confirmed event.

Validation: 17 hitlag evidence regressions, retention probe/analysis regressions and existing combat analysis checks passed. The private Vite build and fresh installed-Chrome two/four-client paired runs passed. Only benchmark scripts and docs changed, so the previous product regression/build gates were retained rather than rerun. This fixture delays active input and canonical command/authority/event delivery in ordered application queues; probes and acknowledgement timing are not delayed like the separate main-scene packet-mode fixture. It excludes the main camera/HUD, physical WAN, statistical latency and exact local-play parity claims.

**Next:** trace the unrepresented confirmed local-victim hit and choose a safe local contact handoff without restarting elapsed reactions. Broader seeds, close-contact catch-up tempo, roster-wide, Linux and independent-machine/WAN release gates remain open. No commit, push or deployment occurred.


## Local contact handoff and FIFO qualification — December 2, 2026

**The local contact-handoff implementation is qualified in the defined local fixtures. Production remains unchanged and the canonical pilot is still off by default.** [Final evidence](../assets/reviews/local-contact-handoff-2026-12-02.json). The [initial two-pass candidate](../assets/reviews/local-contact-handoff-two-pass-2026-12-02.json) preserves completed failures rather than rerunning them for a pass.

Two distinct failure classes were found. The older paired fixture scheduled nominally ordered timers but allowed later ready callbacks to overtake earlier packets. A pre-fix diagnostic repeat contained1,795 such reversals. The original JAB981 trace also contains a newer event/authority delivered before an older command in the same time window, although the old trace lacks the payload mapping needed to prove which command caused that exact historical miss. The paired fixture now uses the same OrderedDelayQueue primitive as the actual main-scene packet fixture, records per-lane sequence IDs and fails on any ordering reversal. Earlier paired selective-jitter reports tested reordering as well as delay; they are not faithful ordered-WebSocket signoff. The separate main-scene packet-mode FIFO results are unaffected by this fixture correction.

A genuine adapter/core handoff can lose a contact even with correctly ordered packets: command delivery queues dirty input history, then an authority callback can retire that pre-anchor region before the next render reconciles it. A deterministic shield-contact fixture reproduces the missing historical event when authority overtakes the command. It also tests the correct-order, same-JavaScript-turn batch without an intermediate render/reconcile.

After complete authority validation, RollbackMatch now reconstructs pending pre-anchor inputs before retiring that region, only when the total work fits its existing replay budget. The retained implementation stops the observation pass at the incoming authority tick and runs future ticks once. Dirty-entry authorities still bypass exact-anchor reuse. Over-budget observation is skipped while valid authority can still recover the live head; no input is re-dated and no server deadline changes.

Initial contact hitlag is retained with the matching per-tick output for the existing120-tick output window, independently of retired rollback checkpoints. contactHitlagAt checks ordinal, actors, move, damage and knockback and returns a detached pair of values. eventsAt still exposes only hits/kos, so event wire payloads and checkpoint schema do not change. No old hitlag timer is restarted: the final authoritative/predicted head determines the displayed reaction and remaining action lockout. Tests compare the complete final checkpoint against explicit pending-input reconciliation.

The initial implementation replayed to the old head before restoring authority and replaying future ticks. It passed paired checks but both four-client main-scene profiles failed the strict gate with one resync per run. They accepted all active edges and converged, but are retained as failures. The combat traces lacked the earlier recovery reason. The prefix-only implementation removes duplicated future work, and diagnostics now retain resync/hard-recovery reasons, head/base/dirty ticks and phase across setup rather than erasing them at combat start. The exact cause of those two resyncs is not inferred from convergence or CPU cost alone.

Four new rollback regressions cover pending-contact preservation, identical final authority, a combined-work-budget fallback, validation before replay and detached/compatible/bounded contact timing. All59 focused rollback tests passed for the prefix implementation. The full workspace passed **3,937 tests with17 existing skips**, and the full build passed. FIFO queue, contact-order, retention, 17 hitlag, combat/network analysis and capture-boundary regressions passed. Seven delayed lifecycle checks and forced-stall unchanged-command/result-cache recovery passed.

FIFO paired two/four-client combat passed26 confirmed/dispatched contacts in each of six views: **156/156 contact records accounted for**, zero unknown/unmeasured contact timing, zero unmatched effects, pose restarts, idle reaction leakage, freeze violations or resyncs. No injected delivery overtakes occurred. Recorded pending-input handoff work peaked at31 ticks against the existing60-tick cap. Source checkpoints can retire while the matching output timing remains available. Local contacts discovered after their hitlag ended remain at the live head; this does not turn late feedback into a new gameplay freeze.

The actual main-scene packet-delay matrix used seed83, shared FIFO lanes including probes/acks, slow host/guest uplinks80 versus20ms and two/four players. Every first completed prefix trial passed12 contacts/view, all6 targeted direction edges, zero active edge loss, zero resyncs and exact settled convergence. Four primary trials accepted24/24 targeted edges. Frame-gap p95 stayed16.8ms. These are callback timings, not display scanout or a new offline-local parity proof.

| Trial | Attack response ms | Lost active edges | Settled convergence |
| --- | --- | --- | --- |
| 2p-slow-host | 2.0–14.4 | 0 | exact |
| 2p-slow-guest | 1.8–15.9 | 0 | exact |
| 4p-slow-host | 2.7–16.3 | 0 | exact |
| 4p-slow-guest | 2.8–16.5 | 0 | exact |

A separate four-client workload-boundary check passed the same contact/input/convergence gates; Attack response was4.9–32.2ms. The fixture now captures small end-of-workload statuses before exporting large traces, filters trace measurements to those timestamps, and reports export-time status/recovery separately. Its12.98s debug export paused execution enough to create1–3 hard recoveries per view after all workload status counters had shown zero hard recoveries/resyncs. This demonstrates measurement disturbance, not an observed pause in ordinary combat. Earlier post-export recovery counts cannot establish an active-play defect on their own. The original two-pass failed reports are retained; the exact cause of each old resync remains unproven because they lacked this boundary evidence. The prefix optimization is independently justified by its deterministic work count and unchanged final fingerprint.

**This closes the missing-contact representation and bounded authority-handoff implementation step for the covered cases.** Close-contact/temporary catch-up feel and late-local-feedback review remain presentation release work, along with the broader roster/platform/network gates below. Nothing was committed, pushed or deployed.

### Remaining networking release work

1. Diagnose and fix the retained150-unit remote catch-up abort at authority handoff, with explicit abort/source-availability telemetry. Then rerun the full roster matrix after the checkpoint-copy/GPU-preparation changes, retaining the original response tails. Continue qualifying charged/defensive release inputs, ledges and sustained paired combat under broader routes, including actual-main-scene three-player integration. The ten-fighter/both-facing2/3/4-player four-control response matrix is complete; required proximity snaps and expired reaction feedback remain explicit limits.
2. Run sustained Linux server and independent-machine/connection tests, including representative player routes, live/paused reconnect, stocks/KO/results and confirmed leave. Local loopback injection is not WAN signoff.
3. Finish clean CI/artifact packaging and coordinated client/server staging with explicit enable/rollback controls and monitoring, then a limited production pilot before wider enablement. Keep production unchanged until explicitly authorized.

## Remote catch-up tempo and safety review — December 2, 2026

**Local candidate retained for further testing; presentation signoff remains open. Production is unchanged.** [Evidence](../assets/reviews/recovery-polish-2026-12-02.json) · [Drop contact sheet](../assets/reviews/remote-tempo-strip-2026-12-02.webp).

RemoteRecovery now checks the historical position against the current local fighter as well as checking live-head proximity. Previously, a distant head could hide an unsafe nearby historical position. Catch-up locomotion runs at1.5× with position-only interpolation between adjacent compatible recorded states. Contact, floor/state changes, grab, damage, stock/respawn and hitlag remain discrete. A crossed positive-hitlag event stops the cursor so a one-tick contact is not skipped. Local input and simulation, server authority,24-tick lag cap,180-unit proximity cutoff and existing history windows are unchanged. RemotePresentation records integer source positions before fractional offsets are applied, avoiding false correction feedback.

Four new tests cover continuous motion, forbidden interpolation, historical proximity and skipped-contact prevention. All42 focused tests, all1,652 client tests and the client production build passed. Engine/server were unchanged in this pass; the previous full-workspace gate is retained separately.

The new offline replay uses cloned actual GameEngine drop history and shipped Zane sprites at fixed framing. Sixty frames per case are encoded for60Hz review; this is not a real-time network measurement. A true drop is asserted. The isolated far-drop maximum position step fell from25.35 in a2× discrete locomotion reference to20 units in the candidate. Inspection of the six-frame strip confirms continuous fall and floor placement. Close approach still invokes a live-state safety snap:98.15 candidate versus97.5 reference units. This is a documented limitation, not a visual pass. Original invalid setup attempts (aliased snapshots, then too-short DOWN hold) are excluded.

Fresh ordered-jitter paired2/4-client combat passed156/156 contact records across six views, with zero unmatched effects, reaction restarts, idle leakage, freeze violations, incoherent pairs or resyncs. The actual main-scene packet-delay trials (seed83, two-player slow host80/20ms; four-player slow guest20/80/20/20ms) passed12 contacts/view, all6 targeted edges per trial, no active lost edges, no active resyncs/hard recoveries and exact settled convergence. Attack callback response was2.7–16.1ms in2p and2.0–18.0ms in4p. The first2p attempt ended on a Vite stage1.mp3 EPERM before combat; its log is preserved and the file read and same trial succeeded on retry. Do not count that interrupted attempt as a product pass.

Live platform rendering is not uniformly improved: remote max steps were38.85 units in2p and20/20/38.85 in4p (local views17.55/13.5 respectively). The retained2p trace isolates the38.85 step: head488→490 and source478→481, with y433.15→472 and airborne→grounded. A two-tick head advance permits three historical ticks, crossing the landing boundary in one render. This is distinct from an unsafe-proximity abort; no recovery abort was recorded in these trials. Fraction-aware correction decomposition now separates interpolated source movement from offsets; actual rendered vertical-step measurements remain independent. Paired-fixture old correction decomposition is not claimed to be fraction-aware.

Expired local contacts remain at the live head rather than starting an elapsed hitlag timer; both actual main-scene trials retain six expired-before-discovery local contacts per active view and12 recovery-shown contacts per observer in4p, without unmeasured contact timing. Delayed lifecycle reset/reconnect checks are preserved in the evidence.

**Next:** add a deterministic two-tick-head landing regression and bound historical catch-up across that transition without displaying a grounded pose in midair or changing local control. Recheck the close-approach safety handoff and rerun the2/4-client drop probe before closing release-work item1. Full-roster/both-facing2/3/4-player coverage, wider jitter, Linux/WAN and controlled staging remain subsequent release gates. No commit, push or deployment.


## Catch-up landing boundary fix — December 2, 2026

**The skipped final-airborne landing sample is fixed and verified locally. Production remains unchanged.** [Dated evidence](../assets/reviews/landing-catchup-2026-12-02.json). This supersedes the landing-specific next step in the preceding tempo review; its original results remain historical evidence.

A new deterministic regression reproduces a two-tick model-head advance compressing three historical fall ticks into a grounded frame (expected source19, received20 before the fix). RemoteRecovery now scans the intended interval for an airborne-to-grounded locomotion transition. If an airborne tick remains before that boundary, it selects the final recorded airborne sample first; on the next advance it selects the recorded floor sample. Fractional positions are cleared at the boundary, so neither a grounded pose in midair nor a synthetic floor height is introduced. Contacts still use their recorded ticks, local input stays current and existing proximity/history/lag-budget abort rules take priority. Discarded acceleration is not carried as a later jump.

All43 focused presentation tests and all1,653 client tests passed, and the client TypeScript/production build passed. The regression also verifies unchanged live snapshot, zero recovery abort and eventual catch-up. No engine/server code changed; the earlier workspace gate is not represented as a new full-workspace run.

Fresh actual-main-scene ordered packet-delay trials passed in two and four clients, using seed83 and asymmetric80/20ms uplinks (slow host in2p, slow guest in4p), including probe/ack delays. Each remote view selected exactly the adjacent final-airborne tick before its grounded sample. The remote maximum rendered platform steps were18.85 units in2p and25.35/18.85/18.85 in4p, versus the preceding trials'38.85 in2p and20/20/38.85 in4p. These are single-run rendered-path measurements, not a matched latency distribution. Source continuity at landing is the deterministic acceptance criterion, independently of variable frame/head cadence.

Attack callback response was1.4–11.7ms in2p and2.2–19.6ms in4p. Both trials passed all6 targeted input edges,12 contacts/view, zero active lost edges, zero active resyncs/hard recoveries and exact settled checkpoint convergence. Fresh paired2/4-client jitter also passed156/156 contacts across six views, with zero unmatched effects, reaction restarts, idle leakage, freeze violations, incoherent pairs or resyncs. Heavy trace-export recovery stays separate from active-play counters.

**Next:** review the unchanged close-proximity safety snap and deliberately expired local feedback at gameplay speed before closing release-work item1. Then complete full-roster/both-facing2/3/4-player and broader-seed response coverage, Linux/independent-machine WAN testing, and coordinated staging/rollback gates. This local fix does not authorize production enablement. No commit, push or deployment.


## Close-proximity safety and expired local feedback — December 2, 2026

**Targeted review and safe transition fixes are complete for the covered fixtures. The required close-proximity snap remains a known visual limitation; production is unchanged.** [Evidence](../assets/reviews/contact-safety-feedback-2026-12-02.json) · [Close-approach frames](../assets/reviews/close-proximity-strip-2026-12-02.webp) · [Actual gameplay frames](../assets/reviews/expired-local-feedback-strip-2026-12-02.webp). This supersedes the preceding dated next-step note for this targeted review, without claiming complete visual or WAN parity.

A recovery abort correctly selects the current interaction timeline, but RemotePresentation could still retain an earlier small correction offset afterward. The adapter now clears those offsets whenever the shared recovery cursor aborts. A regression establishes a real20-unit offset and verifies that the handoff renders the exact live remote position. The180-unit cutoff, immediate live-state selection and local input remain unchanged. No fade, ghost, delayed contact or interpolation through nearby gameplay is used.

The existing12-tick contact-visual budget was longer than some local hitlag windows. A newly discovered hit could therefore begin a spark or confirmed flash/shake after the local contact reaction had already expired. The adapter now uses matching retained initial hitlag for the local role (attacker or victim). When its positive known duration has elapsed, new contact visuals are suppressed. Existing sparks finish their original lifetime, and confirmed hit callbacks/audio remain once-only. Zero or unavailable timing keeps the previous age-budget behavior; it is not guessed. No stun, movement or input lockout is restarted.

Four new regressions plus the existing recovery/presentation tests passed51 focused checks; all1,657 client tests passed. TypeScript initially rejected the tuple-index narrowing; the explicit negative-index guard fixed it and the client production build passed. Additional real-adapter render/offset assertions passed all32 adapter tests. Engine/server were unchanged, so the earlier workspace gate is retained separately.

Fresh ordered-jitter paired2/4-client combat passed156/156 confirmed/dispatched contact records with zero unmatched effects, reaction restarts, idle leakage, freeze violations, incoherent pairs or resyncs. Actual main-scene packet-delay2/4-client trials used seed83, six-tick starting/adaptive lead, and slow-host80/20ms or slow-guest20/80/20/20ms uplinks including probes/acks. Both passed12 confirmed/dispatched contacts per view, all6 targeted edges per trial, zero active lost edges/resyncs/hard recoveries and exact settled convergence. Attack callback response was1.9–14.9ms in2p and4.4–32.1ms in4p; these are single-run browser callbacks, not display/WAN latency. The2p run recorded video and is not an uninstrumented performance baseline. Its first attempt stopped before combat on the recurring Vite audio EPERM; that failure log and empty recording are retained, and one same-lineup retry succeeded.

Across the four active views, all48 late confirmed callbacks were retained and none started a confirmed contact visual after known local hitlag expiry. Each active view also had six fresh local spark identities and no first-time expired local spark. Existing cue continuation is distinguished from a new cue. In4p, one observer recorded11 historical hitlag recoveries and one expired contact, while the other recorded12 recoveries; none were unmeasured. This is not a claim that every observer saw every original freeze.

The isolated approach replay uses actual cloned engine drop states and shipped art, at a60Hz encoded review cadence. The required abort still jumps98.15 world units from historical fall to the live airborne location. Following frames stay on the live fall without residual smoothing. The far-drop case remains18.85 units at maximum, versus25.35 in the discrete2× reference. The contact sheet visibly preserves the large required snap; it is not labeled smooth.

An actual two-client match was recorded at its native25fps. Extracted frames around video40.70–41.30s show the fighters already idle while the settled damage display updates0→3 percent, without an invented late flash/reaction. Navigation/video timestamps are not exact simulation timestamps; traces establish the corresponding contact age. This recording cannot prove individual60Hz tick visibility. The expired feedback gap remains: a contact discovered after its reaction window can update damage/audio without replaying that missed reaction. Reducing delivery lateness belongs to broader transport qualification, not a cosmetic freeze.

**Next:** current-build local/online GPU response comparison and full-ten-fighter/both-facing2/3/4-player coverage, broader jitter seeds and close-approach scenarios, then sustained Linux/independent-machine WAN and staging/rollback gates. Keep the required snap and expired-feedback gap visible in qualification and rollout decisions. No commit, push or deployment.


## Ten-fighter local and online response matrix — December 2, 2026

**All60 planned lineups passed:12 local baselines and48 online rooms. Production remains unchanged.** [Dated measurements and all240 matched cells](../assets/reviews/roster-response-2026-12-02.json). The new private roster-response fixture extends the response comparison to all ten fighters, both facings,2/3/4-player rooms and seeds17/83/211/84. It does not replace the prior actual-main-scene combat qualification.

The matrix contains272 local and1,088 online action samples (1,360 total). Every unique fighter × room size × facing × control cell has a local baseline and all four online seeds. Lineups are filled by wrapping the roster, so some fighters have extra samples; raw sample counts and all240 matched comparisons are preserved rather than silently weighting each fighter equally. The coverage checker rejects omitted seeds/cells, failed cases, missing art and delivery reversals; its qualification checks passed.

| Control | Local median / p95 / max ms | Online median / p95 / max ms |
| --- | --- | --- |
| Move | 8.2 / 16.4 / 16.5 | 8.5 / 18.8 / 51.3 |
| Attack | 9.2 / 17.4 / 18.7 | 10.0 / 19.9 / 38.4 |
| Shield | 10.2 / 16.4 / 16.6 | 8.4 / 16.8 / 78.1 |
| Jump | 9.2 / 16.3 / 16.8 | 9.6 / 17.1 / 46.3 |

Jump response is the first rendered jump-squat/airborne state; the separate key-to-airborne takeoff p95 was66.5ms local and76.7ms online. This preserves expected jump-squat timing rather than treating startup as network delay. Controls used native keyboard Move, neutral Attack, Shield and 75ms Jump press. Each press began from a grounded neutral state after a real directional turn, with rendered facing checked. No fighter stats, physics or inputs were tuned in response to these samples.

| Fighter | Local response p95 ms | Online response p95 ms | Online max ms |
| --- | --- | --- | --- |
| all-rounder | 16.5 | 16.9 | 36.0 |
| abe-lincoln | 16.2 | 16.9 | 30.8 |
| swift | 16.1 | 16.9 | 30.4 |
| moonshine | 16.4 | 16.0 | 30.4 |
| hulk-hoagie | 16.3 | 17.1 | 34.4 |
| mr-wrong | 16.4 | 18.2 | 78.1 |
| loopy | 16.5 | 22.4 | 51.3 |
| mrs-tasselbottom | 17.6 | 22.3 | 35.1 |
| zane-corvo | 15.3 | 22.8 | 46.3 |
| velvet-reply | 16.0 | 18.6 | 30.1 |

| Room seats | Local response p95 ms | Online response p95 ms | Online max ms |
| --- | --- | --- | --- |
| 2 | 16.5 | 17.0 | 46.3 |
| 3 | 16.4 | 17.1 | 44.6 |
| 4 | 15.8 | 20.1 | 78.1 |

All48 online rooms reached exact complete-checkpoint convergence at a test-only settled publication barrier. There were zero unrecovered measured press/release edges, active resyncs/hard recoveries, missing-art frames or injected FIFO delivery reversals. The slow80ms uplink rotates by seed modulo seat count; other uplinks use20ms. The same ordered pattern as the main-scene packet fixture adds0/35/80/15/120/40ms variations and periodic90ms spikes, with canonical input, probe, authority/event and acknowledgement traffic included. Setup failures were kept separate: initial private-module serving and required callback mistakes were fixed before the complete matrix; the corrected3-client preflight passed. These were fixture failures, not gameplay measurements.

The run used installed Chrome158.0.8127.37 and the actual ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 (0x00002C02) Direct3D11 vs_5_0 ps_5_0, D3D11) renderer. Each local context runs LocalMatch with one native human controller and neutral peers; online contexts run the opt-in canonical GameClient, with all seats probing concurrently. Both use shipped fighter sprites and the same count of rendered fighters/browser contexts. They are not identical peer-input workloads. The private scene excludes main menus, camera, HUD and audio. Timing ends after app.render returns; it is not a GPU fence, screen scanout or physical-controller latency measurement. One baseline per cell and four seeds do not establish statistical equivalence or a WAN SLA.

**This completes the requested ten-fighter/both-facing2/3/4-player four-control response matrix.** The required proximity snap and damage updates after an expired reaction remain known presentation limits, not fixed by these timings. Next trace the preserved response outliers at input sampling, pacing and rendering; then qualify charged/defensive release inputs, ledges and sustained paired combat, then sustained Linux server and independent-machine/WAN tests, followed by coordinated staging/rollback gates. No commit, push or deployment.


### Response tails and remaining performance issue

The60 functional passes mean complete coverage, accepted measured edges, available artwork and settled convergence. They do not mean a latency threshold passed. The slow-host extension used seed84 because17/83/211 all assigned the slow2p uplink to the guest. It added12 online lineups; the original48-lineup run and the additional run remain separately preserved. Four-player slow uplinks covered seats0/1/3; seat2 as the slow uplink is not covered.

| Fighter | Seats | Seed | Facing | Control | Response ms |
| --- | --- | --- | --- | --- | --- |
| mr-wrong | 4 | 84 | left | Shield | 78.1 |
| loopy | 4 | 83 | left | Move | 51.3 |
| zane-corvo | 2 | 84 | right | Jump | 46.3 |
| loopy | 3 | 84 | left | Move | 44.6 |
| zane-corvo | 4 | 84 | left | Shield | 40.9 |
| zane-corvo | 4 | 17 | left | Attack | 38.4 |

The largest observed response is78.1ms for left-facing Mr. Wrong Shield in a4p slow-host trial; Loopy Move reached51.3ms and Zane Attack38.4ms in other trials. These remain open performance findings. The existing compact per-action records do not separate time to input sampling, clock pacing and render work, so the cause is not attributed to character art, transport or browser scheduling without further traces. No completed trial was discarded or repeated to improve these values. Next add targeted timing around these preserved cases before changing lead/transport or declaring local-play parity.


## Response-stall tracing and paced sampling — December 2, 2026

**A deterministic extra sampling delay after pacing is fixed and locally qualified. The original78.1ms Shield and51.3ms Move outliers remain preserved and unexplained in full. Production is unchanged.** [Dated traces, phase breakdown and checks](../assets/reviews/pacing-resume-2026-12-02.json). The preceding60-lineup matrix is pre-fix evidence, not an updated performance signoff.

The roster fixture now supports bounded per-action timing with ETH_RESPONSE_TRACE=1: actual poll calls, canSample decisions, prepare/replay, authority callbacks, per-render clock/accumulator state, native events, first control response independent of facing, completed rendering and long tasks. ETH_RESPONSE_OFFSETS restricts the lineup and ETH_RESPONSE_OUT preserves each diagnostic run separately. A reusable phase analyzer distinguishes clock denials before input polling from later denials in the same render; its qualification checks passed. Timing capture is capped at20,000 rows per context and disabled by default.

Two instrumented repeats of each preserved4p route were retained: seed84/offset4 (Mr. Wrong),83/4 (Loopy),17/8 (Zane/Velvet). All six rooms passed functional checks. Neither original worst value recurred; the maximum was42.2ms for left-facing Velvet Attack in the Zane lineup. That trace shows a pacing denial1.9ms before keydown, an idle render14.1ms after keydown with no input poll and an accumulator at16.6ms (just under16.67), then polling at30.2ms,11.4ms preparation and0.2ms rendering before the42.2ms response. The skipped frame's server-clock estimate was not recorded in the original trace, so exact permission at that instant is not inferred. The deterministic regression independently proves the same code path can skip a permitted render. Other repeats show first-Attack rendering around8–12.4ms. There is no evidence for attributing all tails to one cause or a particular costume.

GameClient previously zeroed the fixed-step accumulator on pacing denial, then required another full fixed step before checking permission again. The fix remembers one already-due canonical sample and retries it on the next render through the unchanged canSample gate. A continuing denial still leaves InputManager unpolled; an allowed attempt consumes the buffered edges once, without accumulating catch-up debt. Normal non-waiting fixed-step cadence remains unchanged. Pause, epoch adoption, fallback/reset and render-loop start clear the pending attempt. Commands, sequence/tick identity, clock estimates, input lead, deadlines, physics and server authority are unchanged. Legacy production mode never sets this canonical-only flag.

The new regression failed before the fix (zero prepares instead of one at the first allowed sub-step render), then passed. A second regression verifies pause clears the due attempt rather than forcing early input on resume. All34 adapter tests and all1,659 client tests passed, and the client TypeScript/production build passed. No engine/server source changed; the earlier workspace gate is not represented as a new full-workspace run.

Three post-fix instrumented4p routes passed96 action samples. Their maximum was25.8ms. In40 recorded eligible resume frames, every frame checked pacing and polled exactly once in that render. Three earlier candidates straddled the lower trace-window boundary and lacked their poll/check records; the analyzer now excludes those incomplete frames, with a regression for that boundary. The initial43-candidate count is not a fully observed count. These are targeted mechanism checks, not proof that the original worst values are gone. The unequal six-before/three-after samples and changing browser phases do not establish a statistical speedup. A remaining25.7ms Attack contained6ms to poll,7.6ms preparation and11.6ms rendering; first-use rendering and replay/preparation still warrant profiling.

Actual main-scene packet-delay2/4-client trials (seed83, slow host or guest) passed12 contacts/view, all6 targeted direction edges, zero active lost edges/resyncs/hard recoveries and exact settled convergence. Attack callback response was3.2–14.0ms in2p and1.7–30.4ms in4p. Both edges retained adjacent final-airborne/grounded samples with13.5-unit final landing steps. One4p remote maximum falling step was33.15 units before landing; this is retained, not hidden by the landing-continuity check. Paired2/4-client jitter passed156/156 contacts with zero unmatched effects, restarts, idle leakage, freeze violations, incoherent pairs or resyncs. Seven lifecycle checks with120ms upstream/command and200ms authority delay passed, as did forced-stall unchanged-command retry and retained result-cache recovery.

**Next:** profile remaining preparation/replay and first-use rendering on the preserved routes, including actual-main-scene timing. Keep the original78.1/51.3ms findings open; repeat the broader response matrix after substantive performance changes. Charged/defensive release inputs, ledges, sustained combat, Linux/independent-machine WAN and controlled staging remain subsequent gates. No commit, push or deployment.


## Checkpoint copies and pre-fight GPU uploads — December 2, 2026

**Two measured costs are reduced, but overall presentation signoff remains open: the final4p run contains a150-unit remote catch-up snap. Production is unchanged.** [Profiles, qualification and retained visual failure](../assets/reviews/preparation-upload-2026-12-02.json). Original78.1ms Shield/51.3ms Move values and the pre-change60-lineup matrix remain historical evidence.

Expanded phase tracing showed8–10ms first-use2048×2048 texture uploads during three actors' first Attacks. The affected render callbacks took8.8–10.6ms; a cold Loopy Attack reached48.8ms in that instrumented route. A26-tick replay also spent5.8–6.2ms creating checkpoints, including roughly2.1–2.5ms above GameEngine's already-detached checkpoint cost. These are measured components, not proof of the original worst cases' complete cause.

RollbackMatch.checkpoint now returns GameEngine's detached graph directly and clones only the held-input map. It preserves envelope/fingerprint, map order, nested detachment, replay budget, retention and simulation state. A new four-player test mutates returned state, controller memory and held input and verifies both the live and retained checkpoints remain unchanged and match the legacy fingerprint. All60 focused rollback tests passed. In an isolated warmed Node microbenchmark (seven alternating samples of500 calls), median construction fell0.1523→0.0837ms for2p and0.2406→0.1534ms for4p. These are per-checkpoint costs, not total browser action-response gains.

The client now registers Pixi's prepare system and uploads unique texture sources for the selected lineup and shared effects during fighter preparation. Concurrent overlapping work is shared; completion waits for uploads, rejected work can retry, and completed promises are not retained as permanent GPU-residency guarantees. Online Ready refreshes sources again after arena readiness and checks that the preparation ID is still current. Failure does not send Ready and clears the cached lineup promise. Unsupported renderers retain their prior fallback behavior. No fighter art, stats, physics, input timing, server deadlines or protocol changed.

Three upload tests cover source deduplication/lineup filtering, effects, concurrent readiness, failure/retry and later refresh after possible GPU eviction. The full workspace passed3,952 tests with17 existing skips and the full build passed. After the final Ready-boundary refresh/catch was added, all1,662 client tests and its build passed again; unchanged package results are retained from the full run.

A private pre-upload experiment moved twelve sources into75–114ms of startup work and removed Attack-time uploads. Three subsequent prepared4p routes using the product helper passed96 actions across both facings; their maximum callback response was17.6ms. No Attack-time texture uploads remained, and Attack rendering was0.2–0.7ms in those samples. Checkpoint wrapper overhead above the engine copy was generally0–0.4ms across the displayed Attack preparations. Different browser phases and unequal trial counts prevent a statistical speedup claim; the original worst stalls are still open.

The final actual-main-scene2/4-client ordered-jitter checks proved all captured fighter uploads completed before each client's Ready mark: four sources per2p view and twelve per4p view. There were zero additional fighter uploads during match play in those checks. All measured input edges and12 contacts/view were accepted/dispatched, with zero active resyncs/hard recoveries and exact settled convergence. Paired2/4-client jitter passed156/156 contacts with no unmatched effects, reaction restarts, idle leakage, freeze violations or incoherent pairs. Seven delayed lifecycle checks and forced-stall unchanged-command/result recovery passed. The paired/lifecycle stress checks overlapped final client verification, so their callback timings are not used as clean performance baselines; final main-scene checks ran afterward.

**The final4p visual-continuity check failed in observer seat2.** At head1165 it displayed source1143 at y322; the next render at head1166 selected live source1166 at y472, a150-unit snap. One recovery abort was recorded; maximum historical lag was22 (<24), historical proximity aborts were zero, live separation was180.73 (>180), stocks stayed3 and no actor was KO'd. A canonical authority arrived between those frames. This is consistent with unavailable source history after retirement; exact abort-reason/checkpoint-availability telemetry was not captured. The successful transport/convergence result does not turn it into a visual pass. The2p run retained adjacent landing sources. No failed completed visual trial was replaced by a better repeat.

Preparation has a cost: the final main JS chunk grew862.31→965.64KB, gzip256.89→286.32KB (+29.43KB gzip), while artwork payloads are unchanged. Texture upload moves into the preparation wait and increases upfront GPU residency. Slow-device, GPU-GC and deployed/throttled cold-load behavior remain release checks; nothing was pushed or deployed.

**Next:** instrument catch-up abort reason and source availability, reproduce the retained150-unit authority-handoff snap, and fix it without delaying local input or smearing contacts. Then repeat the full roster response matrix with prepared textures/current code, retain any original tail regressions, and continue charged/ledge/sustained combat, Linux/WAN and staging gates.


## Verified presentation history at authority retirement — December 2, 2026

The previous150-unit snap is reproducible with the real CanonicalClientPilot and RollbackMatch: a delayed platform drop begins at displayed source10, matching authority30 retires checkpoint11, and the next frame jumps directly to live32. New abort telemetry identifies missing-history separately from lag-budget, live interaction/stock, and historical proximity. The original browser failure remains preserved.

The renderer now requests only its active catch-up interval. Before retiring checkpoints, a completely matching authoritative anchor can retain their detached player graphs in a separate presentation cache, bounded to the existing24-tick window. This cache cannot restore simulation or accept inputs; reads are detached, completion/reset clears it, and mismatching anchors add no guessed frames. Local state and the existing proximity/contact, stock and lag safety rules take priority. No physics, move timing, server authority or production defaults changed.

Six real-adapter regression/safety tests passed, including the failing control with retention disabled, mismatching authority, pending pre-anchor inputs, local proximity, detached reads, bounded history and lifecycle reset. Workspace3,958 tests passed with17 existing skips; build passed. Two/four-client seed83 main-scene jitter checks and an isolated four-client seed84 check all converged exactly and preserved adjacent fall-to-landing sources in every view:458.5→472,13.5 units at landing, maximum remote fall step18.85. Seed83 overlapped workspace verification, so it is correctness evidence only. Isolated84 had no platform aborts but also zero retired-cache reads: the precise retirement boundary is covered by the deterministic adapter test, not claimed exercised by that browser run. Paired2/4 combat, delayed lifecycle and forced-stall outcomes are retained in the [dated machine-readable evidence](../assets/reviews/verified-view-history-2026-12-02.json).

**New release blocker:** the forced150ms-stall check failed: the native Attack at tick352 was rejected at server340,340 and343; all three retries exhausted before the eight-tick acceptance window opened. This completed failed trial is retained, not replaced. Next fix bounded identical-command retry scheduling and add a deterministic boundary regression, then repeat the full ten-fighter response matrix on the prepared-texture/current-history path, investigate preserved response tails and any explicit safety snaps at gameplay speed, then complete charged/ledge/sustained combat, Linux/WAN and staging qualification. Production is unchanged; this is a bounded regression fix, not release or local/online parity signoff.


## Bounded retry backoff after authority stalls — December 2, 2026

The previous failed forced-stall trial exposed an independent command-retry weakness: an Attack at tick352 received too-future at server340,340 and343, exhausting all three attempts just before admission. That failure remains in the previous verified-view-history evidence. A deterministic fake-clock regression failed on the original final100ms attempt before a117ms acceptance boundary.

Explicit too-future rejection retries now wait50ms and then150ms, rather than50ms twice. Initial sends, optional50ms unanswered-edge hedges, exact detached command bytes, three total attempts,500ms expiry,32-command bookkeeping cap, terminal-result handling and epoch cleanup remain intact. The client never changes the tick or sequence to force acceptance. This only changes the final wait after an explicit rejection; ordinary accepted inputs incur no new delay. A hedge shares the same attempt budget and the last explicit retry uses the longer wait.

The deterministic regression and all44 focused retry/adapter tests passed. All1,669 client tests and the client build passed. The actual-main-scene forced150ms-stall check now accepted the same Attack/tick352 on the final attempt (server341→342→351); no retry exhausted or expired. The canonical result cache survived the match exit. Seven delayed lifecycle checks passed. Two-client main-scene jitter and two/four-client paired combat results are recorded in the [dated evidence](../assets/reviews/retry-backoff-2026-12-02.json). The four-client main-scene trial timed out waiting for fighter selection before canonical play, without a page error; it is retained as a setup failure, not a gameplay pass. The isolated diagnostic4p trial then completed with exact convergence, all6 targeted direction edges accepted,12 contacts/view and adjacent landing sources in all four views. It did not reproduce the selection timeout; its cause remains unestablished and the original failure is retained. Initial jitter correctness trials overlapped client verification; their callback timings are not clean performance measurements. The previous full workspace3,958/17-skips gate covered unchanged shared/server code; this turn reran the changed client.

**Next:** repeat the full ten-fighter local/online response matrix with current prepared textures, history retention and retries, preserving the original78.1/51.3ms tails and any safety snaps. Then complete charged/ledge/sustained combat, Linux/WAN and staging qualification. Longer stalls can still exceed the bounded retry budget. Production is unchanged.


## Current-code ten-fighter response matrix — December 3, 2026

**All60 lineups passed:12 local baselines and48 online jitter rooms. Production remains unchanged.** [Dated measurements, all240 matched cells and retained spikes](../assets/reviews/roster-response-current-2026-12-03.json). This isolated run uses the current prepared textures, verified presentation history and bounded retry backoff; no tests, builds or other browser workloads ran alongside it. The coverage-analysis qualification checks passed. No completed case was discarded or repeated.

The1,360 samples cover all ten fighters in both facings, Move/Attack/Shield/Jump,2/3/4-player rooms and online seeds17/83/211/84. Every unique fighter × room size × facing × action has a local baseline and all four online seeds. Wrapped roster lineups add duplicate samples; the240 cell comparisons retain their actual sample counts. All48 online rooms reached exact complete-checkpoint convergence. No unrecovered measured button edges, packet delivery reversals, missing art, active resyncs or hard recoveries were recorded. Every view recorded explicit lineup texture preparation.

| Control | Local median / p95 / max ms | Online median / p95 / max ms |
| --- | --- | --- |
| Move | 9.0 / 14.6 / 16.3 | 8.9 / 16.6 / 30.4 |
| Attack | 11.4 / 16.8 / 25.7 | 9.9 / 21.9 / 30.4 |
| Shield | 7.0 / 15.3 / 16.2 | 10.0 / 16.6 / 34.7 |
| Jump | 9.7 / 16.9 / 17.1 | 9.2 / 16.7 / 34.3 |

The largest current sample is34.7ms for swift Shield, facing-1, in online-83-3p-0. The two previously flagged routes now measured loopy Move 9.8ms; mr-wrong Shield 9.4ms. Those samples do not establish the complete causes of the original78.1ms Shield/51.3ms Move tails, which remain preserved in the December2 evidence. This is a descriptive single-run comparison across multiple code changes, not a controlled attribution or statistical performance signoff. Jump response means the first rendered jump-squat/airborne state; separate key-to-airborne timing is retained in the JSON so expected squat startup is not mislabeled as network latency.

The fixture uses actual LocalMatch/canonical GameClient, native keyboard events, shipped Pixi artwork and ordered packet/probe/ack jitter with asymmetric uplinks. It excludes main menu/camera/HUD/audio and display scanout, and all clients share one RTX5080 computer. This does not close independent-machine WAN, lower-end devices, Linux or hosted staging checks, or the unexplained prior four-client selection timeout. Isolated neutral actions also do not qualify charged attacks, ledge combat or sustained defensive interactions.

**Next:** extend actual-main-scene jitter coverage to charged smash release and overlapping face/right-stick inputs, defensive releases and ledge transitions, then sustained combat and Linux/independent-machine WAN/staging qualification. Preserve the new worst samples and use targeted phase traces if they recur; do not tune fighter physics or add input delay to improve benchmark numbers. No commit, push or deployment.


## Charged releases, defense and ledges under jitter — December 3, 2026

**Both actual-main-scene rooms passed56 functional scenarios each; production is unchanged.** [Dated checks, receipts, safety exceptions and failed preflights](../assets/reviews/control-ledges-jitter-2026-12-03.json). Two active fighters are Zane/Velvet; extra players in4p observe. The fixture uses native keyboard actions plus a labeled synthetic GamepadInputSource for analog/right-stick control. It is not physical-controller signoff. Ordered command/probe/ack jitter used seed83,2p uplinks80/20ms and4p20/80/20/20ms.

The test found and fixed a real shared-engine bug: a smash used the combined Attack held bit, so the other input could continue charging after its initiator released. Optional checkpointed smashChargeSource now captures face/stick ownership and closes after owner release; the other input cannot resume it. Legacy inputs missing split-source metadata retain held-bit compatibility. The checkpoint schema was regenerated. Thirteen engine tests cover120 roster/axis/facing/owner combinations, release latching, restored exact fingerprints, active hitboxes and legacy packets. The full rebuilt workspace passed3,972 tests with17 existing skips and build. It also exposed a stale server integration test expecting the previous50ms final retry; that test now checks149+1ms and still requires one unchanged settled throw.

A separate observer finding involved late short guards. In a retained2p trial, Shield press5864 arrived at observer head5884; the owner showed Shield5864–5883. Accepted Shield relays can now request recorded guard history without scanning/cloning every past checkpoint each frame. Playback requires actual SHIELD frame0, safe position/state, the existing24-tick history bound and180-unit live-interaction priority; no protection or hitlag timer is invented and local state is unchanged. Matching history can survive same-batch authority retirement. Final client1,672 tests/build passed, including lifecycle/safety and real-adapter relay+anchor exact-convergence coverage. The final2p browser exercised one late guard recovery with no abort/history miss.

| Coverage per room | Scenarios |
| --- | --- |
| Face up/down smash holds/releases; right-stick side-smash overlap in both release orders, both facings |16|
| Shield release into Attack, rolls, spot dodge, neutral air-dodge release, held directional air dodge through landing and post-landing Jump |20|
| Both fighters at both edges: climb, jump, attack, roll, drop into double jump |20|

All112 scenarios completed. All1,114 recorded control edges (576+538), including63 split-source transitions per room, were accepted with their original owner/tick/sequence. Both rooms reached exact complete-checkpoint convergence. All actors finished with3 stocks, no KO or respawn; all six views had zero missing art and zero workload resyncs/hard recoveries. Every ledge case displayed hang before its chosen option in all views. Fresh paired2/4-client combat passed156/156 contacts with zero unmatched callbacks, restarts, idle reaction leakage, freeze violations or incoherent pairs. Seven delayed lifecycle checks passed.

**Functional/policy success does not mean every brief guard was visible.** Four short Shield holds were omitted in observer views, each with a recorded guardSafetySkips increase and a nearby fighter: one2p case at174.7 units and three4p cases with nearest separations130.1/130.1/89.5 units. The safety rule is global to the historical remote group, so an unrelated nearby third fighter can block replay of a distant guard. Keep live contact safety; do not fabricate protection to turn these into visual passes. The visibility checker separately reports allStatesVisible=false, policyPassed=true and no unexplained omissions. Full visual signoff remains open.

Preflights remain retained: incorrect keyboard-smash assumption, the true charge-owner failure, the missed one-tick double-jump assertion, an export context failure, and an explicitly stopped compact-export development attempt. Compact sequential export completed in7.4s/25.9s, but still caused post-export hard recovery counts3/5 in2p and4/2/3/3 in4p. Those artifacts are retained separately from pre-export workload status. No callback/performance improvement is claimed from this instrumented control run. The earlier60-lineup timing matrix predates these changes.

**Next:** review whether per-fighter defensive playback can preserve live safety while improving the documented short-guard omissions, then qualify sustained combat across broader asymmetric seeds and2/3/4-player rooms. Repeat full-roster timing after presentation stabilizes, followed by Linux/independent-machine WAN and controlled staging. Production stays unchanged; no commit, push or deployment.


## Per-fighter defensive playback — December 3, 2026

**The per-fighter guard refinement is locally qualified; production is unchanged.** [Dated cases, independent-clock proof and retained setup failures](../assets/reviews/per-fighter-defenses-2026-12-03.json). GuardPlayback replaces guard use of the global remote-recovery cursor. Only recorded Shield pose fields are applied to the selected fighter; current positions, health/resources and other fighters remain live. Its history request shares the existing24-tick verified-retention bound. Pose ticks and position ticks are reported separately so diagnostics do not mislabel a historic pose as historic movement.

Safety now follows the guard actor rather than every actor in the view: any fighter within180 units of that guard, an extended active hitbox reaching it, known contact, changed stock/damage, grab/reaction, new action, movement/facing change or missing/expired history prevents or stops playback. Existing group contact/drop recovery takes priority. Only the guarding actor is excluded from correction offsets, with no residual offset when it returns live. No Shield protection, collision, input sampling, physics, server authority or effect-commit rule changed. The guard state is render-only; it is not submitted to simulation.

All1,679 client tests and the client build passed. Tests include an unrelated fighter next to local, a remote peer approaching the guard, extended hitbox reach beyond center distance, contacts discovered behind the playback source, stock/history/airborne/action/reset rejection, duplicate/already-visible guards, isolated correction offsets and same-turn relay+matching-authority fingerprints. The first build hit Windows EPERM copying a backup background; its log is retained, a source read succeeded and one unchanged retry built successfully.

| Final trial | Functional cases | Accepted recorded edges | Checked state visibility |
| --- | --- | --- | --- |
|2 players,80/20ms uplinks|56/56|577/577|110/112 case-view checks;2 target-contact fallbacks|
|4 players,20/80/20/20ms uplinks|56/56|541/541|224/224 case-view checks; no omissions|

Both actual-main-scene trials used seed83, native keyboard and labeled synthetic analog/right-stick source data, with two active Zane/Velvet fighters and observers in4p. Both reached exact complete-checkpoint convergence, with zero missing art, workload resyncs/hard recoveries, unexpected stock loss or unexplained missing states. All ledge options appeared after hang in all views. The first2p preflight failed before gameplay on private Vite stage1.mp3 EPERM; no gameplay pass was inferred from it. The file was readable afterward and the single unchanged retry above completed.

The four-player trace contains28 frames where local was near an unrelated player but a distant guard played independently. One example: head1060, guard pose1042, position1060; nearest local-peer distance126.9 units, nearest guard-peer distance182.2 units. The Shield drawing was visible and every other fighter stayed on the live head. The previous global proximity rule would have suppressed this recovery. This is direct mechanism evidence, beyond a simple count comparison.

The remaining2p omissions were shield-release-1-1 and shield-release-1--1 in observer0: the guarding fighter was148.6 and177.8 units from its opponent. Both have a matching per-actor proximity decision; live contact safety remains intentional. The visibility checker now requires the omitted guard's own ID and blocking peer/distance, and rejects an unrelated nearby-pair excuse. Functional/policy passes remain separate from allStatesVisible. Total observed guard omissions fell4→2 compared with the prior trial, but these are single wall-clock trials, not a statistical improvement claim; the2p count was1 previously and2 now, while4p improved3→0.

Paired2/4-client combat passed156/156 contact records with zero unmatched effects, reaction restarts, idle reaction leakage, freeze violations or incoherent pairs. Seven delayed lifecycle checks passed. Diagnostic export remains intrusive:7.8s in2p and27.6s in4p, followed by hard-recovery counts1/5 and3/3/2/2 respectively. These are retained separately from zero recoveries during the workloads. No callback timing or performance signoff is claimed.

**Next:** sustained combat across broader asymmetric jitter seeds and2/3/4-player rooms, especially defense beginning or ending around hitlag, grabs/throws and overlapping per-actor/group recovery. Preserve the two necessary contact fallbacks. Repeat final full-roster timing once presentation stabilizes, then complete Linux/independent-machine WAN and controlled staging gates. No commit, push or deployment.


## Broader sustained-combat qualification — December 3, 2026

The private actual-main-scene benchmark now accepts three seats and an opt-in sustained workload. Each round has two active fighters, both holder roles, three jabs per role, held Shield against two attacks, and pummel plus forward/back/up/down throw against a shielding victim. The victim releases Shield after being grabbed. The second round activates the last two seats: Zane/Velvet in two-player rooms, Velvet/All-Rounder in three-player rooms, All-Rounder/Loopy in four-player rooms. Inactive fighters are moved using keyboard input; no damage, stock, state or physics resets are injected. Each complete room expects52 contacts per view and32 planned cases.

The six bounded profiles are2p seed17 uplinks80/20ms,2p84 20/80,3p83 20/80/20,3p211 80/20/20,4p17 20/20/80/20 and4p84 80/20/20/20. Seeded ordered packet delays also cover probes and acknowledgements. The opt-in recorder keeps compact player fields and exports500-row chunks after sampling workload status. Post-export recovery is recorded separately. This is same-machine Chrome on Windows, not WAN, Linux, physical-controller, audible-output or statistical latency signoff.

An initial one-round2p preflight passed26 contacts per view and232 accepted edges. The first two-round trial failed a held-Jump expectation after29 contacts per view. Its Jump edge at5115 was accepted unchanged during grounded HITSTUN; ticks5115–5118 remained locked and5120 became IDLE. The current action buffer deliberately clears during grounded hitstun; holding Jump did not synthesize a fresh press after recovery. No engine rule was changed. The revised workload records that outcome and tests a separate fresh Jump after recovery. This is not evidence of Ultimate parity for early grounded hitstun holds. The failed trial is retained under test-results-sustained-2026-12-03/failed-early-held-jump-2p-17/.

Completed case results and independent trace gates are preserved in [dated evidence](../assets/reviews/sustained-combat-2026-12-03.json). Raw captures remain in ignored test-results-sustained-2026-12-03/. The trace checker matches complete hit payloads, detects conflicting event identities, missing/duplicate callbacks, incoherent holder/victim states, and pose advancement during continuous adjacent-tick hitlag. Eight adversarial checks exercise these failure detectors.

- 2p-17: room gate passed, 32/32 cases, 481 input edges, exact convergence true; independent visual-mechanism gate passed.
- 2p-84: room gate passed, 32/32 cases, 478 input edges, exact convergence true; independent visual-mechanism gate passed.
- 3p-211: room gate passed, 32/32 cases, 551 input edges, exact convergence true; independent visual-mechanism gate passed.
- 3p-83: room gate passed, 32/32 cases, 568 input edges, exact convergence true; independent visual-mechanism gate passed.
- 4p-17: room gate passed, 32/32 cases, 599 input edges, exact convergence true; independent visual-mechanism gate passed.
- 4p-84: room gate passed, 32/32 cases, 579 input edges, exact convergence true; independent visual-mechanism gate passed.

All six room gates and all18 independent trace audits passed:192 planned cases,936 contact-view records and3,256 accepted original-tick input edges, with exact convergence in every room. There were no duplicate/missing callbacks, conflicting event payloads, incoherent holder/victim frames, continuous-hitlag pose violations, missing live artwork or workload resyncs/hard recoveries. The traces recorded207 contacts shown by bounded historical hitlag recovery,235 expired before discovery and zero available-but-missed contacts. No independent guard/group overlap was observed; it remains unqualified. Five cases had zero post-export recovery;4p seed84 recorded one post-export resync on seat0. This diagnostic overhead is retained separately and is not a workload pass failure or a performance signoff. The paired/effect checker was integrated into future room gates after being independently replayed over all18 completed captures; no gameplay rule changed. Eight adversarial checker tests, syntax checks, documentation links and whitespace checks passed. The complete client suite was not repeated for this benchmark/documentation-only change.

**Limits and next:** native reaction inputs in these delayed jab sequences were observed after the remote defender's hitlag had expired; they do not qualify presses during hitlag. Close-contact guard recovery is intentionally suppressed, and overlap between independent guard playback and group recovery is only covered if the trace records it. Retain expired/unshown contacts rather than count them as seamless visuals. Next add a tick-armed hitlag input fixture and explicit guard re-press/group-overlap cases, then final full-roster timing, Linux/independent-machine WAN and controlled staging. Production remains unchanged; no commit, push or deployment.


## Tick-armed hitlag inputs and recovery priority — December 3, 2026

Added an opt-in test keyboard trigger to the private actual-main fixture. During a locally predicted freeze it dispatches Shield down, up, down on successive available simulation heads through the normal InputManager path. It does not rewrite command ticks, inject authoritative inputs or edit game state. The trace records sampled state, hitlag and head; the checker requires all three ordered edges to be sampled with positive hitlag and accepted at their original tick/sequence. DOM keyboard events are synthetic, not physical-controller evidence. Sampling metadata is enabled only after arming, keeping this extra snapshot work out of ordinary benchmark runs.

The two-player loopback control completed all four sequences: both attacker/victim roles in both facings. Each sequence sampled Shield edges with7,6,5 hitlag ticks remaining. The asymmetric seed84 two- and four-player rooms each completed both attacker sequences. Both defenders in each delayed room discovered the hit after live hitlag had expired and never triggered: four unavailable sequences, not lost sampled input and not defender coverage. The new room gate requires every loopback arm and at least both attacker arms per delayed round, and rejects partial/unsampled/unaccepted sequences. The gate was integrated after capture and independently replayed on all three retained rooms.

All three room gates and eight view audits passed:208 contact-view records,810 accepted input edges, eight completed three-edge sequences and exact complete-checkpoint convergence. No duplicate/missing effects, incoherent grab pairs or continuous-hitlag pose violations were found. [Detailed results and workload/export status](../assets/reviews/hitlag-inputs-2026-12-03.json). Raw traces are retained under ignored test-results-hitlag-inputs-2026-12-03/. The original paired/jab workload remains, including held inputs and fresh Jump after recovery; no input-buffer or physics rules changed.

The apparent guard/group overlap gap is a priority rule: GuardPlayback rejects or aborts cosmetic playback whenever RemoteRecovery uses a historical group tick. A new four-actor integration regression starts an independently playing distant guard, discovers a real remote hit through RemoteRecovery, and verifies immediate group priority with no alteration of live actor fields. A second regression verifies the old cue cannot restart after interruption. This qualifies the automatic policy; gameplay-speed visual handoff review remains separate. All22 focused GuardPlayback/RemoteRecovery tests and12 trace-analysis tests passed. No complete client-suite or production build was repeated for this benchmark/test/documentation-only change.

**Next:** final response/coverage measurements across all ten fighters and both facings, then Linux, independent-machine WAN and controlled staging gates. Keep expired observer hitlag and contact-safe visual fallbacks explicit; these tests do not establish seamless local/online parity. Optional follow-up can cover release/re-press while already blocking shield-impact hitlag; the new tick-armed sequences begin on a body hit. Production unchanged; no commit, push or deployment.


## Post-defense full-roster response qualification — December 3, 2026

All60 current-code lineups passed:12 local baselines and48 online jitter rooms, covering all ten fighters in both facings and Move/Attack/Shield/Jump in2/3/4-player rooms. The1,360 native-keyboard observations form240 matched local/online cells with every seed17/83/211/84 present. All48 online rooms converged at the exact complete-checkpoint barrier; no unrecovered measured edges, missing art, packet-order violations, active resyncs or hard recoveries were recorded. All170 views prepared lineup textures. This rerun follows the charge-owner, guard playback and hitlag-input work; no fighter physics or buffer changes were made for the benchmark.

| Action | Local median / p95 / max ms | Online median / p95 / max ms |
| --- | --- | --- |
| Move | 9.7 / 16.6 / 19.2 | 8.1 / 16.5 / 32.6 |
| Attack | 8.5 / 16.8 / 16.9 | 10.0 / 16.1 / 34.8 |
| Shield | 9.6 / 16.2 / 16.4 | 10.6 / 17.2 / 25.5 |
| Jump | 11.5 / 16.5 / 16.9 | 9.4 / 16.8 / 28.9 |

The largest main-matrix observation was34.8ms: hulk-hoagie Attack, facing-1, online-84-4p-4. Separate jump key-to-airborne p95: local 66.6ms, online 70.7ms. The previous matrix distributions and original December2 tails remain preserved in the evidence; these are single-run descriptive measurements, not controlled causal improvement or a statistical latency guarantee.

A separate three-lineup online seed86 extension puts the slower four-player uplink on seat2, which the standard seeds omit. Its96 additional online samples cover the full roster in both facings; all80 matched cells pass against the already collected four-player local baselines. All three additional rooms converged exactly. The largest extension sample was34.1ms (all-rounder Move, facing-1). The extension closes slow-uplink seat coverage without rerunning or pooling the local baselines. It remains separate from the60-case distribution.

[Dated distributions, matched cells, worst samples, extension and source hashes](../assets/reviews/roster-response-final-2026-12-03.json). Raw reports are retained under ignored test-results-roster-response-2026-12-03-final/ and test-results-roster-response-2026-12-03-seat2/. No completed case was discarded. Tests and builds were held until measurement ended. The fixture uses actual LocalMatch/canonical GameClient and shipped Pixi artwork on one Windows computer; local views control one fighter while online peers act concurrently. It omits main menu/camera/HUD/audio and display scanout. It does not qualify independent-machine WAN, lower-end machines, Linux, contact visuals or the remaining visual handoff review. Expired observer hitlag and contact-safe fallbacks remain explicit limitations.

**Next:** Linux runtime/build qualification, independent-machine WAN and controlled staging gates. Keep production unchanged until promotion is explicitly authorized and the remaining gates pass. No commit, push or deployment.


## Post-defense roster reliability failure — December 3, 2026

**Qualification failed:59/60 lineups passed. Production unchanged.** The isolated current-code run completed all1,360 response observations across ten fighters, both facings, four controls and2/3/4-player rooms with seeds17/83/211/84. All48 online rooms converged exactly; no missing artwork, packet-order violations, active resyncs or hard recoveries were recorded. Nevertheless, one original Jump edge was never accepted. [Full measurements, original receipts and limits](../assets/reviews/roster-response-final-2026-12-03.json). Raw artifacts remain under ignored test-results-roster-response-2026-12-03-final/. No completed case was discarded or replaced.

In online-84-4p-0, Abe Lincoln/seat1 pressed Jump at tick583/seq583. The original and its hedge returned serverTick597 and both returned too-old. Corrected below: this field is logicalTick+1, so the logical age was13, still outside the12-tick settlement window; the preceding tick582 arrived at586 and was accepted. The held command at584 was also too old, while585/586 were accepted. Prediction showed jump squat in8.0ms and airborne in61.6ms, and the room later converged. Those facts do not recover the lost authoritative press. An instrumented same-route replay passed; it is retained separately and does not close this wall-clock-dependent failure.

The table includes **all** observed responses, including the failed room. The ordinary coverage checker correctly rejects the full qualification and leaves16 unique cells unqualified after accounting for wrapped duplicate lineups; its qualified-subset groups exclude the failed case. Do not substitute those subset statistics for a passing full matrix.

| Action | Local observed p95 / max ms | Online observed p95 / max ms |
| --- | --- | --- |
| Move | 16.6 / 19.2 | 16.5 / 32.6 |
| Attack | 16.8 / 16.9 | 16.5 / 34.8 |
| Shield | 16.2 / 16.4 | 17.2 / 25.5 |
| Jump | 16.5 / 16.9 | 16.8 / 28.9 |

The separate seed86 extension passed three four-player lineups,96 online samples and80 matched cells against the existing four-player local baselines. It covers the previously missing slower uplink on seat2. All three extra rooms converged. This completes that seat-coverage experiment but does not erase the main reliability failure. Measurements were isolated from builds/tests; local views control one fighter while online peers act concurrently. The fixture omits main camera/HUD/audio, WAN and scanout, so these are descriptive observations rather than statistical performance or visual signoff.

Added diagnostic-only tooOld/tooOldEdges counters to CanonicalCommandRetry. The old failed run reported exhausted=0 and expired=0 despite terminal rejections; it predates these counters. A new test verifies that original and hedge acknowledgements count one rejected edge, while a neutral old command only increments the total. Commands, deadlines, retries and packet bytes are unchanged. Fourteen focused client retry/reserve tests,26 server authority tests, the response-analysis qualification checks and client typecheck passed.

A four-actor deterministic boundary test compares logical583→597 (age14), a stricter scenario than the original receipt-domain age13. The default12-tick authority rejects it without changing committed history. An explicitly constructed16-tick test candidate accepts it, ignores its duplicate, and produces the same complete checkpoint as an on-time reference. **The default remains12;16 has no browser/confirmation-latency signoff.** Re-dating the press, more retries after settlement, or merely retaining a successful rerun are not fixes.

**Next:** compare the12-tick baseline with a bounded16-tick candidate under the retained burst/asymmetric seeds. Measure original-edge acceptance, replay cost, settlement/event-confirmation delay and contact presentation together before selecting any policy. Then requalify the full roster; Linux, independent-machine WAN and controlled staging follow reliability. No commit, push or deployment.


## Bounded late-window comparison — December 3, 2026

**Comparison complete;16 not adopted. The application default remains12 and production is unchanged.** Private benchmark hooks select12/16 only in their isolated server process. They record actual authority step/replay costs, settled-frontier lag, server event-publication age and phase-separated counters. No engine, application entry, protocol, future-input allowance, retry policy or input tick is changed. [Detailed results and limitations](../assets/reviews/late-window-comparison-2026-12-03.json).

Fresh four-player response runs used seeds84 and86, the original failing lineup and its slower-seat variant. Both policies passed both rooms:128 native response observations in total, original-edge checks and four exact convergences. Ordinary jitter did not reproduce the original loss; those successes do not erase the failed60-case matrix.

Matched actual-main sustained combat in2/4-player rooms passed under both policies:312 contact-view records,1,017 accepted original-tick input edges, no duplicate/missing callbacks, paired-state or continuous-freeze violations, and exact convergence in all four rooms. The private candidate was run first for4p and second for2p, but these remain independent wall-clock trials, not identical complete packet traces.

| Players | Window ticks | Hit confirmation age p95 ticks | Maximum replay ticks | Peak workload server step ms |
| --- | --- | --- | --- | --- |
| 2 | 12 | 11 | 12 | 4.04 |
| 2 | 16 | 15 | 13 | 3.49 |
| 4 | 12 | 11 | 12 | 5.05 |
| 4 | 16 | 16 | 16 | 8.32 |

The observed event-age p95 increased11→15 ticks in2p and11→16 in4p, approximately67/83ms at60Hz. This is server contact publication age, not measured audible/display delay; transport and presentation remain additional paths. Replay remained inside60 ticks. The table uses actual maxima over active role/position phases; no phase percentiles are averaged. Global probe costs and post-export statuses remain separately retained in the evidence.

A controlled FIFO application-arrival gate then held the first seat1 Jump and all following packets from that socket, including probes, until the edge was14 ticks old. Under12 it was rejected with too-old and the negative-control room failed its edge gate; under16 the original bytes/tick/sequence were accepted and the room passed. Both converged. These two controlled rooms add64 response observations; they are not pooled into the ordinary-jitter comparison. This demonstrates the boundary tradeoff without claiming to reproduce the original clock or transport cause.

Six probe/gate regression tests,26 authority tests and the roster-analysis qualification checks passed. Product defaults were not widened. No full client build/suite was repeated for benchmark-only changes. Raw reports and traces remain under ignored test-results-late-window-2026-12-03/, including the expected failed12-tick control. The original roster failure stays a release blocker.

**Next:** instrument sampling, outgoing FIFO queue/delivery, server receipt and clock estimates around the failed four-player Jump route. Determine whether excessive command age can be removed through clock/transport handling without the measured confirmation penalty. Keep12 as default while deciding; if16 remains necessary, qualify its contact-feedback tradeoff and complete the full roster/reliability matrix before adopting it. Linux, independent-machine WAN and staging remain later gates. No commit, push or deployment.


## Arrival-clock trace and bounded receipt calibration — December 3, 2026

**A reproducible clock-bias mechanism is corrected in targeted tests; production and the12-tick default are unchanged. Full-roster release qualification remains open.** [All three trial phases, startup rejections, incomplete attempt, source hashes and results](../assets/reviews/arrival-calibration-2026-12-03.json).

The trace now joins local polling/preparation, clock estimates, requested/actual FIFO delay, packet delivery and server receipt by epoch/player/tick/sequence. It separately records actual authority logical time and the transport's next-tick serverTick. An important correction to earlier notes: original Jump583 with reply597 was13 ticks behind logical596, not14 behind logical597. It still exceeded acceptance. The previous constructed14-logical-tick boundary test remains valid, but is not an exact timing replay. Original raw evidence is preserved.

Six baseline four-player captures covered seeds84 twice,86 twice,17 and83. Both84 captures retained an approximately6–7-tick low estimate on Abe: a nominal8-tick lead became only1–2 ticks of actual lead. Clocked neutral commands expired after roughly235–242ms FIFO holds, despite preparation below10ms and small post-delivery transit. The existing consistency rule deliberately avoided unstable midpoint jumps, but could retain this biased estimate. The original lost Jump lacked these timestamps; this is an independently reproduced mechanism consistent with its failure, not a claim that every original component is known.

| Phase | Completed rooms | Native control samples | Clocked first-attempt expirations | Startup/unclocked expirations |
| --- | --- | --- | --- | --- |
| Baseline | 6 | 192 | 4 | 32 |
| Receipt observations only | 6 | 192 | 1 | 17 |
| Bounded receipt calibration | 6 | 192 | 0 | 19 |

First-attempt command receipts already provide authenticated server ticks and correlated client-local elapsed intervals. Feeding them through the old estimator alone was insufficient: one clocked neutral expiration remained. The final change adds observeReceipt to CanonicalInputClock. It intersects projected receipt-derived causal ranges, allows only forward midpoint refinement, limits that extra correction by local elapsed ticks, and resets incompatible ranges on genuine correction or epoch cleanup. Original probe validation/clamping remains; required causal corrections are distinct from optional rate-limited refinement. Zero processing time is a conservative RTT bound when command acknowledgements omit processing duration. Retries, stale epochs, malformed replies and reflected timestamps cannot supply new calibration samples. No additional packets are sent. Already-issued commands and their bytes/tick/sequence are unchanged; only future unissued slots can rebase through existing pacing.

The bounded captures had no clocked expiration or measured lost button edge. In the troublesome84 Jump samples Abe had5–6 ticks of real lead instead of1–2. The largest native response was31.4ms. Initial calibration can still show low clock samples and startup/unclocked rejections, retained above; do not interpret warm-control success as first-live-input signoff. The six completed final trials include an unchanged retry of86-b, whose first attempt produced no captured report. Its log/bundle are retained and no correctness inference is made from that attempt.

Actual-main2/4-client jitter combat passed528 original input edges,156 contact-view records, exact convergence, paired/freeze checks and locally observable hitlag sequences. Delayed-defender arms remain unavailable rather than passed. Server event-publication p95 was4/12 ticks in2/4p, under the unchanged12-tick policy. This is not a uniform latency-gain claim: packet timing and the hitlag workload differ from earlier window experiments. Export-time recovery remains separate in the evidence.

Full engine/client/server suites passed1,282/1,697/916 tests respectively, with17 existing skips combined. Engine/server builds, client build, focused clock/epoch/retry checks and four independent trace-analysis tests passed. No production deployment or full new60-lineup matrix occurred.

**Next:** rerun the complete ten-fighter local/online response and reliability matrix with this calibration, including explicit first-live-input checks. Retain any remaining old-edge, visual or timing failures. Linux, independent-machine WAN and controlled staging follow that gate. Do not widen settlement or adopt the16-tick candidate to conceal the original reliability failure.


## Full roster rerun and first-live input gate — December 3, 2026

**The warm-control functional matrix passes; startup reliability and worst-case response remain release blockers. Production is unchanged.** [Counts, timings, original failed commands, source hashes and raw paths](../assets/reviews/roster-startup-2026-12-03.json). No application runtime code, acceptance deadline, commit, push or deployment changed in this pass.

The isolated ten-fighter run completed all60 lineups:12 local and48 canonical online across2/3/4 players, both facings and Move/Attack/Shield/Jump. All1,360 samples and240 matched cells passed, with zero missing cells, delivery reversals, browser errors or unrecovered measured-window edges. All48 online rooms reached exact convergence. This supersedes the earlier59/60 warm-control result for the current code, while preserving that failure and its evidence. A separate seed86 slow-seat2 extension passed all3 four-player lineups,96 extra online observations,80 matched cells and3 convergences; it reused the current local4p baseline.

| Control | Local median / p95 ms | Online median / p95 ms | Online worst ms |
| --- | --- | --- | --- |
| Move | 9.8 / 16.1 | 8.4 / 15.2 | 31.0 |
| Attack | 10.8 / 17.0 | 9.8 / 16.5 | 30.3 |
| Shield | 9.8 / 16.1 | 9.4 / 16.7 | 32.0 |
| Jump | 5.9 / 16.1 | 9.2 / 16.9 | 227.4 |

The four >50ms warm-control outliers were the first-facing Jump in online-211-4p-0,226.1–227.4ms to response and270.4–271.0ms to takeoff across its four views. They are retained, not averaged away. The run had detailed timing disabled, so it does not establish whether pacing, rendering or host scheduling caused that stall.50ms is a diagnostic flag, not an Ultimate timing rule. Typical response and functional success do not sign off the worst case. Whole-capture receipts also contain24 too-old edge receipt records, including setup/outside measured windows and repeated acknowledgements; zero measured-window losses does not mean all startup traffic passed.

The separate corrected startup fixture presses a75ms control through InputManager on the first canonical rendered frame, before clock warm-up. All8 fresh rooms and26 controls were captured; all ten fighters appear, with every control type represented in each room size. This is bounded startup coverage, not every fighter × control × facing. Fighters begin airborne here: Attack and Shield are tested as aerial attack and air dodge, and Jump requires consuming the available double jump rather than crediting an existing airborne state. It uses DOM keyboard events, not physical-controller input or the full main-screen transition.

**Only3/8 startup rooms and18/26 controls passed.** Seven controls had8 original tick/sequence commands rejected as too old, affecting direction, Jump, Shield and an Attack release. Examples include All-Rounder's tick5 direction press at logical18 and Velvet's tick6 Attack release at logical20/22. Prediction could show a fast reaction despite rejection. The eighth failed control was Abe's seed84 four-player direction tap: the first poll occurred approximately133ms after the key event and sampled pressed+released with held0 into one accepted command; no horizontal motion resulted. This is an accepted but ineffective brief hold, separate from command expiration. No not-ready receipt was observed in these captures; the readiness barrier remains a source-level audit target, not a measured cause. All8 rooms still converged with zero browser errors, missing-art frames, resyncs or hard recoveries. Convergence cannot replace input acceptance. Two otherwise accepted startup attacks took146.5 and181.6ms, and another Jump took142.7ms but lost its command.

The first instrumentation attempt is retained separately: its grounded-only action matcher misclassified aerial Attack/Shield, and two three-player offsets selected no case. Corrected scenarios were rerun in a new folder; no product fix or deadline increase occurred between attempts. Do not combine their raw pass rates. The first attempt's real rejected direction press is preserved. Four independent checker tests and the roster-analysis checks passed; fixture syntax and the live Vite browser builds passed. No application suites/builds were repeated for benchmark-only changes.

**Next:** correct first-live pacing/readiness and brief direction-hold sampling while preserving immutable issued commands and the12-tick deadline. Trace the seed2114p Jump stall independently with detailed timing. Rerun the full warm-control matrix, slow-seat extension and startup gate after runtime changes. Linux, independent-machine WAN and controlled staging remain open. Keep production unchanged.


## Calibrated startup barrier and requalification — December 3, 2026

**The first-canonical-frame regression is corrected in the local pilot. Production is unchanged.** [Before/after gates, trace samples, startup tradeoff and source hashes](../assets/reviews/startup-barrier-2026-12-03.json). The previous failed startup reports and 227 ms warm Jump outlier remain preserved. No commit, push or deployment occurred.

The old handshake exposed canonical mode after an individual ready acknowledgement, before its first clock probe. It could spend its fixed startup slots against an unanchored clock, then pause polling. That matches the old ticks 5/6 commands and the observed 133 ms wait which merged a 75 ms direction hold into pressed+released with held 0. CanonicalClientPilot now stays negotiating until a correlated probe is accepted. Since the server rejects probes until all peers are ready, the same check supplies a room-wide readiness barrier and a clock estimate. A rejected probe is retried after 50 ms within a bounded startup deadline. Epoch changes cancel activation. The existing canSample pacing then advances only unissued slots relative to the estimate; neutral prefill and previously issued bytes/tick/sequence remain unchanged. Keyboard semantics, physics, six-to-eight-tick reserve bounds and the 12-tick server deadline are unchanged.

Four new regressions cover delayed, rejected and mismatched startup probes and an epoch changing during the pending reply. Clock-specific unit fixtures explicitly replace the real startup anchor when installing their artificial zero-based timelines. All 1,701 client tests across 105 files and the committed-art client build passed. Engine/server code was unchanged, so their earlier full suite results remain historical rather than a new rerun.

The same eight startup scenarios now pass 8/8 rooms and 26/26 controls, compared with 3/8 and 18/26 previously. Worst response is 31.3 ms. No command was re-dated to rescue a press or release. All rooms converged; missing-art frames, resyncs and hard recoveries remained zero. This verifies the first calibrated canonical frame. It does not test a tap during negotiation. The change moves one successful probe round trip before canonical activation; retained queue-to-first-canonical-frame timings are a handshake measurement, not end-to-end input delay or time from menu confirmation. The first-probe-queue to first-canonical-frame interval was 173–379 ms in these injected-jitter captures; it includes the probe and activation work. Some fighters have already landed by activation, so the fixture matches the actual grounded/airborne state. Full-main countdown/Go behavior needs its own review before release.

The serial full matrix returned **60/60 cases, 1,360 samples and 240 matched cells**; independent coverage gate: passed. Missing cells: 0; delivery reversals: 0; browser errors: 0; unrecovered measured-window edges: 0; exact online convergences: 48/48. The seed 86 slow-seat extension returned 3/3 cases, 96 extra online samples and 80 matched cells against reused current local 4p baselines; gate: passed.

| Control | Local median / p95 ms | Online median / p95 ms | Online worst ms |
| --- | --- | --- | --- |
| Move | 7.1 / 13.6 | 8.4 / 16.5 | 28.5 |
| Attack | 8.5 / 16.6 | 10.0 / 16.0 | 28.8 |
| Shield | 9.4 / 17.1 | 8.7 / 16.4 | 27.0 |
| Jump | 9.4 / 16.7 | 8.4 / 16.9 | 29.6 |

Two additional seed 211, 4p, offset 0 traces passed 64 total control samples in both facings, including 16 Jump samples. The largest traced Jump response was 14.6 ms. The full rerun's worst response was 29.6 ms, with 0 samples above the 50 ms diagnostic flag. Non-reproduction is not a cause or proof of fixing the earlier 227 ms spike; no trace exists for that original event. Same-machine loopback injection, shared browser/host scheduling and the reduced roster fixture still limit the result. It excludes the main camera/HUD/audio, scanout, physical controllers and independent WAN.

**Next:** review the full-main startup/countdown and pause/resume/rejoin activation with deliberate inputs during negotiation, so calibration does not silently move the lost-input problem before the measured gate. Retain and investigate any slow-poll, brief-hold or unexplained Jump stalls with detailed timing. Then complete Linux runtime, independent-machine WAN and controlled staging gates. Do not enable the production pilot or widen 12 ticks on the strength of local coverage alone.


## Full-game negotiation inputs — December 3, 2026

**Observed negotiation-input losses are fixed in the local pilot; production is unchanged.** [Before/after attempts, original command acceptance, timings, convergence and source hashes](../assets/reviews/negotiation-inputs-2026-12-03.json). No commit, push or deployment occurred.

The actual main application reproduced a gap the calibrated-frame fixture could not cover: all eight early75ms taps disappeared during startup, resume or reconnect before any command was sent. InputManager deliberately expires old unpolled keyboard taps after250ms, and can merge a completed direction hold into pressed+released with held0. Waiting for a probe alone therefore moved the gap before canonical activation. The first buffer passed eight probe-delay controls but failed all nine controls when one peer's ready message was also delayed. MatchSession's synchronization pause kept GameClient's paused flag set, so that candidate still did not poll during negotiation. All three attempts are retained.

GameClient now samples unissued input while negotiating, including that readiness pause, without submitting or predicting those samples yet. NegotiationInputs retains the ordered held frames and both edges, with512-frame bounded storage, idle compaction and input suspension and a resync request on overflow. Redundant samples of a control that remains physically held are pruned, without removing press/release edges or shortening a tap that already ended. This prevents a continuing direction from holding later live attacks behind stale frames. Once calibration succeeds, existing canonical pacing drains those samples through CanonicalInputClock; their provisional poll tick/seq are not wire-command identities. No already-issued command is re-dated or changed. Current live samples follow pending frames in order, and the direct path resumes when the buffer drains at idle. Negotiation, menu pause, disconnect, fallback and focus boundaries clear stale samples. The old adoption-time flush moved to the start of negotiation so it cannot discard a new tap arriving during checkpoint decoding.

A probe-only candidate also exposed a post-activation pacing stall: the failed2p held-direction follow-up had10 rendered canonical frames but no input poll for191.9ms, with Attack appearing at192.7ms. The final startup now obtains one correlated receipt over the actual canonical input path using the exact last neutral prefill already registered by readiness. It adds no new slot or command identity. The same follow-up then reacted in13ms for2p and15.3ms for4p. Its delayed probe path could no longer set live timing without an input-path observation. The12-tick deadline, physics and production opt-in defaults are unchanged.

The final full-game cases used real menus, renderer, camera, HUD and audio wiring, plus DOM keyboard events30ms after checkpoint adoption. Ordinary taps lasted75ms; a separate direction was held1500ms through reconnect and followed immediately by a75ms Attack. all clock probes and the last peer's ready message were held350ms by private fixture hooks. This intentionally tests input retention during a long negotiation, not ordinary play latency. Two players used Stage1; four used Stage2's four distinct spawn points to avoid confounding input with overlapping fighters. No debug input or simulation teleport was used.

| Full-game case | Controls | Unique press/release commands | Result |
| --- | --- | --- | --- |
| 2 players | 11 | 22 | Passed |
| 4 players | 15 | 30 | Passed |

All 26 controls covered startup, resume, four live transport reconnects and paused reconnect followed by resume; full-main gate:passed. Every control had exactly one accepted original press and release. Paused KeyZ taps did not replay into attacks. Paused reconnect stayed paused until an explicit resume. Both rooms reached exact complete-checkpoint convergence, with empty input buffers and zero resyncs or hard recoveries afterward. This is same-page socket disconnect/rejoin coverage, not browser refresh. Raw key-to-reaction time was 334.8–773.6ms because the events occurred during the injected handshake delays. From the first canonical rendered frame, the largest reaction delay was 15.3ms. Do not quote the latter as end-to-end network latency or hide the negotiation wait.

The calibrated-frame fixture initially reported one Jump false failure. Its original capture has an airborne checkpoint followed by JUMPSQUAT and upward takeoff after catch-up landed the fighter; both original commands were accepted. The old matcher demanded a double-jump resource loss based on the stale first frame. It now recognizes explicit JUMPSQUAT or DOUBLE_JUMP transitions as well as resource consumption, while still rejecting an already-airborne pose by itself. Original raw reports remain unchanged; separate corrected analysis passed26/26 controls across8 rooms. An affected-case rerun with the corrected matcher passed2/2 controls. A regression test preserves that exact distinction. That earlier process exit1 is retained as an instrumentation failure, not concealed as an all-green raw run. The final fresh capture reran all8 rooms with the corrected matcher and passed26/26 controls. The affected2p case above is a subset of that fresh capture, not additional coverage. Superseded candidate runs were stopped or rejected as stronger backlog/pacing checks exposed gaps; their original reports remain separate from the final totals.

The serial warm-control matrix passed60/60 cases,1360 samples and240 matched cells, with0 missing cells, 0 delivery reversals, 0 lost measured-window edges and48/48 online convergences. The independent gate passed. Worst response was40.3ms; 0 samples exceeded the50ms diagnostic flag. Seed86's slow-seat extension passed3/3 lineups, 96 extra observations and80 matched cells using the current local4p baseline.

All1,717 client tests across107 files and the committed-art client build passed. Sixteen new buffer/integration and startup-receipt tests cover ordered holds/releases, metadata, fresh input behind pending frames, focus cancellation, real menu pause versus readiness pause, overflow and return to the direct path. Five independent startup report checks passed. The first focus test expected no release after blur; that assertion was corrected because the existing safety release prevents stuck input. No engine/server implementation changed, and their earlier suites are not claimed as a fresh rerun.

**Next:** qualify the canonical pilot on Linux and independent machines/WAN, then controlled staging with full-game continuous combat and fresh-page reconnect. Keep the old227ms Jump outlier open for traced reproduction; no causal fix is claimed for it. Repeat these negotiation and warm-control gates for later pacing changes. Keep production unchanged until the remaining release gates pass.

## Linux canonical pilot qualification — December 3, 2026

**Disposition: not qualified for staging. Production unchanged.** The Linux run completed, but startup command loss, a collapsed short direction tap, incomplete hitlag-input coverage and a four-player full-main setup timeout remain open. Passing deterministic and warm-control checks do not waive those failures. [Compact evidence](../assets/reviews/linux-canonical-pilot-2026-12-03.json) · [Reproduction and remaining release gates](../guides/CANONICAL-PILOT-LINUX.md).

The candidate was a filtered snapshot of the current dirty worktree, including untracked runtime source, on a native Linux container filesystem. Environment files were excluded before reading, and `bonney/` was excluded. It ran on Docker Desktop/WSL2, Linux 6.18.58.1, Node 24.22.2, pnpm 11.20.0 and Chrome 158.0.8127.107 with SwiftShader WebGL2 (8,192 texture limit). Container limits were eight CPUs, 8 GiB memory and 1 GiB shared memory, with **no external network or published ports during qualification**. Browser and server shared the host; this is Linux-runtime evidence, not independent-machine, GPU, controller, scanout or WAN signoff. The original image and post-build benchmark-tool overlay are identified separately in the evidence. All eleven original critical source hashes matched before and after the run.

| Check | Result |
| --- | --- |
| Frozen dependency image and committed-art build | Passed. Case-sensitive Linux asset build completed. |
| Windows versus Linux canonical replay | Exact match across all 30 fighter/room-size cases and 5,760 complete-checkpoint fingerprints, including delivery counts. Windows Node 24.13.0 versus Linux Node 24.22.2. |
| Linux Node versus Chrome replay | 30/30 cases, 5,400 ticks; exact fingerprints and browser-to-Node restore passed. |
| Linux scheduler | Active 2p and four simultaneous 4p neutral-driver rooms each sampled 300 ticks over five seconds, approximately 60 Hz, with zero rejected commands. Paused room advanced zero ticks. Worst sampled gap 20.32 ms; neutral-driver p95 cost at most 0.602 ms. CPU was 17.1% of one core for one room and 51.1% for four, versus 0.83% paused. No socket/publication encoding costs or capacity claim. |
| Warm roster matrix | 60/60 lineups, 1,360 observations, 240 matched control cells, no missing cells or FIFO reversals, and 48/48 exact online convergences. Independent checker passed. One diagnostic response above 50 ms: Mrs. Tasselbottom's forward-facing Jump, seed 83, 4p offset 4, 50.6 ms (takeoff 98.1 ms). |
| Seed 86 slow-seat extension | 3/3 lineups, 96 additional observations, 80 matched cells against the same run's local 4p baseline. Independent checker passed. |
| First-canonical startup | 6/8 rooms passed; 24/26 original controls functionally passed. Mr. Wrong's Jump in 4p seed 86 offset 4 and All-Rounder's Attack in 4p seed 83 offset 0 were originally predicted but rejected as too old by authority. Both first deliveries were 13 logical ticks behind, beyond the unchanged 12-tick window. Nine responses exceeded the 50 ms diagnostic flag. |
| Full-main negotiation/reconnect | 2p passed. Corrected 4p assessment passed 13/15 control trials: a resume direction tap collapsed to `held=0, pressed=2, released=2` in one sample and produced no timely movement; fresh Attack behind a reconnect-held direction took 77.1 ms, failing its 50 ms gate. Same-page live/paused rejoin and final exact convergence were exercised; fresh-page reconnect remains open. |
| Two-player sustained combat | All 16 scripted jab/guard/throw phases and exact convergence passed; 271 measured original control edges accepted. Each observer saw the same 26 unique contacts, with zero missing/unmatched callbacks, conflicting packets, incoherent pairs, freeze violations or stale idle reactions. Recorded data contained 124 and 119 paired frames. **Overall failed:** hitlag probe completed 0/4 arms, with two failed and two unavailable. These are incomplete/failed observations, not passes. |
| Four-player sustained combat | Failed before combat: the fourth seat stayed at the joining view while the other seats reached fighter select, then the setup wait timed out. No four-player combat coverage is claimed. The cause is not established. |

The initial unit-test appliance omitted the client contract document, raw fighter fixtures and Playwright's default Chromium executable. Separately, concurrent server suites each rebuilt the same `dist` directory: one build removed atlas PNGs while the other was compacting them. Original failures are retained. The revised portable recipe includes those fixtures and both browsers, explicitly builds the whole workspace, and runs server tests with one worker, preserving both production-serving tests. Follow-up gates passed: engine 1,282 tests plus one existing skip; server 919 plus 13 existing skips across 57 files; client all 1,717 across 107 files. Counts and exits are recorded in the evidence; this is a corrected prerequisite/serialization rerun, not a gameplay fix or a claim that parallel server builds are safe.

The full-main response matcher also had a false positive: it counted hitstun displacement roughly 16 seconds after the collapsed resume tap as its Move response. The matcher now bounds observations to 500 ms after canonical activation and excludes knockback/grab states as directional responses. Five focused checks pass. Reanalysis of the retained capture flags the missed movement rather than hiding it. Original reports remain intact; no gameplay input window, physics, pacing rule or production opt-in changed in this pass.

**Next, before WAN/staging:** trace the two startup original-command rejections through sampling, clock calibration, transport and receipt age without simply widening the late window. Preserve short taps when a software-rendered frame spans both edges; distinguish event capture from deferred queue compaction. Reproduce the fourth-seat joining timeout with lifecycle traces and rerun full-main 4p combat. Complete all hitlag probe arms and rerun negotiation, startup and affected response/reliability gates. The earlier unexplained Windows 227 ms Jump remains open; this run does not explain it.

**Independent-machine WAN remains open:** use separate physical machines and networks, 2/3/4 players, mixed machine performance and real asymmetric RTT/jitter/loss. Compare each seat with its own local baseline and retain original press/release acknowledgements, tick/clock traces, convergence, contact/paired visuals and platform corrections. Include continuous combat, live and paused reconnect, resume, fresh-page recovery and confirmed leave. Docker loopback delay injection does not satisfy this gate.

**Controlled staging remains open and follows the above gates:** prepare matching client/server immutable artifacts and an explicit isolated pilot opt-in; the private in-memory benchmark transform is not deployment wiring. Test the real TLS/WebSocket proxy, cold startup, realistic simultaneous-room CPU/memory/cadence, continuous combat and fresh-page reconnect, with monitoring and rollback ready. Review the artifact and opt-in before enabling anything publicly. Nothing was pushed, deployed or enabled in production during this qualification.

## Linux startup and short-tap repair — December 3, 2026

**Production unchanged.** Startup original-command loss and collapsed keyboard taps were repaired in the opt-in canonical pilot. The complete Linux qualification remains open because four-player input polling still misses the 50 ms response gate, and the earlier hitlag/combat gates remain incomplete. [Dated evidence](../assets/reviews/linux-startup-repair-2026-12-03.json) · [Focused reproduction](../guides/CANONICAL-PILOT-LINUX.md#startup-and-between-poll-tap-regression).

Two mechanisms were involved. InputManager previously represented a keyboard down/up occurring between polls as a neutral sample carrying both edges. Directions and Shield require held state, so accepted edges alone did not produce the intended action. `preserveShortTaps`, enabled only by the canonical GameClient option, now emits a sampled hold/press followed by a release. Face-Attack metadata follows that hold. Legacy defaults are preserved. Tests cover all four directions, Jump/Attack/Shield, gamepad overlap, analog-axis preservation, blur and expiry, and capture through negotiation.

The startup receipt also inherited a low but causally possible probe estimate. The ordinary live receipt correction deliberately slews gradually and allowed no forward correction on its first sample, exposing the first live command before that estimate had recovered. Before activation only, the first correlated neutral receipt can now move the clock forward to the center of its input-path interval. Subsequent live corrections retain their existing bound. No issued command is re-dated and no extra neutral command is allocated. Measured startup RTT also primes the existing six-to-eight-tick transit reserve; neither the 12-tick server deadline nor the eight-tick future allowance changed. RTT remains a bounded heuristic, not an exact one-way measurement.

The reserve-only candidate initially passed two startup matrices but failed a later repeat: Swift's original Jump reached server tick 62 with command tick 48. That failed candidate is retained; reserve seeding alone is **not** the final fix. Deterministic tests reproduce the original rejection boundary and the low-estimate initialization separately, including preservation of counter identity and the live same-time correction limit. The final candidate also fixes an analog-axis guard caught during review; only keyboard direction intent overrides gamepad axes.

The fourth-seat joining timeout was a benchmark setup race. Direct room API calls could run before Splash's 800 ms completion callback, which then observed the newly assigned room URL and entered joining again. Both full-main fixtures now wait for the visible Home control before creating or joining rooms. No application splash timing changed. This corrected prerequisite allowed four-player reconnect coverage to complete; it does not itself close the separate four-player combat/hitlag gate.

Final Linux validation used Node v24.22.2, Chrome 158.0.8127.107 and the same eight-CPU/8 GiB software-rendered container limits as the prior qualification. All source hashes verified before and after the final timing runs; the six runtime files match the current worktree.

| Check | Final result |
| --- | --- |
| Build and tests | Workspace build passed; 1283 engine tests plus 1 existing skip, 13 focused server canonical tests, and all 1739 client tests passed. This is not a fresh rerun of the entire server suite. |
| Repeated startup | Both eight-room 2/3/4p matrices passed: 52/52 controls, with no lost original startup edges. The three previously rejected fighter/seat cases were accepted in both rounds. Response diagnostics remain separate: 10 and 10 observations exceeded 50 ms; maxima 128.0 and 103.4 ms. |
| Full-main negotiation/reconnect | All ten 2p and fourteen 4p startup/resume/rejoin trials passed, including live and paused rejoin and buffered controls. Exact convergence, loaded art and empty deferred queues passed. Fresh Attack behind a held direction was delivered and rendered in both sizes; 4p took 84.8 ms and still failed its unchanged 50 ms gate. |
| Deterministic between-poll tap | The forced 4p resume-Move tap passed with separate held/press and release commands, original server acceptance, timely movement at activation and exact convergence. All fourteen negotiation trials passed in that run too. Its subsequent held-direction Attack took 87.8 ms, retaining the separate timing failure. |
| Warm 4p subset | 9/9 lineups, 288 observations, 80 matched cells and 6/6 exact online convergences passed across all ten fighters, local and seeds 83/86. Independent checker passed with no missing cells or FIFO reversals. 0 responses exceeded the 50 ms diagnostic flag. This is a subset, not a new full 60-lineup signoff. |

The raw final driver correctly exits nonzero because both 4p fresh-Attack timing checks remain failures. In the standard 4p trace, key-to-poll consumed 82.3 ms and poll-to-send 1.8 ms of the 84.8 ms response. This is direct evidence of the render-driven polling wait in that capture, not a claim of a universal cause or GPU/WAN readiness. The startup/tap repair-specific gate passed without overriding the overall pilot gate.

Failed build/test candidates and their raw exits remain separate. The first build failure was a type error in a new gamepad test stub; it was corrected before browser measurements. The filtered Linux image and subsequent explicitly hashed source/test overlays are recorded in the evidence. Runtime input files stayed fixed throughout each candidate's timing jobs. All runs were serial, with no external network or published ports, on the same Docker Desktop/WSL2 host using SwiftShader. These are keyboard/loopback results, not independent Linux hardware, scanout, controller or WAN signoff.

**Next:** address the measured four-player input polling wait while preserving delivery, source metadata and command identity, then complete the hitlag probe arms and rerun sustained 2p/4p combat with the corrected Home-ready setup. Keep the historical 227 ms Windows Jump open; this pass does not explain it. Independent-machine 2/3/4-player WAN, fresh-page recovery and controlled staging remain required after local gates pass. Production defaults, public rendering, deployment and server acceptance windows remain unchanged.

## Linux input polling independent of rendering — December 3, 2026

**Input polling delay reduced; production unchanged.** The canonical pilot samples input from its own timer and keyboard wake-up instead of waiting for the next rendered frame. The existing 50 ms Attack observation gate remains open in the four-client software-rendered capture. [Evidence](../assets/reviews/linux-independent-polling-2026-12-03.json) · [Reproduction and interpretation](../guides/CANONICAL-PILOT-LINUX.md#input-polling-independent-of-rendering).

GameClient now owns one roughly 60 Hz canonical input timer and a coalesced microtask wake after a real keyboard transition. Clock pacing still gates command assignment. Edges sampled while the current slot is closed remain unissued in the existing bounded queue; issued tick/sequence identities are never rewritten. Stop/disconnect/leave clears the timer and invalidates pending wakes. Negotiation, real pause, blur handling and short-tap preservation remain in force. The legacy/default client retains animation-frame sampling without a new timer or keyboard wake callback. Input sampling does **not** invoke render callbacks or drain hit effects to manufacture an earlier response measurement.

Faster input exposed a real walk-off handoff bug. The read-only probe recorded a player in WALK with `isGrounded=false`; the fresh input created `FORWARD_AIR` in grounded ATTACK, and the following airborne tick cancelled it before presentation. Fresh offensive input from airborne locomotion labels now enters AIR_ATTACK. The end-to-end regression failed for all ten fighters before the fix and passed afterward in both facings, including persistence on the next tick. The FSM tests also cover fresh Attack/Special/Grab from each affected locomotion label. No movement or attack-duration constants changed.

The initial startup capture had a separate observation failure: a valid grounded Jump first appeared as ascending AIRBORNE because the independent input loop advanced through its brief squat between rendered frames. The matcher now recognizes that takeoff only when the recorded initial state was grounded, or observes the explicit squat/double-jump evidence. It still rejects pre-existing ascent, ordinary falling, hitstun and unrelated later movement. Seven focused matcher checks pass. The original failed reports are retained rather than rewritten; the final browser matrix was rerun with the corrected matcher.

The final Linux candidate passed the workspace build, 1300 engine tests plus 1 existing skip, all 1746 client tests and 13 focused server canonical tests. The entire server suite was not freshly rerun.

| Check | Result |
| --- | --- |
| Standard 4p Attack after reconnect-held movement | Key-to-poll **82.3 → 0.1 ms**; new poll-to-send 0.6 ms. First observed Attack **84.8 → 65.1 ms**, still failing the unchanged 50 ms gate. Both original edges accepted; exact convergence passed. |
| 2p equivalent | Poll 0.2 ms, poll-to-send 20.7 ms, observed Attack 39.6 ms. All eleven checks passed. |
| Forced between-poll 4p tap | Distinct held/press and release commands, accepted originals, timely Move and exact convergence passed. Its fresh Attack was observed after 64.7 ms with poll 0.1 ms; that 50 ms gate remains failed. |
| Startup | Both eight-room matrices passed, **52/52 controls**, with no lost original startup edges. 4 and 7 observations exceeded the separate 50 ms diagnostic flag; maxima 75.4 and 103.8 ms. |
| Reconnect and short taps | All ten 2p and fourteen standard 4p startup/resume/live-rejoin/paused-rejoin trials passed; all fourteen forced-tap-run trials passed too. Artwork loaded and deferred queues emptied. Only the two 4p fresh-Attack timing checks remain failed. |
| Warm 4p subset | 9/9 lineups across all ten fighters, 288 samples, 80 matched cells, 6/6 exact online convergences and the independent checker passed. No missing cells or FIFO reversals; 4 response samples exceeded 50 ms. This is not a new full 60-lineup signoff. |

The final raw driver correctly exits nonzero for those two rendered-state timing failures. The polling/reliability-specific gate passed without changing that result. In the standard 4p capture, the command was sent 0.7 ms after the key while the Attack pose was first observed after 65.1 ms. This localizes most of the remaining wait after input sending in that capture; it does not prove GPU draw/scanout timing or a universal WAN cause.

The first timer candidate and its read-only diagnostic capture remain under their original output names. The final candidate was a filtered current-worktree snapshot over an isolated Linux image, with explicitly hashed source overlays; it is not presented as a clean checkout or unmodified image. All copied-file hashes verified before and after its serial timing jobs. The current runtime files match that final candidate. No external network or published ports were enabled. Browser rendering used SwiftShader on the same Docker Desktop/WSL2 host, so these timings do not qualify independent-machine WAN, physical controllers, GPU performance or display scanout.

**Next:** trace the remaining input-to-presentation wait and render scheduling in four-client captures, preserving the separate polling, sending and rendered-state measurements and the 50 ms gate. Complete the outstanding hitlag probe arms and sustained 2p/4p combat before independent-machine WAN, fresh-page recovery and controlled staging. The historical unexplained 227 ms Windows Jump remains open. Nothing was pushed, deployed or enabled in production during this pass.

## Linux input-to-presentation repair — December 3, 2026

**The focused local presentation gate passed; production unchanged.** Standard four-player observed Attack response fell from the prior 65.1 ms to **3.6 ms**, passing the unchanged 50 ms gate. [Evidence](../assets/reviews/linux-input-presentation-2026-12-03.json) · [Reproduction](../guides/CANONICAL-PILOT-LINUX.md#canonical-input-to-presentation-checks).

The baseline trace showed two waits: approximately 100 ms between normal draw opportunities in this four-page SwiftShader capture, and Pixi drawing the previous scene before GameClient updated presentation in its separate animation-frame callback. In that like-for-like instrumented baseline, Attack was observed after 91.9 ms and first submitted in a draw after 185.3 ms. This is measured local scheduling evidence, not a claim about every GPU or network.

The opt-in main client now owns one scene presentation handle. Normal updates run at Pixi's high priority before its low-priority draw. Fresh issued local edges and independent face/right-stick source releases invalidate the scene. An owned, coalesced task can present **and invoke the real app.render**, bounded by roughly one 60 Hz interval, instead of waiting for another long animation-frame interval. Idle polling does not request extra draws. A closely following normal update is refreshed within the bounded interval rather than double-advancing immediately or waiting another full delayed frame. Stop/disconnect/leave cancels the task and unsubscribes. No command tick, simulation time, server acceptance window or physics constant changed. Input still has its independent sampler; the default/legacy client does not instantiate this scene service.

| Final Linux check | Result |
| --- | --- |
| Build and client suite | Passed; **1755 tests**, including the 16 scheduler/polling checks. These cover real present-before-draw, coalescing, no idle redraws, bounded refresh, disposal, source-release invalidation and inactive legacy factory. |
| 2p response/reconnect | 8.0 ms observed Attack; 11/11 checks passed. |
| Standard 4p response/reconnect | **3.6 ms** observed Attack, 0.1 ms poll, 0.6 ms key-to-send; 15/15 checks passed. |
| Forced between-poll 4p tap | 4.3 ms fresh Attack; distinct held/press and release, timely Move and all 15 checks passed. |
| Separate traced 4p room | 4.6 ms observed Attack and **4.7 ms first renderer draw submission** carrying that pose; all 15 checks passed. Same probe as the 185.3 ms baseline. Trace overhead is kept separate from uninstrumented rooms. |
| Repeated startup | Both eight-room 2/3/4p matrices passed: **52/52 controls**, no lost original edges. 6 and 10 startup observations exceeded the separate 50 ms diagnostic flag; maxima 109.5 and 190.6 ms. |
| Delivery and lifecycle | All four main rooms had accepted original input edges, exact settled convergence, loaded fighter art and empty deferred queues. Live/paused rejoin, resume and paused-tap discard passed. |

The final driver passed all eight jobs. Source hashes matched before and after serial timing runs, and the current runtime matches the candidate. The full unchanged engine/server suites and the private nine-lineup warm fixture were not repeated: that private fixture does not instantiate the main scene service. The previous simulation hashes still match; its cross-runtime results remain historical reference evidence. The new behavior was exercised in actual full-main scenes with the same artwork, viewport, input sequences and 50 ms gate. A previous focused test run exposed an uninitialized field in prototype-created unit fixtures; the null-safe source guard was corrected before final qualification.

These are headless Linux/SwiftShader results on the same eight-CPU/8 GiB Docker Desktop/WSL2 host, with no external network or published ports. The recorded draw is a renderer call/submission, **not monitor scanout or native GPU signoff**. The cached image and explicit source overlays are recorded, rather than claiming an immutable image or clean checkout. No art assets, public production flag, deployment or hosted revision changed.

**Next:** test sustained 2p/4p combat under jitter with the new presentation cadence: complete all hitlag probe arms, verify paired reactions, frozen poses, and confirmed/predicted-effect deduplication and timing. Then complete native GPU/controller, independent-machine WAN, fresh-page recovery and controlled-staging gates. The historical untraced 227 ms Windows Jump remains open. The overall online-release plan is not closed by this focused result.

## Linux sustained combat and hitlag follow-up — December 3, 2026

**The combat/presentation subset passed; the full hitlag-input gate remains open. Production unchanged.** [Evidence](../assets/reviews/linux-sustained-combat-2026-12-03.json) · [Reproduction](../guides/CANONICAL-PILOT-LINUX.md#sustained-combat-and-hitlag-checks).

Replayed the full-main keyboard workload in isolated Linux 2p and 4p rooms with seed 84, delayed packets and asymmetric uplinks (20/80 ms for 2p; 80/20/20/20 ms for 4p). Each room exercised 16 phases: jabs, Shield, grabs, pummels and four throw directions, alternating the two active roles. The four-player run includes two additional observers; this is not four simultaneous attackers, all-roster coverage or independent-machine WAN signoff.

Found and fixed a redundant keyboard wake: a regular input tick could consume an edge before its queued event microtask. The stale wake then sampled a pure hold into the unissued queue during a pacing wait, delaying a later release. InputManager now exposes whether a keyboard transition remains unconsumed; the canonical wake skips already-consumed transitions. Timer polling still handles held/gamepad input. A regression verifies no stale hold precedes the release. Legacy scheduling, simulation and server deadlines are unchanged.

The hitlag analyzer also assumed preparation could advance at most two model ticks after DOM dispatch. A four-player trace contained all three ordered, accepted samples with positive hitlag, but the first advanced three ticks and was falsely rejected. Removed that arbitrary upper bound; matching still requires the same player/phase, chronological sample order, a sample at or after dispatch, positive sampled hitlag and acceptance of the original tick/sequence. Five analyzer regressions include delayed preparation, missing releases, unaccepted and thawed samples. Earlier nonzero reports are retained.

| Check | Result |
| --- | --- |
| Build/client regression | Workspace build passed; all **1,756 client tests** passed, including ten input-polling regressions. Five hitlag analyzer checks passed. Unchanged engine/server suites were not rerun. |
| 2p combat | All 16 phases and exact settled convergence passed. Each observer confirmed and played **26/26 contacts**, with no missing artwork, pair incoherence, frozen-pose violations, stale idle reactions, duplicate/conflicting packets or missing/unmatched effect callbacks. |
| Final 4p combat | Same 16 phases and **26/26 contacts per observer** passed across all four clients; exact convergence passed. All **248 checked control edges** accepted; no model recovery events. Pair-frame samples per observer: 70, 71, 60 and 54. |
| Hitlag input | Baseline completed 0/4 arms in each room. After the wake fix, 2p completed 2/4 with two unavailable defender arms. A fresh 4p run with the corrected analyzer completed 1/4, failed one (final press sampled after thaw), and left two unavailable. Its raw exit remains nonzero. No unavailable arm counts as completed. |
| Effect visibility | No available-hitlag contact was classified as missed. 2p observers still discovered 10 and 11 contacts after live hitlag expired; the two active 4p observers had 9 and 10. Additional observers showed 18 historical recovery contacts each. Exact-once confirmed callbacks do not prove every predicted effect or native visual timing is qualified. |

The filtered source snapshot and initial/candidate manifests are retained with raw output under `test-results-linux-combat-*`. Candidate runtime hashes verified before and after its serial build/combat jobs. The final 4p rerun changed the analyzer only, not runtime or built assets. Tests used Chrome 158 SwiftShader / Node 24 inside an eight-CPU, 8 GiB Docker Desktop/WSL2 container with no external network or published ports. No source/art deployment or production flag changed.

**Next:** move the hitlag probe to an explicit post-preparation sampling boundary and distinguish insufficient live hitlag from an actual lost or delayed edge without forcing simulation state or relaxing the frozen-sample requirement. Retest attacker and defender arms, then broaden jitter seeds and simultaneous four-player combat. Native GPU/controller, independent-machine WAN, fresh-page recovery and controlled staging remain open, as does the historical untraced 227 ms Windows Jump. This pass does not close the online release plan.

Startup/reconnect regression after the wake fix: eight startup cases passed **26/26 controls**, with five observations above the separate 50 ms startup diagnostic flag. Four-player negotiation, pause/resume and live/paused rejoin passed; fresh Attack after held-movement reconnect was observed at **5.5 ms**. These are separate runs from sustained combat. Documentation check passed 1,629 relative links in 74 Markdown files.

## Linux hitlag command-entry and queue drain — December 3, 2026

**Fixed a measured unissued-input queue delay. Both started hitlag arms now pass in the final 2p and 4p runs; defender coverage remains unavailable under this delay profile. Production unchanged.** [Evidence](../assets/reviews/linux-hitlag-command-entry-2026-12-03.json) · [Reproduction](../guides/CANONICAL-PILOT-LINUX.md#hitlag-command-entry-and-drain-checks).

The probe now observes prepared outgoing commands, rather than dispatching from `canSample`. It dispatches the next native keyboard edge only after observing the preceding edge in an actual command. Each dispatch records the command sequence that preceded it; matching requires a later sequence, ordered samples, positive command-entry hitlag and original server acceptance. No model step or game state is forced. Five driver tests cover ordering, no same-command self-match, phase boundaries, waiting for real edges and retaining thawed observations.

That probe exposed a real queue delay. `NegotiationInputs.take` appended the current live sample every time it drained a queued edge, even when the live held/analog/source state was identical to the queue tail. A queued Shield press manufactured another Shield hold; a later release waited behind it. Releasing then manufactured neutral samples ahead of the next press. The trace captured a release delayed behind two such holds, entering after thaw. The drain now skips appending an identical trailing state when there are no fresh edges, shortcuts or attack-aim payload. It preserves captured tap duration, analog changes, face/right-stick source transitions and original assigned command identities. Eight queue and ten polling tests passed, including the new successive Shield-edge and analog/source regressions. This changes only the canonical unissued queue, not physics or server windows.

A separate false failure came from inspecting only the post-tick counter. `RollbackMatch` advances command tick T from checkpoint T−1, and the FSM checks positive hitlag before advancing hitstop. A command entering with hitlag **1** therefore executes during the final frozen tick even though the post-tick counter is **0**. The capture now records the retained T−1 command-entry counter alongside the post-tick counter. The analyzer requires positive entry evidence, rejects missing entry evidence in the new schema, and rejects entry zero even if the post-tick value is positive. It preserves legacy post-tick analysis for older traces. Eight analyzer tests passed. The retained nonzero report and its separate entry-based reanalysis distinguish that measurement correction from a new runtime result.

| Final check | Result |
| --- | --- |
| Build and regressions | Workspace build passed, **1,758 Linux client tests** passed, and all **13 probe/analyzer tests** passed on Windows Node. No engine/server simulation code changed; those unchanged suites were not rerun. |
| 2p seed 84, 20/80 ms uplinks | All 16 combat phases passed. Both started press–release–press arms sampled frozen and accepted; two defender arms had zero prepared frozen samples. Raw room passed. |
| Fresh 4p seed 84, 80/20/20/20 ms uplinks | All 16 combat phases passed; **288 checked control edges accepted**, zero rejected checked edges. Both started arms completed, zero failed; two defender arms unavailable. Raw room passed with exact settled convergence. |
| Pairing, art and effects | Final rooms confirmed and played **26/26 contacts per observer**. No missing artwork, incoherent pairs, frozen-pose violations, stale idle reactions, duplicate/conflicting packets or missing/unmatched effect callbacks. No resync/hard-recovery events. |
| Remaining visibility | Final active 4p observers each discovered ten contacts after live hitlag expired. Extra observers showed 17 and 18 historical recovery contacts; one further contact expired before discovery. No available-hitlag contact was classified as missed. This does not qualify every predicted effect or native display timing. |

Startup regression passed **26/26 controls** across eight rooms, with 6 observations above the separate 50 ms startup diagnostic flag. All 15 four-player negotiation/pause/rejoin checks passed; fresh reconnect Attack was observed after **1.9 ms**. Timing jobs ran serially. Source manifests verified before and after the final driver.


The first browser attempt failed because Vite did not expose a named export from the local CommonJS driver; the helper now uses an ES module shared with its Node tests. That setup failure and subsequent failed/pre-fix runs are retained under `test-results-linux-hitlag-*`. A fresh full snapshot copy also failed on a Windows asset copy before qualification, so this pass explicitly used the cached Linux image plus hashed current source overlays; it is not a clean-checkout or immutable-image result. Tests stayed inside the isolated eight-CPU/8 GiB Linux/SwiftShader container with no external network or published ports. No commit, push, deployment or production flag changed.

**Next:** investigate late remote contact discovery and obtain defender-side frozen-input coverage without forcing state, extending hitlag or counting unavailable arms as passed. The jitter fixture's raw gate allows half the arms unavailable; strict all-arm completion is still false. Then broaden seeds and exercise simultaneous four-player combat (this run used two fighters plus two observers). Native GPU/controller, independent-machine WAN, fresh-page recovery, controlled staging and the historical untraced 227 ms Windows Jump remain separate open gates.

Documentation recovery: a Windows default-encoding failure truncated this untracked plan during the update. Historical sections were reconstructed from saved maintenance scripts and retained evidence, then the prior and current follow-ups restored with atomic UTF-8 writes. The recovery is not asserted byte-identical; its provenance and preserved backup are recorded in the evidence above. All 1,631 linked paths/anchors across 74 Markdown files passed afterward.

## Remote contact causality and defender control — December 3, 2026

**Defender hitlag input coverage passed in an unthrottled control: 4/4 arms, none unavailable. The injected jitter profile still delivers remote attacks after their live freeze windows. No runtime or production change.** [Evidence](../assets/reviews/linux-remote-contact-causality-2026-12-03.json) · [Reproduction](../guides/CANONICAL-PILOT-LINUX.md#remote-contact-causality-checks).

The previous exports retained first rendered contact discovery but dropped the command-relay and packet-transit arrays. The sustained capture now exports both, plus a read-only first-model-availability trace after normal preparation, command delivery and authority reconciliation. This separates issue-to-relay, relay-to-model and model-to-render-observation intervals. It never advances the model or creates a render callback. Payload/epoch compatibility and unknown evidence are explicit; signed intervals remain visible when authority reveals a contact before its input relay. Five pure analyzer tests cover clock conversion, unknown evidence, payload/epoch mismatches, authority-before-command and zero-hitlag exclusion.

The fresh workspace build and serial two-/four-player jitter rooms passed with source hashes verified before and after. Both rooms completed all 16 phases, all 26 contacts per observer, original checked-edge acceptance, coherent paired poses, visible artwork, exact-once confirmed callbacks and exact settled convergence. Both started arms completed; each jitter room retained two unavailable defender arms. The four-player run still used two active fighters and two observers, not four simultaneous attackers.

| Measurement | Result |
| --- | --- |
| Defender issue-to-relay under injected jitter | Per-defender medians **247–328 ms in 2p**, **275–308 ms in 4p**. This starts at a prepared command, not the physical key. |
| Downstream command residence in the injected FIFO | Per-view p95 approximately **201–220 ms**. The fixture combines bounded per-packet delays and FIFO blocking; these are not deployed-host RTT measurements. |
| Model-side expiration | Each active defender first knew all **9/9 hitlag-bearing contacts** after their live freeze expired. Both extra 4p observers first knew all 18/18 hitlag-bearing contacts after expiration. Four throw-release events per role have no hitlag and are excluded from expired-freeze counts. |
| Render observation | Additional model-to-first-render-observation delay remains, especially in four-page SwiftShader. Full-view p95 was about 31 ms in 2p and 72–100 ms in 4p. Role subsets can have larger tails. Those intervals include diagnostic overhead and do not measure scanout. |
| Unthrottled 2p control | All **4/4 press–release–press arms** completed, including both defender roles, with **zero unavailable/failed arms**. All **246 checked control edges** accepted; all combat checks and exact convergence passed. No defender hitlag-bearing contact was expired at first model availability. |

The unthrottled control distinguishes unavailable causal windows from a general defender-input failure. Under the stress profile, the command itself arrives at or beyond the freeze's end in every measured defender case; changing draw order alone cannot recreate an earlier gameplay input opportunity. Some owner echo relays arrive after already-predicted contacts and must not be interpreted as owner response delay. Aggregate render or relay percentiles must not be added as though they describe the same contact. Tiny negative cross-browser intervals are retained as clock-resolution uncertainty.

This pass changes only private benchmark instrumentation and analysis. The existing 1,758-test client runtime gate is historical reference; it was not rerun for this instrumentation-only pass. No physics, hitlag length, input lead, server deadline, transport ordering, production flag, asset, commit, push or deployment changed. Extending hitlag, widening acceptance or bypassing FIFO would conceal rather than resolve this causal limit. The analyzer keeps authoritative-before-relay discoveries and all unknowns visible.

**Next:** broaden the supported latency/jitter envelope and seeds, including four active fighters, while retaining the unthrottled defender control. Use the measured envelope to evaluate bounded late-contact presentation and transport candidates without restarting finished owner reactions, inventing past inputs or sacrificing local response. Native GPU/controller, independent-machine WAN, fresh-page recovery and controlled staging remain open, along with the historical untraced 227 ms Windows Jump. Jitter-room strict all-arm completion remains false; the control's full coverage does not waive it.

## Concurrent four-player latency envelope — December 3, 2026

**The functional matrix passed, including concurrent four-participant combat. Visual signoff remains open: two observer Shield contacts skipped available hitlag in the unthrottled 4p case. No runtime or production change.** [Evidence](../assets/reviews/linux-latency-envelope-2026-12-03.json) · [Reproduction](../guides/CANONICAL-PILOT-LINUX.md#concurrent-four-player-envelope).

Added a native-keyboard prelude with two spatially separated pairs. Slots 0 and 2 jab, grab, pummel and throw while slots 1 and 3 defend/react. All four issue inputs. Every client must record both holder/victim pairs active together; an independent frame review checks the exact expected slot-to-victim links and four distinct participants. The prelude adds six contacts and four checks before the existing 16-phase workload, so each four-player observer must account for 32 contacts. This is concurrent two-pair coverage, not four-way trades, role-complete combat or every fighter matchup.

The private fixture now accepts a bounded jitter scale from 0 through 1. It scales the entire injected per-packet delay, including base uplinks, the existing jitter pattern, occasional spikes, downstream packets and acknowledgements; FIFO ordering is preserved. Scale zero in the driver disables injection. These are synthetic profiles, not calibrated real-network RTT/bandwidth conditions. Different seeds at each scale mean this pass samples profiles; it does not isolate a universal latency threshold.

| Room/profile | Checked control samples accepted | Hitlag arms completed / failed / unavailable | Result |
| --- | --- | --- | --- |
| 2p unthrottled, seed 84 | 236/236 | 4 / 0 / 0 | Functional and strict hitlag pass |
| 4p unthrottled, seed 84 | 354/354 | 4 / 0 / 0 | Functional/strict input pass; two visual misses below |
| 4p quarter scale, seed 17 | 348/348 | 4 / 0 / 0 | Functional and strict hitlag pass |
| 4p half scale, seed 83 | 338/338 | 3 / 0 / 1 | Functional pass; strict hitlag coverage incomplete |
| 4p full scale, seed 86 | 384/384 | 2 / 0 / 2 | Functional pass; strict hitlag coverage incomplete |

All **1,660 checked control samples** accepted. All five rooms converged exactly. Each 4p observer confirmed/played 32/32 contacts, and both 2p observers accounted for 26/26. Correct concurrent pair frames were present on every 4p client in every profile; all four participants had prelude input edges. There were no missing fighter bodies, incoherent pairs, stale victim reactions, frozen-pose changes, duplicate/conflicting effect packets, missing/unmatched confirmed callbacks or model recovery events. The full build and all six driver jobs passed, with source hashes verified before and after serial execution. Eighteen probe/analyzer regressions and FIFO-order checks passed separately. Unchanged full client/engine/server suites were not rerun for these private fixture-only changes.

### Newly exposed observer Shield-contact skip

The raw room gate does not require every available-hitlag visual, so a raw pass is not visual release signoff. In the unthrottled 4p control, observer seats 2 and 3 each missed a guarded Jab's available freeze. At discovery, the model had two and three hitlag ticks remaining, but both displayed actors were still at historical guard ticks 4531 and 2811. The next captured frames, 96 and 102 ms later, jumped to ticks 4559 and 2842, past contact ticks 4553 and 2834 and their four-tick freezes. No frozen frame for those contacts appeared in the following 1,500 ms. The captured endpoints are 28/31 ticks apart; they do not imply the simulation itself stepped incorrectly. Confirmed feedback still played exactly once.

This localizes the new visual gap to historical guard/pair presentation handoff under four-page rendering load, separately from command delivery after hitlag on stressed routes. The other profiles had no available-missed classifications in these single runs, but retained expired-before-discovery contacts. Neither the passing controls nor the quarter-scale sample close the WAN or native GPU gates. Evidence and all raw reports remain under test-results-linux-latency-envelope-2026-12-03; no previous failure was overwritten.

**Next:** trace and fix the two observer guard-to-contact presentation jumps, preserving local input response and preventing finished owner reactions from restarting. Rerun this matrix with explicit available-hitlag visual checks. Then rotate attacker/victim roles and add cross-pair interactions and same-seed latency comparisons before native GPU/controller, independent-machine WAN, fresh-page recovery and controlled staging. The historical untraced 227 ms Windows Jump remains open. Production is unchanged; this pass changes only benchmark tooling and documentation.

## Observer contact handoff repair — December 3, 2026

**The missed-visual subset passed: every final room showed known available hitlag, with no missed/deferred/unknown visual contacts. Overall reliability remains failed in one half-strength run; production unchanged.** [Evidence, original failure and repeat](../assets/reviews/linux-observer-contact-handoff-2026-12-03.json) · [Reproduction](../guides/CANONICAL-PILOT-LINUX.md#observer-contact-handoff-gate).

The two earlier observer Shield skips were RemoteRecovery lag-budget aborts, not GuardPlayback activity: guard counters were zero. An active historical cursor consumed discovery of a newer remote contact without selecting it. It then advanced too slowly, crossed the unchanged 24-tick history budget, and snapped to the live head past the contact's recorded freeze.

Remote-only catch-up can now advance to a newer known contact at that lag boundary. The contact must be beyond the last displayed tick; eligible history, bounded position change, local-player exclusion, proximity and stock checks remain. While ordinary catch-up can still reach a contact, its discovery stays pending rather than being consumed. Normal intermediate frames and the existing contact/landing barriers are preserved. A contact at the live head hands back to live presentation immediately. No new hitlag timer, gameplay rewind, server rule, local input delay or larger history budget was added. Newly distinct Shield contacts can be shown during active catch-up even if the previous historical Shield pose was an older impact; an already displayed contact is not restarted.

Two regressions cover historical and live-head handoffs, snapshot immutability and no repeated playback. The first regression failed before the fix (cursor 15 instead of contact 35). An initial broader handoff skipped a normal intermediate frame; it was restricted to the lag boundary before qualification. The old one-tick contact and landing regressions still pass. All **31 focused recovery/guard tests**, **1,760 client tests**, the workspace build and **21 pure probe/analyzer/gate tests** passed. Unchanged engine/server suites were not rerun. A preliminary matrix was interrupted to include the live-head boundary test; it is retained separately and is not final qualification.

### Explicit visual gate and final matrix

The new opt-in ETH_AVAILABLE_HITLAG_GATE checks all observers. It fails known available contacts that never render a frozen sample and any unknown/unmeasured contact. A recorded later historical frozen frame is retained as deferred coverage; expired-before-discovery and zero-hitlag contacts stay separate. The earlier raw-pass 4p control correctly fails this checker for the two original skips. The latency-envelope driver now enables it and runs the full client suite before its serial rooms.

| Case | Raw room | Available-hitlag visual gate | Unaccepted checked controls | Hitlag arms: completed / failed / unavailable |
| --- | --- | --- | --- | --- |
| 2p-control | Passed | Passed | 0 | 4 / 0 / 0 |
| 4p-control | Passed | Passed | 0 | 4 / 0 / 0 |
| 4p-quarter-seed17 | Passed | Passed | 0 | 3 / 0 / 1 |
| 4p-half-seed83 | FAILED | Passed | 5 | 2 / 0 / 2 |
| 4p-full-seed86 | Passed | Passed | 0 | 2 / 0 / 2 |

Every final visual gate passed with **zero missed, deferred or unknown contacts**. The 4p rooms retained 32/32 confirmed/played contacts per observer, coherent simultaneous pairs and fighter artwork; the 2p control retained 26/26. All rooms converged exactly. Source hashes matched before/after the final driver and after the separate repeat. These are instrumented Linux/SwiftShader runs on the same eight-CPU/eight-GiB host, not native GPU/WAN signoff.

### Reliability failure remains a release blocker

The first half-strength seed-83 run remains nonzero. Five positioning input samples from one client had no accepted original identity, and seats 0/1/2 recorded **1/1/4 hard recoveries** in round-0-position after the concurrent prelude. Captured model heads were 71–83 ticks beyond their confirmed anchors before recovery. Matching press receipts include too-old rejection beyond the unchanged 12-tick server window. Despite complete effects and eventual convergence, this is an active-play reliability failure.

The exact same profile and seed were repeated serially without source changes: raw room, controls, available-hitlag visuals and convergence passed, with zero unaccepted samples or hard recoveries. That demonstrates an intermittent result, not a resolved cause. Fixed random seeds do not make browser/OS scheduling deterministic. The repeat does not overwrite the failed run, and the overall seven-job driver remains failed. Its relationship to this presentation change has not been established; do not label it unrelated or enable the candidate in production.

**Next:** trace the half-strength clock/authority gap and recovery transition with issued-command/deadline evidence, reproduce the rejected original positioning inputs, and compare the preceding presentation implementation if needed. Resolve that reliability gate before rotating roles/cross-pair interactions, same-seed latency comparisons, native GPU/controller, independent-machine WAN, fresh-page recovery or controlled staging. The historical untraced 227 ms Windows Jump and unavailable stressed defender windows remain open. No commit, push, deployment or production flag changed.

## Authority-bounded prediction and stalled delivery — December 3, 2026

**Added a missing prediction safety bound and validated it under a controlled authority hold. New repeat runs had no unaccepted controls, hard recoveries or visual misses, but the original intermittent late-input cause is not fully resolved and one raw hitlag probe still failed. Production unchanged.** [Evidence and raw outcomes](../assets/reviews/linux-authority-prediction-budget-2026-12-03.json) · [Reproduction](../guides/CANONICAL-PILOT-LINUX.md#authority-budget-and-held-delivery).

The previous half-strength failure's authority delivery callbacks spent up to approximately 582/617/552 ms queued on the three affected clients during round-0-position. Those values exceed the nominal scaled delay and include JavaScript timer scheduling, FIFO blocking and callback processing; they do not prove that a physical network introduced that latency. The recorded predicted heads were 71–83 ticks beyond confirmed authority, exceeding the unchanged 60-tick replay budget. Five original input identities had no acceptance. Both late delivery and optimistic prediction need separate handling; the available trace did not retain per-edge upstream queue timing or the complete receipt/authority timeline.

### Prediction guard

CanonicalClientPilot now uses one shared client replay-budget constant for model construction and pacing. Before advancing unissued counters, canSample checks the proposed tick against the latest accepted authoritative checkpoint plus 60 ticks. A clock estimate alone cannot authorize prediction beyond that recoverable base. It waits while probes/authority reception continue, leaves already-issued identities untouched, and resumes when fresh authority allows it. Existing unissued keyboard buffering retains press/release order. The normal six-to-eight-tick transit reserve, server late/future allowances, simulation and physics are unchanged. This can pause prediction during sufficiently delayed authority; it is not a guarantee of local response under arbitrary delivery stalls.

A regression first demonstrated the missing guard: a clock observation at tick 100 allowed a new command despite authority remaining at tick zero. The fix keeps unissued tick/sequence counters unchanged, then resumes with the original sequence relation after a valid tick-100 anchor arrives. The existing stall test now supplies that authority rather than assuming a clock sample alone makes the replay safe. All **63 focused clock/queue/polling tests**, the full **1,761-client-test suite**, full build and **21 pure analysis/probe/gate tests** passed. The first Linux build caught access to a private model field; the implementation uses the already accepted client authority snapshot instead. That failed preflight remains preserved. No engine/server implementation changed or full engine/server suite was rerun.

### Repeat results

| Case | Raw result | Checked controls accepted | Maximum sampled head-minus-confirmed gap by seat | Hitlag arms completed / failed / unavailable |
| --- | --- | --- | --- | --- |
| 4p-control | Passed | 374/374 | 49/49/50/51 | 4 / 0 / 0 |
| half83-a | FAILED: hitlag window | 382/382 | 40/35/37/36 | 2 / 1 / 1 |
| half83-b | Passed | 350/350 | 40/39/36/38 | 3 / 0 / 1 |

All three rooms had zero hard recoveries, zero unaccepted checked controls, passing available-hitlag visual gates and exact settled convergence. The normal runs did not reach the new authority budget (zero guard waits), so their success alone does not demonstrate the guard caused the prior intermittent failure to disappear.

The first half-strength run remains a raw failure. Its defender probe first saw only two post-tick hitlag ticks: press and release entered frozen ticks, but the third press entered after thaw. All original controls were accepted. This is distinct from the earlier five unaccepted inputs/six hard recoveries, and was not reclassified or waived. The seven-job driver remains nonzero because of that probe result.

Startup passed **26/26 controls across eight rooms**, with 7 observations above the separate 50 ms startup diagnostic flag. All **15** negotiation/pause/reconnect checks passed; fresh reconnect Attack was observed after **1.9 ms**. These callback timings do not measure physical scanout. Source hashes verified before/after the serial driver.

### Controlled authority hold

A separate four-player control held only application dispatch of authoritative checkpoints for **1,400 ms**, while commands/probes and server simulation continued. It deliberately does not model a FIFO network outage. The candidate stopped at model tick **529** with confirmed tick **469**, exactly the 60-tick bound, leaving next unissued tick 530. An actual keyboard Attack tap was buffered during the wait, then issued as original commands at ticks/sequences **574/574** and **576/576** after authority resumed. Both were accepted; all **338/338** checked controls passed. The guard recorded **42 waits**, with zero hard recoveries, full 4/4 hitlag control coverage, no visual misses and exact convergence. Runtime/source verification passed again after this test. No assigned command was re-dated.

The private trace now exports authority-arrival before/after state, pacing, probe-clock changes, correlated receipt refinements and sampled confirmed ticks. This pass used same-host Linux/SwiftShader with eight CPU/eight GiB, a cached image with hashed overlays, no external network and no published ports. Physical gamepad transitions during long waits, native GPU behavior, independent-machine WAN, fresh-page recovery and staging remain open.

**Next:** capture per-edge upstream enqueue/timer/delivery times and authority batch processing costs, then reproduce controlled callback/FIFO stalls against the unchanged server deadline. Determine whether obsolete authority work or other browser scheduling is delaying inputs before changing transport behavior. Keep the new bounded prediction invariant, accepted-original identity checks and explicit visual gate. The old intermittent late-input failure and stressed hitlag-window coverage remain open; two passing reliability repeats do not establish universal reliability. No commit, push, deployment or production flag changed.

## Delivery-stage tracing and uplink calibration — December 3, 2026

**Found and corrected a test-harness timing confound, without changing game runtime or production. A controlled browser stall rejected an edge with browser-timer uplink emulation but the same fault preserved acceptance with server-side emulated uplink. Raw hitlag-window failures remain visible.** [Timing decomposition, exact identities and raw outcomes](../assets/reviews/linux-delivery-stage-calibration-2026-12-03.json) · [Reproduction](../guides/CANONICAL-PILOT-LINUX.md#delivery-stage-calibration).

### Trace coverage

The private packet fixture now records requested delay, timer-ready time/lateness, FIFO waiting and callback duration. An optional ready observer on OrderedDelayQueue distinguishes timer lateness from a packet that became ready but waited behind an earlier callback. Its deterministic test includes an earlier callback consuming 35 ms while a later ready packet waits, preserving FIFO order. Input edges carry player/tick/sequence through queued delivery and retry attempts; compact traces now retain those edges rather than dropping all input transit rows. Server receipt summaries retain same-host wall time, while authority traces measure decode/replay dispatch separately from later diagnostic inspection.

Three stage-analysis tests verify exact identity joins, retry retention, timing accounting and unknown evidence. Three shared-pattern tests verify deterministic up/down counter independence and profile bounds. All traced packets satisfied the timing accounting check within 0.5 ms. The workspace build and FIFO checks passed. No game source changed; the existing 1,761-test client result is historical reference, not a fresh full-suite run for this benchmark-only change.

### Controlled old-mode result

The old fixture delayed upstream traffic with a browser main-thread timer **before** calling socket.packet. In the half-strength seed-83 fault case, a 450 ms busy-loop was deliberately scheduled after a positioning press entered that simulated queue. Tick/sequence **1171/1171** requested **17.5 ms** of delay but was emitted after **478.7 ms**: **461.2 ms timer lateness**, no FIFO wait for that attempt. The server rejected it **22 ticks old**, outside the unchanged 12-tick window. The same identity's retry was already expired and also rejected. Do not re-date such commands to obtain acceptance.

The ordinary runs around it had zero unaccepted controls or hard recoveries. One raw control passed; the other retained a hitlag probe-window failure. The forced-stall room completed paired combat, effects, convergence and the visual gate, but correctly failed control acceptance. All four model prediction gaps stayed within the new 60-tick limit. Individual authority callback p95 was approximately 10–11 ms; the forced run's callback maximum was approximately 20 ms. That does not attribute the injected 450 ms block to normal authority code. Callbacks include benchmark instrumentation, and unmeasured batches must not be inferred by summing unrelated percentiles.

### Server-owned uplink comparison

Added opt-in ETH_UPLINK_AT_SERVER=1. Browser packets are emitted immediately; the isolated server fixture applies the same deterministic bounded delay and FIFO ordering before gameplay handlers run. Both endpoints share the pattern implementation. Downstream delivery remains on the browser thread, where handler scheduling is part of presentation latency. The legacy mode remains available for explicit pre-send/application-stall experiments and historical comparison; no production transport or server acceptance rule changes.

| Server-owned uplink run | Checked controls accepted | Hard recoveries | Visual gate | Raw result |
| --- | --- | --- | --- | --- |
| Half-strength seed 83 control | 380/380 | 0 | Passed | Failed: hitlag window |
| Same profile with browser stall | 360/360 | 0 | Passed | Failed: hitlag window |

In the stalled comparison, the tagged positioning edge at tick/sequence **1100/1100** requested the same **17.5 ms** delay. Server fixture delivery took **16.6 ms** (sub-millisecond timer quantization is kept signed), at server tick 1095. The original identity was accepted approximately **433.3 ms before the browser unblocked**. Same-host wall-clock conversion is sufficient for that large interval; it is not a cross-machine synchronization protocol. Native network submission can progress while the main JS thread is blocked, whereas the old pre-emit timer cannot.

This establishes a confound in the old simulated-uplink deadline evidence. It does not prove that every earlier uncontrolled failure was a harness artifact, that real application stalls are harmless, or that deployed WAN latency is solved. The server proxy runs still failed the unchanged hitlag-input gate: 3 completed/1 failed/0 unavailable, and 2 completed/1 failed/1 unavailable, respectively. Their raw nonzero outcomes are retained; neither driver claims release success. Both source manifests verified before and after the serial runs. All tests remained isolated Linux/SwiftShader, eight CPU/eight GiB, no external network or published ports.

**Next:** rerun the supported latency matrix using server-owned uplink timing, with the authority prediction bound, accepted-original identity checks and explicit visual gate. Keep browser pre-send stalls as a separately named fault category. Use the recorded authority-processing and FIFO spans to justify any batching optimization before changing runtime code. Remaining stressed hitlag coverage, role/cross-pair checks, native GPU/controllers, independent-machine WAN, fresh-page recovery and controlled staging stay open; so does the historical untraced 227 ms Windows Jump. No commit, push, deployment or production flag changed.

## Server-owned uplink matrix — December 4, 2026

**Controls through half-strength jitter passed. Full-strength qualification remains failed: an observation gap was repaired, then the follow-up exposed four unaccepted too-future inputs. Production unchanged.** [Matrix, trace-gap evidence and exact rejected identities](../assets/reviews/linux-server-uplink-matrix-2026-12-04.json) · [Reproduction](../guides/CANONICAL-PILOT-LINUX.md#server-owned-uplink-matrix).

Reran the entire serial latency-envelope driver with ETH_UPLINK_AT_SERVER=1. The full build and all **1,761 client tests** passed. The isolated server applied upstream delay before gameplay handling; all jitter reports contained server-side edge timing and zero nonzero browser-side upstream delays, so there was no accidental double injection. Source hashes verified before and after the original seven-job run.

| Original matrix case | Raw result | Checked control samples accepted | Hitlag arms completed / failed / unavailable |
| --- | --- | --- | --- |
| 2p-control | Passed | 208/208 | 4 / 0 / 0 |
| 4p-control | Passed | 386/386 | 4 / 0 / 0 |
| 4p-quarter-seed17 | Passed | 372/372 | 4 / 0 / 0 |
| 4p-half-seed83 | Passed | 334/334 | 4 / 0 / 0 |
| 4p-full-seed86 | FAILED: unknown visual trace | 310/310 | 2 / 0 / 2 |

All **1,610 checked control samples** in that original matrix accepted; all five rooms completed combat with exact convergence and no hard recoveries. Four-player observers accounted for 32/32 contacts, coherent concurrent slot 0→1 and 2→3 pairs, and fighter artwork. Prediction stayed at most 58 ticks beyond confirmed authority, inside the existing 60-tick bound. Only the full-strength raw visual gate failed. The scaled server residence p95 values were approximately 50/101/200 ms for quarter/half/full profiles; these are fixture queue measurements, not geographical RTT guarantees. Different seeds/scales and single runs do not establish an isolated latency threshold.

### Repair to retained observation evidence

The full-strength contact at tick 4167 had a matching first-model record at head 4192 with remaining hitlag [0,0]. Its next render was head 4200, age 33, outside the render diagnostic's 32-tick scan. The record was therefore incorrectly labelled unobserved even though model discovery was captured. The original raw failure remains preserved rather than rewritten as a pass.

The private observation layer now caches measured initial hitlag with first-model discovery and carries unseen records across render gaps, bounded to the existing 120-tick retention horizon. It retains the original discovery time/head and counters, marks retained evidence explicitly, deduplicates exact event identity, and excludes foreign epochs or over-retention records. It does not add a model tick, start hitlag, create a render frame or alter game presentation. In particular, a cached contact that was available but never shown still fails the visual gate. Four new tests cover the 32-tick crossing, deduplication/epoch/retention safety, expired evidence without a claimed frozen frame, and preserved failure of genuinely available-but-unshown contact. All **31 pure probe/analysis/gate tests** and FIFO checks passed. No game runtime source changed in this pass; the full client/build run preceded this benchmark-only correction.

### Full-strength follow-up exposed clock optimism

The fresh full-strength seed-86 follow-up used the corrected observer and server-owned uplink. Its visual gate passed with zero missed, unknown or deferred contacts; five retained observations were captured across clients. It did **not** complete the combat fixture: the second role's first jab never connected, ending after 12 completed checks and 19/32 contacts per observer. Four of 284 checked samples had no accepted original identity. The failed sample set contains Attack press/release and Shield press/release in r0-s1-jab0. There were no hard recoveries, and sampled prediction remained within 60 ticks. The run is not counted as a successful replacement for the original failed case.

For example, tick/sequence **4397/4397** was sampled with estimated server tick 4390, lead 8 and confirmed authority 4347. Its server-proxy delays were only approximately **59 ms** and **57 ms** on two attempts. Gameplay receipts rejected it as **too-future** at server ticks **4379** and **4385**, respectively: 18 and 12 ticks ahead of the receiver, beyond the unchanged future allowance of eight. Another rejected command was 17 ticks ahead. This is distinct from the earlier browser pre-emit timer confound and from outrunning the confirmed replay budget. Being within 60 ticks of authority does not guarantee an input is inside the receiver's future window.

The trace narrows the next issue to optimistic issuance/clock feedback and retry timing under asymmetric delays. It does not yet establish which clock observation introduced the bias; do not blame authority processing or widen the server window without that evidence. The follow-up source check passed. The original matrix and this follow-up both remain nonzero in the preserved raw reports. No commit, push, deployment or production flag changed.

**Next:** trace the clock/receipt corrections immediately before the too-future commands, then constrain unissued scheduling or retry timing using validated rejection feedback. Preserve already-issued tick/sequence identities, the eight-tick future allowance, the 12-tick late allowance, the 60-tick replay budget and local response. Reproduce the exact failure class and retest full-strength server-owned uplink before broader role/cross-pair, native GPU/controllers, independent-machine WAN, fresh-page recovery and staging. Stressed hitlag coverage and the historical untraced 227 ms Windows Jump remain open.


## Clock and issuance feedback — December 4, 2026

**Clock feedback corrected in the opt-in candidate; all checked inputs accepted in two full-strength rooms. Overall jitter signoff remains open because the first room missed one available hitlag visual. Production unchanged.** [Dated evidence](../assets/reviews/linux-clock-feedback-2026-12-04.json).

The receipt interval projected its prior lower bound forward at 60 Hz using browser elapsed time. That is not a valid lower bound when server logical progress slows or stalls. It also refined only upward, leaving optimistic estimates inside a wide RTT interval without downward rejection feedback. Receipt lower bounds now remain historical monotonic observations; the upper bound retains the existing elapsed-time limit. A validated first-attempt too-future receipt permits downward refinement toward the interval center, bounded to one tick per elapsed tick and at most one tick per observation. Same-time batches share that allowance. The midpoint is still an estimate, not an exact half-RTT/one-way measurement. Regular accepted receipts do not enable this downward refinement.

Only the estimate and consequent unissued scheduling change. Assigned ticks, sequences, payloads, retries and server handling remain unchanged, as do future allowance 8, late allowance 12 and replay budget 60. Regression coverage checks a stalled-server lower bound, downward refinement while an estimate is still causally possible, same-time batch limits, immutable commands and validated receipt routing. Full Linux build passed; final full client suite passed **1,763 tests**; full engine suite passed **1,301 with one existing skip**. The strengthened test-only additions followed the first matrix; runtime source was identical across both stressed runs. Source manifests verified before/after both serial drivers, with a final source check retained separately.

| Case | Checked controls accepted | Raw outcome | Hitlag completed / failed / unavailable |
| --- | --- | --- | --- |
| 2p control | 250/250 | Passed | 4 / 0 / 0 |
| 4p control | 382/382 | Passed | 4 / 0 / 0 |
| 4p quarter seed 17 | 374/374 | Passed | 4 / 0 / 0 |
| 4p half seed 83 | 350/350 | Passed | 4 / 0 / 0 |
| 4p full seed 86, first | 370/370 | FAILED visual gate | 2 / 0 / 2 |
| 4p full seed 86, repeat | 348/348 | Passed | 2 / 0 / 2 |

All six rooms completed combat and converged exactly with no hard recoveries. The first full-strength room had maximum sampled head/confirmed gaps 49/48/46/46, inside 60. Its visual failure was a seat-0 jab at tick 2881: discovered age 3, initial hitlag 7, remaining 4, classified available-missed. There were no unknown/deferred contacts. The repeat passed the unchanged visual gate; it does not supersede the failed raw run. Both used server-owned uplink with no nonzero browser upstream delay, approximately 200 ms p95 server queue residence, and coherent simultaneous two-pair coverage. They are single-host Linux/SwiftShader fixtures, not WAN signoff.

Checked-input acceptance is not zero packet rejection. First/repeat full-strength receipt-attempt totals included **653/714 too-future** and **83/95 too-old** replies, with no rejected button edges in either summary. Counts include repeated and neutral submissions; they must remain visible rather than be described as all traffic accepted. The former unrecovered Attack/Shield edge failure did not recur in these two runs, but larger seed/role coverage is still required.

The separate four-player negotiation/response room passed all **15 checks**, with no lost edges, no paused-tap leak and exact convergence. Fresh live Attack response was **3.3 ms**; maximum response after canonical activation was **47.4 ms**. Those negotiation trials deliberately delayed probes and include startup, pause/resume and same-page live/paused rejoin; their hundreds-of-milliseconds wall-time negotiation waits are not normal live action response. They are not full-strength jitter, physical-controller, fresh-page reload or independent-machine tests.

**Next:** trace the available-but-unshown jab at tick 2881 and fix its presentation handoff without weakening the visual gate. Retest full-strength seeds/roles while retaining attempt-level rejection counts and unavailable hitlag coverage. Native GPU/controllers, independent-machine WAN, fresh-page recovery and controlled staging remain open, as does the historical untraced 227 ms Windows Jump. No commit, push, deployment or production default changed.


## Fresh jab contact drawing — December 4, 2026

**Fixed the opt-in candidate's contact-to-draw handoff. Two four-player full-strength seed-86 rooms and one two-player full-strength seed-83 room passed the original visual gate, with no missed, unknown or deferred contacts. Production unchanged.** [Evidence and raw-output locations](../assets/reviews/linux-jab-contact-draw-2026-12-04.json).

### Cause and change

Revisited the preserved failed seat-0 jab at tick 2881. The prepare observer discovered the matching damage contact at head 2884, time 60214.6 ms, with initial hitlag [7,7] and remaining [4,4]. The last draw was at head 2879, time 60192.4 ms. The next draw did not occur until head 2888, time 60290.2 ms: **75.6 ms after discovery**. By that draw, rollback had changed the speculative contact to a shield/parry version with different damage and hitlag. The later parry freeze does not prove the earlier matching damage-contact visual was shown. The previous raw failure and its strict event-version classification remain preserved.

The canonical input preparation path now requests the existing bounded real-draw scheduler when it discovers an unexpired contact between animation frames. The short scan covers the last 12 ticks; requests deduplicate tick/ordinal/participants/move identity and are pruned after 64 ticks and cleared on presentation lifecycle reset. An already requested contact revision cannot keep requesting the same visual. Missing timing, expired hitlag and resync state do not request a draw. The request does not render a historical snapshot, add hitlag, change simulation, restore a finished reaction or commit speculative effects. It coalesces through the existing 60 Hz presentation scheduler; idle input polling still does not request draws. The hook is wired only for the opt-in canonical client.

One new regression covers fresh held-input contact discovery, deduplication across damage revisions, expired reactions, resync and missing timing. Existing scheduler tests retain real-draw coalescing, no idle draws, lifecycle cancellation and present-before-draw ordering. Linux build and **all 1,764 client tests** passed. Engine/server runtime did not change in this pass; their suites were not repeated. The prior full engine result remains 1,301 passed with one existing skip.

### Full-strength results

| Room | Checked controls accepted | Visual missed / unknown / deferred | Hitlag arms completed / failed / unavailable | Raw result |
| --- | --- | --- | --- | --- |
| 4p full seed 86, A | 372/372 | 0 / 0 / 0 | 2 / 0 / 2 | Passed |
| 4p full seed 86, B | 334/334 | 0 / 0 / 0 | 2 / 0 / 2 | Passed |
| 2p full seed 83 | 216/216 | 0 / 0 / 0 | 2 / 0 / 2 | Passed |

All three rooms completed combat, showed fighter artwork, converged with exact complete checkpoint fingerprints, and had no hard recoveries. Maximum sampled head/confirmed gaps were 50/46/44/45, 49/47/49/45 and 45/47, inside the existing 60-tick bound. Four-player rooms retained simultaneous two-pair coverage. Server-owned upstream delay was enabled, p95 queue residence was about 200 ms, and there were no nonzero browser upstream delays. Source manifests verified before and after all six serial jobs. The hashes of both available-hitlag-gate.cjs and canonical-combat-analysis.cjs match the preceding failed matrix: **neither the visual gate nor its analyzer changed**.

Attempt-level rejections remain visible: the three rooms recorded 733/609/28 too-future and 93/74/5 too-old receipt attempts. Each four-player room's deliberate initial-stall Attack had one too-future attempt at nine ticks ahead; both recovered the same original command identity. There were no unrecovered checked controls. A passing checked-control gate is not a claim that every packet attempt accepted. Each room had two unavailable hitlag probe windows, which remain unavailable rather than passed. Expired-before-discovery contacts also remain separately classified.

The separate four-player negotiation room passed **all 15 checks**, with no lost edges or paused-tap leak and exact convergence. Fresh live Attack responded in **3.0 ms**; the maximum response after canonical activation was **17.2 ms**. Startup/pause/rejoin trials deliberately include probe-delayed negotiation waits; they are not live WAN response measurements. This is same-page transport rejoin, not fresh-page recovery.

**Next:** broaden full-strength seeds, attack roles and cross-pair interactions, obtain the missing stressed hitlag input-probe coverage, and retain attempt-rejection and response measurements. Native GPU/controllers, independent-machine WAN, fresh-page recovery and controlled staging remain open, alongside the historical untraced 227 ms Windows Jump. These single-host Linux/SwiftShader runs do not close those release gates. No commit, push, deployment, server deadline, input identity or production default changed.


## Cross-pair seeds and hitlag input coverage — December 4, 2026

**Completed all eight attacker/defender hitlag input roles in one full-strength cross-pair room. The broader matrix is NOT qualified: a frozen state-frame rewind and additional seed-83 contact/probe failures remain open. Production unchanged.** [All ten raw outcomes, per-edge evidence and freeze diagnostic](../assets/reviews/linux-cross-pair-hitlag-2026-12-04.json).

Expanded the private sustained fixture to two selectable ordered pairs (ETH_COMBAT_PAIRS), two rounds and both attack roles. Four-player simultaneous jab/grab/pummel/throw setup uses those same pair assignments. Every observer captured at least one actual frame with both exact intended holder/victim pairs for all tested configurations. Seed 86 exercised 2↔3 and 0↔1; seed 17 exercised 0↔3 and 2↔1; seed 83 attempted 0↔2 and 3↔1 but its sustained workload remains incomplete. Concurrent setup coverage is not complete free-for-all or all-roster signoff.

The original short jab windows remain recorded as unavailable on defenders. Added an explicit natural single-contact forward-smash probe to provide longer hitlag. It uses a temporary simulated analog direction with native keyboard Attack and Shield; it never edits player state, hitlag counters or assigned commands. It disconnects the temporary pad after the smash and during cleanup so subsequent keyboard positioning is not overridden by neutral analog axes. Explicit probe checks now contribute to expectedArms; the existing ordered frozen-sample/original-identity acceptance predicates are unchanged. The stronger supplemental requirement is completed=8, failed=0, unavailable=0, not merely the existing jitter minimum.

### Retained results

| Run / fixture stage | Raw result | Checked inputs accepted | Hitlag completed / failed / unavailable | Qualification finding |
| --- | --- | --- | --- | --- |
| Seed 86, two jab rounds, pairs 2–3 / 0–1 | Passed | 662/662 | 4 / 0 / 4 | All 36 checks and 58 contacts per observer; short defender windows still unavailable |
| Seed 17, single-smash trial | FAILED | 736/736 | 7 / 0 / 1 | 57/58 contacts; two continuity violations |
| Seed 83, single-smash trial | FAILED | 492/492 | 4 / 0 / 2 | Partial workload, contact/setup timeout |
| Seed 17, confirmed-contact probe | FAILED | 749/749 | **8 / 0 / 0** | All 36 checks and 58/58 contacts; one frozen state-frame rewind |
| Seed 83, confirmed-contact probe | FAILED | 187/187 | 2 / 0 / 0 | Partial workload, facing setup did not settle |
| Seed 83, temporary pad disconnected after probe | FAILED | 274/274 | 2 / 1 / 1 | Partial workload, expected confirmed smash absent; one probe thawed during its ordered edges |

Four earlier setup/charge trials also failed and remain in the evidence file: the keyboard attempt selected up tilt rather than smash; the analog attempt selected smash but never met the long-charge checkpoint. Those are not successful gameplay qualifications. A later trial used a speculative percent increase as its contact precondition; the final fixture requires the actual confirmed smash event because Shield probing can revise a predicted damage contact into a valid parry. Exact expected contact counts and all downstream gates remain intact. Long-charge behavior under this stress is not signed off, and no runtime cause is established here.

Across all ten diagnostic/qualification attempts, **3,697/3,697 checked original input samples accepted**, and every available-hitlag visual gate passed with no missed, unknown or deferred contacts. That does not make the matrix pass: only one raw room passed all its gates. Preliminary failures, unavailable windows, failed probe sequences, attempt-level neutral/retry rejections, partial workloads and the successful coverage room's continuity failure remain separately visible. All five serial batch source checks passed before and after execution. The final source manifest is preserved with the final raw output. These are cached-image overlays, not clean immutable checkout or WAN runs.

### Completed missing probe coverage, retained continuity failure

In the full seed-17 confirmed-contact room, all four slots completed native Shield press–release–press as both attacker and defender: **8/8 arms, all three command-entry hitlag counters positive and all original tick/sequence identities accepted**. Every observer received and played all 58 authoritative contacts, with exact checkpoint convergence, no missing artwork and no hard recoveries. This closes the previously missing per-role sample evidence for that room, not reliability across every stressed seed or the short jab window.

The unchanged sustained continuity gate still failed on observer seat 0 during r0-s3-heavy0. Slot 3 was ATTACK/FORWARD_SMASH: head 4585→4586, state frame **24→19**, hitlag **16→9**. The artwork rectangle stayed **539,1580,186,217**. Thus the trace establishes a state-counter rewind during positive hitlag; it does not by itself prove a changed drawing or visible pixel jump. Keep the strict failure until replay/presentation evidence explains and resolves it. The available-hitlag gate, hitlag visual analyzer and sustained continuity analyzer hashes all match the prior baseline.

The final seed-83 failure remains independent. Its slot-0 defender probe first sampled positive hitlag 17, then its press entered frozen, but release/second press were sampled after the model had thawed. The matcher correctly rejected the sequence. The room timed out waiting for the expected confirmed FORWARD_SMASH in the next attack role after 12 completed checks; 19 contacts per observer is partial coverage, not a replacement for 58. Restoring native keyboard input removed the leaked analog fixture condition but did not turn this into a pass.

### Validation and next step

Only benchmark code changed in this pass. Linux builds passed; **17 probe/matcher/visual-gate tests** passed, including explicit probe counting and rejection of thawed or unaccepted edges. Client/engine/server runtime did not change, so their full suites were not rerun; the preceding 1,764-client-test result remains the latest full client gate. No production flag, server window, replay budget, input identity, commit, push or deployment changed.

**Next:** trace the frozen state-frame rewind against rollback revisions and drawing selection, then trace seed-83's disappearing/revised smash contact and mid-probe thaw. Resolve those failures before repeating complete cross-pair seed-17/83 rooms with all-eight-arm coverage and every existing gate. Long-charge stress remains open. Native GPU/controllers, independent-machine WAN, fresh-page recovery, controlled staging and the historical untraced 227 ms Windows Jump remain separate release gates.


## Frozen attack pose and stationary smash corrections — December 4, 2026

**Both final full-strength cross-pair rooms passed every unchanged gate, including all eight hitlag input arms per room. The frozen state-frame rewind and the defined seed-83 contact/probe regressions are resolved in this opt-in candidate. Production unchanged.** [Final and earlier candidate evidence](../assets/reviews/linux-frame-contact-fix-2026-12-04.json).

### Causes and fixes

The original slot-3 forward-smash correction replaced a predicted contact at tick 4584 with a contact at 4579 while hitlag was still positive. The render state frame changed 24→19 and hitlag 16→9; its attack drawing rectangle stayed the same. Charge-extension corrections explain why the drawing phase can match while the raw state counter rewinds. The first candidate handled an unchanged contact tick but still failed two equivalent earlier-contact revisions in seed 83. Those raw failures remain preserved; they prompted the exact earlier-tick regression and the final correction.

AttackFreezePresentation now retains only the detached rendered attack stateFrame and chargeFrames through continuous hitlag for the same move/contact, including replacement by an earlier contact with the same participants and move identity. It uses each fighter's actual presentation tick. Missing history, thaw, elapsed freeze, reset, stock/damage/move/state changes or a later new contact permit the current pose. Grabs and paired-pose/release presentation are excluded. Physics, positions, authoritative/checkpoint data, input assignment, hitlag counters, damage and action timing are untouched. Retaining frame and charge together preserves the drawing's normalized attack phase; the current simulation pose resumes on thaw. The input probes still read raw model/checkpoint hitlag, not these render-only fields.

The seed-83 missing smash had a separate fixture cause. Its supposed stationary analog smash also supplied horizontal movement: the attacker moved from x657.07 at tick 4202 to x616.82 at 4214 while the defender remained at x634.24, crossing through the target before the hit. The probe now uses right-stick smash intent with neutral movement axes, releases the simulated stick, and disconnects the temporary pad after the strike and in cleanup. Attack/Shield keyboard controls and every acceptance gate remain. It waits for the confirmed smash event, so an actual parry is a contact rather than a misleading damage-only timeout. No player position, velocity, contact result or hitlag is forced by the fixture. This correction qualifies the stationary-smash probe, not dash-to-smash movement or physical-controller behavior.

### Final serial Linux qualification

| Full-strength room | Workload checks | Checked original inputs accepted | Contacts per observer | Hitlag completed / failed / unavailable | Freeze violations, all observers | Raw result |
| --- | --- | --- | --- | --- | --- | --- |
| Seed 17, pairs 0↔3 / 2↔1 | 36 | 678/678 | 58/58 | 8 / 0 / 0 | 0 / 0 / 0 / 0 | Passed |
| Seed 83, pairs 0↔2 / 3↔1 | 36 | 698/698 | 58/58 | 8 / 0 / 0 | 0 / 0 / 0 / 0 | Passed |

All **16 arms / 48 ordered press–release–press samples** had positive command-entry hitlag and accepted original identities. Every observer rendered the exact intended concurrent holder/victim pairs. Both rooms converged with exact complete checkpoint fingerprints, had no hard recoveries or missing fighter artwork, and passed the available-hitlag visual gate with zero missed, unknown or deferred contacts. Maximum sampled head/confirmed gaps were 51/52/50/47 and 54/47/46/44, inside 60. The server-owned upstream fixture remained enabled at full strength, with no nonzero browser-side upstream delay.

Receipt-attempt rejections remain visible: seeds 17/83 recorded 1,087/1,252 too-future and 120/136 too-old replies. The seed-83 initial-stall Attack and one positioning direction had rejected attempts at nine ticks ahead, then recovered their original identities. All **1,376 checked inputs** accepted. This is not zero packet rejection or a geographical RTT guarantee. The future/late windows remain 8/12, replay budget 60, and assigned tick/sequence values unchanged.

The full Linux build and **1,773 client tests** passed, including nine new presentation tests for exact earlier-contact revision, same-contact correction, model-field isolation, thaw/new-contact/reset safety and invalid history. Server and simulation source hashes match the preceding baseline; their unchanged suites were not rerun. Available-hitlag gate, hitlag visual analyzer, sustained continuity analyzer and frozen-input matcher hashes also match that baseline. Source manifests verified before and after the final seven-job serial run; the final manifest and all raw traces are retained. Earlier failed build/candidate runs were not rewritten as passes.

The separate four-player negotiation/response fixture passed all **15 checks**, with no lost edges or paused-tap leak and exact convergence. Fresh live Attack responded in **4.0 ms**; maximum response after canonical activation was **42.2 ms**. Deliberately delayed startup/pause/rejoin negotiation waits remain separate from normal live action timing. This is same-page reconnect on loopback, not fresh-page recovery or WAN testing.

**Next:** audit sustained smash charging and both release orders under full-strength jitter using stationary inputs, then rerun the relevant response/reliability gate. The earlier long-charge checkpoint was not signed off by these briefly held smash probes. Broader roster/free-for-all, native GPU/controllers, independent-machine WAN, fresh-page recovery, controlled staging and the historical untraced 227 ms Windows Jump remain open. These finite Linux/SwiftShader samples close the defined cross-pair regressions, not overall production readiness. No commit, push, deployment or production default changed.


## Sustained charge intent and release audit — December 4, 2026

**Fixed a real premature remote charge release caused by missing-input expiry in the opt-in canonical candidate. Final sustained-charge, release-order, observer, cross-pair reliability and response gates passed. Production unchanged.** [Source verification, exact command checkpoints, observer timelines and retained results](../assets/reviews/linux-sustained-charge-2026-12-04.json).

### Findings and bounded runtime fix

An initial four-player seed-83 audit passed 16 hold/release cases. Exact checkpoint tracing then passed both two- and four-player release matrices. A three-player wall-time assertion failed even though its actual owner-release command at tick 870 correctly changed source face→released with charge staying **41→41**. The test compared a charge snapshot taken before browser event dispatch with a later snapshot; that included intervening held-input ticks. Replaced that inference with the stricter applied-command checkpoint rule, captured both source releases, and retained the original failed run.

A separate observer audit found a real issue: in the two-player phase charge-s0--1-stick-face, the observer displayed source released at head tick **1119**, charge 41, while the owner's right stick was still held. The owner release was actually assigned to **1121**, where charge **45→45** and source stick→released were correct. The initiating client was correct; the remote prediction had treated a missing-input interval as a physical release. The six-tick held-input expiry could end a smash charge before the real release arrived.

RollbackMatch now has an explicit preserveChargeIntent option, **disabled by default**, enabled identically by CanonicalClientPilot and CanonicalServerAuthority. After ordinary held input expires, it preserves only an active smash's authenticated owner-source flag while the last actual sample explicitly held that source and is at most **SMASH_CHARGE_MAX_FRAMES (60 ticks)** old. The inferred input retains zero buttons, zero edges and no movement axes. Only FORWARD_SMASH, UP_SMASH and DOWN_SMASH already in ATTACK qualify. The existing charge cap executes the attack; this does not permit indefinite charging. A real owner release, interrupted/finished move or expired bound ends the inference. Non-owner release cannot end or take over the charge.

General movement/input expiry remains **six ticks**. The default rollback policy, legacy production path, GameEngine charge rules, future/late windows **8/12**, replay budget **60**, actual command history, tick/sequence identities and wire protocol remain unchanged. No inferred command is inserted or transmitted. Five new core regressions cover both owner sources, explicit release while the other source stays held, default expiry, movement expiry, full-cap completion and exact convergence after a late real release. Canonical client and server must use the same policy when testing or eventually staging this candidate.

The reliability rerun also exposed a later version of the frozen-pose correction: an ATTACK frame changed **22→25** while hitlag changed **15→17**, with the same drawing rectangle. AttackFreezePresentation now identifies a replaced contact in either timing direction by checking that the old event disappeared and the move's normalized frame/charge phase is unchanged. It retains the detached rendered frame/charge pair through that correction, leaves actual hitlag untouched, and permits a distinct later hit when the old event still exists. The new regression covers increased actual hitlag and a later replacement without suppressing a genuinely new contact.

A native-facing setup failure was also retained. Short standing direction taps could dash the attacker through its opponent and reverse the desired direction again. The stationary contact setup now uses real crouch plus direction inputs and releases both before combat; crouch prevents setup movement. It does not assign position, facing or state. No contact-count, frozen-input, presentation or acceptance gate was loosened.

### Final full-strength results

| Profile | Hold/release or cap cases | Exact ownership errors | Observer checks / premature ends | Checked inputs accepted | Raw result |
| --- | --- | --- | --- | --- | --- |
| 4p seed 83, 80/20/20/20 uplinks | 16 release-order cases | 0 | 48 / 0 | 98/98 | Passed |
| 2p seed 17, 80/20 uplinks | 16 release-order cases | 0 | 16 / 0 | 99/99 | Passed |
| 3p seed 86, 80/20/20 uplinks | 16 release-order cases | 0 | 32 / 0 | 97/97 | Passed |
| 4p seed 83, held full charge | 8 cap/execution cases | 0 | 24 / 0 | 49/49 | Passed |

The **48 release-order cases** cover both source owners, face-first and stick-first release, both requested facings and the slow/fast endpoints. All **96 source-release commands** were checked against their actual pre-command and applied checkpoints: the owner release stops accumulation on that tick, the other release permits accumulation while the owner remains held, and an ended charge cannot resume. The eight full-hold cases reached exactly **60**, produced a real active hitbox/contact, and returned to idle while controls were still held without an immediate retrigger. Observers were allowed to finish naturally before ending those phases. All **120 observer checks** showed charging, had no premature end, and observed its end within the existing replay bound. Maximum observer end delay was **29 canonical presented ticks**; this is a logical-timeline measure, not a hardware input-to-display wall-clock result.

The separate four-player seed-83 cross-pair rerun completed all **36 checks**, **58 contacts per observer** and **8/8 frozen-input arms** with zero failed/unavailable arms, zero freeze-continuity violations, no missing artwork/hard recoveries and exact checkpoint convergence. All **670 checked inputs** accepted. The unchanged visual gate passed with **zero missed, zero unknown and one deferred recovery**; that contact was shown later in retained history, not removed from the evidence. Combined final charge/reliability checks accepted **1,013/1,013 original samples**. Receipt-attempt rejections and recovered retry identities remain in the JSON; checked acceptance is not zero packet rejection.

### Response, validation and remaining work

All **15 negotiation/response/reconnect checks** passed with no lost input edges or paused-tap leak and exact convergence. Fresh live Attack response was **2.9 ms**. Buffered startup Move/Attack took **64.8/62.8 ms after canonical activation**; their total negotiation-inclusive waits were 311.7/309.3 ms. These two over-50-ms startup measurements remain a follow-up rather than being hidden by the fresh-input pass. This fixture uses delayed negotiation probes on loopback, separately from the full-strength charge profiles; it is same-page transport rejoin, not fresh-page recovery or WAN.

The final serial build passed, as did **1,306 engine tests with one existing skip**, **1,774 client tests**, **34 focused canonical server tests** and **14 audit tests**. Source hashes verified before and after all eleven final jobs. Available-hitlag, visual analysis, sustained continuity, frozen-input matching and control-acceptance hashes match the previous baseline. Initial partial/failed setup and wall-time runs remain retained. Tests were isolated Linux/SwiftShader, eight CPU/eight GiB, network none/no published ports, using a cached image with verified source overlays rather than a clean immutable checkout.

Online sampling used simulated source axes and native keyboard controls, with forward/right-stick and up/face smashes. The deterministic engine charge suite covers side/up/down, both sources/facings and all ten fighters; this does not establish a full-roster physical-controller online matrix. Native GPU/controller, independent-machine WAN, fresh-page recovery and controlled staging gates remain open, along with the historical untraced 227 ms Windows Jump.

**Next:** trace the buffered startup handoff around the 64.8/62.8 ms measurements, separate sampling/negotiation waits from presentation, then rerun the relevant startup/response checks before controlled staging. Keep the charge-source policy paired across client/server and production defaults off. No commit, push or deployment occurred.


## Buffered startup activation handoff — December 4, 2026

Fixed the opt-in canonical client's timer wait before issuing already-buffered startup inputs. Production remains unchanged. [Dated evidence](../assets/reviews/linux-startup-activation-2026-12-04.json).

### Trace and change

The retained prior run showed about 50 ms between the first canonical frame and the first buffered poll; Move/Attack then appeared after 64.8/62.8 ms. Those older values were measured from the first canonical frame, despite the earlier section calling that activation. They were not measured from the actual mode switch. A new observational hook records the validated canonical activation independently of rendering, plus input calls, polling, issuance and real renderer submission times. A fresh old-runtime baseline did not reproduce the 50 ms outlier: startup Move/Attack first issuance waited 12.6/14.5 ms, with response 26.2/21.0 ms after actual activation. Timing is variable; the baseline does not establish a constant 50 ms cost.

Previously, negotiation consumed native pending edges into NegotiationInputs, but successful activation had no wake for that existing queue. The next interval could wait behind initial rendering. CanonicalClientPilot now announces activation only after the existing validated readiness/probe/receipt handoff. GameClient immediately drains one eligible unissued intent through the existing inputTick path, also handling ready-before-loop and paused-then-resumed ordering. It resets accumulated polling debt to avoid a catch-up burst. Pause and canSample pacing gates remain authoritative; denied slots retain unissued intent. Idle activation emits nothing. This does not synthesize a drawing or bypass the real presentation scheduler.

No assigned tick/sequence, command record, wire message, server deadline, replay budget or simulation rule changed. Legacy defaults remain off for this pilot. Unit regressions cover one-shot activation, ordered press/release, accumulated debt, idle/paused/pacing behavior and ready-before-loop ordering.

### Serial Linux results

| Repeat | Startup Move response / draw submission end | Startup Attack response / draw submission end | Negotiation/reconnect checks |
| --- | --- | --- | --- |
| 1 | 4.2 / 4.6 ms | 3.3 / 3.9 ms | 15/15 |
| 2 | 2.6 / 3.2 ms | 4.1 / 4.6 ms | 15/15 |
| 3 | 5.0 / 5.4 ms | 3.4 / 3.8 ms | 15/15 |

Times start at actual validated activation. Buffered Move/Attack issuance was 1.3–3.7/1.7–2.5 ms. Across all buffered actions and phases the maximum response was 39.9 ms. Fresh live Attack while holding Move also passed its existing 50 ms gate in every repeat. All three rooms retained ordered accepted press/release identities, no paused-tap leak, complete artwork and exact checkpoint convergence. Deliberately delayed readiness/probes still make total key-to-action waits much larger; those waits are retained separately.

The response checker now rejects pre-activation poses and observes at most 500 ms after actual activation; older fixtures without that timestamp retain their first-frame fallback. Buffered Move/Attack additionally require at most 50 ms from actual activation, rather than accepting zero from an already-changed first frame. Draw end is CPU renderer submission completion, not physical display latency.

The separate first-canonical-frame keyboard matrix passed all eight rooms and 26 controls across 2/3/4 players, with accepted press/releases, artwork and exact convergence. It retained six over-50-ms fresh-input flags (50.1–76.2 ms), including Move 52.5 ms and Attack 51.4 ms. Five were sampled within 6.4–10.4 ms and spent another 41.4–68.8 ms reaching an observed frame; one Shield waited 56.1 ms before issuance. These fresh events occur after activation and do not exercise the queue handoff fixed above. Frame-gap p95 reached 96.7 ms in a flagged room, while renderer submission cost p95 stayed at most 1.4 ms. The traces distinguish issuance from observation, but do not yet attribute all remaining wall time to a specific scheduler/GPU cause. Functional success is not a universal response-performance pass.

Build passed; all 1,778 client tests and seven response-window assertions passed. Windows focused tests also passed 60/60. Full engine/server suites were not repeated because simulation/server code did not change in this pass; their previous results remain above. All source hashes verified before and after the seven serial Linux jobs. Raw baseline, repeats, startup reports, build/test logs and source manifests remain in the named test-results directories. The cached Linux image used verified source overlays, not a clean immutable checkout.

**Next:** trace the six post-activation first-frame response flags through pacing, preparation and actual frame scheduling, then rerun the affected four-player seeds without relaxing gates. Native GPU/controllers, independent-machine WAN, fresh-page recovery, controlled staging and the historical untraced Windows Jump remain open. No commit, push or deployment occurred.


## Fresh-input scheduling trace — December 4, 2026

**Partial fix; the response/reliability gate remains open. Production unchanged.** [Dated evidence, original flags and retained failures](../assets/reviews/linux-fresh-input-2026-12-04.json).

### Six-flag trace and corrections

The prior six measurements split into one 56.1 ms key-to-issuance wait and five 6.4–10.4 ms issuance costs followed by 41.4–68.8 ms until an observed frame. The small roster/startup fixture omitted main.ts's createCanonicalPresentation integration and used plain rAF. It also dispatched its synthetic key inside the rendering callback. That could make the key wait through the rest of the same browser task; it was not a normal independently delivered keyboard event.

The fixture now runs the shipped createCanonicalPresentationLoop against Pixi's ticker, presents at HIGH priority and updates/draws the actual shipped artwork at LOW priority or through a requested draw. Action observations occur after the actual render submission. The first submitted canonical frame schedules a separate DOM event task; its firstFrameToKeyMs remains explicit. No position, simulation, facing or input assignment is changed. ETH_RESPONSE_PLAIN_RAF=1 retains the diagnostic fallback. Historical results are not directly interchangeable with this corrected fixture. Neither result measures OS event arrival or physical scanout.

A real scheduling improvement was also made in the opt-in presentation loop: when a requested draw is already due, it coalesces in a microtask instead of waiting for another timer task. This avoids reentering prepare/presentation and can replace an overdue queued timer. The existing 60 Hz interval is still checked at flush, normal ticker presentation can satisfy the request, and stop cancels visible work. Requests that are not due still wait; this cannot preempt a long-running browser task. Three regressions cover caller completion, overdue-timer replacement, coalescing/rate limits, normal-frame fulfillment and cancellation. All ten scheduler tests passed.

The canonical pilot remains disabled by default. No server deadline, assigned tick/sequence, wire format, simulation rule, replay limit or command history changed. A temporary GPU-fence/pipeline-warmup experiment did not eliminate every flag and was removed from final source. Long-task observations establish blocking, not a definitive GPU-versus-JS attribution.

### Final serial checks

| Repeat / seed | Four delivered-key responses | Over 50 ms | Unaccepted original edges | Raw room result |
| --- | --- | --- | --- | --- |
| 1 / 84 | 10.9–13.8 ms | 0 | 0 | Passed |
| 1 / 17 | 11.0–14.6 ms | 0 | 0 | Passed |
| 1 / 83 | 4.1–17.7 ms | 0 | 0 | Passed |
| 2 / 84 | 2.1–13.2 ms | 0 | 0 | Passed |
| 2 / 17 | 9.5–13.2 ms | 0 | 0 | Passed |
| 2 / 83 | 10.2–50.8 ms | 1 | 1 | Failed |

These six four-player rooms replay all original affected seat/action combinations at their original seeds/roster offsets, twice. Twenty-three of 24 responses were at most 17.8 ms; the remaining Shield was 50.8 ms. All six converged exactly and showed complete art, but the second seed-83 room failed original-input acceptance. Its Move press was locally predicted in 10.2 ms but never accepted by authority. Tick/sequence 80/80 was issued with eight ticks of lead; the fixture requested 290 ms upstream FIFO delay, actually delivered it after about 350 ms, and authority rejected it at server tick 93 as too-old. The preserved retry used the same identity and arrived at the same late point. Local response and final convergence do not make that a pass. The current future/late windows remain 8/12.

The separate eight-room startup matrix passed all 26 controls and exact convergence with no lost original edges, but retained two latency flags: Shield 53.7 ms and Attack 63.1 ms. The full-game four-player negotiation/resume/rejoin fixture passed all 15 checks, including its unchanged fresh-live-Attack and buffered Move/Attack timing gates, with no paused-input leak and exact convergence. See JSON for the exact timing values. No failed run was replaced by a passing repeat.

Build passed, all 1,781 client tests passed, and startup-analysis, pose and activation-window checks passed. Source hashes matched before and after all 13 serial final jobs. Overall qualification is **false**, because one affected room failed. Engine/server suites were not repeated: this pass changes client presentation scheduling and test observation, not engine/server runtime. The corrected fixture and source hashes are retained with raw reports/logs under test-results-fresh-final-2026-12-04; earlier diagnostic and warmup failures remain separately named.

First-frame-to-key waits in the affected final rooms reached 96.5 ms, separately from delivered-key response. One intermediate corrected-fixture run still measured Attack 76.6 ms, including a 70 ms browser task after delivery. Do not describe the final low numbers as eliminating all initial frame stalls or establishing a physical input-to-display ceiling. Native GPU/controller, independent-machine WAN, fresh-page recovery and controlled staging signoffs remain open.

**Next:** isolate the retained 50.8/53.7/63.1 ms browser-task stalls and repeat the late Move with server-owned upstream FIFO timing to separate injected transport delay from browser timer lateness. Preserve the original 80/80 identity, 8/12 windows and strict acceptance/response gates. Then repeat the affected startup rooms and full-game response fixture. No commit, push or deployment occurred.


## Browser-task and upstream isolation — December 4, 2026

**Isolated compositor stalls and qualified the affected native-GPU replays. The Linux stress gate remains open. Production unchanged.** [Source-qualified results, exact Move receipts and task summaries](../assets/reviews/browser-task-upstream-isolation-2026-12-04.json).

### What the browser trace established

CPU samples mostly reported unattributed native program time, so a separate Chromium task trace was captured. Five renderer-thread tasks of at least 50 ms within the marked startup windows lasted **64.6–89.3 ms**. Their GLES2::ReadPixels children consumed **96.5–99.4%** of those tasks, beneath LayerTreeHost::DoUpdateLayers / Commit and command-buffer waits. This identifies compositor readback/synchronization in the Linux/SwiftShader run rather than a long application input callback. A zero-network-delay profiled control still showed Attack 53.8 ms, so upstream network delay alone was not the cause. This diagnostic does not prove every historical outlier has exactly the same cause.

The Windows machine exposed an actual **NVIDIA RTX 5080 through ANGLE Direct3D11** to headless Chrome. The same affected startup scenarios were run there without CPU/task profiling, then compared with a separate unprofiled Linux software-rendering run. No compositor was disabled, no viewport/artwork was reduced, and no assertion was hidden. Physical keyboard/controller-to-display latency is still unmeasured.

### Server-owned upstream timing

roster-response.cjs now supports ETH_UPLINK_AT_SERVER=1. Browser upstream packets leave immediately; Socket.IO middleware applies the existing shared seed/seat pattern and per-socket FIFO for inputs, probes and resync. The report records queue, readiness and dispatch times, signed timer lateness and FIFO residence independently. Downstream command/authority/ack injection stays in its existing browser path. The transport checker rejects double injection, absent server records or unaccounted residence. Five new checks cover the accounting, mode placement and signed early-timer rounding; packet-pattern/FIFO tests also passed.

In a profiled replay of the prior slow-seat Move scenario, the first request was again **290 ms**. Server FIFO residence was **289.9 ms** and the original new-epoch command **64/64** was accepted; its unchanged-identity retry was acknowledged duplicate. The old command **80/80** remains rejected in its original epoch. The new result retests the same seat/action/pattern, not a re-dated old command. Every native-GPU affected room also accepted all original edges. Server windows remain **8 future / 12 late ticks**, input lead remains bounded at the existing values, and application runtime code did not change in this pass.

An initial checker incorrectly rejected timer lateness below -0.5 ms. Node timer granularity produced small negative values while total residence still balanced. That signed-value assertion was removed, with a regression for -0.9 ms; actual finite residence/FIFO accounting, original-input acceptance and response thresholds are preserved. The interrupted batch remains raw failed/partial evidence. An initial Windows launcher also failed to resolve pnpm and ran no checks; its corrected fresh run is separate.

### Final unprofiled results

| Environment | Repeat / seed | Delivered-key response range | Over 50 ms | Unaccepted edges | Raw result |
| --- | --- | --- | --- | --- | --- |
| Windows / RTX 5080 | 1 / 84 | 15.7–17.0 ms | 0 | 0 | Passed |
| Windows / RTX 5080 | 1 / 17 | 5.8–17.0 ms | 0 | 0 | Passed |
| Windows / RTX 5080 | 1 / 83 | 9.3–17.3 ms | 0 | 0 | Passed |
| Windows / RTX 5080 | 2 / 84 | 8.7–17.9 ms | 0 | 0 | Passed |
| Windows / RTX 5080 | 2 / 17 | 16.5–21.8 ms | 0 | 0 | Passed |
| Windows / RTX 5080 | 2 / 83 | 13.6–16.9 ms | 0 | 0 | Passed |
| Linux / SwiftShader | 1 / 84 | 9.7–11.8 ms | 0 | 0 | Passed |
| Linux / SwiftShader | 1 / 17 | 2.8–14.3 ms | 0 | 0 | Passed |
| Linux / SwiftShader | 1 / 83 | 3.1–177.3 ms | 1 | 5 | Failed |

All **24 native-GPU affected responses were 5.8–21.8 ms**, with zero over-50-ms flags, zero missing artwork, exact convergence and verified single upstream injection. The native zero-delay control passed four additional actions at **12.8–22.4 ms**. Its full-game negotiation, resume and same-page rejoin fixture passed all **15 checks**: buffered startup Move/Attack were **2.9/14.0 ms** after actual activation, and fresh live Attack was **14.9 ms**. This is local, synthetic-jitter, automated native-GPU evidence, not independent-machine WAN or a physical-controller signoff.

Linux passed two affected rooms but failed seed 83 with **five unaccepted original edges**, despite exact final convergence and no hard recovery. The separate eight-room startup matrix passed all **26 controls** with no lost edges; it retained **Velvet Attack 131.1 ms**. The Linux full-game response fixture passed all **15 checks**. These raw failures/latency flags remain open and are not overridden by the native pass.

### Remaining failure is now specific

Assignment-versus-dispatch timing is clarified in the [subsequent clock audit](#fresh-clock-evidence-before-input-assignment--december-4-2026).

For the five failed Linux edges, the server's most recent process tick was only **3.2–19.2 ms** before sampling, but the client's estimated server tick was **21–24 ticks behind** that measured server tick. Commands were already **13–16 ticks old** at that prior observation, before further network delay. Sample-to-server-queue time was only **0.6–5.1 ms**. Server-side requested delays ranged **20–200 ms**, with additional measured FIFO/timer residence. All attempts were rejected too-old. Moving injection to the server therefore separated the causes but did not cure this severe clock-underestimation case. The sample/receipt identities and server timeline are retained in the JSON.

Both Windows and Linux builds passed, and all **1,781 client tests** passed on each platform this turn. The corrected transport/pattern/FIFO suite passed **nine checks**, plus the existing startup/pose/activation analysis checks. Final native and Linux source hashes matched before and after their respective matrices. Linux reused its already-passing build/client suite after confirming runtime source hashes were unchanged; only the benchmark checker had changed. No engine/server gameplay code changed, so their full suites were not repeated. No commit, push or deployment occurred.

**Next:** trace startup receipt/probe refinements and server catch-up around the 21–24-tick underestimate, prevent unissued inputs from being assigned an already-expired slot using validated clock evidence, then rerun seed 83 and the affected/native full-game gates. Preserve assigned identities, 8/12 windows and all response/acceptance checks. Independent-machine WAN, fresh-page recovery, physical controls and controlled staging remain open.


## Fresh clock evidence before input assignment — December 4, 2026

**Fixed issuance from expired clock evidence and verified startup identities on Linux and the native GPU. Production unchanged.** [Dated source comparison, assignment audit and retained latency flags](../assets/reviews/clock-freshness-2026-12-04.json).

### Fix and scope

CanonicalInputClock.serverTarget intentionally stops extrapolating after **500 ms**. Input pacing previously had no way to distinguish that capped diagnostic value from a fresh estimate and could continue rebasing unissued input onto stale time. The clock now exposes isFresh(now). CanonicalClientPilot requests probes through the existing path but refuses to issue input while that evidence is missing, future-dated or more than 500 ms old. The existing GameClient pacing path retains unissued intent and retries after a correlated probe/receipt refresh. No new command is allocated during that wait.

For fresh evidence, pacing also uses the latest successfully accepted authoritative checkpoint as a historical lower floor. That floor is **not extrapolated** at 60 Hz and does not rewrite the underlying diagnostic clock. The existing committed-tick-plus-60 replay ceiling still applies before advancing unissued slots. These changes affect only the opt-in canonical client. Already-issued tick/sequence pairs and retries remain unchanged; server future/late windows remain **8/12 ticks**, replay budget **60**, and wire/physics rules are unchanged. Server and rollback implementation hashes match the prior candidate.

The core regression models a clock anchored at tick 100 whose diagnostic estimate caps at 130 after a long gap, then refreshes from validated tick 154 without changing counters. The pilot regressions verify that expired evidence cannot consume a new identity, a correlated fresh probe unlocks the retained release with its original sequence/tick offset, and accepted authority supplies a non-projected floor. Epoch suspension/reset still clears freshness. New observability records clock age/freshness and committed tick at the actual pacing decision.

### Assignment timing clarification

The previous audit's arrival.samples timestamp is taken at dispatch, **after prediction preparation**. Reconstructing assignment from arrival.prepares.beginWallMs shows that **four** rejected baseline edges were already 13–16 ticks old when assigned. The fifth, Move 161/162, was nine ticks old at assignment, then fourteen ticks old at dispatch after **94.4 ms** of preparation. Its estimate was 17 ticks behind the prior server observation at assignment, versus 22 at dispatch. The earlier five-edge 21–24-tick description therefore applies to the post-preparation observation, not uniformly to assignment. Original raw data/history remain retained, and the new JSON separates both timestamps. Old traces did not retain anchor age, so the 500 ms cap cannot be claimed as the measured cause of every historical failure; it was an unsafe issuance condition found in code and now guarded directly.

### Final serial startup and response checks

| Environment | Repeat / seed | Delivered-key response range | Unaccepted original edges | Raw result |
| --- | --- | --- | --- | --- |
| Linux / SwiftShader | 1 / 84 | 1.7–12.2 ms | 0 | Passed |
| Linux / SwiftShader | 1 / 17 | 7.3–11.2 ms | 0 | Passed |
| Linux / SwiftShader | 1 / 83 | 2.2–16.7 ms | 0 | Passed |
| Linux / SwiftShader | 2 / 84 | 3.3–11.1 ms | 0 | Passed |
| Linux / SwiftShader | 2 / 17 | 2.3–12.5 ms | 0 | Passed |
| Linux / SwiftShader | 2 / 83 | 10.7–100.6 ms | 0 | Passed |
| Windows / RTX 5080 | 1 / 84 | 8.4–16.7 ms | 0 | Passed |
| Windows / RTX 5080 | 1 / 17 | 16.1–17.0 ms | 0 | Passed |
| Windows / RTX 5080 | 1 / 83 | 10.3–17.1 ms | 0 | Passed |
| Windows / RTX 5080 | 2 / 84 | 9.4–16.9 ms | 0 | Passed |
| Windows / RTX 5080 | 2 / 17 | 15.7–22.5 ms | 0 | Passed |
| Windows / RTX 5080 | 2 / 83 | 8.4–17.1 ms | 0 | Passed |

Both platforms passed all six affected rooms, including two seed-83 repeats, with complete art, exact convergence and no hard recovery. All **108 Linux** and **56 native-GPU** audited startup press/release edges were accepted under their original identities. The independent audit matched each assignment to its nearest preceding measured server tick: **zero stale assignments, zero assignments or dispatches already beyond the 12-tick late boundary, and zero unaccepted edges**. The most aged assignment was still **two ticks ahead on Linux and three ahead on Windows**. Maximum observed clock age at assignment was **294.5/127.6 ms**. These historical tick observations do not claim exact one-way time or a guarantee under every transport condition.

The Linux affected-room statuses recorded **four stale-clock pacing waits**; no assigned identity was consumed by those waits. The separate Linux eight-room matrix passed all **26 controls**, with zero over-50-ms flags in that matrix. Both full-game negotiation/resume/same-page-rejoin fixtures passed all **15 checks each**, including buffered Move/Attack and fresh live Attack gates, with no paused-input leak and exact convergence. Native buffered startup Move/Attack were **15.3/14.7 ms** after activation and fresh live Attack was **31.4 ms**. Linux equivalents were **2.7/4.4/4.3 ms**.

Native affected responses were **8.4–22.5 ms**; the zero-delay control was **8.8–18.3 ms**, with no over-50-ms native flags. Linux retained a **100.6 ms Jump** in the affected rooms, **87.8/68.5/64.6 ms Shield/Jump/Move** in its zero-delay control, and **59.4 ms Shield** after resume in the full-game fixture. Those measurements remain visible; that Shield phase's existing rule is functional, so its raw fixture pass is not a new universal 50 ms performance guarantee. No response, acceptance or visual gate was relaxed. Previous compositor traces remain relevant context, but these individual new outliers were not separately GPU-profiled.

Linux build, all **1,307 engine tests (one existing skip)** and **1,783 client tests** passed. Windows build, **27 focused clock tests** and **78 focused client tests** passed; its full client suite was not redundantly repeated after the full Linux pass. The existing transport/pattern/FIFO and startup/pose/activation analysis checks passed on both platforms. Source hashes matched before/after **16 Linux and 15 native serial jobs**. Both environments use the same source manifest; Linux is an isolated eight-CPU/eight-GiB cached source overlay with SwiftShader, Windows uses actual RTX 5080 Direct3D11. This is not a clean-checkout, physical-controller, scanout or WAN signoff. No commit, push or deployment occurred.

**Next:** rerun full-strength sustained-combat reliability and the broader native-GPU roster-response matrix with the new stale-clock wait, then proceed to independent-machine WAN and controlled staging. Keep Linux presentation outliers, physical controls and fresh-page recovery tracked separately; production remains unchanged.


## Clock-fix combat and native roster rerun — December 4, 2026

**Completed the full-strength combat rerun and native-GPU roster comparison. Four of five combat rooms passed all raw gates; one Linux frozen-input timing failure remains. All 36 roster rooms passed functionally. Production unchanged.** [Dated results, original-input audits and response timing breakdown](../assets/reviews/clock-combat-roster-2026-12-04.json).

### Workload and source controls

Runtime and benchmark sources exactly match the qualified clock-fix manifest. No implementation changes, tick/sequence reassignment, deadline changes or gate changes were made during this pass. Future/late windows remain **8/12**, replay budget **60**, normal missing-input expiry **six ticks**, with the previously qualified bounded smash-owner policy unchanged. Native tests reused the source-matched Windows build; the isolated Linux source overlay was rebuilt. All source hashes matched before/after the respective jobs. Seventeen existing hitlag/probe/visual-analysis checks passed on each platform; full unit suites were not redundantly rerun on unchanged sources.

Runs were serial. Linux used the cached source-overlay container, eight CPUs/eight GiB, Chrome/SwiftShader, no external network or published ports. Native runs used actual **RTX 5080 / ANGLE Direct3D11** in headless Chrome. Full-strength upstream jitter was server-owned, base uplinks **20/80 ms** for two players and **80/20/20/20 ms** for four. Packet delays were unscaled. Four-player runs included four-active interactions and alternate pair orders. Each room ran two rounds with heavy hitlag probes, shield interactions, grabs, pummels, all four throws and both attacker roles. Main combat selects Zane/Velvet, plus All-Rounder/Loopy in four-player rooms; it is not an all-roster combat matrix.

### Sustained combat results

| Environment | Room / seed | Workload checks completed | Original control samples accepted | Complete frozen probes | Raw result |
| --- | --- | --- | --- | --- | --- |
| Linux / SwiftShader | 4p / 83 | 36 | 650/650 | 7/8 | Failed: frozen input |
| Linux / SwiftShader | 4p / 86 | 36 | 718/718 | 8/8 | Passed |
| Windows / RTX 5080 | 2p / 83 | 32 | 571/571 | 8/8 | Passed |
| Windows / RTX 5080 | 4p / 83 | 36 | 732/732 | 8/8 | Passed |
| Windows / RTX 5080 | 4p / 86 | 36 | 791/791 | 8/8 | Passed |

All **3,462 checked combat control samples** were accepted under their original player/tick/sequence identities. All rooms converged exactly, with no missing artwork, hard recovery, paired-pose incoherence or freeze-continuity violations. All **1,032 observer contact presentations** were confirmed and played exactly once: 52 per observer in the two-player room, 58 per observer in each four-player room. Every room passed the unchanged available-hitlag visual gate with **zero missed, unknown or deferred contacts**. Rejected receipt attempts remain in raw reports; final acceptance does not mean zero packet-level rejection/retry attempts.

Native completed all **24/24 frozen-input probes**. Linux seed 86 completed **8/8**; Linux seed 83 completed **7/8**, with one failed and zero unavailable probes. That room remains a raw nonzero failure despite passing its 36 workload checks, contact visuals, acceptance and convergence. The stricter complete-coverage review requires all eight probes, rather than relying only on the jitter gate's partial-coverage threshold.

The failed victim probe was **r1-s3-heavy0-actor1**, seat 1. Its final Shield keydown was dispatched while model head **7571** still had one hitlag tick. The urgent pacing check at **138649.8 ms** could not yet issue next slot 7572: estimated server tick 7563 plus reserve eight allowed only through 7571. The next check arrived **26.9 ms later**, at **138676.7 ms**, when the estimate had advanced to 7565. Pacing advanced the unissued slot **7572→7573**, and the original third press at **7573/7573** was accepted with command-entry hitlag zero. The preceding press/release at 7570/7570 and 7571/7571 were accepted while frozen. Nearby probe/receipt observations show **no clock-estimate jump**. This narrows the remaining issue to the pacing-wait/sample scheduling gap; it was not a lost input or rewritten issued command. The new JSON preserves the exact arm, samples and nearby pacing/clock records. The individual browser task causing that gap was not profiled in this run.

### Broader native roster response

Completed **36 rooms / 816 action responses** across all ten fighters, both facings and **Move, Attack, Shield and Jump**. The matrix contains 12 local rooms and 24 online rooms across 2/3/4 players, using online seeds 83 and 86. Lineups wrap to cover the full roster in each room size. There were **zero missing actions, missing artwork, failed convergence checks, hard recoveries or responses over 50 ms**. All online rooms passed the transport-placement check. An independent audit of **2,838 sampled edge-bearing inputs**, including setup inputs outside the narrower action windows, found **zero unaccepted original identities**.

| Mode | Players | Responses | p50 | p95 | Maximum |
| --- | --- | --- | --- | --- | --- |
| local | 2 | 80 | 7.8 ms | 15.8 ms | 16.3 ms |
| local | 3 | 96 | 8.4 ms | 14.7 ms | 14.9 ms |
| local | 4 | 96 | 8.5 ms | 16.1 ms | 18.4 ms |
| online | 2 | 160 | 18.4 ms | 32.4 ms | 39.8 ms |
| online | 3 | 192 | 17.7 ms | 32.9 ms | 42.7 ms |
| online | 4 | 192 | 17.7 ms | 36.0 ms | 43.2 ms |

These are delivered-key to render-submission observations after lineup texture preparation. One local observation per matched size/slot/character/facing/action is compared with two online seeds. Aggregates use the existing sorted floor(n*p) percentile convention; they are not physical controller/scanout measurements or a confidence interval. There were zero unmatched local baselines. The matched online-minus-local difference had **p50 8.5 ms / p95 27.0 ms**. This is a measured warm-input overhead, so the absence of over-50-ms samples does not establish local-play parity.

All **544 online actions** matched their actual preparation/sample timestamps. Overall online response was **p50 17.7 / p95 33.2 / max 43.2 ms**. Key-to-preparation wait was **4.5 / 16.3 / 31.5 ms**; preparation work was **0.5 / 5.2 / 9.3 ms**; sample-to-draw time was **9.7 / 18.8 / 23.2 ms**. These are separate marginal distributions, not values to add as aggregate percentiles. They point to scheduling waits before preparation and after sampling as the main remaining opportunities, with a smaller simulation-preparation cost.

Raw Linux qualification remains **failed** because of the one frozen-input probe. Native qualification passed, including all three combat rooms and the complete response matrix. Source hashes match the clock-fix candidate; all raw reports, pre-export traces, input receipts, strict coverage classifications and logs remain retained in the two named test-results directories. No commit, push or deployment occurred.

**Next:** trace and reduce the pacing-wait wake-up and sample-to-draw delays, beginning with the retained Linux Shield probe and the warm native response overhead. Preserve the fresh-clock safeguard, original assigned identities, 8/12 deadlines, replay bound and all visual/frozen-input gates; rerun the affected combat and response cases before WAN or staging. Independent-machine WAN, physical controls and fresh-page recovery remain open.


## Precise pending-input wake-up — December 4, 2026

Implemented a bounded one-shot wake-up for retained keyboard intent in the opt-in canonical pilot. The clock forecasts the next eligible boundary only inside its existing 500 ms freshness horizon. The pilot provides a scheduling hint, and GameClient rechecks normal sampling eligibility on every callback. Only one pending wake is retained; pause, reset, negotiation and loop teardown cancel it. A blocked callback polls only new keyboard input, avoiding repeated held-frame queue entries. The ordinary held/gamepad loop and render scheduler are unchanged.

Assigned tick/sequence identities, the historical committed-tick floor, **8 future / 12 late** server windows, **60-tick** replay bound, six-tick normal missing-input expiry and bounded smash-owner policy are unchanged. No gate was weakened. [Dated evidence](../assets/reviews/pending-input-wake-2026-12-04.json).

### Qualification

Same-source builds passed on isolated Linux/SwiftShader and Windows RTX 5080/Direct3D11. Linux passed **1,308 engine tests plus one existing skip** and **1,789 client tests**. Native passed 28 focused clock and 94 focused client checks. Transport/startup/pose/window analysis checks passed on both; manifests matched before and after all serial jobs. Linux used an eight-CPU/eight-GiB cached source overlay, not a clean checkout. No external network or published container ports were used; the task container was removed after retaining evidence.

Both full-strength four-player seed-83 sustained rooms completed **36 workload checks and 8/8 frozen-input probes**, with **654/654 Linux and 748/748 native** checked control samples accepted under their original identities. Both converged exactly, without missing artwork, hard recovery, paired incoherence or freeze violations. Each observer confirmed and played all **58 contacts**, totaling **464 presentations** across both rooms. Linux had zero missed/unknown/deferred visual contacts. Native had zero missed/unknown, but **one deferred JAB contact on seat 1 at tick 10669**, subsequently shown in recovery with unchanged geometry. Its raw visual gate passed; the deferred record is retained and is not described as a clean zero-deferred result.

The previously failing Linux arm r1-s3-heavy0-actor1 completed its press/release/press at command-entry hitlag **10/9/8**, versus the old final press after hitlag. The new probe began earlier in the freeze than the old three-tick case: this single repeat supports the candidate but does not prove the last-frozen-tick race eliminated under every schedule. Preserve the old failed run and repeat boundary/seed coverage before release.

Full-game delayed startup, pause/resume and same-page reconnect passed **15 checks per platform**, with no paused-input leak and exact convergence. These are loopback negotiation checks, not independent-machine WAN or fresh-page recovery signoff. Phase-level timings remain in the JSON, including functional phases whose rules are not universal 50 ms performance gates.

### Matched native response comparison

Retested **12 rooms / 288 actions**, half local and half online, all ten fighters in both facings, Move/Attack/Shield/Jump, sizes **2 and 4**, offsets **0/4/8**, online seed **83**. All rooms passed, without missing actions or responses above 50 ms. The independent edge audit found **760 sampled edge-bearing inputs and 0 unaccepted originals**. Online rooms passed convergence and transport placement. This is a selected subset of the earlier 36-room matrix; three-player rooms and seed 86 were not repeated.

Compare exactly the same saved room/seat/fighter/facing/action cells; zero unmatched baseline cells. Values are delivered DOM-key to render submission after texture preparation, using the existing sorted floor(n*p) percentile convention. They are not physical controller or scanout timings, confidence intervals, or proof of local-play parity.

| Mode | Players | Actions | Previous p50 / p95 / max (ms) | Candidate p50 / p95 / max (ms) |
| --- | --- | --- | --- | --- |
| local | 2 | 48 | 7.9 / 15.6 / 16.3 | 11.1 / 16.1 / 17.1 |
| local | 4 | 96 | 8.5 / 16.1 / 18.4 | 9.5 / 16.1 / 17.8 |
| online | 2 | 48 | 22.0 / 29.1 / 32.4 | 21.6 / 29.6 / 34.5 |
| online | 4 | 96 | 19.1 / 35.8 / 43.2 | 15.8 / 35.2 / 46.0 |

Matched online-minus-local overhead changed from **9.9 / 27.0 ms** p50/p95 to **7.5 / 24.6 ms**. Both local and online timing distributions can vary between runs; retain the comparison as observed evidence rather than claiming a causal improvement for every action. Four-player median improved (19.1→15.8 ms), while two-player p95 and the overall online maximum increased (29.1→29.6 ms and 43.2→46.0 ms). The result is mixed, not a universal latency win.

All **144 online actions** matched preparation/sample timestamps. Candidate key-to-preparation wait was **0.2 / 16.0 / 29.6 ms**; preparation work **0.6 / 5.9 / 22.4 ms**; sample-to-draw **11.7 / 21.8 / 28.1 ms** (p50/p95/max). These are marginal distributions, not percentiles to add together. Rendering was not changed in this candidate.

**Next:** trace the retained deferred native jab and sample-to-draw wait, then repeat tight last-frozen-tick inputs and broaden back to three players and additional seeds. Preserve raw failures, original identities and unchanged gates. Independent-machine WAN, physical controls, fresh-page recovery and controlled staging remain open. **No commit, push or deployment; production unchanged.**

Documentation validation: 1,666 relative links across 74 Markdown files passed with zero broken links. Scoped diff whitespace checks passed.


## Frame-boundary input and revised jab audit — December 4, 2026

Added a final pending-keyboard-input check immediately before the canonical frame snapshot. It reuses inputTick/canSample, so an intent that became eligible since the regular timer can reach the current real draw. Input-triggered redraw requests are suppressed only during that frame's sampling, because the current presentation consumes them. Idle frames, paused/suspended clients, periodic held/gamepad sampling, production legacy behavior and the render scheduler's draw cap are unchanged. Tick/sequence identities, fresh-clock evidence, historical committed floor, **8/12** server windows, **60-tick** replay and existing expiry policies remain unchanged. [Dated evidence](../assets/reviews/frame-input-2026-12-04.json).

### Original deferred jab: contact revision before draw

Retained the previous raw classification rather than rewriting a pass. Seat 1's tick-10669 damaging JAB was discovered at **189915.1 ms**, damage **2.47365**, head 10669, hitlag **7/7**. Authority replay changed the same contact to **damage zero / shield**, hitlag **16/13**, at **189928.1 ms**, before a real draw. The first subsequent frame at **189930.9 ms** (15.8 ms after initial discovery), head 10670, displayed attacker/victim hitlag **15/12** with the defender in Shield. The settled event later delivered at **190437.8 ms** again had damage 2.47365.

This is a provisional outcome revision before draw, not simply proof that the renderer discarded an unchanged damaging hit. The current analyzer requires the original exact discovery head for available-shown; its recoveryShown fallback matches actor/tick/hitlag without establishing payload-version identity. Consequently the old deferred/recovery result does **not** prove that the confirmed damaging outcome was rendered. Preserve that uncertainty and the raw report. No expired local reaction was restarted, no new historical freeze was fabricated, and no visual gate was relaxed. Version-aware contact attribution remains open.

### Native qualification and broader response

The Windows source-qualified build, **1,792 client tests**, 28 focused clock tests, transport/startup/pose/window analyses and the 30 focused polling/presentation tests passed. All source hashes matched before/after serial jobs. Actual native browser renderer is retained in raw response records. This iteration did not repeat Linux; the earlier Linux result belongs to the previous slot-wake source revision.

The four-client seed-83 full-strength sustained workload passed **36 checks**, **771 original control samples accepted**, strict **8/8 frozen-input probes** and exact convergence. All 58 contacts were confirmed and played per observer, with zero missing art, hard recovery, incoherent paired poses or freeze violations. Visual evidence: **0 missed, 0 unknown, 0 deferred**; retain every raw classification. Full-game delayed startup, pause/resume and same-page reconnect passed **15 checks**, no paused-input leak, exact convergence. Negotiation times include intentionally delayed readiness and do not represent warm response latency.

Response coverage expanded to **20 rooms / 480 actions**: the matching 12 local/online rooms at sizes 2/4, offsets 0/4/8, online seed 83, plus 8 local/online three-player rooms at offsets 0/3/6/9 and online seed 86. All ten fighters and both facings are covered. Independent auditing found **1226 sampled edge-bearing original inputs, zero unaccepted**. All rooms passed functionally; online rooms passed transport and exact-convergence checks; **0 responses exceeded 50 ms**. The 20 selected rooms are not the entire prior 36-room/two-seed matrix. Upstream jitter is server-owned, with full-strength ordered packet/probe/ack delays; loopback is not independent WAN.

The table matches exactly the same room/seat/fighter/facing/action cells from the earlier clock-fix baseline, including three-player seed 86, with zero unmatched baselines. These are delivered DOM-key to render submission with prepared textures, using sorted floor(n*p) percentiles; neither scanout nor physical-controller latency. Per-run scheduling variance remains material.

| Mode | Players | Actions | Clock-fix baseline p50 / p95 / max (ms) | Frame-input candidate p50 / p95 / max (ms) |
| --- | --- | --- | --- | --- |
| local | 2 | 48 | 7.9 / 15.6 / 16.3 | 7.5 / 16.2 / 16.6 |
| local | 3 | 96 | 8.4 / 14.7 / 14.9 | 7.0 / 14.4 / 15.7 |
| local | 4 | 96 | 8.5 / 16.1 / 18.4 | 9.4 / 15.8 / 16.7 |
| online | 2 | 48 | 22.0 / 29.1 / 32.4 | 13.4 / 24.2 / 29.6 |
| online | 3 | 96 | 11.8 / 32.9 / 42.7 | 9.7 / 26.6 / 30.6 |
| online | 4 | 96 | 19.1 / 35.8 / 43.2 | 9.0 / 25.2 / 30.6 |

Matched online-minus-local overhead was **8.6 / 27.0 ms** p50/p95 before and **4.2 / 20.5 ms** after. The JSON also retains a direct same-cell comparison against the immediately preceding slot-wake candidate for sizes 2/4; do not conflate different sample sets or claim a universal improvement.

All **240 online actions** matched preparation/sample traces. Key-to-preparation **3.5 / 14.2 / 16.9 ms**, preparation **0.6 / 5.5 / 7.2 ms**, sample-to-draw **4.0 / 15.8 / 22.2 ms** (p50/p95/max). These separate marginal percentiles cannot be added. Remaining render waits are not evidence of extra network delay by themselves. The same 144 online actions in the matched two-/four-player subset had sample-to-draw p50/p95 **11.7 / 21.8 ms** on the previous slot-wake candidate and **1.9 / 15.9 ms** here. This single comparison supports the sampling change but is not a repeatability guarantee.

**Next:** make contact-visual diagnostics payload-version aware, reproduce provisional hit→shield→confirmed-hit revisions, and verify that unrendered valid contacts cannot pass through an unrelated recovery frame. Preserve the current raw gate and expired-local-feedback rule while adding stricter attribution. Then repeat tight last-frozen-tick cases on Linux/native and complete remaining roster/seed coverage before independent-machine WAN and controlled staging. Physical controls and fresh-page recovery remain open. **No commit, push or deployment; production unchanged.**

Documentation validation: 1,668 relative links in 74 Markdown files passed, with zero broken links. Scoped whitespace checks passed.


## Payload-version contact visual gate — December 4, 2026

Closed the contact-version attribution gap with additional benchmark evidence and a strict opt-in gate. Runtime code, server rules, issued identities, draw scheduling and production defaults are unchanged. [Dated evidence and revision sequences](../assets/reviews/contact-versions-2026-12-04.json).

### What the new check proves

The full-game combat recorder now tags presentation frames with contactVersionSchema=1 and the model's contact payload at that frame. Each version records epoch, contact tick, ordinal, actors, move, damage and knockback magnitude, plus each frozen participant's presented tick, initial duration, actual state/hitlag and expected model state/hitlag at that tick. A positive freeze counts only inside that contact's duration and when the participant's actual and expected data agree. A nearby actor freeze, old generic recovery record, foreign identity or different gameplay payload cannot provide proof. World-position corrections remain separate diagnostic geometry, rather than being mistaken for hit-versus-shield outcome changes.

The final analyzer accepts a valid frame-first observation when replay discovers a contact during rendering before the next prepare/authority hook. Conversely, an unrelated later freeze cannot make an expired contact available: the observation head must still lie inside that contact's duration. Zero-hitlag and genuinely expired-before-discovery cases remain explicit exemptions. Missing schema or payload timing fails as unknown rather than silently passing. This verifies presentation-state evidence at the render callback; it is not pixel comparison, GPU scanout or physical-controller latency measurement.

Run **ETH_CONTACT_VERSION_GATE=1** with ETH_MAIN_COMBAT=1 and ETH_MAIN_SUSTAINED=1. It adds report.contactVersionVerification to the sustained fixture and fails the process for missing or unknown version evidence. Keep **ETH_AVAILABLE_HITLAG_GATE=1** as well: the original visual gate and classifications were not replaced or relaxed. A passing older recoveryShown classification alone cannot satisfy the new gate.

### Verification

The analysis suite passed **23 Node test entries**, including **15 new version-analysis tests**, the existing raw-gate and retained-discovery tests, and the script containing the existing 17 hitlag assertions and retention checks. Cases cover hit→shield→confirmed-hit, frame-first discovery, expired contacts alongside unrelated freezes, epoch/tick/ordinal/actor/move and gameplay-payload mismatch, state/counter mismatch, bounded review time, geometry changes and missing legacy evidence.

The native four-client full-strength seed-83 run used two sustained rounds, four-active interactions, asymmetric 80/20/20/20 ms server-owned uplinks, full packet/probe/ack jitter and pair order 0,2;3,1. Both the unchanged raw visual gate and the initial strict version gate passed. The workload completed **36 checks**, **755/755 original control samples accepted**, strict **8/8 frozen-input probes**, and exact convergence. All four observers confirmed and played **58 contacts each / 232 total**, with zero missing art, hard recovery, incoherent paired poses or freeze violations. The raw visual gate recorded **zero missed, unknown or deferred contacts**.

Final offline reanalysis also passed all 232 contacts with **zero missing or unknown versions**. Seven live JAB contact/observer sequences changed from damaging hit to zero-damage payload and back to the settled damaging hit. Each had actual matching damaging-hit frame evidence; the zero-damage frame did not substitute for it. One sequence returned to the damaging payload in a later frame; in the other six the final return is evidenced by settled delivery, while a matching damaging-hit presentation had already occurred earlier. This does not mean every final confirmation needs a new reaction, nor that an expired local reaction should restart.

The source-matched native build from the preceding frame-input qualification was reused after verifying zero changes under client/server/engine runtime sources. The live capture's source hashes matched before and after. Two **analysis-only** files were then strengthened for frame-first observation and observation-age bounds; the same immutable capture was reanalyzed, the final tests rerun, and both file hashes and the exact source differences retained in the JSON. The browser instrumentation and runtime did not change after capture. The full 1,792-client suite/build result belongs to the preceding runtime qualification and was not redundantly rerun here. Linux and the response matrix were not repeated for these benchmark-only changes.

The original tick-10669 legacy jab still fails the new gate as **unmeasured-frame-versions** because its recording lacks this schema. Its old deferred report is preserved; no historical pass was manufactured. The new capture supplies prospective evidence, not proof retroactively recovered from missing data.

**Next:** qualify the current frame-input runtime and the additional version gate on Linux, target press/release/press at the last frozen ticks rather than accepting only early-hitlag probes, and complete remaining seed/roster coverage. Preserve identities, freshness, 8/12 deadlines, replay bounds and both visual gates. Independent-machine WAN, physical controls, fresh-page recovery and controlled staging remain open. **No commit, push or deployment; production unchanged.**

Documentation validation: 1,670 relative links across 74 Markdown files passed with zero broken links. Scoped whitespace checks passed.


## Terminal-hitlag Linux and native qualification — December 4, 2026

**Qualification failed on both platforms; do not promote the pilot.** Added exact terminal-hitlag test coverage and retained the newly exposed failures. Runtime behavior, original assigned identities, clock freshness, 8/12 server windows, 60-tick replay bound and production defaults remain unchanged. [Dated results, boundary traces and receipt forensics](../assets/reviews/terminal-hitlag-2026-12-04.json).

### Test changes and environment

ETH_HITLAG_BOUNDARY=3 makes the test-only keyboard driver wait for observed post-tick hitlag three before dispatching press/release/press. The additional report.hitlagBoundaryVerification requires accepted original commands entering hitlag at exactly **3/2/1**, including the final command whose post-tick counter is zero. Early probes, skipped start windows and thawed edges do not count. Existing hitlag acceptance and both visual gates remain independently required; no simulation tick is manually advanced and no player state is edited.

Linux rebuilt the current source overlay and passed **1,308 engine tests plus one existing skip**, **1,792 client tests**, all **41 boundary/version/retention analysis test entries**, and the existing transport/startup/pose/window analyses. The isolated cached container had eight CPUs, eight GiB, one-GiB shared memory, no external network or published ports; its browser reported **SwiftShader**. Native Windows reported **RTX 5080 / Direct3D11**, reused the source-matched frame-input build after verifying unchanged runtime sources, and passed the same 41 analysis entries and existing analyses. Browser runs were serial. Source hashes matched before and after both runs. Linux evidence was copied before the task container was removed. These are not clean-checkout, WAN, physical input or scanout tests.

Both runs used full-strength server-owned upstream and ordered packet/probe/ack jitter, seed 83, 80/20/20/20 ms base uplinks, two sustained rounds, four-active interactions and pair order 0,2;3,1. The intended workload has 36 checks and eight terminal probes.

| Check | Linux / SwiftShader | Windows / RTX 5080 |
| --- | --- | --- |
| Workload checks completed | 23/36; stopped on Guard leaked damage | 36/36 |
| Checked original control samples accepted | 524/525 | 750/750 |
| Exact terminal probes | 3/6 armed; two more not reached (3/8 planned) | 6/8; two start windows skipped |
| Original available-hitlag gate | Failed: two unknown records | Passed: zero missed/unknown/deferred |
| Payload-version gate | Failed: two missed and two unknown records | Passed |
| Full-game startup/resume/reconnect | 14/15; startup Attack presentation absent | 15/15 |
| Settled checkpoint convergence | Passed | Passed |

Both rooms retained complete artwork, coherent paired/frozen poses and no hard recovery. Linux confirmed/played 37 contacts per observer (148 presentations); native confirmed/played 58 (232). Callback counts and convergence do not override missing visual proof, rejection, incomplete workload or terminal coverage.

### What failed

**Linux late direction:** original tick/sequence 8829/8829 was rejected first at server tick 8843, **14 ticks late**, and remained unaccepted on retry. The allowed decision at 158354.5 ms rebased the next unissued slot 8749→8829, with model head 8769 and server estimate 8821. The model advanced 60 ticks before the pre-send sampling hook at 158645.9 ms: **291.4 ms of pre-send processing**. That interval includes prediction and diagnostic work; it was not separately CPU/GPU-profiled, so do not attribute every millisecond to one function. The first receipt followed about 237.2 ms after the sampling hook; its server-owned requested delay was 140 ms plus 31.5 ms measured timer lateness, with additional transport time. There is a concrete opportunity to transmit the unchanged assigned command before synchronous prediction catch-up. Do not solve this by retiming an issued identity or extending the 12-tick deadline.

**Linux terminal edges:** one actual sequence entered hitlag **3/1/thawed**, with a skipped intermediate slot; two other armed probes did not obtain the required start window. Only three complete 3/2/1 sequences passed. The workload stopped before the final two probes were armed. The report's expected=6 derives from reached checks; the planned qualification remains eight, so this is not a 3/6 coverage signoff.

**Native terminal coverage:** all emitted checked inputs were accepted, and six sequences passed 3/2/1. Two probes never emitted their Shield sequence because observed post-tick hitlag jumped **4→2**. For the first, prepared samples 1865→1867 were 35.4 ms apart and pacing advanced the unissued slot 1866→1867. The later neutral command actually entered hitlag 3, but the current driver had already missed its post-tick-three trigger. Nearby clock observations show no estimate jump for that example. This is missing test coverage, not proof that a dispatched native input was lost. A follow-up should target the eligible command-entry slot across ordinary unissued-slot catch-up while still verifying actual 3/2/1 samples and receipts; never fabricate engine ticks to obtain coverage.

**Linux visual evidence:** the new gate retained unmatched versions at seat 2/tick 5025 (JAB) and seat 3/tick 7874 (FORWARD_SMASH), and unknown final JAB timing at tick 9029 on seats 1/2. The original gate independently retained the two tick 9029 unknowns. Missing first-model evidence is not proof of a renderer defect, and must not be relabeled expired without measured timing.

**Linux startup Attack:** both original press/release commands (ticks 15/27) were accepted. The fighter was airborne during negotiation; its first canonical frame at 10600.6 ms was LANDING_LAG, then IDLE, without an observed Attack frame. No paused input leaked and the full-game fixture converged, but its visual result remains failed. Isolate landing during activation with a stable-grounded control before changing buffer semantics or dismissing the result as packet loss.

**Next:** separate transport dispatch of an already assigned command from expensive prediction catch-up, preserving its exact identity and all deadlines, and replay the Linux expired-direction case. Keep transport timestamps separate from post-prediction hitlag-probe evidence, so an early send does not mislabel a pre-simulation snapshot as command-entry evidence. Improve the boundary driver to cover eligible entry slots across unissued-slot catch-up, then rerun both platforms and both visual gates. Retain the failed artifacts, isolate the airborne-startup/landing case, and investigate the Linux unmatched contact evidence. Remaining seed/roster coverage, independent-machine WAN, physical controls, fresh-page recovery and controlled staging remain open. **No commit, push or deployment; production unchanged.**

Documentation validation: 1,672 relative links in 74 Markdown files passed with zero broken links. Scoped whitespace checks passed.


## Early wire dispatch before prediction — December 4, 2026

**Implemented and verified earlier transport dispatch; full qualification still fails. Production unchanged.** Both platforms now accept every checked control sample and complete the sustained workload, but terminal coverage remains 6/8 on each, and native has one payload-version visual failure. [Dated timing, receipts, probe and presentation evidence](../assets/reviews/early-dispatch-2026-12-04.json).

### Runtime and evidence changes

CanonicalClientPilot.prepare now supports separate dispatch and prepared callbacks. It allocates the command once, updates the sequence once, and invokes dispatch with that original input before prediction. GameClient does not send it a second time. Legacy behavior and manual no-dispatch preparation remain synchronous.

Calling emit first was insufficient on its own: installed Engine.IO 6.6.6 sends a binary header, then drains the attachment on a Promise microtask. The client therefore yields before estimated multi-tick work, allowing that drain ahead of replay/catch-up. A readonly RollbackMatch.pendingReplayTicks getter plus the command/head gap supplies the work estimate; when estimated work exceeds one tick, prediction is queued on a microtask. One-tick work retains its synchronous path. While prediction is pending, sampling cannot allocate another command. Completion/cancellation is guarded by model/offer identity and mode; pause/reset prevents old deferred work from applying or resending. The face/right-stick presentation update occurs after actual prediction completion.

Tick/sequence identity, encoded payload, clock freshness, historical authority floor, **8 future / 12 late** admission windows, **60-tick** replay bound and expiry policies are unchanged. This is a scheduling change, not a new CPU-time guarantee or a general solution to every browser stall.

All prepare wrappers forward both callbacks. Combat inputSamples keeps command-entry/post-tick evidence at the post-prediction boundary and adds wireSentAt/wireWallMs/preparedAt. Arrival tracing separates arrival.wires from its existing post-preparation samples. Acceptance joins still use original identities. The emitted-edge audit found no transmitted button edge missing from post-prediction evidence; source-only Attack changes remain covered by the original control verifier.

The terminal driver now forecasts the next pacing-authorized command-entry counter from the current model head and next unissued slot. It does not advance the engine, rewrite the clock, or count a forecast as proof: the unchanged gate still requires actual accepted 3/2/1 samples. Skipped eligible entry windows remain failed coverage.

### Qualification results

Linux rebuilt the isolated eight-CPU/eight-GiB cached source overlay and passed **1,309 engine tests plus one existing skip**, **1,798 client tests**, and **41 boundary/version analysis entries**. Native rebuilt and passed 97 focused client checks plus the same 41 analysis entries. Existing transport/startup/pose/window checks passed on both. Source hashes matched before/after serial jobs. Actual renderers were SwiftShader on Linux and RTX 5080/Direct3D11 on Windows. The task container was removed after saving its evidence. No WAN, physical input or scanout signoff is implied.

The source-frozen runs retained full-strength server-owned upstream and ordered packet/probe/ack jitter, seed 83, 80/20/20/20 ms base uplinks, two rounds, four-active interactions and pair order 0,2;3,1. These repeat the prior workload and seed, not a bit-identical browser-task schedule.

| Check | Linux / SwiftShader | Windows / RTX 5080 |
| --- | --- | --- |
| Workload completed | 36/36 (previously 23/36) | 36/36 |
| Checked original controls accepted | 742/742 (previously 524/525) | 764/764 |
| Exact terminal coverage | 6/8 | 6/8 |
| Original available-hitlag gate | Passed, zero missed/unknown/deferred | Passed, zero missed/unknown/deferred |
| Payload-version gate | Passed | Failed: one unmatched version |
| Startup/pause/resume/same-page reconnect | 15/15 | 15/15 |
| Settled checkpoint convergence | Passed | Passed |

All 232 contact callbacks per platform were confirmed and played once, with complete artwork, coherent paired/frozen poses and no hard recovery. Callback counts and convergence do not override a failed visual or terminal gate. Both raw qualification reports remain failed.

### Transport ordering measurements

Across 37,911 prepared Linux commands, allowed-decision to wire-call timing was **0.1/0.2/4.5 ms** p50/p95/max; native 41,741 commands were **0.1/0.2/1.0 ms**. Compare this with the previous failed case's 291.4 ms of pre-send processing, while retaining the difference between a single failed case and aggregate rerun data. Linux wire-to-prepared work still reached 168.4 ms, so UI/prediction cost has not disappeared. These intervals are not full key-to-display latency, and the broader response matrix was not repeated.

Server queue timestamps correlated with actual wire/post-preparation records showed 145 Linux and 81 native commands received more than 5 ms before their prediction evidence completed. The emitted-button-edge audit covered 740 Linux and 764 native identities with zero missing post-preparation records; Linux's control total also includes source-change records without a shared Attack-bit transition. Cross-process wall-time correlation has limited precision and is not an exact one-way network measurement.

The new portable [binary-drain diagnostic](../../scripts/bench/canonical-dispatch-drain.cjs) independently reproduced the transport mechanism using a real Socket.IO connection and a controlled 300 ms browser task. With synchronous work, the decoded command reached the server about 1 ms after the task ended. With the yield, it reached the server about 300 ms before task completion. Both packets retained the same tick 100/sequence 99 and identical SHA-256 payload bytes. Signed sub-millisecond wall-clock differences remain in the JSON; do not interpret them as negative transport latency. This is a transport diagnostic, not a MatchSession acceptance or game-response test. The script was added/run after the timed captures, and its supplemental source hash is retained separately.

### Remaining failures and next action

Linux's remaining actual terminal sequence entered **3/2/thawed**: press 10241/10242, release 10242/10243, then press 10244/10245 after the unissued tick 10243 was skipped. All three commands were accepted; the third missed its required frozen boundary. One other Linux start window was skipped. Native's two failures were skipped eligible entry-three starts; those probes did not emit their sequence, so they are coverage gaps rather than dropped native inputs.

The native payload failure is seat 3/tick 8526 JAB, damage 2.3226. A damaging version was available at 149927.1 ms; the first recorded frame at 149948.2 ms showed the revised zero-damage Shield version. No matching damaging-hit frame was proved before expiry. The raw generic freeze gate passes this case, but the additional version-aware gate correctly remains failed. Keep both classifications; do not manufacture a late local freeze or restart an expired reaction to pass it.

All startup/reconnect checks passed this time, including the previously absent Attack, but the earlier landing-at-activation case was not reproduced under an identical schedule. Buffer/landing semantics were not changed and that earlier failure remains in history.

**Next:** trace and fix the remaining queued terminal press's unissued-slot handoff, cover the skipped entry starts without inventing ticks, and investigate the native JAB's hit→Shield presentation revision. Preserve all gates and original identities. Then repeat the broader roster/seed response matrix before independent-machine WAN or controlled staging; physical controls and fresh-page recovery remain open. **No commit, push or deployment; production unchanged.**


## Deferred-prediction completion wake — December 4, 2026

**Native candidate passed; production unchanged.** [Dated results and prior JAB forensics](../assets/reviews/completion-wake-2026-12-04.json). No commit, push or deployment was performed.

An input-event microtask can encounter the pending-prediction barrier and retain the edge in NegotiationInputs. Its fallback slot timer can then remain a full poll away even after prediction completes. GameClient now requests another coalesced input wake from the prepared callback when either keyboard intent or retained intent remains. The wake also checks NegotiationInputs, so already captured edges are not overlooked when InputManager itself is empty. The microtask executes after the pilot clears pending prediction; it uses the existing pause, mode, freshness, pacing, replay-budget and identity-allocation checks. It does not consume an extra command from an idle completion or recreate skipped slots.

Original tick/sequence identities, 8-future/12-late server windows, clock estimation, input-lead policy, 60-tick replay bound, contact playback and both visual gates are unchanged. This addresses an avoidable wait after prediction; it does not prove that the browser can always sample every terminal tick.

### Verification

The rebuilt native Windows current-worktree candidate passed **101 focused tests**, including four new regression cases for completion with retained input and paused, suspended and stopped barriers. The full-strength four-client seed-83 run retained server-owned 80/20/20/20 ms upstream delays, ordered packet/probe/ack jitter, two rounds and pair order 0,2;3,1. It completed **36/36 workload checks**, accepted **777/777 checked original controls**, and passed **8/8 exact command-entry 3/2/1 probes**, including accepted final press with post-tick hitlag zero. Both the original available-hitlag gate and payload-version gate passed with zero missed or unknown records. Each observer confirmed and played 58 contacts (232 total), with no missing artwork. All four clients converged at the settled checkpoint. Startup, pause/resume and same-page reconnect passed **15/15** checks. Before/after source-hash mismatches were empty. Existing boundary/version, transport and startup analysis checks also passed. Raw evidence is under test-results-completion-wake-native-2026-12-04.

This is one prospective native schedule. Linux, broader seeds, all-ten-fighter response coverage, independent-machine WAN, physical controls and scanout were not qualified by this run. It is not a clean-checkout test. The earlier 6/8 runs and JAB failure remain preserved; a passing new run does not retroactively fix their missing evidence.

### Prior JAB diagnosis and next step

The earlier native seat-3 tick-8526 damaging JAB was observed at 149927.1 ms with seven frozen ticks. The first frame at 149948.2 ms had already reconciled to a zero-damage Shield payload. The settled damaging effect arrived at 150397.9 ms, roughly 470.8 ms after initial availability, without a proved matching damaging-hit frame. This narrows the failure to a transient prediction/revision handoff; it does not justify forcing a stale damaging reaction over corrected Shield state. No reaction was restarted and the version gate was not relaxed. The new run passes that gate but is not a deterministic reproduction of that exact task schedule.

**Next:** repeat this completion-wake candidate on Linux with the same strict gates; then broaden jitter seeds and the all-ten-fighter response matrix. Preserve failed historical captures and instrument the hit-to-Shield handoff if its version failure recurs. Independent-machine WAN, fresh-page recovery and controlled staging remain release gates. Production defaults remain disabled.

Final candidate regression: **1,802 client tests across 110 files passed**. Documentation validation checked **1,676 relative links in 74 Markdown files**, with zero broken links; scoped whitespace checks passed.


## Completion-wake Linux qualification — December 4, 2026

**Linux qualification failed on exact terminal coverage; production unchanged.** [Dated results and six skipped-start traces](../assets/reviews/completion-wake-linux-2026-12-04.json). The runtime was not changed during this pass, and neither admission windows nor visual/terminal gates were relaxed.

Rebuilt the source-verified completion-wake candidate in an isolated cached Linux container: eight CPUs, eight GiB memory limit, one-GiB shared memory, no external network and no published ports. The four source overlays were client/src, server/src, engine/src and scripts/bench. Both before/after source mismatch lists were empty. The complete suites passed **1,309 engine tests plus one existing skip** and **1,802 client tests**. Boundary/version, transport and startup analysis checks passed. Actual browser was Chrome 158.0.8127.107 with ANGLE/Vulkan SwiftShader, verified separately after timed jobs. This is a current-worktree overlay, not clean-checkout or native-GPU/WAN/physical-controller evidence.

The same strict two-round four-client seed-83 workload retained server-owned 80/20/20/20 ms upstream, full-strength ordered packet/probe/ack jitter and pair order 0,2;3,1. It completed **36/36 workload checks**, accepted **607/607 checked controls**, passed both visual gates with zero missed/unknown/deferred records, and converged exactly at settled tick 14487. Each observer confirmed and played 58 contacts (232 total), with no missing art. Startup/pause/resume/same-page reconnect passed **15/15**. The raw overall report remains failed because only **2/8 exact terminal sequences** completed.

All six missing terminal sequences have missedStart=true and zero emitted probe edges. Five crossed from forecast entry four to two. One crossed from seven to two after the next unissued slot jumped 9495→9499 with model head 9494. For a smaller example, seat 2 had head 1892/counter three but normal pacing advanced nextTick to 1894, yielding forecast entry two. Sequence/tick offsets were preserved. These are uncovered test starts, not evidence that an emitted key was discarded. Acceptance and convergence cannot substitute for the six missing sequences, and the earlier native 8/8 does not qualify this Linux schedule.

The completion wake addresses retained intent after prediction; these misses occurred before the driver created intent. **Next:** audit probe initiation before pacing's neutral-slot catch-up, including the existing post-prediction opportunity, using actual keyboard events through normal client eligibility. Retain actual accepted command-entry 3/2/1 as the gate; do not manually advance the model, freeze the clock, retime issued commands or extend deadlines. Separate browser-task gaps from queued-edge handling, then repeat Linux and native qualification before the broader seeds/all-ten-fighter response matrix. The historical JAB revision failure stays open for deterministic reproduction. Independent-machine WAN, fresh-page recovery, physical controls and controlled staging remain open. **No commit, push or deployment.**

Documentation validation: **1,678 relative links in 74 Markdown files passed**, with zero broken links. Scoped whitespace checks passed. All raw container evidence was copied before the isolated task container was removed.


## Prepared terminal probe and queued-slot diagnosis — December 4, 2026

**Test-driver improvement verified; both platform qualification reports still fail. Production unchanged.** [Dated source, tests, raw-result summaries and handoff forensics](../assets/reviews/prepared-terminal-2026-12-04.json). No client/server/engine runtime behavior changed in this pass.

The terminal keyboard driver previously ignored a real prepared sample with post-tick hitlag three while waiting for a later pacing-authorized forecast. Five of the six earlier Linux missed starts had such a sample; the larger catch-up case did not. observeHitlagProbe now initiates its ordinary keyboard press immediately after an actual completed sample whose post counter is three and whose sampled model head equals that command tick. The pre-poll pacing forecast remains available. This queues intent rather than authorizing a command: normal freshness, pacing, lifecycle, deadline and replay-budget checks still apply. Subsequent release/press events still require their preceding actual prepared edge. Stale-head, earlier, thawed and late-edge cases remain explicit failures. No simulation tick, clock or issued identity is edited, and no gate was relaxed.

Three new regressions verify the prepared opportunity, reject stale/thawed opportunities, and retain a late third press as failed evidence. All **44 probe/version/retention Node test entries** passed on both platforms. Linux rebuilt the same four-prefix source overlay offline and passed **1,309 engine tests plus one existing skip** and **1,802 client tests**. Native passed **101 focused tests** and reused the completion-wake application build only after verifying unchanged runtime source hashes; the new benchmark bundle was built normally. Both source manifests matched before/after. Linux used eight CPUs/eight GiB/one-GiB shared memory and actual Chrome 158.0.8127.107/SwiftShader. Native was Windows headless Chrome. Browser runs were serial; these are current-worktree local tests, not clean-checkout, WAN, physical controls or scanout evidence. The Linux task container was removed after preserving all artifacts.

Both runs kept the same four-client seed-83, two-round, four-active workload, full-strength ordered packet/probe/ack jitter, server-owned 80/20/20/20 ms upstream, 8-future/12-late windows, 60-tick replay bound and pair order 0,2;3,1. This repeats a workload, not an identical browser-task schedule.

| Check | Linux / SwiftShader | Native Windows |
| --- | --- | --- |
| Workload completed | 36/36 | 36/36 |
| Checked original controls accepted | 660/660 | 763/763 |
| Terminal sequences initiated | 8/8 | 8/8 |
| Actual accepted entry 3/2/1 | 7/8 | 8/8 |
| Original available-hitlag visual gate | Passed; zero missed/unknown/deferred | Passed; zero missed/unknown/deferred |
| Payload-version visual gate | Failed: one JAB | Failed: one JAB |
| Startup/pause/resume/same-page reconnect | 15/15 | 15/15 |
| Exact settled convergence | Passed, tick 14523 | Passed, tick 18110 |

All 16 probes began through the prepared-three path, and all emitted three real keyboard edges. Linux coverage rose from the previous 2/8 to 7/8 without reducing the target. Each platform confirmed and played 58 contacts per observer (232 total) with complete artwork. Counts and convergence do not override either failed gate. Earlier failed reports remain preserved.

### Measured queued-input failure

Linux seat 3, r1-s3-heavy0-actor0, completed neutral tick 7241/sequence 7242 at 130019.5 ms with post counter three. The driver pressed Shield, and pacing at 130019.9 ms correctly waited with next unissued tick 7242. The next observed allowed wake was at 130050.9 ms, about **31 ms later**; pacing advanced that unissued slot 7242→7243. The press then entered hitlag two, release entered one, and final press entered zero (thawed). All three original commands were accepted. The gate therefore reports 2/1/unmatched rather than manufacturing a 3/2/1 pass. At that wake the estimate was 7235 and reserve eight, so the skipped 7242 slot was still future relative to that estimate. The trace isolates a pending-intent/unissued-slot handoff; it does not justify retiming sent commands or widening server deadlines.

### Measured JAB presentation failures

**Linux seat 1, tick 7717:** a damaging JAB became available through authority reconciliation at head 7723, with one of seven frozen ticks left, at 141397.3 ms. That authority callback took 15.9 ms. The next recorded frame was at 141405.2 ms/head 7724 and no longer carried that contact freeze. The settled damaging effect arrived at 141763.4 ms. The original generic freeze gate passes; the version-aware gate correctly fails. Source review finds the fresh-contact draw request after prepare, but no equivalent call after successful authority reconciliation. Test that handoff before inferring that delayed confirmation should restart a reaction.

**Native seat 2, tick 4774:** the damaging version was available at 89056.1 ms/head 4774 with seven frozen ticks. The first matching-identity frame at 89067.9 ms already carried zero damage; later frames continued through Shield revisions, without matching damaging-hit frame proof. This reproduces the historical hit-to-Shield class in a new capture, not the same tick/OS schedule. Do not relabel a Shield version as damaging-hit playback or force an expired local reaction to satisfy the gate.

**Next:** fix retained intent's admissible unissued-slot handoff while preserving freshness, replay bounds, original issued identities and 8/12 admission windows. Add the missing fresh-contact presentation wake after authoritative reconciliation and test it without extending simulation hitlag. Retain the separate damaging-hit/Shield revision failure until actual matching frame evidence passes. Rerun Linux/native strict combat and startup checks, then broaden seeds and the all-ten-fighter response matrix. WAN, physical controls, fresh-page recovery and controlled staging remain open. **No commit, push or deployment.**

Documentation validation: **1,680 relative links across 74 Markdown files passed**, with zero broken links. Scoped whitespace checks passed.


## Queued-slot and live-contact handoffs — December 4, 2026

**The final candidate passes strict Linux and native qualification. Production unchanged.** [Source-frozen results, retained-slot examples, contact classifications and intermediate failures](../assets/reviews/slot-contact-handoffs-2026-12-04.json). No commit, push or deployment was performed; the production pilot default remains disabled.

### Changes

GameClient passes pending keyboard/retained queue intent to canSample before polling. A pending intent may retain the next unissued slot only if it is ahead of the model and has six through eight future ticks of estimated arrival margin. Otherwise the existing rebase/wait rules apply. Idle polling still catches up normally. The actual issued margin is used for receipt feedback. All benchmark timing wrappers forward this flag. This addresses the earlier queued press whose still-admissible slot 7242 was discarded for 7243; no already-issued command is re-dated. Freshness, accepted-authority floor, **8 future/12 late** admission windows and **60-tick** replay limits remain intact.

Fresh live-contact drawing now runs after successful authority reconciliation as well as preparation. A bounded **32-tick** lookup covers the observed 15-tick Jab/Shield hitlag; each contact still has to pass its own original-duration expiry check. Wake deduplication tracks the last damage/knockback payload per identity, allowing hit→Shield→hit returns while ignoring repeated identical payloads and geometry-only changes. It does not restore historical snapshots or extend hitlag.

The opt-in presentation scheduler permits one early live-contact draw and repays it by delaying the following scheduled update. Requests coalesce; repeated contacts cannot bypass the repayment. Normal input-request cadence stays unchanged. Tests cover a sustained one-second request stream, cancellation, teardown, normal-frame fulfillment and budget repayment. Fresh authority contacts can use that eligible draw **before returning from the authority callback**, preventing the next relayed packet from replacing the available version first. Input polling is disabled during that synchronous draw, so queued input cannot advance the model through the contact being presented. Preparation-triggered draws retain the asynchronous path and transport ordering.

### Verification

Browser runs were serial, with source hashes matching before/after. Each platform rebuilt the final candidate and ran the same four-client seed-83 workload: two rounds, four-active interactions, pair order 0,2;3,1, full-strength ordered packet/probe/ack jitter and server-owned 80/20/20/20 ms uplinks. Linux used the cached current-worktree overlay in an offline eight-CPU/eight-GiB container with one-GiB shared memory; its actual browser was Chrome 158.0.8127.107/SwiftShader. Native was Windows Chrome 158.0.8127.37. A separate after-run native graphics smoke reported RTX 5080/ANGLE Direct3D11; it is not display-scanout evidence. The container was removed after copying all artifacts.

| Gate | Linux / SwiftShader | Native Windows |
| --- | --- | --- |
| Sustained workload | 36/36 | 36/36 |
| Checked original controls accepted | 790/790 | 711/711 |
| Exact accepted terminal entry 3/2/1 | 8/8 | 8/8 |
| Original available-hitlag gate | Passed; no missed/unknown/deferred | Passed; no missed/unknown/deferred |
| Payload-version gate | Passed; no missed/unknown | Passed; no missed/unknown |
| Startup/pause/resume/same-page reconnect | 15/15 | 15/15 |
| Settled checkpoint convergence | Passed | Passed |

Both environments passed **44 probe/version/retention analysis entries** and the existing transport/startup analyses. Linux passed **1,309 engine tests plus one existing skip**, and **1,815 client tests across 110 files**. Native passed **114 focused tests** before its browser run. All four observers per platform confirmed and played 58 contacts each (232 total), with complete artwork, coherent paired/frozen poses, no unmatched callbacks and no hard recovery.

The trace joins identify **311 Linux and 45 native unique pending-input commands** issued at six or seven future ticks with nextBefore equal to nextAfter. These are lower-lead decision witnesses, not proof that every witness would have rebased under the previous code. Among revised gameplay-payload contact/observer sequences, seven per platform have matching displayed final-version evidence. One additional Linux and two native revised outcomes were first discovered expired, and remain exempt. Across all 232 observations per platform, the strict version classifier records **53 version-shown, 107 expired-before-discovery, and 72 no-hitlag**. A callback count is not a claim that all 232 freezes were displayed. No old reaction was restarted to turn an expired record into a pass. These are prospective captures of the same workload, not identical replays of an earlier OS schedule, physical-controller tests, WAN tests or a clean checkout.

### Retained intermediate failures

The initial build caught a strict test-mock signature error before any browser timing job; the corrected build is retained separately. The first runtime candidate fixed all eight Linux terminal probes but still missed a damaging version after a timer was delayed behind packet work. The early-draw candidate then passed Linux, while native revealed a live contact discovered 14 ticks late, beyond the old 12-tick wake scan. After widening the scan, Linux exposed an authority→relay→draw ordering: the contact was live at authority completion, a relay at the same measured time revised it, and the first frame 7.7 ms later showed no matching freeze. The final synchronous authority handoff fixes that ordering without sampling input during the draw. All failed raw reports remain under their original test-results-slot-contact-* directories; none were relabeled or discarded.

**Next:** broaden full-strength jitter seeds and the all-ten-fighter two/three/four-player response matrix, including the latency/frame-cost trade-off from contact-priority drawing. Do not infer local-response parity or universal network reliability from this single-seed functional/visual qualification. Independent-machine WAN, physical controls, fresh-page recovery and controlled staging remain release gates. **Production unchanged.**

Final native regression: **1,815 tests across 110 client files passed**, matching the full Linux client suite. Documentation validation: **1,682 relative links in 74 Markdown files passed**, with zero broken links; scoped whitespace and benchmark syntax checks passed. Synchronous rendering contributes to authority callback duration; this qualification does not isolate GPU cost or establish full local/online response parity.


## Broader native jitter, roster response and contact costs — December 5, 2026

**Broader measurements complete; the release gate remains open. Production unchanged.** [Source hashes, exact coverage, response cells, receipts, costs and failed attempts](../assets/reviews/broader-response-2026-12-05.json). The three additional strict combat jobs passed. The initial roster matrix passed 35/36 rooms; its one precondition timeout passed an isolated rerun but remains unexplained. No runtime, protocol, admission, replay or production configuration was changed.

### Scope and method

The native Windows/Chrome response pages reported RTX 5080/ANGLE Direct3D11. The full matrix used all ten fighters, both facings, Move/Attack/Shield/Jump and 2/3/4-player rooms: **12 local baselines plus 24 online rooms**, with online seeds **83 and 86**. Full-strength ordered packet/probe/ack jitter and asymmetric server-owned upstream were retained. Textures were preuploaded; CPU/task profilers were disabled. Local and online were matched by room size, lineup, seat, facing and action. The response fixture uses shipped artwork and real LocalMatch/GameClient keyboard paths, while omitting the main menu, camera, HUD and audio. The sustained combat captures use the full main scene.

The isolated response factory now forwards requestContact to the shipped scheduler; previously it only forwarded request/stop. Added benchmark-only observers for request handling, presentation and renderer.render submission, with four passing delegation/timing tests. Synchronous requests and requests deferred by budget remain distinct. Timings overlap and must not be added. They measure CPU/render submission, not GPU completion, physical-controller latency or scanout. Runtime source and all non-benchmark build inputs matched the already qualified R5 build, which was reused. Both capture manifests matched before/after; Linux was not repeated in this pass. Portable analysis and failure-capture wrappers were added after the timed captures and their supplemental hashes are recorded separately.

### Response results and retained timeout

The initial matrix retained **800 responses** from 35 successful rooms. online-83-2p-6 (Loopy/Mrs. Tasselbottom) timed out on the unchanged **3,000 ms grounded-idle precondition**; that original fixture did not export partial states. Seed 86 passed the same pairing. An isolated seed-83 rerun, with failure-only state/receipt capture and unchanged checks, also passed and supplied the missing **16 responses**. Its diagnostic branch did not fire, so it cannot explain the original timeout. The first failed report remains failed.

The resulting measurement set has **816 responses**: 272 local and 544 online, with every requested fighter/size/facing/action cell measured. These are finite results from successful attempts; the failed attempt's missing measurements are not part of their distribution. No retained response exceeded **50 ms**; the maximum online result was **34.6 ms**. All **2,828 retained edge-bearing commands** from successful matrix rooms and the rerun matched accepted original identities. The failed room's uncaptured input history remains unknown.

| Action | Local median / p95 | Online median / p95 |
| --- | --- | --- |
| Move | 7.7 / 16.1 ms | 12.8 / 25.2 ms |
| Attack | 7.8 / 16.8 ms | 11.8 / 27.9 ms |
| Shield | 9.9 / 16.0 ms | 10.8 / 26.7 ms |
| Jump | 6.3 / 14.6 ms | 10.7 / 26.8 ms |

Exactly matched online-minus-local response was **4.5 ms median, 20.0 ms p95, 29.8 ms maximum** over 544 pairs. This does not establish 1:1 local feel. A measured example, Loopy's left-facing Jump at online-86-2p-6, took 34.6 ms: approximately **13.2 ms before preparation, 4.9 ms in the preparation callback interval, and 16.5 ms from preparation completion to render submission**. Hoagie's left-facing Attack at online-83-2p-4 took 29.8 ms: **13.9 + 0.5 + 15.4 ms** in those same intervals. These observed intervals point to two scheduling boundaries; they do not isolate CPU, GPU or transport costs. All per-fighter and per-size distributions and larger paired deltas are retained in the JSON.

### Broader strict combat and cost results

| Room / seed | Workload | Accepted checked controls | Terminal 3/2/1 | Both visual gates / convergence |
| --- | --- | --- | --- | --- |
| 4 players / 86; pairs 2,3 then 0,1 | 36/36 | 827/827 | 8/8 | Passed |
| 4 players / 211; pairs 1,3 then 2,0 | 36/36 | 844/844 | 8/8 | Passed |
| 2 players / 17; upstream 20/80 ms | 32/32 | 574/574 | 8/8 | Passed |

That is **104 workload checks, 2,245 accepted checked controls and 24/24 terminal probes**. All existing art, paired/frozen, original-input and visual gates remained enabled. These sustained jobs exercise the fixture's selected fighters; all-ten-fighter coverage refers to the response matrix. The first two-player invocation was rejected by the shared pair-order validator before the sustained workload. The corrected invocation used its valid default mapping in a new output directory; the configuration error is retained separately and is not a gameplay failure.

Across ten observer captures, **168 contact-associated render invocations** were measured, including **five immediate synchronous draw requests**. Contact presentation cost peaked at **2.2 ms**; renderer submission peaked at **0.9 ms**, with per-observer contact-render p95 between **0.2 and 0.9 ms**. No contact renderer submission exceeded the 16.67 ms frame interval; no observer records were dropped. Non-contact renderer submission p95 was about **0.2 ms**, with a 10.1 ms maximum in these captures. Present includes model/scene and benchmark diagnostic work; renderer submission is a nested measurement. The small synchronous sample and high-end GPU limit generalization. Contact association identifies a request-linked draw; visibility is established independently by the strict payload-version gate.

### Next action

**Keep the release gate open.** Trace the roughly two-boundary input-to-presentation wait, preserving original identities, freshness and deadlines. Repeat the affected Loopy/Mrs. Tasselbottom cell through the failure-capture wrapper and capture the actor state/last inputs if the idle timeout recurs. Then repeat the affected latency cells before broader qualification, independent-machine WAN or controlled staging. Additional machines/GPUs, physical controls, fresh-page recovery and cold-load behavior remain separate. **No commit, push or deployment; production unchanged.**

Documentation validation: **1,684 relative links in 74 Markdown files passed**, with zero broken links. Scoped whitespace, observer tests, portable-script syntax and existing roster-analysis checks passed.

## Fresh-input scheduling and intermittent pairing timeout — December 5, 2026

**Local candidate only; production unchanged.** This pass separates a confirmed input-to-presentation scheduling issue from the previously observed Loopy/Mrs. Tasselbottom grounded-idle timeout. Dated evidence: [scheduling investigation](../assets/reviews/scheduling-gap-2026-12-05.json). Raw captures remain under test-results-scheduling-2026-12-05/.

### Confirmed wait and bounded changes

Three isolated retries of the original pairing, seed and unchanged runtime passed, with maximum responses of 28.3, 28.1 and 23.7 ms. In baseline-1, Loopy's right-facing Shield reached input capture approximately 0.1 ms after the keyboard event but could not use next tick 585 while the estimated server was at 576: quiet traffic had already occupied the permitted eight-tick future envelope. Eligibility arrived about 11.1 ms after the event, and the action was submitted to draw at 28.3 ms. This is a confirmed stacked pacing-and-draw wait, not evidence of slow fighter texture rendering.

Adaptive quiet polling now targets 6/6/7 future ticks for arrival reserve 6/7/8, leaving a permitted slot for known fresh or retained intent at 7/7/8. Existing pending-slot retention remains bounded by the model head, freshness and replay ceiling. Fixed-lead experiments stay fixed at six. Server policy remains eight future/twelve late; 500 ms freshness, 60-tick replay, original tick/sequence identities, simulation timing and production defaults are unchanged.

Fresh prepared button/source transitions can now request a coalesced microtask presentation using the same early-frame budget as contacts. Subsequent presentation repays that interval (and can therefore have a longer gap); input and contact requests share debt rather than creating separate allowances. Idle holds use ordinary cadence. Authority contact draws retain their synchronous ordering and input-poll suppression. Benchmark and cost-observer factories forward the new optional requestInput handle. The unit budget covers presentation updates; CPU renderer-submission costs are measured separately and do not establish GPU or scanout timing.

### Response and reliability evidence

The first affected-pair candidate run passed local and both online seeds, with 48 responses and an online maximum of 3.4 ms. The complete candidate matrix passed **36/36 rooms**, **816 responses** (272 local / 544 online), all ten fighters in both facings, sizes 2/3/4 and both jitter seeds. All **2,782 retained edge identities** were accepted; no transport/order, missing-art, recovery or convergence failures were reported. No measured response exceeded 50 ms; online maximum was **9.0 ms**.

| Action | Local median / p95 | Online median / p95 | Previous online p95 |
| --- | --- | --- | --- |
| Move | 7.1 / 14.3 ms | 1.0 / 4.9 ms | 25.2 ms |
| Attack | 7.6 / 15.3 ms | 1.5 / 6.1 ms | 27.9 ms |
| Shield | 11.1 / 16.7 ms | 1.5 / 5.7 ms | 26.7 ms |
| Jump | 7.9 / 15.2 ms | 1.2 / 5.1 ms | 26.8 ms |

Exact online-minus-local response across 544 matched cells was **-6.1 ms median, 0.3 ms p95, 5.6 ms maximum**, versus the prior 4.5 / 20.0 / 29.8 ms. Online prediction now has an early-presentation path while the local baseline uses its normal simulation cadence; negative deltas do not prove faster authoritative online play. Comparing the same 528 previously measured online cells gives a median response change of **-9.5 ms**; the original failed cell's missing data is excluded from that comparison. The prior 816-response distribution includes its successful diagnostic retry, not a relabeled original pass.

| Qualification | Workload | Accepted checked controls | Actual terminal probes | Both visual gates / convergence |
| --- | --- | --- | --- | --- |
| Native 4p / seed 86, pairs 2,3 then 0,1 | 36/36 | 783/783 | 8/8 | Passed |
| Native 2p / seed 17, upstream 20/80 ms | 32/32 | 546/546 | 8/8 | Passed |
| Linux 4p / seed 86, same pair order | 36/36 | 764/764 | 8/8 | Passed |

That is **104 workload checks, 2,093 accepted checked controls and 24/24 terminal sequences**. Full-game startup/pause/reconnect passed **15 checks on each platform**. Native and Linux builds and all **1,822 client regressions per platform** passed; Linux also passed **1,309 engine tests with one existing skip**. The 121 focused runtime cases, five cost-observer tests and Linux boundary/transport/startup analyzers passed. Source manifests matched before and after qualification. Native Chrome 158.0.8127.37 used RTX 5080 / ANGLE D3D11; offline Linux Chrome 158.0.8127.107 used SwiftShader, eight allocated CPUs and an 8 GB memory limit. Linux did not repeat the full-roster response matrix.

### Cadence and frame-cost limits remain open

The latency improvement has a measurable cadence trade. Across the 544 online action windows, the **per-action maximum presentation gap within 200 ms** had **33.1 ms p95 and 39.9 ms maximum** (the maximum was online-86-4p-8, seat 2, right-facing Jump). This is not the p95 of all gameplay frames. Borrowed-frame repayment can lengthen the next presentation interval; do not infer smooth continuous movement from the fast first response. Trace presentation and model cadence before release, preserving the existing frame and input budgets.

Native sustained captures measured **105 contact-associated render submissions**, maximum **1.0 ms**, with contact presentation maximum **6.7 ms**. Linux measured **60 contact-associated submissions**, including one **17.3 ms** software-renderer call above 16.67 ms; its other contact submissions peaked at 0.9 ms. Linux non-contact submission also had a 34.2 ms maximum. All observers reported zero dropped records. These overlapping CPU/submission timings do not isolate GPU execution or identify the cause of the Linux outlier. Profile/retest it rather than declaring the frame-cost gate clean. Functional/visual passes do not close cadence or cost signoff.

The first Linux host helper failed recursively before creating a container; the corrected helper passed and that launch failure is retained separately. The first diagnostic self-check missed its injection because of Windows path normalization, so its raw local room passed but self-verification failed. The corrected self-check deliberately threw before the first action and verified actor status, partial traces and five-second frame history for both seats; its intentionally failed raw report remains failed. These are harness checks, not additional gameplay qualification failures. The portable failure wrapper and dated analyzer were finalized after timed captures; supplemental hashes identify those tooling-only changes.

These measurements run serially with the same shipped artwork, prepared textures, native DOM keyboard events, real local/canonical clients and server-owned full-strength loopback delay. Action-start-to-draw measurements do not establish authoritative-hit latency, independent-machine WAN behavior, physical-controller response or display scanout. Known keyboard/retained intent can use the reserved slot before polling; no higher gamepad polling rate is claimed.

### Timeout disposition and next action

The original failed matrix report remains failed. Its actor history was not captured, so a cause cannot be assigned from that run. The three unchanged-runtime retries and successful candidate attempts are non-reproduction evidence, not a timeout fix. The failure-only wrapper preserves actor status, partial action/arrival traces, input receipts and server timing, with the same 3,000 ms precondition. No timeout extension, skipped action or relaxed gate was used.

Keep the intermittent timeout investigation open until a failing state history is captured. Next trace and reduce the longer post-input presentation/model gaps, profile the Linux submission spike, and retain failure-history capture for the intermittent timeout. Independent-machine WAN and controlled staging follow a clean technical gate; native hardware/controller/display checks remain separate. No commit, push or deployment was performed.

Documentation validation: **1,686 relative links in 74 Markdown files passed**, with zero broken links. The five observer cases and roster-analysis checks passed; portable-script syntax and scoped whitespace checks passed. Final source verification found no runtime changes after qualification; only the documented failure-export helper changed, with its supplemental hash and controlled-exception evidence retained.

## Presentation cadence and atlas residency — December 5, 2026

**Local opt-in candidate; production unchanged.** Fixed two reproduced mechanisms: ordinary input was borrowing a later presentation interval, and Pixi was evicting already-prepared image pages during active matches. [Dated evidence](../assets/reviews/cadence-residency-2026-12-05.json) separates cadence-only qualification, two Linux profiling passes, a native CPU trace and the final residency candidate. Raw captures remain under test-results-cadence-2026-12-05/; original failed reports remain unchanged.

### What the traces established

The original 39.9 ms case followed a jump release only 4.4 ms after the previous presentation. Under the old prior-plus-two-interval rule, approximately **28.9 ms** of the following gap was repayment, with **11.0 ms** between eligibility and the actual update. This decomposition uses timestamps and source policy; it does not attribute the extra time to a particular browser task.

Ordinary requestInput now uses the regular bounded request path, retaining prepared-input headroom without spending the early-contact allowance. Contact requests keep their existing immediate ordering, coalescing and debt budget. No input identity, assigned tick, clock model, server deadline, replay/history bound, simulation timing or contact-expiry rule changed. Regressions verify press/release cadence and explicit contact preemption/repayment.

The first Linux diagnostic isolated slow texImage2D calls, including a 40.0 ms call inside a 40.9 ms renderer submission. The source-identifying pass recorded **37 natural unload events and 9 repeat uploads linked to earlier unloads** across four clients. Re-uploaded resources were 2048×2048 ImageBitmaps with autoGarbageCollect=true and initialization count two; one repeat upload took **18.3 ms**. For example, previously prepared pages were collected around 90.6 seconds after last use around 9.3 seconds. The installed ImageSource constructor enables collection, and GC defaults to 60 seconds unused / 30-second sweeps. Constructor options alone do not override ImageSource's assignment.

The exact original 17.3 ms call lacked resource-level instrumentation, so its specific source cannot be assigned retroactively. The new captures reproduce and identify the eviction/re-upload mechanism under the same sustained workload. Profiling adds timer/metadata overhead; those durations and passes are not mixed into uninstrumented qualification. Elapsed GL time can include driver work or descheduling and is not GPU execution time.

### Scoped residency fix

Active canonical FighterRenderers now acquire reference-counted leases on their selected full-body pages and shared effects. A lease changes autoGarbageCollect after source creation and restores its prior value when the last renderer releases it. Duplicate clips/IDs do not multiply ownership. Renderer destruction releases the lease. The main renderer enables this only for canonical output's settled effect timeline; the option defaults off for legacy play and previews. GC remains enabled globally and unselected pages are not pinned.

Tests exercise the installed Pixi collector on a real ImageSource, overlapping renderers, duplicate sources, originally non-collectible sources, repeated release, a new match and real FighterRenderer cleanup. The final build initially caught a protected-method access in the test; a subclass probe corrected it, and qualification restarted in a fresh directory. The failed build remains archived separately.

### Final uninstrumented response and cadence

The final **nine rooms / 240 responses** comprise all ten fighters at four players under seed 86, plus Loopy/Mrs. Tasselbottom at two players under seeds 83/86, with local baselines and both facings. That is 112 local and 128 online actions. All requested room checks, artwork, ordering, original input acceptance and convergence passed; **682 retained edge identities** were accepted and no response exceeded 50 ms. The original intermittent pairing timeout did not recur and remains unexplained, not declared fixed.

For exactly the same 128 online action windows compared with the preceding input-borrowing candidate:

| Metric | Input-borrowing candidate | Final candidate |
| --- | --- | --- |
| Per-action maximum presentation gap: p95 / max | 34 / 39.9 ms | 25.5 / 30.6 ms |
| Per-action maximum renderer-completion gap: p95 / max | 35.4 / 46.5 ms | 29.4 / 32.8 ms |
| Input-to-submission onset: p95 / max | 6.2 / 8.3 ms | 15.7 / 16.9 ms |

Gap metrics are the **maximum gap per action in the 200 ms after press**, including release, then aggregated across actions; they are not the p95 of every gameplay frame. Removing borrowing deliberately gives up some unusually fast first draws for steadier subsequent updates. Browser/render submission is not physical input or scanout. The final source still has occasional longer gaps; this is a measured reduction, not 1:1 local parity.

| Action | Previous online onset p95 | Final online onset p95 | Final local onset p95 |
| --- | --- | --- | --- |
| Move | 7.9 ms | 15.7 ms | 14.6 ms |
| Attack | 6.3 ms | 16.7 ms | 16.6 ms |
| Shield | 6.2 ms | 12.6 ms | 15.1 ms |
| Jump | 4.3 ms | 16 ms | 13.1 ms |

The earlier cadence-only candidate independently passed twelve rooms / 336 responses across both seeds at four players and the selected pair. Its results remain separate; the final source was not run through the entire earlier 36-room size/seed matrix.

### Sustained and residency qualification

| Final environment | Workload | Accepted checked controls | Actual terminal 3/2/1 probes | Both visual gates / convergence |
| --- | --- | --- | --- | --- |
| Native 4p / seed 86; pairs 2,3 then 0,1 | 36/36 | 789/789 | 8/8 | Passed |
| Linux 4p / same settings | 36/36 | 760/760 | 8/8 | Passed |

All **72 workload checks, 1549 checked controls and 16 terminal sequences** passed, with all prior visual/art/frozen/paired gates enabled. Full-game startup/pause/reconnect passed 15 checks per platform. Final native build and **157 focused client tests** passed; final Linux build and **1,828 full client tests**, **1,309 engine tests plus one existing skip**, eight observer/profiler cases and boundary analyzers passed. The cadence-only predecessor also passed the then-full 1,823 client cases on each platform. Source manifests matched before/after each qualification. Final runs were uninstrumented by GL profiling; the inherited profilePassed=false field denotes no profiling job in those final job lists, not a failed profile.

At the end of sustained combat, **all 12 selected body pages per client remained GPU-resident with collection disabled by their leases** on both platforms. This is about 192 MiB of RGBA source pixels per client, excluding effects/driver overhead; these were already prepared pages, not extra roster loading. No late initialization callbacks were recorded. Initial warming can precede hook installation, so zero callbacks alone does not establish startup-upload coverage; residency snapshots plus the real-collector/cleanup tests independently verify the mechanism.

In the cadence-only Linux uninstrumented baseline, renderer submission peaked at **31.9 ms**, with 6 calls over 16.67 ms. Final Linux submission peaked at **2.3 ms overall / 1.2 ms for contact-associated draws**, with **0** over 16.67 ms. Final native maxima were **1.3 / 0.9 ms**, also 0 over budget. All cost observers reported zero dropped records. These CPU/submission timings overlap scene work and do not measure GPU completion. Native response pages reported RTX 5080 / ANGLE D3D11; Linux used cached offline Chrome/SwiftShader with eight allocated CPUs and an 8 GB limit.

### Remaining work

The remaining cadence stalls now have a concrete CPU target. In a separate profiled cadence-only room, preparation intervals were approximately **7–9 ms**, reconciling **15–22 replayed ticks**; createCheckpoint and structuredClone were prominent in sampled self-time. Nested phase timers overlap and must not be added. The earlier uninstrumented 35.3 ms window included a 9 ms preparation interval, but the diagnostic does not identify every missing browser task retroactively. Replay/checkpoint code is unchanged in the residency fix.

Next optimize and retest checkpoint/replay work without dropping required history, retiming inputs or relaxing deadlines. Retain the pairing failure-history capture. Then broaden final response seeds/size coverage and continue independent-machine WAN/controlled staging; controller and display signoff remain separate. **No commit, push or deployment; production unchanged.**

Documentation validation: **1,687 relative links in 74 Markdown files passed**, with zero broken links. Ten observer/profiler cases plus the roster-analysis checks passed; portable-script syntax and scoped whitespace passed. Final source verification found zero changes from the qualified runtime, and diagnostic/analyzer hashes matched. Changed-source backups and executed launchers are retained in the local capture provenance directory; original failures were not overwritten.

## Checkpoint copy and replay cost — December 5, 2026

**CPU copy optimization implemented; production unchanged.** Removed a second clone of already-detached FSM checkpoints. The engine still clones its complete explicit data inventory and each controller still returns detached memory. Added checkpointPlayersAt() for detached player-only reads at retained ticks; three presentation readers use it instead of cloning the whole anchor. The full checkpoint API, schema, every retained tick, retired presentation fallback, original commands, clock, assigned input identities, deadlines, replay limits and server authority are unchanged.

### Identical-work cost and history checks

The portable [checkpoint benchmark](../../scripts/bench/checkpoint-cost.cjs) runs ten fighters in both facings with four participants. Each configuration measures 250 checkpoint creations and 250 retained-player reads after warmup, and five identical 24-tick delayed-input replays. Across all 20 configurations, fingerprints of all 25 retained checkpoints, event outputs and all original commands match exactly before/after; the Linux candidate also matches those proofs. These are model-only measurements, not server admission or physical-input latency.

| Native Node metric | Before | Candidate |
| --- | --- | --- |
| Checkpoint creation median / p95 | 0.16 / 0.2 ms | 0.1 / 0.12 ms |
| Player read median / p95 | 0.11 / 0.12 ms | 0.02 / 0.03 ms |
| 24-tick replay median / p95 | 8.06 / 10.25 ms | 6.04 / 8.09 ms |
| Replay maximum | 11.43 ms | 10.7 ms |

Median creation cost fell about 39%, player reads about 80%, and replay about 25%. These are single before/after benchmark runs, not universal latency guarantees. Linux candidate replay median / p95 / max was 6.03 / 9.68 / 12.09 ms; no Linux before measurement was taken.

In a separate four-client native CPU trace, the worst preparation interval per client was 6.6 / 7.2 / 6.3 / 6.3 ms, versus 8.1 / 7.1 / 8.7 / 8.2 ms previously. Checkpoint work within those intervals was 1.7–2.1 ms versus 3.2–4.2 ms. Replay lengths differ (18–23 versus 15–22 ticks), nested phase timers overlap, and profiling adds overhead. One client's worst interval increased slightly; these traces do not prove every preparation became faster. Multi-ms stalls remain.

### Native and Linux qualification

Native build, 157 focused client tests, and 1,310 engine tests plus one existing skip passed. Linux build, 1,828 full client tests, the same engine suite, observer and boundary checks passed. The added history-reader test verifies equality with the full checkpoint, mutation isolation, replay reads and unchanged pruning.

Native response passed nine rooms / 240 actions: all ten fighters in four-player seed-86 groups plus Loopy/Mrs. Tasselbottom in two-player seeds 83/86, both facings, with local baselines. All 688 retained checked edge identities were accepted; artwork and convergence passed. The earlier pairing timeout did not recur and remains unexplained.

| Matched 128 online actions | Previous | Candidate |
| --- | --- | --- |
| Input-to-submission response p95 / max | 15.7 / 16.9 ms | 15.3 / 16.7 ms |
| Per-action worst presentation gap p95 / max | 25.5 / 30.6 ms | 24.8 / 30.5 ms |
| Per-action worst renderer-completion gap p95 / max | 29.4 / 32.8 ms | 28.6 / 33.6 ms |

Gap metrics are each action's maximum gap in the 200 ms after press, then aggregated, not all-frame p95. The maximum completion gap increased slightly. DOM input/render submission is not scanout; these local opt-in rooms are not WAN or hosted signoff.

| Full-strength four-player seed 86 | Workload / accepted checked controls | Actual terminal 3/2/1 sequences | Visual gates / convergence |
| --- | --- | --- | --- |
| Native | 36 / 773 | 8/8 | Passed |
| Linux initial | 36 / 822 | 7/8 — **strict gate failed** | Passed |
| Linux unchanged fresh repeat | 36 / 797 | 8/8 | Passed |

Startup, pause and reconnect passed 15 checks on native and each Linux run. Both Linux runs use the cached offline image with eight CPUs, 8 GB memory and SwiftShader; native uses RTX 5080 / ANGLE D3D11. Source manifests matched before and after. No visual gate or deadline was relaxed. An inherited profilePassed=false field in uninstrumented qualification denotes no profile job, not a failed profile.

### Linux terminal-sample failure and next step

The first Linux run failed r0-s2-heavy0 / seat 2: no prepared sample existed at terminal hitlag 3. Its last observed head was 2324 with hitlag 4, but the next assigned input was tick 2327 with forecast entry 2. The arm reported no-prepared-frozen-sample and sent no three-edge terminal sequence for that contact. All 822 checked controls were accepted; this is an unavailable probe opportunity, not evidence of a lost issued command. It still fails the required eight-sequence gate. The complete failed run is preserved, not replaced by the repeat.

The unchanged repeat passed all eight terminal sequences. That shows the failure did not recur in this repeat; it does not explain or fix the first miss. Keep this intermittent terminal-sample gap open. Next trace issuance/preparation around the missing three-tick opportunity while preserving original input identities and deadlines; do not manufacture or reassign input ticks to satisfy the probe. Then broaden the final all-ten-fighter two/three/four-player seed matrix before independent-machine WAN and controlled staging. This pass is not production-release qualification.

[Curated measurements and source hashes](../assets/reviews/checkpoint-replay-2026-12-05.json) accompany raw local captures under test-results-checkpoint-cost-2026-12-05 (baseline/candidate model results, native qualification, CPU trace, failed linux and linux-retest). Provenance includes exact baseline source reconstructions verified against original hashes, candidate sources and executed launchers. No commit, push, deployment or production opt-in change.

Validation: the documented dependency build and portable benchmark command passed; all 20 guide-smoke proofs match the original baseline. Documentation checking passed 1,690 relative links in 74 Markdown files with zero broken links. Scoped UTF-8, whitespace and benchmark syntax checks passed. Final qualified runtime hashes match; owned qualification containers were removed.

## Frozen input boundary sampling — December 5, 2026

**The observed quiet-poll sampling gap is fixed and strict native/Linux qualification passed. Production unchanged.** The original failed Linux capture and its unchanged passing repeat remain preserved under test-results-checkpoint-cost-2026-12-05; the new capture directory is test-results-hitlag-sample-2026-12-05.

### Trace and cause

The initial r0-s2-heavy0 / seat-2 failure has a **38.9 ms interval between pacing polls**, from 49,556.6 to 49,595.5 browser ms. The last prepared player state was head 2324 / hitlag 4. At the next poll, ordinary idle catch-up moved the next unissued slot from 2325 to 2327; that command entered at hitlag 2. There was no terminal-3 command for the probe to target. Correlated clock observations show no estimate jump or recovery in this interval. All 822 checked controls were accepted in that failed run. This was a missing timely sampling opportunity, not a lost or re-dated issued command.

GameClient only scheduled a next-slot wake for pending keyboard/retained intent. A quiet frozen fighter relied on the regular timer, so a late timer could miss the terminal opportunity before the first probe key existed. A read-only [baseline trace extraction](../assets/reviews/hitlag-sample-2026-12-05.json) retains the surrounding inputs, pacing and authority observations; it does not alter the prior capture.

### Bounded wake fix and regressions

The canonical scheduler now also requests its existing bounded next-slot wake while the **local** player has hitlag. The pilot reads detached retained player state to identify that demand without reconciling, advancing or assigning anything. After deferred prediction, a microtask schedules against the completed model after the pending-prediction barrier clears. The timer callback still uses inputTick and canSample, including pause, negotiation, replay ceiling and stale-clock checks. Quiet sampling is passed as pendingIntent=false; it cannot acquire a fresh-edge reserve by pretending an input exists. At thaw the quiet wake stops. The normal timer, minimum 1 ms / maximum one-step timeout, coalescing, loop-generation invalidation and legacy defaults remain intact.

No clock/allocator, assigned command, seq/tick identity, admission/deadline, hitlag duration, rollback history, server-authority or terminal-probe driver/analyzer rule changed. This schedules real eligible polling earlier; it never backfills historical commands, fabricates a terminal observation or reassigns an issued input. Newly sampled neutral slots use the unchanged allocator and may now be issued in time instead of being skipped as unissued idle slots.

The new fake-timer regression exercises a quiet frozen interval, then real InputManager Shift press/release/press events sampled at entry counters **3/2/1**, with distinct monotonic tick/seq identities and no render callback. Replacing only GameClient with its exact before-source makes that regression fail; the candidate was restored before qualification. Additional cases cover pause, suspension, stop, thaw and a read-only pilot query that leaves its checkpoint and clock counters unchanged. The existing idle/legacy timer and pacing-barrier tests passed.

### Strict qualification

| Environment | Workload checks | Accepted checked controls | Actual accepted terminal 3/2/1 sequences | Both visual gates / convergence |
| --- | --- | --- | --- | --- |
| Native seed 86 | 36/36 | 774/774 | 8/8 | Passed |
| Linux seed 86, room 1 | 36/36 | 825/825 | 8/8 | Passed |
| Linux seed 86, fresh room 2 | 36/36 | 808/808 | 8/8 | Passed |

Both Linux combat runs use the same fixed runtime and unchanged full-strength two-round settings: all-four interactions, heavy hitlag, pairs 2,3 then 0,1, packet jitter and the original exact boundary/available-contact/payload gates. Every planned probe must have actual accepted entry 3/2/1; uncovered starts still fail. The two Linux rooms passed **16/16**, and native passed **8/8**, without retries inside a probe or reduced targets.

Native build, **163 focused client tests**, and **1,310 engine tests plus one existing skip** passed. Linux build, **1,834 full client tests**, the same engine suite, observer/boundary checks and graphics smoke passed. Full-game startup, pause and reconnect passed **15 checks on each platform**. The first native startup fixture aborted before assertions when a Windows audio read returned EPERM for stage2.mp3. A fresh read succeeded and an unchanged fresh startup fixture passed all 15 checks. The original incomplete report/log remains preserved, and the completed native qualification lists that abort separately. Its underlying transient read failure remains unexplained; it was not treated as a gameplay pass. All 20 engine history/input/output proof rows still match the previous checkpoint baseline on Linux; no engine source changed.

The native response rerun passed **9 rooms / 240 actions**, all ten fighters in four-player seed-86 groups plus Loopy/Mrs. Tasselbottom in two-player seeds 83/86, both facings and local baselines. All 680 retained checked edge identities were accepted; artwork and convergence passed. Online response p95 / max was **16.5 / 17.6 ms**; per-action worst presentation-gap p95 / max was **25.4 / 43.7 ms**. These are DOM input/render-submission and per-action 200 ms gap measurements, not physical input or scanout. The prior unrelated pairing timeout did not recur and remains unexplained. The worst presentation gap increased from 30.5 to 43.7 ms while p95 was 25.4 ms versus 24.8 ms previously. The outlier was Zane, facing right, Shield, four-player seed 86 offset 8. Initial response was 1.8 ms and the longer gap followed in the 200 ms action window; its recorded draws were not contact draws. No CPU-task capture attributes its cause in this pass. Retain the exact draw timestamps/costs for tracing in the next matrix; this pass does not establish complete smoothness parity.

Source manifests match before/after on both platforms. The only changed qualified source paths are the pilot, GameClient and their two test files. Clock, engine, server and strict gate hashes are unchanged. AST-level hashes additionally verify that canSample, nextSampleDelay, prepare, send, inputTick, wakeCanonicalInput and flushCanonicalActivation are exactly unchanged. Raw manifest method text inherits the checkpoint lineage; hashes identify this scheduler candidate. Native used RTX 5080 / ANGLE D3D11; Linux used the cached offline image, eight CPUs, 8 GB and SwiftShader. Timed browser workloads ran serially. The uninstrumented reports' inherited profilePassed=false field means no profiling job, not a failed profile.

### Next step and limits

The observed sampling-gap item is closed for this candidate. Keep the original failed capture, negative control and all new strict records. Main-thread timers cannot guarantee a sample through an arbitrarily long browser/OS stall; no deadline was widened to hide that limit.

Next trace the isolated 43.7 ms response-page presentation gap while broadening the final all-ten-fighter two/three/four-player response and reliability matrix across more full-strength jitter seeds and asymmetric uplinks. Then complete independent-machine WAN, physical-controller/display checks and controlled staging before rollout. These loopback/container passes are not hosted or WAN signoff. No commit, push, deployment or production-default enablement.

[Measurements, terminal cases and source lineage](../assets/reviews/hitlag-sample-2026-12-05.json) include the focused failure trace and expected-failing before-source regression. Raw captures and executed launchers remain in the local capture directory with source provenance.

## FSM checkpoint copies and presentation headroom — December 5, 2026

**Removed redundant scalar-memory copying and qualified the candidate; production unchanged.** In the same nine-room native response scope, the maximum per-action presentation gap fell **43.7 → 25.4 ms**, with p95 **25.4 → 22.5 ms**. The original Zane/right-facing Shield case recorded **19.4 ms** in the new run. This is measured headroom, not a guarantee against future browser/OS stalls or WAN parity.

### Trace and confirmed work target

The original unprofiled window ran from 19,092.3 to 19,136 browser ms after Zane's Shield press, in four-player seed 86 offset 8. Retained renderer CPU submissions were short; the capture did not contain CPU/task attribution. Its exact 43.7 ms duration did not recur in the separate diagnostic replay, so the original task cannot be identified retroactively.

The diagnostic replay did confirm the same frame-pressure mechanism: a 27.4 ms gap contained consecutive preparation, authority reconciliation and release preparation of approximately **4.3 + 7.1 + 6.0 ms**. These are separate top-level intervals; nested checkpoint/reconcile phase costs must not be added again. CPU samples prominently identified FSMController.createCheckpoint. It spread every state instance into fresh memory objects and then structured-cloned the complete controller graph on every saved/replayed tick. The current registry memory contains scalars, so the second copy was redundant.

### Fix, fallback and behavior checks

FSM checkpoints still create a fresh root, state array, tuples and memory object for **every active and inactive state**. Scalar-only memory returns those already-detached objects directly. A nested object, function, symbol value or symbol key routes the entire controller graph through the original structuredClone path, preserving nested alias/cycle behavior, symbol-key filtering and unsupported-value errors. The state-name guard also retains fallback behavior for unsupported internal shapes. Restore validation is unchanged and still enforces its original finite-scalar cache schema.

[Four checkpoint safety regressions](../../packages/engine/src/fsm/FSMController.checkpoint.test.ts) compare against the original implementation, test detached past/current memory, scalar edge cases including negative zero/undefined/NaN/BigInt, and nested cycles/shared Map/Set references. No state, field, required history tick, input identity, allocator, deadline, hitlag duration, simulation rule, presentation budget or strict gate was removed or changed. The runtime diff is confined to checkpoint creation; the portable benchmark additionally records the FSM source hash.

Across all 20 ten-fighter/facing configurations, all 25 retained checkpoints, outputs and original inputs in each 24-tick replay fingerprint identically before/after. The Linux candidate matches those same proofs.

| Native model benchmark | Before median / p95 | Candidate median / p95 |
| --- | --- | --- |
| Complete checkpoint creation | 0.1 / 0.18 ms | 0.04 / 0.05 ms |
| Identical 24-tick replay | 6.3 / 13.64 ms | 4.26 / 5.91 ms |

Replay maxima were 18.88 / 7.84 ms. This is one before/after model benchmark pair; timings vary with runtime/GC and do not measure server admission or physical input. Original reports omitted the FSM file from their metadata, so exact before/current FSM hashes supplement them in micro-source-provenance.json. The benchmark's measured workload is unchanged; future reports now include that hash automatically.

The separate CPU diagnostics showed multi-tick preparation-block median checkpoint cost per call **0.086 → 0.039 ms**, with worst preparation **7.0 → 6.2 ms**. Replay lengths and timing windows vary, and profiling adds overhead. These captures remain separate from uninstrumented qualification and cannot uniquely attribute the old 43.7 ms task.

### Native and Linux results

Native build, **163 focused client cases** and **1,314 engine cases plus one existing skip** passed. Linux build, **1,834 full client cases**, the same engine suite, observer/boundary checks and graphics smoke passed. Startup, pause and reconnect passed **15 checks per platform**. Runtime source hashes matched before/after; the original restore method, application, clock, server, presentation scheduler and strict gates are unchanged.

| Full-strength four-player seed 86 | Workload checks | Accepted checked controls | Actual terminal 3/2/1 sequences | Both visual gates / convergence |
| --- | --- | --- | --- | --- |
| Native | 36/36 | 811/811 | 8/8 | Passed |
| Linux room 1 | 36/36 | 815/815 | 8/8 | Passed |
| Linux fresh room 2 | 36/36 | 812/812 | 8/8 | Passed |

All **24 planned terminal sequences** passed actual accepted entry counters 3/2/1. All 2,438 checked controls across the three sustained rooms were accepted. Renderer CPU submission maxima were 1.0 ms native and 2.6 / 2.5 ms in the Linux rooms, with zero calls over 16.67 ms and zero observer drops; those measurements are not GPU execution duration. Unavailable, early, late or unaccepted samples still fail. Both Linux rooms retain the same two-round workload, all-four interactions, heavy hitlag, pairs 2,3 then 0,1, ordered full-strength jitter and asymmetric uplinks. No probe retry, reduced target or wider deadline was introduced.

Native response passed **9 rooms / 240 actions** with all ten fighters in four-player seed-86 groups plus the Loopy/Mrs. Tasselbottom pair at two players under seeds 83/86, both facings and local baselines. All **688 checked edge identities** were accepted; artwork and convergence passed. The earlier unrelated pairing timeout did not recur and remains unexplained.

| Matched 128 online actions | Prior | Candidate |
| --- | --- | --- |
| Input-to-submission onset p95 / max | 16.5 / 17.6 ms | 15.9 / 17 ms |
| Per-action worst presentation gap p95 / max | 25.4 / 43.7 ms | 22.5 / 25.4 ms |
| Per-action worst renderer-completion gap p95 / max | 30.5 / 39.3 ms | 24.6 / 27.7 ms |

Gap metrics are each action's maximum gap within 200 ms after press, then aggregated. They are not an all-frame p95. CPU render submission is not GPU execution or scanout. Native used RTX 5080 / ANGLE D3D11; Linux used the cached offline image with eight CPUs, 8 GB and SwiftShader. Browser workloads ran serially. Profiling was disabled in final qualification; inherited profilePassed=false denotes no profile job, not a failed profile.

### Next step

Keep the original outlier, both diagnostic captures and all strict results. Broaden the final ten-fighter two/three/four-player response and reliability matrix across more full-strength jitter seeds and asymmetric uplinks, tracing any remaining cadence outliers. Then complete independent-machine WAN, physical-controller/display checks and controlled staging. These local/container passes do not establish hosted/WAN signoff. **No commit, push or deployment; production unchanged.**

[Measurements and proof/source lineage](../assets/reviews/presentation-gap-2026-12-05.json) accompany local raw captures under test-results-presentation-gap-2026-12-05, including exact before-source, model benchmark results, CPU/task traces, strict native/Linux runs and executed launchers.

Validation: documentation checking passed 1,696 relative links across 74 Markdown files, with zero broken links. UTF-8, new-line whitespace and benchmark syntax checks passed; one pre-existing whitespace-only line in FSMController.ts remains unchanged. Final qualified runtime hashes match; original restore/other FSM methods are unchanged. All 20 native/Linux history proofs and all 24 planned strict terminal sequences passed.

## Expanded roster and jitter matrix — December 5, 2026

**Expanded strict qualification complete; polish/release signoff remains open; production unchanged.** The qualified scalar-checkpoint runtime is frozen. This pass expands response/reliability evidence, with no planned change to allocator identities, server deadlines, required history or strict gates. Raw captures: test-results-roster-jitter-2026-12-05. Executed workspace launchers and source manifests are retained with those captures.

Captured and verified response coverage: **72 native rooms** (local plus seeds 17/83/84/86/211 across every 2/3/4-player roster group) and **48 Linux rooms** (local plus seeds 17/84/211). Each requested fighter gets Move, Attack, Shield and Jump in both facings. This is 1,632 native and 1,088 Linux action samples, including wraparound roster repeats. Coverage analysis must confirm every fighter/action/facing/size/seed cell; partial runs do not pass. Seed modulo seat count rotates the 80 ms slow uplink among seats; other response uplinks use 20 ms. Original full-strength jitter, FIFO packet/probe/ack ordering and server-owned upstream timing stay enabled.

Four additional full-game sustained profiles ran on **each** platform, all with two rounds, heavy hitlag, both visual gates, original-input acceptance, convergence and eight actual terminal 3/2/1 sequences per room:

| Seats / seed | Fighters in seat order | Uplink bases (ms) |
| --- | --- | --- |
| 2 / 17 | Mr. Wrong, Mrs. Tasselbottom | 20, 80 |
| 3 / 211 | Moonshine, Hulk Hoagie, Swift | 80, 20, 50 |
| 4 / 84 | Abe Lincoln, All-Rounder, Zane, Velvet | 20, 80, 20, 60 |
| 2 / 83 | Loopy, All-Rounder | 80, 20 |

The established fixture now accepts validated ETH_MAIN_CHARACTERS assignments and records them; defaults are unchanged. Three configuration tests passed. Its strict workload, observation and pass conditions are unchanged. All ten fighters occur in the sustained profiles. Only the four-player profile adds the existing all-four simultaneous-interaction checks; every size retains its planned complete workload. Startup/pause/reconnect checks follow each platform's batch.

Initial checkpoint: all 12 native local baseline rooms passed, and the first online room passed. Full online/Linux coverage and sustained results remain pending. Preserve every failure and diagnose before changing runtime or fixture behavior. Timed browser workloads run serially. These loopback/offline-container tests do not establish independent-machine WAN, physical-input/display or hosted signoff. No commit, push or deployment.

Collector checkpoint: the initial cumulative report reached 485,407,661 bytes after 39 completed passing rooms. Its exact validated snapshot and SHA-256 are preserved in native/completed-response-snapshot.json and collector-resume.json. No gameplay/strict-gate failure or source mismatch was observed. The owned collector was intentionally stopped before further growth. Remaining cases resume in bounded mode/seed/room-size jobs under native-bounded; Linux uses the same bounded scheme. Every imported case is revalidated and the aggregate must cover exactly 72 native / 48 Linux rooms without duplicates or missing cells. This changes collection lifetime, not per-room inputs, jitter, deadlines, history or pass conditions. The partial snapshot alone is not a completed matrix pass.

Native checkpoint: all **72 response rooms / 1,632 action samples** completed their original per-room gates. The first sustained pass passed the Mr. Wrong/Tasselbottom, four-player and Loopy profiles and all 15 startup checks, but the Moonshine/Hoagie/Swift profile failed after 20 checks. Preserve native-bounded/combat-3p-211 as a failure; six completed terminal arms do not satisfy the planned eight. Its predicted grip was corrected away before pummel.

A diagnostic replay also failed the grab setup. Server attempt data reproduced Hoagie's active grab missing eligible, shielding Swift: the generic fixture gap was about 23 units. Hoagie's authored offset 48 and radius 12 are scaled by the existing engine to a 36-unit offset / 9-unit radius; grounded vertical placement leaves a narrow valid horizontal band against Swift. The fixture now uses getActiveHitboxWorldPos rather than authored offsets and positions the victim relative to the actual settled holder, with a tighter three-unit setup tolerance. A negative-control test retains the original miss and verifies the centered contact in both facings. No hitbox, immunity, input identity, deadline, workload count or pass gate changed. Actual three-player pair-order metadata is now recorded correctly. All four native sustained profiles are being rerun in native-reliability before Linux qualification.

Native final checkpoint: all 72 response rooms / 1,632 actions passed aggregate coverage, artwork, ordering, convergence and original-edge checks. All 7,060 checked response edges were accepted, with no initial rejections. Online predicted onset p95/max: 15.1/16.9 ms over 1,360 actions. Per-action worst presentation-gap p95/max: 21.6/29.6 ms. The finalized four-profile native sustained pass completed 132 workload checks, 2,736 accepted checked controls, all 32 exact terminal sequences, both visual gates and convergence; all 15 startup/pause/reconnect checks passed.

Linux checkpoint before final analysis: response capture completed all 48 rooms / 1,088 actions without a per-case failure; sustained qualification and combined analysis were still pending at that point. The response fixture runs actual LocalMatch/GameClient and shipped Pixi artwork with equivalent per-seat rendering load, but excludes the main menu, camera, HUD and audio. Full-game sustained/startup fixtures cover the normal application separately. DOM-key-to-render-submission timings are predicted presentation onset, not server contact confirmation, GPU completion, physical scanout or WAN latency.

### Final expanded qualification results

| Measure | Native GPU browser | Linux / SwiftShader |
| --- | --- | --- |
| Response rooms / actions | 72 / 1,632 | 48 / 1,088 |
| Online action samples | 1,360 | 816 |
| Online predicted onset p95 / max | 15.1 / 16.9 ms | 4.8 / 10.7 ms |
| Per-action worst presentation-gap p95 / max | 21.6 / 29.6 ms | 43.5 / 70.6 ms |
| Per-action worst renderer-completion-gap p95 / max | 23.4 / 33.3 ms | 45.3 / 73.0 ms |
| Per-action worst renderer CPU submission p95 / max | 0.6 / 1.3 ms | 0.7 / 2.3 ms |
| Accepted response edge identities | 7,060 / 7,060 | 3,956 / 3,956 |
| Sustained workload checks | 132 / 132 | 132 / 132 |
| Accepted sustained checked controls | 2,736 / 2,736 | 2,848 / 2,848 |
| Actual terminal 3/2/1 sequences | 32 / 32 | 32 / 32 |
| Startup / pause / reconnect | 15 / 15 | 15 / 15 |

Every planned fighter/action/facing/size/seed cell passed, with no ordering violations, missing artwork, unrecovered checked edges, resyncs or hard recoveries in the qualified workloads. All eight finalized sustained rooms passed both visual gates and exact checkpoint convergence. Response and sustained cost observers dropped zero records. Linux build, six roster/geometry tests, all 44 boundary/visual-analysis tests and graphics smoke passed; native builds and corresponding benchmark tests passed. Gameplay/client/server source hashes match the previously qualified runtime. The sustained contact/art/order/recovery gate expression is byte-identical to its original; only benchmark roster selection, grab setup and pair-order metadata changed.

The [portable aggregate analyzer](../../scripts/bench/roster-jitter-analysis.cjs) passed the complete 120-room / 2,720-action union and still rejects the original three-player 20-check / six-terminal failure as a negative control. Native-bounded's original failed global qualification remains failed. Bounded collector summaries intentionally leave aggregate pass pending; the derived analysis supplies complete coverage verification. Analyses finalized after timed capture are recorded separately. The earlier unrelated Loopy/Tasselbottom timeout did not recur in this sweep; no causal fix is claimed for that historical timeout.

### Remaining cadence and profiled stress finding

Strict response/reliability passing does **not** close the rendering-polish or release gate. Linux had **144 / 816** online action windows with presentation gaps above the 35 ms review flag; native had 0 / 1,360. The Linux local four-player control also measured renderer-completion-gap p95/max **69.8 / 75 ms**, versus online four-player **50.9 / 73 ms**. Fast onset can coexist with later animation stalls. These are maxima per action within 200 ms after the key, then aggregated, not every-frame percentiles. The broader matrix is not a matched comparison with the earlier nine-room 25.4 ms maximum.

Two separate CPU/task-profiled Linux replays retain the same runtime, full jitter and eight-CPU / 8 GB allocation. A profiled 80.1 ms gap overlaps a **73.2 ms GLES2::ReadPixels** span under Chromium Commit / command-buffer waiting; program/native samples dominate that window. This supports a software-compositor readback bottleneck rather than a large JavaScript render submission. It does not uniquely attribute every original unprofiled gap. Whole-capture renderer maxima include startup/positioning (native 25.8 ms, Linux 150.8 ms); the action-only values above are separate.

Profiled seed 17 failed: one original Attack release (tick/seq 558) reached server tick 571, **13 ticks late against the unchanged 12-tick deadline**. Its requested 230 ms upstream injection delivered in about 230.4 ms; a same-identity retry waited behind FIFO ordering and also expired. Seed 211's profiled replay passed. The failure remains preserved under linux-cadence-profile; it is not counted as a qualification pass or declared fixed. Two additional fresh, **unprofiled** seed-17 rooms passed all 64 actions, original-input acceptance and convergence, with no lost edges. They establish non-recurrence in those repeats, not a cause for the profiled loss. A separate confirmation launcher typo stopped before a room opened; the corrected runs and failed launcher log are retained.

### Next step and release boundary

At that checkpoint the next step was tracing the profiled release's clock/headroom margin while preserving identities and deadlines. The subsequent arrival-floor fix below qualifies that correction; GPU-backed Linux / independent-client cadence remains open. Then complete independent-machine WAN, physical-input/display and controlled staging. Keep the software readback evidence and profiled failure visible; do not widen a deadline or reduce workload/probe/visual targets to pass. No further application runtime change was justified by this pass. **No commit, push, deployment or production-default change.**

[Curated results and retained failure lineage](../assets/reviews/roster-jitter-2026-12-05.json) accompany raw reports, exact imported snapshot, profiles, confirmations, source audit and launchers under test-results-roster-jitter-2026-12-05.

Validation: all 50 benchmark regression tests passed. Documentation checking passed 1,699 relative links across 74 Markdown files with zero broken links. Changed benchmark syntax and UTF-8 checks passed; the current analyzer still rejects the original failed workload. Runtime source audits found zero mismatches, and all task-owned containers were removed after preserving evidence.

## Pending-input arrival floor — December 5, 2026

**Fix qualified on native and Linux; production unchanged.** Original evidence: test-results-roster-jitter-2026-12-05/linux-cadence-profile/online-17. Release tick/seq 558 was sampled with server estimate 552, model head 557 and a fresh clock. The server was logically at 556 when the packet queued. Startup RTT 311 ms had primed arrival reserve 8, with no later reserve adjustments; pending-slot retention nevertheless allowed six ticks relative to the estimate. The requested 230 ms injection delivered in about 230.4 ms at server tick 571, thirteen ticks late against the unchanged twelve-tick deadline. Its same-identity retry remained behind FIFO ordering.

The candidate requires a retained pending slot to satisfy the existing quiet-polling floor, max(6, reserve - 1), rather than the constant six-tick floor. At reserve 8 this rejects a decayed six-ahead unissued slot and advances only unissued counters to the normal eight-ahead target. Seven-ahead pending slots remain usable. Fixed-lead behavior, the six-to-eight envelope, freshness/replay guards, server admission, assigned commands and retry identities are unchanged. No old packet is re-dated or rescued.

A new regression failed on the baseline (next unissued tick 16 instead of required 18 at the translated captured boundary), then passed with the candidate. It retains the original encoded issued press, sequence-minus-tick offset and input bits, rejects the old thirteen-tick-late packet under the original history window, accepts the safely assigned fresh release, and still rejects nine-ticks-future input. All 104 pilot/reserve/receipt/retry tests passed. Profiled Linux seeds 17 (two fresh rooms) and 211 were rerun first, followed by native/Linux response, sustained exact-hitlag and startup/reconnect qualification. Original failures remain preserved. Raw candidate evidence: test-results-attack-release-2026-12-05.

### Arrival-floor qualification results

The new regression failed on the unchanged baseline and passed after the fix. All existing pilot tests remained intact. Method-level and whole-file comparison prove that **canSample is the only changed gameplay/runtime method**; all 24 other pilot methods, input assignment/encoding/sending, clock primitive, retry implementation and server admission sources are unchanged. Already-issued wire bytes remain identical and sequence-minus-tick offset is preserved. The old thirteen-tick-late packet still fails the unchanged deadline.

Three fresh, fully CPU/task-profiled Linux four-player replays passed: seed 17 twice and seed 211 once. They completed **96 action samples**, **24 accepted Attack releases**, and **460 / 460** checked edge identities. The trace observed five six-to-eight unissued-slot corrections, including an actual Attack release. That corrected release was accepted and later retried as the same tick/sequence with a duplicate acknowledgement. No unsafe pending-slot retention or lost edge was observed. The final analyzer still rejects the byte-identical original seed-17 failure, including its unaccepted Attack release at tick/seq 558. The old failure is retained, not relabeled.

| Targeted unprofiled qualification | Native GPU browser | Linux / SwiftShader |
| --- | --- | --- |
| Response rooms / actions | 7 / 168 | 7 / 168 |
| Online predicted onset p95 / max | 15.3 / 16.8 ms | 6.0 / 10.4 ms |
| Accepted response edge identities | 650 / 650 | 578 / 578 |
| Monitored online Attack releases accepted | 30 / 30 | 30 / 30 |
| Sustained workload checks | 68 / 68 | 68 / 68 |
| Accepted sustained checked controls | 1,471 / 1,471 | 1,363 / 1,363 |
| Actual terminal 3/2/1 sequences | 16 / 16 | 16 / 16 |
| Startup / pause / reconnect checks | 15 / 15 | 15 / 15 |

All four sustained rooms retained the complete two-round workload, eight terminal sequences per room, original-input acceptance, both visual gates and exact checkpoint convergence. No contacts, probe targets, freshness/replay limits or server deadlines were relaxed. No artwork or ordering failures were recorded. Across the response and profiled fixtures, **84 monitored network Attack releases and all 1,688 checked edge identities were accepted**. Sustained fixtures separately accepted all 2,834 checked controls.

This is targeted fix qualification: local and online two/four-player controls at seeds 17/211, an additional three-player seed-17 case, three profiled four-player replays, two/four-player sustained rooms and startup/reconnect. The combined response/sustained roster union covers all ten fighters on each platform. It is **not** a rerun of the preceding 120-room full-roster matrix. Profiled evidence stays separate from unprofiled response timing. DOM-key-to-predicted-submission onset does not measure WAN contact confirmation, GPU execution or physical scanout.

### Server build-test isolation

The first Linux server suite failed when its production-entry and static-asset fixtures each ran pnpm build concurrently against the same dist tree. The overlapping build removed atlas-effects-live-0.png while the other compactor read it. Windows skips the POSIX static-asset suite, explaining its different initial outcome. The failed Linux log and qualification remain preserved. Browser fixtures use the separate Vite/public-asset path; their individual strict results are retained.

The server Vitest configuration now sets **fileParallelism: false**. Source comparison confirms that only this test-execution setting and its comment changed: include filters, assertions and skip conditions are identical. Full default server-suite reruns then passed on both platforms: **916 passed / 16 existing skips on Windows**, **919 passed / 13 existing skips on Linux**, out of the same 932 cases. All 57 Linux files passed. No fixture or assertion was omitted.

The serial-stage source manifest differs from the browser-stage manifest only in apps/server/vitest.config.ts; every gameplay and assertion source is identical. Aggregate verification explicitly requires the complete serial replacement gate, source lineage and original failure marker; it does not overwrite the failed parallel result. Source audits found zero mismatches.

### Validation and next step

Native and Linux builds passed, with **1,835 client tests**, **1,314 engine tests plus one existing skip**, and **50 strict benchmark tests** per platform. The full default server reruns above passed after isolation. Linux graphics smoke passed. Reproducible [profile analysis](../../scripts/bench/attack-release-profile-analysis.cjs), [qualification analysis](../../scripts/bench/attack-release-floor-analysis.cjs) and [curated evidence](../assets/reviews/attack-release-floor-2026-12-05.json) retain the original failure, baseline-failing regression, live slot correction, exact identities, gate results and source proofs. Raw artifacts and executed launchers are under test-results-attack-release-2026-12-05.

The profiled Attack-release defect is closed for this qualified candidate. Continue with GPU-backed Linux / independent-machine cadence, WAN and physical-input/display validation, then controlled staging. Software-compositor cadence remains open: targeted native presentation-gap p95/max was **21.8 / 29.7 ms**, while Linux measured **67.8 / 86.9 ms**. These are per-action maxima within 200 ms, then aggregated; the narrower cohort differs from the preceding matrix. No renderer change or cadence improvement is claimed. **No commit, push, deployment or production-default change.**

Final checks: documentation checking passed 1,703 relative links across 74 Markdown files with zero broken links. Changed files passed UTF-8 and analyzer syntax checks. The original failed report fingerprint is preserved and its lost release still fails the final analyzer. All task-owned containers were removed after preserving evidence.

## GPU-backed Linux compositor qualification

December 9, 2026: GPU-backed Linux and native control qualification passed, but **cadence signoff remains open and production is unchanged**. The confirmed correction is in the test environment and instrumentation; application, engine, input identities, retry behavior and server deadlines are byte-identical to the December 5 arrival-floor candidate. [Dated results](../assets/reviews/compositor-cadence-2026-12-09.json) · [Reproduction guide](../guides/CANONICAL-PILOT-LINUX.md#verified-wsl-gpu-compositor-runs).

### What the compositor evidence establishes

The cached Docker image initially exposed CUDA/RTX visibility but Chrome still used SwiftShader with GPU compositing disabled. Read-only exposure of both WSL graphics-library and user-mode-driver directories, plus /dev/dxg and a virtual X display, established actual hardware WebGL: Chrome 158.0.8127.107 reports ANGLE / D3D12 / NVIDIA GeForce RTX 5080 and GPU compositing enabled. No host driver or production settings were changed. The benchmark-only hardware mode now fails before workload execution if WebGL2, hardware renderer identity or GPU compositing cannot be proved. Each response canvas also reports its renderer. Default benchmark launch settings remain headless Chrome.

Across four GPU diagnostic profiles (seeds 17 and 211, initial and seat-marked repeats), sampled action windows contained **zero GLES2::ReadPixels events**; longest Commit was 0.495 ms. The historical disabled-compositor profile had a nested 73.239 ms readback/73.771 ms Commit. That history is preserved, not treated as a matched causal performance comparison. A same-day **headed SwiftShader control with compositing enabled also had zero readbacks**, with Commit at most 2.067 ms. Thus the old readback signature depends on the browser/compositor configuration; it is not evidence of a synchronous game readPixels call or proof that GPU hardware alone fixes cadence. Source inspection found no explicit readPixels/extract/preserveDrawingBuffer calls in client application code.

Trace-only performance marks now identify each seat's renderer PID before match startup. In marked GPU replays, each seat's worst sampled action-window gap was 25.3–38.2 ms while its longest overlapping renderer task was 1.161–8.573 ms. Those durations are nested and must not be summed. The missing time has not been conclusively attributed to application timers, browser scheduling, the virtual display or the host scheduler. No speculative game-renderer or input-timing patch was made.

### Unchanged strict qualification

- Seven unprofiled GPU Linux response rooms passed: local 2/4 players; online seeds 17/211 at 2/4 players, plus seed 17 at 3 players. All 168 Move/Attack/Shield/Jump samples in both facings passed artwork, finite response, ordering and applicable transport/convergence gates.
- Two native RTX/D3D11 online controls (seed 17, 2/4 players) passed all 48 samples. Four separate GPU diagnostic profiles passed 128 samples and input acceptance; profiling is not latency qualification. Across these response/profile runs, all 74 monitored network Attack releases and 1,560 checked edge identities were accepted without retiming issued commands.
- Full-strength sustained GPU combat passed 32 two-player and 36 four-player workload checks, all 1,430 checked controls, all **16 exact terminal entry sequences [3,2,1]**, both visual gates, required contact counts and exact checkpoint convergence. Rosters were Swift/Abe (seed 211, uplinks 80/20) and Zane/Velvet/All-Rounder/Loopy (seed 17, uplinks 20/80/20/60). These fixtures plus response fixtures cover ten fighters in union; this is not an exhaustive fighter-by-room-by-seed rerun.
- All 15 GPU startup/pause/reconnect checks passed. Native and Linux builds passed; each platform passed 11 graphics-gate and 50 existing strict benchmark tests. Full application test suites were not rerun for benchmark-only changes; the previous complete regressions remain the frozen runtime baseline.
- Negative controls rejected software fallback, a missing action or seat, lost Attack-release acceptance and reduced jitter. The original failed December 5 release report still fails and retains SHA256 fb4daca7558f9562962554bdf42f8adbb264242f90b19f4795fd8e4e37cc1e73. No workload or strict gate was weakened.

| Unprofiled cohort | Action onset p95 / max | Per-action presentation-gap p95 / max | Completion-gap p95 / max |
| --- | --- | --- | --- |
| GPU Linux online, 120 actions | 24.7 / 27.4 ms | 37.7 / 59.9 ms | 40.5 / 60.0 ms |
| Native online, 48 actions | 15.4 / 16.6 ms | 21.7 / 22.6 ms | 24.0 / 24.6 ms |
| GPU Linux local, 48 actions | 29.0 / 35.6 ms | Not captured equivalently | 59.1 / 73.9 ms |

Gap statistics aggregate the maximum within 200 ms after each action, not an all-frame p95. Onset is DOM key to predicted submission, not hardware input or scanout. The same-day unprofiled software control exceeded the unchanged 50 ms alert twice: Hoagie Shield 56.7 ms and Mrs. Tasselbottom Jump 53.2 ms. Its per-action presentation max was 73.1 ms. Those failures remain visible as diagnostic failures; they are not included as passing hardware qualification. Local completion outliers also show that remaining cadence cannot be attributed solely to the network.

### Evidence, reproduction and next step

Raw build logs, immutable response/trace reports, graphics probes, two source-phase manifests, source proofs, negative controls and operator scripts are retained under test-results-compositor-2026-12-09. The second source phase adds only pre-match markers on the task-trace path; application and assertion sources are unchanged. Replay the portable aggregate with:

```powershell
node --max-old-space-size=8192 scripts/bench/compositor-cadence-analysis.cjs test-results-compositor-2026-12-09
```

**Next:** correlate per-client presentation timer deadlines and callback delivery with BeginFrame/compositor scheduling, retaining local four-player controls. Verify on an independent GPU-backed Linux/display/client machine before claiming the remaining 59.9/73.9 ms gaps resolved. Independent-machine WAN, physical input/display timing and controlled staging remain open. This WSL2/Xvfb shared-host result does not provide those signoffs. All three task-owned containers were removed after preserving evidence. Production remains unchanged.

## Timer and browser-frame scheduling

December 9, 2026: traced timer requests, animation-frame timestamps, callback delivery, actual draws and same-PID Chromium tasks. **The confirmed fixes are to measurement fidelity and GPU test configuration; application timing remains unchanged.** Strict native/GPU qualification passed; cadence and production release signoff remain open. [Dated evidence](../assets/reviews/frame-scheduling-2026-12-09.json) · [Capture and reproduction guide](../guides/CANONICAL-PILOT-LINUX.md#timer-and-browser-frame-tracing).

### Findings and corrections

1. The windowed Chrome/Xvfb path delivers rAF timestamps at a median **33.3 ms (about 30 Hz)** across the sampled local and online clients. Callback requests were already pending; the large gaps were not matching long renderer tasks. One local sample had a 61.8 ms completion gap, browser frame timestamps 66.7 ms apart, a pending next callback that took 62.2 ms to arrive, and at most 1.017 ms in an overlapping same-renderer task. Online captures likewise contain late frame/timer delivery with short renderer work. Requested timer delay is not a browser execution guarantee, and nested task durations must not be summed. This identifies time before callback delivery; it does not pinpoint the sole OS/compositor component.
2. The old isolated local fixture painted inside every LocalMatch snapshot callback. The actual main.ts callback updates artwork and lets Pixi paint independently. The fixture therefore recorded up to **four draws in one catch-up rAF**, and no draw when no simulation tick ran. Corrected it to update every snapshot and paint the latest pose once per Pixi ticker frame. A labeled snapshot control remains available. The artwork-update body is byte-identical; physics, input polling, snapshots, game rendering code and game timing are unchanged. Three regressions verify catch-up updates, paints without a new tick, and teardown. Draw CPU costs before/after this measurement correction are not directly comparable.
3. Added explicit **ETH_BENCH_HEADLESS=1** to the hardware-only WSL benchmark mode. The same renderer reports ANGLE/D3D12/RTX 5080 with GPU compositing enabled, but median frame timestamps become **16.7 ms (about 60 Hz)**. Default launch behavior, frame-rate caps, input lead and server deadlines were not changed. The windowed/headless control changes the browser path, not the game. GPU fallback still fails before workload execution.

Six timer/rAF observer regressions preserve IDs, arguments, receivers, cancellation, exceptions, microtask order and delay-object semantics. Instrumentation is opt-in, bounded and rejects dropped history. Local task tracing now starts before either mode and records navigation origins plus pre-match seat PID marks. Captures remain diagnostic; their latency numbers cannot qualify unprofiled response.

### Controls and strict retest

The instrumented controls retain the failures: the corrected **windowed** local fixture still has six actions above the unchanged 50 ms alert, with a maximum 56.9 ms. It paints once per rAF while remaining on the 33.3 ms median browser path. The corresponding headless GPU local/online controls have no >50 ms alerts and paint once per rAF, but their frame-timestamp p95 still reaches about 33.3 ms. The initial diagnostic history and legacy draw controls remain unchanged. This is not a claim that all cadence tails or production gameplay lag are resolved.

Unprofiled qualification then ran with observer/task/CPU tracing disabled, hardware proof mandatory, full-strength ordered jitter, server-owned upstream delay and asymmetric uplinks. All **216 action samples** passed: 168 in seven GPU Linux rooms and 48 in two native RTX controls. All 42 monitored network Attack releases and 886 checked response edge identities were accepted. Both facings and Move/Attack/Shield/Jump were checked.

Full-game GPU sustained combat passed all **68 workload checks, 1390 checked controls and 16 exact terminal entry sequences [3,2,1]**, both visual gates, required contact counts and checkpoint convergence. All **15 startup/pause/reconnect checks** passed. Rosters/seeds/uplinks match the previous strict cohort. Ten fighters are covered in union, not an exhaustive roster-by-room-by-seed matrix. Native/Linux builds passed; each platform passed **21 graphics/scheduling tests plus the 50 unchanged strict benchmark tests**. Complete client/engine/server suites were not rerun for benchmark-only edits; their previous full runs remain the unchanged application baseline.

| Unprofiled cohort | Action onset p95 / max | Per-action presentation-gap p95 / max | Completion-gap p95 / max |
| --- | --- | --- | --- |
| Headless GPU Linux online, 120 actions | 18.0 / 23.9 ms | 27.3 / 30.7 ms | 29.6 / 36.1 ms |
| Headless GPU Linux local, 48 actions | 34.3 / 35.8 ms | Not captured equivalently | 26.7 / 27.4 ms |
| Native online, 48 actions | 14.9 / 15.2 ms | 26.0 / 30.7 ms | 27.0 / 34.7 ms |

Gap statistics aggregate the maximum within 200 ms after each action, not all-frame p95. Onset is DOM key to predicted draw submission, not physical input or scanout. Painting the latest pose on every frame is distinct from model/pose advancement and animation smoothness. Old 59.9/73.9 ms windowed/snapshot outliers remain historical evidence; new numbers are not a like-for-like production optimization claim.

### Preservation and next step

Source proofs show no application, engine, input, transport, replay, clock or admission changes. The private presentation loop and LocalMatch remain byte-identical. Negative controls reject legacy local painting, instrumented timing submitted as qualification, missing seats and software fallback. The original failed December 5 release report still fails with its original SHA256. No workload, contact, visual, input-acceptance or latency gate was weakened. The task-owned GPU container was removed after all evidence was copied.

Raw immutable reports, scheduler rows, Chrome traces, source manifests/proofs, negative controls and operator scripts are retained under test-results-frame-scheduling-2026-12-09. Reproduce the strict aggregate with:

```powershell
node --max-old-space-size=8192 scripts/bench/frame-scheduling-qualification.cjs test-results-frame-scheduling-2026-12-09
```

**Next:** repeat corrected-fixture and full-game cadence on independent GPU-backed Linux with a real display, including local input/draw ordering and remaining tails. Then complete independent-machine WAN and physical-input/scanout checks before controlled staging. The shared-host windowed path and its alerts stay open; headless GPU calibration does not replace that signoff. **Production remains unchanged.**

## Windows display qualification

December 9 captures, aggregated December 18, 2026. **The private pilot passed this same-host Windows test.** No production changes. [Curated measurements and controls](../assets/reviews/real-display-2026-12-09.json) · [Display procedure](../guides/NATIVE-DISPLAY-AND-WAN.md) · [Remaining online checks](GAME-COMPLETION.md#r5--qualify-online-play-and-operations).

Headed Chrome 158 on an RTX 5080 used NVIDIA D3D11 hardware compositing. Each seat had a separate visible 1280×720 viewport in a non-overlapping window on the physical portrait monitor. The first nine setup attempts failed before gameplay because Windows scaled the destination window to 150%. Moving first, waiting for the monitor change and then sizing corrected the fixture. One later four-seat review timed out before measured input. Four empty action lists, the missing continuation marker and matching source manifests establish that the fresh tail reran the unmeasured case. All failures remain recorded. Required foreground checks completed. Computer Use stopped on an optional later capture because the browser URL could not be verified. No optical or human motion signoff is inferred.

| Mode | Samples | Action onset p95 / max | Largest render-completion gap per 200 ms window, p95 / max |
| --- | ---: | ---: | ---: |
| Local, 2 and 4 seats | 48 | 36.7 / 36.7 ms | 27.4 / 27.6 ms |
| Pilot, 2–4 seats | 120 | 12.6 / 13.7 ms | 22.2 / 26.4 ms |

The seven unprofiled response rooms exercised Move, Attack, Shield and Jump in both facings on five fighters. Full-strength ordered jitter used seeds 17 and 211 in two and four seats, plus seed 17 in three. The pilot presentation-gap p95 / maximum was 20.7 / 22.3 ms. No equivalent local presentation sample was recorded. All 650 checked input edges including 30 Attack releases were accepted. Both combat reports passed, with 32 + 36 checks, 617 + 852 controls, both visual checks, 16 complete terminal-hitlag sequences and convergence. The retained diagnostic suite passed 76 tests.

Response is measured from browser input to observed action onset. Do not interpret a smaller pilot number as faster authoritative contact or lower physical input latency. The aggregate verified source identity and unchanged input/deadline and visual gates. Negative controls rejected hidden or displaced windows, missing or duplicate reviewers, missing foreground proof, headless and software renderers. The original December 5 lost-release report still fails.

With the retained source audit and negative controls present, rerun the local aggregate using `node --max-old-space-size=8192 scripts/bench/real-display-analysis.cjs test-results-real-display-2026-12-09`. The six windowed Linux alerts remain historical evidence. Native Linux display testing, physical input to scanout, independent networks and controlled staging remain open. No second computer is available for WAN testing.
