# Everybody Throws Hands • game completion plan

**18 December 2026 · Proposed release scope · [Audit and screenshots](GAME-AUDIT-2026-12-18.md) · [Active work](ACTIVE-WORK.md)**

**Next action.** [R3.4 CPU matches](BALANCE-CPU-2026-12-18.md) finished locally. Begin R3.5 worlds and training. Human sets remain open. R3.1 timing and selection follow-ups remain open. The [R2 hardware and new-player review](#r2-gameplay-review--18-december-2026) remains deferred. See the [production smoke and paused forfeits](#production-smoke-and-paused-forfeits) update.

## What finished means

A player can identify their fighter, start a match quickly, read a hit, recover, understand the result and play again without fighting the interface. A returning player can train with any roster member and trust saved routines. A four-player room can finish, reconnect and rematch without divergent results. The cabinet illustration, world art, fighter animation and sound should feel like parts of the same game.

Target the existing **desktop browser** game with ten fighters, ten worlds, 41 lessons, local 2–4 seats including CPU, private online 2–4 clients, keyboard and supported controllers. Console-quality presentation is the design goal. Native console ports, public matchmaking, ranked play, a campaign, new paid content and extra fighters are outside this proposed release. Consider them after this loop is finished.

There are **six delivery milestones after the audit**. A milestone closes when the listed evidence exists. Historical results count for unchanged scope. This is a new release checklist, so its count does not measure the percentage of the game already built.

| ID | Deliverable | Current status | Exit decision |
| --- | --- | --- | --- |
| R0 | [Evidence baseline](GAME-AUDIT-2026-12-18.md) | Complete locally | Four defects isolated, screenshots and measurements retained. |
| R1 | [Trustworthy first fight](#r1--repair-the-first-fight) | 4 of 4 complete locally | A1–A4 have failing-before and passing-after regressions. |
| R2 | [One polished match](#r2--prove-the-presentation-in-one-match) | R2.1–R2.5 and [continuous playback](#r2-gameplay-review--18-december-2026) reviewed locally · hardware listening and usability open | One playable flow passes visual, input, sound and load review. |
| R3 | [Roster and gameplay](#r3--finish-the-roster-and-gameplay) | R3.1–R3.4 reviewed locally, worlds and training next | All fighters, roles, stages and difficulty tiers meet the gameplay checks. |
| R4 | [All screens and hardware](#r4--finish-the-whole-player-journey) | Partial coverage | All flows, devices, accessibility and performance targets are signed off. |
| R5 | [Online and operations](#r5--qualify-online-play-and-operations) | Same-host pilot passed. WAN blocked | Independent clients, sustained load, recovery and rollout controls proven. |
| R6 | [Release and aftercare](#r6--release-a-reproducible-candidate) | Pending | Rehearsal, authorized rollout, smoke and observation complete. |

Work through R1 in order. Start load profiling and R5 isolation alongside it. R2 sets the visual standard for R3 and R4. R5 can advance through local tests while hardware is unavailable. Keep the private pilot disabled for public play until it qualifies. Isolate local quality improvements from the online protocol so a blocked WAN test need not halt art, training or local fixes.

## R1 • Repair the first fight

| Order | Change | Evidence required to close |
| --- | --- | --- |
| R1.1 | **[Artwork readiness](#r11-artwork-readiness--18-december-2026) · Passed locally.** Make local, Dojo and online preparation return a complete, validated result for the selected lineup. Preserve the explicit legacy mode. Show a recoverable explanation, Retry and Back. Clear only failed promises and ignore stale lineup completions. | Recreate [A1](GAME-AUDIT-2026-12-18.md#a1--a-missing-atlas-starts-a-local-fight-in-polygons). Interrupt first and later pages, stage art and a non-idle attack. No silent fallback, early countdown or duplicate music. Retry the same lineup, change it mid-load and reconnect during preparation. Pass cold, warm and constrained connections with 2 and 4 distinct fighters. |
| R1.2 | **[Dojo recording integrity](#r12-dojo-recording-integrity--18-december-2026) · Passed locally.** Give all gameplay surfaces one tested full-roster validation rule. Keep the legacy three-fighter guard scoped. Restore existing version-1 tapes without resetting progress. | All 10 fighters × 3 slots record, reload and replay the same inputs including mirror, charge and release. Exercise a page reload and slot change. Reject malformed frames, unknown fighters and oversized recordings. Keep all 410 fighter-by-lesson cases green. |
| R1.3 | **[CPU pursuit](#r13-cpu-pursuit--18-december-2026) · Passed locally.** Trace targets and jump decisions in the seven failed fighter/world combinations. Plan viable intermediate landings, recognize failed routes and choose another approach. Check the duplicate shield branch separately. Preserve fighter physics and use the bot's actual reaction and error budgets. | All 900 baseline placement tests connect within 600 ticks. All 126 extended reproductions connect within the same limit and show no recurring stall on renewed pursuit. Test offset targets, hit interruption and respawn. Retain descent, overlap, ledge recovery and ordinary duel coverage. Report exceptions individually. |
| R1.4 | **[Seat visibility](#r14-seat-visibility--18-december-2026) · Passed locally.** Fit Ready, Back, the roster, current fighters and prompts before scrolling. Use a compact comparison or a detail toggle when height is constrained. Vary default CPU picks, keep mirror choices explicit and preserve the previous lineup on Back. | Check 2/3/4 local seats and online host/guest with long names and duplicates. All required controls fit at 1024×576, 1280×720, 1366×768 and 1920×1080. Check focus, visible bounds and activation before auto-scroll. Keep the entire world story visible. No hiding content or shrinking prompts to pass. |

Capture the current checkout before selecting release files. Review untracked runtime and benchmark dependencies separately from ignored output. Do not deploy a dirty snapshot or sweep raw logs into a release.

### R1.1 artwork readiness • 18 December 2026

**Passed locally.** The [original failure](GAME-AUDIT-2026-12-18.md#a1--a-missing-atlas-starts-a-local-fight-in-polygons) reproduced on this working tree before the fix. Two requests for Zane’s first atlas failed and World 01 went live after 4,112 ms with a polygon fighter and no alert. On the fixed build the [recovery screen](../assets/reviews/r11-artwork-2026-12-18/blocked.png) stayed blocked for an additional 4.3 seconds. Pressing Enter on Retry started the [same two fighters](../assets/reviews/r11-artwork-2026-12-18/first-live.png). The [four-fighter recovery](../assets/reviews/r11-artwork-2026-12-18/later-live.png) also retained seat order.

**Behavior.** Full-body play requires the 135 common clips for each selected fighter, valid frame crops, roots and scales, decoded pages, texture preparation, the selected backdrop and platform textures. Selection preloads carry their result through confirmation. A partial lineup cannot become the in-use lineup. Failed requests are retryable, healthy pages remain cached, and obsolete selections cannot start a match. Missing drawings and hidden KO poses cannot expose the underlying parts. Shared decorative effects remain optional. Explicit legacy mode still uses the original three choices.

| Check | Observed result |
| --- | --- |
| Compiled local and Dojo | Interrupted Zane pages 0 and 1, an out-of-bounds third Jab frame, a missing main platform and an interrupted backdrop all stopped startup. No snapshot, countdown or stage music appeared while blocked. Retry gave one music start and one countdown in local play. Practice started directly. Velvet’s first page was requested once per case. |
| Stale completion | Held Zane’s request open, used Back, chose Swift and released the old request. Only Swift and Velvet started. |
| Roster and legacy | Three lineups covered every fighter. Each of 30 consecutive rendered samples per lineup showed the correct body and clip in each seat after retry. Legacy started without a full-body atlas request. |
| Two-client rooms | A pending second page did not delay the failure alert. Changing fighter and reconfirming the same pair worked. Reload during preparation withdrew the ready flag. The returning guest retried directly. A live reload restored the seat and snapshots with zero fighter renderers until successful preparation. |
| Four-client room | One guest lost a later page. The room stayed at 3/4 with no countdown or fighters. One guest retry restored all four bodies in slot order on every client. |
| Constrained and warm starts | Both 8 Mbps interruption cases succeeded. The warm runs reused every atlas via HTTP 304, five of five with two seats and eleven of eleven with four. |

[Reproduction guide](../guides/TESTING.md#artwork-readiness-and-recovery) · [Dated results and measurement definitions](../assets/reviews/r11-artwork-2026-12-18/results.json)

Windows headless Chrome, 1280 × 720, local quality-96 build and separate development diagnostics. The working tree includes prior uncommitted work on `307e28f`. Client tests passed 1,836/1,836. Server tests passed 917 with 13 existing ledge characterization skips and three Windows static-serving skips. All eight focused browser tests passed. An early run overlapped the server suite’s rebuild and was discarded. The cache check now reads wire-level 304 responses because browser transfer sizes include headers. No live service, deployment or public pilot change. These single-run checks establish recovery behavior. Loading budgets, cross-browser and hosted qualification remain open.

### R1.2 Dojo recording integrity • 18 December 2026

**Passed locally.** Before the change, [A2](GAME-AUDIT-2026-12-18.md#a2--two-saved-dojo-fighters-fail-to-reload) reproduced in all three slots for Zane Corvo and The Velvet Reply. The other 24 round trips passed. The old decoder rejected even a valid 900-tick digital Velvet tape.

The [shared playable ID check](../../packages/shared/src/constants/characters.ts) now uses the registry’s own keys. Dojo profiles, saved routines, local lineup choices, fighter stats, comparison and server character selection use that rule. The narrow legacy parts guard still accepts only the original three. The [decoder](../../apps/client/src/practice/PracticeRoutine.ts) reads version 1 in place. No migration or progress reset is required. Tapes already overwritten or deleted cannot be recovered.

| Check | Observed result |
| --- | --- |
| Full roster in Free Practice | All 30 recordings restored after a page reload and slot changes. All 60 partner playbacks matched the recorded attack, charge, source and release tick with the expected facing. Saved bytes and completed Jab markers survived. |
| Timing | Slots 1, 2 and 3 held 6, 7 and 8 charge frames and released on tape ticks 9, 10 and 11 respectively, counting the initial neutral tick as tick 1. Both mirror settings matched on all ten fighters. |
| Compatibility | A digital Velvet tape produced a mirrored forward tilt on All-Rounder between two invalid slots. Both bad slots disabled playback without overwriting storage. The decoder accepted 900 frames and rejected 901, oversized JSON, unknown or inherited IDs and invalid fields. |
| Controller fields | Tick comparisons covered horizontal digital and analog mirroring, retained vertical intent, face Attack first, right stick first and simultaneous release. These were synthetic inputs. Browser recordings used keyboard controls. |
| Integration | All 410 guided fighter-by-lesson cases passed within 1,868 client tests. Also passed 35 shared tests and 14 focused server tests, including a guest observing every host fighter selection. The server rejected invalid IDs and retained the last valid choice. |

[Reproduction guide](../guides/TESTING.md#dojo-recording-integrity) · [Measured browser results](../assets/reviews/r12-dojo-recordings-2026-12-18.json) · [Recording controls](../TRAINING-LAB.md#recordable-partner-routines)

All 11 recording tests passed in both the development client and the compiled quality-96 build on Windows headless Chrome at 1280 × 720. Counts above are per build. All 60 playback measurements matched between builds. The eight local and online artwork recovery regressions also passed on the development client. Vite warned about the main JavaScript bundle size. Both servers ran on loopback. No public deployment or pilot change.

### R1.3 CPU pursuit • 18 December 2026

**Passed locally.** The [A3 baseline](GAME-AUDIT-2026-12-18.md#a3--a-stationary-high-target-can-still-stall-heavy-cpus) reproduced before edits. The top target went untouched in 21 of 300 attempts. All 126 extended trials missed the 600-tick deadline and 124 still missed at tick 1,800.

**What the traces showed.** Abe started directly under the World 03 target at x 445. The old single-jump preference sent him right toward the lower platform. He took off at x 658, steered left in flight and fell between the platforms. The target is 170 units above the floor. Abe can clear about 162 with a full jump and 286 with both jumps. Mrs. Tasselbottom can clear about 185 with both jumps. All six high targets were beyond that reach from the floor. In World 02 she reversed toward the top before securing the lower platform. Even a successful landing left an 80-unit climb that the old 90-unit jump threshold ignored.

**Change.** [Platform pursuit](../../packages/engine/src/ai/platformPursuit.ts) uses each fighter’s jump speeds and gravity, resolves the target’s support from foot height and chooses a direct climb or one reachable intermediate landing. It holds that destination across the jump, adjusts takeoff after a miss and can switch sides after repeated misses. A failed short hop or a short crossing can use Up Special. Hitstun, loss of target and respawn clear the route. The offset and interrupted tests caught a Down input that sent the bot through the platform just before landing. The bot now finishes the transfer before diving. Fighter physics and difficulty settings are unchanged.

**Shield decision.** The old weighted branch chose Shield on both outcomes. A fresh eligible guard now uses its existing 50% Easy or 70% Medium/Hard weight. The alternative is a neutral input. An established guard stays held subject to execution error. [Seeded tests](../../packages/engine/src/ai/botAI.test.ts) isolate reaction time, the decision threshold and dropped inputs. These are per-decision weights, not measured block rates.

| Pursuer | World | Before, missed by tick 600 | After, first damage range in 18 trials | Browser, first observed damage |
| --- | --- | ---: | ---: | ---: |
| Abe Lincoln | 03 | 18 | 26–31 | 31 |
| Mrs. Tasselbottom | 02 | 18 | 164–282 | 169 |
| Mrs. Tasselbottom | 04 | 18 | 172–301 | 226 |
| Mrs. Tasselbottom | 06 | 18 | 165–270 | 182 |
| Mrs. Tasselbottom | 07 | 18 | 164–281 | 213 |
| Mrs. Tasselbottom | 09 | 18 | 138–207 | 207 |
| Mrs. Tasselbottom | 10 | 18 | 173–283 | 185 |

- All **900 placements** hit within 600 ticks. The latest upward hit was tick 285, descent 59 and overlap 69. All **126** fixed follow-ups passed in both facings across Easy, Medium and Hard. Median first damage was 177 ticks and the latest was 301.
- All **1,260 additional scenarios** passed. Each of 252 combinations tested three consecutive climbs with the same controller, a target 45 units left and right, an actual Jab interruption and a forced stock loss. Maximum times were 332 ticks for a repeat, 329 for either offset, 349 including the Jab and 494 including the KO and respawn delay. No outstanding exceptions.
- All **270 duel samples** dealt damage. The longest damage or stock-loss drought fell from 333 to 305 ticks. There were 288 stock losses. Only one match finished within 30 seconds. These samples do not establish full-match balance.
- **10/10 browser checks** passed in local headless Chrome at 1280 × 720. The seven new cases placed a stationary All-Rounder above a Medium CPU once in each affected world. All six Mrs. Tasselbottom traces showed an intermediate landing. Browser observations sample rendered snapshots. The simulation matrix measures individual ticks. Additional seat seeds used isolated pairs. The separate three-player check covered one free-for-all.

Client tests passed 1,889/1,889. Engine tests passed 1,317 with one existing characterization skip. Focused server tests passed 56 with 13 existing ledge skips. [Reproduction guide](../guides/TESTING.md#cpu-pursuit-and-duel-audit) · [Results by seed, facing and world](../assets/reviews/r13-cpu-pursuit-2026-12-18.json) · [Browser tests](../../apps/client/e2e/cpu-pursuit.spec.ts)

The route planner covers the current layouts with at most one intermediate tier. Test longer routes separately if future worlds add more tiers. Production and the online pilot are unchanged.

### R1.4 seat visibility • 18 December 2026

**Passed locally.** The [original audit](GAME-AUDIT-2026-12-18.md#a4--local-ready-and-navigation-fall-below-the-initial-view) measured a mixed roster. This pass put Mrs. Tasselbottom in every seat to stress the longest name and stacked player markers. At 1280×720 that pushed the old content 95 px past the available height with two seats and 75 px with three or four. Four overlapping markers could cover the name.

| Viewport | Old vertical overflow, 2 / 3 / 4 seats | New content height, 2 / 3 / 4 seats | New overflow |
| --- | --- | --- | --- |
| 1024×576 | 5 / 67 / 67 px | 486 / 529 / 529 px | 0 px |
| 1280×720 | 95 / 75 / 75 px | 612 / 657 / 657 px | 0 px |
| 1366×768 | 68 / 36 / 36 px | 642 / 677 / 677 px | 0 px |
| 1920×1080 | 0 / 0 / 0 px | 874 / 780 / 780 px | 0 px |

- Two-player profiles share a baseline. Three and four seats put the strength and tradeoff beside the three live stats. All seats retain full-body previews. Ready grew from 11 to 13 px and the navigation hint from 11 to 12 px. [Four mirrors](../assets/reviews/r14-seat-visibility-2026-12-18/four-mirrors.png) and [four human seats](../assets/reviews/r14-seat-visibility-2026-12-18/four-ready.png) show the smallest target.
- Fresh CPUs take unused roster choices in order. Changing a seat leaves other picks alone. Back through World Select or player setup preserves the picks and requires fresh human confirmation. Online Back follows Escape, undoing confirmation first. Returning from the host's world picker focuses the restored fighter. [Guest view](../assets/reviews/r14-seat-visibility-2026-12-18/guest.png)
- The [browser regression](../../apps/client/e2e/selection-fit.spec.ts) passed seven scenarios on the compiled quality-96 build. Across **233 picker checks**, all ten tiles, player markers, buttons and prompts fit without scrolling. **480 world previews** decoded and showed their entire story, including [World 08 at 1024×576](../assets/reviews/r14-seat-visibility-2026-12-18/world-08.png). The development rerun also passed with forced colors and reduced motion on the primary pages. The extra guests used browser defaults.
- The client passed typecheck, 1,890 tests and the quality-96 build with the existing Vite chunk-size warning. The 24-case development run included the seven selection cases plus keyboard, lobby, rejoin and interrupted-artwork checks. [Measurements and scope](../assets/reviews/r14-seat-visibility-2026-12-18/results.json)

The first compiled run logged three Windows `EPERM` errors opening background files 07–09 during rapid world previews. The cause remains unconfirmed. All 60 follow-up HTTP reads matched the source hashes. The compiled rerun checked for image HTTP errors and decoded each visible preview on every client. The errors did not recur. Keep rapid browsing in staging checks.

These are loopback Chrome results with simulated controllers. Physical input, deployed contrast and spoken output remain separate checks. Production and the online pilot are unchanged.

## R2 • Prove the presentation in one match

Build **Zane versus Velvet in The Neighborhood That Ate Itself**, then stress the same design with **four overlapping fighters in Zanda Infinity**, including a mirror pair. The first scene tests two fighters with the same headline stats and different kits. The second tests identity, contrast and framing against the busiest art.

### Art direction

Use the illustrated arcade cabinet as the stage for the interface. Let a painted marquee carry the title. Make the selected mode light up a single featured illustration. Carry a numbered seat badge from join to fighter, in-world marker, HUD and results. A bold outline and unique shape should work in monochrome. Use the existing plum, cream and brass for framing. Keep world detail at the edges and preserve a quieter play area near silhouettes. Avoid wrapping every element in another bordered rectangle.

| Beat | What the player sees and hears | What to make or reuse |
| --- | --- | --- |
| Home → join | Focus immediately changes the featured scene. One short cue per move. Joining lights the next seat. | Reuse the cabinet logo. Prototype three illustrated mode crops, shared type sizes, input glyphs, a selector and four seat emblems. |
| Choose → lock | Full-body idles dominate. One example move explains reach versus close pressure. Exact stats and tradeoffs stay accessible. A lock sound and pose confirm the choice. | Two showcase portraits, existing gameplay idles, actual move data, one lock transition. Keep costume references and alpha edges intact. |
| World → play | Show an art-directed thumbnail, full story and platform silhouette. The same world fills the background as the fighters enter. Music enters smoothly. | One thumbnail treatment and one short versus transition. Reuse the chosen background, including its Zanda variant. Only count down when ready. |
| Neutral → contact | Read your seat, opponent, damage and remaining stocks in one glance. Light, heavy, blocked and perfect-defense hits have distinct shapes and sounds. | Stable portrait HUD, clear stocks, separated markers, restrained hit effects, separate music/effects volume. Show a recovery cue without covering the ledge. |
| KO → rematch | A final impact resolves into the winner's actual victory pose, a legible summary and a single obvious replay action. | Existing victory clips, short audio sting, verified event totals, local and private-room ready states. |

**Review gate.** Record uncut 60 fps gameplay, plus stills at 720p and 1080p. Show normal and reduced-motion paths, a miss, jab, heavy launch, shield, parry, throw, recovery, KO and rematch. Test silent play. A new player should identify their seat, remaining stocks and winner without explanation. Ask five fresh players to start and replay a match, including a four-seat round. Proposed threshold is four unassisted completions out of five with every blocker resolved. Include a keyboard and a controller route. Record the sample and individual failures. Approve or revise this playable example before commissioning the rest of the assets.

### R2.1 cabinet and seat identity • 18 December 2026

**Passed locally.** This is the first playable presentation pass on the working tree based on `307e28f`. Home used one static illustration and the game switched from seat colors to dot counts and white HUD labels. The cabinet now frames one scene per mode. Focus, arrows and pointer movement change the illustration. Repeated focus events on one choice are silent. The short cue reuses the landing sound at a higher pitch and lower gain, through the existing master volume and mute control. The illustrations reuse shipped portraits and world art. Other modes request their images on first visit.

A circle, diamond, shield and square carry digits 1–4 across setup, selection, versus, the arena, HUD and results. Assigned humans light the base of their seat. Open room seats stay dim. Each HUD portrait persists until its fighter changes. Damage and stock lamps update independently. Two directional passes separate nearby markers at the same height without moving the fighters. Eliminated fighters and KO reactions take no space in that calculation. Fighters in the results lineup keep their own presentation coordinates.

| Review | Local evidence |
| --- | --- |
| Home and join | [Before](../assets/reviews/game-audit-2026-12-18/1280-2p-home.png) · [Local Play](../assets/reviews/r21-cabinet-2026-12-18/home.jpg) · [Online Play](../assets/reviews/r21-cabinet-2026-12-18/online.jpg) · [Training Dojo](../assets/reviews/r21-cabinet-2026-12-18/dojo.jpg) · [Setup](../assets/reviews/r21-cabinet-2026-12-18/setup.jpg). An early version covered both faces and lost the logo on mode changes. The test now checks the logo stays on top and clear of the fighters. |
| Neighborhood at 1280×720 | Zane and Velvet reached [live play](../assets/reviews/r21-cabinet-2026-12-18/duel.jpg), [results](../assets/reviews/r21-cabinet-2026-12-18/results.jpg) and a same-lineup rematch. The test checked badges, decoded portraits, three-digit damage beside stocks and three fresh stocks after replay. |
| Zanda at 1920×1080 | Two mirror pairs with reduced motion reached [four-way overlap](../assets/reviews/r21-cabinet-2026-12-18/overlap.jpg) with upright digits and at least 30 world units between centers on one axis, then a P2 win and rematch. The fixture positioned the fighters, set damage and forced the losing stocks past the blast zone. This verifies controlled transitions only. |

The [browser tests](../guides/TESTING.md#cabinet-and-seat-identity) passed in local Chrome at DPR 1. The five development cases cover both routes, Home fit and sound on/off. The compiled rerun passed **19 cases** across Home, first fights, keyboard and focus, local and room layouts, shared-world selection and rejoin. The audio check counted playback requests, with two for two moves and zero while muted. It does not evaluate the mix. Client typecheck, 1,894 client tests, the quality-96 build and the server build passed. The server suite passed 926 tests including eight media retry cases. It skipped 13 existing ledge cases and three static-serving cases on Windows. The existing Vite chunk-size warning remains.

**Windows preview failure and recovery.** The first compiled run failed one of 16 cases. Rapid two-client browsing returned HTTP 500 on `stage08.webp` and `stage09.webp`. The server also logged an open failure on `stage6.mp3`. This reproduced the Windows symptom from R1.4. The underlying file lock or permission source is unconfirmed. The Windows static server now retries only a media GET with `EPERM` on open before any bytes are sent, after 25, 100 and 250 ms. Other platforms and the backend-only path are unchanged. A loopback fault probe failed the first one and three opens of the two images and the first two opens of the track. Both HTTP 200 bodies matched the originals and the HTTP 206 body matched bytes 37–2048. Keep the existing image error assertions and staging check.

### R2.2 choose and lock • 18 December 2026

**Passed locally.** In the working tree based on `307e28f`, Fighter Select now compares one move even when both fighters have the same weight and movement stats. All ten get the forward tilt row. The two example fighters also demonstrate it once after 420 ms of browsing, then return to their full-body idles. Selecting the same tile again replays it. The menu slows the drawings for readability. Gameplay timing and hitboxes are unchanged.

| Fighter | Startup | Forward extent | What to look for |
| --- | ---: | ---: | --- |
| Zane Corvo | 6 frames | 73 units | The elbow strikes sooner at close range. |
| The Velvet Reply | 9 frames | 91 units | The kick covers 18 more units and needs three more frames to start. |

[Idle comparison](../assets/reviews/r22-showcase-2026-12-18/idle.jpg) · [Forward tilts](../assets/reviews/r22-showcase-2026-12-18/tilt.jpg) · [Zane confirmed](../assets/reviews/r22-showcase-2026-12-18/lock.jpg) · [Four seats with Velvet confirmed](../assets/reviews/r22-showcase-2026-12-18/four.jpg)

The [comparison](../../apps/client/src/ui/SelectionShowcase.ts) uses the largest forward hitbox edge measured from the fighter root. Actual contact depends on the target and its position. The two optional strips total 255,240 bytes. They reuse shipped forward tilt drawings and one side-taunt pose per fighter with their existing scale and anchors. Each seat keeps its own playback. The idle remains visible until decode succeeds. A failed or late request cannot block Ready or replace a newer choice.

A human confirmation lights the floor gold and requests one short, pitched shield sound at reduced gain. Zane and Velvet also hold their pose for the local transition, with a 360 ms pause after the lineup is ready. Reduced motion skips the demonstration and pause. In a room the cue waits for the player's own confirmation. Restored choices, peers and duplicate updates stay silent. Online transitions follow the server.

**What changed during review.** At 1080p the floor ring overlapped the player label and the lock frame was wider than its seat. The seat width now limits the preview height, and the ring stays within the picture. The [showcase tests](../guides/TESTING.md#fighter-select-move-previews) check this at 1024×576, 1280×720 and 1920×1080 with two simulated human seats and two CPUs.

**Checks.** Client typecheck, 1,897 client tests and the quality-96 build passed. The existing Vite chunk warning remains. Local Chrome at DPR 1 passed 23 compiled cases across selection, keyboard focus, sound, shared previews, rejoin and seat layouts. Nine development cases passed, including the Neighborhood and Zanda rematch routes with the debug bridge. The counts overlap. Tests measured sound requests and mute behavior. Physical controller feel, listening on hardware, uncut 60 fps captures and the five-player usability review remain open. Production and public online play are unchanged.

### R2.3 world to play • 18 December 2026

**Passed locally** on the working tree based on `307e28f`. The first nine landscape tiles now frame a landmark from each world. Zanda uses a wide panorama and identifies the Studio, Archive or Broadcast edition on the preview and versus screen. The story stays open beside the platform diagram, which is drawn from the shared collision geometry. The crops reuse the existing menu images.

| Review | Evidence |
| --- | --- |
| Neighborhood, two seats, 1280×720 | [World Select](../assets/reviews/r23-worlds-2026-12-18/neighborhood-world.jpg) · [Waiting for art](../assets/reviews/r23-worlds-2026-12-18/loading.jpg) · [Versus](../assets/reviews/r23-worlds-2026-12-18/neighborhood-versus.jpg) · [Live](../assets/reviews/r23-worlds-2026-12-18/neighborhood-live.jpg) |
| Banquet, three seats, 1024×576 | A separate compiled Random World check forced the Banquet draw. [Long title and lineup](../assets/reviews/r23-worlds-2026-12-18/three.jpg) fit clear of the countdown and the match opened on World 05. |
| Zanda, four seats | [Studio at 1024×576](../assets/reviews/r23-worlds-2026-12-18/studio-versus.jpg) · [Archive with reduced motion at 1366×768](../assets/reviews/r23-worlds-2026-12-18/archive-versus.jpg) · [Broadcast at 1920×1080](../assets/reviews/r23-worlds-2026-12-18/broadcast-versus.jpg) · [Live Broadcast](../assets/reviews/r23-worlds-2026-12-18/broadcast-live.jpg) |
| Private room, two clients | [Guest preview](../assets/reviews/r23-worlds-2026-12-18/guest.jpg). A guest returned to fighters and confirmed again. Forcing a different random choice on the host did not change the stored edition. Both clients used the original image. |

**Handoff fixes.** Local loading used to replace the whole lineup when the countdown started. The new full-screen poster keeps its portraits mounted, removes Back when ready and promotes the preview to the exact full-resolution arena URL. The intro animates once. Reduced motion keeps it static. The host now reuses the room's selected edition when reopening the picker. Gameplay timing, room authority and the artwork readiness checks are unchanged.

**Playback and recovery.** Delaying the Neighborhood image for over a second left the loading screen and Back active. An interrupted Studio image showed the arena error. Retry kept the same stage and lineup. For each edition the browser checked the preview, computed countdown image and backdrop on the first animation frame after the poster was removed. The HUD appeared for every seat. A separate four-client interruption test kept the countdown blocked until the last guest recovered. Zanda also retained the host background on guest reconnect.

The menu track fades out as the countdown begins. The arena track ramps up over 600 ms once playback starts. In Chrome the incoming track began at zero and rose through intermediate levels to the saved 50% setting. The muted run stayed at zero. Unit tests covered both tracks during mute and volume changes, leaving mid-transition and retry after blocked playback. Listening on hardware remains open.

**Navigation corrections.** The wide final tile originally let Down from Worlds 08 and 09 skip straight to Random. It now remembers which column to return to. The first compiled pass also exposed a mouse and keyboard conflict. With the pointer parked over Random, moving inside it left the keyboard preview selected and the live status empty. The picker now reacts to movement inside a tile and ignores a stationary pointer when the menu opens. Keyboard checks cover all three columns. A simulated Xbox D-pad traverses the right column in both directions.

**Verification.** [Commands and review notes](../guides/TESTING.md#world-select-through-the-first-playable-frame). Client typecheck, 1,901 tests and the quality-96 build passed with the existing Vite chunk warning. Local Chrome at DPR 1 passed five handoff cases, twelve recovery and Zanda cases and two development rematch routes. The first compiled run passed 27 of 28 cases. The pointer announcement was the failure. After both navigation fixes the rebuilt client passed all 22 cases across keyboard focus, the simulated D-pad, shared rooms, the five handoffs and two- through four-seat layouts with all ten stories visible. These runs overlap. No deployment, remote room or physical controller test was performed.

### R2.4 neutral to contact • 18 December 2026

**Passed locally** on the working tree based on `307e28f`. Previously every contact used the same six dots and a hit sound. The first replacement put Zane’s jab spark below his fist because it used the defender’s center. The final effect uses the attack position projected onto the defender’s hurtbox. The launch origin, damage calculation, hitlag, input timing and server authority are unchanged.

| Contact | Visual and sound | Local evidence |
| --- | --- | --- |
| Light strike | Compact cream burst with gold center. Alternates the two original hit sounds. | [Jab](../assets/reviews/r24-contact-2026-12-18/light-2.jpg) |
| Heavy strike | Angular red and gold burst with a descending drum hit. Uses the heavy reaction threshold of 12 damage before practice suppression. | [Forward smash](../assets/reviews/r24-contact-2026-12-18/heavy-2.jpg) |
| Block | Split turquoise guard rim and a damped knock. Raising a shield alone keeps the original sound. | [Held shield](../assets/reviews/r24-contact-2026-12-18/block-2.jpg) |
| Parry | Four-point star inside a ring with a two-note chime. Neither guard outcome applies a body flash or impact shake. | [Release parry](../assets/reviews/r24-contact-2026-12-18/parry-2.jpg) |

**Readability.** In [four-seat Zanda](../assets/reviews/r24-contact-2026-12-18/overlap-4.jpg), all fighters occupied one point. Each badge stayed upright and separated by at least 30 world units. The HUD showed 3, 2, 1 and 3 stocks next to each damage value. The filled stock bars now have light caps and spent bars are hollow. Both [outside edges](../assets/reviews/r24-contact-2026-12-18/return-2.jpg) show an inward cream arrow above the badge. The second chevron disappears [after the double jump](../assets/reviews/r24-contact-2026-12-18/spent-4.jpg). The arrows clear on return, catch and KO.

**Mix.** [Sound settings](../assets/reviews/r24-contact-2026-12-18/mix.jpg), [Dojo pause](../assets/reviews/r24-contact-2026-12-18/dojo.jpg) and [match pause](../assets/reviews/r24-contact-2026-12-18/pause.jpg) share independent levels. Both inherited a 40% legacy save. Keyboard adjustment to 35% music and 45% effects survived mute and reload. Pointer adjustment reached 75% effects. Changes in the two pause screens retained the other level. Chrome decoded both light variations and the three new WAVs. The new source peaks were −1.4, −2.3 and −3.7 dBFS for heavy, block and parry.

**Verification.** [Reproduction steps](../guides/TESTING.md#combat-feedback-and-audio-levels). Chrome at DPR 1 stepped actual local matches with scripted inputs and positions. Zane and Velvet in the Neighborhood at 1280×720 produced one matching playback request per tested strike or guard contact. The mirrored 1920×1080 Zanda match ran muted with reduced motion, retained the four shapes and suppressed contact audio. A missed jab produced no impact. [Forward throw](../assets/reviews/r24-contact-2026-12-18/throw-2.jpg) followed the release pose. Zero-damage Dojo simulation preserved all four labels through checkpoint restoration at the close practice spawn. A corrected predicted strike changed to a parry at the existing age. Repeated confirmation drained once. Predicted visuals remain silent.

Across the five workspace suites, 4,261 tests passed and 17 were skipped. Client typecheck, checkpoint schema validation, eight development browser cases and 15 compiled cases passed. The server suite subsequently replaced the local client with its test bundle. A follow-up Home check stalled while connecting to the development port. A fresh workspace build restored the same-origin client and all four follow-up checks passed. The existing Vite size warning remains. Some browser routes overlap. Production was unchanged.

### R2.5 KO to rematch • 18 December 2026

**Passed locally.** The arena holds the final launch for 400 ms. Screen and Star KOs finish before the scoreboard opens. The winner plays the slot’s gameplay victory clip over the chosen world. The score table identifies each seat, remaining stocks, hits landed, blocks and parries. A draw has no featured winner. The replay button gets focus, and the ready count updates without replacing the controls.

| Route | Observed result |
| --- | --- |
| [Neighborhood last hit](../assets/reviews/r25-results-2026-12-18/final-hit-2.jpg) → [two seats at 720p](../assets/reviews/r25-results-2026-12-18/score-2.jpg) | Zane’s jab and final forward smash scored two hits. Velvet received one block and one parry. All six victory frames played. One finish cue was requested at 65% effects volume. |
| [Four mirrored seats at 1080p](../assets/reviews/r25-results-2026-12-18/score-4.jpg) | Velvet won from P2 with one stock, one hit, one block and one parry. P1 had one hit. P3 and P4 had zero. Reduced motion showed only the last drawing and mute suppressed the cue. |
| [Two private clients](../assets/reviews/r25-results-2026-12-18/waiting.jpg) | A keyboard attack scored once on both boards. Repeated confirmation stayed at 1/2. Both players replayed in place. A subsequent forfeit showed fresh zero scores and offered Online Play to the last player. |
| [Four private clients](../assets/reviews/r25-results-2026-12-18/four-ready.jpg) | Refreshing a ready guest restored the final score and cleared their vote. No countdown at 3/4. After the fourth vote and new artwork checks, all clients entered with the same room, Zanda edition and seat order and three stocks each. |

**Playback and assets.** The first preview enlarged a 164-pixel Zane texture. The score screen now requests just the winning strip on the last stock. The ten fighters’ three variants total 5,153,066 bytes on disk. A single strip ranges from 79,546 to 372,540 bytes. Chrome decoded all 156 cells with solid and transparent pixels. Moonshine and Hulk Hoagie have two source drawings per variant, the others have six. This pass preserves those counts. Interrupting an uncached strip during a rematch kept the correct resident atlas clip. Both special departures cleared before the next result. The original 0.88-second finish cue peaked at 0.804 full scale in browser decoding.

**Verification.** [Runbook](../guides/TESTING.md#final-ko-and-rematch) · [Artwork and score rules](../guides/DEVELOPMENT.md#final-score-and-rematch). The local tests stepped real contact events from arranged positions and percentages. The private rooms used keyboard input and loopback sockets. The two and four-seat boards also fit at 1024×576, 854×480 and 800×450. Six Pack 04 tests now use the actual picker and check the visible victory clip, including alternate poses in three-seat matches. The 10-case development run and 12-case compiled run passed. Client typecheck, checkpoint schema, 1,905 client, 35 shared, 1,321 engine and 62 focused server tests passed. One engine test was skipped. The local build retained the Vite chunk warning. No deployment or change to the online pilot default.

### R2 gameplay review • 18 December 2026

**Recorded and reviewed locally. Human review remains open.** Both uncut clips start in the countdown, show a full three-stock match with scripted inputs and run through the first playable second of the rematch. The match used the normal input pipeline and live game clock. The two-seat run uses keyboard events and the four-seat run uses simulated Xbox pads. The exits were deliberate to test recovery, stock loss and replay. Use these runs for presentation review. Balance and first-time play need separate tests.

| Recording | Review notes |
| --- | --- |
| `Neighborhood-720p60.mp4` · 2,114 frames | Zane missed at range. Velvet blocked at tick 149 and [parried](../assets/reviews/r2-gameplay-2026-12-18/parry.jpg) at 205. Zane landed a jab at 256, threw at 325 and connected with a charged forward smash at 430. Velvet caught the ledge and climbed back. P1 won with three stocks and three hits. P2 had one block and one parry. The capture had one finish cue at 65% effects volume and a -4 dBFS peak. |
| `Zanda-1080p60.mp4` · 2,162 frames | Two Zanes and two Velvets [overlapped at center](../assets/reviews/r2-gameplay-2026-12-18/overlap.jpg). All four seat numbers remained distinct. The throw caught a second defender. P3 and P2 landed heavy attacks at ticks 363 and 521. [P1 won with two stocks](../assets/reviews/r2-gameplay-2026-12-18/result-zanda.jpg). The four hit totals were 4, 1, 1 and 0. P2 had the block and parry. Reduced motion held the victory pose. The capture had no finish request and the decoded audio stayed silent. |

**Fix from playback.** After Velvet fell, [her KO drawing appeared back at the ledge](../assets/reviews/r2-gameplay-2026-12-18/before-return.jpg). The ordinary KO coordinates were clamped to the arena and the drawing followed the camera back toward the survivors. The renderer now projects the actual crossing once, fades the departing drawing and marks the exit with the seat’s number, shape and color for 400 ms. [The corrected duel](../assets/reviews/r2-gameplay-2026-12-18/exit-duel.jpg) and [two exits six ticks apart](../assets/reviews/r2-gameplay-2026-12-18/exits-zanda.jpg) show the fix. Reduced motion keeps the cue still. Scoring, physics, respawn, Screen and Star KO timing are unchanged.

**Fix from the tick trace.** The first warmed duel missed three distinct snapshots in the browser sample. A repeat missed six. Alternating 16.6 and 16.7 ms timestamps at the fixed-step boundary could draw the same tick twice and advance two ticks on the next frame. Two [regressions](../../apps/client/src/local/__tests__/LocalMatch.test.ts) failed before the change. The [local scheduler](../guides/DEVELOPMENT.md#local-frame-timing) now allows a 0.25 ms margin for a single normal-speed step and keeps the exact time balance. Catch-up, 120 Hz and slow Dojo tests passed. Online scheduling is unchanged.

**Cadence.** Chrome recorded the game tab and its audio on a loopback build. Early captures dropped occasional frames while loading and starting the recorder. The retained matches follow one warm-up round each. The two gameplay streams each averaged 59.97 fps with a maximum gap of 18 ms in either match. A single 33 ms source interval coincided with the four-player scoreboard opening after play ended. Both MP4s retain every source video frame from the selected countdown onward, timed at 60/1. No interpolated frames or edits inside a match. After tick zero, neither trace repeated a tick. The browser sampled 75 → 77 in the duel at idle and 84 → 86 during the four-seat approach. Each was an isolated two-step catch-up. All contact ticks matched the previous runs. The [review procedure](../guides/TESTING.md#continuous-match-review) separates footage, simulation observations and physical display checks. The [timing report](../assets/reviews/r2-gameplay-2026-12-18/timing.json) preserves packet intervals, snapshot sampling and the contact log. Full recordings stay outside Git.

**Regression checks.** The local build, client typecheck, 1,913 client tests, 1,321 engine tests, 25 focused server cases and eight browser cases passed. One engine test was skipped. Coverage includes bottom and side exits, camera reframing, cue expiry, motion settings, special KOs, sound controls and private-room rematches. Production was unchanged.

**Human check deferred.** No participants tested yet. Listen on speakers and headphones. Run the [five fresh-player sessions](#art-direction) with keyboard, physical controller and four-seat coverage. Record each participant’s ability to identify seat, stocks and winner, any assistance with starting or replaying, and each blocker. The target remains four of five unassisted with blockers resolved. Keep wider art rollout pending. [R3](#r3--finish-the-roster-and-gameplay) fighter identity briefs can proceed independently.

## R3 • Finish the roster and gameplay

1. **Identity.** Write a one-page move and counterplay brief per fighter. Compare grounded reach, startup, recovery, mobility, recovery options and KO routes against All-Rounder. Verify the UI from authoritative move data. Preserve intentionally shared baseline stats. Give each fighter a teachable use case and a punishable weakness.
2. **Animation.** Triage the 57 one-crop entries as intentional holds, preview-only, effect-driven or missing movement. Review all ten in both facings at gameplay speed and frame-step flagged boundaries. Cover idle/turn/stop, squat/rise/apex/fall/land, attack/recovery, guard/dodge, ledges, interruption, hurt, KO and results. Require stable body scale, floor, grip and silhouette. Review one shipped-costume pose on dark and light backgrounds before creating a batch. Follow the [fighter production guide](../assets/FIGHTER-PACK-PRODUCTION.md). No per-clip quota substitutes for correct motion.
3. **Contact.** Automate 90 ordered non-mirror pairs × 4 throws × 2 facings and ten mirrors × 4 × 2, 800 scenarios total. Assert the intended strike tick, grip until release, victim pose, separation, main-platform safety and next valid action. Include pummels and footstools on the size extremes. Visually inspect every flag plus a sample of each body type in normal, delayed and interrupted play. Reuse valid dated evidence.
4. **Balance and AI.** Run full-stock seeded matches across 45 pairs with side swaps, all difficulties, all worlds represented and additional 3/4-player stress. Review stock duration, damage per opening, KO percent, self-destructs, recovery success, stalled pursuit and action variety. Log a human set for each pair with side swaps and skill context. Bot results identify candidates for review. Require a replayable exploit or repeatable player evidence before tuning. Rerun the affected matchup and its nearest counter.
5. **Worlds and training.** Review ten layouts and three Zanda backdrops at tight, wide and vertical camera extremes. Exercise ledge regrabs, overlapping marks, simultaneous KOs and invisible eliminated players. Test every character's first lesson, return visit and one advanced lesson manually alongside the 410 automated cases. Add a short first-fight path using the existing lessons.

Pass when every flagged animation has a disposition, every confirmed gameplay blocker is fixed, and the roster, stage and contact matrix has evidence. Version-matched comparison remains [provisional](../REFINEMENT.md#ultimate-1305-capture-checklist) until recordings exist. Do not delay original-game improvements for missing reference footage.

### R3.1 fighter identity review • 18 December 2026

**Audit complete locally.** [Ten fighter briefs and counterplay drills](../guides/FIGHTER-IDENTITY.md) · [Measured data](../assets/reviews/r31-fighter-identity-2026-12-18.json) · [Reproduction](../guides/TESTING.md#fighter-identity-and-counterplay). Two runs with the built two-player selection menu and the authoritative engine produced identical results. All 15,540 distance probes, whiff responses, recovery paths and sampled KO routes agreed across facings.

- Of 279 move comparisons with All-Rounder, 39 differ. Zane and Velvet have distinct spacing and startup with identical mobility. Preserve that baseline. Mr. Wrong, Loopy and Mrs. Tasselbottom each differ on one move. All three were included in the R3.4 seat swaps.
- **Selection correction open.** All 30 core stats and ten tilt startup labels match. All ten reach labels use twice the world extent. Revise the four profile claims in the [menu audit](../guides/FIGHTER-IDENTITY.md#fighter-select) and test the meters and labels with the shared transform.
- **Combat follow-up open before balance signoff.** The [R3.4 retest](BALANCE-CPU-2026-12-18.md) closed the AI timing and inside-contact issues. Decide whether to preserve current whiff duration or adopt the [authored recovery values](../guides/FIGHTER-IDENTITY.md#timing-and-contact-risks) before tuning.

### R3.2 fighter movement review • 18 December 2026

**Completed locally.** [Clip inventory, before and after measurements](ROSTER-MOTION-2026-12-18.md) · [Roster data](../assets/reviews/r32-roster-motion-2026-12-18.json) · [Reproduction](../guides/TESTING.md#roster-motion-review). Classified all 57 single-drawing entries. Five overlong poses now hand off to moving falls. The 60 fps review covered all ten fighters in both facings. Corrected ledge jumps, deck clipping during hit freeze, results alignment and marker clearance. Client typecheck, 1,918 tests and three live browser checks passed. No simulation changes or deployment.

### R3.3 paired contact • 18 December 2026

**Passed locally.** The [contact review](PAIRED-CONTACT-2026-12-18.md) covers 800 throws, 200 pummels, 400 footstools and 200 third-party interruptions. All ten fighters played both roles in both facings. Fixed grounded grip and release clipping, early footstool separation, Pack 04 release registration and the back throw launching from the front. Verified near both edges at three damage levels. Server and client must receive the shared engine together. No deployment.

### R3.4 balance and CPU review • 18 December 2026

**Automated pass complete locally.** The [full-stock report](BALANCE-CPU-2026-12-18.md) covers 2,700 duels, 60 free-for-alls and 540 difficulty comparisons. Fixed recovery while the target respawns, braking, platform drops, outward throws, tilt spacing, punish detection and three inside contact gaps. Keep human sets and the move timing decision open. Do not tune fighter stats from CPU win rates alone. No deployment.

**Next — R3.5.** Review camera extremes in all ten worlds and all three Zanda backgrounds. Check ledge regrabs, overlapping markers, simultaneous KOs and eliminated fighters. Exercise the first and an advanced lesson per fighter alongside all 410 automated checks. Add a short first-fight path using existing lessons.

### Four-player starts and branch verification

**1 January 2027 · Local checkpoint on `audit/live-online-parity`.** In a packaged World 1 match, P3 and P4 both landed at X 640. One fighter could hide the other even though both markers appeared. The old controller test compared their positions after giving them opposite inputs. The [new engine test](../../packages/engine/src/simulation/spawnPositions.test.ts) reproduced zero separation with no input on World 1 alone.

Four-seat matches on the Neighborhood now use the same horizontal fractions as Worlds 2–10. The starting and respawn X positions in seat order are 415, 865, 532 and 748. Two- and three-player starts are unchanged. The [layout lookup](../../packages/shared/src/constants/stageLayouts.ts) needs the original seat count when used for spawn placement. The [engine](../../packages/engine/src/simulation/GameEngine.ts) selects it once per match, so eliminations cannot move the remaining seats.

[Before](../assets/reviews/world1-four-2027-01-01/before.jpg) · [After](../assets/reviews/world1-four-2027-01-01/after.jpg) · [Replay the full-stock audit](../guides/TESTING.md#full-stock-cpu-review)

- The corrected engine completed 3,300 three-stock matches. None hit the 600-tick inactivity limit or lost an untouched stock. The longest quiet interval was 301 ticks. Compared with the December verification log, 3,297 rows were identical. Only the three four-player World 1 rows changed, one per difficulty (2701, 2721, 2741).
- A clean export of the staged game passed the frozen install, typecheck, quality-96 build and client packaging on Windows with Node 24 and pnpm 11.20.0. The existing large-chunk warning remains. All 152 benchmark tests passed. The final workspace run passed 4,325 tests with 17 configured skips. The three static response checks skipped on Windows passed separately on the compiled server. The remaining skips were one engine and 13 server gameplay cases.
- Chrome passed 22 development checks before the fix and all 13 affected checks again afterward. The rebuilt package passed 13 local checks, including the three Zanda backgrounds, selection, and interrupted artwork in local and private matches. The test server substituted a loopback socket URL in the HTTP response only. Four tests normally query development-only art diagnostics. The temporary package checks instead required blocked startup, a successful second atlas request, 30 frames with the expected lineup and advancing match ticks, and screenshots. All four clients agreed on the corrected positions.
- The branch keeps the standard server path enabled. Linux CI, independent-machine WAN play, human review and release rehearsal are separate from this checkpoint. Continue with R3.5.

### Production smoke and paused forfeits

**1 January 2027.** [PR #8](https://github.com/MarcHowardGCE/smash-bros-clone/pull/8) passed [Linux CI](https://github.com/MarcHowardGCE/smash-bros-clone/actions/runs/53212093229) before merge. The [release workflow](https://github.com/MarcHowardGCE/smash-bros-clone/actions/runs/53213039815) passed 4,328 tests with 14 configured skips. Both public revision markers matched `73e1095`. Render reported the new revision before the publish job began. Check the [Render auto-deploy setting](../guides/DEPLOYMENT.md) before a protocol change.

Hosted Chrome checks used separate browser contexts on one Windows machine. All ten Dojo fighters loaded. World 1 showed four distinct starts. The interrupted atlas recovered with the same lineup. Zanda retained the correct variant and seats through refresh, resume and rematch. Both players sent standard inputs and received snapshots with no experimental messages. These checks do not cover independent machines or controllers.

- The guided jab lesson counted three presses after a neutral input tick. In the hosted two-player test, the loopback approach overshot Velvet. Releasing Right earlier landed the hit, preserved the score checks and started the rematch.
- Confirmed leave during the paused rematch produced six dashes. A second hosted test with a refreshed guest captured match and result at tick 48. The server sent stocks 0 and 3 with six zero counts. The client discarded the result as a duplicate.
- The [buffer regression](../../apps/client/src/network/__tests__/refinement.test.ts) failed before the fix. Only a final result may replace a match snapshot at the same tick. The local replay at tick 27 showed six zeros. Both departure directions, two-player rematch and four-player result recovery passed in Chrome. Repeat the [paused departure check](../guides/TESTING.md#final-ko-and-rematch) against matching live revisions after publishing.

## R4 • Finish the whole player journey

- Apply the approved presentation to Home, setup, private invite and reconnect, both selection paths, all worlds, HUD, pause, controls, sound, visual settings, Dojo library/lab, loading, retry, results and rematch. Give every error a recovery action. Keep the full lab one action away. Validate empty, ready, waiting, interrupted and returning states.
- Use one prompt source for keyboard/remaps, newer Xbox, Xbox 360, Switch Pro and DualSense. Verify USB and Bluetooth where supported, late connect, mixed seats, controller disconnect and reassignment. Include physical play, not only browser mappings. A newer Xbox device cannot certify a 360.
- Run keyboard-only, pointer, controller-only, Narrator, reduced motion, high contrast and enlarged text. Check spoken turn, readiness, errors and results once each. Verify focus return, focus-ring contrast against surrounding art and keyboard escape. Proposed targets are 4.5:1 for ordinary text and 3:1 for important graphical boundaries. Offer reduced shake and flash. Never depend solely on sound or color.
- Test current Chrome and Edge on Windows, then Firefox and Safari compatibility before publishing a support list. Record versions, DPR 1/2/3, a laptop GPU and discrete GPU, 60 Hz and high refresh, 16:9 and ultrawide. State unsupported combinations explicitly. Keep simulation at 60 Hz.
- Profile the compiled first fight, retried fight and 20 consecutive rematches. Track resource bytes, cache, decode, upload, GPU memory, audio voices, listeners and long tasks. Ensure startup artwork cannot starve active reconnect. Measure simultaneous room preparation separately from local startup.

### Proposed quality budgets

These are initial product targets for the next candidate. Existing stricter gates continue to apply. Record the builds and raw distributions. Change a budget only with a documented tradeoff.

| Measure | Target and test |
| --- | --- |
| First fight at 8 Mbps down / 4 up, 40 ms configured latency | Median navigation-to-live ≤20 s for 2 distinct fighters and ≤30 s for 4. Warm ≤7 s. World-confirmation-to-live ≤12 / 22 s cold, ≤5 s warm, including countdown. At least five cold/warm pairs per lineup per environment. Repeat locally and on staging. Log p95, maximum and transferred bytes. |
| Display | On supported 60 Hz hardware aim for p95 completed frame gaps ≤20 ms and p99 ≤33.4 ms over representative fights. Investigate every gap above 50 ms during play. Separate loading, inactive tabs, intentional simulation holds and actual rendering stalls. Check 120/144 Hz pacing separately. |
| Inputs | Preserve strict ≤50 ms per unprofiled benchmark action onset, both facings, no lost accepted edges or releases, and the existing two-render-frame comparison with the local baseline. Track owner art, simulated contact, confirmed feedback and observer time separately. |
| Reliability | Zero missing required art, unrecoverable loads, corrupted saves, unexplained divergent results or duplicate irreversible effects. No growth in live match objects or voice pools across rematches after warmup. |

## R5 • Qualify online play and operations

**Available now.** Keep the pilot opt-in. Reproduce on a clean candidate with unchanged command identities, deadlines, rollback history, collision and visual gates. Cover ten fighters in both facings, 2/3/4 clients, charge ownership, hitlag, shields, paired actions, startup taps, pause/resume, reconnect, brief stalls, loss and asymmetric uplinks. Keep failure artifacts. Resolve the windowed Linux tails and compare integrated HUD/audio costs on real hardware. Do not repeat a seed unless it tests a changed hypothesis or a release regression.

**Independent evidence required.** Follow the [native-display and WAN procedure](../guides/NATIVE-DISPLAY-AND-WAN.md). A second machine on another connection is unavailable. Verify actual independent routes, target device displays, OS input to scanout and native Linux separately. Match events by tick and sequence across machines. Include a wired baseline, normal Wi-Fi and a degraded connection. Record natural RTT distributions, correction size, replay cost, disruptions and recovery. Require consistent results and convergence after each impairment. Distinguish a slow route from a client scheduling stall.

**Operational rehearsal.** On isolated infrastructure define expected peak rooms and latency envelope before testing. Run 60 minutes at expected peak, a 15-minute 2× burst and recovery. Verify tick debt, CPU, memory, egress, orphan cleanup, player isolation, reconnect identity, invalid input rejection, request budgets and overload handling. Add privacy-conscious alerts and a room-level compatibility switch. Test mixed revisions and disabling the pilot for new rooms without corrupting live rooms. Compare with the stable protocol. Keep staging private and require a separate go decision for public rollout.

## R6 • Release a reproducible candidate

1. Freeze a reviewed file list and candidate revision. Run a clean install, type checks, five workspace suites, relevant benchmark regressions, browser matrices, production packaging and docs validation. Explain each skip. Asset manifests, client endpoint and server version must match.
2. Assign a release owner and rollback operator. Resolve all crashes, input loss, silent artwork loss, progress loss, inaccessible required actions, reproducible CPU exploits and inconsistent outcomes. Record smaller exceptions with impact, owner and follow-up. No hidden automatic approvals.
3. Rehearse the [paired deployment and rollback](../guides/DEPLOYMENT.md) privately. Smoke cold start, same-lineup retry, all ten fighter loads, Stage 10 variant sync, Dojo save/reload, live/paused rejoin, leave and rematch. Revert to the previous known-good pair, retest, then restore the candidate.
4. After explicit release authorization, roll out gradually. Stop for any divergence, lost input, missing art, inability to join/reconnect or sustained budget regression. Verify hosted revisions, monitor for 24 hours and review reports again after seven days. Archive the evidence and remaining small defects.

## How to continue

Keep one current next action in [Active work](ACTIVE-WORK.md). For each item record build, test setup, before/after evidence, limitations and the next ID. The person owning the change supplies evidence. The release owner accepts residual risk. If no new failure, changed code or missing coverage justifies another pass, close the item and move on. Keep detailed measurements in the linked workstream records. Do not turn the README into a progress log.
