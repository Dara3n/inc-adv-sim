# ×10,000 research: CPU profile after buyer/Prestige optimizations

## Measurement

Profiled six simulated hours (`STEP=1000`) with Node.js 22, the
predecoded/hoisted game engine, cached prestige and ascension queries,
per-layer denominator and scaling tables, prestige stat-bonus reuse,
disabled headless UI work, lazy buyer configuration, and the new
buyer-cost/budget/prestige-key transforms.

The simulator finished with the same full serialized state hash
(`7e988f262ab57a...`) as the corresponding untransformed reference
on the same local game/save fixtures. The `--cpu-prof` instrumentation
increased measured wall time; do not use the profiler run for an
absolute acceleration claim.

Profile data: 20,402 V8 samples. Numbers below are **self samples**
attributed to individual functions (not inclusive CPU time):

| Function | Self samples |
| --- | ---: |
| `Decimal.mul` | 8.71% |
| Decimal factory `e` | 8.19% |
| Garbage collector | 7.29% |
| `getAvailablePrestigePoints` | 6.81% |
| Decimal coercion `i` | 5.99% |
| `Decimal.normalize` | 5.65% |
| `Decimal.add` | 4.18% |
| `Decimal.cmp` | 4.12% |
| `a0_0x1ee8cf` (auto-buyer) | 4.04% |
| `Decimal.pow10` | 3.41% |
| `getAvailableAscensionPoints` | 2.89% |
| `Decimal.pow` | 2.89% |
| `Decimal.fromNumber` | 2.44% |
| `prestige` | 2.44% |

Those figures depend on sampling, compilation and the specific save.
The names `e` and `i` refer to minified internal Decimal helpers,
not generic event or integer operations.

## Interpretation

The buyer's own JavaScript loop is no longer the sole dominant hot spot:
Decimal arithmetic, normalization, allocation, argument coercion and
garbage collection collectively account for a large fraction of work.
Even removing the entire *self time* of the auto-buyer (~4%) would not
yield a meaningful fraction of the remaining ×10 speedup.

Some previous experiments are instructive:

- Replacing the complete Decimal library's multiplication with a
  hand-specialized general fast path **slowed down the user's six-hour
  benchmark**, despite preserving state hashes.
- Value-keyed memoization of `floor(stat^2.5)` gave >99% cache hits on
  nonzero calls but did not consistently improve speed.
- Moving duplicate old/new stat costs out of a single **real buy
  transaction**, by contrast, yielded a measurable local improvement
  with byte-identical save state: it removes expensive redundant work
  without introducing a cache lookup or JS-to-native boundary.

These results indicate that we should **not** translate arbitrary
Decimal methods one at a time into Rust/Wasm. Boundary overhead and
floating-point normalization differences would outweigh small savings
and complicate validation.

## Architecture worth prototyping

A more promising path to ×10,000 is a *specialized transition kernel*
that combines many operations before returning to the generic engine:

1. Extract the trial-17 auto-purchase path and the relevant
   Prestige Layer reset path into a separately testable function.
2. Build a differential test harness that records the **complete
   before/after state** at each purchase-event boundary.
3. Represent input balances, purchased upgrades and costs in
   structure-of-arrays form (`sign[]`, `layer[]`, `mag[]`) to avoid
   creating many short-lived `Decimal` objects.
4. Calculate the complete wave of updated layers and possible resets
   inside the kernel, using the exact same order and the original
   floating-point conventions. Record edge cases requiring fallback.
5. Compare against original single-event transitions. Only after
   correctness and throughput are established, integrate the kernel
   as an optional state engine. A native/Wasm implementation would
   make sense **only at this coarse granularity**.
6. If exact arithmetic matching proves too costly, expose a separate
   approximate mode, monitor decision divergence at sub-hour
   checkpoints and revalidate final strategies on the exact engine.

**Unknowns:** transitions are highly stateful; how many ordinary layer
updates depend on the precise order of resets and on transient globals
must still be measured. A kernel that merely batches passive production
between purchases does not solve the workload (all 872 sampled event
transitions changed configuration in the earlier six-hour probe).

## Reproducing profiling

Generate the game source chain through
`tools/hoist-prestige-table-keys.js`, then use:

```bash
mkdir -p profiles
UI=0 SAVE=0 RENDER=0 STEP=1000 LITERALS=1 HOIST=1 \
DENOM=1 SCALE=1 BONUS_REUSE=1 SKIP_PRESTIGE_UI=1 \
CACHE_PRESTIGE=1 CACHE_ASCENSION=1 CACHE_ASCENSION_FAST=1 \
BUYER_MEMO=1 TABLE_KEYS_ONCE=1 NO_PANEL=1 FAST_MUL=0 \
node --cpu-prof --cpu-prof-dir=profiles \
simulator/ia-native-active.js incremental-adventures save.txt 6
node tools/profile-report.js profiles/*.cpuprofile
```

As a benchmark of throughput, **rerun without `--cpu-prof` and compare
multiple alternating repetitions**, because thermal/frequency/scheduler
noise is substantial across the observed local runs.
