# Everybody Throws Hands • release audit

**18 December 2026 · Local working tree on audit/live-online-parity · [Completion plan](GAME-COMPLETION.md)**

**Decision — keep the current production build in place.** There is a playable, distinctive ten-fighter game here. The next release needs a dependable first fight, better four-player readability and a separate online qualification decision. The first four defects below reproduce locally. The remaining design recommendations describe what to improve, without treating preferences as failures.

## What was checked

I reviewed the game and asset code, existing release evidence, pending plans and release workflow. I ran the five workspace suites, a new quality-96 build, 26 headless Chrome captures, a separate forced asset failure, a compiled cold/warm test, a roster-wide routine round trip, decoded atlas checks and controller-driven CPU simulations. I also aggregated the retained December 9 Windows GPU reports. The [evidence ledger](../assets/reviews/game-audit-2026-12-18.json) identifies the methods, limits, results and affected combinations. The [GPU record](../assets/reviews/real-display-2026-12-09.json) covers the private pilot.

The checkout was based on 307e28f with **30 modified and 346 untracked paths** at intake, including the online pilot, reports and logs. That commit alone cannot reproduce this candidate. The last recorded [live measurement](ONLINE-LOCAL-PARITY.md#live-audit--november-30-2026) names runtime 1ac7448. No live inspection, deployment, push or runtime edits took place in this audit.

| Check | Result | What it establishes |
| --- | --- | --- |
| TypeScript and production build | Passed all five packages | This working tree builds. The main JS chunk is 991.72 kB, 293.19 kB gzip. Investigate its critical path before splitting. |
| Workspace Vitest | 4,174 passed, 17 skipped | Gamepad 76, shared 33, engine 1,314 plus 1 skip, server 916 plus 16 skips, client 1,835 including 410 curriculum cases. No full Playwright matrix or clean-clone qualification this time. |
| Local browser flow | 2 and 4 seats into play, pause, resume and results. Additional 3/4 seat selection checks | Fresh development captures. Results used a forced last-stock boundary to inspect the transition. A separate two-browser default room reached a Zane/Velvet fight on loopback. |
| CPU | 900 controlled placements, 126 extended replays, 270 duel samples | Uses the real local controller and engine. Includes all 45 non-mirror pairs in both orders at all three difficulties. The duel samples are capped at 30 s and none finished. No win-rate or human balance claim. |
| Asset structure | 1,400 manifest clips, 6,545 frame slots, zero failed crop checks | All ten fighters have four distinct idle crops. The 110 movement rows meet the existing drawing minima. This covers packaged art including preview clips. Trigger correctness, costume continuity and perceived motion need separate checks. |

## Four confirmed defects

### A1 • A missing atlas starts a local fight in polygons

**Release blocker.** In the compiled two-player path, select Zane Corvo and The Velvet Reply on World 01. Block requests matching `**/atlas-zane-corvo-live-0*.webp*` for this test browser. Both attempts failed. The HUD went live with no alert, Velvet drawn normally and Zane rendered as a primitive. This is a controlled interruption, not an estimate of the live failure rate.

[Local preparation](../../apps/client/src/main.ts) calls prepareFighters without the strict failure mode and proceeds to countdown. [Clip loading](../../apps/client/src/renderer/fullbody/FullBodyPilot.ts) also permits individual clip failures. An idle check alone cannot guarantee a complete match. Preserve deliberate legacy/debug modes. Test launch, non-idle and late failure separately. Reuse the online all-ready and retry contract where applicable. Inspect Dojo and reconnect explicitly before claiming either is affected.

![Controlled local atlas interruption showing the P1 fallback](../assets/reviews/game-audit-2026-12-18/atlas-failure.png)

### A2 • Two saved Dojo fighters fail to reload

Record Attack down and up with [PracticeRoutine](../../apps/client/src/practice/PracticeRoutine.ts), serialize its version-1 tape and pass it back to decodeRoutine. Eight fighters restore two frames. Zane and Velvet return null. [PracticePanel](../../apps/client/src/practice/PracticePanel.ts) loads the decoded result on a slot change. This is a decoder reproduction. Browser persistence and replay after re-entry remain acceptance checks.

[The shared guard](../../packages/shared/src/constants/characters.ts) covers the original three. The decoder adds Packs 02 and 03. [The server](../../apps/server/src/createApp.ts) separately includes Pack 04. Centralize the shipped roster guard while keeping the deliberately narrower legacy renderer type. Keep invalid-tape and unknown-ID rejection.

### A3 • A stationary high target can still stall heavy CPUs

With All-Rounder stationary at the highest platform center, align the bot on the main floor below. Compare the inverse and exact floor overlap. At 60 Hz with seed 1337 and the normal difficulty presets, all **300 descent** and **300 overlap** cases connected in 10 s. **21 of 300 upward** attempts failed across Easy, Medium and Hard.

| Pursuer | Worlds with no hit in 10 s | Still no hit in 30 s |
| --- | --- | ---: |
| Abe Lincoln | 03 | 16 / 18 |
| Mrs. Tasselbottom | 02, 04, 06, 07, 09, 10 | 108 / 108 |

For each failure, the extended test used both starting facings and seeds 17, 211 and 1337. The two Abe exceptions hit at tick 868. Inspect jump choice, intermediate platform routing, vertical reach, and contact at the top. [The bot](../../packages/engine/src/ai/botAI.ts) uses a height estimate and an instantaneous target. It also chooses Shield on **both** sides of its weighted threat branch. This removes the advertised choice in that branch. These are review leads. The test isolates a pursuit failure without establishing a single cause.

Ordinary CPU duels recorded 281 stock losses with no 10 s damage/stock drought. Their longest quiet stretch was 333 ticks. These open-play samples would have missed the stationary-target defect. Retain both fixtures. [Repeatable CPU probe](../../scripts/bench/cpu-completion-audit.cjs) runs with `node scripts/bench/cpu-completion-audit.cjs` from the repo after a build. It prints JSON and intentionally preserves adverse results.

### A4 • Local Ready and navigation fall below the initial view

At default zoom in 1280×720 Chrome, the local picker has 678 px of content height available. Two seats need 732 px and four need 753 px. The bottom of Ready is about 6 and 27 px beyond the clip edge respectively, even with a mixed roster in the compiled build. At 1024×576 three seats overflow by 67 px in the development capture. Four seats at 1920×1080 fit. The container scrolls. The controls should fit before scrolling or focus correction. Do not hide overflow to silence the test. The sample of World 08 shows the full story. Its visually hidden announcement is intentionally separate.

![Four seats cut off at the bottom of the 720p local picker](../assets/reviews/game-audit-2026-12-18/1280-4p-fighters.png)

## Presentation review

**Keep the surreal illustrated arcade.** The logo, fighters, stages and world stories already belong to one game. The weak point is how the interface connects them.

| Moment | Observed | Design direction |
| --- | --- | --- |
| [Home](../assets/reviews/game-audit-2026-12-18/1280-2p-home.png) and setup | Strong illustrated cabinet beside similar rectangular choices. Keyboard-only captures show generic face-button language. | Let the selected mode change the cabinet scene and sound. Let player badges enter the scene as seats join. Show bindings for the active device and seat. Keep the keyboard path immediate. |
| [Fighter Select](../assets/reviews/game-audit-2026-12-18/1280-2p-fighters.png) | All default local seats compare All-Rounder to himself. At four seats the large comparison table outranks the players. Weight, run and air speed are identical for Zane, Velvet and All-Rounder by design. | Start CPUs on varied editable choices. Keep mirrors available. Lead with expressive full bodies, selected portrait, role and a short signature move demonstration. Keep exact stats one action away and surface a meaningful reach or startup difference from move data. |
| [World Select](../assets/reviews/game-audit-2026-12-18/1280-2p-world.png) and [versus](../assets/reviews/game-audit-2026-12-18/1280-2p-versus.png) | The large illustration works. Small tiles lose fine detail. Versus uses another bordered panel. | Author legible thumbnail crops and one platform silhouette per layout. Carry the selected world into the countdown with the same art variant. Keep every story visible and transitions skippable where timing permits. |
| Fight | Selection uses teal/rose/gold/violet, overhead markers use red/blue/yellow/green, and the central HUD uses white labels and square stocks. Default mirrors make seat identity especially fragile. | Use one accessible seat symbol, number and color everywhere. Put portrait, damage and stocks together, reserve camera-safe space, and separate stacked markers. Test readability during grapples and offstage recovery. |
| [Practice](../assets/reviews/game-audit-2026-12-18/practice.png) and pause | The open timing panel occupies roughly a quarter of the 720p fight. The tabbed pause structure already groups tools. | Default to the objective, live feedback and one retry action. Offer the full dock on demand. Keep the advanced tools, recordings and frame stepping available. |
| [Results](../assets/reviews/game-audit-2026-12-18/1280-4p-results.png) | The winner stands idle in a card. Other players say Finished. Online results direct players to create or join a room again. | Carry the actual victory into a short winner beat. Add verified placement, stocks, KOs and rematch readiness. Preserve room membership for a consensual online rematch. |

![Default four-seat battle on World 10 with current player markers and percent panel](../assets/reviews/game-audit-2026-12-18/1280-4p-battle.png)

[HUD code](../../apps/client/src/ui/UIManager.ts) regenerates markup on updates. [Markers](../../apps/client/src/renderer/FighterRenderer.ts) encode the seat with dots. Profile HUD work and layer changes before attributing timing spikes to them. [Camera](../../apps/client/src/renderer/Camera.ts) already follows fighters and reacts to hits. Test the nearest pair, widest spread, two competing launches, overlap, KO and survivor framing before changing zoom.

## Game feel, sound and content

- **Roster.** The [move router](../../packages/engine/src/moves/index.ts) has bespoke Zane and Velvet tables. Its explicit Pack 03 exceptions include Mr. Wrong's forward tilt, Loopy's dash attack and Mrs. Tasselbottom's down throw. Check whether each role comes through in actual neutral, punish, recovery and defensive play before adjusting stats. No blanket weight or physics changes follow from this audit.
- **Animation.** Packed revisions 20 / 93 / 108 / 127 contain 2,289 / 1,072 / 1,854 / 1,330 slots. Across the newer packs 57 fighter-clip entries have one distinct crop. Examples include ledge hang, helpless loop, KO and respawn holds, plus previews. Some are intentional or driven by effects. Review transitions first. Retain prior throw and movement approvals within their measured scope. Recheck changed pairings with the ten-fighter roster.
- **Sound.** [SfxManager](../../apps/client/src/audio/SfxManager.ts) has five event families and six WAVs, including two hit variants. Existing hit pitch scales with knockback. Music covers ten stages, Home and game over. Music and effects share volume/mute. The audit checked assets and routing, not perceived loudness. Prioritize whiff versus contact, shield impact versus parry, grab/throw, KO, menu navigation and Ready. Mix a four-player clash and prevent duplicate confirmed sounds during replay.
- **Controls and accessibility.** Keyboard mappings, controller profiles, visual settings, focus handling and reduced motion exist. Verify consistent prompts on a keyboard-only first boot, remapped controls and mixed seats. Earlier Narrator and menu approvals apply to their tested screens. Check speech, focus against live art, reduced motion, contrast, shake and flash on the redesigned path. Physical combat, reconnect and an actual Xbox 360 remain separate evidence.
- **Scope.** Ten static layouts and 41 guided lessons are a solid launch scope. Preserve the three synchronized Zanda variants. Complete the current local, private online and training loops before adding modes. Native 13.0.5 collision, tech, recovery, parry, mixed-input and Star KO references remain unavailable. Preserve provisional labels. Judge the original game's releases on their own documented behavior.

## Loading and reliability

Headless installed Chrome against the local production build, World 01, 1280×720, 8 Mbps down, 4 Mbps up, 40 ms configured latency. One fresh context per lineup, then a new page sharing that context. From navigation through scripted selection and countdown to the first match-phase snapshot. World confirmation is timed separately. Each cell is **one sample**, not a percentile or a hosted measurement.

| Fighters | Cold to live | Warm to live | Cold from world | Warm from world | Cold completed resource transfer |
| --- | ---: | ---: | ---: | ---: | ---: |
| Zane, Velvet | 28.18 s | 6.09 s | 19.13 s | 4.31 s | 25.60 MB |
| Same plus Loopy and Hoagie | 43.23 s | 6.26 s | 35.30 s | 4.50 s | 41.20 MB |

Atlas-named resources accounted for 5.53 and 20.79 MB respectively. At this bandwidth every additional MB costs about a second before overlap. Resource timing totals include finished requests, not a decomposition of blocking time. Trace the remaining media, startup/fallback work, manifests, decode, upload and cache validation independently. Keep preloading on lineup confirmation, test shared effects and spend bytes on the chosen fighters first. Measure actual resident texture memory on target GPUs. The sum of all referenced atlas pixels is not a simultaneous memory reading.

## Online and release operations

The [published-path audit](ONLINE-LOCAL-PARITY.md#live-audit--november-30-2026) observed 182–215 ms authoritative action response and 275–331 ms observer motion on one hosted route. The [private pilot](ONLINE-LOCAL-PARITY.md#windows-display-qualification) passed local Windows GPU checks under injected jitter. Those measurements use different response points. There is no measured WAN improvement yet. The normal [server entry](../../apps/server/src/index.ts) and [client entry](../../apps/client/src/main.ts) do not opt into the pilot.

The [release workflow](../../.github/workflows/build-bluehost-client.yml) builds a paired client/server release. [Health](../../apps/server/src/createApp.ts) identifies a revision. The [deployment guide](../guides/DEPLOYMENT.md) describes recovery. Capture proof of a clean build, a tested previous-version rollback, load limits, room isolation, overload behavior, network and frame telemetry, and operational ownership. Explicitly test abuse controls around room creation, joins and input rates in an isolated environment. Provider-level protections were not inspected. No penetration test or capacity certification is implied.

The [November audit](PRODUCTION-READINESS-AUDIT.md) remains historical. Its five-fighter curriculum gap was closed. The [November 20 release](ANIMATION-RELEASE-2026-11-20.md#release-completion) is evidence for the movement checkpoint. [Previous owner signoff](ACTIVE-WORK.md#november-13-human-signoff) stands for the work it covered. Use the [new release gates](GAME-COMPLETION.md) for the next decision.
