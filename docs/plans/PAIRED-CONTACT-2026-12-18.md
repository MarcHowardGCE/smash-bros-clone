# R3.3 paired contact review

**18 December 2026 · Local verification** · [Completion plan](GAME-COMPLETION.md#r3--finish-the-roster-and-gameplay) · [Measurements](../assets/reviews/r33-paired-contact-2026-12-18.json) · [Run the checks](../guides/TESTING.md#paired-contact-review)

## Result

The final browser matrix passed **1,600 cases over 88,350 simulation ticks** with the ten shipped fighters and all four packed art sets. Stage 1, center deck, 0% and neutral defense after contact. Every holder met every opponent in each facing. The 800 throws include 720 non-mirror cases and 80 mirrors. The checks used real engine inputs after initial placement and inspected both Pixi sprites on every tick. The recordings and live browser suites sampled the matchups separately.

| Action | Cases passed | Observed result |
| --- | ---: | --- |
| Forward throw | 200 | Contact 10 ticks after the command |
| Back throw | 200 | Contact at +12, exit behind the holder |
| Up throw | 200 | Contact at +12 |
| Down throw | 200 | Contact at +14, no deck penetration |
| Pummel | 200 | Contact at +3, four victim drawings, hold restored, forward throw accepted |
| Footstool on ground | 200 | Both initial ticks registered, at least 23.82 units between crops six ticks after contact |
| Footstool in air | 200 | Both initial ticks registered, at least 75.16 units clear six ticks later |
| Interrupted back throw | 200 | A third fighter jabbed the holder one tick after the command. The victim escaped with no throw damage or stale grip |

Each completed throw had one event, an active holder drawing and the correct directional victim drawing. The grip lasted through the last windup tick. Both fighters released, moved on to valid actions and kept their artwork. Jump was pressed on the first observed idle tick for each free fighter. This checks return to play, without asserting that idle is the first possible buffered input.

## Findings and fixes

- **Back throws.** In all 200 baseline cases the launch velocity pointed backward, yet the victim recovered 1.91–18.80 units in front. The hit calculation used the rear hitbox while the launch and event used the old front grip. [GameEngine](../../packages/engine/src/simulation/GameEngine.ts) now uses the move's existing rear X for both on the strike tick and retains the victim's own Y. The release begins 50 units behind the holder and the tested victims were 71.21–88.10 units behind at the next jump. Damage, launch velocities, recovery and input timing are unchanged. The prior Dojo assertion that expected a positive front gap was replaced with rear-side checks on the simulation and artwork.
- **Held feet and pummels.** 322 throw windups exceeded the one-unit crop allowance. Mrs. Tasselbottom holding Velvet reached 31.27 units below the deck. A planted response also missed the authored grip rail in 28 pummel cases. [Contact calibration](../../apps/client/src/renderer/fullbody/contactPose.ts) now follows the torso from the high shoulder to the waist, including Velvet's diagonal recoil. [FullBodyPilot](../../apps/client/src/renderer/fullbody/FullBodyPilot.ts) preserves the planted correction on escape. Final maximum hand-to-rail error was below 0.001 units. The nearest opaque receiver pixel was within 1.11 units.
- **Release artwork.** 288 throws involving Zane or Velvet lacked a measurable pair of release sockets. At runtime the missing sockets now use the palm and near torso of the shipped drawings, respecting the displayed airborne pivot and any authored overrides. All 800 have measurable registration. The [renderer](../../apps/client/src/renderer/FighterRenderer.ts) bounds release artwork over the main platform. The baseline worst crop overrun was 37.12 units on Swift throwing Hoagie down. The final worst overrun was below 0.001. On 126 release ticks the floor stops the victim short of the vertical midpoint. The check requires exact horizontal alignment and the crop on the deck in those cases. Some two-handed up throws place the reference between open hands, so the holder pixel distance is reported separately.
- **Footstools.** The original three attackers began fading the correction on the first displayed tick in all 120 of their cases. Maximum initial error was 6.92 units on the ground and 4.94 in air. All packs now keep the first drawing in contact for both displayed ticks and blend out the last offset as the attacker leaves. No change to bounce or hitstun.

## Playback and regression coverage

Inspected the full pairing grids at hold, pummel, return, directional release and both footstool contacts. Each grid shows one facing per pair. The automated comparison covered the opposite facing as well. Reviewed 60 fps comparison recordings with 22 cuts and 1,168 frames per reel, including the back-throw transition around 1.55–1.82 seconds, the third-fighter interruption around 12 seconds and delayed back throws around 14.48–14.72 seconds. The corrected fighters remain on the release side through recovery. The delayed panels replay five ticks behind, repeat the pre-contact tick and catch up over the strike. Their event is delivered once.

An additional local edge sweep checked 1,200 back throws with every ordered pair facing inward at both edges, starting 20 and 80 units from the edge at 0%, 50% and 100%. The rear launch appeared outside the edge from the nearer start and over the deck from the farther start. All matched the holder's actual release X minus 50 units along its facing and retained the victim's floor height. No tested body crossed down through the deck during the release check. A legitimate launch off the side is still possible.

The final local browser passes covered 18 Dojo checks and five two-client tests. Mr. Wrong, Loopy, Mrs. Tasselbottom, Zane and Velvet each held a different opponent in both facings and performed a pummel and all four throws, giving 40 delayed sequences. Inputs were delayed 120 ms. Ordered snapshots used a repeating 40/110/65/150/80 ms schedule. All 80 client traces included the throw reaction. All 178 sampled back-throw reaction frames across 20 traces showed the victim behind the holder. The Dojo suite included four stepped 0% Pack 04 back throws. The old front-side assertion now checks gameplay and artwork on the rear side through recovery.

Engine build and client and server typechecks passed. The regression suites passed 1,321 engine, 935 server and 1,929 client tests. Existing skips covered one pre-change hitstun characterization, 13 ledge tests and three Windows-excluded static-serving tests.

## Scope and handoff

These are local regression results. The human review, independent-machine WAN testing and production deployment remain separate. A future rollout must ship the shared simulation change to both server and client together. R3.4 is the seeded, side-swapped full-stock balance and CPU pass. Include the changed back-throw spacing near the ledge and revisit the [R3.1 timing and reach findings](../guides/FIGHTER-IDENTITY.md#findings-to-resolve) before balance signoff.
