# Native-display and independent-machine WAN checks

This guide separates actual desktop rendering from headless/virtual-display measurements and from independent-machine networking. Production stays unchanged while the private canonical pilot is qualified.

## Native Windows display

Use the benchmark-only mode ETH_BENCH_GRAPHICS=native-display. It launches isolated headed Chrome with controlled device scale factor 1, verifies actual hardware WebGL2 and GPU compositing, and leaves default/headless/WSL launch modes unchanged. This mode is currently qualified on Windows, not native Linux.

Read active GPU/monitor metadata and derive the monitor work area from a headed Chrome probe with viewport:null. A Playwright-emulated viewport changes screen dimensions; those values are not physical desktop evidence. Mixed-DPI Windows APIs can also report virtualized dimensions. Record the actual monitor/work-area coordinates, browser version, GPU renderer and test scale factor.

ETH_NATIVE_DISPLAY_LAYOUT points to a JSON object containing scaleFactor:1, workArea:{left,top,width,height}, and one non-overlapping slot per client. Each slot has left,top,width,height; the sampled 1280x720 game viewport needs at least a 1300x810 outer window. Use observed coordinates for the current machine, not the dated operator's monitor layout. Setup rejects clipped, undersized, overlapping or shared client windows.

On the sampled mixed-DPI desktop, moving a window and sizing it in one command caused Windows to enlarge it by 150 percent. The corrected setup moves first, waits for the monitor transition, then sets the final size and verifies the actual bounds. A regression covers that sequence. Do not relax the geometry check to accept the enlarged overlapping result.

Before measured input, the harness writes display-ready.json in the run's output directory and waits for display-continue.json. Use the computer-use skill to find each returned test window by its exact ETH title, activate it, and refresh its state. Capture representative surfaces and verify every client is on the intended display. The continuation record contains the actual observed title, returned skyId and foregroundVerified:true for every client. It records an automated foreground review, not human gameplay approval. Repository writes must use the approved filesystem tool if the computer-use runtime cannot write there.

Prioritize this checkpoint: it expires after 180 seconds before measured input. Never fabricate returned window IDs or approve an unobserved surface. Never repeat foreground activation during measured actions. The helper verifies geometry/visibility again immediately after review and after the workload. A timer, screenshot or script-based render submission is not optical scanout or physical controller input evidence.

Keep scheduler/task/CPU tracing disabled for latency qualification, retain full-strength ordered jitter and the original input-identity/server-deadline rules, and require both visual gates and every terminal-hitlag sequence. Keep failed setup reports; after a pre-input review timeout, use fresh outputs and prove source identity before importing previously completed cases.

## Independent-machine WAN

**Blocked as of December 9, 2026:** the user reports no second machine is available. Same-host rooms, Docker/WSL, multiple browser contexts and injected delay do not satisfy this gate. No WAN pass or WAN-specific fix has been claimed.

When a second machine is available:

1. Select an isolated private test server and two independently operated computers on different internet connections. Record roles, coarse network conditions, browser/GPU/display configuration and the exact candidate source/build identity. Keep production unchanged.
2. Verify both clients and server actually run the candidate canonical pilot. An ordinary production room or the existing all-clients-on-one-host runners cannot certify this candidate's WAN behavior. A split-host runner or controlled remote session is required.
3. Capture each client's offline baseline, local input-to-draw interval, original command identities and acknowledgements, server receipts, corrections/recoveries, hit/contact payload versions and checkpoint convergence. Exercise both attack/defence roles, both facings, movement, jump/landing, charge/release, shields, grabs and throws. Expand to 3-4 independent clients when available.
4. Test sustained play, pause/resume, live and paused reconnect, loss/jitter and recovery. Preserve failed reports and keep the existing strict gates. Distinguish natural WAN delay from any added synthetic impairment.
5. Correlate events by epoch, player/owner, tick, sequence, revision and contact identity. Measure local intervals and round trips on one clock. Do not subtract performance.now/timeOrigin timestamps from different machines as if their clocks were synchronized; UTC labels alone do not provide a latency clock-sync protocol.
6. Complete physical-input/display and native-Linux real-display checks separately, then consider controlled staging. Record unsampled hardware, network routes and fighter/matchup coverage explicitly.

## Evidence and current status

The dated plan records measured results and remaining gates. Raw desktop probes, foreground-review metadata, geometry checks, immutable failed reports, candidate reports, source manifests and operator scripts are retained under test-results-real-display-2026-12-09. The WAN availability record is independent of local display results.

The [Windows qualification](../plans/ONLINE-LOCAL-PARITY.md#windows-display-qualification) covers the retained December 9 runs. The [completion checklist](../plans/GAME-COMPLETION.md#r5--qualify-online-play-and-operations) keeps the independent-machine and physical-input checks open.
