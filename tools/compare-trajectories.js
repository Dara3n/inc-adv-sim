#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const base = path.resolve(__dirname, '..');
const sourceDir = path.resolve(process.env.GAME_DIR || path.join(base, 'incremental-adventures'));
const save = path.resolve(process.env.SAVE_FILE || path.join(base, 'save.txt'));
const engine = path.join(base,'simulator','ia-native-active.js');
const hours = Number(process.env.HOURS || 6);
const interval = Number(process.env.CHECKPOINT || 0.25);
const stepReference = Number(process.env.STEP_A || 1000);
const stepCandidate = Number(process.env.STEP_B || 2000);
const timeoutMs = Number(process.env.TIMEOUT_MS || 300000);
if (!(hours > 0) || !(interval > 0) ||
    ![hours, interval, stepReference, stepCandidate, timeoutMs].every(Number.isFinite) ||
    stepReference <= 0 || stepCandidate <= 0 ||
    hours / interval > 300) {
  console.error('Use positive HOURS, CHECKPOINT, STEP_A, STEP_B and TIMEOUT_MS; max 300 checkpoints.');
  process.exit(2);
}
const checkpoints = [];
for(let i=1;i<=Math.floor((hours + 1e-8)/interval);i++)
  checkpoints.push(Number((i*interval).toFixed(9)));
if (!checkpoints.length || Math.abs(checkpoints.at(-1)-hours)>1e-7)
  checkpoints.push(hours);
if (checkpoints.some(h =>
  !Number.isInteger(h*3600000/stepReference) ||
  !Number.isInteger(h*3600000/stepCandidate))) {
  console.error('Checkpoints must land on exact multiples of both STEP_A and STEP_B.');
  process.exit(2);
}
function run(step) {
  const cmd = [engine,sourceDir,save,...checkpoints.map(String)];
  const result = spawnSync(process.execPath,cmd,{
    cwd:base,encoding:'utf8',timeout:timeoutMs,maxBuffer:40*1024*1024,
    env:{...process.env,UI:'0',SAVE:'0',HASH:'1',STEP:String(step)}
  });
  if(result.error || result.status!==0) throw new Error(
    'step '+step+': '+(result.error?.message || result.stderr.slice(0,800)));
  const entries = result.stdout.split(/\r?\n/).filter(s=>s.startsWith('BENCH '))
    .map(s=>JSON.parse(s.slice(6)));
  if(entries.length!==checkpoints.length+1)
    throw Error('Wrong checkpoint count for step '+step);
  return entries;
}
function pct(a,b) {
  if(a===b) return '0';
  const x=Number(a),y=Number(b);
  if(!Number.isFinite(x)||!Number.isFinite(y)) return 'n/a';
  if(x===0) return y===0?'0':'inf';
  return ((y-x)/Math.abs(x)*100).toPrecision(4);
}
try {
  const reference=run(stepReference),candidate=run(stepCandidate);
  let firstHash, firstMechanical, biggestAP = {pct:0,hours:0,layer:0};
  let exact=0;
  console.log('hours | hash | PL(ref/cand) | max AP relative delta | different claimed AP layers');
  for(let i=0;i<reference.length;i++) {
    const a=reference[i],b=candidate[i];
    const equalHash=a.stateSHA256===b.stateSHA256;
    if(equalHash) exact++;
    if(!equalHash && firstHash===undefined) firstHash=a.hours;
    const differentClaims=a.state.ascension.map((layer,j)=>
      String(layer[0])===String(b.state.ascension[j]?.[0])?'':j+1).filter(Boolean);
    const changedPL=a.state.PL!==b.state.PL;
    const errors=a.state.AP.map((value,j)=>{
      const rel=pct(value,b.state.AP[j]);
      const magnitude=Math.abs(Number(rel));
      if(Number.isFinite(magnitude) && magnitude>biggestAP.pct)
        biggestAP={pct:magnitude,hours:a.hours,layer:j+1};
      return magnitude;
    }).filter(Number.isFinite);
    const maxDelta=errors.length?Math.max(...errors).toPrecision(4)+'%':'n/a';
    if((differentClaims.length||changedPL) && firstMechanical===undefined)
      firstMechanical=a.hours;
    console.log(String(a.hours).padStart(5),'|',equalHash?'SAME':'DIFF',
      '|',a.state.PL+'/'+b.state.PL,'|',maxDelta,'|',differentClaims.join(',')||'-');
  }
  console.log('SUMMARY',JSON.stringify({
    hours,stepReference,stepCandidate,checkpoints:reference.length,
    equalHashes:exact,firstHashDivergenceHour:firstHash??null,
    firstPLOrClaimedAPDivergenceHour:firstMechanical??null,
    maximumAPRelativePercent:biggestAP,
    note:'First divergence is observed at checkpoints, not necessarily when it first occurred.'
  }));
} catch(error) {
  console.error('TRAJECTORY ERROR:',error.message);
  process.exitCode=1;
}
