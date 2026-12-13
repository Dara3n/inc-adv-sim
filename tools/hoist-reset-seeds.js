#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
try {
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-buyer-budget-keys.js');
  const output=path.join(dir,'gniller-reset-seed-hoist.js');
  let code=fs.readFileSync(input,'utf8');
  const routines=[
    {name:'prestige',upper:'_0x387fe8',lower:'_0x3f438f'},
    {name:'a0_0x2e6ede',upper:'_0x45b7a4',lower:'_0x5910d0'}
  ];
  for(const {name,upper,lower} of routines){
    const start=code.indexOf('function '+name+'(');
    const end=code.indexOf('}function ',start);
    if(start<0||end<0)throw Error('Unsupported source: missing reset function '+name);
    let fn=code.slice(start,end);
    const first='a0_0x4acd01["prestige"]['+lower+'][0x0]='+
      'a0_0x4acd01["prestige"]['+upper+'][0x0];';
    const loop='for(let '+lower+'=0x0;'+lower+'<'+upper+';'+lower+'++)';
    const count=(text,part)=>text.split(part).length-1;
    if(count(fn,first)!==1||count(fn,loop)!==1||fn.includes('_prestigeResetSeed'))
      throw Error('Unsupported reset logic: '+name);
    const i=fn.indexOf(first);
    const j=fn.indexOf('}else{',i);
    if(j<0)throw Error('Unsupported reset conditional: '+name);
    const old=fn.slice(i,j);
    if(count(old,'getPrestigePointsFromStatUpgrades(')!==5 ||
       old.split(';').length!==7 || old.length>1500)
      throw Error('Unsupported lower-layer reset operations: '+name);
    for(const stmt of old.split(';').slice(0,6)){
      if(!stmt.includes('["prestige"]['+lower+'][0x0]') &&
         !stmt.includes("['prestige']["+lower+"][0x0]"))
        throw Error('Unexpected non-balance write in '+name);
    }
    // The upper layer is not modified while lower layers are reset.
    // Preserve the five original Decimal additions in their original
    // order and run them lazily only when a lower layer needs the seed.
    let replacement='if(_prestigeResetSeed===undefined){'+
      'let _seed=a0_0x4acd01["prestige"]['+upper+'][0x0];';
    for(let k=1;k<=5;k++){
      replacement+='_seed=_seed["plus"](getPrestigePointsFromStatUpgrades('+
        'a0_0x4acd01["prestige"]['+upper+']['+k+']));';
    }
    replacement+='_prestigeResetSeed=_seed;}'+
      // Copy the Decimal object per row, retaining independent balances.
      'a0_0x4acd01["prestige"]['+lower+'][0x0]=new Decimal(_prestigeResetSeed);';
    fn=fn.slice(0,i)+replacement+fn.slice(j);
    fn=fn.replace(loop,'let _prestigeResetSeed;'+loop);
    code=code.slice(0,start)+fn+code.slice(end);
  }
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    optimizedResetRoutines:routines.map(r=>r.name),
    removedRepeatedStatCostCallsPerLowerLayer:5}));
} catch(error) {
  console.error('RESET-SEED-HOIST ERROR:',error.message);
  process.exitCode=1;
}
