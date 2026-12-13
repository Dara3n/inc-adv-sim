# Batching passive Prestige Layer propagation

## Scope and evidence

The original `a0_0x386f93` battle/event engine processes passive
Prestige Layer generation in descending layer order. For each enabled layer
(`prestige[i][17] === 1`) it adds the resulting contribution to
`prestige[i-1][0]`. The contribution depends on the current prestige
points in layer `i`, purchased stat upgrades of that layer, an ascension
multiplier and, in some cases, the current game floor.

The following derivation is **not** an implementation of a full exact event
skip. It concerns only the passive-generation substep, under explicitly
restricted conditions.

## Linear regime

Assume throughout the candidate block:

1. All contributing passive-generator upgrades remain enabled.
2. The game floor is exactly one, so the floor-dependent nonlinear power
   branch is not used.
3. The generation multiplier `a0_0x524802()` equals a constant `m`.
4. The purchased stat-upgrade values and their resulting bonuses
   `b[i]` remain constant.
5. The same layers continue to exist and no reset, purchase or other
   operation changes the relevant balances inside the block.

Let `p[i]` be the accumulated points in Prestige Layer `i`. For
ascending mathematical index `i`, the engine's descending loop satisfies

```text
p'[i] = p[i] + m * (p'[i+1] + b[i+1])
```

for all non-topmost layers. The prime on the right is critical: the layer
`i+1` has **already** been updated in this same event, because the
original loop traverses from the highest layer downward.

Define `q[i] = p[i] + b[i]`. If the bonuses are constant, then

```text
q'[i] = q[i] + m*q'[i+1]
```

and, writing `S` for the one-layer upward shift,

```text
q' = (I - m*S)^(-1) q.
```

Because `S` is nilpotent for finitely many layers, after `n` identical
passive-generation events the recurrence has the finite closed form

```text
q_i(n) = SUM_{j=0}^{N-1-i} C(n+j-1,j) * m^j * q_{i+j}(0)
p_i(n) = q_i(n) - b_i.
```

Here `N` is the number of layers and `C` denotes a binomial coefficient.
The formula was independently checked with exact integers against the
descending sequential recurrence for `n=1,2,3,7`.

This can replace `O(n*N)` *mathematical* events with `O(N^2)` direct
evaluation; for a small number of events it is **slower**, and in a real
game a faster convolution would need care with precision.

## Why this is not yet a safe shortcut

- The game can buy upgrades or reset layers between events; the analytical
  block would have to end immediately before the first such decision.
- Several other event effects continue to depend on event order, such as
  combat, ascension checks, statistics and timestamps. The formula only
  advances `prestige[i][0]`, not the complete simulation.
- `Decimal` floating-point arithmetic is not associative. Mathematically
  equivalent binomial sums may produce different `sign/layer/mag` than
  repeated addition and hence a different full SHA-256. A batch kernel
  would first be considered an **approximate** mode, validated via
  intermediate mechanical checkpoints.
- The branch for high floor values is nonlinear and falls outside this
  derivation.
- A per-second sample from the reference save showed changed Prestige
  stat upgrades in 15,617 of 21,600 seconds during six hours; the longest
  observed run of unchanged upgrades was five seconds. The number of
  Prestige Layers changed in 14,749 sampled seconds. These are endpoint
  observations and may miss intra-second changes. Long stable intervals
  should not be assumed for this save.

## Suggested next prototype

Build a *subsystem-level* A/B harness with the original
passive-generation update isolated from purchases and combat. Compare
sequential results after `n=1,2,4,8,16,64,256` events against the
binomial formula, including high-layer `Decimal` inputs. Measure both
numeric error and runtime. Only then attempt to integrate a guarded
event-skipping mode with purchase-threshold prediction and rollback.

For optimising actual gameplay strategies, keep the exact `STEP=1000`
engine as the final evaluation oracle.


## Implemented differential prototype (December 2026)

Run:

```bash
node tools/prestige-batch-prototype.js --integer-only
node tools/prestige-batch-prototype.js incremental-adventures --bench
```

The prototype is deliberately isolated from gameplay. It implements the
descending update and its binomial closed form for identical parameters.
It does **not** mutate the original game's state or attempt to jump combat
or upgrades.

Observed from the local test fixture:

- **315** BigInt cases matched exactly, covering lengths 1–30, event counts
  0–128, and multipliers 0, 1, 2, 3 and 11.
- **86 out of 420** individual component comparisons differed when evaluating
  mathematically equivalent expressions with `break_eternity` Decimal.
  These were small floating representation differences in the test cases
  (e.g. `6.400000000000319e41` vs `6.400000000000005e41`), not
  observed gameplay divergences.
- With **64 layers**, a naive `O(N^2)` block formula took around 30–36 ms,
  regardless of whether it represented 2 or 512 events. Sequential evaluation
  took roughly 0.8 ms for 2 events, 3 ms for 8, 12 ms for 32, 48 ms
  for 128, and 190 ms for 512 events. In this microbenchmark, the block
  formula broke even around **128** events. These timings do not predict
  the full game engine's overall speed.

The prototype keeps intermediate binomial coefficients as arbitrary-precision
integers; they are converted to Decimal only to perform the floating computation.
Even so, reassociating the additions prevents byte-for-byte equivalence.

## Event-level stability probe

The earlier one-second endpoint samples were insufficient for determining
whether passive events could be batched. The new
`tools/probe-passive-stability.js` instruments the actual passive-generation
event, after its automatic purchase/update processing, and records the
Prestige Layer upgrade signature and key floor/trial/passive modifiers after
each such event.

The signature contains the per-layer purchased-stat Decimal components
(`sign`, `layer`, `mag`), passive generator flags, number of layers,
floor, cached passive multiplier and trial status. It deliberately excludes
running Prestige Points, which must change during passive generation.

On the reference local save after **six hours** at `STEP=1000`:

| Metric | Observation |
| --- | ---: |
| Passive-generation events | 873 |
| Transitions changing number of layers | 203 of 872 |
| Transitions with same layer count but different upgrade/modifier signature | 669 of 872 |
| Maximum consecutive events with an unchanged sampled signature | 1 |
| Runs of at least two unchanged signatures | 0 |

The instrumented and non-instrumented engines had identical **full serialized
state SHA-256**. The profiler itself adds overhead; do not use its elapsed
time as a production speed benchmark.

This is strong evidence that a *fixed-parameters batch of two or more
passive events* is not currently applicable to this specific save.
The signature is not a formal proof of every relevant dependency: a new
game version or another save needs new profiling.

To use the generator and profile the save, first generate the full source
transformation chain (`predecode`, `hoist-prestige`,
`prestige-denominators`, `prestige-scales`,
`prestige-bonus-reuse`, `remove-prestige-ui`), then run:

```bash
node tools/probe-passive-stability.js incremental-adventures
UI=0 SAVE=0 RENDER=0 STEP=1000 LITERALS=1 HOIST=1 \
DENOM=1 SCALE=1 BONUS_REUSE=1 SKIP_PRESTIGE_UI=1 \
CACHE_PRESTIGE=1 CACHE_ASCENSION=1 CACHE_ASCENSION_FAST=1 \
FAST_MUL=0 EVENT_PROFILE=1 HASH=1 \
node simulator/ia-native-active.js incremental-adventures save.txt 6
```

The `eventProfile` object appears in the `BENCH` output. This diagnostic
source must not be used for general benchmarking or strategy ranking.

## Revised direction toward ×10,000

A mathematically closed passive generator is **not enough** for this save.
The next major algorithmic target is the **state transition surrounding
automatic purchases and resets**, not the passive propagation alone.

Research priorities:

1. Map exactly which fields the buy/reset branch reads and writes.
2. Count purchased-upgrade changes **per passive event**, and identify
   families of upgrades whose decision rules can be solved directly.
3. Build an isolated event-transition oracle to compare a rewritten
   transition against the original at intermediate checkpoints.
4. Only then try event skipping with explicit threshold boundaries and
   fallback/rollback when another condition changes.

Preserve the exact headless simulator as the reference oracle. Treat
mathematical blocks as an opt-in approximate research backend until they
pass end-to-end validations.
