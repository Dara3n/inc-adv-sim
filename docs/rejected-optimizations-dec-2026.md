# Tested and rejected optimization candidates (December 2026)

This log records experiments that should **not** be promoted to the
default simulator, despite short-run improvements or plausible theory.

The user-approved normal benchmarking window is **up to six simulated
hours** from the same reference save, with full-state SHA256 comparisons
at intermediate checkpoints. Longer runs are needed only when there
is a concrete concern about delayed divergence.

## Disabling the headless statistics panel

Opt-in \`NO_STATS_PANEL=1\` omits UI-only \`a0_0x2e88f3\`
after game initialization. Full save hashes matched in a short
local direct-context harness. Initial alternating results suggested
11.4% less time at 0.5h and 5.0% at 2h.

**Six-hour follow-up, one pair:** 21.706s reference versus 22.232s
with the panel disabled, both yielding the same complete save hash.
This is slower, not faster, and highlights the danger of accepting
a sub-hour microbenchmark. Keep disabled until the six-hour
\`tools/compare-no-stats-panel.js\` or combined 4-way benchmark
demonstrates a *repeatable* benefit on target hardware.

## V8 flags

- \`--max-optimized-bytecode-size=262144\` had a single 0.5-hour
  speedup (2.104s → 1.844s), but was slower in two alternating
  2-hour pairs (medians approximately 7.342s → 7.451s).
- \`--maglev\` made the tested 0.5-hour run slower (2.104s → 2.173s).

Do not change Node/V8 compiler defaults without positive repeated
six-hour evidence.

## Source-level Transcension progress display elimination

The original \`a0_0x2c2610()\` has a trailing ~1,139-byte block
that constructs only the visual Transcension progress indicator.
Removing this while retaining the persistent feat/highest-AL
mutations and global \`a0_0x2d0ebb\` assignment produced identical
full save SHA256 at 0.5h in the decoded-source local harness,
but had elapsed times of 2.045s reference versus 2.075s
candidate. No benefit: not published as a source transform.

## Caching the time-dependent ascension layer multiplier

The pure-looking \`a0_0x1343ac(layer)\` was called 11,837 times
during a 0.1h trace. A basic key of (virtual timestamp, layer)
had 10,388 repeat invocations, apparently suggesting a large cache
opportunity. A guarded cache additionally checking Ascension layer
timestamps and trials produced a **different full save SHA256** at
0.1h; cloning the cached Decimal on reuse did not fix the divergence.

Therefore an event-level cache is **not exact** without further
dependency analysis. Do not ship it based on high cache-hit counts.

## Replacing Decimal powers with native Math.pow

In six minutes of decoded-source simulation, \`Decimal.prototype.pow\`
was called ~866,000 times: ~676k times for layer-0 bases, 44k for
layer-1 and 146k for layer-2. Replacing the intermediate Decimal
operations with a single native \`Math.pow(10, Math.log10(base.mag)*exp)\`
frequently changed the bit representation of results due to
normalization and floating-point order. In synthetic 100k-value
sweeps of layer-0 bases, tens of thousands of triples
(\`sign,layer,mag\`) differed, including exponent 2.

This shortcut is **not an exact optimization** and must not be used
in the reference engine. Any approximate arithmetic backend needs
a separate label and subsequent validation by the exact engine.

## General lesson

A profiler hotspot or high cache hit rate does **not** establish
a speedup. Run paired benchmarks on the **combined optimized engine**,
and reject any candidate that changes the full serialized save hash
at a checkpoint. Distinguish synthetic kernel throughput from
actual in-game acceleration.
