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

function simulationMath(seed) {
  if (seed === undefined) return Math;
  if (!/^\d+$/.test(seed) || Number(seed) > 0xffffffff)
    throw new Error('RNG_SEED must be an unsigned 32-bit integer');
  let state = Number(seed);
  const multiply = Math.imul;
  return Object.create(Math, {random: {value() {
    state = (multiply(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  }}});
}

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
let timerCount = 0;
const scheduleTimer = () => ++timerCount;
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
  kongregate: {stats: {submit: noop}, services: {isGuest: () => true, resizeGame: noop}},
  localStorage: {getItem: () => null, setItem: noop, removeItem: noop},
  setInterval: scheduleTimer, setTimeout: scheduleTimer,
  clearInterval: noop, clearTimeout: noop, addEventListener: noop,
  performance, Date, Math: simulationMath(process.env.RNG_SEED)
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

const soaPrestige=process.env.SOA_PRESTIGE_CORE==='1';
const soaResetCounts=process.env.SOA_RESET==='1'?{manual:0,auto:0,manualCores:0,autoCores:0}:null;
const readLivePrestigeColumns=soaResetCounts?
  require('../kernel/prestige-columns.js').createLivePrestigeColumns():null;
if(soaPrestige&&(!soaResetCounts||process.env.NO_PANEL!=='1'))
  throw new Error('SOA_PRESTIGE_CORE=1 requires SOA_RESET=1 and NO_PANEL=1');
if(soaResetCounts){
  if(process.env.UI!=='0'||process.env.SKIP_PRESTIGE_UI!=='1'||
     process.env.RESET_SLICE_PATH||process.env.MULTIBUY_OLD_COST==='1'||
     process.env.BUY_PROFILE==='1'||process.env.EVENT_PROFILE==='1')
    throw new Error('SOA_RESET=1 requires UI=0, SKIP_PRESTIGE_UI=1 and compatible source flags');
  const {resetLivePrestigeRows}=require('../kernel/prestige-columns.js');
  context.__soaPrestigeReset=(mode,...args)=>{
    const applied=resetLivePrestigeRows(mode,...args,readLivePrestigeColumns);
    if(applied)soaResetCounts[mode]++;
    return applied;
  };
}
const gameFilename = soaResetCounts ? 'gniller-soa-reset.js' : process.env.UPPER_REWARD_PATH ? 'gniller-reset-upper-reward-probe.js' : process.env.RESET_SLICE_PATH ? 'gniller-reset-slice-probe.js' : process.env.BUY_PROFILE === '1' ? 'gniller-buy-probe.js' : process.env.MULTIBUY_OLD_COST === '1' ? 'gniller-multibuy-cost-reuse.js' : process.env.RESET_SEED_HOIST === '1' ? 'gniller-reset-seed-hoist.js' : process.env.TABLE_KEYS_ONCE === '1' ? 'gniller-buyer-budget-keys.js' : process.env.BUY_BUDGET_HOIST === '1' ? 'gniller-buyer-budget-hoist.js' : process.env.BUY_COST_HOIST === '1' ? 'gniller-buyer-cost-hoist.js' : process.env.BUYER_MEMO === '1' ? 'gniller-buyer-memo.js' : process.env.FAST_INVERSE === '1' ? 'gniller-fast-inverse.js' : process.env.EVENT_PROFILE === '1' ? 'gniller-event-probe.js' : process.env.SKIP_PRESTIGE_UI === '1' ? 'gniller-no-prestige-ui.js' : process.env.BONUS_REUSE === '1' ? 'gniller-reuse-bonus.js' : process.env.SCALE === '1' ? 'gniller-scale.js' : process.env.DENOM === '1' ? 'gniller-denom.js' : process.env.HOIST === '1' ? 'gniller-hoist.js' : process.env.LITERALS === '1' ? 'gniller-literals.js' : 'gniller-min.js';
if (process.env.MULTIBUY_OLD_COST === '1' &&
    (process.env.SKIP_PRESTIGE_UI !== '1' || process.env.UI !== '0')) {
  throw new Error('MULTIBUY_OLD_COST=1 requires SKIP_PRESTIGE_UI=1 and UI=0');
}
if (process.env.UPPER_REWARD_PATH && !process.env.RESET_SLICE_PATH)
  throw Error('UPPER_REWARD_PATH requires RESET_SLICE_PATH');
if (process.env.RESET_SLICE_PATH && (
    process.env.UI !== '0'||process.env.SKIP_PRESTIGE_UI !== '1'||
    process.env.RESET_SEED_HOIST !== '1'||
    process.env.MULTIBUY_OLD_COST === '1'||
    process.env.BUY_PROFILE === '1'||process.env.EVENT_PROFILE === '1'))
  throw Error('RESET_SLICE_PATH requires UI=0, SKIP_PRESTIGE_UI=1, RESET_SEED_HOIST=1 and nonconflicting modes');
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
const fastCostLayer1=process.env.FAST_COST_LAYER1==='1';
const fastCostLayer2=process.env.FAST_COST_LAYER2==='1';
const cacheStatCosts=process.env.CACHE_STAT_COST==='1';
const fastDecimalComparison=process.env.FAST_DECIMAL_CMP==='1';
const fastDecimalConstructor=process.env.FAST_DECIMAL_CTOR==='1';
const fastDecimalComponents=process.env.FAST_DECIMAL_COMPONENTS==='1';
const fastDecimalPower=process.env.FAST_DECIMAL_POW==='1';
const stripAscensionProgress=process.env.NO_ASCENSION_PROGRESS==='1';
const cacheRewardFactors=process.env.CACHE_REWARD_FACTORS==='1';
if(stripAscensionProgress&&process.env.UI!=='0')
  throw new Error('NO_ASCENSION_PROGRESS=1 requires UI=0');
if(cacheRewardFactors&&process.env.UI!=='0')
  throw new Error('CACHE_REWARD_FACTORS=1 requires UI=0');
const headlessOptimizations=require('./headless-optimizations.js');
for (const filename of ['lodash.min.js', decimalFilename, 'aes.js', gameFilename]) {
  let code = fs.readFileSync(path.join(sourceDir, filename), 'utf8');
  if(filename===decimalFilename&&(fastCostLayer1||cacheStatCosts||fastDecimalComparison||
     fastDecimalConstructor||fastDecimalComponents||fastDecimalPower||cacheRewardFactors)&&
     createHash('sha256').update(code).digest('hex')!=='43487447fa19802455b3f74abb787bf5ffafc02a4656b837e00eef62fa3b78e0')
    throw new Error('The selected Decimal optimization requires the verified Decimal library');
  if(filename===decimalFilename&&fastDecimalComparison)
    code=headlessOptimizations.optimizeDecimalComparison(code);
  if(filename===decimalFilename&&fastDecimalConstructor)
    code=headlessOptimizations.optimizeDecimalConstruction(code);
  if(filename===decimalFilename&&fastDecimalComponents)
    code=headlessOptimizations.optimizeDecimalComponents(code);
  if(filename===decimalFilename&&fastDecimalPower)
    code=headlessOptimizations.optimizeDecimalPower(code);
  if(filename===decimalFilename&&cacheRewardFactors)
    code=headlessOptimizations.reuseHundredth(code);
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
  if(filename===gameFilename&&cacheRewardFactors)
    code=headlessOptimizations.reuseRewardFactors(code);
  if(filename===gameFilename&&stripAscensionProgress)
    code=headlessOptimizations.removeAscensionProgress(code);
  if (filename === gameFilename && (fastCostLayer1||fastCostLayer2||cacheStatCosts)) {
    const originalCost = 'function getPrestigePointsFromStatUpgrades(_0x11d179){if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
    const {layerOnePrestigeCost,createPrestigeCostCache}=require('../kernel/prestige-rewards.js');
    const layerOneSource=fastCostLayer1?
      layerOnePrestigeCost.toString():'';
    const costName=cacheStatCosts?'_calculatePrestigeStatCost':'getPrestigePointsFromStatUpgrades';
    const optimizedCost=layerOneSource+'function '+costName+'(_0x11d179){'+
      (fastCostLayer1?'const _layerOneCost=layerOnePrestigeCost(_0x11d179,Decimal);if(_layerOneCost!==undefined)return _layerOneCost;':'')+
      'if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;'+
      (fastCostLayer2?'if(_0x11d179.layer===2&&Number.isFinite(_0x11d179.mag)&&_0x11d179.mag>=16)return Decimal.fromComponents(1,2,_0x11d179.mag+Math.log10(2.5));':'')+
      'return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
    const cacheSource=cacheStatCosts?createPrestigeCostCache.toString()+
      'var _prestigeStatCosts;function getPrestigePointsFromStatUpgrades(value){'+
      'return (_prestigeStatCosts??=createPrestigeCostCache(_calculatePrestigeStatCost))(value);}':'';
    if (code.split(originalCost).length !== 2)
      throw new Error('Unsupported game source: stat-cost x^2.5 formula changed');
    code = code.replace(originalCost, optimizedCost+cacheSource);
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
  'var virtualNow=a0_0x4acd01.lastTimeStamp;a0_0x3ae7dd=()=>virtualNow;',
  context
);

// The reward snapshot catches recursive purchases and resets within a tick.
// With Prestige rows present, the query can also refresh Ascension statistics.
// Replay that callback on cache hits. The UI writes target headless stubs.
if (process.env.CACHE_PRESTIGE === '1' && process.env.UI === '0') {
  runGame(String.raw`
    const _originalPrestige=getAvailablePrestigePoints;
    let _lastPrestigeQuery=null;
    function _prestigeRowsMatch(rows,slots,cells){
      let index=0;
      for(let i=0;i<rows.length;i++){
        const row=rows[i];
        if(row?.[18]!==cells[index++])return false;
        for(let slot=0;slot<=slots;slot++){
          if(row?.[slot]!==cells[index++])return false;
        }
      }
      return true;
    }
    getAvailablePrestigePoints=function(arg=false){
      const state=a0_0x4acd01,rows=state.prestige,asc=state.ascension;
      const discount=a0_0x4f0515,base=a0_0xf14d60,growth=a0_0x1ffbfd;
      if(!rows||!state.trials||growth==null||
         (asc!==undefined&&(discount==null||base==null)))return _originalPrestige(arg);
      const armory=state.armory?.[17];
      const armoryActive=a0_0x25ccc6||a0_0x49fb58[17]==1;
      if(!armoryActive&&armory!==undefined&&armory!=0)return _originalPrestige(arg);
      const slots=armoryActive?1:5;
      const level=state.level,clock=state.tickClock,trial=state.trials[5];
      const debug=typeof gdbg!=="undefined";
      const previous=_lastPrestigeQuery;
      if(previous&&previous.clock===clock&&previous.level===level&&
         previous.length===rows.length&&previous.slots===slots&&previous.armory===armory&&
         previous.asc===asc&&previous.discount===discount&&previous.base===base&&
         previous.growth===growth&&previous.trial===trial&&previous.debug===debug&&
         _prestigeRowsMatch(rows,slots,previous.cells)){
        if(!arg&&(a0_0x5ddff0||state.ascentionStartTime==clock))getAvailableAscensionPoints();
        return previous.value.slice();
      }
      const length=rows.length;
      // The game replaces Decimal slots on writes. Keep their references
      // and the timestamp values, independently of the mutable row arrays.
      const cells=new Array(length*(slots+2));
      let index=0;
      for(let i=0;i<length;i++){
        const row=rows[i];
        cells[index++]=row?.[18];
        for(let slot=0;slot<=slots;slot++)cells[index++]=row?.[slot];
      }
      const value=_originalPrestige(arg);
      // The buyer zeroes entries in the result after granting Prestige.
      _lastPrestigeQuery={clock,level,length,slots,armory,asc,discount,base,growth,trial,cells,debug,value:value.slice()};
      return value;
    };`, context);
}

// Experimental cache for Ascension Points. Crucially, internal tickClock differs
// from external virtualNow during offline catch-up (multiple game events per step).
// The original query has observable side effects: a0_0xe80cf6 updates statistics,
// and indirectly resets other stats. Capture and replay those effects on cache hits.
if (process.env.CACHE_ASCENSION === '1') {
  runGame(String.raw`
    var _originalAscensionPoints = getAvailableAscensionPoints;
    var _ascensionCache = {key: null, value: null, effects: [], hits: 0, misses: 0};
    function _canCacheAscension(state) {
      // Recompute during recovery and Transcension, where the query reads or changes more state.
      return state.transcension === undefined && Array.isArray(state.trials) &&
        state.finishedAscensionRecovery && a0_0x1ffbfd != null &&
        typeof availablePrestigePoints !== 'undefined';
    }
    function _captureAscensionEffects(effects) {
      const updater = a0_0xe80cf6;
      let depth = 0;
      a0_0xe80cf6 = (stat, value) => {
        // The original updater will replay its own recursive calls on a cache hit.
        if (depth++ === 0) effects.push([stat, value]);
        try { return updater(stat, value); }
        finally { depth--; }
      };
      try { return _originalAscensionPoints(); }
      finally { a0_0xe80cf6 = updater; }
    }
    getAvailableAscensionPoints = function() {
      const state = a0_0x4acd01;
      const asc = state.ascension;
      if (!_canCacheAscension(state)) return _originalAscensionPoints();
      const inputs = JSON.stringify([availablePrestigePoints.length, state.ascentionStartTime,
        state.lastAutoUnlockTime, typeof state.stats?.[23], state.stats?.[23], a0_0x1ffbfd,
        state.trials.slice(2, 9), asc?.map(row => [row[10], row[11], row[13]])]);
      const key = inputs + ':' + state.tickClock + ':' + (state.prestige?.length || 0) +
        ':' + state.level + ':' + (state.highestAscensionLevel?.toString() || '') +
        ':' + (state.finishedAscensionRecovery || false) +
        ':' + (asc ? asc.map(a => [a[0]?.toString(), a[1]?.toString(), a[9]].join(',')).join('|') : '');
      if (_ascensionCache.key === key) {
        _ascensionCache.hits++;
        for (const [stat, value] of _ascensionCache.effects) a0_0xe80cf6(stat, value);
        return a0_0x2d8d76 = _ascensionCache.value.slice();
      }
      _ascensionCache.misses++;
      const effects = [];
      const value = _captureAscensionEffects(effects);
      _ascensionCache.key = key;
      _ascensionCache.value = value.slice();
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
      if (!_canCacheAscension(state)) return _originalAscensionPoints();
      const availableLayers=availablePrestigePoints.length;
      const bestLayer=state.stats?.[23], growth=a0_0x1ffbfd;
      let hit = old !== null &&
        old.availableLayers === availableLayers &&
        Object.is(old.bestLayer,bestLayer) && old.growth === growth &&
        Object.is(old.startTime,state.ascentionStartTime) &&
        Object.is(old.lastUnlock,state.lastAutoUnlockTime) &&
        old.clock === state.tickClock &&
        old.plen === (state.prestige?.length || 0) &&
        _ascPartEqual(state.level, old.level) &&
        _ascPartEqual(state.highestAscensionLevel, old.highest) &&
        old.asc.length === (asc?.length || 0);
      if (hit) {
        for(let j=2;j<9;j++){
          if(!Object.is(state.trials[j],old.trials[j-2])) { hit=false; break; }
        }
      }
      if (hit) {
        for (let j = 0; j < old.asc.length; j++) {
          const a = asc[j], p = old.asc[j];
          if (!_ascPartEqual(a[0], p[0]) ||
              !_ascPartEqual(a[1], p[1]) ||
              !Object.is(a[9], p[2]) || !Object.is(a[10], p[3]) ||
              !Object.is(a[11], p[4]) || !Object.is(a[13], p[5])) { hit = false; break; }
        }
      }
      if (hit) {
        _ascensionCache.hits++;
        for (const [stat, value] of _ascensionCache.effects) a0_0xe80cf6(stat, value);
        return a0_0x2d8d76 = _ascensionCache.value.slice();
      }
      _ascensionCache.misses++;
      // Capture the pre-call key: the original query itself has side effects.
      const snapshotBeforeCall = {
        availableLayers,bestLayer,growth,startTime:state.ascentionStartTime,
        lastUnlock:state.lastAutoUnlockTime,trials:state.trials.slice(2,9),
        clock: state.tickClock, plen: state.prestige?.length || 0,
        level: _ascPart(state.level),
        highest: _ascPart(state.highestAscensionLevel),
        asc: asc ? asc.map(a => [_ascPart(a[0]), _ascPart(a[1]), a[9], a[10], a[11], a[13]]) : []
      };
      const effects = [];
      const value = _captureAscensionEffects(effects);
      _ascensionCache.snapshot = snapshotBeforeCall;
      _ascensionCache.value = value.slice();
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
  'PL:a0_0x4acd01.prestige?.length??0,' +
  'AP:getAvailableAscensionPoints().map(String),' +
  'ascension:a0_0x4acd01.ascension?.map(a=>[String(a[0]),String(a[1]),a[9]])??[]})',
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
if(soaPrestige){
  const {tryLivePrestigeCore}=require('../kernel/prestige-transition.js');
  context.__soaPrestigeCore=(mode,upper,...args)=>{
    const applied=tryLivePrestigeCore(mode,upper,...args,readLivePrestigeColumns);
    if(applied){
      if(upper>0)soaResetCounts[mode]++;
      soaResetCounts[mode+'Cores']++;
    }
    return applied;
  };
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
  ...record,
  ...(soaResetCounts ? {soaResets:soaResetCounts} : {}),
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
  const full = process.env.BUY_TRACE_FULL === '1';
  const beforeEnabled = process.env.BUY_TRACE_BEFORE === '1';
  const detail = Number(process.env.BUY_TRACE_STATE_EVENT || '0');
  if(!Number.isInteger(detail)||detail<0||detail>limit)
    throw new Error('BUY_TRACE_STATE_EVENT must be between zero and BUY_TRACE_MAX');
  const fd = fs.openSync(path.resolve(process.env.BUY_TRACE_PATH), 'w');
  let written = 0;
  context.__buyerTraceEmit = (virtualTime, clock, argsText, stateText, beforeText, calls, maxDepth) => {
    written++;
    const record = {
      event: written,
      virtualNow: virtualTime,
      tickClock: clock,
      args: argsText,
      calls,
      maxDepth,
      sha256: hashText(stateText)
    };
    const includeState=full||written===detail;
    if (includeState) record.state = JSON.parse(stateText);
    if (beforeEnabled && beforeText) {
      record.beforeSHA256 = hashText(beforeText);
      if(includeState)record.beforeState = JSON.parse(beforeText);
    }
    fs.writeSync(fd, JSON.stringify(record) + '\n');
  };
  const script = String.raw`
    var _buyerTraceDepth = 0, _buyerTraceRoots = 0, _buyerTraceCalls = 0, _buyerTraceMaxDepth = 0;
    var _originalBuyerForTrace = a0_0x1ee8cf;
    a0_0x1ee8cf = function(...args) {
      const root = _buyerTraceDepth++ === 0;
      const traceThis = _buyerTraceRoots < __TRACE_LIMIT__;
      if (traceThis) {
        if (root) { _buyerTraceCalls = 0; _buyerTraceMaxDepth = 0; }
        _buyerTraceCalls++;
        _buyerTraceMaxDepth = Math.max(_buyerTraceMaxDepth, _buyerTraceDepth);
      }
      const before = traceThis && root && __TRACE_BEFORE__
        ? JSON.stringify(a0_0x4acd01) : null;
      try { return _originalBuyerForTrace.apply(this, args); }
      finally {
        _buyerTraceDepth--;
        if (root && ++_buyerTraceRoots <= __TRACE_LIMIT__) {
          __buyerTraceEmit(virtualNow, a0_0x4acd01.tickClock,
            JSON.stringify(args), JSON.stringify(a0_0x4acd01),before,
            _buyerTraceCalls, _buyerTraceMaxDepth);
        }
      }
    };
  `.replaceAll('__TRACE_LIMIT__', String(limit)).replace('__TRACE_BEFORE__', beforeEnabled?'true':'false');
  runGame(script, context);
  buyerTrace = {close() { fs.closeSync(fd); }, get written() { return written; }};
}

// Diagnostic-only: snapshots at the EXACT lower-row reset-loop boundary.
// This does not replace the game engine. Every JSONL record contains real
// Prestige state data: keep it private, and never commit the output.
let resetSliceProbe=null;
if(process.env.RESET_SLICE_PATH){
  const limit=Number(process.env.RESET_SLICE_MAX||'80');
  if(!Number.isInteger(limit)||limit<1||limit>20000)
    throw Error('RESET_SLICE_MAX must be between 1 and 20000');
  const fd=fs.openSync(path.resolve(process.env.RESET_SLICE_PATH),'w');
  let recorded=0;
  function collect(rows){
    return {
      rows:JSON.parse(JSON.stringify(rows)),
      components:rows.map((r,i)=>{
        if(!Array.isArray(r)||r.length<19)
          throw Error('Unexpected prestige row '+i);
        return Array.from({length:6},(_,j)=>{
          const d=r[j];
          if(!d||typeof d.sign!=='number'||
             typeof d.layer!=='number'||typeof d.mag!=='number')
            throw Error('Non-Decimal prestige slot '+i+':'+j);
          return {sign:d.sign,layer:d.layer,mag:d.mag};
        });
      })
    };
  }
  context.__resetSliceStart=(_mode,_upper,rows)=>
    recorded<limit?Object.assign(collect(rows),{
      upperFlagDefined:typeof rows[_upper]?.[16]!=='undefined'
    }):null;
  context.__resetSliceFinish=(mode,upper,before,rows)=>{
    if(before===null||recorded>=limit)return;
    const after=collect(rows);
    recorded++;
    fs.writeSync(fd,JSON.stringify({
      event:recorded,mode,upper,before,after
    })+'\n');
  };
  const upperFd=process.env.UPPER_REWARD_PATH?
    fs.openSync(path.resolve(process.env.UPPER_REWARD_PATH),'w'):null;
  if(upperFd!==null){
    let upperRecorded=0;
    context.__upperRewardStart=(mode,upper,reward,rows)=>{
      if(upperRecorded>=limit)return null;
      if(mode!=='auto'&&mode!=='manualExisting')
        throw Error('Unsupported upper reward mode');
      return {
        before:collect(rows),
        reward:{sign:reward.sign,layer:reward.layer,mag:reward.mag}
      };
    };
    context.__upperRewardFinish=(mode,upper,token,rows)=>{
      if(token===null||upperRecorded>=limit)return;
      const after=collect(rows);
      upperRecorded++;
      fs.writeSync(upperFd,JSON.stringify({
        event:upperRecorded,mode,upper,
        reward:token.reward,timestamp:rows[upper][18],
        before:token.before,after
      })+'\n');
    };
  }
  resetSliceProbe={close(){
    fs.closeSync(fd);
    if(upperFd!==null)fs.closeSync(upperFd);
  }};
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
if (resetSliceProbe) resetSliceProbe.close();
