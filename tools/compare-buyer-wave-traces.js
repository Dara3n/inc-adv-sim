#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const {headlessFlags,tunedFlags,tunedPowerFlags,tunedRewardFlags}=
  require('../simulator/headless-optimizations.js');
const {spawnSync} = require('node:child_process');

const base = path.resolve(__dirname, '..');
const gameDir = path.resolve(process.env.GAME_DIR || path.join(base, 'incremental-adventures'));
const save = path.resolve(process.env.SAVE_FILE || path.join(base, 'save.txt'));
const engine = path.join(base, 'simulator', 'ia-native-active.js');
const hours = Number(process.env.HOURS || '0.1');
const maxEvents = Number(process.env.TRACE_MAX || '10000');
const mode = process.env.BUY_VARIANT || 'cost';
const timeout = Number(process.env.TIMEOUT_MS || '180000');
const variants = {
  cost: ['BUY_COST_HOIST', 'gniller-buyer-cost-hoist.js'],
  full: ['TABLE_KEYS_ONCE', 'gniller-buyer-budget-keys.js'],
  reset: ['RESET_SEED_HOIST', 'gniller-reset-seed-hoist.js'],
  soa: ['SOA_RESET', 'gniller-soa-reset.js'],
  core: ['SOA_PRESTIGE_CORE', 'gniller-soa-reset.js'],
  'layer-one': ['FAST_COST_LAYER1', 'gniller-reset-seed-hoist.js'],
  'stat-cost-cache': ['CACHE_STAT_COST', 'gniller-reset-seed-hoist.js'],
  multibuy: ['MULTIBUY_OLD_COST', 'gniller-multibuy-cost-reuse.js'],
  headless: ['NO_ASCENSION_PROGRESS', 'gniller-reset-seed-hoist.js'],
  tuned: ['MULTIBUY_OLD_COST', 'gniller-multibuy-cost-reuse.js'],
  'tuned-power': ['FAST_DECIMAL_POW', 'gniller-multibuy-cost-reuse.js'],
  'tuned-rewards': ['CACHE_REWARD_FACTORS', 'gniller-multibuy-cost-reuse.js'],
  direct: ['DIRECT_CONTEXT', 'gniller-reset-seed-hoist.js'],
  chain: ['RESET_SEED_HOIST', 'gniller-reset-seed-hoist.js']
};
if (!(hours > 0) || !Number.isFinite(hours) || !Number.isInteger(maxEvents) ||
    maxEvents < 1 || maxEvents > 1000000 || !Object.hasOwn(variants,mode))
  throw Error('Use HOURS > 0, TRACE_MAX in [1,1000000], BUY_VARIANT='+Object.keys(variants).join('|'));
const [toggle,engineName] = variants[mode];
const referenceFile = {
  reset:'gniller-buyer-budget-keys.js', multibuy:'gniller-reset-seed-hoist.js',
  soa:'gniller-reset-seed-hoist.js', core:'gniller-reset-seed-hoist.js',
  'layer-one':'gniller-reset-seed-hoist.js', 'stat-cost-cache':'gniller-reset-seed-hoist.js',
  direct:'gniller-reset-seed-hoist.js', chain:'gniller-min.js',
  headless:'gniller-reset-seed-hoist.js', tuned:'gniller-reset-seed-hoist.js',
  'tuned-power':'gniller-multibuy-cost-reuse.js', 'tuned-rewards':'gniller-multibuy-cost-reuse.js'
}[mode] || 'gniller-buyer-memo.js';
for(const file of new Set([referenceFile,engineName])){
  if(!fs.existsSync(path.join(gameDir,file)))
    throw Error('Missing generated source '+file+'. Run the complete transformation chain first.');
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(), 'ia-buyer-waves-'));
const traceFiles=['reference.jsonl','candidate.jsonl'].map(file=>path.join(dir,file));
const keepTrace=process.env.KEEP_TRACE==='1';
function run(optimized, tracePath, detail=0){
  const baselineSource = !optimized && mode === 'chain';
  const cached=baselineSource?'0':'1';
  const useReset = ['soa','core','layer-one','stat-cost-cache','multibuy','direct',
    'headless','tuned','tuned-power','tuned-rewards'].includes(mode);
  const flags={...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
    RNG_SEED:process.env.RNG_SEED??'8128',
    LITERALS:'0',HOIST:'0',DENOM:'0',SCALE:'0',BONUS_REUSE:'0',
    SKIP_PRESTIGE_UI:cached,CACHE_PRESTIGE:cached,CACHE_ASCENSION:cached,
    CACHE_ASCENSION_FAST:cached,FAST_MUL:'0',FAST_INVERSE:'0',
    FAST:'1',FAST_COST_LAYER1:'0',FAST_COST_LAYER2:'0',CACHE_STAT_COST:'0',
    NO_ASCENSION_PROGRESS:'0',FAST_DECIMAL_CMP:'0',FAST_DECIMAL_CTOR:'0',
    FAST_DECIMAL_COMPONENTS:'0',FAST_DECIMAL_POW:'0',CACHE_REWARD_FACTORS:'0',
    NO_PANEL:'1',BUYER_MEMO:baselineSource?'0':'1',
    BUY_COST_HOIST:'0',BUY_BUDGET_HOIST:'0',TABLE_KEYS_ONCE:mode==='reset'?'1':'0',
    RESET_SEED_HOIST:useReset?'1':'0',MULTIBUY_OLD_COST:'0',
    SOA_RESET:optimized&&mode==='core'?'1':'0',SOA_PRESTIGE_CORE:'0',
    ...(mode==='direct'?{DIRECT_CONTEXT:'0'}:{}),
    ...(optimized?{[toggle]:'1'}:{}),
    ...(optimized&&mode==='headless'?headlessFlags:{}),
    ...(optimized&&mode==='tuned'?tunedFlags:{}),
    ...(mode==='tuned-power'?(optimized?tunedPowerFlags:tunedFlags):{}),
    ...(mode==='tuned-rewards'?(optimized?tunedRewardFlags:tunedPowerFlags):{}),
    BUY_PROFILE:'0',EVENT_PROFILE:'0',BUY_PROFILE_DISTRIBUTION:'0',BUY_WAVE_PROFILE:'0',
    RESET_SLICE_PATH:'',UPPER_REWARD_PATH:'',
    BUY_TRACE_PATH:tracePath,BUY_TRACE_MAX:String(detail||maxEvents),
    BUY_TRACE_FULL:keepTrace&&!detail?'1':'0',BUY_TRACE_BEFORE:'1',BUY_TRACE_STATE_EVENT:String(detail),
    HASH:'1'};
  const r=spawnSync(process.execPath,[engine,gameDir,save,String(hours)],{
    cwd:base,encoding:'utf8',timeout,maxBuffer:40*1024*1024,env:flags
  });
  if(r.error || r.status !== 0)
    throw Error((optimized?'candidate':'reference')+': '+(r.error?.message ||
      r.stderr.slice(0,1200)));
  const records = r.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
    .map(s=>JSON.parse(s.slice(6)));
  if(records.length!==2||records.some(record=>!(/^[a-f0-9]{64}$/.test(record.stateSHA256))))
    throw Error('Missing BENCH records or complete save hashes');
  return records;
}
async function* readTrace(file){
  const input=fs.createReadStream(file,{encoding:'utf8'});
  const lines=readline.createInterface({input,crlfDelay:Infinity});
  try{
    for await(const line of lines) if(line)yield JSON.parse(line);
  }finally{
    lines.close();
    input.destroy();
  }
}
async function loadDetail(optimized,event){
  const file=path.join(dir,optimized?'candidate-detail.jsonl':'reference-detail.jsonl');
  run(optimized,file,event);
  for await(const record of readTrace(file)) if(record.event===event)return record;
}
async function reportDivergence(event,left,right){
  const phase=!left||!right?'missing':left.beforeSHA256!==right.beforeSHA256?'before':'after';
  const side=phase==='before'?'beforeState':'state';
  const summary=record=>record&&{at:record.virtualNow,clock:record.tickClock,
    sha256:record.sha256,beforeSHA256:record.beforeSHA256,args:record.args,
    calls:record.calls,maxDepth:record.maxDepth};
  console.error('FIRST_BUYER_DIVERGENCE',JSON.stringify({
    event,phase,reference:summary(left),candidate:summary(right)
  }));
  if(left&&right){
    if(!left[side]||!right[side]){
      try{
        const replayLeft=await loadDetail(false,event);
        const replayRight=await loadDetail(true,event);
        if(replayLeft?.sha256!==left.sha256||replayRight?.sha256!==right.sha256||
           replayLeft.beforeSHA256!==left.beforeSHA256||replayRight.beforeSHA256!==right.beforeSHA256){
          console.error('The first divergence did not reproduce during detail replay');
          return;
        }
        left=replayLeft;
        right=replayRight;
      }catch(error){
        console.error('Detail replay failed:',error.message);
        return;
      }
    }
    const lfile=path.join(dir,'reference-state.json');
    const rfile=path.join(dir,'candidate-state.json');
    fs.writeFileSync(lfile,JSON.stringify(left[side])+'\n');
    fs.writeFileSync(rfile,JSON.stringify(right[side])+'\n');
    const diff=spawnSync(process.execPath,[path.join(base,'tools','diff-state.js'),
      lfile,rfile,'--max=20'],{cwd:base,encoding:'utf8',timeout:30000,
        env:{...process.env,FORCE_COLOR:'0',NODE_DISABLE_COLORS:'1'}});
    console.error('STATE_DIFF\n'+(diff.stdout||diff.stderr||diff.error?.message||'').slice(0,8000));
  }
}
async function compare(){
  const reference=run(false,traceFiles[0]);
  const candidate=run(true,traceFiles[1]);
  const initialEqual=reference[0].stateSHA256===candidate[0].stateSHA256;
  console.log('TRACE',JSON.stringify({hours,variant:mode,maxEvents,initialEqual}));
  if(!initialEqual)throw Error('The initial saves already differ');
  const a=readTrace(traceFiles[0]),b=readTrace(traceFiles[1]);
  const fields=['event','beforeSHA256','sha256','virtualNow','tickClock','calls','maxDepth','args'];
  let comparedBuyerWaves=0,recursiveWaves=0,maxDepth=0;
  let divergence;
  try{
    while(true){
      const [referenceEvent,candidateEvent]=await Promise.all([a.next(),b.next()]);
      if(referenceEvent.done&&candidateEvent.done)break;
      const left=referenceEvent.value,right=candidateEvent.value;
      if(!left||!right||fields.some(field=>left[field]!==right[field])){
        divergence={left,right};
        break;
      }
      comparedBuyerWaves++;
      if(left.calls>1)recursiveWaves++;
      maxDepth=Math.max(maxDepth,left.maxDepth);
    }
  }finally{
    await Promise.all([a.return(),b.return()]);
  }
  if(divergence){
    await reportDivergence(comparedBuyerWaves+1,divergence.left,divergence.right);
    return 2;
  }
  if(comparedBuyerWaves===0)throw Error('No buyer waves were exercised');
  const finalSHA256=reference.at(-1).stateSHA256;
  if(finalSHA256!==candidate.at(-1).stateSHA256){
    console.error('FINAL_SAVE_DIVERGENCE',JSON.stringify({
      reference:finalSHA256,candidate:candidate.at(-1).stateSHA256
    }));
    return 2;
  }
  const soaResets=candidate.at(-1).soaResets?Object.fromEntries(['manual','auto','manualCores','autoCores'].map(key=>[
    key,candidate.at(-1).soaResets[key]-candidate[0].soaResets[key]
  ])):undefined;
  console.log('PASS',JSON.stringify({comparedBuyerWaves,recursiveWaves,maxDepth,
    finalHashEqual:true,finalSHA256,soaResets,reachedTraceLimit:comparedBuyerWaves===maxEvents}));
  return 0;
}
compare().then(code=>{
  process.exitCode=code;
}).catch(error=>{
  console.error('BUYER TRACE ERROR:',error.message);
  process.exitCode=1;
}).finally(()=>{
  if (keepTrace) console.log('TRACE_FILES',dir);
  else fs.rmSync(dir,{recursive:true,force:true});
});
