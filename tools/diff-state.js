#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const {createHash} = require('node:crypto');

function usage() {
  console.error('Uso: node tools/diff-state.js baseline.json candidate.json [--ignore-telemetry | --ignore-combat-log] [--max=30]');
  process.exit(2);
}
const [aFile,bFile,...flags] = process.argv.slice(2);
if (!aFile || !bFile) usage();
const ignoreTelemetry = flags.includes('--ignore-telemetry');
const ignoreCombatLog = flags.includes('--ignore-combat-log');
const maxFlag = flags.find(s => s.startsWith('--max='));
const max = maxFlag ? Number(maxFlag.slice(6)) : 30;
if (!Number.isInteger(max) || max < 1 || max > 500) usage();
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const hash = data => createHash('sha256').update(data).digest('hex');
const omitted = new Set(ignoreTelemetry ? ['stats','combatLog'] : ignoreCombatLog ? ['combatLog'] : []);
let count=0;
const report = (path, a, b) => {
  count++;
  if (count <= max) {
    const compact = v => {
      const str = JSON.stringify(v);
      return str === undefined ? '(absent)' : str.length > 200 ? str.slice(0,200)+'…' : str;
    };
    console.log(path, compact(a), '=>', compact(b));
  }
};
function compare(a,b,p) {
  if(equal(a,b)) return;
  if (a !== null && b !== null &&
      typeof a === 'object' && typeof b === 'object' &&
      Array.isArray(a) === Array.isArray(b)) {
    if (Array.isArray(a)) {
      if (a.length !== b.length) report(p+'.length',a.length,b.length);
      for (let i=0; i<Math.min(a.length,b.length);i++) compare(a[i],b[i],p+'['+i+']');
    } else {
      const keys = new Set([...Object.keys(a),...Object.keys(b)]);
      for(const key of keys) {
        if(p==='$' && omitted.has(key)) continue;
        compare(a[key],b[key],p+'.'+key);
      }
    }
  } else report(p,a,b);
}
try {
  const rawA=fs.readFileSync(aFile,'utf8');
  const rawB=fs.readFileSync(bFile,'utf8');
  const a=JSON.parse(rawA), b=JSON.parse(rawB);
  console.log('SHA256 (file A):',hash(JSON.stringify(a)));
  console.log('SHA256 (file B):',hash(JSON.stringify(b)));
  compare(a,b,'$');
  console.log('Different fields:',count, '| printed:',Math.min(max,count),
    '| ignored root fields:',[...omitted].join(',')||'(none)');
  if(count > max) console.log('…',count-max,'additional differences omitted');
  if(count) process.exitCode = 1;
} catch(error) {
  console.error('DIFF ERROR:',error.message);
  process.exitCode = 2;
}
