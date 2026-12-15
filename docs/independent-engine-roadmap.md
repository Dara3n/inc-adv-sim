# Independent engine development plan

## Goal

Build a simulator that reproduces Incremental Adventures without running the original engine. Preserve exact state and event transitions, then target six simulated hours in at most 2.16 seconds (10,000× real time).

The current documented reference is 8.97 seconds for six hours (about 2,408×). The original game remains the differential oracle while subsystems are replaced.

## Phase I: stable reference and differential verification

1. Keep `main` as the immutable reference for the current development series. Keep PR #9 as the experimental integration branch, record known equivalent configurations, timings and hashes, and keep engine changes distinct from benchmark improvements.
2. Make differential replay the primary validation path. Use identical input saves and RNG seeds, compare state at event boundaries and checkpoints, report the first divergent event and differing fields, and retain short and long scenarios for initial saves, advanced Prestige, recursive buyers, Armory 17, Ascension, Trials, bonuses and prolonged simulation.

## Phase II: persistent state

3. Introduce a persistent internal state covering Prestige, resources, heroes, enemies, Ascension, clocks, automation settings and other future-affecting values. Store Decimal components in typed columns where appropriate.
4. Load once, run multiple transitions on the same state and serialize at the boundary. Demonstrate hundreds of consecutive Prestige transitions without reconstructing the state.

## Phase III: independent game rules

5. Move Prestige rewards, resets, new-layer creation and auxiliary effects into the persistent state, including trials, perks and Ascension modifiers.
6. Implement the automatic buyer in `kernel/auto-buyer.js`. Preserve costs, priorities, purchase modes, nested Prestige purchases, recursive calls and operation order. Prove a whole buyer wave matches without calling the original buyer.
7. Replace combat, experience, enemy generation, Ascension, Transcension, Trials, passive bonuses, timers and automation incrementally.

## Phase IV: independent engine

8. Build `kernel/engine.js` with the same event ordering as the original: timers, combat, experience, automation, purchases and Prestige checks.
9. Validate start, event, transition, checkpoint and final state, including random state and future-affecting internal values, across the reference saves.

## Phase V: optimize the independent engine

10. Profile CPU and allocation costs before optimizing the new engine.
11. Specialize Decimal arithmetic against exact sign, layer and magnitude component tests.
12. Track dependencies, invalidate derived values on input changes and update only affected layers.

## Phase VI: event-driven simulation

13. Identify the next possible state-changing event and skip intervals only when exact equivalence can be demonstrated.
14. Use a hybrid loop, retaining exact step processing for complex interactions and applying event jumps only to proven cases.

## Phase VII: final validation and integration

15. Compare repeated 1-hour, 6-hour, 24-hour and 1-week runs with timings and exact state equivalence. Targets at 10,000× are 0.36, 2.16, 8.64 and 60.48 seconds respectively.
16. Consolidate the stable engine, tests, benchmarks, documentation and strategy interface before final integration.

## Pull request sequence

Keep PR #9 as the reference integration. Split follow-on work into small proposals for persistent state, independent Prestige, the buyer, combat and clocks, the full loop, arithmetic, incremental dependencies, event jumps, then final integration. Numbering is provisional.

## Working principle

Implement and verify game rules before optimizing them. Preserve the original engine as an oracle until the independent engine passes the complete differential suite.

## Progress

- Step 1: the plan now records the public `main` reference as `6cc90591fe46a917b384b38a629786c6ed4c5b2d` and the experimental PR #9 head as `6eab915f0e6b5e501088b9c880546113e8bd45dd`. `docs/new-engine-stage1.md` records benchmark configurations and exact-state evidence.
- Step 2: the event-by-event buyer oracle and deterministic synthetic fixtures are present. Expand coverage with advanced Ascension, Trials, bonuses and 24-hour scenarios as fixtures are established.
- Step 3: in progress. The live Prestige adapter reuses a single SoA workspace and typed buffers between transitions. The Prestige state can serialize rows with exact Decimal components and sparse metadata. A test runs 300 layer transitions on one instance, then reloads and compares the serialized rows. Full game-state ownership and final-save serialization remain open.
- Step 4: partially verified for Prestige rows. The live adapter reuses the same columns across transitions. It refreshes from the original rows at each boundary until the buyer also writes to internal state.
- Steps 5–16: pending.
