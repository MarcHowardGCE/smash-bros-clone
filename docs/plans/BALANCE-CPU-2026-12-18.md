# R3.4 full-stock balance and CPU review

**18 December 2026 · Local only** · [Completion plan](GAME-COMPLETION.md#r3--finish-the-roster-and-gameplay) · [Run the matrix](../guides/TESTING.md#full-stock-cpu-review) · [Results by pair, world and difficulty](../assets/reviews/r34-full-stock-2026-12-18.json)

## Outcome

All **3,300 three-stock matches** reached a result. No stock ended untouched and no match went 600 ticks without damage or a stock change. The two final runs agreed on every match row after excluding the additional release counters. They simulate one set of seeds twice, so the repeat does not double the sample size. Production is unchanged. The server and client must ship the same engine revision together.

- 45 pairs × 2 seat orders × 10 worlds × 3 equal difficulty tiers = **2,700 duels**. Each fighter played 540 times. Seat one won 1,296 games (48%) and seat two won 1,404 (52%). Seat includes spawn, processing order and a fixed random stream within each swap. This experiment cannot attribute the difference to one of those factors.
- **60 free-for-alls** used one three-player and one four-player lineup per world per difficulty. Mean duration was 145.83 and 152.58 seconds respectively. These sampled lineups do not exhaust team combinations.
- **540 difficulty comparisons** kept the world and seat seeds fixed within each four-game group. Each pair swapped both the difficulty assignments and the fighters. Medium beat Easy 163–17, Hard beat Easy 174–6 and Hard beat Medium 116–64. Each comparison sampled one rotating world per pair.
- The [local CPU controller](../../apps/client/src/local/AIPlayerController.ts) polled the real engine at 60 simulation ticks per second with no human target bias. Every game started from normal spawns. Elapsed seconds below refer to simulation time. There was no network or display timing test.

## Equal-difficulty duels

| Measure | Before | After |
| --- | ---: | ---: |
| Completed games | 2,700 | 2,700 |
| Mean match seconds | 81.77 | 111.68 |
| Lost stocks | 12,658 | 13,127 |
| Stocks lost without taking damage | 811 | 0 |
| Successful returns from offstage | 31.30% | 58.49% |
| Mean seconds per lost stock | 28.89 | 38.90 |
| Mean damage percent at KO | 134.87 | 164.38 |
| Mean damage per opening | 5.23 | 5.38 |
| Longest gap between damage or stock changes | 410 ticks | 301 ticks |

| Difficulty | Duels | Mean match seconds | Mean KO % | Recovery % | Longest gap in ticks |
| --- | ---: | ---: | ---: | ---: | ---: |
| Easy | 900 | 98.89 | 138.70 | 50.76 | 287 |
| Medium | 900 | 115.51 | 172.37 | 60.07 | 301 |
| Hard | 900 | 120.65 | 181.67 | 62.77 | 300 |

An untouched stock has no damaging hit recorded during that life. This narrow self-destruct measure misses falls after earlier damage. A recovery attempt starts airborne beyond the original offstage sensor bounds (40 units horizontally or 60 below the deck), ends at grounding, ledge or loss, and excludes unfinished attempts. A stock interval excludes the 120-tick respawn wait and surviving stocks. KO percent uses the last pre-loss snapshot. An opening groups damage by the same attacker against a victim until a tick clear of both hitlag and hitstun or a different attacker connects. Blocks and parries do not count. This is a pressure measure, not a true combo count.

The longest interval followed a KO at tick 4,701 in match 1172 (Medium, World 4). Both fighters waited to respawn, approached and waited out invincibility. Swift hit All-Rounder on 5,002. No world averaged outside 108.95–115.39 seconds. Mean duel duration rose by 29.91 seconds as fighters survived more often. Review pacing with human players.

## Confirmed issues and fixes

1. **Loss of target.** In baseline matches 13 and 17 the surviving CPU lost its inputs while the opponent respawned. Mr. Wrong fell past the left edge at tick 3,295 and All-Rounder past the right at 3,094 with jumps available. Of the 811 untouched duel losses, 306 followed an opposing stock loss within 120 ticks. The [decision loop](../../packages/engine/src/ai/botAI.ts) now handles recovery and ledges with no active target. It steers during ascent before spending up special. The controller emits real release edges on returning to safety.
2. **Unsafe aerial pursuit.** The first correction left six untouched duel losses. In matches 1255 and 1463 a platform approach committed to down air with outward momentum. The CPU now brakes before committing to an aerial near the edge. In a later three-player replay (2730, World 6), Mrs. Tasselbottom repeatedly landed back on a platform when the CPU released Down on the first airborne tick. She accelerated off the right edge and lost an untouched stock on tick 6,496. The CPU now continues Down through the contact while steering. The 60 free-for-alls went from 41 untouched stocks to zero.
3. **Attack choice.** The old duel sample never initiated a back throw or forward tilt. A victim placed in front made the holder chase forward. The bot now releases direction before a throw, chooses the nearby edge within 120 units, and checks actual tilt reach when a jab falls short. The final duel set started 39,498 forward tilts and 4,485 back throws. All 4,448 connecting back throws in those games put the event and victim 50 units behind the holder. Of those, 1,811 began outside the deck. Including the difficulty comparisons brings the checked total to 5,432 releases.
4. **False punish windows.** The [sensors](../../packages/engine/src/ai/sensors.ts) now use character startup, charge, the live hitbox array and the actual move exit. All 70 grounded move comparisons in both facings had zero active ticks flagged as recovery and zero missed recovery ticks. The existing conflict between authored recovery values and the FSM is a separate design decision. No move duration, damage, knockback, stat, reaction-delay preset or execution-error budget changed.

## Close contact

Across ten defenders, two facings, five responses and 91 starting distances per attack, the [inside sweep](../../scripts/bench/fighter-identity.cjs) tested 27,300 starts. It counted a miss only if the grounded target stayed between the origin and strike center, within vertical reach throughout the active ticks, without damage or shield contact. The 688 misses included 336 Abe neutral-special starts, 254 Mr. Wrong forward tilts and 98 Velvet jabs. Of these, 56 were inward runs against Abe. Outward runs had no flagged misses.

The [collision check](../../packages/engine/src/hitbox/index.ts) now joins the existing base and tip at a narrow radius for those grounded attacks and Velvet's matching second jab. Both jabs have mirrored unit tests. The sweep of the three original moves returned **zero** gaps and the same furthest connecting start in all 300 groups within the 0–90 scan. Among all trials there were 732 additional contacts, including crossings that spent only part of the strike inside. A first implementation added hitbox metadata that broke Velvet checkpoint restoration. The final version derives the rule from move and fighter IDs, preserving the wire format. The [fighter guide](../guides/FIGHTER-IDENTITY.md) also includes the retested R3.3 rear throw thresholds.

## Fighter results

| Fighter | Wins / 540 | Win % | Seconds per stock | KO % | Damage per opening | Recovery % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All-Rounder | 276 | 51.11 | 39.66 | 166.29 | 5.51 | 58.74 |
| Abe | 148 | 27.41 | 34.6 | 152.47 | 5.29 | 48.03 |
| Swift | 193 | 35.74 | 42.04 | 174.37 | 4.65 | 65.77 |
| Moonshine | 377 | 69.81 | 42.19 | 173.24 | 5.46 | 63.61 |
| Hoagie | 419 | 77.59 | 42.79 | 184.34 | 5.62 | 65.52 |
| Zane | 200 | 37.04 | 38.88 | 166.25 | 5.43 | 58.11 |
| Velvet | 280 | 51.85 | 39.86 | 168.72 | 5.5 | 59.02 |
| Mr. Wrong | 411 | 76.11 | 40.73 | 167.47 | 5.5 | 61.67 |
| Loopy | 243 | 45 | 37.93 | 157.65 | 5.45 | 58.14 |
| Mrs. T. | 153 | 28.33 | 32.56 | 140.83 | 5.51 | 37.56 |

### Matchup wins

Each row shows wins against the column fighter in 60 equal-difficulty games. The two seat orders received the same pair of seat seeds. The 540 mixed-difficulty games are excluded.

| Fighter | All-Rounder | Abe | Swift | Moonshine | Hoagie | Zane | Velvet | Mr. Wrong | Loopy | Mrs. T. |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All-Rounder | — | 38 | 38 | 21 | 17 | 36 | 32 | 16 | 36 | 42 |
| Abe | 22 | — | 27 | 5 | 5 | 24 | 16 | 5 | 20 | 24 |
| Swift | 22 | 33 | — | 14 | 5 | 22 | 21 | 12 | 30 | 34 |
| Moonshine | 39 | 55 | 46 | — | 29 | 47 | 41 | 26 | 42 | 52 |
| Hoagie | 43 | 55 | 55 | 31 | — | 55 | 51 | 31 | 46 | 52 |
| Zane | 24 | 36 | 38 | 13 | 5 | — | 19 | 8 | 23 | 34 |
| Velvet | 28 | 44 | 39 | 19 | 9 | 41 | — | 17 | 30 | 53 |
| Mr. Wrong | 44 | 55 | 48 | 34 | 29 | 52 | 43 | — | 50 | 56 |
| Loopy | 24 | 40 | 30 | 18 | 14 | 37 | 30 | 10 | — | 40 |
| Mrs. T. | 18 | 36 | 26 | 8 | 8 | 26 | 7 | 4 | 20 | — |

### Balance decisions

Prioritize Mr. Wrong against Mrs. Tasselbottom (56–4), then Abe against Moonshine, Hoagie and Mr. Wrong (5–55 each). Mr. Wrong landed 606 forward tilts to Mrs. Tasselbottom's 227. She returned from about 39% of offstage attempts in that pairing against his 60%. Compare Hoagie against Mr. Wrong (31–29) to separate survival from reach. Compare Velvet against Zane (41–19) with identical movement stats. Each pairing already has a full side-swapped rerun.

The bots still favor jabs (72.44% of move starts, down from 76.46%). They never initiated smash attacks or vertical throws in the equal-difficulty duels. Bottom exits accounted for 12,812 of 13,127 lost stocks. These choices underuse Abe's smash and Mrs. Tasselbottom's down throw, and favor fighters with strong horizontal pressure and recovery. No stat adjustment is justified from this sample alone.

## Regression and handoff

The strict pursuit audit passed 900 placements, 126 extended trials, 1,260 challenges and 270 duel samples. The 10 local Chrome tests covered pursuit, CPU opponents and free-for-all targeting. The paired-contact harness repeated all 1,600 cases over 88,350 ticks with zero failures. Shared and engine builds and engine, server and client typechecks passed. The suites passed 35 shared, 1,337 engine, 935 server and 1,931 client tests, including the 19 checkpoint cases. One engine and 16 server tests were skipped by the existing configuration.

**Next automated pass is R3.5** for camera, worlds and training. Keep the human balance pass open. For each of the 45 pairs, record the players' experience, controllers, world, side assignments, stock margin, decisive moves and a replay tick for repeatable problems. Swap sides, test an answer to the move and replay the nearest counter matchup before tuning. Also revisit the remaining [timing and selection findings](../guides/FIGHTER-IDENTITY.md#findings-to-resolve).
