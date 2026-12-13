#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const dir=path.resolve(process.argv[2]||'incremental-adventures');
const Decimal=require(path.join(dir,'break_eternity.min.js'));
const waves=Number(process.env.WAVES||'10000');
const repeats=Number(process.env.REPEATS||'4');
const layerList=(process.env.LAYERS||'32,64,128')
  .split(',').map(Number);
if(!Number.isInteger(waves)||waves<100||waves>100000 ||
   !Number.isInteger(repeats)||repeats<1||repeats>10 ||
   layerList.some(n=>!Number.isInteger(n)||n<4||n>5000))
  throw Error('Use WAVES 100..100000, REPEATS 1..10, LAYERS 4..5000');
const seedCount=1000;
const seeds=Array.from({length:seedCount},(_,i)=>
  Decimal.fromComponents(1,1,1000+i/10000));
function rows(n){
  return Array.from({length:n},(_,i)=>[new Decimal(i+1)]);
}
function run(n,mode,limit,wantState){
  const rs=rows(n);
  const started=performance.now();
  for(let t=0;t<limit;t++){
    const upper=1+(t*31)%(n-1);
    // Upper balance is refreshed independently so that no top-to-bottom
    // alias can be introduced even if a Decimal operation returns "this".
    rs[upper][0]=new Decimal(seeds[t%seedCount]);
    const seed=rs[upper][0];
    if(mode==='reference'){
      for(let i=0;i<upper;i++)rs[i][0]=new Decimal(seed);
    }else{
      const copy=new Decimal(seed);
      for(let i=0;i<upper;i++)rs[i][0]=copy;
    }
  }
  const ms=performance.now()-started;
  return {ms,rs:wantState?rs:null};
}
function same(a,b){
  return Object.is(a.sign,b.sign)&&Object.is(a.layer,b.layer)&&
    Object.is(a.mag,b.mag);
}
function median(values){
  const a=[...values].sort((a,b)=>a-b),mid=Math.floor(a.length/2);
  return a.length%2?a[mid]:(a[mid-1]+a[mid])/2;
}
for(const n of layerList){
  // Differential check across several points and a complete final scan.
  for(const checkpoint of new Set([1,2,7,23,Math.floor(waves/2),waves])){
    const a=run(n,'reference',checkpoint,true).rs;
    const b=run(n,'shared',checkpoint,true).rs;
    for(let i=0;i<n;i++)
      if(!same(a[i][0],b[i][0]))
        throw Error('DIFFERENCE layer='+i+' at wave='+checkpoint);
    // Copy must not be the same object as the upper balance.
    if(a.length>=2&&b.length>=2&&b[0][0]===b[n-1][0])
      throw Error('Suspicious cross-layer alias to unrelated upper row');
  }
  const ms={reference:[],shared:[]};
  for(let repeat=0;repeat<repeats;repeat++){
    for(const mode of repeat%2===0?['reference','shared']:['shared','reference']){
      const result=run(n,mode,waves,false);
      ms[mode].push(result.ms);
    }
  }
  console.log('RESET_ALLOCATION_BENCH',JSON.stringify({
    layers:n,waves,repeats,checkedExactComponents:true,
    referenceMedianMs:median(ms.reference),
    sharedMedianMs:median(ms.shared),
    speedup:median(ms.reference)/median(ms.shared),
    scope:'synthetic reset assignment microkernel ONLY; not full-game speed'
  }));
}
