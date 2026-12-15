#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {checkUpperRewardSlice}=require('../kernel/prestige-columns.js');

const dir=path.resolve(process.argv[2]||'incremental-adventures');
const original=fs.readFileSync(path.join(dir,'gniller-reset-seed-hoist.js'),'utf8');
const candidate=fs.readFileSync(path.join(dir,'gniller-reset-upper-reward-probe.js'),'utf8');
const Decimal=require(path.join(dir,'break_eternity.min.js'));
const count=(s,p)=>s.split(p).length-1;
function getFunction(source,name){
  const token='function '+name+'(';
  if(count(source,token)!==1)throw Error('Missing function '+name);
  const a=source.indexOf(token),b=source.indexOf('}function ',a);
  if(b<0)throw Error('Missing function terminator '+name);
  return source.slice(a,b);
}
function getExactSlice(source,token,fn){
  if(count(fn,token)!==1)throw Error('Unexpected game version: missing '+token.slice(0,60));
  return token;
}
const configs=[
  {mode:'auto',name:'a0_0x2e6ede',
    index:'_0x45b7a4',points:'_0x3c33cb',
    startToken:'let _upperRewardBefore=__upperRewardStart('},
  {mode:'manualExisting',name:'prestige',
    index:'_0x387fe8',points:'_0x15e216',
    startToken:'else{var _manualUpperBefore=__upperRewardStart('}
];
const getters={};
for(const cfg of configs){
  const fn=getFunction(original,cfg.name),pf=getFunction(candidate,cfg.name);
  const row='a0_0x4acd01["prestige"]['+cfg.index+']';
  const award=row+'[0x0]='+row+'[0x0]["plus"]('+cfg.points+');';
  const clock=row+'[0x12]=a0_0x3cfa97();';
  const originalSeq=cfg.mode==='auto'?award+clock:'else{'+award+'}'+clock;
  getExactSlice(original,originalSeq,fn);
  const start='__upperRewardStart("'+cfg.mode+'",'+cfg.index+','+
    cfg.points+',a0_0x4acd01["prestige"])';
  const finish='__upperRewardFinish("'+cfg.mode+'",'+cfg.index+',';
  if(count(pf,start)!==1||count(pf,finish)!==1||
     !pf.includes(award+clock)&&cfg.mode==='auto')
    throw Error('Missing expected upper reward instrumentation '+cfg.mode);
  const originalBody=cfg.mode==='auto'
    ?originalSeq:'if(false){}'+originalSeq;
  const before=cfg.mode==='auto'
    ?'let _upperRewardBefore='+start+';'
    :'else{var _manualUpperBefore='+start+';';
  const ending=cfg.mode==='auto'
    ?'__upperRewardFinish("auto",'+cfg.index+
      ',_upperRewardBefore,a0_0x4acd01["prestige"]);'
    :'if(_manualUpperBefore!=null)__upperRewardFinish("manualExisting",'+
      cfg.index+',_manualUpperBefore,a0_0x4acd01["prestige"]);';
  const at=pf.indexOf(before),done=pf.indexOf(ending,at);
  if(at<0||done<0||done<=at)
    throw Error('Upper reward probe hook sequence altered '+cfg.mode);
  const instrumentedBody=(cfg.mode==='auto'?'':'if(false){}')+
    pf.slice(at,done+ending.length);

  const params=['a0_0x4acd01','a0_0x3cfa97',cfg.index,cfg.points];
  const direct=new Function(...params,originalBody);
  const probed=new Function(...params,'__upperRewardStart',
    '__upperRewardFinish',instrumentedBody);
  getters[cfg.mode]={cfg,direct,probed};
}
const vals=[
  0,1,2,5,11,101,0.125,10000000000,'1e40','1e1000',
  Decimal.fromComponents(1,1,90),
  Decimal.fromComponents(1,2,50),
  Decimal.fromComponents(1,3,7),
  Decimal.fromComponents(1,4,9)
].map(x=>new Decimal(x));
function getDecimal(i){return new Decimal(vals[i%vals.length]);}
function createRows(i){
  const n=2+i%26;
  return Array.from({length:n},(_,k)=>{
    const row=Array(19).fill(0);
    row[0]=getDecimal(i*13+k*5);
    for(let slot=1;slot<=5;slot++)row[slot]=getDecimal(i*7+k*19+slot);
    row[16]=i%3===0?undefined:i%3===1?1:0;
    row[18]=i*111+k;
    return row;
  });
}
function capture(rows){
  return {
    rows:JSON.parse(JSON.stringify(rows)),
    components:rows.map(row=>Array.from({length:6},(_,j)=>{
      const d=row[j];
      return {sign:d.sign,layer:d.layer,mag:d.mag};
    }))
  };
}
function clone(rows){
  return rows.map(row=>row.map((v,k)=>k<6?new Decimal(v):v));
}
const stats={total:0,modes:{auto:0,manualExisting:0},probePairs:0,
  comparedSlots:0,componentExact:true,wireExact:true,
  actualOriginalGameExpressions:true};
for(const {cfg,direct,probed} of Object.values(getters)){
  for(let i=0;i<240;i++){
    const sourceRows=createRows(i);
    const upper=i%sourceRows.length;
    const points=getDecimal(i*73+17);
    const timestamp=139000+i*17;
    const originalRows=clone(sourceRows),probedRows=clone(sourceRows);
    const before=capture(originalRows);
    const clk=()=>timestamp;
    direct({prestige:originalRows},clk,upper,points);
    let startCount=0,finishCount=0,seenBefore=null,seenAfter=null;
    probed({prestige:probedRows},clk,upper,points,
      (mode,index,reward,rows)=>{
        if(mode!==cfg.mode||index!==upper)throw Error('Bad upper hook args');
        startCount++;
        seenBefore=capture(rows);
        if(!Object.is(reward.sign,points.sign)||
           !Object.is(reward.layer,points.layer)||
           !Object.is(reward.mag,points.mag))
          throw Error('Upper reward argument differs');
        return 1;
      },
      (mode,index,token,rows)=>{
        if(mode!==cfg.mode||index!==upper||token!==1)
          throw Error('Bad upper finish args');
        finishCount++;
        seenAfter=capture(rows);
      });
    if(startCount!==1||finishCount!==1||
       JSON.stringify(seenBefore)!==JSON.stringify(before)||
       JSON.stringify(seenAfter)!==JSON.stringify(capture(originalRows)))
      throw Error('SOURCE_UPPER_PROBE_DIVERGENCE '+JSON.stringify({
        mode:cfg.mode,i,startCount,finishCount
      }));
    const record={mode:cfg.mode,upper,
      reward:{sign:points.sign,layer:points.layer,mag:points.mag},
      timestamp,before,after:capture(originalRows)};
    const result=checkUpperRewardSlice(record,Decimal);
    if(!result.ok)throw Error('SOURCE_UPPER_REWARD_MISMATCH '+JSON.stringify({
      mode:cfg.mode,i,upper,result
    }));
    stats.total++;
    stats.modes[cfg.mode]++;
    stats.probePairs++;
    stats.comparedSlots+=originalRows.length*6;
  }
}
console.log('ORIGINAL_SOURCE_UPPER_PASS',JSON.stringify(stats));
