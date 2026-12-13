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
