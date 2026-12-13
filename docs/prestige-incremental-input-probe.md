# Incremental Prestige calculation: input-stability probe

This is an **algorithmic feasibility measurement**, not a performance optimization.
The existing source-transformation chain already reuses some layer-invariant
Prestige calculations. Before designing an incremental, prefix/suffix-aware
Prestige calculator, we need to know whether its inputs actually leave a
meaningful high-index suffix unchanged across expensive calls.

## New opt-in diagnostic

With `PRESTIGE_INPUT_PROFILE=1`, the simulator wraps the **underlying**
`getAvailablePrestigePoints` calculation. If `CACHE_PRESTIGE=1`, it wraps
`_originalPrestige`, so cache hits that skip the calculation are *not*
counted as expensive calls. The wrapper snapshots the serialized values
of **every prestige row** before delegating to the original routine.
It also records the call arguments, Prestige/Ascension fields and selected
cached multiplier globals. It modifies no saved state.

The final `BENCH` output gains a `prestigeInputProfile` object:

- `totalCalls`: underlying calls encountered; `sampledCalls` and
  `samplePairComparisons`: observations and comparisons included.
- `changedPrefix`, `changedContiguousNonPrefix`, `changedScattered`:
  shapes of changed rows in consecutive samples with the same layer count.
- `layerCountChanges`: observations where the number of layers changed.
- `totalUnchangedSuffixRows`: equal high-index row slots across samples,
  counting any global state changes.
- `totalReusableCandidateSuffixRows`: equal high-index row slots **only
  when sampled arguments, Ascension and selected modifier values also match**.
- `potentialSameParameterSuffixFraction`: the preceding candidate
  row count divided by all rows compared (diagnostic upper bound).
- `sameRowsAndParameters`: all row values and the sampled parameters
  match; this is not proof of side-effect-free replay.

IMPORTANT: The comparison does **not** capture every hidden runtime global
or every dependency of the Prestige function. Even perfectly matching
rows and sampled parameters do NOT establish that a cached partial result
could safely be reused. No caching is introduced by this probe. A future
implementation must first prove dependency completeness and preserve
the original function's side effects and evaluation order.

When `PRESTIGE_INPUT_PROFILE_EVERY>1`, two consecutive **samples** need
not be adjacent underlying calls. Interpret the measurements accordingly.

The profiler is intentionally expensive: it serializes rows and Ascension
values for up to `PRESTIGE_INPUT_PROFILE_MAX` sampled calls. Its wall time
is **not** a throughput benchmark. Defaults are 20,000 samples and every
call. Both knobs accept integer values 1–1,000,000.

## Reproduce on the real save

First generate game-source transforms through
`tools/hoist-reset-seeds.js`; the original game assets and savefile are
local, not published in the repository.

```bash
node --test tests/prestige-input-profiler.test.js
node --test tests/smoke.test.js

FLAGS=(UI=0 SAVE=0 RENDER=0 STEP=1000 LITERALS=1 HOIST=1
  DENOM=1 SCALE=1 BONUS_REUSE=1 SKIP_PRESTIGE_UI=1
  CACHE_PRESTIGE=1 CACHE_ASCENSION=1 CACHE_ASCENSION_FAST=1
  NO_PANEL=1 NO_STATS_PANEL=1 BUYER_MEMO=1 TABLE_KEYS_ONCE=1
  RESET_SEED_HOIST=1 MULTIBUY_OLD_COST=0 FAST_MUL=0
  DIRECT_CONTEXT=1 HASH=1)

env "${FLAGS[@]}" node simulator/ia-native-active.js \
  incremental-adventures save.txt 0.1 > baseline-prestige-input.log

env "${FLAGS[@]}" PRESTIGE_INPUT_PROFILE=1 \
  PRESTIGE_INPUT_PROFILE_MAX=20000 \
  node simulator/ia-native-active.js \
  incremental-adventures save.txt 0.1 > profiled-prestige-input.log

grep '^BENCH ' baseline-prestige-input.log | tail -1
grep '^BENCH ' profiled-prestige-input.log | tail -1
```

**Required invariant:** full `stateSHA256` in the final records must
match. If it does not, stop before interpreting the profile. It is also
useful to compare intermediate checkpoints during longer diagnostic runs.

## Decision rule

If the observed unchanged suffix fraction is low, partial Prestige
recomputation will add invalidation overhead without meaningfully reducing
work. Prefer implementing the eager, compact whole-wave buyer/reset kernel.

If the fraction is high, next audit every read of the original
`getAvailablePrestigePoints`, identify side effects, and attach explicit
version counters to its exact dependency graph. Only then prototype a
`getPrestigeSuffixResult(layer, version)` evaluator with a full
per-buyer-wave SHA-256 differential oracle.

No success claim or ×10,000 acceleration is implied by these statistics.
