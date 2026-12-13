#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-buyer-cost-hoist.js');
  const output=path.join(dir,'gniller-buyer-budget-hoist.js');
  let code=fs.readFileSync(input,'utf8');
  const start=code.indexOf('function a0_0x1ee8cf(');
  const end=code.indexOf('}function a0_0x',start);
  if(start<0||end<0)throw Error('Unsupported game source: buyer missing');
  let fn=code.slice(start,end);
  const budget='(_0x465d14?availablePrestigePoints[_0x5c25a4]:a0_0x4dab4d)[\'plus\'](a0_0x4acd01["prestige"][_0x5c25a4][0x0]["times"](0.9999)["ceil"]())';
  const before='const _hoistOldCost=getPrestigePointsFromStatUpgrades(a0_0x4acd01["prestige"][_0x5c25a4][_0x33e758]);';
  const count=(string,pattern)=>string.split(pattern).length-1;
  if(count(fn,budget)!==2||count(fn,before)!==1 ||
     !fn.includes('const _hoistNewCost='))
    throw Error('Unsupported game source: buyer budget pattern changed');
  fn=fn.replace(before,before+'const _hoistBudget='+budget+';');
  const delimiter='const _hoistBudget='+budget+';';
  const parts=fn.split(delimiter);
  if(parts.length!==2)throw Error('Budget hoist insertion failed');
  fn=parts[0]+delimiter+parts[1].replaceAll(budget,'_hoistBudget');
  if(count(fn,'_hoistBudget')!==3)
    throw Error('Budget hoist postcondition failed');
  code=code.slice(0,start)+fn+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    duplicateBudgetExpressionsRemoved:1}));
}catch(error){
  console.error('BUY-BUDGET-HOIST ERROR:',error.message);process.exitCode=1;
}
