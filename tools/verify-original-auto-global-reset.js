#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {PrestigeColumns}=require('../kernel/prestige-columns.js');
const {applySplitAutoGlobalCore}=
  require('../kernel/auto-global-reset.js');

const dir=path.resolve(process.argv[2]||'incremental-adventures');
const source=fs.readFileSync(path.join(dir,'gniller-literals.js'),'utf8');
const Decimal=require(path.join(dir,'break_eternity.min.js'));
const count=(s,p)=>s.split(p).length-1;
function getFn(name){
  const token='function '+name+'(';
  if(count(source,token)!==1)
    throw Error('Unsupported original function '+name);
  const a=source.indexOf(token),b=source.indexOf('}function ',a);
  if(a<0||b<0)throw Error('Missing function terminator '+name);
  return source.slice(a,b+1);
}
const auto=getFn('a0_0x2e6ede');
const startAnchor='a0_0x2eac57(a0_0x140ab5);';
const endAnchor='a0_0x4acd01["prestige"][_0x45b7a4][0x0]=';
const a=auto.indexOf(startAnchor),b=auto.indexOf(endAnchor,a);
if(a<0||b<a||count(auto,startAnchor)!==1||
   count(auto,endAnchor)!==1)
  throw Error('Unsupported original global reset sequence');
const globalWrites=auto.slice(a,b);
for(const expected of [
  'a0_0x4acd01["level"]=a0_0x140ab5',
  'a0_0x4acd01["currentExperience"]=a0_0x140ab5',
  'a0_0x4acd01["experience"]=a0_0x140ab5',
  'a0_0x245104()',
  'a0_0x4acd01["heroes"][i]["currentHealth"]=a0_0x4dab4d'
]){
  if(!globalWrites.includes(expected))
    throw Error('Missing original reset write '+expected);
}
const logGroup=getFn('addCombatLog');
const logEnd=logGroup.indexOf('}var a0_0x795e6b=null;');
if(logEnd<0)throw Error('Unsupported original addCombatLog separation');
const exactAddCombatLog=logGroup.slice(0,logEnd+1);
const respawnGroup=getFn('a0_0x2eac57');
const respawnEnd=respawnGroup.indexOf('}else{');
if(respawnEnd<0||
   !respawnGroup.startsWith('function a0_0x2eac57(_0x34ed4d=null){if(_0x34ed4d!=null){'))
  throw Error('Unsupported original respawn path');
// The rest of a0_0x2eac57 generates enemy teams and combat state.
// This differential tests only its FIRST branch, before the next
// shared combat-generation code (which the candidate has not ported).
const originalRespawnBranch=respawnGroup.slice(0,respawnEnd+1)+'}';
const code=[
  'var i=0,i2=0;',
  getFn('renderNumber'),
  exactAddCombatLog,
  originalRespawnBranch,
  getFn('a0_0x245104'),
  'return function executeOriginalCore(){'+globalWrites+'};'
].join('\n');
const makeReference=new Function(
  'a0_0x4acd01','Decimal','a0_0x140ab5','a0_0x4dab4d',
  'document','a0_0x5e5080','Date',code);
function originalCore(state){
  const FakeDate=class extends Date{
    constructor(...args){
      super(...(args.length?args:[state.lastTimeStamp]));
    }
  };
  const doc={getElementById:()=>({innerHTML:''})};
  const noop=()=>{};
  const core=makeReference(state,Decimal,new Decimal(1),
    new Decimal(0),doc,noop,FakeDate);
  core();
}
let seed=0x9e3779b9;
const next=()=>{
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
};
const pick=n=>Math.floor(next()*n);
const rawDecimals=[
  new Decimal(0),new Decimal(1),new Decimal(2),new Decimal(3),
  new Decimal(6),new Decimal(100),new Decimal(141.12),
  new Decimal('1e10'),new Decimal('1e80'),
  Decimal.fromComponents(1,2,10),
  Decimal.fromComponents(1,3,7),
  Decimal.fromComponents(1,4,9)
];
const randomD=()=>new Decimal(rawDecimals[pick(rawDecimals.length)]);
const numeric=d=>({sign:d.sign,layer:d.layer,mag:d.mag});
const cloneValue=x=>x instanceof Decimal?new Decimal(x):
  Array.isArray(x)?x.map(cloneValue):
  x&&typeof x==='object'?Object.fromEntries(
    Object.entries(x).map(([k,v])=>[k,cloneValue(v)])):x;
function fixture(testIndex){
  const prestigeLength=1+pick(35);
  const heroes=Array.from({length:pick(9)},(_,i)=>({
    name:['Warrior','Ranger','Cleric','Paladin'][i%4],
    baseDamage:randomD(),baseHealth:randomD(),
    currentHealth:randomD(),specialFlag:i%3
  }));
  const prestige=Array.from({length:prestigeLength},(_,i)=>{
    const row=Array(19).fill(0);
    row[0]=randomD();
    for(let j=1;j<=5;j++)row[j]=randomD();
    row[6]=pick(4)===0?'1':pick(2);
    row[13]=pick(2);
    row[16]=testIndex%5===0?undefined:pick(2);
    row[18]=testIndex*100+i;
    return row;
  });
  const options=[];
  if(testIndex%3!==0)options[8]=testIndex%4===0?'0':testIndex%2;
  if(testIndex%4!==0)options[10]=testIndex%5===0?'0':testIndex%3===0?0:1;
  const combatLog=Array.from({length:pick(20)},(_,j)=>
    'Earlier combat event '+testIndex+':'+j);
  return {
    floor:randomD(),level:randomD(),
    highestFloor:randomD(),highestAscensionLevel:randomD(),
    currentExperience:randomD(),experience:randomD(),
    heroAmountMultiplier:randomD(),
    heroes,prestige,options,combatLog,
    blessedCounter:pick(19)+0.25,
    gold:randomD(),
    lastTimeStamp:1700000000000+testIndex*1234567,
    tickClock:100000+testIndex*100,
    tickCounter:15000+testIndex,
    heroSetting:pick(5)
  };
}
const checked={
  cases:0,logEnabled:0,logSuppressed:0,datedLogs:0,
  heroesReset:0,prestigeRowsRead:0,fieldsChecked:0,
  sourceFunctions:['a0_0x2e6ede','a0_0x2eac57',
    'a0_0x245104','addCombatLog','renderNumber'],
  fullGameEngine:false,
  savedCoreExact:true,
  excludedOriginalRespawnWork:'enemy generation and turn resets'
};
for(let i=0;i<800;i++){
  const initial=fixture(i);
  const reference=cloneValue(initial),candidate=cloneValue(initial);
  const columns=new PrestigeColumns(candidate.prestige,Decimal,
    candidate.prestige.map(row=>
      Array.from({length:6},(_,j)=>numeric(row[j]))));
  originalCore(reference);
  const result=applySplitAutoGlobalCore(candidate,columns);
  if(JSON.stringify(reference)!==JSON.stringify(candidate)){
    const diffs={};
    for(const key of Object.keys(reference)){
      if(JSON.stringify(reference[key])!==JSON.stringify(candidate[key]))
        diffs[key]={expected:reference[key],actual:candidate[key]};
    }
    throw Error('AUTO_GLOBAL_SAVE_MISMATCH '+JSON.stringify({
      i,fields:Object.keys(diffs),diffs
    }).slice(0,3200));
  }
  for(const key of ['floor','level','currentExperience',
    'experience','heroAmountMultiplier']){
    const ref=reference[key],val=candidate[key];
    if(!['sign','layer','mag'].every(k=>Object.is(ref[k],val[k])))
      throw Error('AUTO_GLOBAL_DECIMAL_MISMATCH '+JSON.stringify({i,key}));
    checked.fieldsChecked++;
  }
  for(let j=0;j<reference.heroes.length;j++){
    const ref=reference.heroes[j].currentHealth;
    const val=candidate.heroes[j].currentHealth;
    if(!['sign','layer','mag'].every(k=>Object.is(ref[k],val[k])))
      throw Error('AUTO_GLOBAL_HERO_COMPONENT_MISMATCH '+JSON.stringify({i,j}));
    checked.fieldsChecked++;
  }
  checked.cases++;
  checked.heroesReset+=result.heroesReset;
  checked.prestigeRowsRead+=columns.length;
  if(initial.options[8]==0)checked.logSuppressed++;
  else{
    checked.logEnabled++;
    if(initial.options[10]==0)checked.datedLogs++;
  }
}
console.log('ORIGINAL_AUTO_GLOBAL_RESET_PASS',JSON.stringify(checked));
