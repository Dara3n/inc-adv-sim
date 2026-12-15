#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {layerOnePrestigeCost,createPrestigeCostCache}=require('../kernel/prestige-rewards.js');
const dir=path.resolve(process.argv[2]||'incremental-adventures');
try {
  const c=vm.createContext({});c.self=c;
  vm.runInContext(fs.readFileSync(path.join(dir,'break_eternity.min.js'),'utf8'),
    c,{timeout:5000});
  const Decimal=c.Decimal,zero=new Decimal(0),exponent=new Decimal(2.5);
  let costEvaluations=0;
  const cachedCost=createPrestigeCostCache(d=>{
    costEvaluations++;
    return d.cmp(zero)<=0?zero:d.pow(exponent).floor();
  });
  const shift=Math.log10(2.5);
  let count=0,shortcut=0,layerOneShortcut=0;
  function test(d){
    const original=d.cmp(zero)<=0?zero:d.pow(exponent).floor();
    const layerOne=layerOnePrestigeCost(d,Decimal);
    const candidate=d.cmp(zero)<=0?zero:layerOne??(
      d.layer===2&&Number.isFinite(d.mag)&&d.mag>=16
      ? Decimal.fromComponents(1,2,d.mag+shift)
      : d.pow(exponent).floor()
    );
    if(layerOne!==undefined)layerOneShortcut++;
    if(d.sign===1&&d.layer===2&&Number.isFinite(d.mag)&&d.mag>=16)shortcut++;
    if(!Object.is(original.sign,candidate.sign)||
       !Object.is(original.layer,candidate.layer)||
       !Object.is(original.mag,candidate.mag)){
      console.error('COST MISMATCH',JSON.stringify({
        input:[d.sign,d.layer,d.mag],
        original:[original.sign,original.layer,original.mag],
        candidate:[candidate.sign,candidate.layer,candidate.mag]
      }));
      process.exit(1);
    }
    const cached=cachedCost(d);
    if(!['sign','layer','mag'].every(key=>Object.is(original[key],cached[key])))
      throw Error('Stat-cost cache changed the Decimal components');
    count++;
  }
  for(const layer of [0,1,2,3,4])
    for(const sign of [-1,0,1])
      for(const mag of [-1e9,-1000,-100,-16,-1,0,1,1.3,1.5,2,5,15,16,16.00001,17,50,100,1000,1e9])
        test(Decimal.fromComponents(sign,layer,mag));
  let seed=0x5ca1ab1e;
  for(let i=0;i<100000;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    test(Decimal.fromComponents(1,2,16+(seed/0x100000000)*1e7));
    const fraction=seed/0x100000000;
    const magnitude=i%4===0?16+110*fraction:i%4===1?120+500*fraction:
      i%4===2?10**(1.21+14.74*fraction):16+9e15*fraction;
    test(Decimal.fromComponents(1,1,magnitude));
  }
  for(const boundary of [16,308/2.5,Math.log10(Number.MAX_VALUE)/2.5,309/2.5,9e15/2.5,9e15]){
    for(let i=-16;i<=16;i++)
      test(Decimal.fromComponents(1,1,boundary+i*boundary*Number.EPSILON));
  }
  const layerOne=Decimal.fromComponents(1,1,16);
  const layerTwo=Decimal.fromComponents(1,2,16);
  cachedCost(layerOne);
  const before=costEvaluations;
  cachedCost(layerOne);
  if(costEvaluations!==before)throw Error('Equivalent cost did not hit the cache');
  test(layerTwo);
  test(layerOne);
  console.log('PASS',JSON.stringify({
    checked:count,fastPathCases:shortcut,layerOneFastPathCases:layerOneShortcut,
    costCacheChecks:count,exactComponents:true
  }));
} catch(error) {
  console.error('COST CHECK ERROR:',error.message);process.exitCode=2;
}
