# Late-stage buyer math kernel (experimental)

The user previously measured 6h in 8.470s (about 2550x) with the final
optimized engine, while attempts to cache Prestige suffixes and reset
bundles had negligible or negative benefit. The earlier inverse shortcut
was generated from an older source and its source-selector flag
excluded the later cost/budget/reset optimizations. This experiment
finally tests both numeric shortcuts *on top of the current final chain*.

## Scope

The generator `tools/build-buyer-math-kernel.js` reads
`gniller-reset-seed-hoist.js` and writes `gniller-buyer-math-kernel.js`.
It preserves all buyer decisions, event counts, reset writes, and existing
cost/budget hoists. It replaces only two exact function signatures:

- `getStatUpgradesFromPrestigePoints`: guarded layer-2 inverse
  (`power=0.4`), using `Decimal.fromComponents`.
- `getPrestigePointsFromStatUpgrades`: guarded layer-2 cost
  (`power=2.5`), using `Decimal.fromComponents`.

Both shortcuts require normalized positive layer-2 inputs with
`mag >= 16` and an exponent whose `sign/layer/mag` is exactly
`(1,0,0.4)` or `(1,0,2.5)`, respectively. All other inputs run
the original Decimal computation in precisely the original order.
The game source transformation is guarded by exact old source bodies
and refuses an unknown version.

Selection is explicit: `BUYER_MATH_KERNEL=1` chooses the new final
generated source. `BUYER_MATH_INVERSE=1` and `BUYER_MATH_COST=1`
control the two shortcuts. Enabling either without the kernel fails.
The enable bits are substituted as JavaScript boolean literals
before compilation. The original source is unchanged.

## Single run sequence (from project root)

The transformed game and save file are local and uncommitted.

    node tools/predecode.js incremental-adventures
    node tools/hoist-prestige.js incremental-adventures
    node tools/prestige-denominators.js incremental-adventures
    node tools/prestige-scales.js incremental-adventures
    node tools/prestige-bonus-reuse.js incremental-adventures
    node tools/remove-prestige-ui.js incremental-adventures
    node tools/memoize-buyer-config.js incremental-adventures
    node tools/hoist-buyer-costs.js incremental-adventures
    node tools/hoist-buyer-budget.js incremental-adventures
    node tools/hoist-prestige-table-keys.js incremental-adventures
    node tools/hoist-reset-seeds.js incremental-adventures
    node tools/build-buyer-math-kernel.js incremental-adventures
    node --test tests/late-buyer-math.test.js
    HOURS=6 REPEATS=2 node tools/compare-late-buyer-math.js

The five variants are original reference, generated kernel disabled,
inverse only, cost only, and both. All compare **full-save SHA-256**
at 0h, 0.1h, 0.5h, 1h, 3h and 6h. Each is a fresh Node process,
and the order reverses in alternating repetitions. Use
`HOURS=6 REPEATS=3` if any performance margin looks small.

## Exit criteria

Any mismatch rejects the candidate. Keep a variant only if the
median wall time is reproducibly lower than the original reference.
Earlier isolated arithmetic tests cannot establish the gain in the
optimized end-to-end engine. This is a safe small step toward a
specialized buyer transition kernel, **not yet** a vectorized or
batched reset wave. A full multi-row reset kernel needs the exact
source-level write/read order and fallback handling, which this
experiment deliberately leaves untouched.
