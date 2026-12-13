#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const original=fs.readFileSync(input,'utf8');
  const count=(s,p)=>s.split(p).length-1;
  if(original.includes('function _sharedResetSeedGuard('))
    throw Error('Unsupported source: shared-seed transform already present');
  const functions=[
    {name:'prestige',upper:'_0x387fe8',lower:'_0x3f438f'},
    {name:'a0_0x2e6ede',upper:'_0x45b7a4',lower:'_0x5910d0'}
  ];
  const guardHelper=[
    'var _sharedResetSeedGuardCache=new WeakMap();',
    'var _sharedResetSeedGuardCounters={copiesReplaced:0,uniqueSharedSeeds:0};',
    'function _sharedResetSeedGuard(seed){',
    '  _sharedResetSeedGuardCounters.copiesReplaced++;',
    '  let proxy=_sharedResetSeedGuardCache.get(seed);',
    '  if(proxy!==undefined)return proxy;',
    '  _sharedResetSeedGuardCounters.uniqueSharedSeeds++;',
    '  const fail=(op,prop)=>{throw Error("SHARED_SEED_MUTATION "+op+',
    '    " "+String(prop));};',
    '  proxy=new Proxy(seed,{',
    '    set(_target,prop){return fail("set",prop);},',
    '    defineProperty(_target,prop){return fail("define",prop);},',
    '    deleteProperty(_target,prop){return fail("delete",prop);},',
    '    setPrototypeOf(){return fail("setPrototypeOf","");}',
    '  });',
    '  _sharedResetSeedGuardCache.set(seed,proxy);',
    '  return proxy;',
    '}',
    ''
  ].join('\n');

  function transform(guard){
    let code=original;
    for(const {name,upper,lower} of functions){
      const start=code.indexOf('function '+name+'(');
      const end=code.indexOf('}function ',start);
      if(start<0||end<0)throw Error('Missing reset routine '+name);
      let fn=code.slice(start,end);
      const loop='for(let '+lower+'=0x0;'+lower+'<'+upper+';'+lower+'++)';
      const target='a0_0x4acd01["prestige"]['+lower+'][0x0]=new Decimal(_prestigeResetSeed);';
      const seed='let _prestigeResetSeed;';
      if(count(fn,target)!==1||count(fn,seed)!==1||count(fn,loop)!==1)
        throw Error('Unsupported source: reset seed/writes changed in '+name);
      // The upper row is not modified while this lower-row prefix resets.
      // Original code allocates a NEW Decimal clone for each lower row.
      // The candidate makes ONE fresh Decimal clone for the entire reset,\n      // avoiding any alias with an existing upper-row balance, then shares it.
      // All affected row-array references remain independent.
      fn=fn.replace(seed,'let _prestigeResetSeed;let _prestigeResetSharedCopy;');
      fn=fn.replace(target,
        'if(_prestigeResetSharedCopy===undefined)'+
        '_prestigeResetSharedCopy=new Decimal(_prestigeResetSeed);'+
        'a0_0x4acd01["prestige"]['+lower+'][0x0]='+
        (guard?'_sharedResetSeedGuard(_prestigeResetSharedCopy)':'_prestigeResetSharedCopy')+';');
      code=code.slice(0,start)+fn+code.slice(end);
    }
    if(guard){
      const i=code.indexOf('function prestige(');
      if(i<0)throw Error('Missing Prestige function for diagnostic insertion');
      code=code.slice(0,i)+guardHelper+code.slice(i);
    }
    return code;
  }
  const fast=transform(false),guarded=transform(true);
  const output=path.join(dir,'gniller-reset-seed-shared.js');
  const diagnostic=path.join(dir,'gniller-reset-seed-shared-guard.js');
  fs.writeFileSync(output,fast);
  fs.writeFileSync(diagnostic,guarded);
  console.log(JSON.stringify({input,output,diagnostic,
    bytes:[Buffer.byteLength(fast),Buffer.byteLength(guarded)],
    touchedRoutines:functions.map(f=>f.name),
    safety:'guard variant throws on any in-place write to a shared Decimal'}));
}catch(e){
  console.error('SHARED RESET SEED ERROR:',e.message);
  process.exitCode=1;
}
