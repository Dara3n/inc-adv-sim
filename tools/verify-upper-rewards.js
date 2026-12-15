#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const readline=require('node:readline');
const {checkUpperRewardSlice}=require('../kernel/prestige-columns.js');

async function main(){
  const file=process.argv[2],gameDir=path.resolve(
    process.argv[3]||'incremental-adventures');
  if(!file)throw Error('Usage: node tools/verify-upper-rewards.js FILE.jsonl [game-dir]');
  const Decimal=require(path.join(gameDir,'break_eternity.min.js'));
  const input=readline.createInterface({
    input:fs.createReadStream(path.resolve(file),{encoding:'utf8'}),
    crlfDelay:Infinity
  });
  const result={total:0,checkedRows:0,checkedNumericSlots:0,
    modes:{auto:0},componentExact:true,wireExact:true,
    scope:'independent upper-row auto-prestige reward and timestamp'};
  for await (const line of input){
    if(!line.trim())continue;
    const record=JSON.parse(line);
    if(record.event!==result.total+1)
      throw Error('Noncontiguous upper-reward event sequence');
    const check=checkUpperRewardSlice(record,Decimal);
    if(!check.ok){
      console.error('UPPER_REWARD_MISMATCH',JSON.stringify({
        event:record.event,mode:record.mode,upper:record.upper,
        reason:check.reason,row:check.row,slot:check.slot
      }));
      process.exitCode=2;return;
    }
    result.total++;
    result.modes[record.mode]=(result.modes[record.mode]||0)+1;
    result.checkedRows+=record.after.rows.length;
    result.checkedNumericSlots+=record.after.rows.length*6;
  }
  if(result.total===0)throw Error('No upper reward events recorded; increase HOURS');
  console.log('UPPER_REWARD_PASS',JSON.stringify(result));
}
main().catch(e=>{
  console.error('UPPER_REWARD_VERIFY_ERROR:',e.message);
  process.exitCode=1;
});
