# Buyer waves and reset propagation: feasibility study for ×10,000

## Diagnostic

`BUY_WAVE_PROFILE=1` (requires `UI=0`) wraps the original
`a0_0x1ee8cf` auto-buyer after game initialization. For each
**root** invocation, it snapshots a small part of each Prestige Layer
before and after the complete invocation, including recursive buys:

- Current prestige balance `row[0]`.
- Purchased stats `row[1..5]`.
- Passive-generation flag `row[17]` and last-prestige timestamp
  `row[18]` (where present).
- Layer count and game floor.

Each Decimal is copied as its scalar `sign/layer/mag` components so
in-place mutations cannot contaminate the *before* snapshot.

The diagnostic also records calls to `a0_0x2e6ede` and `prestige`
made while inside a buyer root. These are **function-call counters**,
not proof that a reset or unlock succeeded. The root wrapper changes
no saved fields and adds substantial allocation overhead; its elapsed
time is not a useful performance measurement.

At a benchmark checkpoint the simulator emits
`buyerWaveProfile`, including `roots`, `changedRoots`,
`layerCountChanged`, `floorChanged`, `resetCalls`,
`prestigeCalls`, `totalTouchedLayers`,
`totalTouchedBalances`, `totalTouchedStats`,
`maxTouchedLayers`, and `layerHist`.

**Important:** a newly added or removed row is counted as one touched
balance and five touched stat slots for the purpose of the *difference
histogram*. This is **not** five individually purchased upgrades and
must not be interpreted as a mutation count at the instruction level.

## Measurement from the reference save

Using the fully optimized local simulator, with the buyer-wave wrapper,
after **0.1 simulated hours (6 minutes)**:

| Counter | Observation |
| --- | ---: |
| Root buyer invocations | 307 |
| Roots with at least one sampled state difference | 263 |
| Roots that changed the number of Prestige Layers | 245 |
| Roots that changed the game floor | 8 |
| `a0_0x2e6ede` invocations from the buyer | 4 |
| `prestige` invocations from the buyer | 245 |
| Touched balances (root-endpoint differences) | 4,333 |
| Touched stat slots (includes added/removed rows) | 16,478 |
| Total touched layers across all roots | 14,642 |
| Maximum touched layers in one root | 107 |

Touched-layer histogram by root:

| Number of affected layers | Root invocations |
| --- | ---: |
| 0 | 44 |
| 1 | 2 |
| 2–4 | 6 |
| 5–9 | 14 |
| 10–19 | 20 |
| 20–49 | 73 |
| **50 or more** | **148** |

The instrumented and non-instrumented engines produced the **same
complete-save SHA-256** at 0.1 hours:
`85b02d6f5ff2c7d16ca23939405094d548aae1420a656fd69b40652858ee7787`
in the local benchmark environment.

This is strong evidence that a root auto-buy is frequently a
**many-layer transition**, not an independent purchase of a single
statistic. In the first six minutes of this save, almost half of the
root invocations affected at least 50 layer rows.

These measurements include only differences **visible at the end of
each buyer root**. Values modified and restored within the same call
will not be counted in the touched-layer histogram. Wrapper call
counters help but do not capture all possible internal game mutations.

## Architectural implication

The next major candidate is a *wave-level transition kernel*, rather
than a pure passive-generation batch or a cache for one stat formula:

1. Record a root buyer invocation's relevant state, including
   the complete set of Prestige Layers, hero/floor context and options.
2. Execute the current engine as the exact reference.
3. Derive a specialized numerical kernel that performs the ordered
   purchased-stat updates, layer unlocks and downstream balance resets
   together, keeping all intermediate dependencies.
4. Compare the entire save state at each wave boundary; do not rely
   only on final AP or the number of layers.
5. For complex cases outside the restricted feature set, call the
   original buyer unchanged.

Any native or WebAssembly rewrite should operate on an **entire wave
of affected layers**, not one `Decimal.mul` call at a time: the latter
would add costly boundary crossings and leave the bulk of object churn
in JavaScript.

## Reproducing

With the generated optimized engine available, run this diagnostic;
**never use `BUY_WAVE_PROFILE=1` for speed benchmarking**:

```bash
UI=0 SAVE=0 RENDER=0 STEP=1000 LITERALS=1 HOIST=1 \
DENOM=1 SCALE=1 BONUS_REUSE=1 SKIP_PRESTIGE_UI=1 \
CACHE_PRESTIGE=1 CACHE_ASCENSION=1 CACHE_ASCENSION_FAST=1 \
BUYER_MEMO=1 TABLE_KEYS_ONCE=1 NO_PANEL=1 FAST_MUL=0 \
BUY_WAVE_PROFILE=1 HASH=1 \
node simulator/ia-native-active.js incremental-adventures save.txt 0.1
```
