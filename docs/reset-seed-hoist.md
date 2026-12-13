# Reset-seed hoisting across lower Prestige Layers

## The redundant work

Two original game routines reset the balances and purchased stats
of every Prestige Layer below a selected upper layer:

- `prestige(layer)`;
- `a0_0x2e6ede(layer)`, the automated Prestige reset.

When a particular upper-layer perk is active, each lower layer receives
the upper layer's balance **plus the costs of its five purchased stats**.
The original source repeats the same five
`getPrestigePointsFromStatUpgrades` calculations and five `Decimal.plus`
operations separately for **every lower layer**.

During this loop the source upper-layer balance and stat values are never
mutated: only lower-layer rows are written. Consequently each lower
layer's initial balance is bit-identical, and expensive arithmetic can
be evaluated once per reset.

## Transformation

`tools/hoist-reset-seeds.js` starts with
`gniller-buyer-budget-keys.js`, producing
`gniller-reset-seed-hoist.js` without modifying the original game file.

Schematic transformation:

```js
// Original, for every lower layer:
for (let i=0; i<upper; i++) {
  if (upperPerk) {
    lower[i].balance = upper.balance;
    for (let stat=1; stat<=5; stat++)
      lower[i].balance = lower[i].balance.plus(cost(upper.stats[stat]));
  } else lower[i].balance = zero;
  resetLowerStatsAndTimestamp(i);
}

// Optimized, only when needed:
let resetSeed;
for (let i=0; i<upper; i++) {
  if (upperPerk) {
    if (resetSeed === undefined) {
      let balance=upper.balance;
      for (let stat=1; stat<=5; stat++)
        balance=balance.plus(cost(upper.stats[stat]));
      resetSeed=balance;
    }
    // Preserve independent Decimal object identities for each lower row:
    lower[i].balance = new Decimal(resetSeed);
  } else lower[i].balance = zero;
  resetLowerStatsAndTimestamp(i);
}
```

The actual transform retains the original hard-coded order of the five
Decimal additions and does **not** change any other reset, timestamp,
statistic, or UI calls. It keeps both source routines' distinct perk
conditions intact. The computation is lazy: if there are no lower rows
or the perk is disabled, no seed is calculated.

The expensive part changes from `O(5*L)` Decimal exponentiations and
additions to **five exponentiations/additions plus `O(L)` Decimal
copies**. The reset still requires `O(L)` state assignments; this
is *not* full event-batching or a tenfold acceleration.

The generator refuses game versions with a different lower-layer reset
block, and the option defaults to **off**.

## Local validation

On the available local save and game-source fixture, with all prior
exactness optimizations enabled:

- A six-hour A/B with **three alternating repetitions per variant**
  produced identical complete-save SHA-256 on all six runs.
- The reference's median was 19.865 s; the optimized median was
  18.217 s, or **8.3% less wall time**.
- Individual runs were noisy, with one candidate execution slower
  than the reference. These medians are **not a confidence interval**
  or a guaranteed result on another computer.
- An independent root-buyer event-level trace over half an hour
  compared **1,543 complete-save SHA-256 values**, one after every
  root buyer call. **All 1,543 matched in order**, and the final
  save hash also matched.

Object identities are not serialized into the save, but they might
affect future in-place mutations; therefore every lower-layer balance
is cloned via `new Decimal(resetSeed)` rather than sharing a mutable
Decimal instance across rows.

Additional saves, longer intervals, and intermediate wave checks should
be run before classifying this transformation as universally exact.

## Reproducing

Regenerate the source chain through
`tools/hoist-prestige-table-keys.js`, then run:

```bash
node tools/hoist-reset-seeds.js incremental-adventures
node --test tests/smoke.test.js

HOURS=6 REPEATS=2 node tools/compare-reset-seeds.js
HOURS=0.5 TRACE_MAX=10000 BUY_VARIANT=reset \
  node tools/compare-buyer-wave-traces.js
```

The six-hour benchmark compares full save hashes at
0h, 0.5h, 1h, 3h and 6h. The buyer-wave trace is diagnostic and
significantly slower than normal gameplay simulation.


## Extended twelve-hour equivalence check

Two more alternating A/B pairs were run from the same reference
local fixture for **12 simulated hours**:

| Run | Reference | Reset-seed hoist | Both state hashes |
| --- | ---: | ---: | --- |
| First pair | 38.366 s | 40.284 s | identical |
| Second pair | 47.039 s | 38.353 s | identical |
| Median of these two | 42.703 s | 39.319 s | identical |

The optimized version was slower in the first pair and faster in the
second. The 7.9% difference between medians is **noisy and not a
confidence interval**. The strong result is that every twelve-hour
final state hash agreed exactly, extending the checked simulation window
past multiple automatic ascensions.

An exhaustive universal equivalence proof would additionally require
auditing all other code that might modify a purchased-stat Decimal
in place and testing states with different reset perks.
