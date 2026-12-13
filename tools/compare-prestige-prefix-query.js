#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const dir=path.resolve(process.env.GAME_DIR||path.join(root,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(root,'save.txt'));
const engine=path.join(root,'simulator','ia-native-active.js');
const hours=Number(process.env.HOURS||'6'),repeats=Number(process.env.REPEATS||'3');
const timeout=Number(process.env.TIMEOUT_MS||180000);
const prestigeCacheEnabled=process.env.TEST_PRESTIGE_CACHE!=='0';
if(!Number.isFinite(hours)||hours<=0||!Number.isInteger(repeats)||repeats<1||repeats>15
   ||!Number.isFinite(timeout)||timeout<=0)
  throw Error('Use HOURS > 0, REPEATS 1..15 and TIMEOUT_MS > 0');
for(const filename of ['gniller-reset-seed-hoist.js','gniller-prestige-prefix-query.js'])
  if(!fs.existsSync(path.join(dir,filename)))
    throw Error('Missing '+filename+'; run tools/prestige-prefix-query.js');
const points=hours>=6?[0.1,0.5,1,3,hours]:
  hours>=1?[0.1,0.5,hours]:[hours];
const command=[engine,dir,save,...points.map(String)];
const cases=[{name:'reference',enabled:false},
  {name:'prestige-prefix-query',enabled:true}];
const results={reference:[],'prestige-prefix-query':[]};
let expected;
function run(item,repetition,measure){
  const flags={...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
    LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
    SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:prestigeCacheEnabled?'1':'0',CACHE_ASCENSION:'1',
    CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
    FAST_COST_LAYER2:'0',NO_PANEL:'1',NO_STATS_PANEL:'1',
    BUYER_MEMO:'1',TABLE_KEYS_ONCE:'1',RESET_SEED_HOIST:'1',
    MULTIBUY_OLD_COST:'0',BUY_PROFILE:'0',EVENT_PROFILE:'0',
    PRESTIGE_INPUT_PROFILE:'0',
    PRESTIGE_PREFIX_QUERY:item.enabled?'1':'0',
    SHARE_RESET_SEED:'0',SHARE_RESET_SEED_GUARD:'0',
    DIRECT_CONTEXT:process.env.DIRECT_CONTEXT==='0'?'0':'1',
    HASH:'1',PRESTIGE_CACHE_PROFILE:prestigeCacheEnabled?'1':'0'};
  const r=spawnSync(process.execPath,command,{
    cwd:root,encoding:'utf8',timeout,maxBuffer:40*1024*1024,env:flags
  });
  if(r.error||r.status!==0)throw Error(item.name+': '+
    (r.error?.message||r.stderr.slice(0,2000)||r.stdout.slice(-600)));
  const records=r.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
    .map(s=>JSON.parse(s.slice(6)));
  if(records.length!==points.length+1)
    throw Error('Unexpected BENCH records for '+item.name);
  const hashes=records.map(record=>record.stateSHA256);
  if(hashes.some(hash=>!hash))throw Error('Missing SHA-256 for '+item.name);
  if(expected===undefined)expected=hashes;
  if(hashes.some((hash,i)=>hash!==expected[i])){
    console.error('STATE MISMATCH',item.name,hashes.map((hash,i)=>({
      hours:i?points[i-1]:0,match:hash===expected[i]})));
    process.exit(2);
  }
  const last=records.at(-1),seconds=last.wallSeconds;
  if(measure)results[item.name].push({seconds,cache:last.prestigeCacheProfile});
  console.log(item.name,'repetition',repetition,'wallSeconds',
    seconds.toFixed(3),'hash',hashes.at(-1).slice(0,12),
    'prestigeCache',JSON.stringify(last.prestigeCacheProfile));
}
for(let repetition=0;repetition<repeats;repetition++){
  for(const item of repetition%2===0?cases:[...cases].reverse())
    run(item,repetition+1,true);
}

function median(values){
  const a=[...values].sort((a,b)=>a-b),mid=Math.floor(a.length/2);
  return a.length%2?a[mid]:(a[mid-1]+a[mid])/2;
}
const baseline=median(results.reference.map(v=>v.seconds));
const pairedSavingPercent=results.reference.map((x,i)=>
  100*(x.seconds-results['prestige-prefix-query'][i].seconds)/x.seconds);
console.log('PAIRED',JSON.stringify({hours,repeats,
  savingPercentByRepetition:pairedSavingPercent,
  medianPairedSavingPercent:median(pairedSavingPercent),
  candidateFasterPairs:pairedSavingPercent.filter(x=>x>0).length,
  note:'Positive savings require consistent repeats; execution-order and thermal noise remain possible.'}));
for(const [name,values] of Object.entries(results)){
  const seconds=median(values.map(v=>v.seconds));
  console.log('SUMMARY',JSON.stringify({name,hours,repeats,
    medianSeconds:seconds,acceleration:hours*3600/seconds,
    relativeTimeSavingPercent:100*(baseline-seconds)/baseline,
    minSeconds:Math.min(...values.map(v=>v.seconds)),
    maxSeconds:Math.max(...values.map(v=>v.seconds)),
    prestigeCacheLastRun:values.at(-1).cache,
    stateEquivalent:true,checkpoints:points,prefixQuery:true,
    prestigeCacheEnabled}));
}
