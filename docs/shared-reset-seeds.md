# Structural experiment: share a Decimal seed across lower-layer resets

**Status: synthetic correctness verified, real save not yet benchmarked.**

## Hypothesis

With RESET_SEED_HOIST=1, the engine already computes the same seed
once per Prestige reset and then clones it with `new Decimal(seed)` for
every lower layer. These clones have identical numeric components.
If downstream code treats them as immutable values, we can allocate
**one fresh Decimal clone per reset** and share it across lower rows,
rather than allocating one clone per row.

## Implementation

- `tools/share-reset-seeds.js` reads generated `gniller-reset-seed-hoist.js`
  and builds `gniller-reset-seed-shared.js` and
  `gniller-reset-seed-shared-guard.js`.
- The only actual game arithmetic change in both reset routines is
  changing `row[0]=new Decimal(_prestigeResetSeed)` into a
  lazily created **one-per-reset** `new Decimal(_prestigeResetSeed)`
  copy, then assigning that copy to every affected lower row. This
  prevents aliasing the upper row if the original sum returns its input.
- Runtime `SHARE_RESET_SEED=1` selects the fast variant, disabled by default.
- `SHARE_RESET_SEED_GUARD=1` adds a diagnostic Proxy around each
  distinct seed object, reused among rows by WeakMap. It **throws**
  on `set`, `defineProperty`, `deleteProperty`, or `setPrototypeOf`
  to detect in-place mutations that would invalidate value sharing.
- The guard reports `sharedResetGuard` counters in BENCH output:
  `copiesReplaced`, `uniqueSharedSeeds`.
- This must not be used with `MULTIBUY_OLD_COST=1`; it requires
  `RESET_SEED_HOIST=1`, `SKIP_PRESTIGE_UI=1`, and `UI=0`.

## Exactness risks

Pointer identity is no longer unique for lower-row balances after
a reset. This is safe only when the game never relies on the distinct
identity or mutates a shared Decimal in place. The Proxy guard
detects direct and method-based component mutation but **cannot**
detect identity comparisons or all hidden external references.
Matching whole-save hashes after buyer events and hour checkpoints
offers additional evidence, not a proof for all game states.
Do not enable by default without full differential testing.

## Validation

The synthetic test `tests/shared-reset-seed.test.js` checks exact
serialized-state equality across two resets, verifies that shared
objects really reuse identity, confirms the guard detects mutation
and rejects changed source patterns. Independent JavaScript execution
of the same synthetic source produced identical serialized states,
8 clone sites over 2 reset events, reduced to 2 new Decimal objects
(6 allocations avoided), and the expected mutation
exception. Private game assets and save were not available.

From the repository root, after regenerating the standard source chain
through `tools/hoist-reset-seeds.js`:

    node tools/share-reset-seeds.js incremental-adventures
    node --test tests/shared-reset-seed.test.js
    HOURS=0.1 BUY_VARIANT=sharedguard DIRECT_CONTEXT=1 node tools/compare-buyer-wave-traces.js
    HOURS=0.1 BUY_VARIANT=shared DIRECT_CONTEXT=1 node tools/compare-buyer-wave-traces.js
    HOURS=6 REPEATS=3 VERIFY_GUARD=1 node tools/compare-shared-reset-seeds.js
    WAVES=10000 LAYERS=32,64,128 REPEATS=4 node tools/bench-reset-allocations.js incremental-adventures
    node tools/report-reset-structure.js incremental-adventures
    node tools/extract-transition-functions.js incremental-adventures /tmp/ia-transition-functions.js

The A/B script checks full-save SHA-256 at 0, 0.1, 0.5, 1, 3
and 6 hours, alternates baseline and fast variant, then separately
runs the guard variant for the full six hours against the same
hashes. The guard variant is **not** included in speed summaries.
Buyer-wave traces also verify state after every root automatic buyer
call, including recursive calls.

`tools/report-reset-structure.js` inspects only generated game
source and prints reset assignment shapes for the next whole-wave
kernel. It never reads a private save.

To prepare the **next architectural phase**, `extract-transition-functions.js`
creates a **local-only** file with the buyer, both reset routines, the
Prestige getter, and main event function. It contains third-party game
source but **not** `save.txt`; never commit it. The path is reported in
the command output.

The allocation microbenchmark uses the real local `break_eternity` module
but synthetic reset waves; it isolates per-row cloning and cannot measure
the whole-game speedup. If it is fast but the six-hour game A/B is not,
that demonstrates the reset cloning accounts for too little total time.

## Outcome gate

1. Any mutation exception or divergent hash rejects the change.
2. A small or noisy speed difference also rejects the change for
   production (leave default off).
3. If both exactness and repeated A/B timings support the candidate,
   keep it as an optional first step toward reducing per-wave
   allocations. It is not yet a full SoA backend.
