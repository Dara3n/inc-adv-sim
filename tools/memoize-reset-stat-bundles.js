#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
function _memoResetSeed(row) {
  _resetStatMemoCounters.calls++;
  const exp=prestigePointsToStatsExponent,zero=a0_0x4dab4d;
  const valid=d=>d!==null && typeof d==='object' &&
    Number.isFinite(d.sign)&&Number.isFinite(d.layer)&&Number.isFinite(d.mag);
  const supported=Array.isArray(row)&&row.length>=6&&
    valid(row[0])&&valid(exp)&&valid(zero)&&
    valid(row[1])&&valid(row[2])&&valid(row[3])&&valid(row[4])&&valid(row[5]);
  if(!supported) {
    _resetStatMemoCounters.fallbacks++;
    let seed=row[0];
    for(let k=1;k<=5;k++)
      seed=seed["plus"](getPrestigePointsFromStatUpgrades(row[k]));
    return seed;
  }
  const old=_resetStatBundleCache.get(row);
  let hit=old!==undefined &&
    Object.is(exp.sign,old.params[0])&&Object.is(exp.layer,old.params[1])&&
    Object.is(exp.mag,old.params[2])&&Object.is(zero.sign,old.params[3])&&
    Object.is(zero.layer,old.params[4])&&Object.is(zero.mag,old.params[5]);
  if(hit)for(let k=1;k<=5;k++){
    const d=row[k],i=(k-1)*3;
    if(!Object.is(d.sign,old.stats[i])||!Object.is(d.layer,old.stats[i+1])||
       !Object.is(d.mag,old.stats[i+2])){hit=false;break;}
  }
  let seed=row[0];
  if(hit){
    _resetStatMemoCounters.hits++;
    for(let k=0;k<5;k++)seed=seed["plus"](old.costs[k]);
    return seed;
  }
  _resetStatMemoCounters.misses++;
  const costs=[];
  for(let k=1;k<=5;k++){
    const cost=getPrestigePointsFromStatUpgrades(row[k]);
    costs.push(cost);
    seed=seed["plus"](cost);
  }
  const stats=[];
  for(let k=1;k<=5;k++)stats.push(row[k].sign,row[k].layer,row[k].mag);
  _resetStatBundleCache.set(row,{
    params:[exp.sign,exp.layer,exp.mag,zero.sign,zero.layer,zero.mag],
    stats,costs
  });
  return seed;
}
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.join(dir,'gniller-reset-seed-memo.js');
  let code=fs.readFileSync(input,'utf8');
  const signature='function getPrestigePointsFromStatUpgrades(_0x11d179){'+
    'if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;'+
    'return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
  if(code.split(signature).length!==2||code.includes('function _memoResetSeed('))
    throw Error('Unsupported game source: cost function changed');
  const routines=[['prestige','_0x387fe8'],['a0_0x2e6ede','_0x45b7a4']];
  for(const [name,upper] of routines){
    const start=code.indexOf('function '+name+'(');
    const end=code.indexOf('}function ',start);
    if(start<0||end<0)throw Error('Missing reset routine '+name);
    let fn=code.slice(start,end);
    let original='if(_prestigeResetSeed===undefined){'+
      'let _seed=a0_0x4acd01["prestige"]['+upper+'][0x0];';
    for(let k=1;k<=5;k++)original+=
      '_seed=_seed["plus"](getPrestigePointsFromStatUpgrades('+
      'a0_0x4acd01["prestige"]['+upper+']['+k+']));';
    original+='_prestigeResetSeed=_seed;}';
    if(fn.split(original).length!==2)
      throw Error('Unexpected reset calculation in '+name);
    fn=fn.replace(original,'if(_prestigeResetSeed===undefined){'+
      '_prestigeResetSeed=_memoResetSeed(a0_0x4acd01["prestige"]['+upper+']);}');
    code=code.slice(0,start)+fn+code.slice(end);
  }
  const insert=code.indexOf('function prestige(');
  if(insert<0)throw Error('Missing prestige function');
  const helper='var _resetStatBundleCache=new WeakMap();'+
    'var _resetStatMemoCounters={calls:0,hits:0,misses:0,fallbacks:0};'+
    _memoResetSeed.toString()+';';
  code=code.slice(0,insert)+helper+code.slice(insert);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    transformed:routines.map(r=>r[0])}));
}catch(error){console.error('RESET MEMO ERROR:',error.message);process.exitCode=1;}
