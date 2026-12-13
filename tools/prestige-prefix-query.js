#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.join(dir,'gniller-prestige-prefix-query.js');
  let code=fs.readFileSync(input,'utf8');
  const count=(s,p)=>s.split(p).length-1;
  const header='function getAvailablePrestigePoints(_0x13a460=![])';
  const loop='for(let _0x4001b8=0x1;_0x4001b8<Number["MAX_SAFE_INTEGER"];_0x4001b8++)';
  const uiFlag='const _skipUIcalc=typeof a0_0x4acd01["prestige"]!=="undefined";';
  const pstart=code.indexOf(header),pend=code.indexOf('return _0x542c87;',pstart);
  if(pstart<0||pend<0||count(code,header)!==1)
    throw Error('Unsupported prestige getter signature');
  let fn=code.slice(pstart,pend);
  const counters=['prestigePointsFromPreviousLayer','prestigePointsFromCurrentLayer',
    'availablePrestigePointsForLayer'];
  for(const name of counters)
    if(count(code,name)!==count(fn,name))
      throw Error('Unsafe external dependency on mutable Prestige scratch '+name);
  if(count(fn,loop)!==1||count(fn,uiFlag)!==1 ||
     !fn.includes('if(_skipUIcalc){') ||
     !fn.includes('getAvailableAscensionPoints();'))
    throw Error('Unsupported Prestige layer loop/headless UI side-effect structure');
  // Prove the loop's table accesses have the documented forward-recurrence
  // form: initialize layer zero; read only layer i-1; write only layer i.
  // If this changes in a future game version, prefix truncation is unsafe.
  const tableIndices=[...fn.matchAll(/_0x542c87\[([^\]]+)\]/g)].map(m=>m[1]);
  if(JSON.stringify(tableIndices)!==
     JSON.stringify(['0x0','_0x4001b8-0x1','_0x4001b8']))
    throw Error('Unsupported Prestige recurrence: unexpected layer-table dependencies');

  // A call with a nonnegative layer index uses the exact original loop,
  // but stops AFTER the requested layer has been evaluated. The getter is
  // a forward recurrence, and its intermediate scratch variables are used
  // nowhere outside this getter in the verified game source.
  //
  // Calls without a target still run the complete original loop.
  // When prestige is not unlocked, retain the full UI code path.
  fn=fn.replace(header,
    'function getAvailablePrestigePoints(_0x13a460=![],_prestigeTargetIndex=undefined)');
  fn=fn.replace(uiFlag,uiFlag+
    'const _prestigePrefixEnd=(_skipUIcalc&&Number.isSafeInteger(_prestigeTargetIndex)&&'+
    '_prestigeTargetIndex>=0&&_prestigeTargetIndex<Number.MAX_SAFE_INTEGER-1)'+
    '?_prestigeTargetIndex+1:Number.MAX_SAFE_INTEGER;');
  fn=fn.replace(loop,
    'for(let _0x4001b8=0x1;_0x4001b8<_prestigePrefixEnd;_0x4001b8++)');
  code=code.slice(0,pstart)+fn+code.slice(pend);

  const resets=[
    ['prestige','_0x387fe8','_0x15e216'],
    ['a0_0x2e6ede','_0x45b7a4','_0x3c33cb']
  ];
  for(const [name,index,result] of resets){
    const start=code.indexOf('function '+name+'(');
    const end=code.indexOf('}function ',start);
    if(start<0||end<0)throw Error('Missing reset routine '+name);
    let segment=code.slice(start,end);
    const before='var '+result+'=getAvailablePrestigePoints()['+index+'];';
    const after='var '+result+'=getAvailablePrestigePoints(false,'+index+')['+index+'];';
    if(count(segment,before)!==1||count(segment,'getAvailablePrestigePoints(')!==1)
      throw Error('Unsupported reset query signature '+name);
    segment=segment.replace(before,after);
    code=code.slice(0,start)+segment+code.slice(end);
  }
  if(count(code,'_prestigePrefixEnd')!==2 ||
     count(code,'getAvailablePrestigePoints(false,')!==2)
    throw Error('Prefix transformation failed postcondition');
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    targetQueries:resets.map(x=>x[0]),
    fallback:'full getter for all non-reset calls, invalid indices, or locked Prestige'}));
}catch(e){
  console.error('PRESTIGE PREFIX QUERY ERROR:',e.message);
  process.exitCode=1;
}
