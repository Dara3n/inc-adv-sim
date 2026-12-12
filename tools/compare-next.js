#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const base = path.resolve(__dirname, '..');
const gameDir = path.resolve(process.env.GAME_DIR || path.join(base, 'incremental-adventures'));
const save = path.resolve(process.env.SAVE_FILE || path.join(base, 'save.txt'));
const engine = path.join(base, 'simulator', 'ia-native-active.js');
const hours = String(process.env.HOURS || '6');
const repeats = Number(process.env.REPEATS || 2);
const timeoutMs = Number(process.env.TIMEOUT_MS || 180000);
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 15 ||
    !Number.isFinite(Number(hours)) || Number(hours) <= 0 ||
    !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
  console.error('Use HOURS > 0, REPEATS 1..15 and TIMEOUT_MS > 0.');
  process.exit(2);
}
if (!fs.existsSync(path.join(gameDir, 'gniller-reuse-bonus.js'))) {
  console.error('Generate game sources with predecode, hoist-prestige, prestige-denominators, prestige-scales and prestige-bonus-reuse.');
  process.exit(2);
}
const variants = [
  {name:'reference',bonus:'0',ascFast:'0'},
  {name:'reuse-bonus',bonus:'1',ascFast:'0'},
  {name:'reuse-and-fast-ascension',bonus:'1',ascFast:'1'}
];
const measurements = Object.fromEntries(variants.map(v=>[v.name,[]]));
let stateHash;
for(let i=0;i<repeats;i++){
  const order=i%2===0?variants:[...variants].reverse();
  for(const candidate of order){
    const run=spawnSync(process.execPath,[engine,gameDir,save,hours],{
      cwd:base,encoding:'utf8',timeout:timeoutMs,maxBuffer:40*1024*1024,
      env:{...process.env,UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',HOIST:'1',
        DENOM:'1',SCALE:'1',BONUS_REUSE:candidate.bonus,
        CACHE_PRESTIGE:'1',CACHE_ASCENSION:'1',CACHE_ASCENSION_FAST:candidate.ascFast,
        RENDER:'0',HASH:'1'}
    });
    if(run.error || run.status!==0) {
      console.error('BENCH ERROR ['+candidate.name+']: '+
        (run.error?.message || run.stderr.slice(0,1000)));
      process.exit(1);
    }
    const records=run.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    if(records.length!==2) throw Error('Wrong BENCH records for '+candidate.name);
    const final=records.at(-1);
    if(!final.stateSHA256) throw Error('No SHA-256 from '+candidate.name);
    if(stateHash===undefined) stateHash=final.stateSHA256;
    if(stateHash!==final.stateSHA256) {
      console.error('STATE MISMATCH ['+candidate.name+'] expected='+stateHash+
        ' actual='+final.stateSHA256);
      process.exit(2);
    }
    measurements[candidate.name].push(final.wallSeconds);
    console.log(candidate.name,'repetition',i+1,'wallSeconds',final.wallSeconds.toFixed(3),
      'hash',final.stateSHA256.slice(0,12));
  }
}
for(const [name,values] of Object.entries(measurements)){
  const sorted=[...values].sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  const median=sorted.length%2===1?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  console.log('SUMMARY',JSON.stringify({name,hours:Number(hours),repeats,
    medianSeconds:median,
    acceleration:3600*Number(hours)/median,
    minSeconds:sorted[0],maxSeconds:sorted.at(-1),stateEquivalent:true}));
}
