#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {performance}=require('node:perf_hooks');
function assert(condition,msg){if(!condition)throw Error(msg);}

// Passive subsystem ONLY: no purchases, combat, resets, floor changes, or stats.
// The in-place loop traverses from the highest layer down to the lowest.
function step(xs,m,add,mul){
  for(let i=xs.length-2;i>=0;i--)xs[i]=add(xs[i],mul(m,xs[i+1]));
}
function sequential(xs,m,n,add,mul){
  const out=xs.slice();for(let i=0;i<n;i++)step(out,m,add,mul);return out;
}
// Closed form for n repeated descending updates:
// q_i(n) = SUM_j binomial(n+j-1,j) * m^j * q_(i+j)(0).
function block(xs,m,n,ops){
  const {zero,one,add,mul,fromInt}=ops;
  const len=xs.length,out=new Array(len);
  for(let i=0;i<len;i++){
    let coeff=1n,power=one,sum=zero;
    for(let j=0;j<len-i;j++){
      sum=add(sum,mul(mul(fromInt(coeff),power),xs[i+j]));
      coeff=coeff*BigInt(n+j)/BigInt(j+1);
      power=mul(power,m);
    }
    out[i]=sum;
  }
  return out;
}
function intTests(){
  const ops={zero:0n,one:1n,add:(x,y)=>x+y,mul:(x,y)=>x*y,fromInt:n=>n};
  let assertions=0;
  for(const len of [1,2,3,4,8,16,30])
    for(const n of [0,1,2,3,5,8,16,31,128])
      for(const m of [0n,1n,2n,3n,11n]){
        const xs=Array.from({length:len},(_,i)=>BigInt(1+(i*i+3*i)%101));
        const a=sequential(xs,m,n,ops.add,ops.mul);
        const b=block(xs,m,n,ops);
        assert(a.every((v,i)=>v===b[i]),
          'BIGINT MISMATCH len='+len+' n='+n+' m='+m);
        assertions++;
      }
  return assertions;
}
function readDecimal(directory){
  const context=vm.createContext({});
  context.self=context;
  vm.runInContext(fs.readFileSync(path.join(directory,'break_eternity.min.js'),'utf8'),
    context,{filename:'break_eternity.min.js',timeout:5000});
  assert(context.Decimal,'Decimal not exported');
  return context.Decimal;
}
function decimalTests(D){
  const ops={zero:new D(0),one:new D(1),add:(a,b)=>a.plus(b),
    mul:(a,b)=>a.times(b),fromInt:n=>new D(n.toString())};
  let identical=0,different=0,comparisons=0;
  const examples=[];
  for(const len of [4,8,16])for(const n of [2,4,8,16,64])
    for(const m of [1,2,5]){
      const xs=Array.from({length:len},(_,i)=>i%4===0
        ?new D('1e100'):i%4===1
        ?new D('1234567890.12345'):i%4===2
        ?new D('1e-30'):new D('1e40'));
      const multiplier=new D(m);
      const a=sequential(xs,multiplier,n,ops.add,ops.mul);
      const b=block(xs,multiplier,n,ops);
      for(let i=0;i<len;i++){
        comparisons++;
        if(Object.is(a[i].sign,b[i].sign)&&
           Object.is(a[i].layer,b[i].layer)&&
           Object.is(a[i].mag,b[i].mag))identical++;
        else{
          different++;
          if(examples.length<5)examples.push({
            len,n,m,layer:i,sequential:String(a[i]),batch:String(b[i]),
            seqParts:[a[i].sign,a[i].layer,a[i].mag],
            batchParts:[b[i].sign,b[i].layer,b[i].mag]
          });
        }
      }
    }
  return {identical,different,comparisons,examples};
}
function perf(D){
  const ops={zero:new D(0),one:new D(1),add:(a,b)=>a.plus(b),
    mul:(a,b)=>a.times(b),fromInt:n=>new D(n.toString())};
  const len=64,mult=new D(1.25),repeats=3;
  const xs=Array.from({length:len},(_,i)=>new D(Math.pow(10,(i%8)+2)));
  const outcomes=[];
  for(const n of [2,8,32,128,512]){
    const timings=[];
    for(let i=0;i<repeats;i++){
      let start=performance.now();
      const a=sequential(xs,mult,n,ops.add,ops.mul);
      const tseq=performance.now()-start;
      start=performance.now();
      const b=block(xs,mult,n,ops);
      const tblock=performance.now()-start;
      assert(a.length===b.length,'invalid size');
      timings.push([tseq,tblock]);
    }
    outcomes.push({n,sequenceMs:timings.map(a=>a[0]),
      blockMs:timings.map(a=>a[1])});
  }
  return outcomes;
}
function main(){
  const integerOnly=process.argv.includes('--integer-only');
  const benchmark=process.argv.includes('--bench');
  const directory=path.resolve(process.argv.filter((x,i)=>i>=2&&!x.startsWith('--'))[0]||
    'incremental-adventures');
  const assertions=intTests();
  console.log('INTEGER_CHECKS',JSON.stringify({assertions,status:'PASS'}));
  if(integerOnly)return;
  const D=readDecimal(directory);
  console.log('DECIMAL_COMPARISON',JSON.stringify(decimalTests(D)));
  if(benchmark)console.log('PERFORMANCE',JSON.stringify(perf(D)));
  console.log('SCOPE','Passive propagation only: no automatic purchases, floors, resets, timestamps, combat or statistics.');
}
main();
