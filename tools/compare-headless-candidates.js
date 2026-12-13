#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const gameDir=path.resolve(process.env.GAME_DIR||path.join(root,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(root,'save.txt'));
const engine=path.join(root,'simulator','ia-native-active.js');
const hours=Number(process.env.HOURS||'6'),repeats=Number(process.env.REPEATS||'2');
const timeout=Number(process.env.TIMEOUT_MS||180000);
if(!Number.isFinite(hours)||hours<=0||!Number.isInteger(repeats)||repeats<1||repeats>15
  ||!Number.isFinite(timeout)||timeout<=0)
  throw Error('Use HOURS > 0, REPEATS 1..15, TIMEOUT_MS > 0');
for(const file of ['gniller-reset-seed-hoist.js','gniller-multibuy-cost-reuse.js'])
  if(!fs.existsSync(path.join(gameDir,file)))
    throw Error('Missing '+file+'; regenerate the complete source transform chain');
const checkpoints=hours>=6?[0.5,1,3,hours]:hours>=1?[0.5,hours]:[hours];
const command=[engine,gameDir,save,...checkpoints.map(String)];
const cases=[
  {name:'reference',panel:false,multibuy:false},
  {name:'no-stats-panel',panel:true,multibuy:false},
  {name:'multibuy-cost-reuse',panel:false,multibuy:true},
  {name:'combined',panel:true,multibuy:true}
];
const results=Object.fromEntries(cases.map(item=>[item.name,[]]));
let stateHashes;
for(let i=0;i<repeats;i++){
  // Reverse each second repetition to reduce order/thermal bias.
  const order=i%2===0?cases:[...cases].reverse();
  for(const item of order){
    const run=spawnSync(process.execPath,command,{
      cwd:root,encoding:'utf8',timeout,maxBuffer:40*1024*1024,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
        CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
        FAST_COST_LAYER2:'0',NO_PANEL:'1',BUYER_MEMO:'1',
        TABLE_KEYS_ONCE:'1',RESET_SEED_HOIST:'1',
        NO_STATS_PANEL:item.panel?'1':'0',
        MULTIBUY_OLD_COST:item.multibuy?'1':'0',
        DIRECT_CONTEXT:process.env.DIRECT_CONTEXT==='0'?'0':'1',
        HASH:'1'}
    });
    if(run.error||run.status!==0)throw Error(item.name+': '+
      (run.error?.message||run.stderr.slice(0,1200)||run.stdout.slice(-600)));
    const checkpointsOutput=run.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    if(checkpointsOutput.length!==checkpoints.length+1)
      throw Error('Missing BENCH records for '+item.name);
    const hashes=checkpointsOutput.map(row=>row.stateSHA256);
    if(hashes.some(hash=>!hash))throw Error('Missing SHA256 for '+item.name);
    if(stateHashes===undefined)stateHashes=hashes;
    if(hashes.some((hash,j)=>hash!==stateHashes[j])){
      console.error('STATE MISMATCH',item.name,hashes.map((hash,j)=>({
        hours:checkpointsOutput[j].hours,match:hash===stateHashes[j]})));
      process.exit(2);
    }
    const last=checkpointsOutput.at(-1);
    results[item.name].push(last.wallSeconds);
    console.log(item.name,'repetition',i+1,'wallSeconds',
      last.wallSeconds.toFixed(3),'hash',last.stateSHA256.slice(0,12));
  }
}
function median(values){
  const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  return sorted.length%2===1?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
const old=median(results.reference);
for(const [name,values] of Object.entries(results)){
  const sorted=[...values].sort((a,b)=>a-b),med=median(sorted);
  console.log('SUMMARY',JSON.stringify({name,hours,repeats,medianSeconds:med,
    acceleration:hours*3600/med,relativeTimeSavingPercent:100*(old-med)/old,
    minSeconds:sorted[0],maxSeconds:sorted.at(-1),
    stateEquivalent:true,checkpoints}));
}
