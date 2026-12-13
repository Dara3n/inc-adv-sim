#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const root=path.resolve(__dirname,'..');
const gameDir=path.resolve(process.env.GAME_DIR||path.join(root,'incremental-adventures'));
const save=path.resolve(process.env.SAVE_FILE||path.join(root,'save.txt'));
const hours=Number(process.env.HOURS||'0.1');
const maxEvents=Number(process.env.TRACE_MAX||'1000');
const timeout=Number(process.env.TIMEOUT_MS||180000);
if(!Number.isFinite(hours)||hours<=0 ||
   !Number.isInteger(maxEvents)||maxEvents<1||maxEvents>100000 ||
   !Number.isFinite(timeout)||timeout<=0)
  throw Error('Use HOURS > 0, TRACE_MAX between 1 and 100000, TIMEOUT_MS > 0');
if(!fs.existsSync(path.join(gameDir,'gniller-reset-seed-hoist.js')))
  throw Error('Generate game sources through tools/hoist-reset-seeds.js first');

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-buyer-corpus-'));
const trace=path.join(dir,'private-buyer-corpus.jsonl');
try{
  const args=[path.join(root,'simulator','ia-native-active.js'),
    gameDir,save,String(hours)];
  const game=spawnSync(process.execPath,args,{
    cwd:root,encoding:'utf8',timeout,maxBuffer:40*1024*1024,
    env:{...process.env,UI:'0',SAVE:'0',RENDER:'0',STEP:'1000',
      LITERALS:'1',HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
      SKIP_PRESTIGE_UI:'1',CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',
      CACHE_ASCENSION_FAST:'1',FAST_MUL:'0',NO_PANEL:'1',BUYER_MEMO:'1',
      TABLE_KEYS_ONCE:'1',RESET_SEED_HOIST:'1',
      DIRECT_CONTEXT:process.env.DIRECT_CONTEXT==='1'?'1':'0',
      HASH:'1',BUY_TRACE_PATH:trace,BUY_TRACE_FULL:'1',
      BUY_TRACE_BEFORE:'1',BUY_TRACE_MAX:String(maxEvents)}
  });
  if(game.error||game.status!==0)throw Error('Simulator failed: '+
    (game.error?.message||game.stderr.slice(0,1000)||game.stdout.slice(-600)));
  const bench=game.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
    .map(s=>JSON.parse(s.slice(6)));
  if(bench.length!==2)throw Error('Unexpected BENCH records count');
  console.log('FINAL_SAVE',JSON.stringify({hours,sha256:bench.at(-1).stateSHA256,
    prestigeLayers:bench.at(-1).state.PL}));
  const analysis=spawnSync(process.execPath,[
    path.join(root,'tools','analyze-buyer-corpus.js'),trace
  ],{cwd:root,encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});
  if(analysis.error||analysis.status!==0)throw Error('Corpus analyzer failed: '+
    (analysis.error?.message||analysis.stderr.slice(0,1500)));
  process.stdout.write(analysis.stdout);
  if(process.env.KEEP_TRACE==='1')
    console.log('PRIVATE_TRACE_PATH',trace);
} catch(error) {
  console.error('BUYER CORPUS ERROR:',error.message);
  process.exitCode=1;
} finally {
  if(process.env.KEEP_TRACE!=='1')fs.rmSync(dir,{recursive:true,force:true});
}
