#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {applyManualUnlockClock}=
  require('../kernel/manual-unlock-clock.js');

const dir=path.resolve(process.argv[2]||'incremental-adventures');
const source=fs.readFileSync(path.join(dir,'gniller-literals.js'),'utf8');
const Decimal=require(path.join(dir,'break_eternity.min.js'));
const count=(s,p)=>s.split(p).length-1;
function getFn(name){
  const token='function '+name+'(';
  if(count(source,token)!==1)throw Error('Missing original '+name);
  const a=source.indexOf(token),b=source.indexOf('}function ',a);
  if(a<0||b<0)throw Error('Unclosed original '+name);
  return source.slice(a,b+1);
}
const prestige=getFn('prestige');
const clockStart='a0_0x42cec0(0x0);';
const clockEnd="a0_0x4acd01['lastAutoUnlockTime']=a0_0x3cfa97();";
const a=prestige.indexOf(clockStart),b=prestige.indexOf(clockEnd,a);
if(a<0||b<a||count(prestige,clockStart)!==1||
   count(prestige,clockEnd)!==1)
  throw Error('Unsupported original manual new-layer tick/stats block');
const block=prestige.slice(a,b+clockEnd.length);
for(const expected of [
  'a0_0x42cec0(0x2);','a0_0x42cec0(0x4);',
  'a0_0x42cec0(0x9);','a0_0x42cec0(0x1a);',
  'a0_0xb6dc4d();','a0_0x4acd01[\'tickClock\']+=_0xc6dc0;',
  'a0_0x4acd01[\'tickCounter\']-=_0xc6dc0;'
]){
  if(!block.includes(expected))
    throw Error('Original manual reset block changed: '+expected);
}
const original= new Function(
  'a0_0x4acd01','Decimal','a0_0x4dab4d',
  'a0_0x3c7f96','a0_0xbf496a','a0_0x3cfa97',
  'globalI',
  'var i=globalI;'+getFn('a0_0x340403')+
  getFn('a0_0x42cec0')+getFn('a0_0xb6dc4d')+
  'return function(){'+block+'return {globalI:i};};');

let seed=0x9d7386c2;
function random(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
const pick=n=>Math.floor(random()*n);
const numbers=['0.00001','0.001','0.1','1','10','100',
  '1000','10000','1e6','1e9','1.75e9','2e9','1e20'];
const decimal=()=>new Decimal(numbers[pick(numbers.length)]);
const comp=d=>({sign:d.sign,layer:d.layer,mag:d.mag});
const clone=x=>x instanceof Decimal?new Decimal(x):
  Array.isArray(x)?x.map(clone):
  x&&typeof x==='object'?Object.fromEntries(
    Object.entries(x).map(([k,v])=>[k,clone(v)])):x;
let checked=0,withPerk11=0,atFloor500=0,atDefault2000=0,
  specialI=0,statsNew=0,statsExisting=0,clockChecked=0;
for(let i=0;i<850;i++){
  const initialI=i%11===0?23:pick(30);
  const perks=i%7===0?undefined:Array(15).fill(0);
  if(perks)perks[11]=i%4===0?'1':i%4===1?1:i%4===2?0:null;
  const stats=i%5===0?undefined:
    Array.from({length:27},(_,j)=>
      (i+j)%3===0?decimal():((i*3+j)%7));
  const game={
    tickClock:100000+i*100.75,
    tickCounter:123000.5+i*113,
    lastAutoUnlockTime:1234,
    perkPoints:decimal(),perks,
    stats,
    someOtherData:'never overwritten',
    prestige:[],
    options:[1,0,1]
  };
  const expected=clone(game),actual=clone(game);
  const run=original(expected,Decimal,new Decimal(0),
    new Decimal('1.75e9'),v=>new Decimal(v),
    ()=>expected.tickClock,initialI);
  const real=run();
  const runtime={globalI:initialI};
  const candidate=applyManualUnlockClock(actual,Decimal,runtime);
  if(JSON.stringify(actual)!==JSON.stringify(expected))
    throw Error('MANUAL_UNLOCK_CLOCK_SAVE_MISMATCH '+JSON.stringify({
      i,initialI,
      actual:{stats:actual.stats,tickClock:actual.tickClock,
        tickCounter:actual.tickCounter,lastAutoUnlockTime:actual.lastAutoUnlockTime},
      expected:{stats:expected.stats,tickClock:expected.tickClock,
        tickCounter:expected.tickCounter,lastAutoUnlockTime:expected.lastAutoUnlockTime}
    }).slice(0,4000));
  if(runtime.globalI!==real.globalI)
    throw Error('MANUAL_UNLOCK_GLOBAL_I_MISMATCH '+JSON.stringify({
      i,initialI,actual:runtime.globalI,expected:real.globalI}));
  for(const field of [2,4,9,26]){
    const target=expected.stats[field],got=actual.stats[field];
    if(target instanceof Decimal){
      if(!(got instanceof Decimal)||
         !['sign','layer','mag'].every(k=>Object.is(target[k],got[k])))
        throw Error('MANUAL_UNLOCK_STAT_COMPONENT_MISMATCH '+JSON.stringify({
          i,field,expected:comp(target),actual:got&&comp(got)
        }));
    }
  }
  const elapsed=expected.tickClock-game.tickClock;
  if(!Object.is(candidate.delta,elapsed))
    throw Error('MANUAL_UNLOCK_DELTA_MISMATCH '+JSON.stringify({
      i,expected:elapsed,candidate:candidate.delta
    }));
  if(candidate.delta===2000)atDefault2000++;
  if(candidate.delta===500)atFloor500++;
  if(perks?.[11]==1)withPerk11++;
  if(initialI===23)specialI++;
  if(stats===undefined)statsNew++;else statsExisting++;
  checked++;clockChecked++;
}
console.log('ORIGINAL_MANUAL_UNLOCK_CLOCK_PASS',JSON.stringify({
  checked,clockChecked,withPerk11,atDefault2000,atFloor500,
  specialI,statsNew,statsExisting,
  src:'actual prestige() new-layer clock/stats block, a0_0x42cec0, a0_0xb6dc4d',
  exactBinaryDecimalComponents:true,
  globalIExact:true,
  postUnlockUpperTimestampMustUseAdvancedClock:true
}));
