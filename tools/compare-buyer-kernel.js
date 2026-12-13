#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const dir=path.resolve(process.env.GAME_DIR||path.join(root,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(root,'save.txt'));
const engine=path.join(root,'simulator','ia-native-active.js');
const hours=Number(process.env.HOURS||'6'),repeats=Number(process.env.REPEATS||'2');
const timeout=Number(process.env.TIMEOUT_MS||180000);
if(!Number.isFinite(hours)||hours<=0||!Number.isInteger(repeats)||repeats<1||repeats>15)
  throw new Error('Use HOURS > 0 and REPEATS 1..15');
for(const filename of ['gniller-buyer-memo.js','gniller-buyer-cost-hoist.js',
                       'gniller-buyer-budget-hoist.js','gniller-buyer-budget-keys.js']){
  if(!fs.existsSync(path.join(dir,filename)))
    throw new Error('Missing '+filename+'; regenerate the buyer transform chain first');
}
const cases=[
  {name:'buyer-memo',mode:'memo'},
  {name:'old+new-cost-hoist',mode:'cost'},
  {name:'cost+budget+table-keys',mode:'full'}
];
const measurements=Object.fromEntries(cases.map(item=>[item.name,[]]));
const checkpoints=hours>=6?[0.5,1,3,hours]:hours>=1?[0.5,hours]:[hours];
const args=[engine,dir,save,...checkpoints.map(String)];
let hashes;
for(let i=0;i<repeats;i++){
  const order=i%2===0?cases:[...cases].reverse();
  for(const candidate of order){
    const r=spawnSync(process.execPath,args,{
      cwd:root,encoding:'utf8',timeout,maxBuffer:40*1024*1024,
      env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
        LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
        CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
        NO_PANEL:'1',BUYER_MEMO:'1',BUY_COST_HOIST:candidate.mode==='cost'?'1':'0',
        BUY_BUDGET_HOIST:'0',TABLE_KEYS_ONCE:candidate.mode==='full'?'1':'0',
        FAST_COST_LAYER2:'0',HASH:'1'}
    });
    if(r.error||r.status!==0)throw new Error(candidate.name+': '+
      (r.error?.message||r.stderr.slice(0,800)));
    const records=r.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    if(records.length!==checkpoints.length+1)
      throw Error('Missing checkpoint BENCH records: '+candidate.name);
    const current=records.map(record=>record.stateSHA256);
    if(current.some(v=>!v))throw Error('Missing SHA256');
    if(hashes===undefined)hashes=current;
    if(current.some((v,j)=>v!==hashes[j])){
      console.error('STATE MISMATCH',candidate.name,
        current.map((h,j)=>({hours:records[j].hours,match:h===hashes[j]})));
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
    acceleration:hours*3600/median,minSeconds:sorted[0],
    maxSeconds:sorted.at(-1),stateEquivalent:true,checkpoints}));
}
