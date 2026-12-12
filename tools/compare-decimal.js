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
const cases = [
  {name: 'reference', env: {UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',FAST:'1'}},
  {name: 'decimal-constructor-experimental',env:{UI:'0',SAVE:'0',STEP:'1000',LITERALS:'1',FAST:'2'}}
];
const results = {};
for (const testCase of cases) results[testCase.name] = [];
for (let index = 0; index < repeats; index++) {
  for (const testCase of index % 2 === 0 ? cases : [...cases].reverse()) {
    const run = spawnSync(process.execPath, [engine, gameDir, save, hours], {
      encoding:'utf8', cwd:base, timeout:timeoutMs,
      env:{...process.env,...testCase.env}
    });
    if (run.error || run.status !== 0) {
      console.error('BENCH ERROR ['+testCase.name+']: '+(run.error?.message || run.stderr.slice(0,800)));
      process.exit(1);
    }
    const records = run.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH ')).map(s=>JSON.parse(s.slice(6)));
    if (records.length !== 2) throw Error('Expected exactly two benchmark records for '+testCase.name);
    const record = records[1];
    results[testCase.name].push(record);
    console.log(testCase.name, 'repetition', index+1, 'wallSeconds', record.wallSeconds.toFixed(3));
  }
}
const stableString = object => JSON.stringify(object);
const reference = results.reference.map(r=>stableString(r.state));
for (const [name,records] of Object.entries(results)) {
  for (const record of records) {
    if (!reference.includes(stableString(record.state))) {
      console.error('STATE MISMATCH for '+name+':', JSON.stringify(record.state));
      process.exitCode = 2;
    }
  }
  const numbers = records.map(r=>r.wallSeconds).sort((a,b)=>a-b);
  console.log('SUMMARY',JSON.stringify({name, repeats, hours:Number(hours),
    medianSeconds:numbers[Math.floor(numbers.length/2)],
    minSeconds:numbers[0],maxSeconds:numbers.at(-1),stateEquivalent:!process.exitCode}));
}
