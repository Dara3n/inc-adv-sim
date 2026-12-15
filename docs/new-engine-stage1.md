# New simulation engine — stage 1: independent lower-reset transition

The compact Prestige transitions now run in the headless simulator
alongside the original buyer. The corrected optimized chain matched the
original over 72,579 root buyer waves and 225 recursive waves in the
six-hour Armory 17 synthetic case. The buyer and combat loop still depend
on the original engine.

## Why this architecture exists

Earlier late-game runs reached approximately ×2500 real time, with
inconsistent whole-game gains from the first microoptimizations. Repeated
transforms on minified source can target code that has already changed.
The epoch-key experiment (#8) failed its exact source guard because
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

Recorded checkpoints retain the original JSON slot encodings for exact
reconstruction. The live Prestige transitions read and update the typed
columns without serializing slots inside the kernel. They project the
updated Decimal values back to the original engine at the call boundary.

The simulator keeps one column workspace across live Prestige transitions
and reuses its typed arrays until capacity must grow. It refreshes the
active rows at each boundary, including their sparse metadata, because
the original buyer can modify rows between calls. The live game state
still owns those writes.

The columns serialize their six Decimal slots together with sparse row
metadata. A test applies 300 new-layer transitions to one state instance,
then reloads its serialized rows and compares Decimal components and
metadata.

On the synthetic six-hour Armory case, three alternating pairs against
the previous core took median times of 10.34 and 10.00 seconds. The five
checkpoint hashes matched in every pair. The updated core also matched
the reference before and after all 72,579 root buyer waves, including
225 split-auto transitions handled by the core.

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

## Stage 5: independent saved-state reset effects for split-auto Prestige

The independent \`kernel/auto-global-reset.js\` ports the direct
saved-state effects of \`a0_0x2e6ede\` and its nested
\`a0_0x2eac57(Decimal(1))\` / \`a0_0x245104()\` functions:

- Respawn at floor one, reset \`blessedCounter\`, zero combat turns.
- Reset level and both experience fields to Decimal(1).
- Reset all hero \`currentHealth\` fields to Decimal(0).
- Recalculate \`heroAmountMultiplier\` from \`highestFloor\` and the
  layer's slot-6 perk flags, in the original call order.
- Append the **exact HTML combat-log message**, accounting for
  disabled combat logging, timestamps using the original imported
  \`lastTimeStamp\` and shift-on-length-15 semantics.
- Rebuild the **one deterministic enemy** for floor one using
  the original \`a0_0x1fc040\` constructor's formulas. This covers
  trial 2, Ascension layer-10 perks and lazy trial initialization.
  No RNG is used on the original floor-one branch.
- Optionally write \`floorPower\`, \`floorAmount\`, \`unitPower\` to a
  **separate transient runtime** object; these globals affect later
  combat ticks but are not part of serialized saves.

The module is called **before the upper reward addition** in
\`attemptSplitAutoPrestige()\` whenever \`context.gameState\` is
provided, preserving original operation order. It fails closed
if \`highestFloor < 1\` or if timestamped combat logs lack
\`lastTimeStamp\` (the first condition is outside the usual game
invariant). Rewards and eligibility are still calculated by
the standalone compact numeric recurrence, not by the game.

GitHub Actions uses \`tools/verify-original-auto-global-reset.js\`
to compile and execute the real original functions
\`a0_0x2e6ede\`, \`a0_0x2eac57\`, \`a0_0x245104\`,
\`addCombatLog\`, \`renderNumber\`, the enemy constructor and
trial/Ascension helpers, then compares them to the new module
over **800 cases**. Verified: **534 enabled / 266 disabled logs**,
**253 timestamped logs**, **3,252 heroes reset**, and exact
serialized state and component comparisons.

\`tools/verify-original-full-auto-prestige.js\` goes further:
it runs the **actual original \`a0_0x2e6ede\` function**, injecting
the exact same precomputed rewards on both paths, and compares
the resulting entire persisted fixture with
\`attemptSplitAutoPrestige\` plus \`context.gameState\`.
The original post-grant cache/UI/autosave helpers are explicitly
**NOOP stubs** in this scoped test; the persistent fields written
directly by the auto-prestige function and its respawn/hero helper
are real. Results on Node.js 22 and 24:

- **400** complete scoped auto-Prestige attempts, **154 granted**
  and **246 rejected**, all exactly matching.
- **6,201** Prestige rows and **37,206** component triples checked.
- **154 enemies** recreated, **456 heroes** reset and
  **11 timestamped combat logs** matched in the successful cases.
- All three original transient floor combat fields matched
  when a separate runtime object was provided.
- Generic CI also covers non-source fail-closed cases with
  \`tests/soa-auto-global-reset.test.js\`.

**Important limitation:** this is not yet a full-save hash or
a complete tick/buyer equivalence test. The original post-grant
\`a0_0x372a71\`, \`a0_0x12fe24\`, \`a0_0x576579\`,
\`a0_0x4b9c79\`, \`a0_0x57f0fd\`, \`a0_0x5e5080\` and
\`a0_0x4286f8\` callbacks were stubbed in this verification;
the manual Prestige new-layer path still has clock and stats
bookkeeping outside the candidate. A later real game tick can
also depend on transient globals not yet modeled.

There is **no claim of any wall-clock acceleration** yet:
this code still performs original Decimal arithmetic and
maintains wire serialization side-by-side with compact numeric
columns. The next performance gate is to remove this duplication
and execute whole buyer/event transitions from the compact state.

---

## Stage 6: manual new-layer tick, stats and shared globals

The independent \`kernel/manual-unlock-clock.js\` ports the entire
directly persisted portion of the **new manual Prestige layer**
bookkeeping sequence:

- The five original \`a0_0x42cec0(0,2,4,9,26)\` stat resets;
  slot zero receives the tick clock **before** its advancement.
- The timer returned by \`a0_0xb6dc4d()\`: normal 2,000 ticks,
  or, with perk 11, the exact \`perkPoints ^ -0.1\` formula
  with a minimum 500 ticks / high-perkPoints clamp.
- \`tickClock += delta\`, \`tickCounter -= delta\`, and
  \`lastAutoUnlockTime = tickClock\`, preserving JS number arithmetic.
- The original game shared-global \`i==23\` special case:
  one stat-reset call resets \`i\` instead of its stat.
  The independent engine models this in \`runtime.globalI\`,
  distinct from serialized state.

If \`attemptManualNewLayer\` is given a full \`gameState\` and
\`runtime.globalI\`, it **resolves four unlock-perk flags from the
saved \`gameState.perks\`**, rather than requiring caller-supplied
Boolean answers. It then appends the compact new row and option data,
executes the new bookkeeping kernel, and sets row[18] to the
**advanced** tick clock (not the clock at which the reward was
calculated). When neither is supplied, the previous numeric-only
new-layer path remains available.

The source-level integration test
\`tools/verify-original-manual-unlock-clock.js\` executes the exact
manual Prestige bookkeeping statements and the actual
\`a0_0x42cec0\`, \`a0_0xb6dc4d\` and \`a0_0x340403\` functions
against the standalone implementation.

**850 source-level cases** passed on Node 22 and 24, including
**365 perk-11**, **75 clamp-to-500**, **106 global-i special**,
**170 absent-stats** and **680 existing-stats** cases.
The serialized saved-state fields and Decimal stat components match
exactly. The unlock-composition test also exercised **45** calls with
persisted \`gameState\`, including **9** new-layer creations, using
internally resolved perk flags and verifying clock advancement and the
post-advance new-row timestamp. A generic independent test in
\`tests/soa-manual-unlock-clock.test.js\` also covers fail-closed paths.

## Stage 7: integrated manual Prestige through the lower-layer resets

`attemptManualPrestigeCore` composes the reward calculation, respawn,
existing-layer reward or new-layer initialization, and lower-layer
resets. A new layer advances the unlock clock before the kernel stamps
the new layer and all reset layers. The original hero reset leaves the
shared index at the hero count, so a save with 23 heroes exercises the
special stat reset during an unlock.

`tools/verify-original-full-auto-prestige.js` compares SHA-256 of the
entire serialized fixture after the original manual function reaches its
first post-reset callback. Both paths use the same reward input for
this comparison. `tools/verify-original-prestige-rewards.js` checks
reward calculation separately. The manual comparison covers existing
layers, new layers, missing rewards, and reset transfers, plus the
binary Decimal components and transient combat values. It also checks
that invalid unlock inputs leave the compact and saved state intact.

## Stage 8: Prestige inside live buyer waves

`SOA_RESET=1` selects a generated engine that runs the compact lower
reset at the original call sites. `SOA_PRESTIGE_CORE=1` also attempts the
compact manual and split-auto Prestige effects after the original action
checks. The compact path verifies the original reward before applying
its results to the live rows. Unsupported inputs or a different reward
leave those effects to the reference path. Both paths use the existing
post-reset cache refresh, time accounting and recursive buyer.

The public integration tests use deterministic synthetic saves. They
compare the entire save before and after each root buyer wave and
require that the appropriate compact path ran. The recursive scenario
exercises a manual Prestige unlock. The Armory 17 scenario exercises
split-auto Prestige. Both reported identical full save hashes with the
compact engine enabled.

In the six-hour Armory 17 run, the compact core handled all 225
automatic Prestige transitions. The before and after hashes matched
at every root buyer wave.

The reward test now compares the generated reuse optimization with the
original computation. Caching individual stat costs preserves the order
of each addition. The previous grouped sum rounded a layer reward
differently in the source-level test.

The longer comparison exposed a stale Prestige cache when a recursive
buyer changed the rows within the same simulation step. The cache now
checks the internal clock and the numeric inputs read by the Prestige
query. Each caller gets a separate rewards array because the buyer can
zero individual entries. Cache hits also refresh Ascension statistics
whenever the source query would do so.

`FAST_COST_LAYER1=1` uses the pinned Decimal library's arithmetic order
for positive, normalized layer-one stat costs and retains the original
calculation for other values. The test compares over 100,000 inputs
through that path, including the floating-point overflow boundary.
It also matched all 72,579 waves in the six-hour Armory 17 synthetic
case. Two paired runs on the corrected chain had medians of 10.38 and
9.52 seconds with matching hashes at every checkpoint. The feature
remains opt-in while it is evaluated on other saves.

`CACHE_STAT_COST=1` stores up to 4,096 stat costs. Each lookup checks
the exact magnitude and layer, including when two values map to the
same slot. Two paired runs matched the original hashes and took a
median of 11.55 seconds without the cache and 11.08 seconds with it.
It also matched all 72,579 waves and remains opt-in.

Enabling the compact core, the layer-one calculation and the stat-cost
cache together preserved all five checkpoint hashes across two pairs
of runs. Both medians rounded to 11.77 seconds. This combined setting
showed no overall time saving in the Armory 17 synthetic case.

## Benchmark with the local save

With Node.js 24.18.0, two alternating pairs in the direct context
reached a median of 15.52 seconds for the corrected reference and 12.00
seconds with `--tuned` over six simulated hours. The five checkpoint
hashes matched in each pair. The original, corrected reference and tuned
chain also matched before and after all 18,262 root buyer waves. The tuned
preset applies the Decimal
shortcuts for scalar operations and already normalized components. It
also skips the Ascension progress display calculation, reuses the
previous multibuy cost and enables the layer-one cost path.
The fast Ascension cache checks its inputs directly, including the layer
modifier in slot 11, while preserving the original statistics updates.

`--tuned-power` compares `--tuned` with `FAST_DECIMAL_POW=1` added.
The shortcut evaluates common positive powers on Decimal layers zero
through two in the same arithmetic order as the pinned library, including
promotion on overflow. Three alternating six-hour pairs with the local
save and direct context took median times of 12.34 seconds for `tuned` and
10.75 seconds for `tuned-power` (2,009 times real time). All five state
hashes matched in each pair. The comparison also matched before and after
all 18,262 root buyer waves in the six-hour run and all 3,087 root waves
in a one-hour run with a different RNG seed.

`--tuned-rewards` adds `CACHE_REWARD_FACTORS=1` to `--tuned-power`.
It reuses Ascension age factors by row and exact elapsed time, preserving
the original order of multiplications. The Ascension denominator and
scale tables check the exact Decimal components of their modifiers before
reusing layer values. The existing Prestige denominator cache stores the
reciprocal used by Decimal division. Division by 100 also reuses its
reciprocal. Three alternating six-hour pairs with the local save took
median times of 10.17 seconds for `tuned-power` and 8.97 seconds for
`tuned-rewards` (2,408 times real time). All five state hashes matched in
each pair. The state matched before and after all 18,262 root buyer waves
and all 3,087 root waves in a one-hour run with a different RNG seed.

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
3. Saved-state split-auto Prestige core (respawn, experience,
   hero multiplier, first-floor enemies, logs) is now source-tested.
   The manual Prestige core also matches the saved-state hash through
   the lower-layer resets. Extend the candidate through the post-grant
   helpers and remaining tick runtime, then require full-save equality
   after complete event steps.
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
