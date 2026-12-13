#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const base = path.resolve(__dirname, '..');
const gameDir = path.resolve(process.env.GAME_DIR || path.join(base, 'incremental-adventures'));
const save = path.resolve(process.env.SAVE_FILE || path.join(base, 'save.txt'));
const engine = path.join(base, 'simulator', 'ia-native-active.js');
const hours = Number(process.env.HOURS || '0.1');
const maxEvents = Number(process.env.TRACE_MAX || '10000');
const mode = process.env.BUY_VARIANT || 'cost';
const timeout = Number(process.env.TIMEOUT_MS || '180000');
if (!(hours > 0) || !Number.isFinite(hours) || !Number.isInteger(maxEvents) ||
    maxEvents < 1 || maxEvents > 1000000 || !['cost','full','reset','component','primitivekeys'].includes(mode))
  throw Error('Use HOURS > 0, TRACE_MAX between 1 and 1000000, BUY_VARIANT=cost|full|reset|component|primitivekeys');
const engineName = mode === 'primitivekeys' ? 'gniller-primitive-cache-keys.js' : mode === 'component' ? 'gniller-component-cache-keys.js' : mode === 'reset' ? 'gniller-reset-seed-hoist.js' : mode === 'full' ? 'gniller-buyer-budget-keys.js' : 'gniller-buyer-cost-hoist.js';
for(const file of ['gniller-buyer-memo.js', ...((mode==='reset'||mode==='component'||mode==='primitivekeys')?['gniller-buyer-budget-keys.js','gniller-reset-seed-hoist.js']:[]), engineName]){
  if(!fs.existsSync(path.join(gameDir,file)))
    throw Error('Missing generated source '+file+'. Run the complete transformation chain first.');
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(), 'ia-buyer-waves-'));
const traceFiles=['reference.jsonl','candidate.jsonl'].map(file=>path.join(dir,file));
function run(optimized, tracePath){
  const flags={...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
    LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
    SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
    CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
    FAST_COST_LAYER2:'0',NO_PANEL:'1',BUYER_MEMO:'1',
    BUY_COST_HOIST:optimized&&mode==='cost'?'1':'0',
    BUY_BUDGET_HOIST:'0',TABLE_KEYS_ONCE:['reset','component','primitivekeys'].includes(mode)||(optimized&&mode==='full')?'1':'0',
    RESET_SEED_HOIST:(optimized&&mode==='reset')||mode==='component'||mode==='primitivekeys'?'1':'0',
    COMPONENT_CACHE_KEYS:optimized&&['component','primitivekeys'].includes(mode)?'1':'0',
    COMPONENT_CACHE_KEYS_PRIMITIVE:optimized&&mode==='primitivekeys'?'1':'0',
    BUY_PROFILE:'0',BUY_PROFILE_DISTRIBUTION:'0',BUY_WAVE_PROFILE:'0',
    NO_STATS_PANEL:['component','primitivekeys'].includes(mode)?'1':(process.env.NO_STATS_PANEL||'0'),
    BUY_TRACE_PATH:tracePath,BUY_TRACE_MAX:String(maxEvents),BUY_TRACE_FULL:'1',
    HASH:'1'};
  const r=spawnSync(process.execPath,[engine,gameDir,save,String(hours)],{
    cwd:base,encoding:'utf8',timeout,maxBuffer:40*1024*1024,env:flags
  });
  if(r.error || r.status !== 0)
    throw Error((optimized?'candidate':'reference')+': '+(r.error?.message ||
      r.stderr.slice(0,1200)));
  const records = r.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
    .map(s=>JSON.parse(s.slice(6)));
  if(records.length!==2)throw Error('Missing BENCH records');
  return records;
}
function readTrace(file){
  return fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean)
    .map(line=>JSON.parse(line));
}
let exitCode=0;
try {
  const reference=run(false,traceFiles[0]);
  const candidate=run(true,traceFiles[1]);
  const a=readTrace(traceFiles[0]),b=readTrace(traceFiles[1]);
  const initialEqual=reference[0].stateSHA256===candidate[0].stateSHA256;
  console.log('TRACE',JSON.stringify({hours,variant:mode,maxEvents,
    referenceEvents:a.length,candidateEvents:b.length,initialEqual}));
  if(!initialEqual) throw Error('The initial saves already differ');
  const limit=Math.min(a.length,b.length);
  let first=-1;
  for(let i=0;i<limit;i++){
    if(a[i].sha256!==b[i].sha256 ||
       a[i].virtualNow!==b[i].virtualNow ||
       a[i].tickClock!==b[i].tickClock ||
       a[i].args!==b[i].args){
      first=i;break;
    }
  }
  if(first<0 && a.length!==b.length)first=limit;
  if(first>=0){
    const left=a[first],right=b[first];
    console.error('FIRST_BUYER_DIVERGENCE',JSON.stringify({
      event:first+1,
      reference:left && {at:left.virtualNow,clock:left.tickClock,sha256:left.sha256,args:left.args},
      candidate:right && {at:right.virtualNow,clock:right.tickClock,sha256:right.sha256,args:right.args}
    }));
    if(left?.state && right?.state){
      const lfile=path.join(dir,'reference-state.json');
      const rfile=path.join(dir,'candidate-state.json');
      fs.writeFileSync(lfile,JSON.stringify(left.state)+'\n');
      fs.writeFileSync(rfile,JSON.stringify(right.state)+'\n');
      const diff=spawnSync(process.execPath,[path.join(base,'tools','diff-state.js'),
        lfile,rfile,'--max=20'],{cwd:base,encoding:'utf8',timeout:30000,
          env:{...process.env,FORCE_COLOR:'0',NODE_DISABLE_COLORS:'1'}});
      console.error('STATE_DIFF\n'+(diff.stdout||diff.stderr).slice(0,8000));
    }
    exitCode=2;
  } else {
    console.log('PASS',JSON.stringify({comparedBuyerWaves:a.length,
      finalHashEqual:reference.at(-1).stateSHA256===candidate.at(-1).stateSHA256,
      finalSHA256:reference.at(-1).stateSHA256,
      reachedTraceLimit:a.length===maxEvents,
      warning:'Tracing is diagnostic and intentionally not a performance benchmark.'}));
    if(reference.at(-1).stateSHA256!==candidate.at(-1).stateSHA256)exitCode=2;
  }
} catch(error) {
  console.error('BUYER TRACE ERROR:',error.message);
  exitCode=1;
} finally {
  if(process.env.KEEP_TRACE === '1')console.log('TRACE_FILES',dir);
  else fs.rmSync(dir,{recursive:true,force:true});
}
process.exitCode=exitCode;
