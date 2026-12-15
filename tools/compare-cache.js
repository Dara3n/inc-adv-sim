#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const base = path.resolve(__dirname, '..');
const gameDir = path.resolve(process.env.GAME_DIR || path.join(base, 'incremental-adventures'));
const save = path.resolve(process.env.SAVE_FILE || path.join(base, 'save.txt'));
const engine = path.join(base, 'simulator', 'ia-native-active.js');
const hours = String(process.env.HOURS || '0.5');
const repeats = Number(process.env.REPEATS || 3);
const timeoutMs = Number(process.env.TIMEOUT_MS || 120000);
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 30) throw Error('REPEATS must be between 1 and 30');
if (!fs.existsSync(path.join(gameDir, 'gniller-hoist.js'))) {
  console.error('First run: node tools/predecode.js incremental-adventures && node tools/hoist-prestige.js incremental-adventures');
  process.exit(1);
}
const cases = [
  {name:'reference', cache:'0'},
  {name:'prestige-cache', cache:'1'}
];
const measurements = Object.fromEntries(cases.map(c=>[c.name,[]]));
let stateHash;
for (let i=0; i<repeats; i++) {
  for (const candidate of i%2===0 ? cases : [...cases].reverse()) {
    const run = spawnSync(process.execPath,[engine,gameDir,save,hours],{
      cwd:base, encoding:'utf8',timeout:timeoutMs,
      env:{...process.env, UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',HOIST:'1',
        RNG_SEED:process.env.RNG_SEED??'8128',HASH:'1',CACHE_PRESTIGE:candidate.cache}
    });
    if (run.error || run.status!==0) {
      console.error('BENCH ERROR ['+candidate.name+']: '+
        (run.error?.message || run.stderr.slice(0,800)));
      process.exit(1);
    }
    const records=run.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
      .map(s=>JSON.parse(s.slice(6)));
    if (records.length!==2) throw Error('Unexpected BENCH records for '+candidate.name);
    const last=records.at(-1);
    if (!last.stateSHA256) throw Error('HASH=1 did not produce stateSHA256');
    if (stateHash===undefined) stateHash=last.stateSHA256;
    if (stateHash!==last.stateSHA256) {
      console.error('STATE MISMATCH ['+candidate.name+']',
        'expected='+stateHash,'actual='+last.stateSHA256);
      process.exit(2);
    }
    measurements[candidate.name].push(last.wallSeconds);
    console.log(candidate.name,'repetition',i+1,
      'wallSeconds',last.wallSeconds.toFixed(3),'hash',last.stateSHA256.slice(0,12));
  }
}
for(const [name, values] of Object.entries(measurements)){
  const sorted=[...values].sort((a,b)=>a-b);
  console.log('SUMMARY',JSON.stringify({name,hours:Number(hours),repeats,
    medianSeconds:sorted[Math.floor(sorted.length/2)],
    minSeconds:sorted[0],maxSeconds:sorted.at(-1),stateEquivalent:true}));
}
