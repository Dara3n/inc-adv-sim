# Experimental: cross-reset cost-bundle reuse

This is an opt-in *algorithmic* experiment. It does NOT change event timing or skip resets.

## Hypothesis

An upper Prestige Layer balance often changes, while its five purchased stats may remain
unchanged across separate reset calls. The existing RESET_SEED_HOIST=1 evaluates all five
stat costs once **per reset**, but repeats that work on the next reset.

The new generator tools/memoize-reset-stat-bundles.js emits
incremental-adventures/gniller-reset-seed-memo.js. It reuses the five stat costs
per row when all stat Decimal components and both cost-formula parameters match.
On a hit it still starts with the CURRENT upper balance and executes the original
five additions in the same order. A miss executes the original cost/plus sequence.
Unusual Decimal representations use the original path. WeakMap state is runtime-only.

## Controls

- RESET_SEED_MEMO=1 activates it, and is off by default.
- Requires RESET_SEED_HOIST=1, SKIP_PRESTIGE_UI=1, UI=0, MULTIBUY_OLD_COST=0.
- RESET_SEED_MEMO_PROFILE=1 prints resetSeedMemo {calls,hits,misses,fallbacks}.
- Neither mode alters the save through its counters; profile output is diagnostic.
- A modified cost function or reset expression rejects generation rather than guessing.

## Tests

Run tools/memoize-reset-stat-bundles.js after all existing generators, from
predecode.js through hoist-reset-seeds.js. Then:

    node --test tests/reset-stat-bundles.test.js
    HOURS=0.1 BUY_VARIANT=memo DIRECT_CONTEXT=1 node tools/compare-buyer-wave-traces.js
    HOURS=6 REPEATS=3 node tools/compare-reset-stat-bundles.js

The 6-hour A/B checks SHA-256 at 0, 0.1, 0.5, 1, 3 and 6 hours.
Tests cannot prove equality of all hidden globals. Differential tracing and a variety
of save files remain important. Never promote this optimization if hashes differ;
even if they match, do not claim a speedup without reproducible A/B timing.

## Research decision

If hits are rare or the candidate runs slower, reject it. If it is faster with
matching full-state hashes, the next step is a specialized whole-wave reset/buyer
kernel, avoiding repeated construction of transient Decimal objects and lookups.
