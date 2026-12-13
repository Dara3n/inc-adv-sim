#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const dir=path.resolve(process.argv[2]||'incremental-adventures');
try{
  const ctx=vm.createContext({});
  ctx.self=ctx;
  vm.runInContext(fs.readFileSync(path.join(dir,'break_eternity.min.js'),'utf8'),
    ctx,{filename:'decimal-library.js',timeout:5000});
  const Decimal=ctx.Decimal;
  if(typeof Decimal!=='function')throw Error('Missing Decimal export');
  const exponent=new Decimal(0.4),shift=Math.log10(0.4);
  let seed=0xdeadbeef;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/0x100000000};
  const magnitudes=[-1e9,-1000,-100,-10,-1,0,0.5,1,1.3,1.5,2,5,10,14,15,15.9,
    16,16.00001,16.1,17,18,19.5,20,40,100,1000,1e6,1e15];
  for(let i=0;i<10000;i++)magnitudes.push(16+rand()*1e7);
  let checked=0,fastCases=0;
  for(const sign of [-1,0,1])
    for(const layer of [0,1,2,3])
      for(const magnitude of magnitudes){
        const d=Decimal.fromComponents(sign,layer,magnitude);
        const original=d.pow(exponent).floor();
        const eligible=d.sign===1&&d.layer===2&&Number.isFinite(d.mag)&&d.mag>=16;
        const candidate=eligible
          ?Decimal.fromComponents(1,2,d.mag+shift):d.pow(exponent).floor();
        checked++;if(eligible)fastCases++;
        if(!Object.is(original.sign,candidate.sign)||
           !Object.is(original.layer,candidate.layer)||
           !Object.is(original.mag,candidate.mag)){
          console.error('INVERSE MISMATCH',JSON.stringify({
            input:[d.sign,d.layer,d.mag],
            original:[original.sign,original.layer,original.mag],
            candidate:[candidate.sign,candidate.layer,candidate.mag]
          }));
          process.exit(1);
        }
      }
  console.log('PASS',JSON.stringify({checked,fastCases,operation:'Decimal.pow(0.4).floor',
    exactComponents:true}));
} catch(error){
  console.error('INVERSE CHECK ERROR:',error.message);
  process.exitCode=2;
}
