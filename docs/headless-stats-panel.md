# Headless statistics panel elimination (`NO_STATS_PANEL=1`)

## Source audit

The original browser game invokes `a0_0x2e88f3()` after combat,
prestige and auto-purchase transitions. This function updates the
statistics panel's HTML and visibility and records the last visual
refresh timestamp in global `a0_0xce4c26`. It can call
`a0_0xd9c81b()` to construct a statistics table with expensive
Decimal formatting/arithmetic.

In the validated `gniller-min.js` game version,
`a0_0xce4c26` is used exclusively to throttle the stats panel
and reset its display timer. The function does **not** assign to
fields of the serialized save `a0_0x4acd01`, nor does it call
any purchase, reset or ascension routine. It only reads game state,
writes visual DOM attributes, and updates the unpersisted UI
timestamp.

When `UI=0`, we can therefore replace this method with an empty
function, rather than evaluating a potentially expensive statistics
panel that nobody sees.

## Implementation and guard

The existing simulator now accepts optional `NO_STATS_PANEL=1`.
It runs the original game initialization **first**, then installs the
empty implementation. The flag is rejected unless `UI=0`.

This is independent of the existing `NO_PANEL=1` (which omits a
different multiplier/combat-log panel); it preserves all serialized
`combatLog` entries and therefore can be checked with the
**full** save-state SHA-256. It is off by default.

## Preliminary local A/B

The available private reference save, original decoded game source,
`DIRECT_CONTEXT=1`, `UI=0`, `RENDER=0`, `SAVE=0` and
`STEP=1000` were compared in fresh Node.js 22 processes.

| Simulated duration | Reference runs | Skipped panel runs | Median time reduction |
| --- | --- | --- | ---: |
| 0.5 h | 2.054 s, 1.990 s | 1.757 s, 1.824 s | **11.4%** |
| 2 h | 7.361 s, 7.284 s | 6.938 s, 6.975 s | **5.0%** |

**All full-state SHA-256 hashes matched** between reference and
candidate for each simulated duration. The two-hour hash was
`1b52b26c339cd6c9921c3142891024919dca9a245b823f9ffbfd528328dca502`.

These timings are for the **decoded game on an independent local
direct-context harness**, not the repository's fully optimized
engine. The user-hardware performance benefit cannot be inferred
without the integrated A/B.

The script `tools/compare-no-stats-panel.js` is the authoritative
benchmark for the public optimized engine. It alternates runs,
forces direct context by default (use `DIRECT_CONTEXT=0` to test
the separate vm context) and compares full SHA-256 at 0, 0.5, 1,
3 and 6 simulated hours.

## Reproduction

After regenerating the normal source transform chain through
`tools/hoist-reset-seeds.js`, run:

```bash
node --test tests/smoke.test.js

HOURS=6 REPEATS=3 node tools/compare-no-stats-panel.js \
  | tee benchmark-no-stats-panel.log

# Optionally compare under the old sandboxed vm context:
DIRECT_CONTEXT=0 HOURS=6 REPEATS=2 \
  node tools/compare-no-stats-panel.js \
  | tee benchmark-no-stats-vm.log
```

This feature intentionally does not change the default game
or the normal GUI behavior. The user should only activate it
inside trusted, fully headless simulations.


## Six-hour negative result and compiler-flag experiments

A later independent local **six-hour** A/B pair using the decoded
original source and the same direct-context harness returned:

| Mode | Wall seconds | Full-save state SHA256 |
| --- | ---: | --- |
| Original stats panel | **21.706** | `7e988f262ab57a...` |
| `NO_STATS_PANEL=1` | 22.232 | **same** |

The six-hour candidate was **2.4% slower** in this pair. There is
considerable execution noise; the result does not prove that the
optimization always hurts, but it **invalidates any claim of a
sustained 5–11% speedup** based solely on earlier short runs.
Consequently `NO_STATS_PANEL` remains disabled by default and
should not be enabled without a positive alternating six-hour
benchmark on the exact intended runtime and hardware.

Two additional V8 compilation options were investigated locally on
the direct-context backend:

- `--max-optimized-bytecode-size=262144`: one 0.5-hour trial
  was faster (2.104 s → 1.844 s), but in two alternating
  **two-hour** pairs the larger limit was slightly **slower**
  (reference median approximately 7.342 s vs 7.451 s).
- `--maglev`: the initial 0.5-hour trial was slower
  (2.173 s vs 2.104 s without Maglev).

These options preserve numerical state (they change compiler
optimization decisions, not game logic), but neither demonstrated
a reliable speedup. They are **not recommended** as a default
configuration. No 12-hour simulation was attempted, consistent
with the six-hour benchmark policy.
