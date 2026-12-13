#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const root=path.resolve(__dirname,'..');
const dir=path.resolve(process.env.GAME_DIR||path.join(root,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(root,'save.txt'));
const engine=path.join(root,'simulator','ia-native-active.js');
const hours=Number(process.env.HOURS||'6');
const repeats=Number(process.env.REPEATS||'2');
const timeout=Number(process.env.TIMEOUT_MS||180000);
if(!Number.isFinite(hours)||hours<=0||!Number.isInteger(repeats)||repeats<1||repeats>15
   || !Number.isFinite(timeout)||timeout<=0)
  throw Error('Use HOURS > 0, REPEATS 1..15 and TIMEOUT_MS > 0');
if(!fs.existsSync(path.join(dir,'gniller-reset-seed-hoist.js')))
  throw Error('Generate engine through tools/hoist-reset-seeds.js first.');

const checkpoints=hours>=6?[0.5,1,3,hours]:
  hours>=1?[0.5,hours]:[hours];
const command=[engine,dir,save,...checkpoints.map(String)];
const cases=[
  {name:'reference',skip:'0'},
  {name:'no-stats-panel',skip:'1'}
];
const measurements=Object.fromEntries(cases.map(item=>[item.name,[]]));
let stateHashes;
for(let i=0;i<repeats;i++){
  const order=i%2===0?cases:[...cases].reverse();
  for(const candidate of order){
    const r=spawnSync(process.execPath,command,{
      cwd:root,encoding:'utf8',timeout,maxBuffer:40*1024*1024,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
        CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
        FAST_COST_LAYER2:'0',NO_PANEL:'1',BUYER_MEMO:'1',
        RESET_SEED_HOIST:'1',TABLE_KEYS_ONCE:'1',
        HASH:'1',DIRECT_CONTEXT:process.env.DIRECT_CONTEXT==='0'?'0':'1',
        NO_STATS_PANEL:candidate.skip}
    });
    if(r.error||r.status!==0) throw Error(candidate.name+': '+
      (r.error?.message||r.stderr.slice(0,1200)||r.stdout.slice(-600)));
    const records=r.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    if(records.length!==checkpoints.length+1)
      throw Error('Wrong BENCH checkpoint count for '+candidate.name+
        ': expected '+(checkpoints.length+1)+' got '+records.length);
    const currentHashes=records.map(record=>record.stateSHA256);
    if(currentHashes.some(v=>!v)) throw Error('Missing SHA-256 for '+candidate.name);
    if(stateHashes===undefined)stateHashes=currentHashes;
    if(currentHashes.some((v,j)=>v!==stateHashes[j])){
      console.error('STATE MISMATCH',candidate.name,
        currentHashes.map((v,j)=>({hours:records[j].hours,match:v===stateHashes[j]})));
      process.exit(2);
    }
    const last=records.at(-1);
    measurements[candidate.name].push(last.wallSeconds);
    console.log(candidate.name,'repetition',i+1,'wallSeconds',
      last.wallSeconds.toFixed(3),'hash',last.stateSHA256.slice(0,12));
  }
}
for(const [name,values] of Object.entries(measurements)){
  const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  const median=sorted.length%2===1?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  console.log('SUMMARY',JSON.stringify({name,hours,repeats,medianSeconds:median,
    acceleration:hours*3600/median,
    minSeconds:sorted[0],maxSeconds:sorted.at(-1),
    stateEquivalent:true,checkpoints}));
}
