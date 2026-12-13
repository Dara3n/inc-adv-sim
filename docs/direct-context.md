# Direct V8 execution: an opt-in faster headless backend

## Design

The default simulator creates a separate V8 context:

```js
const context=vm.createContext(vm.constants.DONT_CONTEXTIFY);
vm.runInContext(gameSource,context);
```

With `DIRECT_CONTEXT=1`, it instead executes the original game scripts
in Node's **main V8 global context** using `vm.runInThisContext`.
The simulator still loads the same source, uses the same browser API
stubs and `Date` hooks, steps the simulation at the same timestamps,
and serializes the same save object. No approximate arithmetic, skipped
events or changed game rules are introduced.

It must be a **separate Node process per independent run**. A game
script may modify global variables and definitions; the module is not
designed to initialize multiple independent games in the same process.

Node.js 22 has a read-only `navigator` accessor. In direct mode,
the simulator installs each browser stub with
`Object.defineProperty(..., configurable:true)` instead of
`Object.assign`. It also captures the original `console.log` and
`console.error` functions before the game scripts run, so BENCH and
loading diagnostics remain visible even if the game replaces the
global `console` object.

**Security:** direct execution exposes the process's Node global
environment to the loaded game source. **Only enable it for a source
you trust and have inspected.** A separate `vm.Context` provides
namespace isolation but the `node:vm` module is *not* a security
sandbox for untrusted code either (see the official Node.js documentation).

## Preliminary local benchmarks

The same local, privately supplied save and generated reset-seed
optimized game source were run alternately from fresh Node.js 22
processes with `STEP=1000`, `RENDER=0`, `UI=0`, `SAVE=0`
and identical optimizations. All complete-save hashes matched.

**One simulated hour, three alternating runs per mode:**

| Mode | Seconds (observed) | Median |
| --- | --- | ---: |
| Separate `vm` context | 5.898, 4.369, 4.400 | **4.400 s** |
| Node main context | 4.186, 3.150, 2.809 | **3.150 s** |

The median reduction was **28.4%**. The first run of each mode
appears sensitive to JIT warmup/CPU load and the observed variance is
substantial.

**Six simulated hours, one complete run per mode:** separate V8 context
20.822 s; direct context 12.370 s (40.6% less elapsed time).
Hashes matched exactly at 3 and 6 simulated hours. These timings
were measured in a local test harness with the same model execution
path but are **not** a substitute for running the new public simulator
in the user's environment.

**Twelve simulated hours:** direct mode took 27.781 s and produced
the previously validated exact-save hash
`2e3e2cefd3599ed80408e0...` with 104 Prestige Layers.
A previous separate-context twelve-hour test reached the same hash.
This confirms observed final-state equivalence over that window,
but it is not a universal proof for all game versions or saves.

The script `tools/compare-context.js` runs the **actual public
simulator**, with each mode in a fresh process, and requires complete
save SHA-256 equality at 0, 0.5, 1, 3 and 6 simulated hours.
Its speed result is the one to trust for the user's hardware.

## Reproduction

Generate the game source chain through
`tools/hoist-reset-seeds.js`, then run:

```bash
node --test tests/smoke.test.js
HOURS=6 REPEATS=3 node tools/compare-context.js
```

The benchmark defaults to `FAST_MUL=0`, enables all previously
verified source and cache optimizations including
`RESET_SEED_HOIST=1`, uses `STEP=1000` and checks hashes at
several checkpoints. Its reported elapsed time includes periodic
hashing/serialization; disable `HASH=1` for final best-case
throughput measurements.

## Limitations and next work

- A main-global backend is inherently unsuitable for arbitrary
  untrusted game source.
- The game can modify Node globals. Use one process per independent
  simulation and keep sensitive secrets out of its environment.
- On the user's computer, repeat the A/B to control CPU governor,
  thermal and background workload effects.
- A fast exact JS execution backend does not solve the remaining
  large computational cost of buyer-wave updates. For ×10,000,
  research a coarse-grained typed-array native/event kernel rather
  than calling a native math library once per Decimal operation.
