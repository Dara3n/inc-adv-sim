#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const gameDir=path.resolve(process.env.GAME_DIR||path.join(root,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(root,'save.txt'));
const hours=Number(process.env.HOURS||'0.1');
const limit=Number(process.env.RESET_SLICE_MAX||'80');
if(!Number.isFinite(hours)||hours<=0||hours>6||
   !Number.isInteger(limit)||limit<1||limit>20000)
  throw Error('Use HOURS in (0,6] and RESET_SLICE_MAX in [1,20000]');

function execute(command,args,env,timeout=180000){
  const r=spawnSync(command,args,{
    cwd:root,env:{...process.env,...env},encoding:'utf8',
    timeout,maxBuffer:40*1024*1024
  });
  if(r.error||r.status!==0)
    throw Error((r.error?.message||r.stderr||r.stdout).slice(-6000));
  return r.stdout;
}
const chain=[
  'predecode','hoist-prestige','prestige-denominators','prestige-scales',
  'prestige-bonus-reuse','remove-prestige-ui','memoize-buyer-config',
  'hoist-buyer-costs','hoist-buyer-budget','hoist-prestige-table-keys',
  'hoist-reset-seeds'
];
for(const name of chain)
  execute(process.execPath,[path.join(root,'tools',name+'.js'),gameDir],{});
execute(process.execPath,[
  path.join(root,'tools/build-reset-slice-probe.js'),gameDir
],{});
execute(process.execPath,[
  path.join(root,'tools/build-upper-reward-probe.js'),gameDir
],{});

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ia-reset-vertical-'));
const trace=path.join(tmp,'reset-slices.jsonl');
const upperTrace=path.join(tmp,'upper-rewards.jsonl');
const engine=path.join(root,'simulator/ia-native-active.js');
const flags={
  UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',LITERALS:'1',HOIST:'1',
  DENOM:'1',SCALE:'1',BONUS_REUSE:'1',SKIP_PRESTIGE_UI:'1',
  CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',
  FAST_MUL:'0',FAST_INVERSE:'0',FAST_COST_LAYER2:'0',
  NO_PANEL:'1',NO_STATS_PANEL:'1',BUYER_MEMO:'1',
  TABLE_KEYS_ONCE:'1',RESET_SEED_HOIST:'1',MULTIBUY_OLD_COST:'0',
  BUY_PROFILE:'0',EVENT_PROFILE:'0',PRESTIGE_INPUT_PROFILE:'0',
  DIRECT_CONTEXT:'1',HASH:'1'
};
function run(extra){
  const stdout=execute(process.execPath,
    [engine,gameDir,save,String(hours)],{...flags,...extra});
  const records=stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
    .map(s=>JSON.parse(s.slice(6)));
  if(records.length!==2||records.some(r=>!r.stateSHA256))
    throw Error('Expected initial and final complete-save SHA256');
  return records.map(r=>r.stateSHA256);
}
let success=false;
try{
  const reference=run({RESET_SLICE_PATH:''});
  const probed=run({RESET_SLICE_PATH:trace,
    UPPER_REWARD_PATH:upperTrace,RESET_SLICE_MAX:String(limit)});
  if(reference.some((hash,i)=>hash!==probed[i]))
    throw Error('RESET_PROBE_CHANGED_GAME_SAVE: '+JSON.stringify(
      reference.map((hash,i)=>({checkpoint:i,match:hash===probed[i]}))));
  console.log('RESET_PROBE_SAVE_PASS',JSON.stringify({
    hours,initialHash:reference[0],finalHash:reference[1],
    fullSaveHashEqual:true
  }));
  const result=execute(process.execPath,[
    path.join(root,'tools/verify-reset-slices.js'),trace,gameDir
  ],{},180000);
  process.stdout.write(result);
  const upperResult=execute(process.execPath,[
    path.join(root,'tools/verify-upper-rewards.js'),upperTrace,gameDir
  ],{},180000);
  process.stdout.write(upperResult);
  success=true;
}finally{
  if(process.env.KEEP_RESET_SLICES==='1'){
    console.log('RESET_SLICE_PRIVATE_FILES',JSON.stringify({directory:tmp,resetTrace:trace,upperRewardTrace:upperTrace,
      note:'contains prestige state from the real save; do not commit'}));
  }else fs.rmSync(tmp,{recursive:true,force:true});
}
if(!success)process.exitCode=1;
