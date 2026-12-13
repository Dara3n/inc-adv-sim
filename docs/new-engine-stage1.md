# New simulation engine — stage 1: independent lower-reset transition

**Status: real source reset loops (240 cases) and upper-row reward expressions (480 cases) independently verified on Node 22/24; full buyer/event engine pending.**

## Why this architecture exists

The original browser game's late-game engine is already approximately
×2500 real-time, and microoptimizations after the optimized baseline
have not produced reproducible whole-game gains. Repeated transforms
on minified source also risk optimizing code that has already changed:
the epoch-key experiment (#8) failed its exact source guard because
`hoist-prestige-table-keys.js` had already moved String key
construction outside the Prestige layer loop.

Rather than add more replacements to a 607kB generated game module,
this branch creates an independently executable numeric state kernel.

## Implemented

`kernel/prestige-columns.js` contains `PrestigeColumns`: a compact
numeric matrix of **6 Decimal slots per Prestige layer**, stored as
three `Float64Array` columns for `sign`, `layer`, and `mag`. Metadata
outside the six slots is retained separately, in particular each
row's transfer-perk flag (slot 16) and reset timestamp (slot 18).

The first implemented operation, `resetLower(upper,mode)`, is the
**complete lower-row reset loop** shared by `prestige` (manual mode)
and `a0_0x2e6ede` (split auto mode), using the exact game rules:

1. The upper row's Prestige balance and timestamp have **already**
   been updated by the caller. The kernel doesn't decide when or
   how many Prestige Points to grant.
2. Transfer occurs in manual mode when `row[16] == 1`, or in the
   split auto mode when `row[16]` is defined.
3. If transfer is enabled, start from upper balance and add **five**
   `getPrestigePointsFromStatUpgrades`-equivalent values in order:
   for positive stat upgrades, `floor(stat.pow(Decimal(2.5)))`; else
   zero. These operations still use original `break_eternity` Decimal
   semantics, not an approximate implementation.
4. Write the resulting balance to every lower row, clear its five
   purchased stat slots to Decimal zero, and propagate the upper
   reset timestamp to lower row slot 18. Other metadata is retained.

Decimal binary64 components are captured directly from the real
runtime. **We do not reconstruct inputs from their JSON strings**,
which can round the magnitude and change game decisions.

The first implementation stores original JSON slot encodings alongside
the typed components, solely for byte-equivalent checkpoint
reconstruction. Removing this duplication requires a later
fully standalone serializer.

## No-local-work source integration

The new `.github/workflows/public-game-integration.yml` checks out
the pinned public 2023 game source at commit
`595baa2ed66906d19d5c61e0f3f840a2cc0ff24a` and validates its
Git blob IDs before executing any transforms. `gniller-min.js` is
627,603 bytes, matching the expected original version.

It regenerates all eleven original source transforms and the reset-loop
diagnostic source directly in CI on Node.js 22 and 24. The test
`tools/verify-original-reset-loops.js` then extracts and executes
**the real final-game lower-row reset loops** (manual and auto) as
independent reference functions. It compares those against both the
instrumented probe and the new typed-array state kernel.

**Validated:** 240 real-code resets (120 manual, 120 auto),
240 before/after probe captures verified, 20,160 Decimal component
comparisons, 140 transfer-positive and 100 zero-transfer cases;
no mismatches. Flags cover `undefined`, `null`, `0`, `1`, `'1'`
and `2`, plus several reset depths and large layered Decimals.

This removes the need to have the user execute these source-level
logic tests on their machine. It is not a full-game test from a
specific imported save, and it does not yet validate the new buyer
or event engine, which do not exist.

### User interaction policy

Prefer running pinned public-game tests in CI. Ask for local execution
only if validation requires state or environment not reproducible from
the public source and deterministic fixtures. Do not equate public
source logic validation with complete-game/savefile equivalence.

---

## Stage 2: independently execute upper Prestige rewards

The same `PrestigeColumns` implementation now exposes
`awardUpper(upper,reward,timestamp,mode)`. It performs the
original `Decimal.plus` operation on the upper-row balance and
updates the exact upper-row timestamp. The reward is passed as
`sign/layer/mag` binary64 components, rather than being parsed
from a JSON string.

Two source branches are supported:

- `auto`: successful split-auto Prestige reward.
- `manualExisting`: manual Prestige on an **already-existing**
  upper layer, where the original game adds the gained points.

Creating a **new** manual Prestige layer remains out of scope:
that original branch initializes extra fields, updates options,
and mutates gameplay clocks; treating it as an addition would
be incorrect.

`tools/build-upper-reward-probe.js` instruments the exact
`Decimal.plus` and timestamp statements in those two game
branches. It reads `gniller-reset-slice-probe.js` and emits
`gniller-reset-upper-reward-probe.js`. For manual Prestige,
the probe deliberately skips the new-layer initialization path.
`tools/verify-upper-rewards.js` checks captured upper rewards
against the independent SoA implementation. The existing
`run-reset-slice-check.js` orchestrator now captures and verifies
**both** lower resets and upper rewards in the same optional
single local run.

More importantly, this stage is independently tested in CI
against a pinned copy of the real original minified game
and its original `break_eternity` library:

- `tools/verify-original-upper-rewards.js` extracts and runs
  the actual upper-row assignment and timestamp expressions,
  compares original versus instrumented hooks, and then compares
  each result with the independent typed-array kernel.
- **480 real-source upper rewards** (240 auto, 240 manual-existing)
  passed, including **41,040 exact Decimal component checks**
  and corresponding serialized-value comparisons.
- `tests/soa-real-decimal.test.js` exercises **1,000**
  deterministic input configurations with the real
  `break_eternity`, verifying 1,000 lower-reset and 1,000
  upper-reward results across ordinary and layered numbers.
- Latest GitHub Actions on Node.js 22 and 24 succeeded;
  those tests require **no user save or local execution**.

The original game still computes the *size* of the gained reward.
The new kernel currently receives that exact Decimal value as
a numeric component triple. Thus the reward is independently
**applied**, but the gain calculation and eligibility decision
have **not yet** been ported.

---

## Test against REAL game transitions

`tools/build-reset-slice-probe.js` instruments the exact `for` loop
boundaries within the **final** generated
`gniller-reset-seed-hoist.js` (not a pre-hoist intermediate).
It emits a diagnostic-only `gniller-reset-slice-probe.js`.
The original game still computes every reset in its normal order.

`simulator/ia-native-active.js` accepts `RESET_SLICE_PATH` and
`RESET_SLICE_MAX`. It records the actual before/after Prestige rows
**only around this inner loop**, excluding later recursive buyers,
render updates and other gameplay. Snapshots include all original
row JSON and the live `sign/layer/mag` fields of the 6 numeric slots.
The defined-vs-null status of row[16] is recorded separately,
because JSON serialization erases `undefined`.

`tools/verify-reset-slices.js` reads the private JSONL stream,
loads each before-state into typed arrays, independently executes
the reset kernel, and checks **every row's JSON serialization AND
every numeric component** against the after-state. It reports
the first differing event/row/slot. Full-save hash parity of the
diagnostic versus the standard engine is checked separately.

`tools/run-reset-slice-check.js` orchestrates: all known baseline
generators, diagnostic generator, reference run, probed run, full-save
SHA-256 equality, and independent kernel replay. Default 0.1h and
80 captured reset loops. Temporary state-containing JSONL files
are deleted automatically unless `KEEP_RESET_SLICES=1`.

From the repository root on the architecture branch:

    node --test tests/soa-reset-slice.test.js
    HOURS=0.1 RESET_SLICE_MAX=80 node tools/run-reset-slice-check.js

Use `GAME_DIR` and `SAVE_FILE` environment variables if needed.
Never commit generated game sources, save.txt, or trace files.

## What is NOT done

- This **is not a standalone full buyer wave**. The original
  engine still decides purchases, unlocks, upper-layer reward
  amounts, recursive calls, Ascension and other side effects.
- The kernel computes its arithmetic with the real Decimal library,
  which creates temporary objects. No meaningful full-game speedup
  has yet been demonstrated or claimed.
- SHA-256 parity checks the serialized save, not all transient
  globals, random state, or off-save UI state.
- A low-layer reset trace tests only exact input states encountered
  during one player's simulation; other flags and game phases need
  further coverage.

## Next architecture milestones

1. Source-level lower reset and existing-layer upper reward
   differential checks are complete; the user's first 80 captured
   real reset events also passed.
2. Port the eligibility decision, **reward calculation**, and
   new-layer initialization. Only then will the reward flow be
   independent of the original engine.
3. Port the trial-17 purchase loop. Require complete-state exact
   equality after every root automatic buyer wave.
4. Store the full wave's numeric state solely in SoA and convert
   to game-compatible objects **only at external boundaries**.
5. Replace the Decimal arithmetic for common numeric regimes
   with exact branch-equivalent scalar operations, retaining
   fallback for rare ranges; verify component-level bit equality.
6. Only then benchmark whole-game savings against the ~8.5s/6h
   baseline and evaluate whether ×10000 is feasible.

The gates matter: optimizing an isolated reset operation by ×8
previously changed the whole-game runtime by roughly 0%.
Therefore speed will be assessed only on the complete transition
engine, once it can run independently.
