'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const base = path.resolve(__dirname, '..');
const gameDir = path.join(base, 'incremental-adventures');
const save = path.resolve(process.env.SAVE_FILE || path.join(base, 'save.txt'));
const engine = path.join(base, 'simulator', 'ia-native-active.js');
const required = ['lodash.min.js', 'break_eternity.min.js', 'aes.js', 'gniller-min.js'];
const fixturesAvailable = fs.existsSync(save) && required.every(file => fs.existsSync(path.join(gameDir, file)));

test('simulator parses as valid JavaScript', () => {
  const result = spawnSync(process.execPath, ['--check', engine], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
});

test('headless smoke test emits BENCH state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const result = spawnSync(process.execPath, [engine, gameDir, save, '0.001'], {
    cwd: base,
    env: {...process.env, UI: '0', SAVE: '0', STEP: '1000'},
    encoding: 'utf8',
    timeout: 60000,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const benches = result.stdout.split(/\r?\n/).filter(line => line.startsWith('BENCH ')).map(line => JSON.parse(line.slice(6)));
  assert.equal(benches.length, 2);
  assert.equal(benches[0].hours, 0);
  assert.equal(benches[1].hours, 0.001);
  assert.equal(benches[0].state.AP.length, 5);
  assert.ok(benches[1].state.PL >= benches[0].state.PL);
});


test('predecoded game engine matches original state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const generated = spawnSync(process.execPath, [path.join(base, 'tools', 'predecode.js'), gameDir], {
    cwd: base, encoding: 'utf8', timeout: 30000
  });
  assert.equal(generated.status, 0, generated.stderr || generated.stdout);
  const run = literals => {
    const result = spawnSync(process.execPath, [engine, gameDir, save, '0.01'], {
      cwd: base,
      env: {...process.env, UI: '0', SAVE: '0', STEP: '1000', HASH: '1', LITERALS: literals ? '1' : '0'},
      encoding: 'utf8', timeout: 60000,
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const entries = result.stdout.split(/\r?\n/).filter(line => line.startsWith('BENCH ')).map(line => JSON.parse(line.slice(6)));
    assert.equal(entries.length, 2);
    assert.match(entries.at(-1).stateSHA256, /^[0-9a-f]{64}$/);
    return {state: entries.at(-1).state, stateSHA256: entries.at(-1).stateSHA256};
  };
  assert.deepEqual(run(true), run(false));
});


test('developer tools parse as valid JavaScript', () => {
  for (const file of ['predecode.js', 'profile-report.js', 'compare-decimal.js', 'hoist-prestige.js', 'compare-cache.js', 'diff-state.js', 'prestige-denominators.js', 'prestige-scales.js', 'prestige-bonus-reuse.js', 'remove-prestige-ui.js', 'probe-passive-stability.js', 'probe-auto-purchases.js', 'fast-stat-inverse.js', 'check-fast-inverse.js', 'compare-fast-inverse.js', 'prestige-batch-prototype.js', 'compare-prestige-ui.js', 'compare-no-panel.js', 'memoize-buyer-config.js', 'compare-buyer-memo.js', 'hoist-buyer-costs.js', 'compare-buyer-cost-hoist.js', 'hoist-buyer-budget.js', 'hoist-prestige-table-keys.js', 'compare-buyer-kernel.js', 'hoist-reset-seeds.js', 'compare-reset-seeds.js', 'compare-context.js', 'compare-no-stats-panel.js', 'compare-headless-candidates.js', 'reuse-multibuy-old-cost.js', 'compare-multibuy-old-cost.js', 'reset-soa-prototype.js', 'compare-buyer-wave-traces.js', 'analyze-buyer-corpus.js', 'inspect-buyer-corpus.js', 'prefix-reset-prototype.js', 'check-cost-layer2.js', 'compare-cost-layer2.js', 'fast-decimal-mul.js', 'check-decimal-mul.js', 'compare-fast-mul.js', 'compare-next.js', 'compare-trajectories.js']) {
    const script = path.join(base, 'tools', file);
    const result = spawnSync(process.execPath, ['--check', script], {encoding: 'utf8'});
    assert.equal(result.status, 0, file+': '+result.stderr);
  }
});


test('hoisted prestige calculation matches complete state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const built = spawnSync(process.execPath, [path.join(base,'tools','hoist-prestige.js'),gameDir],{
    cwd:base,encoding:'utf8',timeout:30000
  });
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run = hoist => {
    const result = spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',HOIST:hoist?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout);
    const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH ')).map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(true),run(false));
});


test('prestige same-timestamp cache preserves full save state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const run = enabled => {
    const result = spawnSync(process.execPath, [engine, gameDir, save, '0.5'], {
      cwd: base, encoding: 'utf8', timeout: 120000,
      env: {
        ...process.env, UI: '0', SAVE: '0', STEP: '1000',
        LITERALS: '1', HOIST: '1', HASH: '1', RNG_SEED: process.env.RNG_SEED ?? '8128',
        CACHE_PRESTIGE: enabled ? '1' : '0'
      }
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const entries = result.stdout.split(/\r?\n/)
      .filter(s => s.startsWith('BENCH ')).map(s => JSON.parse(s.slice(6)));
    assert.equal(entries.length, 2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(true), run(false));
});


test('state diff distinguishes telemetry from gameplay', () => {
  const os = require('node:os');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ia-diff-'));
  const aFile = path.join(temp,'a.json');
  const bFile = path.join(temp,'b.json');
  const script = path.join(base,'tools','diff-state.js');
  try {
    fs.writeFileSync(aFile,JSON.stringify({stats:[1],combatLog:['a'],ascension:[[10]]}));
    fs.writeFileSync(bFile,JSON.stringify({stats:[2],combatLog:['b'],ascension:[[10]]}));
    let run=spawnSync(process.execPath,[script,aFile,bFile],{encoding:'utf8', env:{...process.env, FORCE_COLOR:'0', NODE_DISABLE_COLORS:'1'}});
    assert.equal(run.status,1,run.stderr);
    assert.match(run.stdout,/Different fields: 2/);
    run=spawnSync(process.execPath,[script,aFile,bFile,'--ignore-telemetry'],{encoding:'utf8', env:{...process.env, FORCE_COLOR:'0', NODE_DISABLE_COLORS:'1'}});
    assert.equal(run.status,0,run.stderr);
    assert.match(run.stdout,/Different fields: 0/);
    fs.writeFileSync(bFile,JSON.stringify({stats:[2],combatLog:['b'],ascension:[[11]]}));
    run=spawnSync(process.execPath,[script,aFile,bFile,'--ignore-telemetry'],{encoding:'utf8', env:{...process.env, FORCE_COLOR:'0', NODE_DISABLE_COLORS:'1'}});
    assert.equal(run.status,1,run.stderr);
    assert.match(run.stdout,/\$\.ascension\[0\]\[0\]/);
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
});


test('ascension cache preserves complete save state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const run = cacheAscension => {
    const result = spawnSync(process.execPath, [engine, gameDir, save, '0.5'], {
      cwd: base, encoding: 'utf8', timeout: 120000,
      env: {
        ...process.env, UI: '0', SAVE: '0', STEP: '1000',
        LITERALS: '1', HOIST: '1', CACHE_PRESTIGE: '0',
        HASH: '1', CACHE_ASCENSION: cacheAscension ? '1' : '0'
      }
    });
    assert.equal(result.status, 0, result.stderr || result.stdout.slice(-1000));
    const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length, 2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(true), run(false));
});


test('combined prestige and ascension caches preserve complete state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const run = (prestige, ascension) => {
    const result = spawnSync(process.execPath, [engine, gameDir, save, '0.5'], {
      cwd: base, encoding: 'utf8', timeout: 120000,
      env: {
        ...process.env, UI: '0', SAVE: '0', STEP: '1000',
        LITERALS: '1', HOIST: '1',
        CACHE_PRESTIGE: prestige ? '1' : '0',
        CACHE_ASCENSION: ascension ? '1' : '0', HASH: '1'
      }
    });
    assert.equal(result.status, 0, result.stderr || result.stdout.slice(-1000));
    const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length, 2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false,false), run(true,true));
});


test('prestige denominator cache preserves full save state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const built = spawnSync(process.execPath, [path.join(base,'tools','prestige-denominators.js'),gameDir],{
    cwd:base,encoding:'utf8',timeout:30000
  });
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run = denom => {
    const result = spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',HOIST:'1',
        CACHE_PRESTIGE:'0',CACHE_ASCENSION:'0',DENOM:denom?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('prestige scaling cache preserves full save state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const built = spawnSync(process.execPath, [path.join(base,'tools','prestige-scales.js'),gameDir], {
    cwd:base,encoding:'utf8',timeout:30000
  });
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run = scale => {
    const result = spawnSync(process.execPath,[engine,gameDir,save,'0.5'], {
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',HOIST:'1',
        DENOM:'1',SCALE:scale?'1':'0',CACHE_PRESTIGE:'0',CACHE_ASCENSION:'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('headless render skipping preserves state outside combat log', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const run = render => {
    const result = spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',HOIST:'1',
        DENOM:'1',SCALE:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
        RENDER:render, HASH_CORE:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    assert.match(entries.at(-1).coreSHA256,/^[a-f0-9]{64}$/);
    return entries.at(-1).coreSHA256;
  };
  assert.equal(run('1'),run('0'));
});


test('prestige bonus reuse preserves full save state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const built = spawnSync(process.execPath, [path.join(base,'tools','prestige-bonus-reuse.js'),gameDir], {
    cwd:base,encoding:'utf8',timeout:30000
  });
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run = reuse => {
    const result = spawnSync(process.execPath,[engine,gameDir,save,'0.5'], {
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',HOIST:'1',
        DENOM:'1',SCALE:'1',BONUS_REUSE:reuse?'1':'0',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',RENDER:'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});

test('component-key ascension cache preserves complete save state', {skip: !fixturesAvailable && 'requires local save.txt and game source files'}, () => {
  const run = fast => {
    const result = spawnSync(process.execPath,[engine,gameDir,save,'0.5'], {
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',HOIST:'1',
        DENOM:'1',SCALE:'1',BONUS_REUSE:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:fast?'1':'0',
        RENDER:'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('Decimal fast multiplication preserves complete save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built = spawnSync(process.execPath,[
    path.join(base,'tools','fast-decimal-mul.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(built.status,0,built.stderr||built.stdout);
  const differential = spawnSync(process.execPath,[path.join(base,'tools','check-decimal-mul.js'),gameDir],{
    cwd:base,encoding:'utf8',timeout:30000
  });
  assert.equal(differential.status,0,differential.stderr||differential.stdout);
  const run = fast => {
    const result = spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',
        RENDER:'0',FAST_MUL:fast?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('headless prestige progress skip preserves full save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built = spawnSync(process.execPath,[path.join(base,'tools','remove-prestige-ui.js'),gameDir],{
    cwd:base,encoding:'utf8',timeout:30000
  });
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run = skip => {
    const result = spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',HOIST:'1',
        DENOM:'1',SCALE:'1',BONUS_REUSE:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',RENDER:'0',
        FAST_MUL:'0',SKIP_PRESTIGE_UI:skip?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('closed-form passive Prestige batching agrees with exact integers', () => {
  const script=path.join(base,'tools','prestige-batch-prototype.js');
  const result=spawnSync(process.execPath,[script,'--integer-only'],{
    cwd:base,encoding:'utf8',timeout:30000
  });
  assert.equal(result.status,0,result.stderr||result.stdout);
  assert.match(result.stdout,/"assertions":315/);
  assert.match(result.stdout,/"status":"PASS"/);
});

test('passive-event probe preserves complete save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built=spawnSync(process.execPath,[
    path.join(base,'tools','probe-passive-stability.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run=probe => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.1'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',
        FAST_MUL:'0',RENDER:'0',HASH:'1',EVENT_PROFILE:probe?'1':'0'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1);
  };
  const reference=run(false),candidate=run(true);
  assert.equal(reference.stateSHA256,candidate.stateSHA256);
  assert.ok(candidate.eventProfile.events >= 0);
  assert.ok(candidate.eventProfile.maxConsecutiveUnchanged <= candidate.eventProfile.events);
});


test('auto-purchase instrumentation preserves complete save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built=spawnSync(process.execPath,[
    path.join(base,'tools','probe-auto-purchases.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run=probe => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.1'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',
        FAST_MUL:'0',RENDER:'0',HASH:'1',BUY_PROFILE:probe?'1':'0'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1);
  };
  const reference=run(false),candidate=run(true);
  assert.equal(reference.stateSHA256,candidate.stateSHA256);
  assert.ok(candidate.buyProfile.autoCalls > 0);
  assert.ok(candidate.buyProfile.totalBuys >= 0);
  assert.ok(candidate.buyProfile.layersWithPurchases >= 0);
  assert.ok(candidate.buyProfile.topLayers.length <= 12);
});


test('math representation profiling preserves complete save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const run = enabled => {
    const result = spawnSync(process.execPath,[engine,gameDir,save,'0.1'], {
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',
        FAST_MUL:'0',RENDER:'0',HASH:'1',MATH_PROFILE:enabled?'1':'0'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1);
  };
  const reference=run(false),candidate=run(true);
  assert.equal(reference.stateSHA256,candidate.stateSHA256);
  assert.ok(candidate.mathProfile.upgradeInverse.calls > 0);
  assert.ok(candidate.mathProfile.upgradeCost.calls > 0);
});


test('direct normalized layer2 prestige inverse preserves full save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built=spawnSync(process.execPath,[
    path.join(base,'tools','fast-stat-inverse.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(built.status,0,built.stderr||built.stdout);
  const differential=spawnSync(process.execPath,[
    path.join(base,'tools','check-fast-inverse.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(differential.status,0,differential.stderr||differential.stdout);
  const run=fast => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',
        FAST_MUL:'0',FAST_INVERSE:fast?'1':'0',RENDER:'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('headless multiplier/combat log panel skip preserves complete save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const run = skip => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',
        FAST_INVERSE:'0',RENDER:'0',NO_PANEL:skip?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('lazy auto-buyer configuration memoization preserves complete save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built=spawnSync(process.execPath,[
    path.join(base,'tools','memoize-buyer-config.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run = memo => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',
        FAST_INVERSE:'0',RENDER:'0',NO_PANEL:'1',BUYER_MEMO:memo?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('direct normalized layer2 stat cost matches original full save', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const differential=spawnSync(process.execPath,[
    path.join(base,'tools','check-cost-layer2.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(differential.status,0,differential.stderr||differential.stdout);
  const run = fast => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',
        FAST_INVERSE:'0',RENDER:'0',NO_PANEL:'1',BUYER_MEMO:'1',
        FAST_COST_LAYER2:fast?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('buyer root-distribution instrumentation is hash-neutral', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built=spawnSync(process.execPath,[
    path.join(base,'tools','probe-auto-purchases.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run = distribution => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.1'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',
        FAST_INVERSE:'0',RENDER:'0',NO_PANEL:'1',HASH:'1',
        BUY_PROFILE:'1',BUY_PROFILE_DISTRIBUTION:distribution?'1':'0'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1);
  };
  const reference=run(false),candidate=run(true);
  assert.equal(reference.stateSHA256,candidate.stateSHA256);
  assert.ok(candidate.buyerDistribution.roots > 0);
  assert.equal(candidate.buyerDistribution.roots,
    candidate.buyerDistribution.rootsWithBuys+
    candidate.buyerDistribution.rootsWithoutBuys);
  assert.equal(candidate.buyerDistribution.roots,
    Object.values(candidate.buyerDistribution.groups).reduce((a,b)=>a+b,0));
});


test('buyer stat cost hoisting preserves complete save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built=spawnSync(process.execPath,[
    path.join(base,'tools','hoist-buyer-costs.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run = hoisted => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
        CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',
        FAST_INVERSE:'0',RENDER:'0',NO_PANEL:'1',BUYER_MEMO:'1',
        BUY_COST_HOIST:hoisted?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('buyer budget and per-layer table-key hoists preserve complete state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  for(const name of ['memoize-buyer-config.js','hoist-buyer-costs.js',
                     'hoist-buyer-budget.js','hoist-prestige-table-keys.js']){
    const built=spawnSync(process.execPath,[path.join(base,'tools',name),gameDir],{
      cwd:base,encoding:'utf8',timeout:30000
    });
    assert.equal(built.status,0,name+': '+(built.stderr||built.stdout));
  }
  const run = mode => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
        CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
        NO_PANEL:'1',BUYER_MEMO:'1',BUY_COST_HOIST:mode==='cost'?'1':'0',
        BUY_BUDGET_HOIST:mode==='budget'?'1':'0',
        TABLE_KEYS_ONCE:mode==='keys'?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  const expected=run('cost');
  assert.equal(run('budget'),expected);
  assert.equal(run('keys'),expected);
});


test('buyer wave profiler captures layer mutations without changing save state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const run = enabled => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.1'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        LITERALS:'1',HOIST:'0',DENOM:'0',SCALE:'0',BONUS_REUSE:'0',
        SKIP_PRESTIGE_UI:'0',CACHE_PRESTIGE:'0',CACHE_ASCENSION:'0',
        CACHE_ASCENSION_FAST:'0',FAST_MUL:'0',FAST_INVERSE:'0',
        NO_PANEL:'0',BUYER_MEMO:'0',BUY_COST_HOIST:'0',
        BUY_BUDGET_HOIST:'0',TABLE_KEYS_ONCE:'0',FAST_COST_LAYER2:'0',
        BUY_PROFILE:'0',BUY_PROFILE_DISTRIBUTION:'0',
        BUY_WAVE_PROFILE:enabled?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1);
  };
  const reference=run(false),candidate=run(true);
  assert.equal(reference.stateSHA256,candidate.stateSHA256);
  const wave=candidate.buyerWaveProfile;
  assert.ok(wave.roots>0);
  assert.equal(wave.roots,Object.values(wave.layerHist).reduce((a,b)=>a+b,0));
  assert.ok(wave.changedRoots<=wave.roots);
  assert.equal(wave.contiguousRoots+wave.scatteredRoots,wave.changedRoots);
  assert.ok(wave.prefixRoots<=wave.contiguousRoots);
  assert.ok(wave.maxTouchedLayers>=0);
});


test('buyer event tracing preserves complete state and emits ordered wave hashes', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const os=require('node:os');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-buyer-trace-test-'));
  const traceFile=path.join(dir,'wave.jsonl');
  try{
    const run=trace => {
      const result=spawnSync(process.execPath,[engine,gameDir,save,'0.02'],{
        cwd:base,encoding:'utf8',timeout:120000,
        env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
          HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
          SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',
          CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',
          RENDER:'0',NO_PANEL:'1',BUYER_MEMO:'1',BUY_COST_HOIST:'0',
          TABLE_KEYS_ONCE:'0',HASH:'1',
          BUY_TRACE_PATH:trace?traceFile:'',BUY_TRACE_FULL:'1', BUY_TRACE_BEFORE:'1',BUY_TRACE_MAX:'1000'}
      });
      assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
      const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
        .map(s=>JSON.parse(s.slice(6)));
      assert.equal(entries.length,2);
      return entries.at(-1).stateSHA256;
    };
    assert.equal(run(false),run(true));
    const entries=fs.readFileSync(traceFile,'utf8').trim().split(/\r?\n/)
      .filter(Boolean).map(s=>JSON.parse(s));
    assert.ok(entries.length>0);
    for(let i=0;i<entries.length;i++){
      assert.equal(entries[i].event,i+1);
      assert.match(entries[i].sha256,/^[a-f0-9]{64}$/);
      assert.ok(entries[i].state && typeof entries[i].state==='object');
      assert.match(entries[i].beforeSHA256,/^[a-f0-9]{64}$/);
      assert.ok(entries[i].beforeState && typeof entries[i].beforeState==='object');
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('prestige reset seed hoist preserves complete state across multiple reset waves', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built=spawnSync(process.execPath,[
    path.join(base,'tools','hoist-reset-seeds.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run=hoist => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
        CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',NO_PANEL:'1',BUYER_MEMO:'1',
        TABLE_KEYS_ONCE:'1',RESET_SEED_HOIST:hoist?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('direct V8 context matches sandboxed vm complete state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built=spawnSync(process.execPath,[path.join(base,'tools','hoist-reset-seeds.js'),gameDir],{
    cwd:base,encoding:'utf8',timeout:30000
  });
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run=direct => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.1','0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
        CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',NO_PANEL:'1',BUYER_MEMO:'1',
        TABLE_KEYS_ONCE:'1',RESET_SEED_HOIST:'1',
        DIRECT_CONTEXT:direct?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,3);
    return entries.map(item=>item.stateSHA256);
  };
  assert.deepEqual(run(false),run(true));
});


test('typed-array reset prototype matches Decimal state components at checkpoints', {
  skip: !fixturesAvailable && 'requires local Decimal game source file'
}, () => {
  const script=path.join(base,'tools','reset-soa-prototype.js');
  const result=spawnSync(process.execPath,[script,gameDir],{
    cwd:base,encoding:'utf8',timeout:30000,
    env:{...process.env,LAYERS:'64',WAVES:'300'}
  });
  assert.equal(result.status,0,result.stderr||result.stdout);
  assert.match(result.stdout,/"componentExact":true/);
  assert.match(result.stdout,/"scope":"isolated reset writes only, not a full-game acceleration"/);
});


test('buyer corpus analyzer validates pre/post SHA256 and counts layer waves', () => {
  const os=require('node:os');
  const {createHash}=require('node:crypto');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-buyer-corpus-synthetic-'));
  const filename=path.join(dir,'sample.jsonl');
  try {
    const hash=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
    const before={prestige:[['10','1','0','0','0','0',0]],floor:'1'};
    const after={prestige:[['12','2','0','0','0','0',0],
      ['1','0','0','0','0','0',0]],floor:'1'};
    fs.writeFileSync(filename,JSON.stringify({
      event:1,virtualNow:1,tickClock:1,args:'[]',
      beforeState:before,beforeSHA256:hash(before),
      state:after,sha256:hash(after)
    })+'\n');
    const result=spawnSync(process.execPath,[
      path.join(base,'tools','analyze-buyer-corpus.js'),filename
    ],{cwd:base,encoding:'utf8',timeout:30000});
    assert.equal(result.status,0,result.stderr||result.stdout);
    const line=result.stdout.split(/\r?\n/).find(s=>s.startsWith('BUYER_CORPUS_SUMMARY '));
    assert.ok(line,result.stdout);
    const metrics=JSON.parse(line.slice('BUYER_CORPUS_SUMMARY '.length));
    assert.equal(metrics.events,1);
    assert.equal(metrics.addedLayers,1);
    assert.equal(metrics.changedBalances,1);
    assert.equal(metrics.changedStats,1);
    assert.equal(metrics.contiguousChangedWaves,1);
    assert.equal(metrics.prefixChangedWaves,1);
    assert.equal(metrics.noncontiguousChangedWaves,0);
    assert.equal(metrics.beforeHashVerified,1);
    assert.equal(metrics.afterHashVerified,1);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('prefix range-reset microkernel matches eager numeric state', () => {
  const script=path.join(base,'tools','prefix-reset-prototype.js');
  const result=spawnSync(process.execPath,[script],{
    cwd:base,encoding:'utf8',timeout:30000,
    env:{...process.env,LAYERS:'64',WAVES:'300',TOUCHES:'1,8,32'}
  });
  assert.equal(result.status,0,result.stderr||result.stdout);
  const lines=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('PASS '))
    .map(s=>JSON.parse(s.slice(5)));
  assert.equal(lines.length,3);
  assert.ok(lines.every(item=>item.componentsExact===true&&item.layers===64));
});


test('passing a previously computed old cost into multibuy preserves complete state', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const built=spawnSync(process.execPath,[
    path.join(base,'tools','reuse-multibuy-old-cost.js'),gameDir
  ],{cwd:base,encoding:'utf8',timeout:30000});
  assert.equal(built.status,0,built.stderr||built.stdout);
  const run = shortcut => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
        CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
        NO_PANEL:'1',BUYER_MEMO:'1',TABLE_KEYS_ONCE:'1',
        RESET_SEED_HOIST:'1',MULTIBUY_OLD_COST:shortcut?'1':'0',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1).stateSHA256;
  };
  assert.equal(run(false),run(true));
});


test('multibuy mode profiling is hash-neutral and accounts for all calls', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const run = enabled => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.1'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',HASH:'1',
        RENDER:'0',FAST_MUL:'0',MULTIBUY_PROFILE:enabled?'1':'0'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,2);
    return entries.at(-1);
  };
  const reference=run(false),candidate=run(true);
  assert.equal(reference.stateSHA256,candidate.stateSHA256);
  const profile=candidate.multiBuyProfile;
  assert.ok(profile.calls>0);
  assert.equal(profile.calls,Object.values(profile.modes).reduce((a,b)=>a+b,0));
  assert.equal(profile.calls,Object.values(profile.layers).reduce((a,b)=>a+b,0));
});


test('multibuy old-cost transformer preserves fallback and passes cached cost', () => {
  const os=require('node:os');
  const vm=require('node:vm');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-multibuy-transform-'));
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.join(dir,'gniller-multibuy-cost-reuse.js');
  const source=[
    'function getPrestigePointsFromStatUpgrades(x){return x*2;}',
    'function getMultiBuyTarget(_0x51a3cc,_0xcafa65){return getPrestigePointsFromStatUpgrades(_0x51a3cc);}',
    'function getAscensionMultiBuyTarget(){}',
    'function a0_0x1ee8cf(){let _0x2481f7=3;const _hoistOldCost=getPrestigePointsFromStatUpgrades(_0x2481f7);',
    'const _0x465d14=true;return getMultiBuyTarget(_0x2481f7,_0x465d14?0:1);}',
    'function a0_0xabcdef(){}'
  ].join('');
  try{
    fs.writeFileSync(input,source);
    const built=spawnSync(process.execPath,[
      path.join(base,'tools','reuse-multibuy-old-cost.js'),dir
    ],{cwd:base,encoding:'utf8',timeout:30000});
    assert.equal(built.status,0,built.stderr||built.stdout);
    const check=spawnSync(process.execPath,['--check',output],
      {cwd:base,encoding:'utf8',timeout:30000});
    assert.equal(check.status,0,check.stderr||check.stdout);
    const original=vm.runInNewContext(source+';[a0_0x1ee8cf(),getMultiBuyTarget(7,0)]');
    const changed=vm.runInNewContext(fs.readFileSync(output,'utf8')+
      ';[a0_0x1ee8cf(),getMultiBuyTarget(7,0)]');
    assert.deepEqual(Array.from(changed),Array.from(original));
    assert.match(fs.readFileSync(output,'utf8'), /getMultiBuyTarget\(_0x2481f7,_0x465d14\?0:1,_hoistOldCost\)/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('headless stats panel skip preserves complete state across clock and prestige changes', {
  skip: !fixturesAvailable && 'requires local save.txt and game source files'
}, () => {
  const run = skip => {
    const result=spawnSync(process.execPath,[engine,gameDir,save,'0.1','0.5'],{
      cwd:base,encoding:'utf8',timeout:120000,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        DIRECT_CONTEXT:'1',LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',
        BONUS_REUSE:'1',SKIP_PRESTIGE_UI:'1',
        CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',
        NO_PANEL:'1',NO_STATS_PANEL:skip?'1':'0',
        BUYER_MEMO:'1',TABLE_KEYS_ONCE:'1',RESET_SEED_HOIST:'1',HASH:'1'}
    });
    assert.equal(result.status,0,result.stderr||result.stdout.slice(-1000));
    const entries=result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    assert.equal(entries.length,3);
    return entries.map(x=>x.stateSHA256);
  };
  assert.deepEqual(run(false),run(true));
});
