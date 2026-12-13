'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {performance} = require('node:perf_hooks');
const {createHash} = require('node:crypto');

// DIRECT_CONTEXT=1 executes the downloaded game source in Node's own V8
// global context, avoiding cross-context object access and JIT barriers.
// SECURITY: unlike vm.createContext, this gives the game source access to
// Node globals (process, require through other exposed surfaces, etc.).
// Enable ONLY for sources whose content you trust and have inspected.
// Each benchmark is a standalone Node process, so no in-process isolation
// from other game runs is needed.
const directContext = process.env.DIRECT_CONTEXT === '1';
// Preserve the process's original logging even if the loaded browser game
// overwrites globalThis.console in direct mode.
const stableLog = console.log.bind(console);
const stableError = console.error.bind(console);
const runGame = (code, context, options) => directContext
  ? vm.runInThisContext(code, options)
  : vm['runInContext'](code, context, options);


const sourceDir = path.resolve(process.argv[2] || 'incremental-adventures');
const savePath = path.resolve(process.argv[3] || 'save.txt');
const hoursList = process.argv.slice(4).map(Number);
const step = Number(process.env.STEP || 50);
if (!(step > 0) || !Number.isFinite(step)) throw new Error('STEP must be a positive finite number');
if (hoursList.some(h => !Number.isFinite(h) || h < 0)) throw new Error('Hours must be finite nonnegative numbers');

const noop = () => {};
const element = new Proxy(function() {}, {
  get(target, key) {
    if (key === 'length') return 0;
    if (key === 'style' || key === 'classList') return element;
    if (key === 'value' || key === 'innerHTML' || key === 'textContent') return '';
    if (key === Symbol.toPrimitive) return () => '';
    return element;
  },
  apply() { return element; },
  set() { return true; }
});
const battlefield = {style: {display: ''}};
const timers = [];
const context = directContext ? globalThis : vm.createContext(vm.constants.DONT_CONTEXTIFY);
const browserStubs = {
  console: { ...console, log: console.log.bind(console) },
  atob, btoa, TextEncoder, TextDecoder,
  document: {
    getElementById: id => id === 'battlefield-screen' ? battlefield : element,
    querySelector: () => element,
    querySelectorAll: () => [],
    getElementsByClassName: () => [],
    getElementsByTagName: () => [],
    addEventListener: noop,
    createElement: () => element,
    body: element
  },
  navigator: {userAgent: 'node'},
  location: {href: 'https://example.com', hostname: 'example.com'},
  localStorage: {getItem: () => null, setItem: noop, removeItem: noop},
  setInterval: (f, t) => { timers.push([f, t]); return timers.length; },
  setTimeout: (f, t) => { timers.push([f, t]); return timers.length; },
  clearInterval: noop, clearTimeout: noop, addEventListener: noop,
  performance, Date, Math
};
if (directContext) {
  // Node's navigator accessor is readonly under Node.js 22.
  for (const [key, value] of Object.entries(browserStubs))
    Object.defineProperty(context, key, {
      value, writable: true, configurable: true, enumerable: true
    });
} else {
  Object.assign(context, browserStubs);
}
context.window = context;
context.self = context;

const gameFilename = process.env.PRESTIGE_PREFIX_QUERY === '1' ? 'gniller-prestige-prefix-query.js' : process.env.BUY_PROFILE === '1' ? 'gniller-buy-probe.js' : process.env.MULTIBUY_OLD_COST === '1' ? 'gniller-multibuy-cost-reuse.js' : process.env.RESET_SEED_HOIST === '1' ? 'gniller-reset-seed-hoist.js' : process.env.TABLE_KEYS_ONCE === '1' ? 'gniller-buyer-budget-keys.js' : process.env.BUY_BUDGET_HOIST === '1' ? 'gniller-buyer-budget-hoist.js' : process.env.BUY_COST_HOIST === '1' ? 'gniller-buyer-cost-hoist.js' : process.env.BUYER_MEMO === '1' ? 'gniller-buyer-memo.js' : process.env.FAST_INVERSE === '1' ? 'gniller-fast-inverse.js' : process.env.EVENT_PROFILE === '1' ? 'gniller-event-probe.js' : process.env.SKIP_PRESTIGE_UI === '1' ? 'gniller-no-prestige-ui.js' : process.env.BONUS_REUSE === '1' ? 'gniller-reuse-bonus.js' : process.env.SCALE === '1' ? 'gniller-scale.js' : process.env.DENOM === '1' ? 'gniller-denom.js' : process.env.HOIST === '1' ? 'gniller-hoist.js' : process.env.LITERALS === '1' ? 'gniller-literals.js' : 'gniller-min.js';
if (process.env.MULTIBUY_OLD_COST === '1' &&
    (process.env.SKIP_PRESTIGE_UI !== '1' || process.env.UI !== '0')) {
  throw new Error('MULTIBUY_OLD_COST=1 requires SKIP_PRESTIGE_UI=1 and UI=0');
}
if (process.env.PRESTIGE_PREFIX_QUERY === '1' && (
    process.env.UI !== '0'||process.env.SKIP_PRESTIGE_UI !== '1'||
    process.env.RESET_SEED_HOIST !== '1'||
    process.env.MULTIBUY_OLD_COST === '1'||
    process.env.BUY_PROFILE === '1'||process.env.EVENT_PROFILE === '1'))
  throw Error('PRESTIGE_PREFIX_QUERY requires UI=0, SKIP_PRESTIGE_UI=1, RESET_SEED_HOIST=1 and nonconflicting modes');
if (process.env.RESET_SEED_HOIST === '1' &&
    (process.env.SKIP_PRESTIGE_UI !== '1' || process.env.UI !== '0')) {
  throw new Error('RESET_SEED_HOIST=1 requires SKIP_PRESTIGE_UI=1 and UI=0');
}
if ((process.env.TABLE_KEYS_ONCE === '1' || process.env.BUY_BUDGET_HOIST === '1') &&
    (process.env.SKIP_PRESTIGE_UI !== '1' || process.env.UI !== '0')) {
  throw new Error('TABLE_KEYS_ONCE and BUY_BUDGET_HOIST require SKIP_PRESTIGE_UI=1 and UI=0');
}
if (process.env.BUY_COST_HOIST === '1' && (process.env.SKIP_PRESTIGE_UI !== '1' || process.env.UI !== '0')) {
  throw new Error('BUY_COST_HOIST=1 requires SKIP_PRESTIGE_UI=1 and UI=0');
}
if (process.env.BUYER_MEMO === '1' && (process.env.SKIP_PRESTIGE_UI !== '1' || process.env.UI !== '0')) {
  throw new Error('BUYER_MEMO=1 requires SKIP_PRESTIGE_UI=1 and UI=0');
}
if (process.env.FAST_INVERSE === '1' && (process.env.SKIP_PRESTIGE_UI !== '1' || process.env.UI !== '0')) {
  throw new Error('FAST_INVERSE=1 requires SKIP_PRESTIGE_UI=1 and UI=0');
}
if (process.env.BUY_PROFILE === '1' && process.env.EVENT_PROFILE === '1') {
  throw new Error('BUY_PROFILE and EVENT_PROFILE are independent diagnostic source modes');
}
if (process.env.BUY_PROFILE === '1' && process.env.UI !== '0') {
  throw new Error('BUY_PROFILE=1 requires UI=0');
}
if (process.env.EVENT_PROFILE === '1' && process.env.UI !== '0') {
  throw new Error('EVENT_PROFILE=1 requires UI=0');
}
if (process.env.SKIP_PRESTIGE_UI === '1' && process.env.UI !== '0') {
  throw new Error('SKIP_PRESTIGE_UI=1 requires UI=0 because the generated engine omits progress text updates');
}
const decimalFilename = process.env.FAST_MUL === '1' ? 'break_eternity-fastmul.min.js' : 'break_eternity.min.js';
for (const filename of ['lodash.min.js', decimalFilename, 'aes.js', gameFilename]) {
  let code = fs.readFileSync(path.join(sourceDir, filename), 'utf8');
  if (filename === decimalFilename && process.env.FAST !== '0') {
    code = code.replace(
      'return null!=r&&"undefined"!=typeof Symbol&&r[Symbol.hasInstance]?!!r[Symbol.hasInstance](t):t instanceof r',
      'return t instanceof r'
    );
  }
  if (filename === decimalFilename && process.env.FAST === '2') {
    // Experimental: reorder constructor type checks (not enabled by default).
    const before = '_instanceof(t,h)?this.fromDecimal(t):"number"==typeof t?this.fromNumber(t):"string"==typeof t?this.fromString(t)';
    const after = '"number"==typeof t?this.fromNumber(t):t instanceof h?this.fromDecimal(t):"string"==typeof t?this.fromString(t)';
    if (!code.includes(before)) throw new Error('Unsupported Decimal library version');
    code = code.replace(before, after);
  }
  // Experimental exact-component shortcut for large positive layer-2
  // Decimal values in the stat-cost x^2.5 formula. Keep all other cases
  // (including small/negative/NaN) on the original code path.
  if (filename === gameFilename && process.env.FAST_COST_LAYER2 === '1') {
    const originalCost = 'function getPrestigePointsFromStatUpgrades(_0x11d179){if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
    const optimizedCost = 'function getPrestigePointsFromStatUpgrades(_0x11d179){if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;if(_0x11d179.layer===2&&Number.isFinite(_0x11d179.mag)&&_0x11d179.mag>=16)return Decimal.fromComponents(1,2,_0x11d179.mag+Math.log10(2.5));return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
    if (code.split(originalCost).length !== 2)
      throw new Error('Unsupported game source: stat-cost x^2.5 formula changed');
    code = code.replace(originalCost, optimizedCost);
  }
  if (filename === gameFilename && process.env.PRESTIGE_PREFIX_LOOP_PROFILE === '1') {
    // Diagnostic-only: measure the EXACT number of iterations performed by
    // the Prestige getter's forward layer recurrence, on both source modes.
    // The counter is outside the save and adds overhead; never time it.
    const start=code.indexOf('function getAvailablePrestigePoints(');
    const end=code.indexOf('return _0x542c87;',start);
    if(start<0||end<0)throw Error('Cannot instrument Prestige getter');
    const originalLoop='for(let _0x4001b8=0x1;_0x4001b8<Number["MAX_SAFE_INTEGER"];_0x4001b8++){';
    const prefixLoop='for(let _0x4001b8=0x1;_0x4001b8<_prestigePrefixEnd;_0x4001b8++){';
    const target=process.env.PRESTIGE_PREFIX_QUERY === '1'?prefixLoop:originalLoop;
    const fn=code.slice(start,end);
    if(fn.split(target).length!==2)
      throw Error('Cannot find expected Prestige loop for iteration instrumentation');
    code=code.slice(0,start)+
      'var _prestigeExactLoopIterations=0;'+
      fn.replace(target,target+'++_prestigeExactLoopIterations;')+
      code.slice(end);
  }
  try {
    runGame(code, context, {filename: 'game-module.js', timeout: 5000});
  } catch (error) {
    // A minified source is a single enormous line: printing its stack floods the terminal.
    stableError('ENGINE LOAD ERROR (' + filename + '): ' + error.message);
    process.exit(1);
  }
}

let raw = fs.readFileSync(savePath, 'utf8');
raw = raw.replace(/([^,\s\[{])\n(\s*)(?=[\["\d-])/g, '$1,\n$2');
context.input = runGame('(' + raw + ')', context, {timeout: 5000});
context.localStorage.getItem = key => key === 'game' ? JSON.stringify(context.input) : null;
context.Date = class extends Date {
  constructor(...args) { super(...(args.length ? args : [context.input.lastTimeStamp])); }
  static now() { return context.input.lastTimeStamp; }
};
runGame('a0_0x590426()', context, {timeout: 10000});
runGame(
  'var kongregate={stats:{submit:()=>{}},services:{isGuest:()=>true}};' +
  'var virtualNow=a0_0x4acd01.lastTimeStamp;a0_0x3ae7dd=()=>virtualNow;',
  context
);

// Experimental same-timestamp prestige cache. Check the full state hash when testing.
// This is not a general memoization: it assumes repeated calls during a tick
// have identical prestige inputs. The cache holds only the latest result.
if (process.env.CACHE_PRESTIGE === '1') {
  const hasPrefixQuery=process.env.PRESTIGE_PREFIX_QUERY === '1';
  const extraParameter=hasPrefixQuery?',targetIndex=undefined':'';
  const extraArgument=hasPrefixQuery?',targetIndex':'';
  // A full cached array can answer any indexed query for the same key.
  // A previously computed prefix can answer any narrower indexed query.
  // Only extend the recurrence when a wider target is actually needed.
  // This logic is compiled only in the experimental mode; baseline cache
  // semantics and key stay byte-for-byte identical.
  const coverageDeclaration=hasPrefixQuery?
    'const targetCoverage=p&&Number.isSafeInteger(targetIndex)&&'+
    'targetIndex>=0&&targetIndex<Number.MAX_SAFE_INTEGER-1?'+
    'targetIndex:Number.MAX_SAFE_INTEGER;':'';
  const coverageCondition=hasPrefixQuery?
    '&&_prestigeCache.coverage>=targetCoverage':'';
  const coverageAssignment=hasPrefixQuery?
    '_prestigeCache.coverage=targetCoverage;':'';
  const extraCacheField=hasPrefixQuery?',coverage:0':'';
  runGame(`var _originalPrestige=getAvailablePrestigePoints;
    var _prestigeCache={key:null,value:null,hits:0,misses:0${extraCacheField}};
    getAvailablePrestigePoints=function(arg=false${extraParameter}){
      const p=a0_0x4acd01.prestige;
      const key=virtualNow+':'+arg+':'+a0_0x4acd01.level+':'+(p?.length||0);
      ${coverageDeclaration}
      if(_prestigeCache.key===key${coverageCondition}){
        _prestigeCache.hits++;return _prestigeCache.value;
      }
      _prestigeCache.misses++;
      const value=_originalPrestige(arg${extraArgument});
      _prestigeCache.key=key;_prestigeCache.value=value;
      ${coverageAssignment}
      return value;
    };`, context);
}
if (process.env.PRESTIGE_CACHE_PROFILE === '1' && process.env.CACHE_PRESTIGE !== '1')
  throw Error('PRESTIGE_CACHE_PROFILE=1 requires CACHE_PRESTIGE=1');

// Diagnostic-only wrapper: how often does a reset's requested-layer query
// actually run the underlying Prestige evaluator, instead of hitting cache?
let prestigeQueryProfileEnabled=process.env.PRESTIGE_QUERY_PROFILE === '1';
if (prestigeQueryProfileEnabled) {
  runGame(`var _prestigeQueryStats={
      totalCalls:0,indexedCalls:0,indexedMisses:0,indexedHits:0,
      fullCalls:0,fullMisses:0,
      indexSum:0,maxIndex:-1,potentialUnusedHighRowsOnMiss:0
    };
    var _prestigeQueryUnwrapped=getAvailablePrestigePoints;
    getAvailablePrestigePoints=function(...args){
      const index=args[1];
      const indexed=Number.isSafeInteger(index)&&index>=0;
      const before=typeof _prestigeCache==='undefined'?null:_prestigeCache.misses;
      _prestigeQueryStats.totalCalls++;
      if(indexed){
        _prestigeQueryStats.indexedCalls++;
        _prestigeQueryStats.indexSum+=index;
        _prestigeQueryStats.maxIndex=Math.max(_prestigeQueryStats.maxIndex,index);
      }else _prestigeQueryStats.fullCalls++;
      const result=_prestigeQueryUnwrapped.apply(this,args);
      const missed=before===null||_prestigeCache.misses>before;
      if(indexed){
        if(missed){
          _prestigeQueryStats.indexedMisses++;
          // Upper-bound estimate only: actual unbounded getter may terminate
          // earlier due to unlock thresholds and available point cutoffs.
          const count=a0_0x4acd01.prestige?.length||0;
          _prestigeQueryStats.potentialUnusedHighRowsOnMiss+=
            Math.max(0,count-index-1);
        }else _prestigeQueryStats.indexedHits++;
      }else if(missed)_prestigeQueryStats.fullMisses++;
      return result;
    };`,context);
}


// Experimental cache for Ascension Points. Crucially, internal tickClock differs
// from external virtualNow during offline catch-up (multiple game events per step).
// The original query has observable side effects: a0_0xe80cf6 updates statistics,
// and indirectly resets other stats. Capture and replay those effects on cache hits.
if (process.env.CACHE_ASCENSION === '1') {
  runGame(String.raw`
    var _originalAscensionPoints = getAvailableAscensionPoints;
    var _ascensionCache = {key: null, value: null, effects: [], hits: 0, misses: 0};
    getAvailableAscensionPoints = function() {
      const state = a0_0x4acd01;
      const asc = state.ascension;
      const key = state.tickClock + ':' + (state.prestige?.length || 0) +
        ':' + state.level + ':' + (state.highestAscensionLevel?.toString() || '') +
        ':' + (state.finishedAscensionRecovery || false) +
        ':' + (asc ? asc.map(a => [a[0]?.toString(), a[1]?.toString(), a[9]].join(',')).join('|') : '');
      if (_ascensionCache.key === key) {
        _ascensionCache.hits++;
        for (const [stat, value] of _ascensionCache.effects) a0_0xe80cf6(stat, value);
        a0_0x2d8d76 = _ascensionCache.value;
        return _ascensionCache.value;
      }
      _ascensionCache.misses++;
      const updater = a0_0xe80cf6;
      const effects = [];
      a0_0xe80cf6 = (stat, value) => {
        effects.push([stat, value]);
        return updater(stat, value);
      };
      let value;
      try { value = _originalAscensionPoints(); }
      finally { a0_0xe80cf6 = updater; }
      _ascensionCache.key = key;
      _ascensionCache.value = value;
      _ascensionCache.effects = effects;
      return value;
    };
  `, context);
}

// Optional component-key Ascension memoization.
// This checks Decimal sign/layer/mag directly on hits, avoiding Decimal.toString().
if (process.env.CACHE_ASCENSION_FAST === '1') {
  if (process.env.CACHE_ASCENSION !== '1')
    throw new Error('CACHE_ASCENSION_FAST=1 requires CACHE_ASCENSION=1');
  runGame(String.raw`
    _ascensionCache = {snapshot: null, value: null, effects: [], hits: 0, misses: 0};
    const _ascPart = d => d ? [d.sign, d.layer, d.mag] : null;
    const _ascPartEqual = (d, part) => part === null ? d == null :
      d != null && Object.is(d.sign, part[0]) &&
      Object.is(d.layer, part[1]) && Object.is(d.mag, part[2]);
    getAvailableAscensionPoints = function() {
      const state = a0_0x4acd01, asc = state.ascension, old = _ascensionCache.snapshot;
      let hit = old !== null &&
        old.clock === state.tickClock &&
        old.plen === (state.prestige?.length || 0) &&
        _ascPartEqual(state.level, old.level) &&
        _ascPartEqual(state.highestAscensionLevel, old.highest) &&
        old.recovery === (state.finishedAscensionRecovery || false) &&
        old.asc.length === (asc?.length || 0);
      if (hit) {
        for (let j = 0; j < old.asc.length; j++) {
          const a = asc[j], p = old.asc[j];
          if (!_ascPartEqual(a[0], p[0]) ||
              !_ascPartEqual(a[1], p[1]) ||
              !Object.is(a[9], p[2])) { hit = false; break; }
        }
      }
      if (hit) {
        _ascensionCache.hits++;
        for (const [stat, value] of _ascensionCache.effects) a0_0xe80cf6(stat, value);
        a0_0x2d8d76 = _ascensionCache.value;
        return _ascensionCache.value;
      }
      _ascensionCache.misses++;
      // Capture the pre-call key: the original query itself has side effects.
      const snapshotBeforeCall = {
        clock: state.tickClock, plen: state.prestige?.length || 0,
        level: _ascPart(state.level),
        highest: _ascPart(state.highestAscensionLevel),
        recovery: state.finishedAscensionRecovery || false,
        asc: asc ? asc.map(a => [_ascPart(a[0]), _ascPart(a[1]), a[9]]) : []
      };
      const updater = a0_0xe80cf6;
      const effects = [];
      a0_0xe80cf6 = (stat, value) => {
        effects.push([stat, value]);
        return updater(stat, value);
      };
      let value;
      try { value = _originalAscensionPoints(); }
      finally { a0_0xe80cf6 = updater; }
      _ascensionCache.snapshot = snapshotBeforeCall;
      _ascensionCache.value = value;
      _ascensionCache.effects = effects;
      return value;
    };
  `, context);
}

// Optional representation histogram for expensive Prestige stat formulas.
// Diagnostic only: wrappers add overhead and must not be used for speed tests.
if (process.env.MATH_PROFILE === '1') {
  runGame(String.raw`
    var _mathProbe = {
      upgradeInverse:{calls:0,layers:{},bins:{}},
      upgradeCost:{calls:0,layers:{},bins:{}}
    };
    function _mathProbeAdd(bucket,d) {
      bucket.calls++;
      const layer=String(d?.layer ?? 'unknown');
      bucket.layers[layer]=(bucket.layers[layer]||0)+1;
      const exponent=d?.layer===0?Math.log10(Math.abs(d.mag)) : d?.mag;
      const bin=!Number.isFinite(exponent)?'nonfinite' :
        exponent<0?'under 1':exponent<3?'under 1e3':
        exponent<6?'1e3..1e6':exponent<12?'1e6..1e12':
        exponent<20?'1e12..1e20':exponent<50?'1e20..1e50':
        exponent<100?'1e50..1e100':exponent<300?'1e100..1e300':'1e300+';
      bucket.bins[bin]=(bucket.bins[bin]||0)+1;
    }
    var _originalUpgradeInverse=getStatUpgradesFromPrestigePoints;
    getStatUpgradesFromPrestigePoints=function(d){
      _mathProbeAdd(_mathProbe.upgradeInverse,d);
      return _originalUpgradeInverse(d);
    };
    var _originalUpgradeCost=getPrestigePointsFromStatUpgrades;
    getPrestigePointsFromStatUpgrades=function(d){
      _mathProbeAdd(_mathProbe.upgradeCost,d);
      return _originalUpgradeCost(d);
    };
  `,context);
}

// Diagnostic: count multibuy policy frequencies and Decimal layer shapes.
// Strictly read-only with respect to the serialized game state.
if (process.env.MULTIBUY_PROFILE === '1') {
  runGame(String.raw`
    var _multiProbe={calls:0,modes:{},layers:{}};
    var _originalMultibuyForProfile=getMultiBuyTarget;
    getMultiBuyTarget=function(value,mode,...other){
      _multiProbe.calls++;
      const key=String(mode);
      _multiProbe.modes[key]=(_multiProbe.modes[key]||0)+1;
      const layer=String(value?.layer);
      _multiProbe.layers[layer]=(_multiProbe.layers[layer]||0)+1;
      return _originalMultibuyForProfile.apply(this,arguments);
    };
  `,context);
}

// Diagnostic: classify whole auto-buyer invocations by the number of
// persisted-stat assignments made by the invocation (including recursion).
// The wrapper changes no game-save fields; it does add significant overhead.
if (process.env.BUY_PROFILE_DISTRIBUTION === '1') {
  if (process.env.BUY_PROFILE !== '1')
    throw new Error('BUY_PROFILE_DISTRIBUTION=1 requires BUY_PROFILE=1');
  runGame(String.raw`
    var _originalBuyerForDistribution=a0_0x1ee8cf;
    var _buyerDistribution={
      depth:0,roots:0,rootsWithBuys:0,rootsWithoutBuys:0,
      maxBuysInRoot:0,longestConsecutiveNoBuyRoots:0,
      currentNoBuyRoots:0,groups:{'0':0,'1':0,'2-4':0,'5-9':0,'10-19':0,'20-49':0,'50+':0}
    };
    a0_0x1ee8cf=function(...args){
      const root=(_buyerDistribution.depth++===0);
      const before=root?_buyProbe.singleBuys+_buyProbe.splitBuys:0;
      try { return _originalBuyerForDistribution(...args); }
      finally {
        _buyerDistribution.depth--;
        if(root){
          const p=_buyerDistribution;
          const buys=_buyProbe.singleBuys+_buyProbe.splitBuys-before;
          p.roots++;
          if(buys===0){
            p.rootsWithoutBuys++;p.currentNoBuyRoots++;
            p.longestConsecutiveNoBuyRoots=Math.max(
              p.longestConsecutiveNoBuyRoots,p.currentNoBuyRoots);
          }else{
            p.rootsWithBuys++;p.currentNoBuyRoots=0;
          }
          p.maxBuysInRoot=Math.max(p.maxBuysInRoot,buys);
          const bin=buys===0?'0':buys===1?'1':buys<5?'2-4':
            buys<10?'5-9':buys<20?'10-19':buys<50?'20-49':'50+';
          p.groups[bin]++;
        }
      }
    };
  `,context);
}

// Diagnostic: describe the complete wave of Prestige Layer balance/stat
// mutations caused by one root automatic-buyer invocation (including its
// recursive calls). The snapshots copy Decimal components; never references.
// This is intentionally expensive and must not be used in timing benchmarks.
if (process.env.BUY_WAVE_PROFILE === '1') {
  if (process.env.UI !== '0')
    throw new Error('BUY_WAVE_PROFILE=1 requires UI=0');
  if (process.env.BUY_PROFILE_DISTRIBUTION === '1')
    throw new Error('BUY_WAVE_PROFILE conflicts with BUY_PROFILE_DISTRIBUTION');
  runGame(String.raw`
    var _wave={depth:0,roots:0,changedRoots:0,layerCountChanged:0,floorChanged:0,
      resetCalls:0,prestigeCalls:0,totalTouchedLayers:0,
      contiguousRoots:0,prefixRoots:0,scatteredRoots:0,
      totalTouchedBalances:0,totalTouchedStats:0,maxTouchedLayers:0,
      layerHist:{'0':0,'1':0,'2-4':0,'5-9':0,'10-19':0,'20-49':0,'50+':0}};
    function _waveScalar(d){
      return d&&typeof d==='object'&&typeof d.sign==='number'&&
        typeof d.layer==='number' ? [d.sign,d.layer,d.mag] : d;
    }
    function _waveSnapshot(){
      const s=a0_0x4acd01;
      return {floor:_waveScalar(s.floor),
        p:(s.prestige||[]).map(r=>r?[
          _waveScalar(r[0]),_waveScalar(r[1]),_waveScalar(r[2]),
          _waveScalar(r[3]),_waveScalar(r[4]),_waveScalar(r[5]),
          _waveScalar(r[17]),_waveScalar(r[18])
        ]:null)};
    }
    function _waveEq(a,b){
      if(Array.isArray(a)&&Array.isArray(b))
        return a.length===b.length&&a.every((x,j)=>Object.is(x,b[j]));
      return Object.is(a,b);
    }
    const _waveBuyer=a0_0x1ee8cf;
    a0_0x1ee8cf=function(...args){
      const root=_wave.depth===0,before=root?_waveSnapshot():null;
      _wave.depth++;
      try{return _waveBuyer.apply(this,args);}finally{
        _wave.depth--;
        if(root){
          _wave.roots++;
          const after=_waveSnapshot();
          if(before.p.length!==after.p.length)_wave.layerCountChanged++;
          if(!_waveEq(before.floor,after.floor))_wave.floorChanged++;
          let layers=0,bals=0,stats=0,firstChanged=-1,lastChanged=-1;
          const markChanged=j=>{layers++;if(firstChanged<0)firstChanged=j;lastChanged=j;};
          for(let j=0;j<Math.max(before.p.length,after.p.length);j++){
            const a=before.p[j],b=after.p[j];
            if(!a||!b){if(a!==b){markChanged(j);bals++;stats+=5;}continue;}
            let different=false;
            if(!_waveEq(a[0],b[0])){bals++;different=true;}
            for(let k=1;k<=5;k++)if(!_waveEq(a[k],b[k])){stats++;different=true;}
            if(!_waveEq(a[6],b[6])||!_waveEq(a[7],b[7]))different=true;
            if(different)markChanged(j);
          }
          if(layers){
            _wave.changedRoots++;
            if(layers===lastChanged-firstChanged+1){
              _wave.contiguousRoots++;
              if(firstChanged===0)_wave.prefixRoots++;
            }else _wave.scatteredRoots++;
          }
          _wave.totalTouchedLayers+=layers;
          _wave.totalTouchedBalances+=bals;
          _wave.totalTouchedStats+=stats;
          _wave.maxTouchedLayers=Math.max(_wave.maxTouchedLayers,layers);
          const bin=layers===0?'0':layers===1?'1':layers<5?'2-4':
            layers<10?'5-9':layers<20?'10-19':layers<50?'20-49':'50+';
          _wave.layerHist[bin]++;
        }
      }
    };
    const _waveReset=a0_0x2e6ede;
    a0_0x2e6ede=function(...args){
      if(_wave.depth>0)_wave.resetCalls++;
      return _waveReset.apply(this,args);
    };
    const _wavePrestige=prestige;
    prestige=function(...args){
      if(_wave.depth>0)_wave.prestigeCalls++;
      return _wavePrestige.apply(this,args);
    };
  `,context);
}

const snapshot = () => runGame(
  '({clock:a0_0x4acd01.tickClock,' +
  'floor:String(a0_0x4acd01.floor),' +
  'PL:a0_0x4acd01.prestige.length,' +
  'AP:getAvailableAscensionPoints().map(String),' +
  'ascension:a0_0x4acd01.ascension.map(a=>[String(a[0]),String(a[1]),a[9]])})',
  context
);
if (process.env.UI === '0') runGame('a0_0x4b9c79=()=>{};', context);
if (process.env.SAVE === '0') runGame('a0_0x576579=()=>{a0_0x48cd60=virtualNow;}', context);
if (process.env.RENDER === '0') runGame('renderNumber=()=>"";', context);
if (process.env.NO_PANEL === '1') {
  if (process.env.UI !== '0')
    throw new Error('NO_PANEL=1 requires UI=0 because the combat-log and multiplier panel will not update');
  // This method builds DOM strings for a multiplier/combat-log panel and
  // updates an unpersisted UI-throttling timestamp; game state is unaffected.
  runGame('a0_0x5e5080=()=>{};',context);
}
if (process.env.NO_STATS_PANEL === '1') {
  if (process.env.UI !== '0')
    throw new Error('NO_STATS_PANEL=1 requires UI=0 because the statistics panel will not update');
  // Only UI DOM and its ephemeral throttling timestamp are written by this
  // function in the validated game version. Save fields are unchanged.
  runGame('a0_0x2e88f3=()=>{};',context);
}
battlefield.style.display = runGame("a0_0x50e7('0x149')", context);

// Optional SHA-256 of the entire serialized save state (not only the displayed KPIs).
// HASH=1 is intended for regression checking, not timed performance runs.
const serializedState = () => runGame('JSON.stringify(a0_0x4acd01)', context);
const hashText = text => createHash('sha256').update(text).digest('hex');
const stateHash = () => hashText(serializedState());
// A semantic comparison that excludes only formatted combat-log messages.
// This is *not* full equivalence: the combat log is part of the persisted save.
const coreStateHash = () => {
  const state = JSON.parse(serializedState());
  delete state.combatLog;
  return hashText(JSON.stringify(state));
};
const eventProfile = () => runGame(`
  (() => {
    const p = _passiveProbe;
    return {
      events: p.events,
      layerCountChanges: p.layerCountChanges,
      samePLSignatureChanges: p.samePLSignatureChanges,
      observedRuns: p.runs + (p.currentRun ? 1 : 0),
      maxConsecutiveUnchanged: Math.max(p.maxRun, p.currentRun),
      runsAtLeast2: p.runAtLeast2 + (p.currentRun >= 2 ? 1 : 0),
      runsAtLeast8: p.runAtLeast8 + (p.currentRun >= 8 ? 1 : 0),
      runsAtLeast64: p.runAtLeast64 + (p.currentRun >= 64 ? 1 : 0),
      runsAtLeast128: p.runAtLeast128 + (p.currentRun >= 128 ? 1 : 0)
    };
  })()
`, context);
const buyProfile = () => runGame(`
  (() => {
    const p = _buyProbe, entries = [];
    for (let i=0;i<p.byLayer.length;i++) if (p.byLayer[i])
      entries.push([i+1,p.byLayer[i]]);
    entries.sort((a,b)=>b[1]-a[1]);
    return {
      autoCalls:p.autoCalls,
      unlockAttempts:p.unlockAttempts,
      singleBuys:p.singleBuys,
      splitBuys:p.splitBuys,
      totalBuys:p.singleBuys+p.splitBuys,
      topLayers:entries.slice(0,12),
      layersWithPurchases:entries.length
    };
  })()
`, context);
const benchRecord = record => ({
  ...(process.env.PRESTIGE_PREFIX_LOOP_PROFILE === '1' ? {
    prestigeExactLoopIterations:runGame('_prestigeExactLoopIterations',context)
  } : {}),
  ...(prestigeQueryProfileEnabled ? {
    prestigeQueryProfile:runGame('({..._prestigeQueryStats})',context)
  } : {}),
  ...(process.env.PRESTIGE_CACHE_PROFILE === '1' ? {
    prestigeCacheProfile: runGame('({hits:_prestigeCache.hits,misses:_prestigeCache.misses})',context)
  } : {}),
  ...record,
  ...(process.env.HASH === '1' ? {stateSHA256: stateHash()} : {}),
  ...(process.env.HASH_CORE === '1' ? {coreSHA256: coreStateHash()} : {}),
  ...(process.env.EVENT_PROFILE === '1' ? {eventProfile: eventProfile()} : {}),
  ...(process.env.BUY_PROFILE === '1' ? {buyProfile: buyProfile()} : {}),
  ...(process.env.MATH_PROFILE === '1' ? {mathProfile: runGame('JSON.parse(JSON.stringify(_mathProbe))',context)} : {}),
  ...(process.env.BUY_PROFILE_DISTRIBUTION === '1' ? {buyerDistribution: runGame('JSON.parse(JSON.stringify(_buyerDistribution))',context)} : {}),
  ...(process.env.BUY_WAVE_PROFILE === '1' ? {buyerWaveProfile: runGame('JSON.parse(JSON.stringify(_wave))',context)} : {}),
  ...(process.env.MULTIBUY_PROFILE === '1' ? {multiBuyProfile: runGame('JSON.parse(JSON.stringify(_multiProbe))',context)} : {})
});

// Optional full serialized state dump, intended for debugging state divergence.
// DUMP_STATE=/path/file.json writes one file at each checkpoint, using
// .<hours>.json suffix when more than one checkpoint is requested.
const dumpState = hours => {
  if (!process.env.DUMP_STATE) return;
  const destination = path.resolve(process.env.DUMP_STATE);
  const suffix = hoursList.length > 1 ? '.' + hours + '.json' : '';
  const filename = suffix ? destination.replace(/\.json$/i, '') + suffix : destination;
  const data = runGame('JSON.stringify(a0_0x4acd01)', context);
  fs.writeFileSync(filename, data + '\n');
};

// Diagnostic only. Capture complete-save SHA256 after every root auto-buyer
// call, not just at hour checkpoints. No record is added to the save itself.
// Never use the trace for performance measurements (JSON + sync file I/O).
let buyerTrace = null;
if (process.env.BUY_TRACE_PATH) {
  if (process.env.UI !== '0') throw new Error('BUY_TRACE_PATH requires UI=0');
  const limit = Number(process.env.BUY_TRACE_MAX || '10000');
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000000)
    throw new Error('BUY_TRACE_MAX must be an integer in [1,1000000]');
  const fd = fs.openSync(path.resolve(process.env.BUY_TRACE_PATH), 'w');
  const full = process.env.BUY_TRACE_FULL === '1';
  const beforeEnabled = process.env.BUY_TRACE_BEFORE === '1';
  if (beforeEnabled && !full)
    throw new Error('BUY_TRACE_BEFORE=1 requires BUY_TRACE_FULL=1');
  let written = 0;
  context.__buyerTraceEmit = (virtualTime, clock, argsText, stateText, beforeText) => {
    written++;
    const record = {
      event: written,
      virtualNow: virtualTime,
      tickClock: clock,
      args: argsText,
      sha256: hashText(stateText)
    };
    if (full) record.state = JSON.parse(stateText);
    if (beforeEnabled && beforeText) {
      record.beforeSHA256 = hashText(beforeText);
      record.beforeState = JSON.parse(beforeText);
    }
    fs.writeSync(fd, JSON.stringify(record) + '\n');
  };
  const script = String.raw`
    var _buyerTraceDepth = 0, _buyerTraceRoots = 0;
    var _originalBuyerForTrace = a0_0x1ee8cf;
    a0_0x1ee8cf = function(...args) {
      const root = _buyerTraceDepth++ === 0;
      const traceThis = root && _buyerTraceRoots < __TRACE_LIMIT__;
      const before = traceThis && __TRACE_BEFORE__
        ? JSON.stringify(a0_0x4acd01) : null;
      try { return _originalBuyerForTrace.apply(this, args); }
      finally {
        _buyerTraceDepth--;
        if (root && ++_buyerTraceRoots <= __TRACE_LIMIT__) {
          __buyerTraceEmit(virtualNow, a0_0x4acd01.tickClock,
            JSON.stringify(args), JSON.stringify(a0_0x4acd01),before);
        }
      }
    };
  `.replaceAll('__TRACE_LIMIT__', String(limit)).replace('__TRACE_BEFORE__', beforeEnabled?'true':'false');
  runGame(script, context);
  buyerTrace = {close() { fs.closeSync(fd); }, get written() { return written; }};
}

const start = performance.now();
dumpState(0);
stableLog('BENCH', JSON.stringify(benchRecord({hours: 0, state: snapshot()})));
let elapsed = 0;
for (const hours of hoursList) {
  const target = Math.round(hours * 3600000 / step);
  while (elapsed < target) {
    const n = Math.min(1000, target - elapsed);
    runGame(
      'for(let j=0;j<' + n + ';j++){virtualNow+=' + step + ';a0_0x386f93()}',
      context,
      {timeout: 60000}
    );
    elapsed += n;
  }
  dumpState(hours);
  stableLog('BENCH', JSON.stringify(benchRecord({
    hours, step, wallSeconds: (performance.now() - start) / 1000, state: snapshot()
  })));
}
if (buyerTrace) buyerTrace.close();
