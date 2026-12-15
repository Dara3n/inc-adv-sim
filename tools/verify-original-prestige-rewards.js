#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {PrestigeColumns}=require('../kernel/prestige-columns.js');
const {computeAvailablePrestigePoints,canSplitAutoPrestige}=
  require('../kernel/prestige-rewards.js');
const {attemptSplitAutoPrestige}=require('../kernel/prestige-transition.js');

const dir=path.resolve(process.argv[2]||'incremental-adventures');
const Decimal=require(path.join(dir,'break_eternity.min.js'));
const source=fs.readFileSync(path.join(dir,'gniller-literals.js'),'utf8');
const token='function getAvailablePrestigePoints(';
const loopAnchor='for(let _0x4001b8=0x1;_0x4001b8<Number["MAX_SAFE_INTEGER"];_0x4001b8++){';
function readGetter(text){
  const start=text.indexOf(token),end=text.indexOf('}function ',start);
  if(start<0||end<0||text.split(token).length!==2)
    throw Error('Unsupported Prestige getter version');
  const getter=text.slice(start,end+1);
  if(getter.split(loopAnchor).length!==2)throw Error('Unsupported Prestige getter loop shape');
  return getter.replace(loopAnchor,
    loopAnchor+"if(_0x4001b8>600)throw Error('PRESTIGE_TEST_LAYER_SCAN_LIMIT');");
}
const originalFunction=readGetter(source);
const reuseFile=path.join(dir,'gniller-reuse-bonus.js');
const reuseFunction=fs.existsSync(reuseFile)?readGetter(fs.readFileSync(reuseFile,'utf8')):null;
const inputs=[
  'Decimal','a0_0x4acd01','a0_0x4dab4d','a0_0x140ab5',
  'a0_0x1f7a9e','getPrestigePointsFromStatUpgrades',
  'a0_0x15467f','a0_0x39b1fd','a0_0x573bbc',
  'a0_0x46929f','a0_0x2d40b4','a0_0x2c3c94',
  'a0_0x3cfa97','a0_0x3a7447','a0_0x5ddff0',
  'a0_0x340403','a0_0xbf496a','renderNumber',
  'document','getAvailableAscensionPoints','getCachedPrestigeDenominator','getCachedPrestigeScale'
];
if(!originalFunction.includes('prestigePointsFromPreviousLayer')||
   !originalFunction.includes('getPrestigePointsFromStatUpgrades')||
   !originalFunction.includes('new Decimal(0.125)')||
   !originalFunction.includes('a0_0x46929f'))
  throw Error('Unsupported numeric getter shape');

// Deliberately execute the EXACT original getter body. Only its direct
// external dependencies are passed in. The independent kernel computes
// its own multipliers, coefficients, perk effects, reward recurrence,
// cooldowns and progression from the compact numeric state.
function referenceGetter(state,getter=originalFunction){
  const zero=new Decimal(0),one=new Decimal(1),two=new Decimal(2);
  const ascent=state.ascension;
  let discount=null,baseCount=null,offset=null;
  const countAt=(col,begin=0)=>{
    let n=0;
    for(let i=begin;i<(ascent?.length||0);i++)
      if(ascent[i]?.[col]==1)n++;
    return n;
  };
  const helper={
    a0_0x15467f:i=>state.trials?.[i]??0,
    a0_0x573bbc:()=>offset??(offset=countAt(10,2)),
    a0_0x46929f:i=>{
      if(ascent===undefined)return new Decimal(i);
      if(discount===null)discount=countAt(7);
      const n=new Decimal(i).minus(discount);
      return n.cmp(one)<0?one:n;
    },
    a0_0x2d40b4:()=>{
      let result=new Decimal(0.8);
      if(ascent===undefined)return result;
      if(baseCount===null)baseCount=countAt(8);
      if(baseCount>0)
        result=result.pow(new Decimal(0.97).pow(baseCount));
      return result;
    },
    a0_0x39b1fd:(i,add=false)=>{
      const factor=new Decimal(i===3?1.15:1.12)
        .pow(helper.a0_0x573bbc());
      return new Decimal(helper.a0_0x15467f(i))
        .plus(add?1:0).times(factor);
    },
    a0_0x2c3c94:i=>i===17?state.armory17:false,
    a0_0x3cfa97:()=>state.now,
    a0_0x3a7447:(d,n)=>d.minus(d.dividedBy(new Decimal(n))
      .floor().times(n)),
    getPrestigePointsFromStatUpgrades:stat=>stat.cmp(zero)<=0?
      zero:stat.pow(new Decimal(2.5)).floor()
  };
  const game={
    level:new Decimal(state.level),
    prestige:state.rows,
    ascension:ascent,
    ascentionStartTime:state.now-100000,
    trials:state.trials,
    armory:[],
    options:[0,1]
  };
  const args=[
    Decimal,game,zero,one,two,
    helper.getPrestigePointsFromStatUpgrades,
    helper.a0_0x15467f,helper.a0_0x39b1fd,helper.a0_0x573bbc,
    helper.a0_0x46929f,helper.a0_0x2d40b4,helper.a0_0x2c3c94,
    helper.a0_0x3cfa97,helper.a0_0x3a7447,false,
    ()=>false,()=>new Decimal('1e5'),x=>String(x),
    {getElementById:()=>({innerHTML:''})},()=>[],
    (layer,power)=>helper.a0_0x46929f(layer).pow(two).pow(power),
    (layer,base,power)=>{
      const factor=base.pow(helper.a0_0x46929f(layer).sqrt());
      return (factor.cmp(0.8)>0?new Decimal(0.8):factor).pow(power);
    }
  ];
  const snippet='let prestigePointsFromCurrentLayer,prestigePointsFromPreviousLayer,'+
    'availablePrestigePointsForLayer;'+
    (state.gdbgDefined?'let gdbg=false;':'')+
    getter+'return getAvailablePrestigePoints();';
  return new Function(...inputs,snippet)(...args);
}

// Execute the actual game's auto-prestige function, with unrelated
// combat/progression/UI callbacks replaced by inert observers. This
// isolates the COMPLETE Prestige-row substate transition: independent
// recurrence -> eligibility -> upper reward -> all lower row resets.
const buyerToken='function a0_0x2e6ede(';
const buyerStart=source.indexOf(buyerToken);
const buyerEnd=source.indexOf('}function ',buyerStart);
if(buyerStart<0||buyerEnd<0||source.split(buyerToken).length!==2)
  throw Error('Unsupported original split-auto Prestige version');
const originalAutoPrestige=source.slice(buyerStart,buyerEnd+1);
const autoInputs=[
  'a0_0x4acd01','getAvailablePrestigePoints','a0_0x140ab5',
  'a0_0x4dab4d','a0_0x2eac57','a0_0x245104','a0_0x3cfa97',
  'getPrestigePointsFromStatUpgrades','a0_0x372a71','a0_0x12fe24',
  'a0_0x576579','a0_0x4b9c79','a0_0x57f0fd',
  'a0_0x5e5080','a0_0x4286f8','upper'
];
const runOriginalAuto=new Function(...autoInputs,
  'let i=0;'+originalAutoPrestige+
  'return a0_0x2e6ede(upper);');
function clonePrestigeRows(rows){
  return rows.map(row=>row.map((value,index)=>
    index<=5?new Decimal(value):value));
}
function referenceAutoTransition(rows,upper,context,rewards){
  const game={
    prestige:rows,level:new Decimal(context.level),
    options:context.options,heroes:[],
    currentExperience:new Decimal(0),experience:new Decimal(0)
  };
  const zero=new Decimal(0),one=new Decimal(1);
  const noop=()=>{};
  const cost=stat=>stat.cmp(zero)<=0?zero:
    stat.pow(new Decimal(2.5)).floor();
  const applied=runOriginalAuto(game,()=>rewards,one,zero,
    noop,noop,()=>context.now,cost,
    noop,noop,noop,noop,noop,noop,noop,upper);
  return {applied,rows:game.prestige,level:game.level};
}
function assertPrestigeRowsExact(reference,columns,fixtureIndex,layer){
  const actual=columns.rows();
  if(actual.length!==reference.length)
    throw Error('TRANSITION_ROW_COUNT '+JSON.stringify({
      fixtureIndex,layer,expected:reference.length,actual:actual.length}));
  for(let i=0;i<reference.length;i++){
    if(JSON.stringify(actual[i])!==JSON.stringify(reference[i]))
      throw Error('TRANSITION_WIRE_MISMATCH '+JSON.stringify({
        fixtureIndex,layer,row:i,
        actual:actual[i],expected:reference[i]
      }));
    for(let j=0;j<6;j++){
      const index=columns.index(i,j),target=reference[i][j];
      if(!Object.is(columns.sign[index],target.sign)||
         !Object.is(columns.layer[index],target.layer)||
         !Object.is(columns.mag[index],target.mag))
        throw Error('TRANSITION_DECIMAL_MISMATCH '+JSON.stringify({
          fixtureIndex,layer,row:i,slot:j,
          actual:{sign:columns.sign[index],
            layer:columns.layer[index],mag:columns.mag[index]},
          expected:{sign:target.sign,layer:target.layer,mag:target.mag}
        }));
    }
  }
}

const values=[
  0,1,2,3,7,17,50,51,99,100,101,
  0.125,0.9999999999,12345.625,'1e-14','1e30','1e90',
  '1e4','1e6',
  new Decimal(100.00000001),new Decimal(2000),new Decimal(3000)
].map(x=>new Decimal(x));
let randomSeed=0x9fac17c5;
function rand(){
  randomSeed=(Math.imul(randomSeed,1664525)+1013904223)>>>0;
  return randomSeed/4294967296;
}
const sample=()=>new Decimal(values[Math.floor(rand()*values.length)]);
const numeric=thing=>({
  sign:thing.sign,layer:thing.layer,mag:thing.mag
});
function fixture(i){
  const numberOfRows=i%19===0?0:1+Math.floor(rand()*48);
  const now=10000+i*13;
  const rows=Array.from({length:numberOfRows},(_,index)=>{
    const row=Array(19).fill(0);
    row[0]=sample();
    for(let slot=1;slot<=5;slot++)row[slot]=sample();
    // Exercise cooldown on existing layers and normal recovery.
    row[18]=i%4===0?now:i%4===1?now-0.5:now-10000;
    // Transfer perk slot 16 is intentionally mixed, including undefined.
    row[16]=(i+index)%6===0?undefined:
      (i+index)%6===1?null:(i+index)%6===2?0:
      (i+index)%6===3?1:(i+index)%6===4?'1':2;
    return row;
  });
  const aRows=i%6===0?undefined:
    Array.from({length:1+Math.floor(rand()*10)},(_,index)=>{
      const row=Array(11).fill(0);
      row[7]=Math.floor(rand()*2);
      row[8]=Math.floor(rand()*2);
      row[10]=index>=2?Math.floor(rand()*2):0;
      return row;
    });
  const trials=i%3===0?undefined:Array(6).fill(0);
  if(trials)trials[5]=i%4===0?1:i%7===0?4:0;
  const armory17=i%2===0;
  const level=i%5===0?sample():i%5===1?new Decimal(110):
    i%5===2?new Decimal(1000):i%5===3?
    new Decimal('1e5'):new Decimal(200);
  return {rows,ascension:aRows,trials,armory17,level,
    now,gdbgDefined:i%13===0,maxLayerScansForTests:600};
}
let comparisons=0,withAscension=0,noAscension=0;
let reuseComparisons=0;
let maxComputedRows=0,withCooldown=0,eligibleAuto=0;
let entirePrestigeTransitions=0,appliedTransitions=0;
let transitionRowsChecked=0;
let transferTransitions=0,zeroTransferTransitions=0;
function checkReusedCosts(state,expected,label){
  if(!reuseFunction)return 0;
  const actual=referenceGetter(state,reuseFunction);
  if(actual.length!==expected.length)throw Error(`REUSED_COST_LENGTH_MISMATCH ${label}`);
  for(let j=0;j<expected.length;j++){
    const a=expected[j],b=actual[j];
    if(!['sign','layer','mag'].every(key=>Object.is(a[key],b[key])))
      throw Error('REUSED_COST_COMPONENT_MISMATCH '+JSON.stringify({label,row:j,expected:a,actual:b}));
  }
  return actual.length;
}
for(let i=0;i<320;i++){
  const state=fixture(i);
  if(state.ascension===undefined)noAscension++;else withAscension++;
  if(i%4===0||i%4===1)withCooldown++;
  const rows=state.rows;
  const exactRows=rows.map(row=>Array.from({length:6},(_,j)=>
    numeric(row[j])));
  const columns=new PrestigeColumns(rows,Decimal,exactRows);
  const expected=referenceGetter(state);
  reuseComparisons+=checkReusedCosts(state,expected,i);
  const computed=computeAvailablePrestigePoints(columns,state);
  if(computed.length!==expected.length)
    throw Error('REWARD_LENGTH_MISMATCH '+JSON.stringify({
      i,expected:expected.length,actual:computed.length,
      rows:rows.length,armory17:state.armory17,now:state.now,
      ascensionRows:state.ascension?.length
    }));
  for(let j=0;j<expected.length;j++){
    const a=expected[j],b=computed[j];
    if(!b||!Object.is(a.sign,b.sign)||
       !Object.is(a.layer,b.layer)||!Object.is(a.mag,b.mag)||
       JSON.stringify(a)!==JSON.stringify(b))
      throw Error('REWARD_COMPONENT_MISMATCH '+JSON.stringify({
        i,j,expected:numeric(a),actual:b&&numeric(b),
        wireA:JSON.stringify(a),wireB:b&&JSON.stringify(b),
        rows:rows.length,ascensionRows:state.ascension?.length,
        level:JSON.stringify(state.level),armory17:state.armory17,
        trials:state.trials
      }));
    comparisons++;
  }
  maxComputedRows=Math.max(maxComputedRows,computed.length);
  const layer=rows.length?Math.floor(rand()*rows.length):0;
  const options= i%7===0?[0,1]:[0,0];
  const context={...state,options,
    upperFlagDefined:typeof rows[layer]?.[16]!=='undefined'};
  const manualEligibility=expected[layer]!==undefined;
  const referenceAuto=(new Decimal(state.level).cmp(new Decimal(1))>0||
      options[1]==1) && expected[layer]!==undefined &&
      expected[layer].cmp(new Decimal(0))>0;
  const candidateAuto=canSplitAutoPrestige(computed,layer,state.level,
    options,Decimal);
  if(referenceAuto!==candidateAuto)
    throw Error('ELIGIBILITY_MISMATCH '+JSON.stringify({i,layer}));
  if(referenceAuto)eligibleAuto++;

  if(rows.length>0){
    const originalRows=clonePrestigeRows(rows);
    const original=referenceAutoTransition(originalRows,layer,context,expected);
    const newColumns=new PrestigeColumns(rows,Decimal,exactRows);
    const applied=attemptSplitAutoPrestige(newColumns,layer,context);
    if(!!original.applied!==applied.applied)
      throw Error('TRANSITION_ELIGIBILITY_MISMATCH '+JSON.stringify({
        i,layer,expected:original.applied,actual:applied.applied}));
    assertPrestigeRowsExact(original.rows,newColumns,i,layer);
    entirePrestigeTransitions++;
    transitionRowsChecked+=rows.length;
    if(applied.applied){
      appliedTransitions++;
      if(applied.lowerRowsReset>0){
        if(applied.transfers)transferTransitions++;
        else zeroTransferTransitions++;
      }
    }
  }
}
for(const armory17 of [false,true]){
  const row=Array(19).fill(0);
  for(let slot=0;slot<=5;slot++)row[slot]=new Decimal(slot===0?'-1e20':slot===1?'1e6':0);
  const state={rows:[row],level:new Decimal('1e10'),now:30000,armory17};
  reuseComparisons+=checkReusedCosts(state,referenceGetter(state),`negative-balance-${armory17}`);
}
// Stateful sequence differential: keep the compact columns alive across
// multiple events. Do NOT re-import each intermediate reference result.
// The independent driver only advances time, selects an upper layer, and
// applies the documented base-level reset after a successful prestige.
// No game function is called by the candidate during these transitions.
let statefulSequences=0,statefulEvents=0,statefulApplied=0;
let statefulRowsCompared=0,statefulZeroTransfers=0;
for(let sequence=0;sequence<40;sequence++){
  const initial=fixture(500+sequence);
  if(initial.rows.length===0)continue;
  const referenceRows=clonePrestigeRows(initial.rows);
  const componentRows=initial.rows.map(row=>
    Array.from({length:6},(_,j)=>numeric(row[j])));
  const columns=new PrestigeColumns(initial.rows,Decimal,componentRows);
  const referenceState={...initial,rows:referenceRows,
    options:[0,sequence%4===0?0:1],
    level:new Decimal(initial.level),
    now:initial.now};
  const candidateState={...initial,rows:undefined,
    options:[...referenceState.options],
    level:new Decimal(initial.level),
    now:initial.now};
  for(let event=0;event<12;event++){
    const layer=Math.floor(rand()*columns.length);
    referenceState.now+=2;
    candidateState.now+=2;
    const gain=referenceGetter(referenceState);
    const ref=referenceAutoTransition(referenceRows,layer,
      referenceState,gain);
    const candidate=attemptSplitAutoPrestige(columns,layer,{
      ...candidateState,
      upperFlagDefined:typeof columns.tail[layer][16-6]!=='undefined'
    });
    if(!!ref.applied!==candidate.applied)
      throw Error('STATEFUL_ELIGIBILITY_MISMATCH '+JSON.stringify({
        sequence,event,layer,reference:ref.applied,
        candidate:candidate.applied
      }));
    assertPrestigeRowsExact(referenceRows,columns,
      500+sequence,event*1000+layer);
    statefulEvents++;
    statefulRowsCompared+=columns.length;
    if(candidate.applied){
      statefulApplied++;
      if(candidate.lowerRowsReset>0&&!candidate.transfers)
        statefulZeroTransfers++;
      // The reference function has already set game.level to Decimal(1).
      // This is the explicitly modeled outside-Prestige bookkeeping.
      candidateState.level=new Decimal(1);
    }
    referenceState.level=new Decimal(ref.level);
    if(!Object.is(referenceState.level.sign,candidateState.level.sign)||
       !Object.is(referenceState.level.layer,candidateState.level.layer)||
       !Object.is(referenceState.level.mag,candidateState.level.mag))
      throw Error('STATEFUL_LEVEL_MISMATCH '+JSON.stringify({
        sequence,event,layer,reference:referenceState.level.toString(),
        candidate:candidateState.level.toString()
      }));
  }
  statefulSequences++;
}
if(statefulApplied===0)throw Error('No positive stateful Prestige events');

console.log('ORIGINAL_PRESTIGE_REWARD_PASS',JSON.stringify({
  scenarios:320,decimalComponentsExact:true,wireExact:true,
  comparedRewards:comparisons,reuseComparisons,withAscension,noAscension,
  withCooldown,maxComputedRows,eligibleAuto,
  entirePrestigeTransitions,appliedTransitions,transitionRowsChecked,
  transferTransitions,zeroTransferTransitions,
  statefulSequences,statefulEvents,statefulApplied,
  statefulRowsCompared,statefulZeroTransfers,
  source:'actual gniller-literals.js getAvailablePrestigePoints',
  independentKernel:'kernel/prestige-rewards.js',
  note:'Numeric return values, not getter incidental UI/armory effects; exact game Decimal backend'
}));
