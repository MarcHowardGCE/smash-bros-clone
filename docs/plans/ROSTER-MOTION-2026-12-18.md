# R3.2 fighter movement review

**18 December 2026 · Local review** · [Completion plan](GAME-COMPLETION.md#r3--finish-the-roster-and-gameplay) · [Per-fighter measurements and inventory](../assets/reviews/r32-roster-motion-2026-12-18.json) · [Run it again](../guides/TESTING.md#roster-motion-review)

## Disposition of the 57 entries

All 1,400 clips in the four runtime manifests were checked by image page and source rectangle. Repeated timing slots that point to the same drawing count once. The original three fighters had no single-crop entries. **31 intentional holds, 17 effect-driven poses, four preview or legacy entries and five missing motion transitions** accounted for all 57. The five now hand off to existing moving clips. This leaves 36 short or sustained holds in the post-fix report. No new drawings were required.

| Group | Fighters | Entries |
| --- | --- | ---: |
| Pack 01 | All-Rounder, Abe Lincoln, Swift | 0 |
| Pack 02 | Moonshine, “Hulk” Hoagie | 7 each |
| Pack 03 | Mr. Wrong, Loopy, Mrs. Tasselbottom | 9 each |
| Pack 04 | Zane Corvo, The Velvet Reply | 8 each |

| Clip | Packs | Count | Decision and live evidence |
| --- | --- | ---: | --- |
| `ledge_hang` | 02–04 | 7 | Hold. The catch animates first. The hand must stay at the lip while waiting for input. |
| `helpless_loop` | 02–04 | 7 | Hold. One vulnerable silhouette follows entry. The fall moves the body until the distinct landing. |
| `respawn_wait` | 02–04 | 7 | Hold. The stock-loss sequence waits 120 ticks and switches to the respawn drop. |
| `shield` | 02 | 2 | Hold. Raise, bubble and release have separate presentation. |
| `helpless_enter` | 03 | 3 | Hold. A six-tick transition gives way to a different loop drawing. |
| `defeat` | 03–04 | 5 | Hold. Four slots repeat the same final tableau. The winner has a separate moving celebration. |
| `ko_launch` | 02–04 | 7 | Effect-driven. The launch presentation drives the blast and removal. |
| `ko_star`, `ko_screen` | 03–04 | 10 | Effect-driven. The KO presenter owns travel, scale, visibility and exit. |
| `grabbed_hold_preview` | 02 | 2 | Legacy fallback. The equipped four-frame `grabbed` clip takes priority. The probe checks the actual texture while held. |
| `reaction` | 04 | 2 | Preview or unused in live selection. The interrupted jab ran through hit launch and tumble. The live selectors use dedicated hit clips. |
| `platform_drop` | 02 | 2 | Missing transition fixed. The one drawing was held for 18 ticks despite an eight-tick duration. Fall motion now resumes after eight. |
| `ledge_trump` | 03 | 3 | Missing transition fixed. Four slots repeated one pose for the full 28-tick lockout. The reaction now lasts 12 ticks and hands off to moving descent when falling. |

## What changed on screen

| Worst observed change in world units | Before | After |
| --- | ---: | ---: |
| Approach to catch | 63.93 | 25.50 |
| Largest step during climb through the first standing tick | 81.90 | 15.15 |
| Hang to first drop tick | 49.90 | 0.74 |
| Hang to first trump tick | 51.63 | 0.00 |
| Launch drawing below main floor during hit freeze | 23.98 | 0.00 |
| Win or defeat drawing offset from shared floor | 6.69 | 1.07 |

Ledge numbers measure the change in the center of the drawn rectangle, including player motion. The remaining approach movement includes the engine moving the root 25 units horizontally and five vertically. Floor numbers measure the lowest edge of the unrotated crop against the 500-unit test floor. These measurements flag visible discontinuities. They are independent of the simulation's hurtboxes.

- **Ledges.** The first vulnerable approach could face the previous edge. The catch now uses the inward direction and the available grip socket before the ledge ID arrives. A hanging and a releasing sprite could retain the same registration point while their visible bodies jumped. [LedgeMotion](../../apps/client/src/renderer/fullbody/LedgeMotion.ts) carries the outgoing center across the release and eases the drawing offset out over six simulation ticks. It also bridges large shifts during the pull onto the deck. These are placement corrections between existing drawings. The vault still changes silhouette as the hands let go. Moonshine and Hoagie now finish the climb on the deck before control returns.
- **Hit freeze and results.** A grounded hit interrupted a jab on tick 15. The new airborne drawing stayed below the floor through tick 32, especially on Zane and Velvet. [FighterRenderer](../../apps/client/src/renderer/FighterRenderer.ts) limits the launch drawing only above the solid main platform. Results subtract each fighter's own radius from the common floor. Mrs. Tasselbottom showed the largest previous offset.
- **Markers and timing.** Loopy's antlers reached into his seat marker. Mr. Wrong's cap had little clearance during attacks. [Seat identity](../../apps/client/src/SeatIdentity.ts) now keeps both the visible marker and marker separation calculations at the raised heights. [The pose selector](../../apps/client/src/renderer/fullbody/FullBodyPilot.ts) releases the five overlong holds. No physics, input deadlines, ledge ownership, hitstun, KO timing or move data changed.

## Review scope

The [local harness](../../scripts/bench/roster-motion.cjs) ran the shared engine and the game's Pixi fighter and KO renderers with the shipped artwork. Each scene used a fresh, scripted setup. The comparison view follows each fighter with a separate camera and marks the floor. The final silent recording contains 3,866 frames at 60 fps, about 64.4 seconds. Its second half repeats the scenes in the opposite direction. There are 20 scenes per facing and 35,740 fighter or KO observations. The original capture omitted the dedicated grab hold, which was added to the final run.

The motion pass checked idle, walk, dash, stop and turns, jump squat through landing, second jump, fast fall, platform drop, jab, tilt, smash, shield and roll, up special, helpless fall and landing, catch, climb, drop, trump, jab interruption, launch, tumble, knockdown, grab hold, respawn, victory, defeat and three KO presentations. Automated checks paired 13,850 ordinary gameplay observations with their mirrored counterparts and checked visibility, drawing selection, center offsets, direction and legacy-body suppression. Results and KO effects use separate clocks and checks. Review combined normal-speed capture, frame measurements and targeted visual inspection around flagged transitions.

- In the first recording, inspect the catch at 15.55 seconds, the vault at 16.08 and launch freeze around 18.30. The same times apply to the first facing in the final recording. The second facing starts at 32.22 seconds. Inspect the mirrored climb around 48.30, the trump around 49.50 and results from 55.30.
- The initial Dojo runner could not reach its socket, and a later development reload returned one trial to the splash screen. With an explicit loopback server URL and hot reload disabled, all three Pack 04 edge tests passed unmodified, including the two live Dojo tests at both edges.
- The client typecheck and 1,918 tests passed, including five new ledge registration checks. The recording and detailed frame logs stay in ignored local output. No deployment was made.

This is a controlled movement review. It does not sign off human feel, every matchup, real-display cadence, network jitter or timing against reference footage. Next is the R3.3 paired contact matrix, including throws, pummels and footstools.
