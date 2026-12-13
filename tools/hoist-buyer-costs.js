#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-buyer-memo.js');
  const output=path.join(dir,'gniller-buyer-cost-hoist.js');
  let code=fs.readFileSync(input,'utf8');
  const start=code.indexOf('function a0_0x1ee8cf(');
  const end=code.indexOf('}function a0_0x',start);
  if(start<0||end<0)throw Error('Unsupported game source: auto buyer missing');
  let fn=code.slice(start,end);
  const oldSingle="getPrestigePointsFromStatUpgrades(a0_0x4acd01['prestige'][_0x5c25a4][_0x33e758])";
  const oldDouble='getPrestigePointsFromStatUpgrades(a0_0x4acd01["prestige"][_0x5c25a4][_0x33e758])';
  const oldVariable='getPrestigePointsFromStatUpgrades(_0x2481f7)';
  const newVariable='getPrestigePointsFromStatUpgrades(_0x4cb25e)';
  const firstCheck='if((_0x465d14?availablePrestigePoints[_0x5c25a4]';
  const newBuyCheck="if(_0x4cb25e['cmp'](_0x2481f7)<=0x0)break;";
  const count=(string,pattern)=>string.split(pattern).length-1;
  if(count(fn,firstCheck)!==1||count(fn,newBuyCheck)!==1||
     count(fn,oldSingle)!==1||count(fn,oldDouble)!==2||
     count(fn,oldVariable)!==3||count(fn,newVariable)!==3)
    throw Error('Unsupported game version: stat-cost calculation pattern changed');
  // The original x^2.5 cost function is pure. Within a buyer iteration,
  // the old stat and target stat remain constant until the final assignment.
  // Compute the old cost once before its first use.
  fn=fn.replace(firstCheck,'const _hoistOldCost='+oldDouble+';'+firstCheck);
  // Do not replace the declaration we just inserted.
  const boundary=';'+firstCheck;
  const fragments=fn.split(boundary);
  if(fragments.length!==2)throw Error('Unexpected hoist insertion boundary');
  let following=fragments[1];
  for(const reference of [oldSingle,oldDouble,oldVariable])
    following=following.replaceAll(reference,'_hoistOldCost');
  fn=fragments[0]+boundary+following;
  // Every successful purchase must calculate the target cost. Delay this
  // until after preliminary purchase guards have passed, but before a
  // potential reset, preserving the original arithmetic inputs.
  fn=fn.replace(newBuyCheck,newBuyCheck+
    'const _hoistNewCost='+newVariable+';');
  const afterNew=fn.split(newBuyCheck+'const _hoistNewCost='+newVariable+';');
  if(afterNew.length!==2)throw Error('Unexpected new-cost insertion boundary');
  fn=afterNew[0]+newBuyCheck+'const _hoistNewCost='+newVariable+';'+
    afterNew[1].replaceAll(newVariable,'_hoistNewCost');
  if(count(fn,'_hoistOldCost')!==7 || count(fn,'_hoistNewCost')!==3 ||
     count(fn,oldSingle)!==0 || count(fn,oldVariable)!==0)
    throw Error('Post-transformation consistency checks failed');
  code=code.slice(0,start)+fn+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    oldStatCostCallsRemoved:5,newStatCostCallsRemoved:2}));
}catch(error){
  console.error('BUY-COST-HOIST ERROR:',error.message);process.exitCode=1;
}
