#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const gameDir=path.resolve(process.env.GAME_DIR||path.join(root,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(root,'save.txt'));
const hours=Number(process.env.HOURS||'0.1');
if(!Number.isFinite(hours)||hours<=0||hours>6)
  throw Error('Use HOURS > 0 and <= 6');
for(const file of ['gniller-reset-seed-hoist.js','gniller-prestige-prefix-query.js'])
  if(!fs.existsSync(path.join(gameDir,file)))
    throw Error('Missing '+file+'; regenerate the transformed source chain');
const flags={...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
  LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
  SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
  CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',FAST_INVERSE:'0',
  FAST_COST_LAYER2:'0',NO_PANEL:'1',NO_STATS_PANEL:'1',
  BUYER_MEMO:'1',TABLE_KEYS_ONCE:'1',RESET_SEED_HOIST:'1',
  MULTIBUY_OLD_COST:'0',BUY_PROFILE:'0',EVENT_PROFILE:'0',
  PRESTIGE_INPUT_PROFILE:'0',PRESTIGE_QUERY_PROFILE:'1',
  PRESTIGE_CACHE_PROFILE:'1',PRESTIGE_PREFIX_LOOP_PROFILE:'1',
  DIRECT_CONTEXT:'1',HASH:'1'};
let expected;
for(const name of ['reference','prestige-prefix-query']){
  const candidate=name!=='reference';
  const r=spawnSync(process.execPath,[
    path.join(root,'simulator','ia-native-active.js'),
    gameDir,save,String(hours)
  ],{
    cwd:root,env:{...flags,PRESTIGE_PREFIX_QUERY:candidate?'1':'0'},
    encoding:'utf8',timeout:180000,maxBuffer:40*1024*1024
  });
  if(r.error||r.status!==0)throw Error(name+': '+
    (r.error?.message||r.stderr.slice(0,2000)||r.stdout.slice(-600)));
  const bench=r.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
    .map(s=>JSON.parse(s.slice(6)));
  if(bench.length!==2)throw Error('Missing BENCH records: '+name);
  const rec=bench.at(-1),hash=rec.stateSHA256;
  if(!hash)throw Error('Missing SHA-256');
  if(expected===undefined)expected=hash;
  if(hash!==expected)throw Error('DIAGNOSTIC STATE DIVERGENCE: '+name+
    ' '+expected+' != '+hash);
  console.log('PRESTIGE_QUERY_DIAGNOSTIC',JSON.stringify({
    name,hours,sha256:hash,
    cache:rec.prestigeCacheProfile,query:rec.prestigeQueryProfile,
    exactPrestigeLoopIterations:rec.prestigeExactLoopIterations,
    note:'Diagnostic only, not a timed performance comparison.'
  }));
}
