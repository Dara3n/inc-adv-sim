#!/usr/bin/env node
'use strict';
const path=require('node:path');
const {performance}=require('node:perf_hooks');

const sourceDir=path.resolve(process.argv[2]||'incremental-adventures');
const Decimal=require(path.join(sourceDir,'break_eternity.min.js'));
const N=Number(process.env.LAYERS||128),W=Number(process.env.WAVES||3000);
if(!Number.isInteger(N)||N<2||N>10000||!Number.isInteger(W)||W<1||W>100000)
  throw Error('LAYERS must be 2..10000, WAVES 1..100000');
const zero=new Decimal(0),initial=new Decimal(19);
const seeds=Array.from({length:W},(_,i)=>
  Decimal.fromComponents(1,1,1000+i/10000));
const upperAt=i=>Math.floor(N/2)+i%Math.ceil(N/2);

function objectRows(){
  return Array.from({length:N},(_,i)=>{
    const row=Array(19).fill(0);
    row[0]=new Decimal(initial);
    for(let j=1;j<=5;j++)row[j]=initial;
    row[18]=i;
    return row;
  });
}
function typedRows(){
  const o={s:new Float64Array(N),l:new Float64Array(N),
    m:new Float64Array(N),ts:new Float64Array(N),
    ss:new Float64Array(N*5),sl:new Float64Array(N*5),
    sm:new Float64Array(N*5)};
  for(let i=0;i<N;i++){
    o.s[i]=1;o.l[i]=0;o.m[i]=19;o.ts[i]=i;
    for(let j=0;j<5;j++){
      const k=i*5+j;
      o.ss[k]=1;o.sl[k]=0;o.sm[k]=19;
    }
  }
  return o;
}
function resetObjects(rows,seed,t,upper){
  for(let i=0;i<upper;i++){
    const r=rows[i];
    r[0]=new Decimal(seed);
    r[1]=zero;r[2]=zero;r[3]=zero;r[4]=zero;r[5]=zero;
    r[18]=t;
  }
}
function resetTyped(rows,seed,t,upper){
  const s=seed.sign,l=seed.layer,m=seed.mag;
  for(let i=0;i<upper;i++){
    rows.s[i]=s;rows.l[i]=l;rows.m[i]=m;rows.ts[i]=t;
    const k=i*5;
    for(let j=0;j<5;j++){
      rows.ss[k+j]=0;rows.sl[k+j]=0;rows.sm[k+j]=0;
    }
  }
}
function compare(a,b){
  for(let i=0;i<N;i++){
    const row=a[i];
    if(!Object.is(row[0].sign,b.s[i])||
       !Object.is(row[0].layer,b.l[i])||
       !Object.is(row[0].mag,b.m[i])||
       row[18]!==b.ts[i])
      throw Error('Balance or timestamp mismatch in row '+i);
    for(let j=1;j<=5;j++){
      const k=i*5+j-1;
      if(!Object.is(row[j].sign,b.ss[k])||
         !Object.is(row[j].layer,b.sl[k])||
         !Object.is(row[j].mag,b.sm[k]))
        throw Error('Stat mismatch row '+i+' slot '+j);
    }
  }
}
const a=objectRows(),b=typedRows();
const check=new Set([0,1,17,99,Math.floor(W/3),Math.floor(W/2),W-1]);
let comparisons=0;
for(let i=0;i<W;i++){
  const upper=upperAt(i);
  resetObjects(a,seeds[i],i,upper);
  resetTyped(b,seeds[i],i,upper);
  if(check.has(i)){compare(a,b);comparisons++;}
}
console.log('PASS',JSON.stringify({layers:N,waves:W,
  checkpoints:comparisons,componentExact:true}));

const measures={objects:[],typed:[]};
for(let rep=0;rep<4;rep++){
  for(const name of rep%2?['typed','objects']:['objects','typed']){
    const rows=name==='objects'?objectRows():typedRows();
    const update=name==='objects'?resetObjects:resetTyped;
    const start=performance.now();
    for(let i=0;i<W;i++)update(rows,seeds[i],i,upperAt(i));
    const ms=performance.now()-start;
    measures[name].push(ms);
    console.log(name,'repetition',rep+1,'milliseconds',ms.toFixed(3));
  }
}
function median(values){
  const a=[...values].sort((x,y)=>x-y);
  return (a[1]+a[2])/2;
}
const oldMs=median(measures.objects),typedMs=median(measures.typed);
console.log('SUMMARY',JSON.stringify({
  layers:N,waves:W,
  objectMs:oldMs,typedMs,speedup:oldMs/typedMs,
  scope:'isolated reset writes only, not a full-game acceleration'
}));
