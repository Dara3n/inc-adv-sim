# New simulation engine — stage 1: independent lower-reset transition

**Status: lower resets, upper rewards, numeric Prestige recurrence, existing-layer split-auto transitions, and manual new-layer initialization independently verified against original game source on Node 22/24. Full game/buyer/event engine pending.**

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

## Stage 3: independent Prestige-point recurrence and split-auto transitions

The new \`kernel/prestige-rewards.js\` **independently calculates**
available Prestige Points for every layer. It does not import the
original \`getAvailablePrestigePoints()\` function. Inputs are
\`PrestigeColumns\`, the current game level, numeric Ascension metadata,
trial 5, the resolved Armory 17 flag, and the Prestige timestamp.
It derives layer scaling, denominators, current/previous contributions,
stat costs, rebate exponents, cooldown, clamping, and unlock threshold
from the given state, preserving original Decimal call order.

The original getter also initializes some options/trials and updates UI
progress. Those incidental side effects are **not** modeled in this
numeric pure function. In particular \`armory17\` must be supplied as
an already-resolved Boolean (its game lookup may mutate options).

\`kernel/prestige-transition.js\` composes that calculation with the
already-independent upper award and lower reset:

    computed reward -> split-auto eligibility -> upper Decimal.plus ->
    transfer perk check -> reset every lower layer

This is a **full Prestige-row substate transition**, not a full
game state transition (heroes, level, experience, combat and outside
effects still belong to the original game). It never asks the game for
a reward or purchase decision.

The actual original \`getAvailablePrestigePoints\` function, extracted
from the pinned \`gniller-literals.js\`, has been run side by side
with the independent implementation under deterministic fixtures.
The test compiles the original getter and original \`a0_0x2e6ede\`
function themselves; browser/combat callbacks are no-ops when
comparing the strictly scoped Prestige-row substate.

**Verified in GitHub Actions on Node.js 22 and 24:**

- **320** independently computed reward scenarios, **7,358**
  layer-level numeric rewards matching \`sign/layer/mag\` exactly,
  plus serialized equality. Inputs include Ascension perk variations,
  trial 5, Armory 17, cooldown, various level/Decimal regimes.
- **303** one-event original versus independent Prestige-row
  transitions, **143** actual Prestige grants, **6,987** rows compared,
  including positive and zero-transfer cases.
- **38** persistent sequences comprising **456** consecutive
  Prestige-row transition attempts, **227** successful grants and
  **13,272** compared rows. The compact state is retained between
  events, rather than re-imported from the original after each event.
- A **diagnostic-only** 600-layer scan cap prevents synthetic
  non-convergent cases from hanging CI. It is not enabled when
  \`computeAvailablePrestigePoints\` is used normally.

## Stage 4: independent initialization of new Prestige layers

\`PrestigeColumns.appendNewLayer(...)\` grows the typed columns while
retaining exact old numeric components. It initializes new row slots
0–18 with the same four resolved perk flags and preceding-row metadata
semantics as the original manual new-layer branch. It also creates
\`options[21][upper]\` when needed and preserves existing custom
options. Slots absent in the original (including slot 15 and
conditionally 16/17) remain undefined, not silently turned into
numeric zero.

\`attemptManualNewLayer(...)\` first computes its own numeric reward
and checks whether the next layer is available. If it is, it
constructs the new row and per-layer options independently.
It still requires the four trial/perk flags to have been resolved
by its caller.

For differential verification, \`tools/verify-original-prestige-unlocks.js\`
runs the **actual game initialization block**, extracted from the
manual Prestige function (excluding later global refresh calls),
and compares it to the independent kernel.

- **420** real-original-code new-layer constructions matched,
  including **39,606** numeric component comparisons,
  existing and new option rows, layer zero, and perk combinations.
- **90** independent reward-to-new-layer composition checks,
  of which **24** created a new layer.
- No local/private save execution required.

The new engine **does not yet** implement the rest of the manual
Prestige function: eligibility side effects, trial-dependent other
state resets, time-accounting, combat/experience recalculation and
recursive purchasing. These must be ported before comparing a full
game-save hash at individual event boundaries.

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

1. Compact numeric state, independent lower resets, upper-row
   rewards, full numeric Prestige-point recurrence and split-auto
   Prestige-row transitions now pass source-level differential tests.
2. Manual new-layer initialization and its `options[21]` metadata
   also pass real-source checks; resolve trial/perk lookup side effects
   inside the candidate rather than using caller-supplied flags.
3. Extend the candidate to model **the rest of the game state**:
   experience, combat/hero resets, clock bookkeeping, and dependent
   callbacks. Require full-save equality after complete event steps.
4. Port the complete auto-buyer purchase loop (including trial 17),
   recursive resets and automatic new-layer unlocks. Compare full
   save SHA-256 after every root buyer wave.
5. Store the full wave's numeric state solely in SoA and convert
   to game-compatible objects **only at external boundaries**.
6. Replace the Decimal arithmetic for common numeric regimes
   with exact branch-equivalent scalar operations, retaining
   fallback for rare ranges; verify component-level bit equality.
7. Only then benchmark whole-game savings against the ~8.5s/6h
   baseline and evaluate whether ×10000 is feasible.

The gates matter: optimizing an isolated reset operation by ×8
previously changed the whole-game runtime by roughly 0%.
Therefore speed will be assessed only on the complete transition
engine, once it can run independently.
