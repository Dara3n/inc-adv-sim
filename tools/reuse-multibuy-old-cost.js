#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.join(dir,'gniller-multibuy-cost-reuse.js');
  let code=fs.readFileSync(input,'utf8');
  const buyerStart=code.indexOf('function a0_0x1ee8cf(');
  const buyerEnd=code.indexOf('}function a0_0x',buyerStart);
  const multibuyStart=code.indexOf('function getMultiBuyTarget(');
  const multibuyEnd=code.indexOf('}function ',multibuyStart);
  if(buyerStart<0||buyerEnd<0||multibuyStart<0||multibuyEnd<0)
    throw Error('Unsupported source: buyer or multibuy function missing');
  let buyer=code.slice(buyerStart,buyerEnd);
  let multi=code.slice(multibuyStart,multibuyEnd);
  const heading='function getMultiBuyTarget(_0x51a3cc,_0xcafa65){';
  const oldCost='getPrestigePointsFromStatUpgrades(_0x51a3cc)';
  if(multi.split(heading).length!==2||multi.split(oldCost).length!==2||
     !buyer.includes('const _hoistOldCost=')||
     buyer.split('getMultiBuyTarget(_0x2481f7,').length!==2)
    throw Error('Unsupported source: expected pure old-stat cost reuse patterns changed');
  multi=multi.replace(heading,
    'function getMultiBuyTarget(_0x51a3cc,_0xcafa65,_knownOldCost){');
  multi=multi.replace(oldCost,
    '(_knownOldCost===undefined?getPrestigePointsFromStatUpgrades(_0x51a3cc):_knownOldCost)');
  const marker='getMultiBuyTarget(_0x2481f7,';
  const start=buyer.indexOf(marker);
  let depth=1,stop=-1;
  for(let i=start+marker.length;i<buyer.length;i++){
    const ch=buyer[i];
    if(ch==='(')depth++;
    else if(ch===')'&&--depth===0){stop=i;break;}
  }
  if(stop<0)throw Error('Cannot locate multibuy call closing parenthesis');
  const call=buyer.slice(start,stop+1);
  if(!call.includes('_0x465d14')||call.includes('_hoistOldCost'))
    throw Error('Unexpected multibuy call arguments');
  buyer=buyer.slice(0,stop)+',_hoistOldCost'+buyer.slice(stop);
  // Replace from right to left so original offsets remain valid.
  if(buyerStart>multibuyStart){
    code=code.slice(0,buyerStart)+buyer+code.slice(buyerEnd);
    code=code.slice(0,multibuyStart)+multi+code.slice(multibuyEnd);
  } else {
    code=code.slice(0,multibuyStart)+multi+code.slice(multibuyEnd);
    code=code.slice(0,buyerStart)+buyer+code.slice(buyerEnd);
  }
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    optimizedCalls:1,
    preservedFallback:'All other getMultiBuyTarget calls use the original cost path'}));
}catch(error){
  console.error('MULTIBUY COST REUSE ERROR:',error.message);process.exitCode=1;
}
