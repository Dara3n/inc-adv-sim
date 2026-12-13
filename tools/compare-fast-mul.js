#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const base = path.resolve(__dirname, '..');
const gameDir = path.resolve(process.env.GAME_DIR || path.join(base, 'incremental-adventures'));
const save = path.resolve(process.env.SAVE_FILE || path.join(base, 'save.txt'));
const engine = path.join(base, 'simulator', 'ia-native-active.js');
const hours = Number(process.env.HOURS || 1);
const repeats = Number(process.env.REPEATS || 5);
const timeoutMs = Number(process.env.TIMEOUT_MS || 120000);
if (!(hours > 0) || !Number.isFinite(hours) || !Number.isInteger(repeats) ||
    repeats < 1 || repeats > 15 || !(timeoutMs > 0))
  throw Error('HOURS must be positive, REPEATS 1..15, TIMEOUT_MS > 0');
for (const filename of ['gniller-reuse-bonus.js','break_eternity-fastmul.min.js']) {
  if (!fs.existsSync(path.join(gameDir,filename)))
    throw Error('Generate '+filename+' before benchmarking');
}
const cases = [{name:'reference',fast:'0'},{name:'fast-mul',fast:'1'}];
const measurements = Object.fromEntries(cases.map(item=>[item.name,[]]));
let hash;
for(let i=0;i<repeats;i++){
  for(const item of i%2===0 ? cases : [...cases].reverse()){
    const run=spawnSync(process.execPath,[engine,gameDir,save,String(hours)],{
      cwd:base,encoding:'utf8',timeout:timeoutMs,maxBuffer:40*1024*1024,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',
        HOIST:'1',DENOM:'1',SCALE:'1',BONUS_REUSE:'1',
        CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:'1',
        RENDER:'0',FAST_MUL:item.fast,HASH:'1'}
    });
    if(run.error || run.status!==0) throw Error(item.name+': '+
      (run.error?.message || run.stderr.slice(0,800)));
    const checkpoints=run.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    if(checkpoints.length!==2)throw Error('Missing BENCH records for '+item.name);
    const record=checkpoints.at(-1);
    if(!record.stateSHA256)throw Error('No hash for '+item.name);
    if(hash===undefined)hash=record.stateSHA256;
    if(hash!==record.stateSHA256){
      console.error('STATE MISMATCH for '+item.name,hash,record.stateSHA256);
      process.exit(2);
    }
    measurements[item.name].push(record.wallSeconds);
    console.log(item.name,'repetition',i+1,'wallSeconds',record.wallSeconds.toFixed(3),
      'hash',record.stateSHA256.slice(0,12));
  }
}
for(const [name,values] of Object.entries(measurements)){
  const sorted=[...values].sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  const median=sorted.length%2===1?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  console.log('SUMMARY',JSON.stringify({name,hours,repeats,medianSeconds:median,
    acceleration:hours*3600/median,minSeconds:sorted[0],
    maxSeconds:sorted.at(-1),stateEquivalent:true}));
}
