# Fighter identity and counterplay

**R3.1 · Updated after [R3.4](../plans/BALANCE-CPU-2026-12-18.md) · 18 December 2026** · [Game completion plan](../plans/GAME-COMPLETION.md#r3--finish-the-roster-and-gameplay) · [Original measurements](../assets/reviews/r31-fighter-identity-2026-12-18.json) · [Rerun the audit](TESTING.md#fighter-identity-and-counterplay)

Each fighter has a matchup lesson below. Their strongest differences come from **where an attack reaches, when it connects, and how the fighter gets back to stage**. Abe and Hoagie have distinct finishers. Zane and Velvet make different spacing decisions at identical movement stats. Nine fighters share the same forward-smash damage and sampled KO results. Keep the shared baseline and resolve the remaining timing discrepancies below before tuning damage or speed.

## How to read the measurements

- Fresh two-player simulation on The Neighborhood That Ate Itself. Input tick is **1**. A move with seven startup ticks can first connect on tick **8**. All samples ran in both directions. The script checks equality before retaining one copy. Two complete runs including local Fighter Select produced identical JSON.
- **Reach** here is horizontal starting separation in world units, center to center, against a standing All-Rounder. Each fresh trial starts at rest and pulses one input. We tested every integer from 0 through 110, including deliberate overlap. This includes initial movement, the actual body and close-contact checks. Different defenders, shields, crouches and running starts can change the answer.
- **Whiff** means the move missed. The gap after its last live hitbox and before idle measures unused ticks. Cancels, buffering, shield interaction and hitlag can change practical punish windows. Every listed retaliation was tested with All-Rounder. Other matchup advice is a drill to try.
- **KO sample** means the first tested starting percent that crossed a side or top boundary within 160 ticks. All such exits in this sample went sideways. We sampled 0–240% by tens, with neutral defense and no DI, mash or recovery. These are coarse comparisons. They do not establish exact thresholds, guaranteed combos or matchup balance.

## Ground game

The sweep covered **15,540 starts** across seven attacks, 111 distances, ten fighters and two facings. Columns give the maximum connecting distance. R3.4 closed three inside gaps without increasing the maximum. The two tilt columns show the live ticks and the number of ticks after the final hitbox before idle.

| Fighter | Jab | Forward tilt | Tilt live | After | Grab | F-smash | Neutral special | Side special |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All-Rounder | 45 | 54 | 8–10 | 14 | 44 | 61 | 29 | 53 |
| Abe Lincoln | 50 | 54 | 8–10 | 14 | 44 | 69 | 68 | 63 |
| Swift | 45 | 55 | 8–10 | 14 | 44 | 61 | 30 | 53 |
| Moonshine | 45 | 54 | 8–10 | 14 | 44 | 61 | 29 | 53 |
| “Hulk” Hoagie | 45 | 54 | 8–10 | 14 | 56 | 61 | 29 | 53 |
| Zane Corvo | 46 | 50 | 7–9 | 15 | 44 | 63 | 29 | 53 |
| The Velvet Reply | 47 | 59 | 10–12 | 12 | 44 | 64 | 29 | 53 |
| Mr. Wrong | 45 | 70 | 10–12 | 12 | 44 | 61 | 29 | 53 |
| Loopy | 45 | 54 | 8–10 | 14 | 44 | 61 | 29 | 53 |
| Mrs. Tasselbottom | 45 | 53 | 8–10 | 14 | 44 | 61 | 29 | 52 |

**Shared timings.** Jab was live on 4–5 and idle on 16. Forward smash was live on 16–18 and idle on 41. Neutral special hit on 9 only and returned to idle on 33. Side special was live on 11–13 and idle on 35. Down tilt reached 41 for all ten and returned to idle on 23. Moonshine's was live on 5–6, everyone else's on 6–7. Standing grab had one live tick, 8 for Hoagie and 7 for the rest. Every grab whiff returned to idle on 28.

**Reproduce a punish.** Start one unit outside the listed maximum. After the last live tick, hold toward for the indicated number of ticks, then tap toward + Attack. Test 0–7 movement ticks in order and stop at the first hit before idle. Zero means press both immediately. An ordinary missed tilt takes a return tilt on 18, and a missed grab on 15. Exceptions appear in the briefs. This tests a specific response, leaving other escape and punish options open.

## Movement and recovery

Run and air are speed caps. Body is standing damage capsule radius × height. Jump is the rise from a held jump. Double is the magnitude of the second jump's configured vertical speed. Up is measured rise from a fresh airborne up special 110 units outside the ledge and 120 below the floor, then holding inward. Distances are rounded to one decimal. Everyone entered helpless on tick 39 and reached ledge hang on both edges without a double jump or dodge. Hang is the first observed hang tick in **this setup**, not a recovery ranking.

| Fighter | Weight | Run | Air | Body | Jump | Double | Up | Hang |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| All-Rounder | 100 | 6.50 | 5.00 | 12 × 82 | 189.0 | 14 | 182.5 | 40 |
| Abe Lincoln | 118 | 5.80 | 4.20 | 15 × 98 | 162.4 | 13.3 | 173.5 | 40 |
| Swift | 75 | 6.80 | 5.80 | 11 × 78 | 211.4 | 14.5 | 192.3 | 41 |
| Moonshine | 87 | 6.65 | 5.40 | 12 × 82 | 199.9 | 14.25 | 187.3 | 40 |
| “Hulk” Hoagie | 109 | 6.10 | 4.60 | 12 × 82 | 175.3 | 13.65 | 284.1 | 54 |
| Zane Corvo | 100 | 6.50 | 5.00 | 12 × 82 | 189.0 | 14 | 182.5 | 40 |
| The Velvet Reply | 100 | 6.50 | 5.00 | 12 × 82 | 189.0 | 14 | 182.5 | 40 |
| Mr. Wrong | 93 | 6.75 | 5.10 | 12 × 82 | 189.0 | 14 | 182.5 | 40 |
| Loopy | 82 | 7.15 | 5.25 | 11 × 90 | 198.0 | 14.6 | 167.9 | 40 |
| Mrs. Tasselbottom | 128 | 5.25 | 3.90 | 17 × 76 | 101.0 | 11.5 | 157.7 | 42 |

## Finishing routes

Target starts at center or 90 units inside the edge. The attacker starts 32 units away and taps an uncharged forward smash or side special. For throws, grab on tick 1, throw on 14, reversing the setup for back throw to send the target outward. Incoming reverses roles for center smash. Each entry is the first sampled **side exit** in percent. A dash means none through 240%. Down throw produced no side or top exits for any fighter.

| Attacker | Center smash | Edge smash | Edge side special | Edge forward throw | Edge back throw | Incoming center smash |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All-Rounder | 100 | 70 | — | — | 210 | 100 |
| Abe Lincoln | 80 | 60 | 180 | — | 210 | 110 |
| Swift | 100 | 70 | — | — | 210 | 90 |
| Moonshine | 100 | 70 | — | — | 210 | 100 |
| “Hulk” Hoagie | 100 | 70 | — | 210 | 160 | 110 |
| Zane Corvo | 100 | 70 | — | — | 210 | 100 |
| The Velvet Reply | 100 | 70 | — | — | 220 | 100 |
| Mr. Wrong | 100 | 70 | — | — | 210 | 100 |
| Loopy | 100 | 70 | — | — | 210 | 90 |
| Mrs. Tasselbottom | 100 | 70 | — | — | 210 | 120 |

The [rear release correction](../plans/PAIRED-CONTACT-2026-12-18.md) changed the starting position of back throws. The edge column above uses the R3.4 retest. The original JSON retains the earlier sample.

**Why distinguish exits?** A passive All-Rounder fell below the stage at just 10% after the baseline edge smash. At 70% the same hit reached the side boundary. The JSON preserves the first stock loss of any kind separately from the first side or top exit. Use the latter for comparing power and test active recovery before making a player-facing KO promise.

## Ten matchup briefs

Each brief pairs a repeatable lesson with a response for the opponent. Distances, tick counts and KO samples use the setups above. Counts compare complete resolved move records with All-Rounder's 31. Differences include geometry changes, so counts alone cannot rate a fighter.

### All-Rounder

**Teach the distance between jab and tilt.** Start at 50. Jab misses by five units and forward tilt connects on tick 8. Move inside 45 for jab or threaten a grab inside 44. This is the reference for every comparison.

**Punish.** Stand at 55, wait through tick 10 and return a forward tilt. It lands on 18 before idle on 25. The forward smash covers 61 but gives the defender until tick 16 to avoid the strike.

**Recover and finish.** Use the 189-unit jump to hold a platform, preserve the double jump and practice the inward up-special route to hang on 40. Move a smash opportunity from center to the edge to see the side-exit sample drop from 100 to 70.

### Abe Lincoln

**Teach a heavy fighter's reach.** Six records differ across jab, forward smash, down air and the neutral, side and up specials. Start at 65. Forward smash and neutral special reach beyond the baseline smash. At 48 the jab covers a distance All-Rounder's jab misses. Side special deals 18.90 fresh damage against 11.34 in the reference setup.

**Punish.** Wait outside 68 for neutral special to pass its strike on tick 9. The former gap at 19 now connects. Change elevation to force a chase against Abe's slower run and taller body.

**Recover and finish.** The jump and up special rise less than baseline. Save the second jump to line up the ledge. Abe's forward smash connected from 69 and reached the side at 80 center or 60 near the edge, the earliest samples in the roster. Incoming center smash took 110.

### Swift

**Teach aerial positioning.** Seven records differ across jab, forward tilt, neutral, forward and up air, neutral special and up special. Use the fastest air speed and highest full jump to cross a platform, then retreat. Forward air starts hitting on 9 like the reference, with 9 base damage against 12. The advantage is movement.

**Punish.** Bait tilt from 56. One inward tick and a return tilt hit Swift on 19. Challenge the landing after commitment. At 75 weight, Swift lost a stock sideways to the reference center smash at 90.

**Recover and finish.** Use drift before committing to up special. Its 192.3 rise trades into helpless on 39. Use the shared forward smash for a read near the edge. The lighter aerial hits leave that 70% sample intact.

### Moonshine

**Teach early interception.** Four records differ. Dash attack first hits on 7 instead of 9, down tilt on 5 instead of 6, forward air on 7 instead of 9 and up air on 6 instead of 8. Run the same approach with All-Rounder to feel the two-tick difference on dash attack.

**Punish.** Make the early dash attack miss. Its live ticks end on 10 instead of 13 and both return to idle on 34. The same pattern appears on forward air, which ends contact on 10 and exits on 31 in open air. A missed standing tilt takes the baseline punish on 18.

**Recover and finish.** Higher jump and air speed let Moonshine approach the up-special route from farther away. Dash attack and both changed aerials trade some base damage for startup. Forward smash still has the 100/70 center and edge samples.

### “Hulk” Hoagie

**Teach the grab boundary.** Four records differ across standing grab, forward and back throws and up special. Start at 52. Hoagie catches a target All-Rounder would miss. The single grab tick comes one tick later. Turn the target toward the nearest edge with forward or back throw.

**Punish.** At 57, let tick 8 pass and move inward for one tick before forward tilt. It lands on 17. Both fighters regain idle on 28 after a grab whiff, so the published claim of longer grab recovery needs correction.

**Recover and finish.** Up special rises 284.1 against 182.5 and leaves a longer descent to cover. The tested route hangs on 54. Back throw reached the side at 160 and forward throw at 210. At lower damage use throws to gain position. A clean edge smash still exits at 70.

### Zane Corvo

**Teach first contact.** Seven records differ across all three jabs, forward tilt, forward and up smash and forward throw. At 49, Zane's forward tilt hits on 7 against All-Rounder's 8. At 52, only All-Rounder's tilt connects. Start inside 46 to use jab. Jab 1 returns to idle on 16 for both fighters.

**Punish.** Bait the short tilt at 51. An immediate return tilt after its last active tick hits on 17. Zane has 15 clear ticks after the whiff against the baseline's 14. His earlier contact demands a spacing commitment.

**Recover and finish.** All movement and recovery stats match All-Rounder. Forward throw has lower base knockback and growth. Look for the 63-unit smash after closing distance. It shares the 100/70 samples. Preserve the common movement stats.

### The Velvet Reply

**Teach spacing against Zane.** Eight records differ across the first two jabs, forward and up tilt, forward and up smash, forward air and back throw. Stand at 56. Velvet covers the gap on tick 10 while both Zane and All-Rounder miss. Forward air reaches six world units farther from its origin and becomes active on 11 against 9.

**Punish.** Start at 60. Hold inward for two ticks after the tilt, then attack. The resulting dash attack hits on 23 before idle on 25. Velvet's jab now connects even at a one-unit overlap.

**Recover and finish.** Jump, drift and up special match Zane and All-Rounder. Threaten the 64-unit forward smash. Back throw angles at 145° against 150° and reached the side at 220% against the baseline 210%. Keep the mobility baseline.

### Mr. Wrong

**Teach the longest poke.** Forward tilt is the one differing move. At 66 it connects on 10, beyond every other tilt. Use the 6.75 run speed to keep that gap. His jab and side special have ordinary reach.

**Punish.** At 71 no tested forward approach of 0–7 ticks followed by Attack hit before idle. Avoid chasing a distant miss. The tilt now connects throughout 21–25, so stepping inside the outer hitbox no longer avoids the move.

**Recover and finish.** Jump and up-special rise match baseline. Air speed is slightly higher. Move in to finish after controlling space. His forward smash only reaches 61, nine short of the tilt, and has the baseline 100/70 samples.

### Loopy

**Teach a running feint.** Loopy leads run speed at 7.15. Dash attack is the only differing move. Its base damage is 6 against 8 and growth is 58 against 70. Practice stopping outside a tilt and punishing a miss. Dash attack itself stays live on 9–13 just like All-Rounder's.

**Punish.** Let the dash pass and cover the recovery through tick 33. His narrow, tall body makes vertical positioning important. A tilt miss at 55 takes the baseline punish on 18, and incoming center smash reached the side at 90.

**Recover and finish.** Full jump beats baseline by nine units but up special rises 14.6 fewer. Preserve the strong double jump when chasing offstage. Return to the shared edge smash for the 70 sample.

### Mrs. Tasselbottom

**Teach holding space.** The heaviest fighter has one different record, down throw. It deals 11.34 fresh damage against 7.56 with higher base knockback and growth. Hold center, threaten a grab at 44 and use the throw for position. Incoming center smash reached the side at 120, the highest sample.

**Punish.** Make her chase a platform with the lowest run and air speed and a 101-unit jump. At 54 her tilt misses while All-Rounder's would connect. Return tilt hits on 18. Her standing body is the widest.

**Recover and finish.** Save height early. The shortest up-special rise still reached hang on 42 in the test. Forward smash keeps the shared 100/70 samples. Down throw caused a passive bottom loss at 160 but no direct side or top exit through 240.

## Findings to resolve

### What is shared by design

[Resolved move data](../../packages/engine/src/moves/index.ts) yielded 310 fighter and move combinations. Of the 279 comparisons against All-Rounder, **39 differ and 240 match**. Eleven move IDs match across everyone, including all three floor attacks, down smash, back air, down special, dash and pivot grab, pummel, up throw and ledge attack. The [character registry](../../packages/shared/src/constants/characters.ts) and [damage capsules](../../packages/engine/src/hitbox/index.ts) supply important differences outside those records.

Keep the movement shared by All-Rounder, Zane and Velvet. Their tilt distances and contact ticks present different decisions. The thinnest move differentiation is in Pack 03. Test whether players can identify the long tilt, running feint and down throw without names or tooltips before commissioning replacements. Prioritize Mrs. Tasselbottom's promised power and Loopy's overlap with Swift in side-swapped sets.

### Fighter Select

Local Chrome at 1280 × 720 showed ten distinct names in seat one of two-player local play. The [comparison table](../../apps/client/src/ui/FighterComparison.ts) matched all **30** weight, run and air values. All **10** startup labels matched the move definitions and observed first live tick minus one. All **10** reach labels overstate world hitbox extent by a factor of two.

| Forward tilt | Menu | Runtime extent | Last connecting start |
| --- | ---: | ---: | ---: |
| All-Rounder, Abe, Moonshine, Hoagie, Loopy | 80 | 40 | 54 |
| Mrs. Tasselbottom | 80 | 40 | 53 |
| Swift | 82 | 41 | 55 |
| Zane | 73 | 36.5 | 50 |
| Velvet | 91 | 45.5 | 59 |
| Mr. Wrong | 112 | 56 | 70 |

[SelectionShowcase](../../apps/client/src/ui/SelectionShowcase.ts) adds raw offset and radius while the runtime scales both by 0.5 for the tilt. Use the shared world transform at the fighter origin, retain half units and label the value **hitbox extent**. Update [showcase expectations](../../apps/client/e2e/r22-showcase.spec.ts) and verify relative meters. Starting separation includes motion and the target's shape. It varies even with the same hitbox.

Keep the roles. Tighten four [profile claims](../../apps/client/src/ui/selectionContent.ts) in the correction pass.

| Fighter | Problem | Suggested wording |
| --- | --- | --- |
| Moonshine | Lower launch power sounds universal. The tested smashes match baseline. | Light, with less damage on dash and aerial approaches |
| Hoagie | Longer grab recovery conflicts with idle on 28. | Slow movement and a later grab |
| Mr. Wrong | Plural tentacle strikes suggest broad reach bonuses. | Keep rivals at the tip of your forward tilt |
| Mrs. Tasselbottom | Weight and launch power obscures the specific throw bonus. | Heavyweight survival and a hard down throw |

### Timing and contact risks

1. **Resolve conflicting timing sources first.** [Move exit timers](../../packages/engine/src/fsm/states/utils.ts) key off the move ID. [Actual active hitboxes](../../packages/engine/src/simulation/GameEngine.ts) follow character startup and the hitbox array. Forward tilt always returns to idle on 25. Listed recovery for baseline, Zane, Velvet and Mr. Wrong is 12, 12, 16 and 21 ticks. Observed gaps are 14, 15, 12 and 12. Standing grab declares three active ticks and produces one. Neutral special declares zero and produces one. Agree on intended gameplay before changing any timings. Regression-test whiff, chain, charge, hitlag and first buffered action.
2. **CPU detection fixed locally in R3.4.** The [sensor](../../packages/engine/src/ai/sensors.ts) uses character-specific startup, charge time, the actual hitbox array and the FSM exit. Both facings of the 70 grounded comparisons returned zero false active-frame calls and zero missed recovery ticks.
3. **Inside coverage fixed locally in R3.4.** The [contact review](../plans/BALANCE-CPU-2026-12-18.md#close-contact) covers standing, running in both directions, crouch and shield with all ten targets. A grounded connector fills the gap on Abe's neutral special, Mr. Wrong's forward tilt and Velvet's first two jabs. Velvet's second jab has mirrored unit checks in addition to the first jab's sweep.

These measurements cover specific retaliation inputs and one recovery setup. See the [local full-match results](../plans/BALANCE-CPU-2026-12-18.md) for CPU matchups. Human play and release approval remain separate.
