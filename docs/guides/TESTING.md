# Testing and verification

Follow [local development](DEVELOPMENT.md) for the toolchain, initial build, and optional empty environment directory. Run tests from the repository root unless a command says otherwise.

## Workspace checks

```sh
pnpm build
pnpm test
pnpm typecheck
```

`pnpm test` runs the five fighter workspace suites with Vitest. `pnpm lint` runs the same TypeScript check as `pnpm typecheck`. Package-specific runs are useful while iterating.

```sh
pnpm -F @smash/engine test
pnpm -F @smash/server test
pnpm -F @smash/client test src/renderer/fullbody/KOPresentation.test.ts
```

The default workspace test command stops at the first failing package. For a diagnostic run across all five packages, use `pnpm -r --no-bail --workspace-concurrency=1 test`. Its exit status still reports failures. See the [clean-checkout baseline](../history/clean-checkout-verification.md).

The server's production-entry and POSIX static-asset fixtures each run a workspace build under Vitest and write to the default output directories. Server test files run serially by default (fileParallelism: false) so those builds cannot remove one another's atlas inputs. The complete suite and its assertions remain enabled; allow several minutes for the full server run. Use separate output trees for concurrent external builds. Set environment overrides before invoking the test command so child processes inherit them. After testing, rerun `pnpm build` from the normal shell before starting or publishing production output. The test build can leave the client pointed at the development server. Record deliberate skips separately from passes.

### Client startup and Dojo clock regressions

The latest clean-clone workspace run passed 2,804 tests with 17 existing skips and zero failures. The earlier Pixi startup failures and the intermittent Dojo clock comparison were fixed in the client fixtures. [Repair and rerun](../history/clean-checkout-verification.md#client-regression-gate-follow-up)

To run the targeted client cases from the repository root:

```sh
pnpm -F @smash/client exec vitest run src/__tests__/main.local-play-flow.test.ts src/__tests__/main.network-character-select-flow.test.ts src/__tests__/main.renderer-bootstrap.test.ts src/practice/PracticeClock.test.ts
```

## CPU pursuit and duel audit

Run from the repository root after the workspace build. Rebuild the engine after changing bot logic so the controller and browser use the same compiled code. The example uses an ignored report directory.

```sh
pnpm -F @smash/engine build
pnpm -F @smash/engine test src/ai
pnpm -F @smash/client test src/local
pnpm -F @smash/server test src/GameEngine.aiPlatformJump.test.ts src/GameEngine.aiEdgeGuard.test.ts src/GameEngine.ledge.test.ts
node -e "require('node:fs').mkdirSync('test-results-cpu', { recursive: true })"
node scripts/bench/cpu-completion-audit.cjs --strict > test-results-cpu/audit.json
pnpm test:e2e apps/client/e2e/cpu-pursuit.spec.ts apps/client/e2e/cpu-opponent.spec.ts apps/client/e2e/cpu-ffa-targeting.spec.ts --project=chromium-dpr-1
```

The [CPU audit](../../scripts/bench/cpu-completion-audit.cjs) prints JSON even when a strict check fails. Redirect to an ignored or temporary location instead of adding the raw report to a commit. Without `--strict` the audit is diagnostic. Keep all difficulty presets unchanged. Review these groups separately.

- `probes` covers ten fighters, ten worlds and three difficulty tiers against idle All-Rounder above, below and overlapping. Each of the 900 attempts must deal damage by tick 600.
- `followup` always replays the [21 original failures](../assets/reviews/game-audit-2026-12-18.json) in both facings with seeds 1337, 17 and 211. The 126 attempts can run for 1,800 ticks for diagnosis. `lateCount` includes misses and hits after tick 600. `stillMissed` only counts misses through tick 1,800.
- `challenges` covers those 126 setups and 126 more with seat seeds 1001, 2001 and 3001 and elevated-target priority. Each group uses one CPU and one opponent. Require three consecutive successes without reseeding, targets offset by 45 units to either side, recovery from a confirmed Jab interruption and recovery after a forced blast-zone exit. Each attempt gets 600 ticks including the interruption or respawn delay. Inspect every row with `ok: false`.
- `duels` samples 270 ordered non-mirror pairings across difficulties for up to 30 seconds. Require damage and no 600-tick stretch without damage or stock loss. The test uses one world per ordered pairing. Full matches and balance review remain separate.

The [browser regression](../../apps/client/e2e/cpu-pursuit.spec.ts) uses development-only position controls to place both fighters once in each affected world. Review the `pursuit` attachments for sampled jumps, landings and time to first observed damage. [R1.3 findings and limits](../plans/GAME-COMPLETION.md#r13-cpu-pursuit--18-december-2026)

## Fighter identity and counterplay

After the workspace build, run the [roster audit](../../scripts/bench/fighter-identity.cjs) from the repository root. The engine-only run needs just the shared and engine builds. The menu pass serves the built client through the local server at 127.0.0.1 on port 55493 and uses Playwright with installed Chrome. Use the empty environment directory from the development guide for isolated runs.

```sh
node scripts/bench/fighter-identity.cjs --out test-results-r31/engine.json
node scripts/bench/fighter-identity.cjs --menu --out test-results-r31/menu.json
```

Compare with the [dated report](../assets/reviews/r31-fighter-identity-2026-12-18.json) using the [fighter briefs](FIGHTER-IDENTITY.md). The script asserts move selection, contact where required, recovery, symmetric measurements and ten distinct selections at the current roster size. It records discrepancies for review. A successful run can contain known issues.

- `different` uses complete move records compared with All-Rounder. Ground `declared` arrays give startup, active and recovery. `ranges` gives inclusive contact intervals. `active` and `idle` count the input as tick 1.
- `punish` records the first successful movement delay then toward + Attack. Null means no tested response hit before idle. `insidePunish` probes a close-range miss. `cpuDuringHit` and `cpuMissedRecovery` compare the AI sensor to active and post-active whiff ticks.
- `routes` stores the first sampled stock loss under `anyLoss` and the first side or top exit under `blast`. Null means none through 240%. `hit` and `damage` use the 0% trial. The optional `menu` block preserves the rendered values, expected stats and world extent, and mismatched fields.

Rerun after a roster, hitbox, move timing, AI sensor or comparison change. Preserve earlier dated results when recording a new baseline.

## Roster motion review

Use Node 24, installed Chrome and the shared and engine builds from the [development guide](DEVELOPMENT.md). Run the [movement harness](../../scripts/bench/roster-motion.cjs) from the checkout root. It serves the local client on 127.0.0.1 port 55495 and closes it on completion.

```sh
node scripts/bench/roster-motion.cjs test-results-roster-motion --record
```

Omit `--record` for a faster diagnostic pass. Use recording mode for the real-time victory and defeat clocks. It paces each simulation tick with a browser animation frame and writes every rendered frame to a 60 fps VP8 stream. Check `cuts.json` for the captured scenes, frame counts and wall times. This measures rendered poses and is independent of physical display latency. Optional conversion for players without IVF support needs FFmpeg.

```sh
ffmpeg -i test-results-roster-motion/roster.ivf -c:v libx264 -pix_fmt yuv420p -preset veryfast -crf 16 -movflags +faststart test-results-roster-motion/roster.mp4
```

Review at normal speed and inspect suspect boundaries one tick at a time. Compare `rows.json` and `summary.json` with the [R3.2 review](../plans/ROSTER-MOTION-2026-12-18.md). The harness checks mirrored gameplay, equipped hold textures, visibility, marker clearance, ledge movement, result registration and launch floor clearance. The small comparison cells deliberately use different cameras from a match. Confirm flagged gameplay in the Dojo where applicable. Keep raw logs and video under ignored test output and preserve dated reports.

## Full-stock CPU review

Build shared and engine, then run the [stock harness](../../scripts/bench/full-stock.cjs) from the repository root in Node 24. It uses up to eight local workers and takes several minutes. Use a new output directory for each revision. A normal run replaces its own row log.

```sh
node scripts/bench/full-stock.cjs test-results-stock
node scripts/bench/full-stock.cjs test-results-stock --trace 2730
node scripts/bench/fighter-identity.cjs --inside > test-results-stock/inside.json
```

- `matches.jsonl` contains one row per match. `summary.json` reports the 2,700 paired duels separately from 60 free-for-alls and 540 difficulty crossovers. Regenerate it from a completed row log with `--summarize`. Never pool crossovers into fighter win rates.
- Match IDs 0–2699 cover ten worlds and three equal difficulties for each pair. Every even ID is followed by its seat swap with the same world and two seat seeds. IDs 2700–2759 cover three and four players. The remaining IDs rotate both fighters and bot difficulties through both seats. A ten-minute cap is a failed match. No-damage and no-stock-change intervals of 600 ticks or more also fail. Review stock losses with `last: null`, even in completed games.
- Replay one ID with `--trace`. The command prints its result and writes per-tick hits, exits and player arrays to `<id>.json`. Fields in order are state, move, rounded X and Y, facing, percent, stocks, hitstun left, double jump available, held bits, state frame and grounded. Match IDs depend on roster and stage registry order. Keep large logs local.
- `--inside` runs 27,300 close-range trials. Compare `misses` and `maxStart` across both facings for each target and defense. A moving target can start beyond normal reach. The 90-unit upper bound can truncate its maximum. The [paired review](../plans/BALANCE-CPU-2026-12-18.md) records definitions, fixes and separate human tests. Also rerun the CPU pursuit checks above and ordinary fighter identity checks whenever editing decisions or hitboxes.

## Paired contact review

Build shared and engine and install Chrome as in the [roster motion review](#roster-motion-review). From the checkout root run the [contact harness](../../scripts/bench/paired-contact.cjs) with port 55495 free.

```sh
node scripts/bench/paired-contact.cjs test-results-paired-contact --record
ffmpeg -i test-results-paired-contact/roster.ivf -c:v libx264 -pix_fmt yuv420p -crf 16 test-results-paired-contact/roster.mp4
```

Omit `--record` for the deterministic matrix alone. The script starts loopback Vite and headless Chrome, uses the four shipped packs and runs the engine with per-tick inputs. Read `summary.json` for totals and filter `rows.json` by `id`, `target`, `face`, `name` and `interrupt` for failures. A nonzero exit, missing or duplicated case, hidden body, wrong active image or missed contact needs investigation. Verify the holding hand against actual pixels as well as socket positions. Do not increase tolerances to accept a floor crossing. When changing Pack 04 crops, verify the frame indices and normalized release points in [contactPose.ts](../../apps/client/src/renderer/fullbody/contactPose.ts). Explicit release sockets take priority.

The optional 60 fps reel shows ten panels per cut. See `cuts.json` for frame ranges and fighter indices in registry order. The delayed cuts repeat a presentation and skip the strike snapshot while delivering the event once. Test real input delay separately with `paired-delayed-online.spec.ts` using `PAIRED_NETWORK_MODE=jitter` and `PAIRED_ACTION_CHECK=1` on a local development client with the default localhost server URL. The fixture redirects that socket to its own loopback room. Run `roster-paired-transitions.spec.ts` and the paired pummel and footstool tests in `pack-04-dojo.spec.ts` for guided play. Compare with the [dated contact review](../plans/PAIRED-CONTACT-2026-12-18.md). Keep the full recordings and row logs in ignored output.

## Browser checks

Install Chromium for the workspace's Playwright version, then run the desired scope.

```sh
pnpm exec playwright install chromium
pnpm test:e2e --list
```

The [Playwright configuration](../../playwright.config.ts) runs Chromium at display densities 1, 2, and 3 using a 1280 × 720 viewport and one worker. It starts `pnpm dev` and waits for port 5173. Outside CI it can reuse an already running client. For a clean run, stop other development instances on ports 5173 and 3001. The client can open while a server port conflict still prevents online play.

If managed startup times out, start the two workspace development commands in separate terminals from the repository root:

```sh
pnpm -F @smash/server dev
```

```sh
pnpm -F @smash/client dev
```

Check that the server reports port 3001 and the client is reachable on port 5173. Run the same Playwright command in a third terminal. Outside CI, Playwright reuses the running client. Keep the environment-directory override set in each terminal.

If the default ports belong to another process, use free ports instead. For example, set `PORT=55921` for the server and `VITE_SERVER_URL=http://127.0.0.1:55921` for the client. Start the client with `pnpm -F @smash/client exec vite --host 127.0.0.1 --port 55920 --strictPort`. In a temporary `playwright.local.config.ts` at the repository root, point Playwright at the running client and disable managed startup:

```ts
import { defineConfig } from '@playwright/test';
import config from './playwright.config';

export default defineConfig({
  ...config,
  webServer: undefined,
  use: { ...config.use, baseURL: 'http://127.0.0.1:55920' },
});
```

Append `--config playwright.local.config.ts` to the same test command. Keep the temporary config out of the commit.

### Cabinet and seat identity

Run [the R2 presentation route](../../apps/client/e2e/r2-presentation.spec.ts) after changes to Home, seat assignment, marker geometry, the combat HUD or results.

```sh
pnpm test:e2e apps/client/e2e/r2-presentation.spec.ts --project=chromium-dpr-1
pnpm -F @smash/server exec vitest run src/mediaOpenRetry.test.ts
```

The two development match cases need the local debug bridge. They use real menus, then force overlap, damage and stock loss to test tightly spaced markers and results. Inspect the JPEGs in the Playwright output for the two-player Neighborhood and the four-player Zanda mirror match. Confirm the logo clears both faces, all badges read without color, and a three-digit damage value fits beside the stock lamps. For a compiled client served locally, use the isolated Playwright configuration above and filter the R2 suite with `--grep "sound and first fight|small screens"`. These three cases need no debug bridge. Sound checks count menu playback calls. Listen separately for level and clarity on hardware.

When testing the combined Windows server, keep image HTTP errors visible in the [selection suite](../../apps/client/e2e/selection-fit.spec.ts). The [media retry](../../apps/server/src/mediaOpenRetry.ts) only covers a failed file open before the first byte. Continue to exercise interrupted transfers with the artwork readiness tests.

### Fighter Select move previews

After changes to a showcase fighter’s forward tilt, side taunt, sprite scale or roots, regenerate the [two selection strips](../../scripts/assets/build-selection-showcase.mjs) from the repository root. Keep the two WebPs with their source change. Run the [showcase](../../apps/client/e2e/r22-showcase.spec.ts) and [layout](../../apps/client/e2e/selection-fit.spec.ts) cases against the development server or the isolated compiled client above.

```sh
node scripts/assets/build-selection-showcase.mjs
pnpm -F @smash/client exec vitest run src/ui/__tests__/SelectionShowcase.test.ts
pnpm test:e2e apps/client/e2e/r22-showcase.spec.ts apps/client/e2e/selection-fit.spec.ts --project=chromium-dpr-1
```

- Select Zane and Velvet. Compare the forward tilt data with the [move definitions](../../packages/engine/src/moves/index.ts). Startup is measured in simulation frames. Reach is the largest forward hitbox offset plus its radius across active frames. The motion is slowed for selection. Select the same tile again to replay it.
- Inspect `idle.jpg`, `tilt.jpg`, `lock.jpg` and `four.jpg` in the test output. Check both feet against the ring where grounded, clear space for the kick, the mirrored rival and readable labels. A confirmed human should keep the gold light until unlocked. CPU seats stay quiet.
- Check a declined confirmation, a repeated room update, fast browsing and leaving during the lock pose. A failed optional strip must leave the normal preview and Ready usable. Reduced motion skips the demonstration and the local hold. Sound checks count playback requests. Listen separately with effects enabled and muted.

### Fighter and World Select fit

Use the [seat visibility suite](../../apps/client/e2e/selection-fit.spec.ts) after changing roster names, defaults, comparison layout, player prompts or stage artwork. Run it with the keyboard and shared-room regressions.

```sh
pnpm test:e2e apps/client/e2e/selection-fit.spec.ts apps/client/e2e/menu-keyboard-focus.spec.ts apps/client/e2e/online-selection.spec.ts --project=chromium-dpr-1
```

The suite checks 1024×576, 1280×720, 1366×768 and 1920×1080. It measures the picker and hit-tests controls before sending pointer events at their centers. Keep the measurements before actions that can scroll the target into view. Check the JSON attachments for viewport, heights and prompt sizes. Inspect the smallest-window screenshots in the test output for readable nameplates and distinct player markers.

Use two, three and four local seats and separate browser contexts for every online participant. Check fresh CPU defaults, intentional mirrors, confirmation, Back through setup and World Select, and focus on return. A separate case simulates four gamepads so every seat has a Ready or Change fighter action. It does not certify physical devices. Browse all ten worlds and compare each guest's complete story and decoded preview with the host. On a compiled run, inspect the server log for asset errors during rapid changes as well. See the [R1.4 evidence](../plans/GAME-COMPLETION.md#r14-seat-visibility--18-december-2026).

### World Select through the first playable frame

Use the [world handoff tests](../../apps/client/e2e/r23-worlds.spec.ts) when changing a stage background, its preview, the versus screen, music transitions or the countdown. The first two commands also work with a compiled client. The third needs the development debug bridge. Use the isolated Playwright config above when testing a separate build.

```sh
pnpm -F @smash/client exec vitest run src/audio/__tests__/arenaMusic.test.ts src/ui/__tests__/menuPolish.test.ts
pnpm test:e2e apps/client/e2e/r23-worlds.spec.ts apps/client/e2e/selection-fit.spec.ts apps/client/e2e/menu-keyboard-focus.spec.ts --project=chromium-dpr-1
pnpm test:e2e apps/client/e2e/zanda-stage.spec.ts apps/client/e2e/local-art-recovery.spec.ts apps/client/e2e/online-art-recovery.spec.ts --project=chromium-dpr-1
```

- Inspect the world, versus and live JPEGs. The [tile crops](../../apps/client/src/ui/arcade.css) frame landmarks from the menu art. Leave the story and the diagram visible without scrolling. Diagram rectangles come from the shared layout. Check focus and button prompts on both host and guest.
- From each of Worlds 07–09, press Down twice, then Up twice. The route should go through Zanda to Random and return to the original column. Switch to the mouse without leaving the current button. Moving within its bounds should restore its preview and announce it once. Also verify with the simulated D-pad.
- Try Zane versus Velvet in the Neighborhood and four seats with mirrored fighters in Zanda. The tests force each cosmetic draw only while opening the local picker. Verify Studio, Archive and Broadcast against the thumbnail, the full-size countdown art and the first browser frame after the poster leaves. Returning to an existing host selection must keep the room's edition.
- Hold a background request. Loading should retain Back and keep the countdown blocked. Fail Studio once and retry without changing the lineup. Confirm the same poster survives a successful load, Back disappears, and the normal timer starts.
- Check music with sound enabled and muted. The tests observe HTML audio volume, the fade and autoplay retry. Listen separately for clipping, gaps and the relative level of the menu and stage tracks. Reduced motion should suppress the poster entrance and exit.

### Combat feedback and audio levels

Build the shared types and engine first. Use a development client for [contact and recovery](../../apps/client/e2e/r24-contact.spec.ts). The [sound controls](../../apps/client/e2e/r24-mix.spec.ts) also work with a compiled client. Run the [cabinet and seat routes](#cabinet-and-seat-identity) alongside these when changing HUD or pause navigation.

```sh
pnpm -F @smash/shared build
node scripts/bench/generate-checkpoint-schema.cjs --check
pnpm -F @smash/engine build
pnpm -F @smash/engine exec vitest run src/simulation/contactPresentation.test.ts
pnpm -F @smash/client exec vitest run src/audio src/renderer/effects/ImpactSpark.test.ts src/ui/__tests__/AudioSettingsRow.test.ts
pnpm test:e2e apps/client/e2e/r24-contact.spec.ts apps/client/e2e/r24-mix.spec.ts --project=chromium-dpr-1
```

- Inspect the two-seat Neighborhood and four-seat Zanda screenshots. The test replaces controller samples in the development response and steps the local simulation. Check a miss, jab, held shield, release parry, forward smash and forward throw. Check the contact location on the drawn pose. A strike should produce one impact, a miss none. Only confirmed hits should play audio.
- Stack the fighters. Read each seat by shape and numeral and count the filled stock bars beside the percentage. At each edge, the cream arrow points toward the deck. A second chevron in the seat color means the double jump is available. Spend it and check that the cream arrow remains. Both should clear on a catch or return.
- Try Sound, Dojo pause → Settings and match pause. Start with a legacy volume, use left and right for five-point steps and drag either slider. Verify that changing one level leaves the other alone and both survive mute and reload. Check reduced motion and play muted. Listen on speakers and headphones separately, including several rapid contacts. The browser checks decoding and playback requests only.

### Final KO and rematch

Use the development client for the local contact fixture and the Pack 04 alternate victories. The private-room and media tests also work with the compiled, same-origin client. Run from the repository root after rebuilding the workspace.

```sh
pnpm -F @smash/client exec vitest run src/local/__tests__/LocalMatch.test.ts src/ui/__tests__/menuPolish.test.ts src/ui/__tests__/menuSurface.test.ts
pnpm -F @smash/server exec vitest run src/RoomManager src/MatchSession src/createApp.test.ts src/createApp.canonical.test.ts
pnpm test:e2e apps/client/e2e/r25-results.spec.ts apps/client/e2e/r25-private.spec.ts apps/client/e2e/r25-media.spec.ts --project=chromium-dpr-1
pnpm test:e2e apps/client/e2e/pack-04-dojo.spec.ts --project=chromium-dpr-1 -g "full local match presentation|local alternate victory"
```

- In local play, compare each row with the jab, block, parry and last-stock smash. Check the winning seat, matching variant and remaining stocks. Enter must start a fresh countdown. Force the next top exit on an even tick for Star or an odd tick for Screen. Verify that the effect finishes before the scoreboard appears. Interrupt the new winner’s optional high-resolution strip and check that the resident atlas supplies the right clip. Confirm that Change Fighters returns to the same number of seats.
- In a two-client room, land a hit and have the guest run off the edge three times. Compare the scores. Confirm twice on one client. Only the second client can complete the vote. After the next countdown, check the same room, world and fighters, fresh stocks and zero damage. Leave deliberately and verify the remaining player can return to Online Play.
- Run `pnpm test:e2e apps/client/e2e/network-refinement.spec.ts --project=chromium-dpr-1`. Pause again after resuming. Refresh the host. Once the host has rejoined, confirm departure on the guest. The host must receive the result at the frozen tick with zero stocks for the departing guest and six numeric zeros for the untouched match.
- In four-client Zanda, refresh a player who voted. Their score must survive and their vote must clear. Check the same Zanda edition on all four clients and no countdown at three votes. The fourth vote starts a fresh artwork check. Include a departure from a middle seat in the room tests.
- The media test decodes the strips and checks opaque and transparent pixels in every cell against the gameplay manifests. It also measures the finish sound. Listen separately on speakers and headphones and check that the end cue is audible over the music at normal levels, absent on mute and never doubled by a slow frame. For an uncut review, use a regular match without the scripted controller or position overrides.

### Continuous match review

Run a compiled game on loopback. Use two human slots with separate keyboard bindings at 1280×720 on The Neighborhood That Ate Itself. Then use four slots at 1920×1080 in Zanda Infinity with reduced motion and mute. Repeat Zane and Velvet in seat order to make two mirror pairs. For automation, simulated pads can activate the extra human seats. Keep the normal input manager, game clock and three stocks. Do not adjust positions, damage or tick speed. A simulated pad leaves the physical check open.

1. Capture the game tab and its own audio at 60 fps, starting before GO. Include the whole round, scoreboard, Rematch and next movement. Record event ticks and browser timestamps separately. Allow the recorder to settle before the measured match.
2. Miss at range. Close to jab distance, hold Shield through a jab, release Shield as the next jab starts, then take one clean hit. Grab and throw, land a charged smash, go offstage and recover. Cross a blast boundary on the last stock. Include overlapping markers and multiple exits in four-seat play.
3. Inspect the original video packet times as well as the exported file. Count gaps above 25 ms during play separately from the countdown and reveal. Compare successive snapshot ticks as well. Repeated ticks followed by a jump of two can indicate local scheduling jitter even when the video packets are evenly spaced. A constant-rate encode alone cannot establish capture cadence. Verify the standard mix has one finish cue per result and the muted track stays silent.
4. Review the final departure frame by frame. The last fighter drawing must leave from the exit lane. An ordinary KO shows the correct seat by the edge and fades within the existing 400 ms. Check both side exits and a fall. Rematch must reset scores and stocks. Rerun the [special KO and replay checks](#final-ko-and-rematch).
5. Keep hardware listening and the five [fresh-player sessions](../plans/GAME-COMPLETION.md#art-direction) separate from recorded evidence. Log seat, device, ability to identify stocks and winner, assistance needed to start or replay, and any blocker per session.

```sh
pnpm -F @smash/client exec vitest run src/renderer/fullbody/KOPresentation.test.ts src/local/__tests__/LocalMatch.test.ts
pnpm -F @smash/server exec vitest run src/GameEngine.taunt-combat-tech.test.ts
ffprobe -v error -select_streams v -show_entries packet=pts_time -of csv=p=0 capture.webm
ffprobe -v error -count_frames -select_streams v -show_entries stream=width,height,avg_frame_rate,nb_read_frames match.mp4
```

### Dojo recording integrity

After the workspace build, run the [input round trips](../../apps/client/src/practice/PracticeRoutine.roster.test.ts), guided curriculum, socket selection and [browser reload tests](../../apps/client/e2e/dojo-routines.spec.ts).

```sh
pnpm -F @smash/shared test src/constants/characters.test.ts
pnpm -F @smash/client test src/practice
pnpm -F @smash/server test src/createApp.test.ts src/RoomManager.onlineSelection.test.ts
pnpm test:e2e apps/client/e2e/dojo-routines.spec.ts --project=chromium-dpr-1
```

The browser test records three different charge lengths per fighter with F6 freeze, F8 record and F7 step. It reloads the page, switches slots and checks F9 playback with Mirror both on and off. Inspect the `routines` test attachments for one-based release ticks and charge counts. Keep the original tape bytes and a completed lesson marker intact. The extra legacy case exercises a different partner between two invalid slots. Unit tests cover the analog fields, both Attack sources, simultaneous release and the size limits.

For a new playable fighter, register the ID in [the shared registry](../../packages/shared/src/constants/characters.ts) and add the menu and Dojo choices. Use `isPlayableCharacterId` for gameplay and storage. Reserve `isCharacterId` and `CHARACTER_IDS` for the original three legacy parts sets. The recording matrix enumerates registry keys and checks the actual participants. Update the expected roster count when adding a fighter. [R1.2 results](../plans/GAME-COMPLETION.md#r12-dojo-recording-integrity--18-december-2026)

### Artwork readiness and recovery

Run the two [local](../../apps/client/e2e/local-art-recovery.spec.ts) and [online](../../apps/client/e2e/online-art-recovery.spec.ts) browser specs against the development client for per-fighter rendering diagnostics.

```sh
pnpm test:e2e apps/client/e2e/local-art-recovery.spec.ts apps/client/e2e/online-art-recovery.spec.ts --project=chromium-dpr-1
```

Then finish any running server tests, build from a normal shell with the repository's local environment override, and run the [compiled interruption checks](../../scripts/bench/artwork-readiness.cjs). The server suite itself rebuilds the client, so running both together can replace the files being tested.

```sh
pnpm build
node scripts/bench/artwork-readiness.cjs
```

The script starts the compiled server on an ephemeral loopback port. It defaults to installed Chrome. Set `ARTWORK_BROWSER=chromium` for Playwright Chromium. Results and captures go to `test-results-artwork/` or `ARTWORK_RESULTS`. To repeat individual scenarios, append names such as `first later dojo attack platform background change slow2 slow4 cache2 cache4`. Use a separate results folder for partial runs.

- On a failed page or invalid attack crop, expect an explanation and focused Retry. Before retry there must be no local match snapshot, countdown or stage music. A successful retry preserves seats, order and stage. Back must cancel the old attempt even if its pending request finishes later.
- In the Dojo, success enters practice without a countdown. In an online room every seat must report success before countdown. Reloading a ready seat during preparation revokes its ready flag. A live reconnect may receive server snapshots while artwork loads, but must show no temporary fighter bodies.
- Check cold and warm runs with browser caching enabled and no request interception. Verify every warm atlas is reused from cache or revalidated with HTTP 304. The two constrained interruption cases use 8 Mbps down, 4 Mbps up and 40 ms added latency. These checks establish correctness. Evaluate time budgets separately.
- The [live clip list](../../apps/client/src/renderer/fullbody/pilotTimeline.ts) is shared by all ten fighters. A new required clip must ship across the roster. Validate both the full-body path and the explicit three-fighter `?renderer=legacy` path.

### Portable browser smoke test

Start with the staged local match. It uses repository assets and Playwright's managed dev startup.

```sh
pnpm test:e2e apps/client/e2e/f3-manual-qa-flow.spec.ts --project=chromium-dpr-1
```

For menu, Dojo focus, and two-client reconnect checks, run:

```sh
pnpm test:e2e apps/client/e2e/menu-keyboard-focus.spec.ts apps/client/e2e/network-refinement.spec.ts --project=chromium-dpr-1
```

For asset-replacement and visual baselines, run `pnpm test:e2e:visual`.

The visual command runs the asset-replacement and visual baseline specs. The replacement tests can temporarily change generated assets. Use an isolated checkout, let the tests finish restoring their inputs, and check the asset diff before continuing.

Run the full inventory at standard density first, then run the higher-density projects.

```sh
pnpm test:e2e --project=chromium-dpr-1
pnpm test:e2e --project=chromium-dpr-2 --project=chromium-dpr-3
```

The visual matrix compares lossless fighter and platform captures at each display density. Each run saves the current screenshots, diffs, a comparison report, and a full Stage 1 image to Playwright's test output folder. Set `UPDATE_BASELINES=1` only for an intentional baseline refresh. Review the new captures, clear that setting, and rerun the comparisons. The [last consolidated Chromium signoff](../history/clean-checkout-verification.md#consolidated-chromium-signoff) recorded 267 passes and six expected skips across the three densities. Use it as a dated baseline and record the result of each new run.

## Documentation links and headings

From the repository root, run `pnpm docs:check`. The Node script needs no extra packages. It checks relative Markdown link and image targets, reference destinations, and Markdown headings or explicit anchors in the root docs, docs directory, workspaces, and PR template. It skips code examples, external URLs, generated output, Bonney, and sensitive paths. A broken target prints the source file and line and returns a failing exit status. Review changed guidance against the code as well.

## Record signoff

- Include the commit or build, command, environment, cases run, skips, and result. For browser runs, include viewport and device pixel ratio. For controller runs, include browser, hardware model, connection type, and which inputs were exercised.
- Separate staged regression results, human playtesting, local production previews, hosted results, and version-matched reference measurements. Keep frame parity claims tied to the exact fixture and reference.
- Save summaries and reproduction steps under `docs/`. Link artifacts with repository-relative paths when checked in. Label task-workspace artifacts explicitly when the team cannot fetch them from the checkout.
- Use the [Dojo](../TRAINING-DOJO.md) for repeatable gameplay experiments and the [deployment guide](DEPLOYMENT.md#post-deploy-smoke-test) for hosted checks.


## Canonical input room pilot

After building workspace dependencies, run the opt-in app-server and adapter fixtures:

~~~powershell
pnpm -F @smash/server exec vitest run src/createApp.canonical.test.ts src/CanonicalInputTransport.test.ts --maxWorkers=1 --minWorkers=1
pnpm -F @smash/client exec vitest run src/network/CanonicalProbeTracker.test.ts --maxWorkers=1 --minWorkers=1
~~~

Tests use actual Socket.IO WebSocket connections and OS-assigned loopback ports. The createApp canonicalInputPilot option is off by default and is not enabled by the production server entry. No production room or application browser is used. The pilot falls back when late commands require unfinished rollback. See the [online local-parity plan](../plans/ONLINE-LOCAL-PARITY.md#actual-room-lifecycle-pilot) for scope and remaining browser integration.


### Canonical browser client pilot

After building workspace dependencies and the server, run:

~~~powershell
node scripts/bench/canonical-client-browsers.cjs
~~~

Requires installed Chrome and repository Playwright dependencies. It builds a private GameClient-only Vite bundle, starts an opt-in createApp instance and a static harness on OS-assigned loopback ports, then drives native keyboard input in two isolated browser contexts. Outputs go to ignored test-results-canonical-clients. It verifies protocol behavior without Pixi/menu rendering; it does not connect to production. Full combat prediction, delayed-network correction and production rollout remain separate gates.


### Delayed shadow rollback relay

The same canonical browser runner can delay only client-side delivery of relayed commands and authoritative anchors:

~~~powershell
$env:ETH_CANONICAL_COMMAND_DELAY_MS='120'
$env:ETH_CANONICAL_AUTHORITY_DELAY_MS='200'
node scripts/bench/canonical-client-browsers.cjs
Remove-Item Env:ETH_CANONICAL_COMMAND_DELAY_MS
Remove-Item Env:ETH_CANONICAL_AUTHORITY_DELAY_MS
~~~

Build the shared engine and server after source changes. This tests shadow-state replay and a confirmed keyboard hit without changing the actual network route or delaying upstream input. It does not test Pixi playback. See [shadow relay evidence and limits](../plans/ONLINE-LOCAL-PARITY.md#shadow-browser-command-and-authority-relay).


### Late-input and predicted-render pilot

The opt-in canonical harness now drives bounded server rollback and predicted full-match render callbacks. Production defaults remain unchanged. Run the server build before the harness; its browser entry bundles the current client source. For the focused suites:

~~~powershell
pnpm -F @smash/engine build
pnpm -F @smash/server exec vitest run src/CanonicalServerAuthority.test.ts src/createApp.canonical.test.ts
pnpm -F @smash/client exec vitest run src/network/CanonicalClientPilot.test.ts src/network/ConfirmedEventLedger.test.ts
pnpm -F @smash/server build
$env:ETH_CANONICAL_UPSTREAM_DELAY_MS='120'
$env:ETH_CANONICAL_COMMAND_DELAY_MS='120'
$env:ETH_CANONICAL_AUTHORITY_DELAY_MS='200'
node scripts/bench/canonical-client-browsers.cjs
~~~

Those environment variables delay selected canonical packets only and are read by the test harness, not production. The installed-Chrome harness verifies render-callback geometry and one confirmed hit callback; it does not load Pixi artwork. See the [current milestone and limits](../plans/ONLINE-LOCAL-PARITY.md#bounded-late-input-authority-and-predicted-presentation--november-30-2026) before interpreting the results as visual or latency evidence.


### Predicted Pixi response and jitter review (local pilot)

Build the shared engine and server first, then run `node scripts/bench/canonical-render-review.cjs` from the repository root with installed Chrome. Use the isolated environment directory described above; the harness does not load environment files or use the running dev server. It binds temporary loopback ports, serves shipped client/public atlases, and never contacts production. It compares the actual LocalMatch loop with the actual opt-in GameClient using the shipped FighterRenderer on a fixed stage. Output traces, screenshots and report are under ignored `test-results-canonical-review/`.

By default it runs a local baseline, two-player loopback, and three/four-player deterministic ordered selective-packet jitter. Set `ETH_REVIEW_SEATS=4` for a focused repeat (the local baseline still runs). The report distinguishes harness completion from release quality: no errors or missing art does not establish smoothness. Inspect resync counts, replay diagnostics, frame gaps and command confirmation alongside owner startup. See the [current failed jitter signoff](../plans/ONLINE-LOCAL-PARITY.md#gameplay-speed-pixi-review-and-jitter-rooms--november-30-2026). This fixture is not main-camera/audio/HUD or independent-machine signoff.


The November 30 pacing/recovery follow-up adds per-action submitted, accepted and settled command timing to this fixture. It also repeats a four-player 1.3-second anchor-only interruption and requires an actual bounded recovery before continuing. All seats explicitly leave during cleanup. Socket.IO listener arrays must be copied before replacing callbacks: they are mutable arrays, and retaining the live array can silently disable the test's delayed callbacks. A passing fixture-quality field is not whole-release approval. See [pacing/recovery results](../plans/ONLINE-LOCAL-PARITY.md#tick-pacing-and-bounded-replay-recovery--november-30-2026); the previous failed jitter audit is retained as history.


### Sustained canonical combat and paired-animation audit

After the engine/server build above, run `node scripts/bench/canonical-combat-review.cjs` from the repository root. It uses the same installed-Chrome, temporary-loopback and shipped-art setup as the rendering fixture. Default rooms have 2 and 4 clients; set `ETH_COMBAT_SEATS=2` or `4` for an isolated repeat. Zane and Velvet fight using native keyboard input; the additional two clients observe from parked positions. The combat query flag adds paired renderer context and confirmed reaction callbacks to the private fixture. Outputs are under ignored `test-results-canonical-combat/`.

The script waits for actual pummel recovery and throw state entry. Inspect actual confirmed move coverage, per-tick callback identity, contact-to-callback timing, frame freezes, grip residuals and rollback corrections. A completed script is not presentation signoff. Run `node scripts/bench/canonical-combat-analysis.test.cjs` to verify repeated-hit identity, duplicate detection, freeze violations and late paired-cue analysis. [Current combat audit](../plans/ONLINE-LOCAL-PARITY.md#sustained-combat-and-paired-pose-jitter-audit--november-30-2026).


The paired-pose follow-up records poseRestartsAfterMove, idleReactionFrames and timelineReactionFrames separately from raw callback lateness. Late server callbacks are expected under jitter; a raw late callback count alone is not a pose-restart failure. Validate the actual drawing against its simulation cue and verify once-only effects remain intact. The canonical marker must gate paired pose timers in both the main scene and fixture; legacy/offline behavior stays on its existing path. [Paired-pose timing results](../plans/ONLINE-LOCAL-PARITY.md#reversible-paired-pose-timing-fix--november-30-2026).

### Canonical contact presentation policy experiment

After the canonical engine/server build above, run `node scripts/bench/canonical-contact-policy.cjs`. This private fixture compares 0/4/8-tick whole-match presentation delays in three sequential four-client rooms, using installed Chrome and temporary loopback servers. Outputs are in ignored `test-results-contact-policy/`. Query `presentationDelay` is fixture-only and capped at eight ticks; production has no such option. It preserves committed stocks/results and projects paired cues at the historical tick. Missing history falls back to the current head and is counted; this behavior is experimental, not release-ready.

Compare initial native jump/attack response, observer hitlag/shield observations, checkpoint fallbacks and unique callbacks. Model-head corrections are not displayed-correction measurements. Runs vary under jitter and may produce different contact counts; do not treat them as deterministic A/B replays or full visual signoff. [December 1 decision](../plans/ONLINE-LOCAL-PARITY.md#shared-presentation-delay-experiment--december-1-2026).

The canonical effect queue now records server contact tick and age at drain. Its provisional 12-tick visual budget suppresses stale flash/spark/shake while retaining once-only confirmed audio callbacks. Review `presentation` metadata in combat traces; fresh canonical sparks must retain event world coordinates. Do not count suppressed visuals as timely feedback. The combat fixture checks settled attacker facing after a predicted turn, but predicted throw entry still does not prove confirmed contact. Keep the strict 26-event and per-throw coverage assertions. [Current failures and next investigation](../plans/ONLINE-LOCAL-PARITY.md#confirmed-effect-freshness-and-location--december-1-2026).

The combat fixture records per-input acknowledgement result in `commandResults`, including tick/sequence and held/pressed bits. A predicted throw is insufficient: each planned release now waits for its matching confirmed owner/move contact before continuing. Inspect negative acknowledgements separately from event duplication. The local pilot rebases only unissued slots when sampling falls behind estimated server time; the server late-input deadline is unchanged. [Throw/deadline investigation](../plans/ONLINE-LOCAL-PARITY.md#throw-confirmation-and-input-deadline-trace--december-1-2026).

Canonical jitter `commandResults` now includes `sampledAt`, `sentAt`, `queueMs`, `sampleLead` and `sendAgeTicks`. Queue delay is measured in the injected upstream fixture; lead/age use the client clock estimate and are not exact server arrival timestamps. Compare negative acknowledgements against the unchanged 12-tick deadline. The provisional local pilot maintains six ticks of transit reserve once probes correlate server time; startup neutral prefill is still four frames. Verify edge identity and owner response alongside rejection counts, rather than trading correctness for hidden display delay. Run `ETH_REVIEW_SEATS=2,3` with `node scripts/bench/canonical-render-review.cjs` for local/loopback/jitter response coverage. [Measured headroom comparison](../plans/ONLINE-LOCAL-PARITY.md#maintained-input-transit-reserve--december-1-2026).

### Direct displayed-correction telemetry

The combat fixture records `displayedCorrections` by comparing actual last-rendered container positions against revised history at that same tick. Each actor row separates correction (`dx/dy`) from ordinary progression (`motionX/motionY`) and total displayed displacement. `historyUnavailable` counts unmeasurable frames. Current held pairs additionally report `relativeCorrection`; throw releases remain actor rows when the held relation ends. These counters measure root/container translation, not silhouette changes or camera movement. Whole-fixture maxima include keyboard staging; contact-state filtering is not exact collision attribution.

Run `node --test scripts/bench/displayed-correction.test.cjs scripts/bench/canonical-combat-analysis.test.cjs`, then the strict combat fixture. `analyzeDisplayed` aggregates correction and decomposition checks. Reject a presentation candidate if it improves one fighter by breaking pair geometry or adding owner display delay. [Current audit and limits](../plans/ONLINE-LOCAL-PARITY.md#direct-displayed-correction-audit--december-1-2026).

Combat pair rows now record `residualX`, `residualY` and the grounded victim artwork root (`victimRootY`). Distinguish horizontal grip registration from intentional planted-foot vertical recoil. The shared solver interpolates both coordinates along the same chest-rail point. Trace `commandRelays` records all owners’ press/held bits, command tick and receiving model head; displayed correction rows include relays and reconciliation methods since the previous draw. Receipt age is not equivalent to input loss or pose-restart age. Preserve callback coverage and inspect acknowledgement failures under host load. [Grip fix and late-command attribution](../plans/ONLINE-LOCAL-PARITY.md#pummel-registration-and-late-throw-attribution--december-1-2026).

### Canonical delivery isolation

Run `node scripts/bench/canonical-delivery-isolation.cjs` after the engine/server build. It starts three sequential two-client rooms: `delivery=shared`, `split`, and `fast-command`, with four pummels and four up/down throws (eight confirmed contacts per viewport). Outputs go to ignored `test-results-delivery-isolation/`. Shared mode is the default. Split queues relax cross-event ordering as a synthetic experiment; fast-command removes downstream command injection only. Neither option changes production Socket.IO transport. `deliveryPackets` retains receipt and injected delivery times; compare remote directional-command age against actual displayed corrections. These focused conditions do not cover all four throws or four players.

The server authority test also covers too-future rejection during a stalled logical clock, then acceptance/deduplication of the unchanged original command after time catches up. Do not infer that six-tick lead prevents every host-stall rejection. [Measurements and next step](../plans/ONLINE-LOCAL-PARITY.md#command-delivery-isolation-and-stalled-clock-bounds--december-1-2026).

### Bounded future-command retry

The opt-in pilot acknowledges canonical inputs and retries only explicit too-future rejections. Limits: three total attempts, 50 ms retry spacing, 500 ms lifetime, 32 tracked commands, 500 ms socket ack timeout. Original bytes/tick/sequence remain unchanged. Overflow sends once without tracking; too-old/timeouts are not re-dated or retried. Lifecycle transitions clear pending work. Inspect `shadowStatus().commandRetry` (also in fixture status) rather than assuming pending commands imply a leak.

Run client `CanonicalCommandRetry.test.ts` and `CanonicalClientPilot.test.ts`, plus server `CanonicalServerAuthority.test.ts`. The server suite couples the real authority to the retry queue and proves one settled up throw after stalled-clock recovery. The ordinary browser combat fixture need not encounter a rejection; distinguish that from forced recovery coverage. Delay hooks must save/restore Socket.IO packet flags and preserve timeout acknowledgement signatures. Invalid/missing acknowledgement results must not be counted as accepted inputs. [Policy and evidence](../plans/ONLINE-LOCAL-PARITY.md#bounded-original-command-future-retry--december-1-2026).

### Actual canonical main-scene profiling

Run `node scripts/bench/canonical-main-scene.cjs` from the repo root with engine/server builds available and installed Chrome. It starts isolated loopback servers on allocated ports and serves actual main.ts using a private Vite transform (configFile/envDir disabled). Product pilot defaults stay off. `ETH_MAIN_SEATS=4` selects four clients; default is two. `ETH_FORCE_STALL_RETRY=1` postpones the next host control probe during a 150 ms logical tick stall and requires a rejected native Attack edge to be accepted unchanged. This is deliberately stronger than the ordinary probe case and is not a full event-loop freeze.

Outputs are under ignored `test-results-canonical-main-scene/`. Packet tables include canonical command/authority/events and raw game:state; ack sizes are approximate Socket.IO message bytes. Server publication and client authority timing are combined paths, not isolated codec timings. The short native jump/whiff workload has no confirmed hits and cannot sign off hit sparks, paired contact or audible output. Preserve a report before rerunning another seat/stall condition. [Measured results and next profile](../plans/ONLINE-LOCAL-PARITY.md#actual-main-scene-stall-recovery-and-traffic-profile--december-1-2026).

### Checkpoint phase and comparison diagnostics

Normal canonical pilot operation leaves expensive match/mismatch comparisons off. Set GameClient option `canonicalInputDiagnostics: true` only for explicit diagnostic sessions; `shadowStatus().checkpointDiagnostics` identifies the mode. Zero counters when disabled do not establish exact prediction. Mandatory graph/core authority validation remains active in both modes.

For four-player actual-scene comparisons, run `canonical-main-scene.cjs` with `ETH_MAIN_SEATS=4` and `ETH_CHECKPOINT_DIAGNOSTICS=1`, preserve its report, then repeat with `ETH_CHECKPOINT_DIAGNOSTICS=0`. `phaseP95` separates wire decode, graph decode, diagnostic capture, core reconcile, committed clone and diagnostic comparison. Observational hook failures are isolated. Do not add phase p95 values or compare differing replay workloads as deterministic performance gains. Routine raw game:state is now suppressed only in fully ready canonical rooms; final, sync and fallback compatibility packets remain necessary. [Phase results and consumer inventory](../plans/ONLINE-LOCAL-PARITY.md#checkpoint-phases-and-raw-snapshot-consumer-audit--december-1-2026).

### Validated authority reuse

RollbackMatch validates the full anchor before exact reuse. Clean matching past history may retain its current head and outputs; dirty history, held/state differences, blocked/discard recovery and budget guards must still use the safe path. The exact representation comparison is core optimization work, distinct from optional diagnostic fingerprints. Inspect `authorityReuses` and per-anchor phase `reused`; zero replayed ticks alone do not prove reuse.

Run engine `simulation/RollbackMatch.test.ts` for all-fighter/facing, output preservation, dirty/held/correction and recovery cases. For main-scene comparisons, use `ETH_MAIN_SEATS=4`, `ETH_CHECKPOINT_DIAGNOSTICS=0`, and `ETH_AUTHORITY_REUSE=0` then `1` with `canonical-main-scene.cjs`, preserving each report. This switch mutates only the private fixture model; production options/defaults remain unchanged. Then run strict 2/4-client combat and the workspace gate. The server retry integration dynamically loads client source only during testing so the server build stays inside its rootDir. [Results and remaining traffic migration](../plans/ONLINE-LOCAL-PARITY.md#validated-exact-authority-reuse--december-1-2026).

### Settled canonical snapshot cache and final ordering

Canonical getLatestSnapshot reads a detached validated cache; speculative render data cannot populate it. Confirmed sequence, stage, ledges, stocks and KO metadata advance with accepted authority. A closed result survives pilot reset/fallback after interpolation is cleared; deliberate leave/new match clears it. Final raw compatibility delivery remains necessary for suspended/negotiating peers and independently delayed authority/control tests.

Run client `SettledSnapshotCache.test.ts` / `CanonicalClientPilot.test.ts`, server `CanonicalRoomPilot.final.test.ts` / `createApp.canonical.test.ts`, the delayed lifecycle harness, and actual main-scene harness with two clients. The latter requires a canonical result authority to have been accepted before disposal and verifies cached result access with raw interpolation empty. Profiling wrappers must forward publication arguments. Lifecycle movement checks wait for settled position/sequence advancement, not a fixed delay against the raw stream. Then run strict 2/4-client combat and the full workspace gate. [Cache migration and retained raw paths](../plans/ONLINE-LOCAL-PARITY.md#settled-canonical-cache-and-final-result-ordering--december-1-2026).

### Canonical ready-room raw traffic gate

Run canonical-main-scene.cjs with ETH_MAIN_SEATS=4, ETH_CHECKPOINT_DIAGNOSTICS=0 and ETH_AUTHORITY_REUSE=1. Preserve the ETH_KEEP_CANONICAL_RAW=1 baseline, then run with ETH_KEEP_CANONICAL_RAW=0. Require zero steady ready-room raw packets, compare duration-normalized application payload, and report differing anchor counts and processing timing without attributing all differences to suppression. Repeat with two clients for final canonical result/cache ordering. Keep failed attempts as well as successful reruns.

Run MatchSession.raw-delivery.test.ts and createApp.canonical.test.ts for routine suppression, legacy/final/sync bypass and three-/four-player roster fallbacks, including paused survivors. The delayed canonical-client-browsers.cjs harness now has seven checks, adding paused forfeit compatibility. Run strict 2/4-client combat and the workspace gate. A passing combat correctness flag does not override presentationSignoffPassed:false; inspect observer hitlag coverage separately. [Results and open presentation gate](../plans/ONLINE-LOCAL-PARITY.md#ready-room-raw-snapshot-suppression--december-1-2026).

### Observer hitlag discovery coverage

Run `node scripts/bench/canonical-hitlag-analysis.test.cjs` before the browser fixture. Use `ETH_COMBAT_SEATS=4` with `canonical-combat-review.cjs`; `ETH_COMBAT_JITTER=1` writes the normal ignored combat directory and `ETH_COMBAT_JITTER=0` writes `test-results-canonical-combat-loopback/`. Each report retains the original correctness and presentation gates. Inspect `hitlagEvidence` per seat: expired or unknown contacts cannot pass as rendered hitlag. Compare initial duration, discovery age, remaining hitlag and the matching rendered frame. Never count an unrelated fighter freeze or restart an old reaction to satisfy coverage. [Observer audit and open gate](../plans/ONLINE-LOCAL-PARITY.md#observer-hitlag-discovery-audit--december-1-2026).

### Sustained actual main-scene combat

Use `ETH_MAIN_COMBAT=1` with `canonical-main-scene.cjs`; `ETH_MAIN_SEATS=4` and `ETH_MAIN_JITTER=1` select four clients with ordered injected packet delays. Use seats 2 and jitter 0 for the undelayed network control. Output is under ignored `test-results-canonical-main-combat/`; preserve reports and traces between conditions. This is a native-input twelve-jab workload with the actual renderer/camera/HUD/effect wiring, separate from the fixed-stage paired-combat fixture. No offline local-play comparison or audible quality is implied.

The private Vite transform adds renderer roots and the tracing module without changing production source. Wait for room-join acknowledgements before readiness. Reset combat trace arrays after parking extra fighters, excluding earlier whiff probes from response counts. Require every planned hit, twelve confirmed and dispatched contacts per view, finite response samples, no missing art/resyncs, and retain the final-result and stall checks. Inspect per-contact discovery/confirmation age, suppressed visuals and same-tick corrections separately: correctness passing does not sign off presentation. [Measurements and remaining blockers](../plans/ONLINE-LOCAL-PARITY.md#sustained-actual-scene-contact-audit--december-1-2026).

### Reversible contact visuals and remote offsets

Run `PredictedImpacts.test.ts`, `RemotePresentation.test.ts`, `CanonicalClientPilot.test.ts`, `ConfirmedEventLedger.test.ts` and the existing `PredictionPresentation.test.ts` guards. Confirm rollback cancellation, corrected position without restart, late/duplicate confirmation, epoch/pause clearing and original ordinals after partial queue truncation. Prediction must never dispatch audio or commit gameplay.

For real containers, use the actual main-scene combat fixture with two-client loopback and four-client jitter. Check cue IDs, cue/container coordinates, confirmed/dispatched counts and zero duplicate confirmed visuals. The fixed-stage paired fixture intentionally has no spark callback; it remains separate contact/pose coverage.

`ETH_REMOTE_SMOOTH=0` disables only the private fixture remote projection; default 1 retains the prototype. Preserve both reports. Compare visible correction steps after subtracting revised model motion, using threshold counts and duration. Do not compare percentiles over differently selected nonzero samples: smoothing distributes a correction over more frames. Large, floor and combat corrections must snap safely. Run full regression/build/default-preservation and delayed lifecycle/paired checks before release. [Prototype evidence and open gates](../plans/ONLINE-LOCAL-PARITY.md#reversible-impacts-and-bounded-remote-correction-prototype--december-1-2026).

### Bounded lead and delivery experiments

With `ETH_MAIN_COMBAT=1`, `ETH_MAIN_JITTER=1` and `ETH_REMOTE_SMOOTH=1`, set `ETH_MAIN_SEATS=2` or `4`; `ETH_INPUT_LEAD` accepts integer 2–6 and defaults to 6. The private Vite transform changes only this test session. `ETH_MAIN_DELIVERY=shared` is the normal ordered injection lane; `split` preserves per-event order in separate application-delay lanes with the same base delays and global downward jitter counter. It is a diagnostic counterfactual, not a different physical transport. Preserve each report before rerunning.

Require native platform drop completion, all confirmed/dispatched contacts, finite own-response samples, no combat resync/art loss, and exact checkpoint fingerprints at the common settled publication barrier. Report unavailable convergence as unavailable, not a pass. Inspect rejected button edges even when predicted percent increases or total contacts pass. Receipt/skipped-tick totals span startup, the initial stall, combat and the final logical-tick barrier. Do not infer active-play loss from aggregate neutral rejections. Delayed two-player closure may use raw final compatibility; undelayed runs must still prove canonical final authority. [Eight-case results and rejected setting](../plans/ONLINE-LOCAL-PARITY.md#bounded-lead-and-delivery-lane-experiments--december-1-2026).

### Seeded asymmetric input-uplink trials

Keep lead 4, split lanes and main-scene combat enabled. `ETH_MAIN_JITTER_SEED=17` or `83` selects seeded delay samples; default 0 preserves the previous pattern. `ETH_MAIN_UPLINKS=80,20` / `20,80` selects two-player slow-host / slow-guest input queues. For four players use `80,20,20,20` / `20,80,20,20`. A single value applies to all seats; per-seat arrays must match the room. Seeds are bounded unsigned integers, bases are bounded to 0–150 ms, and probes/acks/control are outside this input-queue injection. Do not label it physical WAN latency.

Run `node scripts/bench/canonical-network-trial-analysis.test.cjs` and the existing hitlag/displayed-correction checks before trials. Preserve every scenario report and excluded startup attempt. `combat.passed`, overall `passed` and `convergence.passed` are separate. `inputReceipts.phases` joins receipt outcomes to sampling phases using player/tick/sequence; inspect unique unrecovered press and release transitions in platform/movement/attack even when coverage and convergence pass. Neutral rejection-attempt counts are not button-loss counts. Platform summaries isolate actor/phase and both correction axes. [Results and rejected candidate](../plans/ONLINE-LOCAL-PARITY.md#seeded-asymmetric-input-uplink-retest--december-1-2026).

### Six-tick direction replay with delayed probes and acknowledgements

Use `ETH_INPUT_LEAD=6`, `ETH_PACKET_DELAY=1`, `ETH_REPLAY_DIRECTIONS=1`, `ETH_MAIN_DELIVERY=shared`, seed 83 and the slow-host/guest uplink profiles with the actual main-scene combat fixture. Packet mode delays active input/probe/resync packets after ack timers start and delays events/acks before their Socket.IO handlers. It uses private Socket.IO packet/onevent/onack hooks; recheck compatibility on dependency upgrades. Bootstrap and other control traffic remain outside the injection. This is not physical-network signoff.

Run `node scripts/bench/ordered-delay-queue.test.cjs` and the network-trial analysis checks first. The queue must preserve FIFO when timer deadlines overlap, cancel cleanly and reject invalid delays. `replayVerification` requires three pulses, six accepted authoritative edges, finite responses and an exact one-tick subset. Other pulses can span skipped unissued slots; report their actual gaps. Never re-date old room commands. Inspect `inputReceipts.replayEdges` for direct outcomes rather than inferring acceptance from rendered motion, ack arrival or convergence. Keep other active-phase release losses separate.

Review `packetDelays` probe/ack RTTs and expired-callback counts; server receipt telemetry includes commands without client ack callbacks. Preserve response windows where model ticks freeze while render frames continue. Passing replay/settled convergence is not a local-feel or all-input-delivery signoff. [Four-case results and next timing trace](../plans/ONLINE-LOCAL-PARITY.md#six-tick-replay-with-delayed-probes-and-acknowledgements--december-1-2026).


### Clock pacing and release-delivery regression

For the actual main-scene combat fixture above, ETH_INPUT_LEAD=6 is now the base reserve: the opt-in canonical candidate may adapt up to eight using first-attempt server receipts. Set ETH_ADAPTIVE_LEAD=0 for a fixed-lead diagnostic control. The product canonical pilot remains off by default. Server deadlines are unchanged.

Repeat seed83, ETH_PACKET_DELAY=1, ETH_REPLAY_DIRECTIONS=1, shared delivery and both slow-host/guest profiles at two/four seats. combat.views[].timing records input edges, every pacing decision and clock changes. Inspect negative probe deltas, longest completed waits, finite Attack responses, direct replay-edge acceptance and unique unrecovered active commands. Do not infer general delivery from replay or convergence alone. ACK timeouts are distinct from authoritative loss. Retain rejected experiments rather than rerunning completed workloads for a pass.

Unit coverage includes causal clock bounds/staleness/server stalls, no artificial pending-Attack wait, first-attempt-only reserve feedback, hedge cancellation and shared retry bounds, detached identical bytes, authenticated server receipt ticks and epoch cleanup. After product changes run the full workspace/build gates, delayed lifecycle fixture, two/four-client paired combat and forced-stall retry. [Measured outcomes and limits](../plans/ONLINE-LOCAL-PARITY.md#clock-pacing-and-release-delivery-fix--december-1-2026).


### Remote drop and observer hitlag recovery

Use the same two/four-seat packet-delay matrix and slow-host/guest profiles described above. shadowStatus().remoteRecovery reports drop/contact starts, aborts, maximum lag and the remote presentation tick; presentationTick(playerId) exposes each rendered actor's source tick. Local rendering remains at the live model head. The remote group temporarily samples actual retained checkpoints (max24 ticks) with guarded catch-up; it is not a fixed presentation delay.

Compare platform.maxRenderedVerticalStep (actual successive displayed positions) separately from maxVerticalStep (same-tick reconciliation decomposition). Large underlying corrections can remain even when the visible path plays through real falling states. Record both; do not claim zero corrections. hitlagEvidence includes recovery-shown only when a matching actor displays positive recorded hitlag at the contact's historical tick range; keep expired, unmeasured and unobserved cases separate. Run the 17 hitlag analyzer checks, RemoteRecovery unit tests, full workspace/build gates, delayed lifecycle/forced-stall checks and two/four-client paired combat. Preserve contact counts, no-restart flags, grip context, local response and convergence. [Results and remaining limits](../plans/ONLINE-LOCAL-PARITY.md#remote-drop-and-observer-contact-recovery--december-2-2026).


### Observer contact identity and pruning evidence

Run node scripts/bench/canonical-hitlag-analysis.test.cjs, node scripts/bench/contact-retention-probe.test.cjs and node scripts/bench/canonical-combat-analysis.test.cjs, then node scripts/bench/canonical-combat-review.cjs for fresh two/four-client paired jitter. Build engine/server first if their source changed. The fixture builds its own private browser bundle and keeps production opt-in defaults unchanged.

Traces retain geometry/payload observation variants and contactRetention before/after replay, authority, rendering and confirmation. Summaries expose retentionEvidence per confirmed identity: captured, subsequently pruned, removed output and missing source are separate conditions. A checkpoint with an empty contact-output slot cannot prove zero initial hitlag. Geometry-only correction can match compatible gameplay evidence; damage/knockback changes stay unmeasured until a compatible version is recorded. Epoch, actor and ordinal mismatches never join.

ContactRetentionProbe uses read-only access to private fixture maps, keeps64 ticks and caps4,096 rows. Recheck it when RollbackMatch storage changes. Preserve the original seven records and baseline report before rerunning the fixture, whose normal trace files are reused. Scope this selective-delay paired fixture separately from the main-scene packet-delay/probe/ack matrix. [Corrected audit and remaining local-contact gap](../plans/ONLINE-LOCAL-PARITY.md#observer-contact-identity-and-retention-audit--december-2-2026).


### Pending input / authority handoff qualification

Rebuild engine/server after rollback-core changes. Run the RollbackMatch test file and node scripts/bench/paired-contact-order.test.cjs. The deterministic fixture submits the peer command and authority in the same turn without an intervening render. Verify contact outputs/timing survive base retirement, the final full checkpoint equals explicit input replay, malformed authority causes no replay work and combined pre/post work stays within the original budget. contactHitlagAt is detached diagnostic timing for a matching event; it must never start a new hitlag timer. eventsAt remains hits/kos on the wire.

The paired fixture now uses OrderedDelayQueue on injected upstream/downstream lanes. deliveryOrdering.overtakes must be zero; older timer-only jitter reports allowed reordering and are not strict WebSocket-order evidence. Preserve them as historical experiments. Run the fresh two/four-client fixture, full workspace/build, delayed lifecycle, forced-stall and actual main-scene packet-delay matrix before promotion.

For main-scene evidence, node scripts/bench/capture-workload.test.cjs guards the status-before-trace-export contract. Large DevTools trace transfers block execution and can trigger post-workload recovery. captureDiagnostics retains those later statuses and recovery records; do not assign their counters to active play. Existing actual workload failures must remain visible in the pre-export status. Trace frames and timing samples are limited to each view's end-of-workload sampledAt. Keep exact settled convergence after export as a separate recovery test. [Qualified results and release limits](../plans/ONLINE-LOCAL-PARITY.md#local-contact-handoff-and-fifo-qualification--december-2-2026).


### Remote catch-up tempo review

Run node scripts/bench/remote-tempo-review.cjs for an offline deterministic shipped-art drop replay, then inspect the60 PNG frames per scenario under test-results-remote-tempo-review. It compares a2× discrete locomotion reference with the current candidate; it is not a full old-network baseline or latency measurement. Snapshots must be cloned, DOWN held through platform clearance and exactly one recovery drop asserted. Review far and approach cases; record safety snaps instead of smoothing through interactions.

RemoteRecovery tests cover1.5× adjacent position blending, current/historical proximity, floor/contact boundaries and one-tick hitlag. Run client tests/build and the ordered paired fixture. Main-scene traces include presentedFraction and fraction-aware source correction decomposition; compare actual maxRenderedVerticalStep separately. Preserve failed trials and pre-export recovery counters. The landing-boundary regression now requires the final airborne sample before the adjacent grounded tick, even when a2-tick model advance requests3 historical ticks. Check source ticks in the live drop trace as well as rendered step size. [Candidate results and next regression](../plans/ONLINE-LOCAL-PARITY.md#remote-catch-up-tempo-and-safety-review--december-2-2026).


The December2 landing fix passed fresh2/4-client jitter, paired combat,1,653 client tests and the client build. For future recovery changes, preserve final-airborne/grounded source tick pairs per remote view and verify sourceAfter-sourceBefore equals1 when history is available and no safety abort occurs. Proximity aborts remain immediate live-state fallbacks. [Landing evidence](../plans/ONLINE-LOCAL-PARITY.md#catch-up-landing-boundary-fix--december-2-2026).


### Close-proximity safety and expired local feedback

Run CanonicalClientPilot, PredictedImpacts, RemoteRecovery and RemotePresentation tests when changing contact presentation. Establish a pending remote correction before a recovery abort and require exact live position afterward. For positive known initial local hitlag, test the expiry boundary: no newly started spark or confirmed visual after expiry, existing spark continues at its original age, confirmed callback remains once-only. Unknown/zero hitlag must retain its existing policy. Do not recreate elapsed stun.

Rerun ordered paired2/4-client jitter and actual main-scene packet-delay profiles. Inspect first cue appearance separately from continuation, and preserve confirmed/dispatched event counts, input acceptance and pre-export recovery/convergence evidence. The private main-scene runner accepts ETH_REVIEW_VIDEO=1 to record the host under its result folder's video directory. This adds recording overhead; report it. The current Playwright recording is25fps, so use traces for60Hz timing and retain native cadence during extraction. ETH_TEMPO_OUT selects a separate output folder for the deterministic close-approach review. Its approach still contains a required live-state snap, not a visual smoothing pass. [Review and limitations](../plans/ONLINE-LOCAL-PARITY.md#close-proximity-safety-and-expired-local-feedback--december-2-2026).


### Ten-fighter local/online response matrix

Build engine/server first if their source changed. Run node scripts/bench/roster-response-analysis.test.cjs, then node scripts/bench/roster-response.cjs. The default run covers twelve local and forty-eight online lineups, both facings and native Move/Attack/Shield/Jump across2/3/4-player rooms with seeds17/83/211/84. It uses installed Chrome and shipped Pixi art in a private HTTP scene, leaving production defaults unchanged. Outputs are under test-results-roster-response. ETH_RESPONSE_MODES, ETH_RESPONSE_SEEDS, ETH_RESPONSE_SEATS and ETH_RESPONSE_LIMIT can restrict a preflight; a restricted run is not full matrix signoff. Preserve preflight failures separately.

Run node scripts/bench/roster-response-analysis.cjs test-results-roster-response/report.json test-results-roster-response/summary.json. Require coverageComplete and passed, not just a successful final room. The checker requires every fighter/facing/size/seed/control cell and detects FIFO reversals. Inspect raw unrecoveredEdges, statuses and complete-checkpoint barrier convergence. Jump's first-state response and actual takeoff are separate. Inputs are native keyboard; app.render callback timing is not display scanout latency. Offline peers are neutral while all online seats probe concurrently. Main camera/HUD/audio, physical WAN and charged/ledge/combat routes require separate checks. [Measured results and limits](../plans/ONLINE-LOCAL-PARITY.md#ten-fighter-local-and-online-response-matrix--december-2-2026).


### Response-stall phase tracing and pacing resume

Use ETH_RESPONSE_TRACE=1 with ETH_RESPONSE_MODES=online, ETH_RESPONSE_SEATS=4, ETH_RESPONSE_SEEDS=84, ETH_RESPONSE_OFFSETS=4 and a new ETH_RESPONSE_OUT folder for a targeted Mr. Wrong route. Other preserved routes are seed83/offset4 and17/offset8. Restricted diagnostics are not the full response matrix. Keep old reports and worst samples. Run node scripts/bench/response-stall-analysis.test.cjs, then node scripts/bench/response-stall-analysis.cjs followed by one or more report paths for poll/prepare/render breakdowns. Clock denials after an input poll must not be labeled its cause. Native-keydown and completed Pixi callback timing do not include display scanout.

For the pacing-resume path, retain a buffered press/release through repeated denied renders, allow sampling at a sub-step interval, and require one prepare/send in that first allowed render without a second sample on the next sub-step frame. Pause/adoption/fallback must cancel the due attempt. Run the client suite/build, actual-main-scene2/4-client packet-delay, paired combat, delayed lifecycle and forced-stall gates. [Qualified change and remaining tails](../plans/ONLINE-LOCAL-PARITY.md#response-stall-tracing-and-paced-sampling--december-2-2026).


### Checkpoint and GPU preparation profiling

ETH_RESPONSE_TRACE=1 now separates RollbackMatch checkpoint time, engine createCheckpoint, replayed ticks, advance and submit inside preparation, and records actual WebGL source initialization. The normal roster fixture now prepares lineup textures through prepareFighterTextures; ETH_RESPONSE_PREUPLOAD=0 is an explicit cold-control experiment, not the current main-app path. Warmup source count/time is retained per view. Inspect GPU upload events inside the native-action window, not merely total render cost. Instrumentation uses Pixi8.19's private _initSource hook; revalidate it after renderer upgrades. No captured uploads is inconclusive unless the hook captured expected preparation uploads too.

After checkpoint-copy changes, run RollbackMatch tests, rebuild engine/server, and run the full workspace/build gate. Verify legacy-envelope fingerprint, nested held/controller/state detachment and map order. After GPU changes, verify selected-source/effect deduplication, pending Ready, rejected-upload retry and refresh after possible GC. In the main-scene fixture, fighter textureUploads must precede readyMarks and no new fighter upload should occur during measured match play. Preserve transport/convergence and visual continuity as separate outcomes; the current final4p transport pass still contains a150-unit visual failure. [Qualified costs and retained failure](../plans/ONLINE-LOCAL-PARITY.md#checkpoint-copies-and-pre-fight-gpu-uploads--december-2-2026).

### Authority retirement and remote presentation history

Run the client RemoteRecovery.authority.test.ts suite after rollback retention or catch-up changes. It uses the real adapter and simulation to reproduce matching authority retiring the next displayed fall source. Require detached reads, a24-tick bound, clearing at catch-up completion/reset, no new archival on mismatching authority, replay of pending pre-anchor commands, live local proximity priority and exact settled fingerprints. Retired presentation states must never become rollback checkpoints or input bases.

Repeat actual-main-scene2/4-client packet jitter and inspect adjacent source ticks at landing separately from transport success. The browser trace now captures recovery.lastAbort and presentationHistory counters per frame; correction analysis samples the same retained presentation states. Require cache reads before claiming a browser run exercised retirement. Zero cache reads with smooth landings validates an unaffected path only. Keep original failures, use pre-export workload status for resyncs, and separate tests overlapped with builds from isolated timing evidence. [Current fix and limits](../plans/ONLINE-LOCAL-PARITY.md#verified-presentation-history-at-authority-retirement--december-2-2026).

### Rejected-command retry backoff

CanonicalCommandRetry keeps three total identical-byte attempts and500ms expiry. Explicit too-future replies schedule50ms then150ms waits; the optional unanswered-edge50ms hedge shares those attempts. Test the acceptance-window boundary with fake timers, detached bytes, duplicate replies, terminal rejections, expiry and epoch cleanup. In the main-scene fixture, use ETH_FORCE_STALL_RETRY=1 and require a directly rejected native Attack edge to be accepted later with the same owner/tick/seq, not merely a positive retry count. Preserve failed trials and confirm canonical result-cache recovery. Rerun delayed lifecycle and2/4-client jitter/paired combat after changes; avoid overlapping builds for performance measurements. [Qualified fix and limits](../plans/ONLINE-LOCAL-PARITY.md#bounded-retry-backoff-after-authority-stalls--december-2-2026).

### Full roster response requalification

After substantive prediction, preparation, retention or retry changes, run node scripts/bench/roster-response.cjs with a new ETH_RESPONSE_OUT folder and no filters to collect all60 lineups. Leave ETH_RESPONSE_PREUPLOAD at its default enabled value for the current product path;0 is a cold-control experiment. Run the matrix alone for performance evidence. Then run node scripts/bench/roster-response-analysis.test.cjs and node scripts/bench/roster-response-analysis.cjs followed by the report path and a new summary path. Require1,360 samples,240 matched cells, zero omitted seeds/cells, no failed cases, no delivery reversals and exact convergence in all48 online rooms. Keep raw sample counts from wrapped lineups and retain every failure and worst response. Functional coverage is distinct from performance signoff. [Current qualification and remaining work](../plans/ONLINE-LOCAL-PARITY.md#current-code-ten-fighter-response-matrix--december-3-2026).

### Charged, defensive and ledge control trials

Use the private actual-main-scene fixture with ETH_MAIN_COMBAT=1, ETH_MAIN_CONTROL_REVIEW=1, ETH_MAIN_JITTER=1, ETH_PACKET_DELAY=1, ETH_MAIN_JITTER_SEED=83 and ETH_REMOTE_SMOOTH=1. Run node scripts/bench/canonical-main-scene.cjs with ETH_MAIN_SEATS=2 / ETH_MAIN_UPLINKS=80,20, then4 /20,80,20,20. Preserve report.json, control-workload-status.json and fresh control-seatN.json files from test-results-canonical-main-combat in a separate case folder before the next run overwrites them. A setup/export failure has no valid captured workload; never substitute old traces. The fixture has56 scenarios per room and uses synthetic analog/right-stick source data alongside native keyboard, not physical hardware.

Run node scripts/bench/canonical-control-analysis.test.cjs and node scripts/bench/canonical-control-presentation.test.cjs. Run node scripts/bench/canonical-control-presentation.cjs followed by the retained case folder. Require functional coverage, exact convergence and server receipts for mask and independent face/right-stick changes. Presentation output must keep allStatesVisible separate from policyPassed: a short guard omitted inside the180-unit safety boundary is recorded explicitly and cannot be silently counted as visible. Any unexplained missing state fails the policy check. Keep the complete charge/ledge traces and omitted cases.

After changing charge ownership, regenerate the checkpoint schema after building shared types, then rebuild/test the workspace. Verify legacy inputs, both origins, both facings, every smash axis, release with the other input held, no resumption, and restored fingerprints. Guard replay must require an accepted canonical relay plus actual recorded history; test same-turn matching authority, absent/expired history, current reactions, local proximity and lifecycle reset. Capture workload status before diagnostic export; compact sequential export remains intrusive, so retain post-export recoveries separately. Rerun paired combat and delayed lifecycle after presentation changes. [Qualified results and open limits](../plans/ONLINE-LOCAL-PARITY.md#charged-releases-defense-and-ledges-under-jitter--december-3-2026).

### Per-fighter defensive playback

GuardPlayback uses separate pose sources while positions and non-guard gameplay fields stay live. Run GuardPlayback, RemotePresentation, RemoteRecovery.authority and CanonicalClientPilot tests plus the client suite/build after changes. Preserve unrelated nearby actors, independent actor cursors, active-hitbox reach beyond center distance, newly discovered older contacts, lifecycle clear, duplicate/already-visible rejection, history limits and matching-authority retention. Per-actor exclusion from correction offsets must not reset another player's offset.

Repeat the56-case actual-main control trials in2/4 rooms and paired combat/lifecycle gates. Main traces include defense.active, defense.lastSkip and separate presentedTick/presentedPositionTick. For guard replay, require recorded pose age within24 ticks while position tick stays live. The offline visibility checker requires a target-specific proximity record; an unrelated nearby fighter is no longer a valid exception. Keep allStatesVisible separate from policyPassed. Analyze retained source files with canonical-control-presentation.cjs and retain failed setup/export attempts. Keep pre-export workload status separate from intrusive-export recoveries. [Current qualification and remaining contact fallbacks](../plans/ONLINE-LOCAL-PARITY.md#per-fighter-defensive-playback--december-3-2026).


### Broader sustained actual-scene combat

With engine/server builds and Chrome available, set ETH_MAIN_COMBAT=1, ETH_MAIN_SUSTAINED=1, ETH_MAIN_CONTROL_REVIEW=0, ETH_MAIN_JITTER=1, ETH_PACKET_DELAY=1, ETH_MAIN_SEATS=2/3/4, ETH_MAIN_JITTER_SEED to the case seed, ETH_MAIN_UPLINKS to a comma-separated per-seat list, and ETH_SUSTAINED_ROUNDS=2. Run node scripts/bench/canonical-main-scene.cjs. The normal twelve-jab fixture remains the default when sustained/control flags are absent. Preserve report.json, sustained-workload-status.json and sustained-seatN.json from test-results-canonical-main-combat/ before another run. The exact-edge gate checks original tick/sequence and the settled barrier checks complete-checkpoint convergence.

Run node --test scripts/bench/canonical-sustained-analysis.test.cjs, then run node scripts/bench/canonical-sustained-analysis.cjs followed by the paths of every sustained-seatN.json. The room gate now includes this same checker. Require full-payload effect matching, coherent paired states and no continuous-freeze pose violations in addition to the room gate. Count actual inputs during hitlag and per-actor/group overlap before claiming that coverage. Record early held Jump separately from fresh post-recovery Jump; a room pass does not qualify a missing buffer behavior. Workload status is sampled before chunked export; postExport is diagnostic overhead, not workload recovery. [Current results and outstanding coverage](../plans/ONLINE-LOCAL-PARITY.md#broader-sustained-combat-qualification--december-3-2026).


### Tick-armed hitlag keyboard checks

Use the sustained actual-main fixture above with ETH_HITLAG_INPUTS=1 and ETH_SUSTAINED_ROUNDS=1. First run two seats with ETH_MAIN_JITTER=0. Then set ETH_MAIN_JITTER=1, ETH_PACKET_DELAY=1, ETH_MAIN_JITTER_SEED=84 and test two seats/uplinks20,80, followed by four seats/uplinks80,20,20,20. Preserve each report and sustained trace before the next run. Normal benchmark runs should leave ETH_HITLAG_INPUTS unset. Triggered events are synthetic DOM keyboard events consumed by InputManager; physical hardware remains separate.

Run node --test scripts/bench/canonical-hitlag-input-analysis.test.cjs scripts/bench/canonical-sustained-analysis.test.cjs. The main fixture adds hitlagInputVerification before removing report input samples. Require positive-hitlag sampling and exact acceptance for down/up/down; a fired DOM event alone is insufficient. Zero-stage delayed-defender arms are explicitly unavailable coverage, whereas partial sequences fail. Inspect the existing contact, art, pair, recovery and complete-checkpoint gates as well. Extra sampling/export overhead prevents these traces from serving as statistical latency measurements. [Evidence and limits](../plans/ONLINE-LOCAL-PARITY.md#tick-armed-hitlag-inputs-and-recovery-priority--december-3-2026).


### Failed final roster gate and slower-seat extension

Preserve the December3 failed60-lineup report; a prompt predicted action or exact final fingerprint does not excuse an unaccepted original edge. Use ETH_RESPONSE_MODES=online, ETH_RESPONSE_SEATS=4, ETH_RESPONSE_SEEDS=84, ETH_RESPONSE_OFFSETS=0, ETH_RESPONSE_TRACE=1 and a new output folder for the recorded Abe Jump route. A successful targeted replay is not full requalification. Raw receipts identified tick583/seq583 arriving at597; do not re-date it or label terminal too-old replies as retry exhaustion. New tooOld/tooOldEdges metrics expose those terminal outcomes once per command, including hedges.

For missing slower four-player seat2 coverage, use a separate unfiltered online-only run with seats4 and seed86. Analyze its three lineups with the main run's existing local four-player baselines, seeds=[86], sizes=[4]. Require80 complete matched cells and all three convergences; retain the96 extra online observations separately. Reusing a baseline is not a repeated local trial. This extension passed while the main qualification remained failed. [Evidence and next policy experiment](../plans/ONLINE-LOCAL-PARITY.md#post-defense-roster-reliability-failure--december-3-2026).


### Private late-window comparison

Both roster-response.cjs and canonical-main-scene.cjs accept ETH_LATE_TICKS=12 or16 through late-window-probe.cjs. This is a private per-process authority hook, not an application setting or changed default. Run serially with fresh output folders and preserve baseline failures. Response comparison: online, seats4, offsets0, seeds84,86. Combat comparison: sustained mode, one round, seed84, packet delay enabled, seats2/uplinks20,80 and seats4/uplinks80,20,20,20. Require ordinary edge, contact, art, paired and convergence gates. Compare server event-publication age as well as response and replay cost. Global policy statistics include setup/export; select active phases for workload costs and never average phase percentiles.

For the controlled acceptance boundary, add ETH_HOLD_JUMP_AGE=14 only to a restricted roster-response run with online/seats4/seed84/offset0. The gate holds the first seat1 Jump and following packets in FIFO order until actual authority age14. Inspect recorded actualAge and original tick/sequence receipts. A12-tick negative-control failure is expected;16 should accept the same-aged original edge. This is a deliberate application-arrival fault, not proof of the original network cause. Disable the fault for ordinary matrix qualification. Run node --test scripts/bench/late-window-probe.test.cjs scripts/bench/jump-arrival-gate.test.cjs to verify reset, FIFO and unsupported-setting rejection. [Results and next clock/transport trace](../plans/ONLINE-LOCAL-PARITY.md#bounded-late-window-comparison--december-3-2026).


### Input-arrival and receipt-clock calibration traces

Use the restricted roster fixture with ETH_RESPONSE_ARRIVAL_TRACE=1, ETH_RESPONSE_TRACE=0, ETH_LATE_TICKS=12, online/seats4/offset0 and fresh output folders. Repeat seeds84/86 and cover17/83. ETH_RESPONSE_RECEIPT_CLOCK=0 disables calibration only in the private fixture for baseline reproduction; default1 enables the current canonical client behavior. Leave deliberate ETH_HOLD_JUMP_AGE faults unset during natural traces. The application entry's canonical pilot flag remains separately gated.

Run node --test scripts/bench/arrival-analysis.test.cjs, then node scripts/bench/arrival-analysis.cjs followed by report.json and an optional analysis.json path. The analyzer checks timestamp/identity correlation, not functional qualification: inspect functionalPass and lost fields separately. Match first sends with first receipts; never substitute an accepted hedge for a rejected original in diagnostics. serverTick on transport acknowledgements is logicalTick+1; compare server estimates with that domain and authority ages with receivedLogical. Cross-process wall time is same-machine diagnostic evidence with approximately one-tick logical uncertainty; calibration itself uses only client-local elapsed times.

Keep all commands, not only buttons: neutral expirations expose a margin problem that short button trials may miss. Separate clocked and startup/unclocked rejects. Preserve incomplete trials and raw failures. After clock changes, run engine/client/server regression suites and builds, two/four-client combat/paired/hitlag checks, then the full roster matrix and first-live-input gate. ObserveReceipt refines only unissued pacing; original packets must stay immutable. [Measured mechanism, rejected first candidate and final calibration](../plans/ONLINE-LOCAL-PARITY.md#arrival-clock-trace-and-bounded-receipt-calibration--december-3-2026).


### First-live input gate

Run node scripts/bench/startup-response.cjs alone after the full roster run. Set ETH_STARTUP_OUT to a new repository-local output directory; the runner refuses an existing directory, fixes the eight2/3/4-seat scenarios and retains each child log, exit result and raw report. It builds the separate startup-response.browser.ts entry and generates summary.json with startup-response-analysis.cjs. Configure SMASH_ENV_DIR to an empty directory for isolated verification as above. Chrome and the built server/engine are required, just as for roster-response.cjs. The wrapper returns nonzero if the gate fails.

Require all8 rooms/26 controls, every original press/release accepted by identical player/tick/sequence, visible action, no art or recovery regressions and exact convergence.75ms input is injected through DOM keyboard events on the first canonical rendered frame, before probe warm-up. Airborne Attack/Shield mean aerial attack/air dodge; already being airborne is insufficient Jump evidence. Check the retained double-jump resource frames. This is not a full-main entry, hardware, WAN or exhaustive per-fighter startup test. Response over50ms is flagged separately and needs investigation even when functional checks pass. Never re-date an issued edge or credit later convergence for a rejected input.

The December3 corrected run failed8 controls; the earlier matcher/filter instrumentation attempt is retained separately. The warm-control60-case matrix and slow-seat extension passed but did not close startup or worst-response gates. [Measured results and next action](../plans/ONLINE-LOCAL-PARITY.md#full-roster-rerun-and-first-live-input-gate--december-3-2026).


### Calibrated startup follow-up

CanonicalClientPilot now waits for a correlated ready-room probe before entering canonical mode. Keep the first-frame fixture's trigger explicit: it tests the first calibrated canonical frame, not a tap while negotiating or the full main-screen Go transition. Report the added handshake separately from key-to-response time. Retain the earlier failed startup capture, and review pre-canonical input during actual entry, pause/resume and reconnect before enabling the pilot.

After a startup pacing change, run the full client suite/build, all eight fresh startup rooms, the full 60-case roster run and seed 86 slow-seat extension serially. For a repeat of the earlier warm Jump outlier, use online/seats 4/seed 211/offset 0 with both ETH_RESPONSE_TRACE=1 and ETH_RESPONSE_ARRIVAL_TRACE=1, in new output folders. Inspect poll, preparation, clock, texture-upload, long-task and rendered-frame timing. A passing replay does not explain an untraced old stall. [Current results and remaining gate](../plans/ONLINE-LOCAL-PARITY.md#calibrated-startup-barrier-and-requalification--december-3-2026).


### Full-game negotiation inputs

Run node scripts/bench/canonical-negotiation.cjs serially with ETH_MAIN_SEATS=2 then 4, ETH_NEG_READY_DELAY=1, and a new ETH_NEGOTIATION_OUT repository-local directory for each. Set ETH_MAIN_COMBAT=0 and leave other combat-only fault flags unset. As with canonical-main-scene.cjs, build engine/server first and set SMASH_ENV_DIR to an empty directory. The private Vite transform enables the pilot only in the fixture; production stays unchanged. Existing output directories are rejected.

The fixture uses the actual main UI and renderer, selecting Stage 1 for 2p and Stage 2 for 4p. It injects 75 ms DOM keyboard taps 30 ms after checkpoint adoption, holds probes 350 ms and optionally the last peer's readiness 350 ms, exercises pause/resume, four same-page transport reconnects, and paused reconnect/resume, then holds a direction through reconnect and presses a fresh live Attack. Require 11/15 controls, exactly one accepted original press and release each, visible reactions, no paused-tap leakage, paused reconnect remaining paused, drained buffers, no recovery regressions and complete checkpoint convergence. Retain raw responses including handshake time; report post-canonical reaction separately. This is not hardware, refresh or WAN evidence.

NegotiationInputs buffers only unissued samples. Capture continues while the server readiness pause is set, but suspended/menu-paused input must be discarded at the next epoch boundary. Keep held frames, source metadata, releases and blur cancellation intact. Prime the input-path clock with the immutable final neutral prefill before activation; no new tick/seq may be allocated. Redundant copies of an ongoing physical hold must not delay new live edges, while completed taps retain their held frames. Overflow must suspend and request resync rather than silently drop an edge and continue. Retest the first-canonical gate, full roster matrix and slow-seat extension after sampling/pacing changes. The startup matcher must allow an explicit grounded JUMPSQUAT after an initially airborne catch-up frame, without treating a pre-existing airborne pose as a Jump. [Results, failed candidates and remaining release work](../plans/ONLINE-LOCAL-PARITY.md#full-game-negotiation-inputs--december-3-2026).

Fake transports must model both the clock probe and the neutral input receipt for every adoption, using a consistent server tick. Keep the neutral handshake packet separate from player-command assertions; it must reuse the registered prefill without allocating another slot.


### Canonical pilot Linux runtime gate

Use the [isolated Linux qualification recipe](CANONICAL-PILOT-LINUX.md) for the filtered source snapshot, frozen dependency build, browser prerequisites, serial timing runs, exact cross-OS comparison and result interpretation. This gate is separate from independent-machine WAN testing and controlled staging; no production default changes are implied.


For startup and reconnect capture changes, run the [startup/tap regression recipe](CANONICAL-PILOT-LINUX.md#startup-and-between-poll-tap-regression). It retains original command acceptance and response-time gates separately; keep any timing-only failure open even when delivery and convergence pass. [December 3 repair and retained failures](../plans/ONLINE-LOCAL-PARITY.md#linux-startup-and-short-tap-repair--december-3-2026).


Canonical input-timer changes also require the [polling lifecycle, between-poll pose and walk-off handoff checks](CANONICAL-PILOT-LINUX.md#input-polling-independent-of-rendering). Keep key-to-poll, poll-to-send and rendered-state response separate. [December 3 Linux results](../plans/ONLINE-LOCAL-PARITY.md#linux-input-polling-independent-of-rendering--december-3-2026).


Main-scene scheduling changes require the [canonical input-to-presentation checks](CANONICAL-PILOT-LINUX.md#canonical-input-to-presentation-checks). Measure actual draw submission separately from the presentation callback; keep uninstrumented 2p/4p response, reconnect and short-tap rooms alongside the trace. [December 3 results](../plans/ONLINE-LOCAL-PARITY.md#linux-input-to-presentation-repair--december-3-2026).
