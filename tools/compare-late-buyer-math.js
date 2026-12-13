#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const dir=path.resolve(process.env.GAME_DIR||path.join(root,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(root,'save.txt'));
const engine=path.join(root,'simulator','ia-native-active.js');
const hours=Number(process.env.HOURS||'6'),repeats=Number(process.env.REPEATS||'2');
const timeout=Number(process.env.TIMEOUT_MS||180000);
if(!Number.isFinite(hours)||hours<=0||!Number.isInteger(repeats)||repeats<1||repeats>15
   ||!Number.isFinite(timeout)||timeout<=0)
  throw Error('Use HOURS > 0, REPEATS 1..15, TIMEOUT_MS > 0');
for(const filename of ['gniller-reset-seed-hoist.js','gniller-buyer-math-kernel.js'])
  if(!fs.existsSync(path.join(dir,filename)))
    throw Error('Missing '+filename+'; run tools/build-buyer-math-kernel.js');
const cases=[
  {name:'reference',kernel:0,inv:0,cost:0},
  {name:'kernel-disabled',kernel:1,inv:0,cost:0},
  {name:'inverse-only',kernel:1,inv:1,cost:0},
  {name:'cost-only',kernel:1,inv:0,cost:1},
  {name:'both',kernel:1,inv:1,cost:1}
];
const checkpoints=hours>=6?[0.1,0.5,1,3,hours]:
  hours>=1?[0.1,0.5,hours]:[hours];
const command=[engine,dir,save,...checkpoints.map(String)];
const results=Object.fromEntries(cases.map(item=>[item.name,[]]));
let stateHashes;
for(let repeat=0;repeat<repeats;repeat++){
  const order=repeat%2===0?cases:[...cases].reverse();
  for(const item of order){
    const env={...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
      LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
      SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
      CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
      FAST_COST_LAYER2:'0',NO_PANEL:'1',NO_STATS_PANEL:'1',
      BUYER_MEMO:'1',TABLE_KEYS_ONCE:'1',RESET_SEED_HOIST:'1',
      MULTIBUY_OLD_COST:'0',BUY_PROFILE:'0',EVENT_PROFILE:'0',
      PRESTIGE_INPUT_PROFILE:'0',BUYER_STAT_CACHE:'0',RESET_SEED_MEMO:'0',
      BUYER_MATH_KERNEL:String(item.kernel),BUYER_MATH_INVERSE:String(item.inv),
      BUYER_MATH_COST:String(item.cost),
      DIRECT_CONTEXT:process.env.DIRECT_CONTEXT==='0'?'0':'1',
      HASH:'1'};
    const r=spawnSync(process.execPath,command,{
      cwd:root,encoding:'utf8',timeout,maxBuffer:40*1024*1024,env
    });
    if(r.error||r.status!==0)throw Error(item.name+': '+
      (r.error?.message||r.stderr.slice(0,1200)||r.stdout.slice(-600)));
    const bench=r.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    if(bench.length!==checkpoints.length+1)
      throw Error('Unexpected BENCH records for '+item.name);
    const hashes=bench.map(v=>v.stateSHA256);
    if(hashes.some(hash=>!hash))throw Error('Missing state SHA-256 for '+item.name);
    if(stateHashes===undefined)stateHashes=hashes;
    if(hashes.some((hash,i)=>hash!==stateHashes[i])){
      console.error('STATE MISMATCH',item.name,hashes.map((hash,i)=>({
        hours:i?checkpoints[i-1]:0,match:hash===stateHashes[i]})));
      process.exit(2);
    }
    const seconds=bench.at(-1).wallSeconds;
    results[item.name].push(seconds);
    console.log(item.name,'repetition',repeat+1,
      'wallSeconds',seconds.toFixed(3),'hash',hashes.at(-1).slice(0,12));
  }
}
function median(values){
  const a=[...values].sort((a,b)=>a-b),mid=Math.floor(a.length/2);
  return a.length%2?a[mid]:(a[mid-1]+a[mid])/2;
}
const baseline=median(results.reference);
for(const [name,values] of Object.entries(results)){
  const seconds=median(values);
  console.log('SUMMARY',JSON.stringify({name,hours,repeats,
    medianSeconds:seconds,acceleration:hours*3600/seconds,
    relativeTimeSavingPercent:100*(baseline-seconds)/baseline,
    minSeconds:Math.min(...values),maxSeconds:Math.max(...values),
    stateEquivalent:true,checkpoints}));
}
