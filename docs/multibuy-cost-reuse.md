# Reusing the old purchased-stat cost in multibuy threshold checks

## Why another duplicate cost remains

The guarded source transformation `BUY_COST_HOIST=1` already
calculates `getPrestigePointsFromStatUpgrades(oldStat)` once per
eligible stat-buy iteration, then reuses that object in the buyer.

However, the generic helper `getMultiBuyTarget(oldStat, mode)`
still calculates `getPrestigePointsFromStatUpgrades(oldStat)`
**again** when it verifies that the proposed target costs more
than the old purchased stat.

The additional source transform
`tools/reuse-multibuy-old-cost.js` starts from the fully optimized
`gniller-reset-seed-hoist.js` and generates
`gniller-multibuy-cost-reuse.js` with these changes:

1. Adds an optional third parameter `_knownOldCost` to
   `getMultiBuyTarget`.
2. Within that helper, uses the supplied cost in its final comparison;
   all other callers retain the original behavior.
3. Passes `_hoistOldCost` from the dominant single-buyer call site,
   preserving the existing price and multibuy target arithmetic.

No arithmetic is reordered by the new helper; it only reuses an
existing result of a pure cost function. All other multibuy modes
and callers use the original fallback.

The generator refuses game source versions that do not contain the
expected purchase, helper and source-call patterns. It is
**off by default** and does not replace the original game file.

## Measurements and limitations

A read-only local histogram of the reference save over **0.1 simulated
hours** found:

| Input to `getMultiBuyTarget` | Calls |
| --- | ---: |
| All calls | 20,375 |
| `mode=0` | **20,371 (99.98%)** |
| `mode=15` | 4 |
| Input `Decimal.layer=0` | 14,519 |
| Input `Decimal.layer=1` | 1,896 |
| Input `Decimal.layer=2` | 3,960 |

This is a frequency count, **not** a CPU profile or evidence that the
multibuy helper alone dominates elapsed time.

A separate fast path specialized to `mode=0` preserved the full
save hash at 0.1, 0.5 and 2 simulated hours on the local decoded game
engine, but produced noisy, sometimes slower timings. **That fast
path is not published**.

The more narrowly scoped old-cost handoff likewise preserved the
complete serialized save SHA-256 through 0.1, 0.5 and 2 simulated
hours in the local decoded-source experiment. At two hours,
both returned SHA-256
`1b52b26c339cd6c9921c3142891024919dca9a245b823f9ffbfd528328dca502`.
An additional **six-hour** local A/B pair on the same decoded
game fixture reproduced the identical **complete** save SHA-256
`7e988f262ab57a1643696ca69f985731fbfd67e0f919e76791414e98fdb69d7b`.
The corresponding wall times were **33.407 s** for the scratch
reference and **31.459 s** for the transformed scratch engine.
This is one comparison only, not a median, and not the fully
optimized production simulator. The additional benefit on the
user's hardware remains **unconfirmed**.

An alternative experiment replacing five purchased-stat zero writes
with a native `Array.fill` had equal gameplay results in short
trials but no consistent speed benefit; this is also not included.
Eliminating the four combat-log call expressions inside the buyer
kept the core-save hash (excluding combatLog) but did not give a
consistent time reduction, so it remains unpublished.

## Reproduction on user's hardware

After generating the game source chain through
`tools/hoist-reset-seeds.js`, run
`tools/reuse-multibuy-old-cost.js` once. The A/B tool
`tools/compare-multibuy-old-cost.js` executes the same original game
code in separate Node processes and compares the *full serialized
save-state SHA-256* at 0, 0.5, 1, 3 and 6 simulated hours.

```bash
node tools/reuse-multibuy-old-cost.js incremental-adventures
node --test tests/smoke.test.js

HOURS=6 REPEATS=2 node tools/compare-multibuy-old-cost.js

# Optional: after trusting/validating DIRECT_CONTEXT=1,
# independently compare the same change in the main V8 context.
DIRECT_CONTEXT=1 HOURS=6 REPEATS=2 \
  node tools/compare-multibuy-old-cost.js
```

The `MULTIBUY_PROFILE=1` diagnostic emits call counts and the
multibuy-mode/Decimal-layer histogram to BENCH records.
It adds instrumentation overhead; it is **not a speed benchmark**.

## Direction toward ×10,000

Repeated powers in multibuy checks account for avoidable work, but
saving one power per purchase cannot in itself produce an order of
magnitude acceleration. Continued research should prioritize an
entire buyer-wave transition kernel with a compact long-lived
`Decimal` component representation; small cost reuse transforms
are an optional improvement to the exact JS baseline.
