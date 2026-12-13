#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-buyer-budget-hoist.js');
  const output=path.join(dir,'gniller-buyer-budget-keys.js');
  let code=fs.readFileSync(input,'utf8');
  const denomKey="const key=String(a0_0x4f0515)+':'+String(a0_0x1ffbfd);";
  const scaleKey="const key=String(a0_0x4f0515)+':'+String(a0_0xf14d60)+':'+String(a0_0x1ffbfd);";
  const denomHeader='function getCachedPrestigeDenominator(layer,hoistPow){';
  const scaleHeader='function getCachedPrestigeScale(layer,base,hoistPow){';
  const count=(string,pattern)=>string.split(pattern).length-1;
  if(count(code,denomKey)!==1||count(code,scaleKey)!==1 ||
     count(code,denomHeader)!==1||count(code,scaleHeader)!==1)
    throw Error('Unsupported game version: prestige cache helpers differ');
  code=code.replace(denomKey,'const key=versionKey;')
    .replace(scaleKey,'const key=versionKey;')
    .replace(denomHeader,'function getCachedPrestigeDenominator(layer,hoistPow,versionKey){')
    .replace(scaleHeader,'function getCachedPrestigeScale(layer,base,hoistPow,versionKey){');
  const start=code.indexOf('function getAvailablePrestigePoints(');
  const end=code.indexOf('return _0x542c87;',start);
  if(start<0||end<0)throw Error('Unsupported game version: prestige getter missing');
  let fn=code.slice(start,end);
  const marker='const _skipUIcalc=typeof a0_0x4acd01["prestige"]!=="undefined";';
  const denomCall='getCachedPrestigeDenominator(_0x4001b8,_hoistPow)';
  const scaleCall='getCachedPrestigeScale(_0x4001b8,_0x853ce6,_hoistPow)';
  if(count(fn,marker)!==1||count(fn,denomCall)!==1||count(fn,scaleCall)!==1)
    throw Error('Unsupported game version: per-layer call or UI marker changed');
  // The modifiers are not mutated by the pure prestige-layer calculation,
  // so calculate both cache version keys once per getter, not once per layer.
  fn=fn.replace(marker,
    "const _denomVersionKey=String(a0_0x4f0515)+':'+String(a0_0x1ffbfd);"+
    "const _scaleVersionKey=String(a0_0x4f0515)+':'+String(a0_0xf14d60)+':'+String(a0_0x1ffbfd);"+
    marker);
  fn=fn.replace(denomCall,'getCachedPrestigeDenominator(_0x4001b8,_hoistPow,_denomVersionKey)')
    .replace(scaleCall,'getCachedPrestigeScale(_0x4001b8,_0x853ce6,_hoistPow,_scaleVersionKey)');
  code=code.slice(0,start)+fn+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    cacheKeysNowComputed:'once per getAvailablePrestigePoints call'}));
}catch(error){
  console.error('PRESTIGE-TABLE-KEYS ERROR:',error.message);process.exitCode=1;
}
