# Epoch-based Prestige denominator/scale cache-key elimination

**Status: synthetic differential/Node.js CI verified; private-save benchmark pending.**

## Motivation

The optimized engine already caches the denominator and scale computed
for each Prestige layer. But every layer evaluation still runs:

    String(a0_0x4f0515)+':'+String(a0_0x1ffbfd)
    String(a0_0x4f0515)+':'+String(a0_0xf14d60)+':'+String(a0_0x1ffbfd)

even when all three global modifiers have not been touched since
the preceding layer. These values are known game-global integer/null
counters, not per-layer Decimal objects. This work is repeated many
times on the **32,349 underlying Prestige calls** recorded in six hours.

## Algorithm

Add an unsaved integer `_prestigeModifierEpoch` initialized before the
first global modifier declaration. Instrument the **15 exact
assignment statements** across the three modifiers by incrementing
the epoch immediately after each original assignment. Source rewrite
rejects any other assignment pattern or an unknown game version.

Each existing cache now checks one integer:

    if (cache._modifierEpoch !== _prestigeModifierEpoch) {
        const key = /* original String(...) expression */;
        if (cache.key !== key) { /* original cache invalidation */ }
        cache._modifierEpoch = _prestigeModifierEpoch;
    }

The normal lookup and cache-value creation code is unchanged.
On unchanged epoch, no key construction, value comparison, or
Decimal stringification occurs. On changed epoch, the exact old
String keys and key-equality semantics are preserved. Redundant
assignments trigger harmless rechecks; they do not automatically
invalidate a result cache when the old key is unchanged.

This replaces per-layer modifier-key work with an O(1) integer
check. It assumes modifier writes occur only at the statically
verified assignment sites and their values are primitive. Unknown
game versions deliberately refuse to transform.

## Files and flags

- `tools/prestige-epoch-cache-keys.js` reads generated
  `gniller-reset-seed-hoist.js` and writes
  `gniller-prestige-epoch-keys.js` and
  `gniller-prestige-epoch-keys-profile.js`.
- `PRESTIGE_EPOCH_KEYS=1` enables the fast engine (off by default).
- `PRESTIGE_EPOCH_KEYS_PROFILE=1` selects a diagnostic-only source
  with unsaved counts for `denominator.reuse/refresh` and
  `scale.reuse/refresh`. Never time the instrumented build.
- Requires `UI=0`, `DENOM=1`, `SCALE=1`,
  `RESET_SEED_HOIST=1`, `SKIP_PRESTIGE_UI=1`,
  `MULTIBUY_OLD_COST=0`.

## Full-save exactness and timing

After regenerating the standard source chain through
`tools/hoist-reset-seeds.js`:

    node tools/prestige-epoch-cache-keys.js incremental-adventures
    node --test tests/prestige-epoch-cache-keys.test.js
    HOURS=0.1 BUY_VARIANT=epoch DIRECT_CONTEXT=1 node tools/compare-buyer-wave-traces.js
    HOURS=0.1 node tools/inspect-prestige-epoch-keys.js
    HOURS=6 REPEATS=5 node tools/compare-prestige-epoch-keys.js

The buyer-wave oracle checks each root auto-buyer event over 0.1h.
The six-hour A/B checks SHA-256 at 0, 0.1, 0.5, 1, 3 and 6h,
alternates execution order, and reports paired savings as well as
medians. Any SHA divergence immediately rejects the candidate.

Diagnostic `PRESTIGE_EPOCH_DIAGNOSTIC` reports how many String
keys and primitive `String` conversions the fast path avoided.
These counts are from an instrumented run, so they do not indicate
runtime speed independently.

## Research context

Both generic component-key and direct primitive-comparison cache-key
experiments may pay several property reads per layer. An isolated
microbenchmark favored a single revision check, but its results
cannot establish a whole-game speedup. The actual game and save
must pass the exact differential and timed A/B first.

The previous prefix-query PR #6 was hash-exact but did no work in
production because all 249 targeted 0.1h queries hit the existing
full-result cache. This epoch experiment targets actual loop work
on getter cache misses instead.
