#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const readline=require('node:readline');
const {checkResetSlice}=require('../kernel/prestige-columns.js');

async function main(){
  const file=process.argv[2];
  const gameDir=path.resolve(process.argv[3]||'incremental-adventures');
  if(!file)throw Error('Usage: node tools/verify-reset-slices.js FILE.jsonl [game-dir]');
  const Decimal=require(path.join(gameDir,'break_eternity.min.js'));
  const lineReader=readline.createInterface({
    input:fs.createReadStream(path.resolve(file),{encoding:'utf8'}),
    crlfDelay:Infinity
  });
  const result={total:0,manual:0,auto:0,rows:0,
    transfers:0,zeroResets:0,componentExact:true,
    wireExact:true,scope:'independent lower-row reset slice only'};
  for await (const line of lineReader){
    if(!line.trim())continue;
    const record=JSON.parse(line);
    if(record.event!==result.total+1)
      throw Error('Noncontiguous reset-slice event sequence');
    const check=checkResetSlice(record,Decimal);
    if(!check.ok){
      console.error('RESET_SLICE_MISMATCH',JSON.stringify({
        event:record.event,mode:record.mode,upper:record.upper,
        reason:check.reason,row:check.row,slot:check.slot
      }));
      process.exitCode=2;
      return;
    }
    result.total++;
    result[record.mode]++;
    result.rows+=check.transition.lowerRows;
    if(check.transition.transfers)result.transfers++;
    else result.zeroResets++;
  }
  if(result.total===0)throw Error('No reset slices recorded; increase HOURS or confirm reset mode');
  console.log('RESET_SLICE_PASS',JSON.stringify(result));
  console.log('LIMITATION',JSON.stringify({
    fullBuyerEngine:false,
    fullSaveHash:false,
    numericBackend:'exact original Decimal rules, compact numeric slot storage',
    stateBeforeUpperRewardProvidedByReference:true,
    nextStep:'port purchase decisions and upper-row rewards into independent engine'
  }));
}
main().catch(e=>{
  console.error('RESET_SLICE_VERIFY_ERROR:',e.message);
  process.exitCode=1;
});
