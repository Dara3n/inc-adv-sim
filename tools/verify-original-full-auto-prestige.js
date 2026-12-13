#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {PrestigeColumns}=require('../kernel/prestige-columns.js');
const {computeAvailablePrestigePoints}=
  require('../kernel/prestige-rewards.js');
const {attemptSplitAutoPrestige}=
  require('../kernel/prestige-transition.js');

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
const logGroup=getFn('addCombatLog');
const logEnd=logGroup.indexOf('}var a0_0x795e6b=null;');
if(logEnd<0)throw Error('Unexpected game combat-log source');
const exactCombatLog=logGroup.slice(0,logEnd+1);
const classToken='class a0_0x1fc040{';
const classStart=source.indexOf(classToken);
const classStop=source.indexOf('}class a0_0x3a0220',classStart);
if(classStart<0||classStop<0||count(source,classToken)!==1)
  throw Error('Unexpected enemy class source');
const enemyClass=source.slice(classStart,classStop+1);
const autoFn=getFn('a0_0x2e6ede');
if(!autoFn.includes('getAvailablePrestigePoints()[_0x45b7a4]')||
   !autoFn.includes('a0_0x2eac57(a0_0x140ab5)')||
   !autoFn.includes('a0_0x245104();')||
   !autoFn.includes('a0_0x372a71();'))
  throw Error('Unsupported split auto Prestige source');
const code=[
  'var i=0,i2=0,a0_0x1ffbfd=null;',
  'var floorPower=null,floorAmount=null,unitPower=null;' ,
  getFn('renderNumber'),
  exactCombatLog,
  getFn('a0_0x573bbc'),
  getFn('a0_0x15467f'),
  getFn('a0_0x39b1fd'),
  getFn('a0_0x42f3be'),
  enemyClass,
  getFn('a0_0x2eac57'),
  getFn('a0_0x245104'),
  autoFn,
  'return function(upper){const applied=a0_0x2e6ede(upper);'+
    'return {applied,floorPower,floorAmount,unitPower};};'
].join('\n');
const makeReference=new Function(
  'a0_0x4acd01','Decimal','a0_0x140ab5','a0_0x4dab4d',
  'a0_0x1f7a9e','a0_0x5ddff0','getAvailablePrestigePoints',
  'getPrestigePointsFromStatUpgrades','a0_0x3cfa97',
  'a0_0x2c3c94','a0_0x372a71','a0_0x12fe24',
  'a0_0x576579','a0_0x4b9c79','a0_0x57f0fd',
  'a0_0x5e5080','a0_0x4286f8','document','Date',code);
function originalAuto(state,upper,rewards){
  const zero=new Decimal(0),one=new Decimal(1);
  const clock=class extends Date{
    constructor(...args){super(...(args.length?args:[state.lastTimeStamp]));}
  };
  const doc={getElementById:()=>({innerHTML:'',style:{}})};
  const noop=()=>{};
  const cost=stat=>stat.cmp(zero)<=0?zero:
    stat.pow(new Decimal(2.5)).floor();
  const runner=makeReference(state,Decimal,one,zero,new Decimal(2),
    false,()=>rewards,cost,()=>state.tickClock,
    ()=>false,noop,noop,noop,noop,noop,noop,noop,doc,clock);
  return runner(upper);
}
const rng=(()=>{
  let seed=0x8e03a142;
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
})();
const integer=n=>Math.floor(rng()*n);
const base=[0,1,2,3,7,9,13,16,23,50,53,70,100,
  110,200,1000,1234.5,9999].map(n=>new Decimal(n));
const decimal=()=>new Decimal(base[integer(base.length)]);
const numeric=d=>({sign:d.sign,layer:d.layer,mag:d.mag});
const clone=x=>x instanceof Decimal?new Decimal(x):
  Array.isArray(x)?x.map(clone):
  x&&typeof x==='object'?Object.fromEntries(
    Object.entries(x).map(([k,v])=>[k,clone(v)])):x;
function fixture(t){
  const rows=Array.from({length:1+integer(31)},(_,i)=>{
    const row=Array(19).fill(0);
    row[0]=decimal();
    for(let j=1;j<=5;j++)row[j]=decimal();
    row[6]=integer(4)===0?'1':integer(2);
    row[13]=integer(2);
    row[16]=t%5===0?undefined:t%5===1?null:
      t%5===2?0:t%5===3?1:'1';
    row[18]=t*1000-(i%3===0?0:10000);
    return row;
  });
  const heroes=Array.from({length:integer(7)},(_,i)=>({
    name:['Warrior','Ranger','Cleric','Paladin'][i%4],
    baseDamage:decimal(),baseHealth:decimal(),
    currentHealth:decimal(),baseArmor:decimal()
  }));
  const options=[];
  options[1]=t%4===0?1:0;
  if(t%3!==0)options[8]=t%4===0?'0':1;
  if(t%4!==0)options[10]=t%6===0?0:1;
  const trials=t%7===0?undefined:
    [0,0,t%5===0?1:t%5===1?4:0,0,0,t%4===0?1:0];
  const ascension=t%6===0?undefined:
    Array.from({length:1+integer(7)},(_,i)=>{
      const row=Array(11).fill(0);
      row[7]=integer(2);row[8]=integer(2);
      row[10]=i>=2?integer(2):0;
      return row;
    });
  const level=t%8===0?new Decimal(1):t%8===1?
    new Decimal(0):t%8===2?new Decimal(2):decimal();
  return {
    prestige:rows,level,currentExperience:decimal(),
    experience:decimal(),floor:decimal(),
    highestFloor:new Decimal(1+integer(100)),
    heroAmountMultiplier:decimal(),
    blessedCounter:integer(10),
    heroes,options,trials,ascension,
    combatLog:Array.from({length:integer(19)},(_,i)=>'old log '+i),
    enemies:[{name:'Previous Enemy',level:decimal(),
      currentHealth:decimal(),maxHealth:decimal(),damage:decimal()}],
    teamTurn:integer(3),unitTurn:integer(10),
    tickClock:t*1000, tickCounter:100000+t*100,
    lastTimeStamp:1700000000000+t*3600000,
    highestAscensionLevel:decimal(),gold:decimal()
  };
}
const results={
  cases:0,applied:0,rejected:0,
  comparedRows:0,comparedNumericSlots:0,
  enemiesRecreated:0,heroesReset:0,datedLogs:0,
  withTrial2:0,
  changedNonPrestigeFields:true,
  transientCombatFieldsExact:true,
  exactOriginalGameFunction:true,
  sourceFunction:'a0_0x2e6ede',
  note:'Other original post-grant helpers are NOOP in this scoped test'
};
for(let t=0;t<400;t++){
  const initial=fixture(t),reference=clone(initial),candidate=clone(initial);
  const layer=integer(initial.prestige.length);
  const before=initial.prestige;
  const columns=new PrestigeColumns(candidate.prestige,Decimal,
    candidate.prestige.map(row=>
      Array.from({length:6},(_,j)=>numeric(row[j]))));
  const context={
    level:candidate.level,now:candidate.tickClock,
    ascension:candidate.ascension,trials:candidate.trials,
    armory17:t%2===0,options:candidate.options,
    upperFlagDefined:typeof before[layer][16]!=='undefined',
    maxLayerScansForTests:500,
    gameState:candidate,
    runtime:{floorPower:null,floorAmount:null,unitPower:null}
  };
  const rewards=computeAvailablePrestigePoints(columns,context);
  const accepted=originalAuto(reference,layer,rewards);
  const received=attemptSplitAutoPrestige(columns,layer,context);
  if(!!accepted.applied!==received.applied)
    throw Error('FULL_AUTO_ACCEPTANCE_MISMATCH '+JSON.stringify({
      t,layer,expected:accepted.applied,candidate:received.applied
    }));
  for(const field of ['floorPower','floorAmount','unitPower']){
    const expected=accepted[field],actual=context.runtime[field];
    if((expected===null)!==(actual===null)||
       (expected!==null&&(!actual||
         !['sign','layer','mag'].every(k=>Object.is(expected[k],actual[k]))||
         JSON.stringify(expected)!==JSON.stringify(actual))))
      throw Error('FULL_AUTO_TRANSIENT_MISMATCH '+JSON.stringify({
        t,layer,field,expected,actual
      }));
  }
  // The actual independent engine keeps Prestige rows in typed columns.
  // Project them to their game-compatible wire representation ONLY
  // at this comparison boundary.
  candidate.prestige=columns.rows();
  const expected=JSON.stringify(reference),actual=JSON.stringify(candidate);
  if(expected!==actual){
    const changed={};
    for(const key of Object.keys(reference)){
      if(JSON.stringify(reference[key])!==JSON.stringify(candidate[key]))
        changed[key]={reference:reference[key],candidate:candidate[key]};
    }
    throw Error('FULL_AUTO_SAVE_MISMATCH '+JSON.stringify({
      t,layer,applied:received.applied,
      keys:Object.keys(changed),changed
    }).slice(0,2800));
  }
  for(const field of ['floor','level','currentExperience',
    'experience','heroAmountMultiplier']){
    const a=reference[field],b=candidate[field];
    if(!['sign','layer','mag'].every(k=>Object.is(a[k],b[k])))
      throw Error('FULL_AUTO_DECIMAL_MISMATCH '+JSON.stringify({
        t,layer,field
      }));
  }
  for(let i=0;i<reference.prestige.length;i++){
    for(let j=0;j<=5;j++){
      const target=reference.prestige[i][j],offset=columns.index(i,j);
      if(!Object.is(columns.sign[offset],target.sign)||
         !Object.is(columns.layer[offset],target.layer)||
         !Object.is(columns.mag[offset],target.mag))
        throw Error('FULL_AUTO_PRESTIGE_MISMATCH '+JSON.stringify({t,layer,i,j}));
      results.comparedNumericSlots++;
    }
  }
  results.cases++;
  results.comparedRows+=reference.prestige.length;
  if(received.applied){
    results.applied++;
    results.enemiesRecreated+=reference.enemies.length;
    results.heroesReset+=reference.heroes.length;
    if(initial.options[8]!=0&&initial.options[10]==0)
      results.datedLogs++;
    if(initial.trials?.[2]>0)results.withTrial2++;
  }else results.rejected++;
}
if(results.applied<10||results.rejected<10)
  throw Error('Insufficient positive/negative full-auto decisions');
console.log('ORIGINAL_FULL_AUTO_PRESTIGE_PASS',JSON.stringify(results));
