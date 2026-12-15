#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {headlessFlags,tunedFlags,tunedPowerFlags,tunedRewardFlags}=
  require('../simulator/headless-optimizations.js');

const root=path.resolve(__dirname,'..');
const dir=path.resolve(process.env.GAME_DIR||path.join(root,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(root,'save.txt'));
const engine=path.join(root,'simulator','ia-native-active.js');
const hours=Number(process.env.HOURS||'6');
const repeats=Number(process.env.REPEATS||'2');
const timeout=Number(process.env.TIMEOUT_MS||180000);
const feature=process.argv[2];
const alternatives={
  '--soa-reset':{name:'soa-reset',flags:{SOA_RESET:'1'}},
  '--soa-core':{name:'soa-core',flags:{SOA_RESET:'1',SOA_PRESTIGE_CORE:'1'}},
  '--layer-one':{name:'layer-one',flags:{FAST_COST_LAYER1:'1'}},
  '--stat-cost-cache':{name:'stat-cost-cache',flags:{CACHE_STAT_COST:'1'}},
  '--headless':{name:'headless',flags:headlessFlags},
  '--tuned':{name:'tuned',flags:tunedFlags},
  '--tuned-power':{name:'tuned-power',flags:tunedPowerFlags,baseline:{name:'tuned',flags:tunedFlags}},
  '--tuned-rewards':{name:'tuned-rewards',flags:tunedRewardFlags,
    baseline:{name:'tuned-power',flags:tunedPowerFlags}}
};
if(feature!==undefined&&!Object.hasOwn(alternatives,feature))
  throw Error('Use '+Object.keys(alternatives).join(', ')+' to compare an experimental feature');
const alternative=alternatives[feature];
if(!Number.isFinite(hours)||hours<=0||!Number.isInteger(repeats)||repeats<1||repeats>15
   || !Number.isFinite(timeout)||timeout<=0)
  throw Error('Use HOURS > 0, REPEATS 1..15 and TIMEOUT_MS > 0');
if(!fs.existsSync(path.join(dir,'gniller-reset-seed-hoist.js')))
  throw Error('Generate engine through tools/hoist-reset-seeds.js first.');
if(alternative?.flags.SOA_RESET&&!fs.existsSync(path.join(dir,'gniller-soa-reset.js')))
  throw Error('Generate the SoA reset source with tools/build-reset-slice-probe.js GAME_DIR --soa.');
if(alternative?.flags.MULTIBUY_OLD_COST&&!fs.existsSync(path.join(dir,'gniller-multibuy-cost-reuse.js')))
  throw Error('Generate the multibuy source with tools/reuse-multibuy-old-cost.js GAME_DIR.');

const checkpoints=hours>=6?[0.5,1,3,hours]:
  hours>=1?[0.5,hours]:[hours];
const command=[engine,dir,save,...checkpoints.map(String)];
const selectedContext=process.env.DIRECT_CONTEXT==='1'?'1':'0';
const cases=alternative?[
  {name:'reference',...alternative.baseline,direct:selectedContext},
  {...alternative,direct:selectedContext}
]:[
  {name:'vm-context',direct:'0'},
  {name:'direct-context',direct:'1'}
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
        FAST:'1',FAST_COST_LAYER1:'0',FAST_COST_LAYER2:'0',CACHE_STAT_COST:'0',NO_PANEL:'1',BUYER_MEMO:'1',
        NO_ASCENSION_PROGRESS:'0',FAST_DECIMAL_CMP:'0',
        FAST_DECIMAL_CTOR:'0',FAST_DECIMAL_COMPONENTS:'0',FAST_DECIMAL_POW:'0',
        CACHE_REWARD_FACTORS:'0',MULTIBUY_OLD_COST:'0',
        RESET_SEED_HOIST:'1',TABLE_KEYS_ONCE:'1',SOA_RESET:'0',SOA_PRESTIGE_CORE:'0',
        RNG_SEED:process.env.RNG_SEED??'8128',HASH:'1',DIRECT_CONTEXT:candidate.direct,
        BUY_TRACE_PATH:'',RESET_SLICE_PATH:'',UPPER_REWARD_PATH:'',...candidate.flags}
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
    if(candidate.flags?.SOA_RESET==='1'){
      const fields=candidate.flags.SOA_PRESTIGE_CORE==='1'?['manualCores','autoCores']:['manual','auto'];
      if(fields.every(field=>last.soaResets[field]===records[0].soaResets[field]))
        throw Error('The benchmark did not exercise the selected SoA feature');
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
    acceleration:hours*3600/median,
    minSeconds:sorted[0],maxSeconds:sorted.at(-1),
    stateEquivalent:true,checkpoints}));
}
