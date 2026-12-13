# Experimental: per-stat old-cost cache inside the automatic buyer

**Status: not benchmarked on the user's private save.** This is an opt-in
algorithmic change that reuses the old stat's cost between separate buyer
decisions, rather than between resets.

## Why this differs from the rejected reset cache

The preceding reset-bundle experiment recorded 247 calls and **0 hits**
in the user's six-minute simulation, and made the six-hour benchmark
1.18% slower (8.470s versus 8.570s). It should remain disabled.
The new cache is keyed by the actual Prestige row and stat index, and
only operates at the buyer's existing `_hoistOldCost` calculation.
Potential reuse occurs when the same purchased stat is consulted again
before changing, even if other layers or stats are reset.

## Algorithm

- Guard the pure `getPrestigePointsFromStatUpgrades` function signature
  and the exact buyer old-cost expression during code generation.
- Keep a `WeakMap<row, slots>` of last prices for each stat index.
- Reuse only if the Decimal sign/layer/mag of the stat, the exponent,
  and the comparison zero are exactly equal to their snapshots.
- Always call the original cost function for zero, negative and layer-0
  inputs: they are cheap and a map lookup could cost more than recomputing.
- Unexpected inputs also use the original function.
- Keep the rest of the buyer and resets unchanged, including call order.
- Counters (calls/hits/misses/cheap/fallbacks) are in unsaved globals.

Source transform: tools/cache-buyer-stat-costs.js.
Generated source: incremental-adventures/gniller-buyer-stat-cache.js.
Feature: BUYER_STAT_CACHE=1; off by default. Requires
RESET_SEED_HOIST=1, SKIP_PRESTIGE_UI=1, UI=0, MULTIBUY_OLD_COST=0.
Optional counter output: BUYER_STAT_CACHE_PROFILE=1.

## Validation

Unit tests in tests/buyer-stat-cost-cache.test.js check the generator
and all seen value mutations; they do not depend on the private game.
An independent synthetic transform/execute comparison matched all
seven outputs, with two cache hits, four misses and one cheap bypass.

For the real game, regenerate all upstream files through
tools/hoist-reset-seeds.js and then run:

    node tools/cache-buyer-stat-costs.js incremental-adventures
    node --test tests/buyer-stat-cost-cache.test.js
    HOURS=0.1 BUY_VARIANT=statcache DIRECT_CONTEXT=1 node tools/compare-buyer-wave-traces.js
    HOURS=6 REPEATS=3 node tools/compare-buyer-stat-cache.js

The buyer-wave oracle checks each root auto-buyer saved state. The
6-hour A/B checks SHA-256 at 0, 0.1, 0.5, 1, 3 and 6 hours.

## Decision

Reject on any hash mismatch. If median wall time is not consistently
better than the reference across repetitions, leave disabled.
Do not infer acceleration from cache hit rate alone: an earlier
generic value-cache also had extremely high hit rates with no
reproducible runtime improvement.

The saved-state hash does not prove the absence of differences in
unserialized runtime globals. The source guards are version-specific.
