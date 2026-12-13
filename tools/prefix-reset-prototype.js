#!/usr/bin/env node
'use strict';
const {performance}=require('node:perf_hooks');
const N=Number(process.env.LAYERS||128),W=Number(process.env.WAVES||10000);
const touchCounts=(process.env.TOUCHES||'1,8,32,64').split(',').map(Number);
if(!Number.isInteger(N)||N<2||N>10000||!Number.isInteger(W)||W<1||W>100000||
   touchCounts.some(x=>!Number.isInteger(x)||x<0||x>N))
  throw Error('Invalid LAYERS, WAVES or TOUCHES');

function eager(){
  return {
    balance:new Float64Array(N),stat:new Float64Array(N),time:new Float64Array(N),
    reset(k,seed,t){
      for(let i=0;i<k;i++){this.balance[i]=seed;this.stat[i]=0;this.time[i]=t;}
    },
    touch(i){this.balance[i]+=1;this.stat[i]+=1;},
    get(i){return [this.balance[i],this.stat[i],this.time[i]];}
  };
}
function lazy(){
  const size=4*N+4;
  const version=new Float64Array(size),seeds=new Float64Array(size),
    times=new Float64Array(size);
  const applied=new Float64Array(N),checked=new Float64Array(N),
    balance=new Float64Array(N),stat=new Float64Array(N),time=new Float64Array(N);
  let epoch=0;
  // Canonical segment tree cover of prefix [0,k). A newer tag supersedes
  // older tags on ancestors or descendants; there is no eager propagation.
  function put(node,l,r,k,seed,t){
    if(r<=k){version[node]=epoch;seeds[node]=seed;times[node]=t;return;}
    if(k<=l)return;
    const mid=(l+r)>>1;
    if(l<mid)put(node*2,l,mid,k,seed,t);
    if(k>mid)put(node*2+1,mid,r,k,seed,t);
  }
  function read(i){
    if(checked[i]===epoch)return;
    let node=1,l=0,r=N,best=0,bs=0,bt=0;
    while(true){
      if(version[node]>best){
        best=version[node];bs=seeds[node];bt=times[node];
      }
      if(r-l===1)break;
      const mid=(l+r)>>1;
      if(i<mid){node*=2;r=mid;}
      else {node=node*2+1;l=mid;}
    }
    if(best>applied[i]){
      balance[i]=bs;stat[i]=0;time[i]=bt;applied[i]=best;
    }
    checked[i]=epoch;
  }
  return {
    reset(k,seed,t){epoch++;put(1,0,N,k,seed,t);},
    touch(i){read(i);balance[i]+=1;stat[i]+=1;},
    get(i){read(i);return [balance[i],stat[i],time[i]];}
  };
}
function wave(state,t,touches){
  const k=1+(t*37)%(N-1),seed=1000+(t*11)%991;
  state.reset(k,seed,t+1);
  for(let j=0;j<touches;j++){
    const i=(k-1-(j*5)%k+k)%k;
    state.touch(i);
  }
}
function median(list){
  const a=[...list].sort((a,b)=>a-b);
  return(a[1]+a[2])/2;
}
for(const touches of touchCounts){
  const a=eager(),b=lazy();
  const checkpoints=new Set([0,1,7,30,99,Math.floor(W/2),W-1]);
  let verified=0;
  for(let t=0;t<W;t++){
    wave(a,t,touches);wave(b,t,touches);
    if(checkpoints.has(t)){
      for(let i=0;i<N;i++){
        const x=a.get(i),y=b.get(i);
        if(x.some((v,j)=>!Object.is(v,y[j])))
          throw Error('MISMATCH touches='+touches+' wave='+t+' layer='+i+
            ' eager='+x+' lazy='+y);
      }
      verified++;
    }
  }
  console.log('PASS',JSON.stringify({layers:N,waves:W,
    touchesPerWave:touches,checkpoints:verified,componentsExact:true}));
  const timings={eager:[],lazy:[]};
  for(let rep=0;rep<4;rep++){
    for(const type of rep%2?['lazy','eager']:['eager','lazy']){
      const state=type==='eager'?eager():lazy();
      const start=performance.now();
      for(let t=0;t<W;t++)wave(state,t,touches);
      timings[type].push(performance.now()-start);
    }
  }
  const eagerMs=median(timings.eager),lazyMs=median(timings.lazy);
  console.log('SUMMARY',JSON.stringify({
    layers:N,waves:W,touchesPerWave:touches,eagerMs,lazyMs,
    lazySpeedup:eagerMs/lazyMs,componentEquivalent:true,
    scope:'synthetic numeric prefix reset/touch microkernel, not Decimal or full game'
  }));
}
