# Local development

## Prerequisites and first run

Use Node.js 24 and pnpm 11.20.0. Node.js 24.13.0 is the locally verified version. The [workspace manifest](../../pnpm-workspace.yaml) includes only `apps/*` and `packages/*`. Use the pnpm lockfile for installs and keep the separate `bonney/` project out of fighter workflows.

Run these commands from the repository root.

```sh
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm build
pnpm dev
```

The initial build produces compiled exports for workspace dependencies. Open [localhost:5173](http://localhost:5173). The client runs on **5173** and the Socket.IO server runs on **3001** by default. Both processes start under `pnpm dev`. For separate terminals, run `pnpm -F @smash/client dev` and `pnpm -F @smash/server dev`. The pnpm commands work on Windows and Unix. Prefer `pnpm dev` for routine development. The optional [justfile](../../justfile) uses Bash, `lsof`, and fixed ports 5173 and 3001. Its play, dev, and stop cleanup can terminate processes using those ports, and its clean recipe scans below the current directory. Use those recipes only in an isolated fighter checkout with dedicated ports and with Bonney excluded.

## Run with an empty environment directory

Vite and Vitest honor `SMASH_ENV_DIR`. Set it in the shell that starts builds, development, or tests. Use the following commands in PowerShell.

```powershell
$ethEnvDir = Join-Path ([System.IO.Path]::GetTempPath()) ("eth-env-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $ethEnvDir | Out-Null
$env:SMASH_ENV_DIR = $ethEnvDir
```

Use the following commands in a POSIX shell.

```sh
SMASH_ENV_DIR="$(mktemp -d)"
export SMASH_ENV_DIR
```

The game starts locally with defaults. [Vite configuration](../../apps/client/vite.config.ts) also supports `SMASH_BUILD_OUT_DIR` for an isolated client build and `SMASH_PUBLIC_DIR` for an alternate public asset directory. Use the default client output for the ordinary production server, which serves `apps/client/dist`.

## Asset development and troubleshooting

- AssetPack generates the articulated fallback atlas from `raw-assets/`. Set `SKIP_ASSETPACK=1` before build or development to use committed generated assets. Use `$env:SKIP_ASSETPACK = '1'` in PowerShell or `export SKIP_ASSETPACK=1` in a POSIX shell. Leave it unset when iterating on raw parts. See [replacing fallback fighter parts](../assets/REPLACING-FIGHTER-ART.md).
- `ERR_PNPM_IGNORED_BUILDS` calls for checking the pinned pnpm version and the workspace's `allowBuilds` entries. Review the named dependency before changing the allowlist. [Workspace configuration](../../pnpm-workspace.yaml)
- Unresolved workspace packages after install usually warrant rebuilding from the root. If only a compiled shared package is stale, build that package and restart the consuming process.
- If Home loads but an online room fails, check that both dev processes are running, verify the printed ports, and look for the WebSocket request in browser developer tools. Vite can choose a different port when 5173 is taken. For a custom backend port, set `PORT` for the server and `VITE_SERVER_URL` for Vite, then restart the affected processes.
- If a fighter appears as fallback geometry, remove diagnostic query parameters and inspect the selected fighter’s atlas requests. Use `?renderer=legacy` to compare the original roster with articulated fallback art. The `renderer=polygon` option disables articulated textures. See [full-body fighter art](../assets/FULL-BODY-FIGHTER-ART.md) for both runtime packs.

## Local frame timing

[LocalMatch](../../apps/client/src/local/LocalMatch.ts) advances in fixed 60 Hz steps. A browser may alternate 16.6 and 16.7 ms timestamps. At full speed, when elapsed time is within 0.25 ms of one frame and the accumulated time is near the one-step range, draw one step and carry the exact remainder. This includes a small negative remainder after rounding up. Never discard it or replace the wall clock with a frame counter. Other refresh rates, deliberate slow playback and genuine stalls use the normal accumulator. This adjustment is local to the match loop. The network clock and server input deadlines are independent.

## Impact effects and sound

The engine labels light, heavy, block and parry contacts before practice damage is suppressed. Keep the launch origin in `worldX` and `worldY` intact for Dojo distance measurements. Use `impactPoint` for body strikes, center shield effects on the guard, and let local throws follow the release pose. After editing shared event types, rebuild `@smash/shared`, regenerate the checkpoint schema with `node scripts/bench/generate-checkpoint-schema.cjs`, then rebuild `@smash/engine`. Run the [contact and audio checks](TESTING.md#combat-feedback-and-audio-levels).

[ImpactSpark](../../apps/client/src/renderer/effects/ImpactSpark.ts) samples ten ages and accepts corrected predictions. Keep predicted visuals silent. [SfxManager](../../apps/client/src/audio/SfxManager.ts) pools the confirmed cues. The existing hit variations handle light strikes. Rebuild the three contact cues and the finish sting with `node scripts/assets/contact-sounds.mjs` from the repo root after changing their [synthesis](../../scripts/assets/contact-sounds.mjs). Music uses the existing `volume` key in `smash:audio-prefs`. Effects start at that level on legacy saves and use `effectsVolume` independently thereafter. Mute applies to both.

## Final score and rematch

[MatchScore](../../packages/shared/src/MatchScore.ts) counts resolved contacts. Feed it each local simulation batch once or the server batch immediately before it is cleared, including when raw snapshots are suppressed. A hit credits the attacker. Blocks and parries credit the defender separately. Read remaining stocks from the final snapshot. Never add counts from interpolated frames, predicted sparks or reconnect copies.

A paused forfeit can end the match without advancing the tick. [InterpolationBuffer](../../apps/client/src/network/InterpolationBuffer.ts) replaces the latest match snapshot with that tick’s final result so the scoreboard can map totals to the final seats. Keep the playback clock and pending hits intact. Ignore older snapshots and other duplicates.

The server sends the totals with `game:over` and maintains a final snapshot without hit events for the existing 30-second rejoin window. `room:selectionState` carries the current votes during `RESULT`. Each `game:rematch` applies only to the sending socket’s seat. Unanimity starts a fresh artwork preparation for the same world variant and lineup before countdown. A dropped connection clears its vote. Leaving the room clears all votes. When fewer than two seats remain, the replay button leads to Online Play.

An ordinary KO carries the actual world-space blast crossing in `koVisual.x/y`, even when the same snapshot puts the fighter back at spawn. [KOPresentation](../../apps/client/src/renderer/fullbody/KOPresentation.ts) projects that point once, before the camera follows the survivors. Keep the copy on that trajectory and constrain only the numbered graphic to the monitor edge. The cue expires after 24 presentation ticks, independent of respawn and scoring. Reduced motion keeps the graphic still during its fade. Screen and Star KOs retain their own paths.

After changing a fighter’s victory drawings or roots, rebuild the [victory strips](../../scripts/assets/build-victory-strips.mjs) with `node scripts/assets/build-victory-strips.mjs` from the root. Keep the generated WebPs under `apps/client/public/menu-art/victories/`. The client requests only the winner’s strip at the final KO, uses one scale and origin for the entire clip, and falls back to the loaded atlas for the whole sequence if the strip misses the reveal. Reduced motion holds the last drawing. Run the [final KO checks](TESTING.md#final-ko-and-rematch).

The [clean-checkout record](../history/clean-checkout-verification.md) confirms the frozen install and default build on Windows. For portable browser smoke tests and the latest recorded test baseline, see [Testing](TESTING.md). For production runtime and host configuration, see [Deployment](DEPLOYMENT.md).
