#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const base=path.resolve(__dirname,'..');
const dir=path.resolve(process.env.GAME_DIR||path.join(base,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(base,'save.txt'));
const engine=path.join(base,'simulator','ia-native-active.js');
const hours=Number(process.env.HOURS||'6'),repeats=Number(process.env.REPEATS||'2');
const timeout=Number(process.env.TIMEOUT_MS||180000);
if(!Number.isFinite(hours)||hours<=0||!Number.isInteger(repeats)||repeats<1||repeats>15)
  throw new Error('Use HOURS > 0, REPEATS 1..15');
if(!fs.existsSync(path.join(dir,'gniller-buyer-cost-hoist.js')))
  throw new Error('Generate source with node tools/memoize-buyer-config.js first');
const cases=[{name:'reference',enabled:'0'},{name:'buyer-cost-hoist',enabled:'1'}];
const measurements=Object.fromEntries(cases.map(item=>[item.name,[]]));
let stateHash;
for(let i=0;i<repeats;i++){
  const order=i%2===0?cases:[...cases].reverse();
  for(const candidate of order){
    const r=spawnSync(process.execPath,[engine,dir,save,String(hours)],{
      cwd:base,encoding:'utf8',timeout,maxBuffer:40*1024*1024,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
        CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
        NO_PANEL:'1',BUYER_MEMO:'1',BUY_COST_HOIST:candidate.enabled,HASH:'1'}
    });
    if(r.error||r.status!==0)throw new Error(candidate.name+': '+(r.error?.message||r.stderr.slice(0,800)));
    const checkpoints=r.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    if(checkpoints.length!==2)throw new Error('Missing BENCH records: '+candidate.name);
    const last=checkpoints.at(-1);
    if(!last.stateSHA256)throw new Error('Missing SHA256');
    if(stateHash===undefined)stateHash=last.stateSHA256;
    if(stateHash!==last.stateSHA256){
      console.error('STATE MISMATCH',candidate.name,stateHash,last.stateSHA256);
      process.exit(2);
    }
    measurements[candidate.name].push(last.wallSeconds);
    console.log(candidate.name,'repetition',i+1,'wallSeconds',
      last.wallSeconds.toFixed(3),'hash',last.stateSHA256.slice(0,12));
  }
}
for(const [name,values] of Object.entries(measurements)){
  const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  const median=sorted.length%2===1?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  console.log('SUMMARY',JSON.stringify({name,hours,repeats,medianSeconds:median,
    acceleration:hours*3600/median,minSeconds:sorted[0],
    maxSeconds:sorted.at(-1),stateEquivalent:true}));
}
