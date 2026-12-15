#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {PrestigeColumns}=require('../kernel/prestige-columns.js');
const {attemptManualNewLayer}=require('../kernel/prestige-transition.js');
const Decimal=require(path.resolve(process.argv[2]||
  'incremental-adventures','break_eternity.min.js'));
const dir=path.resolve(process.argv[2]||'incremental-adventures');
const source=fs.readFileSync(path.join(dir,'gniller-literals.js'),'utf8');
const token='function prestige(';
const a=source.indexOf(token),b=source.indexOf('}function ',a);
if(a<0||b<0||source.split(token).length!==2)
  throw Error('Unsupported original manual Prestige function');
const fn=source.slice(a,b+1);
const startToken="if(typeof a0_0x4acd01['prestige'][_0x387fe8]==='undefined'){";
const start=fn.indexOf(startToken),end=fn.indexOf('a0_0x42cec0(0x0);',start);
if(start<0||end<=start||fn.split(startToken).length!==2)
  throw Error('Unsupported manual new-layer initialization layout');
// Cut before the unrelated time/bonus refresh calls, which remain
// inside the original new-layer IF. Close exactly that outer IF in the
// isolated reference snippet, without adding any candidate logic.
if(!fn.slice(end,end+110).includes('a0_0x42cec0(0x2);'))
  throw Error('Unsupported manual post-initialization source');
const originalBranch=fn.slice(start,end)+'}';
const executeOriginal=new Function('a0_0x4acd01','_0x387fe8',
  '_0x15e216','a0_0x4dab4d','a0_0x340403',originalBranch);
const values=[0,1,2,7,23.125,100,10000,'1e40','1e1000',
  Decimal.fromComponents(1,2,5),
  Decimal.fromComponents(1,3,7)].map(x=>new Decimal(x));
const numeric=d=>({sign:d.sign,layer:d.layer,mag:d.mag});
let cases=0,existingOptionRows=0,newOptionRows=0;
let transferPerkAbsent=0,transferPerkPresent=0;
let initializedLayer0=0,sourceComponentsCompared=0;
for(let seed=0;seed<420;seed++){
  const upper=seed%31;
  const perks=Array.from({length:4},(_,j)=>
    ((seed>>(j%4))%2)!==0);
  const initial=Array.from({length:upper},(_,i)=>{
    const row=Array(19).fill(0);
    row[0]=new Decimal(values[(seed+i)%values.length]);
    for(let j=1;j<=5;j++)
      row[j]=new Decimal(values[(seed+i+j)%values.length]);
    row[13]=((seed+i)%3===0)?1:0;
    row[16]=(seed+i)%5===0?undefined:(seed+i)%2;
    row[18]=seed*200+i;
    return row;
  });
  const baseOptions=seed%4===0?undefined:
    seed%4===1?[]:seed%4===2?
      Array.from({length:22},()=>null):
      Array.from({length:22},()=>[]);
  if(Array.isArray(baseOptions)&&Array.isArray(baseOptions[21])&&
     seed%9===1)
    baseOptions[21][upper]=[-1,0,1,0,1,0];
  const options=baseOptions===undefined?undefined:
    JSON.parse(JSON.stringify(baseOptions));
  const game={
    prestige:initial.map(row=>row.map((v,j)=>j<=5?
      new Decimal(v):v)),
    options:options===undefined?undefined:structuredClone(options)
  };
  const columns=new PrestigeColumns(initial,Decimal,
    initial.map(row=>Array.from({length:6},(_,j)=>numeric(row[j]))));
  let candidateOptions=options===undefined?undefined:
    structuredClone(options);
  if(upper>0&&candidateOptions===undefined)candidateOptions=[];
  const balance=values[(seed*7+3)%values.length];
  const now=100000+seed;
  executeOriginal(game,upper,new Decimal(balance),new Decimal(0),
    index=>perks[index]);
  const result=columns.appendNewLayer(numeric(balance),perks,{
    now,options:upper===0?null:candidateOptions
  });
  // Actual source sets timestamp outside this initialization branch,
  // immediately before the reset loop. Reproduce that ONE separately
  // verified write to compare the complete nineteen-slot new row.
  game.prestige[upper][18]=now;
  const after=columns.rows();
  if(JSON.stringify(after)!==JSON.stringify(game.prestige))
    throw Error('UNLOCK_ROW_MISMATCH '+JSON.stringify({
      seed,upper,perks,
      expected:game.prestige[upper],actual:after[upper]}));
  for(let i=0;i<after.length;i++){
    for(let j=0;j<6;j++){
      const index=columns.index(i,j),target=game.prestige[i][j];
      if(!Object.is(columns.sign[index],target.sign)||
         !Object.is(columns.layer[index],target.layer)||
         !Object.is(columns.mag[index],target.mag))
        throw Error('UNLOCK_DECIMAL_MISMATCH '+JSON.stringify({
          seed,upper,i,j
        }));
      sourceComponentsCompared++;
    }
  }
  if(JSON.stringify(candidateOptions)!==JSON.stringify(game.options))
    throw Error('UNLOCK_OPTIONS_MISMATCH '+JSON.stringify({seed,upper,
      actual:candidateOptions,expected:game.options}));
  const createdOption=upper>0 &&
    !Array.isArray(options?.[21]?.[upper]);
  if(createdOption)newOptionRows++;
  else if(upper>0)existingOptionRows++;
  if(result.initializedOption!==createdOption)
    throw Error('UNLOCK_OPTIONS_INIT_MISMATCH '+JSON.stringify({
      seed,upper,result,createdOption
    }));
  if(perks[2])transferPerkPresent++;
  else transferPerkAbsent++;
  if(upper===0)initializedLayer0++;
  cases++;
}
// Independent reward -> manual new-layer initialization integration,
// using the new numeric recurrence (whose outputs are tested separately
// against the original actual game getter).
let composedChecks=0,unlocked=0,manualGameStateChecks=0,
  manualGameStateUnlocks=0;
for(let i=0;i<90;i++){
  const n=i%13;
  const rows=Array.from({length:n},(_,j)=>{
    const row=Array(19).fill(0);
    for(let k=0;k<=5;k++)row[k]=new Decimal((i+j+k)%17);
    row[18]=i*10;
    return row;
  });
  const columns=new PrestigeColumns(rows,Decimal,
    rows.map(row=>Array.from({length:6},(_,j)=>numeric(row[j]))));
  const flags=[true,i%3===0,i%5===0,i%7===0];
  const withGameState=i%2===0;
  const gameState=withGameState?{
    tickClock:100000+i*31,tickCounter:50000,
    perks:Array.from({length:15},(_,j)=>j<4?
      (flags[j]?1:0):j===11?(i%4===0?1:0):0),
    perkPoints:new Decimal(50+i*10000),options:undefined,
    stats:undefined,lastAutoUnlockTime:0
  }:undefined;
  const context={
    level:new Decimal(i%3===0?300:150+i*17),
    now:100000+i*31,
    ascension:undefined,trials:undefined,
    armory17:i%2===0,
    ...(withGameState?{gameState,runtime:{globalI:i%23===0?23:0}}:
      {perks:flags}),
    options:undefined,maxLayerScansForTests:500
  };
  const previousLength=columns.length;
  const result=attemptManualNewLayer(columns,context);
  if(result.created){
    unlocked++;
    if(columns.length!==previousLength+1||
       columns.rows()[previousLength][18]!==
         (withGameState?gameState.tickClock:context.now))
      throw Error('UNLOCK_COMPOSE_MISMATCH '+JSON.stringify({i,result}));
    if(withGameState){
      manualGameStateUnlocks++;
      if(!result.bookkeeping||
         gameState.stats[0]!==context.now||
         gameState.lastAutoUnlockTime!==gameState.tickClock||
         gameState.tickClock<=context.now||
         gameState.tickCounter>=50000)
        throw Error('UNLOCK_COMPOSE_CLOCK_MISMATCH '+JSON.stringify({i,result}));
      if(context.options!==gameState.options)
        throw Error('UNLOCK_COMPOSE_OPTIONS_POINTER_MISMATCH '+JSON.stringify({i}));
      const newRow=columns.rows()[previousLength];
      if(newRow[14] !== (flags[1]?1:0)||
         newRow[16] !== (flags[2]?1:undefined)||
         newRow[17] !== (flags[2]&&flags[3]?1:undefined))
        throw Error('UNLOCK_COMPOSE_DERIVED_PERKS_MISMATCH '+JSON.stringify({i}));
    }
    if(previousLength>0 &&
       !Array.isArray(context.options?.[21]?.[previousLength]))
      throw Error('UNLOCK_COMPOSE_OPTIONS_MISSING '+JSON.stringify({i}));
  }else if(columns.length!==previousLength)
    throw Error('UNLOCK_COMPOSE_UNEXPECTED_MUTATION '+JSON.stringify({i}));
  if(withGameState)manualGameStateChecks++;
  composedChecks++;
}
console.log('ORIGINAL_PRESTIGE_UNLOCK_PASS',JSON.stringify({
  cases,sourceComponentsCompared,initializedLayer0,
  existingOptionRows,newOptionRows,transferPerkPresent,
  transferPerkAbsent,composedChecks,unlocked,
  manualGameStateChecks,manualGameStateUnlocks,
  source:'actual gniller-literals.js manual new-layer initialization branch',
  scope:'Prestige row initialization and options[21]; excludes combat/clock refresh and recursive buyer'
}));
