# Auto-buyer cost and branch specialization (×10,000 research)

## Background

The reference save performs approximately 141,840 individual purchased-stat
assignments in one simulated hour. The main generic buyer
(`a0_0x1ee8cf`) also checks the trial-17 "all stats" armory perk and the
purchase mode repeatedly while processing a batch of layers. Performance
work must preserve `a0_0x2c3c94(0x11)`'s **lazy initialization side effects**:
the first call can modify persistent options. It must not be evaluated
earlier merely to create a cached constant.

## Two new optional exactness candidates

**NO_PANEL=1** substitutes `a0_0x5e5080` with a no-op **after the game
initializes** and only with `UI=0`. That function builds large multiplier
and combat-log DOM strings. Its only other observed assignment changes an
unserialized UI-throttle timestamp. Local tests on the decoded, otherwise
unoptimized game source retained identical complete save SHA-256 after
30 minutes of simulated play; timings fluctuated between repetitions.
`tools/compare-no-panel.js` isolates the real benefit on the optimized
simulator. It is not enabled by default.

**BUYER_MEMO=1** uses the source transform
`tools/memoize-buyer-config.js` to generate `gniller-buyer-memo.js`.
It makes the first call to the buyer's trial-17 checker and purchase-mode
getter **lazy and per-invocation**, then reuses that result in the remaining
checks. The original source includes eight trial-17 calls and three
purchase-mode getter calls within `a0_0x1ee8cf`. The transform refuses
other game versions. Local decoded-source tests preserved full-save hashes
through 30 minutes, with mixed but promising timing improvements.
Recursive calls to the buyer get independent caches. A six-hour A/B on
the fully optimized engine is still required.

Neither mode changes `STEP=1000` nor skips purchases or resets. These are
exact-state candidates, not an implemented event batching system.

## Prestige stat-cost formula

In a six-minute reference-save trace, the function
`getPrestigePointsFromStatUpgrades` (cost `floor(x^2.5)`) received:

| Input statistic | Calls |
| --- | ---: |
| All calls | 285,671 |
| Zero sign | 142,315 |
| Positive sign | 143,356 |
| Distinct values (sign, layer, mag) | 1,367 |
| layer = 0 | 171,166 |
| layer = 1 | 29,488 |
| layer = 2 | 85,017 |

A value-keyed cache for positive inputs had **141,990 hits and 1,366
misses**. A WeakMap cache keyed by object identity had 105,023 hits and
38,333 misses. Both preserved the complete save hash locally; neither
provided a reliable speed improvement under alternating experiments.

This is strong evidence that the number of repeated computations is not
a sufficient predictor of elapsed CPU time. In particular, the underlying
Decimal `pow` has optimized high-layer paths.

For normalized *positive* layer-2 `Decimal` with `mag >= 16`, the cost
formula can use the exact-component identity:

```text
floor((10^(10^mag))^2.5)  ===  Decimal.fromComponents(1,2,mag+log10(2.5))
```

The published `FAST_COST_LAYER2=1` runtime transform applies this shortcut
to `getPrestigePointsFromStatUpgrades`; all other cases use the unmodified
cost routine (including the original comparison against zero). Local
differential testing returned **100,285 identical sign/layer/mag triples**
across typical and extreme inputs. A decoded-source benchmark for 12
minutes showed approximately 2.64 s reference vs 2.44 s optimized in
two alternating pairs with identical full-save hashes. This is
**preliminary**, not a proven sustained speedup on the user's hardware.

The library source and generated engine files remain unchanged. The
transform is version-guarded and OFF by default.

## Reproducing in the optimized simulator

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node tools/remove-prestige-ui.js incremental-adventures
node tools/memoize-buyer-config.js incremental-adventures
node tools/check-cost-layer2.js incremental-adventures
node --test tests/smoke.test.js

HOURS=6 REPEATS=2 node tools/compare-no-panel.js | tee benchmark-no-panel.log
HOURS=6 REPEATS=2 node tools/compare-buyer-memo.js | tee benchmark-buyer-memo.log
HOURS=6 REPEATS=2 node tools/compare-cost-layer2.js | tee benchmark-cost-layer2.log
```

All benchmark scripts require complete serialized SHA-256 equality, run
control and candidate in alternating order, and report both medians.

## Implication for ×10,000

Optimizing the current loop still executes every individual state
transition. Achieving another order of magnitude likely requires an
architecture that treats purchases and resets as *first-class events*:
a counter/queue of scheduled thresholds, direct computation of affected
layers, and verified fallbacks when conditions change. It must be
validated against the original transition at many intermediate
checkpoints and should initially be a separate experimental backend,
not a replacement for the exact simulator.


## Distribution of productive auto-buyer invocations

The `BUY_PROFILE_DISTRIBUTION=1` mode (requires `BUY_PROFILE=1`)
wraps the actual auto-buyer and observes persisted upgrade assignments made
by each **root** call, counting all recursive calls as part of their root.
No save-state fields are modified. `buyerDistribution` is emitted at each
`BENCH` checkpoint; `HASH=1` should remain identical to the unwrapped
engine. The diagnostic wrappers add overhead and must not be used for
performance benchmarks.

In the same reference save, over 30 minutes at `STEP=1000`:

| Metric | Value |
| --- | ---: |
| Root buyer invocations | 1,543 |
| Roots with at least one purchased-stat assignment | **1,290 (83.6%)** |
| Roots with no purchased-stat assignment | 253 (16.4%) |
| Longest contiguous run of roots with no purchased-stat assignment | **5** |
| Total purchased-stat assignments | 70,581 |
| Maximum assignments within a single root | 106 |

The histogram of purchased-stat assignments per root:

| Assignments | Number of root calls |
| --- | ---: |
| 0 | 253 |
| 1 | 22 |
| 2–4 | 32 |
| 5–9 | 77 |
| 10–19 | 110 |
| 20–49 | 344 |
| 50+ | **705** |

This shows that an event scheduler cannot skip most buyer invocations
without losing valid state transitions. Even an ideal fast path for all
no-buy invocations could only eliminate **16.4% of buyer calls** in this
period, before accounting for all other game work. The next frontier is
to optimize the *productive transition*—the 70,581 actual assignments—
rather than only the candidate checks.

To profile the productive/idle distribution, generate the normal
`gniller-buy-probe.js` and run the simulator with `BUY_PROFILE=1`,
`BUY_PROFILE_DISTRIBUTION=1`, `UI=0`, `HASH=1`. The output contains
`buyerDistribution` in addition to the basic purchase counters.


## Reusing old/new stat costs within an actual purchase (BUY_COST_HOIST=1)

A single successful buy in the dominant branch recomputes
`getPrestigePointsFromStatUpgrades(oldStat)` up to six times and
`getPrestigePointsFromStatUpgrades(targetStat)` up to three times.
The `x^2.5` cost function is pure. Within that portion of the function
both stat operands remain fixed until the final assignment.

`tools/hoist-buyer-costs.js` starts with
`gniller-buyer-memo.js` and generates `gniller-buyer-cost-hoist.js`.
It computes the old stat's cost once before its first use, then computes
the candidate new stat's cost once after preliminary purchase guards
have passed. It leaves the original buy/reset call order intact and
fails if the expected source structure or number of repeated expressions
changes. Set `BUY_COST_HOIST=1` to select this opt-in engine.

An alternating local benchmark of the **optimized simulator with all
other settings held constant** over six simulated hours found:

| Variant | Run 1 | Run 2 | Median |
| --- | ---: | ---: | ---: |
| `BUY_COST_HOIST=0` | 18.859 s | 18.839 s | **18.849 s** |
| `BUY_COST_HOIST=1` | 15.114 s | 16.984 s | **16.049 s** |

The *complete serialized state* SHA-256 matched
(`7e988f262ab57a...`) on all four runs. This is a **14.9% median time
reduction** in that specific local configuration, equivalent to
approximately ×1,146 → ×1,346 over six simulated hours. The measured
benefit on shorter two-hour runs has varied noticeably; the gain needs
reproduction on the user's actual CPU and other saves. Do not treat
it as a guaranteed performance improvement or as a solution to
×10,000 by itself.

The transform does not alter either of the source libraries or the
game source, and preserves the existing source-level memoization of
purchase configuration.

To reproduce this particular experiment, generate all game
transformations through `memoize-buyer-config.js`, then run
`node tools/hoist-buyer-costs.js incremental-adventures`.
The alternating benchmark is
`HOURS=6 REPEATS=2 node tools/compare-buyer-cost-hoist.js`.
It rejects any full-save hash mismatch.
