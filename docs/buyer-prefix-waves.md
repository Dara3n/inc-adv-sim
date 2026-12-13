# Buyer waves are overwhelmingly contiguous prefixes

## Finding

We inspected the original automatic buyer `a0_0x1ee8cf` in the
optimized JS simulator using the unchanged source function and the local
reference save. A diagnostic wrapper snapshots, before and after each
**root** call (including any recursive calls), the first six fields
of each Prestige Layer: balance and five purchased stats. A changed
row is one for which any of those six values differs at the end of
the root call. The wrapper only reads/serializes Decimal components
(`sign`, `layer`, `mag`) and never modifies the save.

For an affected set of layer indices, a *contiguous wave* changes every
index between its smallest and largest affected indices. A *prefix*
is contiguous and starts at layer zero.

### Actual measurements

| Sample | Root buyer calls | No changed rows | Changed rows | Contiguous waves | Prefix waves | Noncontiguous |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 6 minutes | 307 | 44 | 263 | 261 | 255 | 2 |
| 1 hour | 3,087 | 484 | 2,603 | 2,581 | 2,515 | 22 |
| **6 hours** | **18,262** | **2,533** | **15,729** | **15,618** | **15,297** | **111** |

Over six hours, **99.29% of changed waves are contiguous** and
**97.25% are prefixes**. These proportions are for the existing
reference fixture only, not a game-wide guarantee.

The six-hour diagnostic ended at Prestige Layer count 71, floor 1,
with full save SHA-256
`7e988f262ab57a1643696ca69f985731fbfd67e0f919e76791414e98fdb69d7b`,
matching the prior non-instrumented reference save.

The wrapper is a measurement of **net changes at a root call boundary**.
An individual wave could temporarily change and later restore some
rows. Thus endpoint contiguity does **not** justify reordering or
combining intermediate operations in the original buyer.

## Algorithmic direction

Because most modified sets are prefixes, there is an opportunity to
represent resets and perhaps some purchases as **prefix range
operations**. The intended next architecture:

1. Hold purchased-stat, balance and reset-time components in
   structure-of-arrays form for the entire buyer transaction, rather
   than allocating a `Decimal` per write.
2. Apply the same numeric transformations and eligibility decisions
   in exactly the original order, using the original Decimal code as
   fallback for unsupported cases.
3. Exploit the prefix nature of *writes* using compact contiguous
   arrays and eventually a whole-wave optimized kernel.
4. Materialize the normal save representation only at safe
   checkpoints, not after every intermediary reset.
5. Check full-save SHA-256 **after every root buyer wave** using
   `tools/compare-buyer-wave-traces.js`, not only at the end
   of six hours.

**Why not immediately use a lazy segment tree?** Prefix sets are
easy to represent by tree tags, but querying changed rows becomes
more expensive.

## Differential lazy-reset experiment

`tools/prefix-reset-prototype.js` isolates a simplified numeric
scenario: a repeated prefix reset (balance, one stat, timestamp)
followed by configurable point reads/updates. It compares eager
writes to a lazy segment-tree version with monotonically increasing
reset epochs and on-demand point materialization.

It verifies component equality at multiple wave checkpoints before
benchmarking with four alternating repetitions per variant.
The prototype **does not use Decimal**, and does not model real buyer
eligibility, combat or ascension.

In a local Node.js 22 microbenchmark with 128 rows and 10,000 synthetic
prefix resets:

| Point updates per wave | Eager loop median | Lazy tree median | Speedup (lazy / eager) |
| --- | ---: | ---: | ---: |
| 1 | 1.33 ms | 1.94 ms | ×0.69 |
| 8 | 4.58 ms | 8.80 ms | ×0.52 |
| 32 | 11.08 ms | 23.72 ms | ×0.47 |
| 64 | 12.01 ms | 26.05 ms | ×0.46 |

These numbers vary with JIT and CPU load. **The lazy segment tree
did not accelerate this microkernel**, even with only one point
update per wave. Its version checks and tree traversal cost more
than an optimized loop over a small typed array.

A separate microtest using `Float64Array.fill()` for bulk prefix
writes was not consistently faster at 128 rows. Native bulk
operations start becoming attractive for much larger arrays and
more writes per wave, but that is not this stage of the game.

Therefore, the strongest near-term candidate is **a compact eager
SoA wave kernel**, not a generic lazy segment tree. The previously
published SoA reset prototype also showed speedups against
JavaScript arrays of Decimal objects, but those gains concern a
narrow subsystem only.

## Private pre/post buyer transition corpus

Before implementing an alternate buyer, collect event-level examples
without checking private saves into Git:

- `BUY_TRACE_PATH` writes root buyer events to a JSONL file.
- `BUY_TRACE_FULL=1` saves the after-state.
- `BUY_TRACE_BEFORE=1` additionally saves the before-state and its
  SHA-256, producing complete input/output examples.
- `tools/analyze-buyer-corpus.js` validates both hashes and
  classifies changed rows as contiguous, prefix or scattered.
- `tools/inspect-buyer-corpus.js` runs a short local simulation and
  analyzes a **temporary private trace**. The file is deleted unless
  `KEEP_TRACE=1` is set.

The corpus contains state fields but **not all hidden game globals**;
therefore it is not, on its own, a replayable snapshot of every
runtime dependency. To implement an exact external buyer kernel,
identify and capture any additional state its decisions depend on.

Use the diagnostic below only on **trusted game source**;
`DIRECT_CONTEXT=1` is optional and is disabled by default.

```bash
node --test tests/smoke.test.js

HOURS=0.1 TRACE_MAX=1000 \
  node tools/inspect-buyer-corpus.js

LAYERS=128 WAVES=10000 TOUCHES=1,8,32,64 \
  node tools/prefix-reset-prototype.js
```

All earlier source transforms through `hoist-reset-seeds.js` must be
generated before `inspect-buyer-corpus.js` is run. Its log contains
only aggregate statistics by default. Never commit or share the raw
pre/post trace unless intentionally exporting private save content.
