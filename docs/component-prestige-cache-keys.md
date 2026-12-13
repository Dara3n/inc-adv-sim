# Experiment: component-aware keys for cached Prestige denominator/scale

**Status: synthetic differential only; real-save benchmark pending.**

## Hypothesis

On every evaluated Prestige layer, two existing output caches build
string keys based on global ascension modifiers:

    String(a0_0x4f0515)+':'+String(a0_0x1ffbfd)
    String(a0_0x4f0515)+':'+String(a0_0xf14d60)+':'+String(a0_0x1ffbfd)

The values usually remain stable across thousands of layer queries,
yet calling `String(Decimal)` two or three times plus allocating and
comparing key strings happens *every time*, even when the cached
denominator/scale already exists. The 6h workload makes 32,349
underlying full Prestige evaluations; many visit dozens of layers.

## Algorithm

`tools/component-prestige-cache-keys.js` transforms **only** the
generated final engine `gniller-reset-seed-hoist.js`, producing
`gniller-component-cache-keys.js` and a diagnostic-only
`gniller-component-cache-keys-profile.js`.

Each existing cache records the last modifier values as copies of
their `sign/layer/mag` fields (or as primitive values). If the modifier
components match the previous invocation exactly, the cache's existing
`key` string is reused *without* calling `String(...)` or constructing
a new key. When components change, the transform executes the **exact
original String key computation** and lets the original code compare
and invalidate the cache; there is no new approximated key.

Unknown custom objects always run the full original String path,
so their `toString` behavior is preserved. The known Decimal path
assumes standard `break_eternity` Decimal stringification depends
only on its numeric fields; synthetic tests guard normal in-place
mutations, changed global references, primitives and unusual objects.

**This is NOT a second result cache.** It avoids repeatedly calculating
the *key of two existing caches*. The actual cached denominator/scale
values and original source-level invalidation behavior are retained.

Flags: `COMPONENT_CACHE_KEYS=1` enables the optimized engine;
`COMPONENT_CACHE_KEYS_PROFILE=1` picks a separate diagnostic build.
Off by default. Requires `UI=0`, `DENOM=1`, `SCALE=1`,
`RESET_SEED_HOIST=1`, `SKIP_PRESTIGE_UI=1`, `MULTIBUY_OLD_COST=0`.

## Correctness & benchmark gate

    node tools/component-prestige-cache-keys.js incremental-adventures
    node --test tests/component-prestige-cache-keys.test.js
    HOURS=0.1 BUY_VARIANT=component DIRECT_CONTEXT=1 node tools/compare-buyer-wave-traces.js
    HOURS=0.1 node tools/inspect-component-prestige-cache-keys.js
    HOURS=6 REPEATS=5 node tools/compare-component-prestige-cache-keys.js

Before generating, regenerate all current standard transformers through
`tools/hoist-reset-seeds.js`. Compare full-save SHA-256 at every buyer
wave (0.1h) and at 0, 0.1, 0.5, 1, 3 and 6h in A/B. The A/B alternates
execution order by pair and reports median, paired savings, and
range. **Never compare speed with the profiling build enabled.**

The diagnostic reports `COMPONENT_KEY_DIAGNOSTIC` including how many
original `String(Decimal)` calls were skipped: 2 per denominator fast
key and 3 per scale fast key. It checks full-save hash equivalence.

Reject on any hash mismatch, if too many unknown inputs fall back,
or if the median paired speed gain is not reproducible. Even if this
candidate is helpful, the ×10,000 goal probably still requires
larger transition-kernel architectural work.
