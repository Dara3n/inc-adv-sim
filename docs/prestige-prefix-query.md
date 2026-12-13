# Prefix-limited Prestige point queries during resets

**Status: experimental; synthetic differential/CI passing, private-save A/B pending.**

## Finding

The original `getAvailablePrestigePoints()` loops from Prestige Layer 1
upward, computing every reachable layer. Two reset routines call it
and immediately discard all array entries except one:

- `prestige(layer)` reads `getAvailablePrestigePoints()[layer]`.
- `a0_0x2e6ede(layer)` reads `getAvailablePrestigePoints()[layer]`.

Those are the only two direct indexed getter calls observed in the
public copy of the game; the `gniller-reset-seed-hoist.js` generator
requires exactly these callsites and verifies that the three getter
scratch globals are not referenced outside the getter in the current
source version.

## Algorithm

Add optional `_prestigeTargetIndex` to the getter, and substitute
the upper loop bound with `targetIndex + 1`. All iterations through
the target still execute in **the original order with the original
Decimal operations**. The resulting array is still used at its target
index, exactly as before. No modifications are made to other callers.

The shortcut is allowed only with an existing Prestige array and a
safe nonnegative integer target. Otherwise the getter falls back to
its original full loop. The headless branch still performs its
original conditional `getAvailableAscensionPoints()` call.

## Important cache interaction

The existing `CACHE_PRESTIGE=1` wrapper originally accepted only the
first getter argument. Without a change it would discard the target
index, making this optimization inert. The simulator therefore
forwards the second argument and tracks which layer index the cached
result actually covers **only when `PRESTIGE_PREFIX_QUERY=1`**.
A complete cached result satisfies every single-layer query; a cached
prefix satisfies queries for smaller indices. Wider requests recompute
the recurrence. The reference cache key and object shape are unchanged.
With `PRESTIGE_CACHE_PROFILE=1`, BENCH emits cache hits and misses
without serializing cached values. `compare-prestige-prefix-query.js`
always reports those counters with its A/B runs.

## Safety

A complete-save SHA-256 match is required at every benchmark
checkpoint. `BUY_VARIANT=prefix` verifies a complete serialized save
after **every root automatic buyer call**, detecting early divergence.
The three original getter scratch globals are verified to have
no other static references in the generated source. This does not
prove absence of dynamic identity/reflection dependencies; keep the
candidate disabled by default until the user's real save matches.

Do not infer correctness from mathematical recurrence alone: the
getters have timing/Ascension side effects that remain active.

## All-in-one run from the project root

Use the branch `experiment/prestige-prefix-query-20261213`. The
private game source and save are never committed. Regenerate the
existing final chain through `tools/hoist-reset-seeds.js`, then:

    node tools/prestige-prefix-query.js incremental-adventures
    node --test tests/prestige-prefix-query.test.js
    HOURS=0.1 BUY_VARIANT=prefix DIRECT_CONTEXT=1 node tools/compare-buyer-wave-traces.js
    TEST_PRESTIGE_CACHE=0 HOURS=0.1 BUY_VARIANT=prefix DIRECT_CONTEXT=1 node tools/compare-buyer-wave-traces.js
    HOURS=0.1 node tools/inspect-prestige-prefix-queries.js
    TEST_PRESTIGE_CACHE=0 HOURS=0.1 REPEATS=2 node tools/compare-prestige-prefix-query.js
    HOURS=6 REPEATS=5 node tools/compare-prestige-prefix-query.js

The six-hour A/B checks SHA-256 at 0, 0.1, 0.5, 1, 3 and 6h,
alternates execution order, and reports paired savings as well as
medians and Prestige cache hits/misses. `TEST_PRESTIGE_CACHE=0` runs a
separate uncached A/B to isolate the getter algorithm from the cache. The separate 0.1h diagnostic
reports how many reset queries request one layer, how many such calls
miss the existing cache, and `exactPrestigeLoopIterations`: the **actual**
number of forward-loop iterations executed by the getter. The latter
counts all getter invocations, including unrelated calls, but directly
measures total iteration savings. Its `potentialUnusedHighRowsOnMiss`
is only an upper-bound estimate, because the full getter may terminate
early. Do not use the diagnostic's wall time for speed comparisons.

## Decision criterion

Reject on any hash mismatch. If median paired savings are noisy or
negative, leave the feature off and prioritize a complete specialized
Prestige layer evaluator or a SoA whole-buyer kernel. If the prefix
variant is reproducibly faster, integrate it only after additional
save-phase and cache-mode checks.
