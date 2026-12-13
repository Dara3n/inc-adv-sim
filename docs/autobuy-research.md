# Automatic-purchase transitions: obstacle and opportunity for ×10,000

## Direct evidence from the original engine

The headless simulator executes `a0_0x1ee8cf` for automatic Prestige purchases
and unlocks. The routine starts by evaluating ascension automation
(`a0_0x203deb`), recalculates available prestige points, optionally unlocks
layers, and then loops over eligible Prestige Layers to decide upgrades.

The two actual purchased-stat assignment sites are:

- Single-buyer path:
  `prestige[layer][stat] = getStatUpgradesFromPrestigePoints(...)`
- Split-buyer path:
  `prestige[layer][stat] = getStatUpgradesFromPrestigePoints(...)`

In both cases the inverse formula is `floor(points^0.4)`, and the cost
formula is `floor(stats^2.5)`. The original game performs additional
guard checks, reset decisions, multi-buy thresholds and balance changes,
so these two equations alone are **not** a complete implementation.

Instrumenting both assignment sites, calls to the auto-buyer and the
automatic unlock branch from the provided reference save produced the
following measurements, at `STEP=1000` and during 1 hour simulated:

| Counter | Observed |
| --- | ---: |
| `a0_0x1ee8cf` calls | 5,538 |
| Entered auto-unlock branch | 2,406 |
| Single-buyer stat assignments | 141,840 |
| Split-buyer stat assignments | 0 |
| Number of Prestige Layers with purchases | 106 |
| Average purchased-stat assignments per auto call | 25.61 |

The auto-unlock count means **branch entries**, not necessarily successful
new-layer unlocks. The count of single-buyer assignments is a concrete
mutation to persistent purchased-stat values, not just an attempted buy.

Per-layer purchases decrease smoothly for higher layers. The first ten
Prestige Layers had approximately 2,515, 2,493, 2,472, 2,450, 2,406, 2,406,
2,384, 2,362, 2,340, and 2,318 stat assignments, respectively.
The first 20 layers accounted for 46,116 purchases (32.5%); 80 layers
accounted for 130,746 (92.2%).

All numbers come from **one particular save and configuration**. Do not
generalize the absolute counts to earlier or later game phases.

## Why this changes the batching approach

The game is not spending most of its time idling. In a separate
one-hour trace, 2,911 of 3,600 external ticks advanced internal
`tickClock`; 2,405 ticks changed the number of Prestige Layers.
A passive-event probe over six hours found no two consecutive passive
events with the same sampled upgrade configuration.

This suggests that event skipping based on *unchanged* upgrades or
consecutive idle seconds will not deliver an order-of-magnitude speedup
for this save. Purchases are real state transitions, and simply skipping
them introduces incorrect gameplay.

## Next major optimization candidate

Specialize the **single-buyer / trial-17 purchase path**, which dominates
the observed save, rather than trying to fast-forward a generic event
with hundreds of unrelated branches.

A safe incremental strategy would be:

1. Record the exact state fields read and written in the single-buyer
   branch, including balances, purchased upgrades, prestige resets,
   options, timestamps and any calls with statistical side effects.
2. Build an independent, single-layer purchase-decision function that
   outputs the same mutations using the original `Decimal` operations.
3. Differential-test a single decision against the original routine over
   thousands of intermediary checkpoints; compare **complete**
   `stateSHA256` hashes.
4. Replace the generic inner loops only when the guard guarantees the
   specialized mode (`a0_0x2c3c94(0x11)`, relevant multi-buy options,
   and trial status), otherwise fall back to the original code.
5. After establishing correctness and performance, attempt *vectorized*
   purchases across the layer wave or a threshold-driven event scheduler.

The first useful measurement is whether the work per buyer invocation
is mostly successful assignments or failed candidate checks. In the
reference save, each invocation averages about **25.6 actual assignments**,
so reducing only failed checks cannot yield ×10; a faster purchase
transition itself is required.

## Tools and validation

The generator `tools/probe-auto-purchases.js` starts with
`gniller-no-prestige-ui.js` and generates a separate
`gniller-buy-probe.js`; it leaves all original sources unchanged.
Set `BUY_PROFILE=1` with `UI=0` in the headless simulator to read
the `buyProfile` data on each `BENCH` checkpoint.

This probe modifies *only diagnostic global counters* and should
reproduce the full save-state SHA-256. It is not intended for performance
benchmarks: instrumentation adds overhead.

The underlying simulator's hash covers the serialized save, not
unserialized globals. An exact specialized event implementation must
also be validated against observed intermediate transitions, especially
time-dependent behaviors.


## Decimal representations at the purchase boundary

The `MATH_PROFILE=1` runtime mode instruments both Prestige stat conversion
formulas without modifying the game source. Observations from the reference
save over **six minutes** (`STEP=1000`):

| Function | Total calls | layer 0 | layer 1 | layer 2 |
| --- | ---: | ---: | ---: | ---: |
| `getStatUpgradesFromPrestigePoints` (`x^0.4`) | 14,886 | 880 | 3,062 | **10,944** |
| `getPrestigePointsFromStatUpgrades` (`x^2.5`) | 285,671 | 171,166 | 29,488 | 85,017 |

Thus **73.5% of inverse-upgrade operands are layer 2**, not native
numbers. Naively replacing `Decimal` arithmetic with JavaScript
`Number` would not cover the dominant cases.

For normalized *positive* layer-2 values with `mag >= 16`, the identity

```text
(10^(10^mag))^0.4 = 10^(10^(mag + log10(0.4)))
```

allows a direct `Decimal.fromComponents(1,2,mag+Math.log10(0.4))`
rather than creating the intermediate logarithm, product, exponent and
floor objects. It returned bit-identical `sign/layer/mag` components for
10,944 **actual game inputs** in the six-minute differential trace.
An additional synthetic differential test with 10,000 random high-layer
magnitudes also had zero mismatches.

**Important boundary:** for layer-2 negative `mag`, the original power
may round to **zero**. The direct formula does not preserve that behavior.
Consequently the published experimental fast path is limited to positive,
finite layer-2 inputs with `mag >= 16`. In layer 1, a naive
`mag * 0.4` shortcut disagreed at the component level in
2,586 out of 3,062 observed examples due to floating-point rounding.

Local timing on the original predecoded engine (2 simulated hours) showed
12.75 s with the direct source-level path versus 13.91 s for the
reference in one pair; the benefit was inconsistent across shorter tests
and has **not** been validated on the fully optimized engine or on the
user's hardware. The route is therefore opt-in via `FAST_INVERSE=1`,
with strict exact-hash testing.

This is a small mathematical acceleration candidate, not an
event-batching implementation or a direct route to ×10,000.
