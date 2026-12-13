# Structure-of-arrays (SoA) reset prototype

## Goal

Previous transforms remove repeated arithmetic inside automatic prestige
resets but still create `Decimal` objects and write several fields for
each affected layer. A possible long-term route toward ×10,000 is a
**coarse-grained transition kernel** holding the numeric parts of many
Prestige Layers in contiguous typed arrays.

`tools/reset-soa-prototype.js` is a fixture-independent, isolated
microbenchmark for this idea. It loads the original `break_eternity`
library as a Node module. It does **not** rewrite the simulator,
game source or save file.

## What is compared

The object implementation represents each of `N` Prestige Layer
records as a JavaScript array with `Decimal` balance and five
purchased-stat fields. Each reset replaces the balance with
`new Decimal(seed)`, zeros the five purchased stats, and updates the
reset timestamp.

The SoA implementation instead stores the balance components in
`Float64Array` instances `sign[]`, `layer[]`, `mag[]`, with
separate typed arrays for five stat components and timestamps.
The same reset operation updates those arrays directly without
constructing `Decimal` objects per touched layer.

Both implementations use the **same precomputed Decimal seeds** and
the same changing range of lower layers for every reset. At
seven checkpoints, the script checks bit-level `Object.is` equality
of every numeric component and timestamp for every layer, and exits
nonzero on any difference.

This is a component-equivalence test for a narrow reset suboperation,
**not a proof of game-state equivalence**. It does not model combat,
Ascension, Prestige unlock logic, point generation, mutable object
aliases or other game mechanics.

## Observations

The following timings are from isolated local Node.js 22 microbenchmarks,
10,000 synthetic reset waves, and four alternating measurements per
variant; they are sensitive to JIT warmup and memory pressure:

| Prestige Layers | Object-record median | SoA median | Speedup |
| --- | ---: | ---: | ---: |
| 32 | 6.70 ms | 4.84 ms | ×1.39 |
| 64 | 11.89 ms | 8.71 ms | ×1.36 |
| 128 | 28.97 ms | 14.85 ms | ×1.95 |
| 256 | 68.02 ms | 30.94 ms | ×2.20 |

All component-level checkpoints matched.

**Do not extrapolate these ratios to the full simulator.**
The tested operation only assigns existing numeric components; it
does not calculate the reset seed from the upper layer's five stat
costs, or execute all buyers and combat transitions. Even a ×2
improvement of a subsystem representing 10% of CPU time would only
save about 5% of the total elapsed time.

## Run locally

```bash
LAYERS=128 WAVES=10000 node tools/reset-soa-prototype.js incremental-adventures
```

## Next design questions

1. Can the complete auto-buyer wave execute entirely over a compact
   component representation without creating `Decimal` objects?
2. Can we retain Decimal's exact normalization and arithmetic branch
   ordering in a typed-array kernel?
3. Which state fields must remain ordinary JavaScript objects because
   other game code holds references or mutates them?
4. Is it possible to synchronize the SoA to a normal save only at
   checkpoints, rather than after every reset?
5. Does a **whole-wave** native Rust/C++ module outperform optimized
   Node.js once crossing/copying overhead is included?

Only a whole-wave implementation with an exact event-level differential
test could justify promoting this prototype into the actual game engine.
