'use strict';
const fs=require('node:fs'),path=require('node:path');
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const lib=path.join(__dirname,'../incremental-adventures/break_eternity.min.js');
const game=path.join(__dirname,'../incremental-adventures/gniller-literals.js');
const {PrestigeColumns,checkResetSlice,checkUpperRewardSlice}=
  require('../kernel/prestige-columns.js');
const {optimizeDecimalConstruction,optimizeDecimalComparison,optimizeDecimalComponents,
  optimizeDecimalPower,cacheAscensionAgeFactors,reuseHundredth}=
  require('../simulator/headless-optimizations.js');

function loadDecimal(source){
  const context=vm.createContext({});
  context.self=context;
  vm.runInContext(source,context);
  return context.Decimal;
}

test('scalar Decimal shortcuts preserve components and comparison results',
  {skip:!fs.existsSync(lib)&&'requires original public Decimal source'},
  ()=>{
    const source=fs.readFileSync(lib,'utf8');
    const original=loadDecimal(source);
    const constructed=loadDecimal(optimizeDecimalConstruction(source));
    const compared=loadDecimal(optimizeDecimalComparison(source));
    const components=loadDecimal(optimizeDecimalComponents(source));
    const inputs=[undefined,-Infinity,-9e15,-1,-0,0,Number.MIN_VALUE,1-Number.EPSILON,
      1,1+Number.EPSILON,1e6,1e6+1,9e15-1,9e15,Infinity,NaN,'1e-100','ee20'];
    const parts=value=>[value.sign,value.layer,value.mag];
    for(const input of inputs){
      assert.deepEqual(parts(new constructed(input)),parts(new original(input)));
    }
    const needles=[...inputs,0.5,50,12345.625];
    for(const sign of [-1,0,1]){
      for(const layer of [0,1,2,3]){
        for(const magnitude of [-9e15,-9e15+1,-16,-15.99,-1,-0,0,1e-16,1/9e15,0.5,1,
          15.99,16,30,9e15-1,9e15,NaN,Infinity]){
          const a=original.fromComponents(sign,layer,magnitude);
          const b=compared.fromComponents(sign,layer,magnitude);
          assert.deepEqual(parts(components.fromComponents(sign,layer,magnitude)),parts(a));
          for(const input of needles)assert.ok(Object.is(b.cmp(input),a.cmp(input)));
          assert.ok(Object.is(b.cmp(new compared(50)),a.cmp(new original(50))));
        }
      }
    }
  });

test('Decimal power shortcut preserves exact components at layer and overflow boundaries',
  {skip:!fs.existsSync(lib)&&'requires original public Decimal source'},
  ()=>{
    const source=fs.readFileSync(lib,'utf8');
    const original=loadDecimal(source);
    const optimized=loadDecimal(optimizeDecimalPower(source));
    const parts=value=>[value.sign,value.layer,value.mag];
    const compare=(sign,layer,magnitude,exponent)=>{
      const a=original.fromComponents(sign,layer,magnitude);
      const b=optimized.fromComponents(sign,layer,magnitude);
      assert.deepEqual(parts(b.pow(exponent)),parts(a.pow(exponent)));
      assert.deepEqual(parts(b.pow(new optimized(exponent))),parts(a.pow(new original(exponent))));
    };
    for(const sign of [-1,0,1]){
      for(const layer of [0,1,2,3]){
        for(const magnitude of [-16,0,0.5,1,2,Math.log10(9e15),16,34.5,309,9e15-1,9e15,Infinity]){
          for(const exponent of [-2,0,0.019999999999999997,0.02,0.1,1,2.5,8,
            8*(1+Number.EPSILON),Infinity,NaN,'2.5'])compare(sign,layer,magnitude,exponent);
        }
      }
    }
    for(const exponent of [0.02,0.1,0.33,1.01,2.5,8]){
      const overflow=Math.log10(Number.MAX_VALUE)/exponent;
      for(const offset of [-1e-10,0,1e-10])compare(1,1,overflow+offset,exponent);
      const layerPromotion=9e15/exponent;
      for(const offset of [-2,0,2])compare(1,1,layerPromotion+offset,exponent);
    }
    const a=original.fromComponents(1,2,30),b=optimized.fromComponents(1,2,30);
    assert.equal(a.pow(1),a);
    assert.equal(b.pow(1),b);
  });

test('cached Ascension age factors follow live ages and preserve the ordered Decimal product',
  {skip:(!fs.existsSync(lib)||!fs.existsSync(game))&&'requires the predecoded public game and Decimal source'},
  ()=>{
    const Decimal=loadDecimal(fs.readFileSync(lib,'utf8'));
    const source=fs.readFileSync(game,'utf8');
    const start=source.indexOf('function a0_0x1343ac(');
    const end=source.indexOf('}function ',start)+1;
    assert.ok(start>=0&&end>start);
    const original=source.slice(start,end)+'function afterAgeFactor(){}';
    const cached=cacheAscensionAgeFactors(original);
    const hour=3600000, inputs={clock:0,limit:0};
    const state={ascension:[]};
    const run=body=>{
      const context=vm.createContext({Decimal,a0_0x4acd01:state,a0_0x140ab5:new Decimal(1),
        a0_0x2dc894:new Decimal(0.35),a0_0x47e4e1:new Decimal(0.035),
        a0_0x15467f:()=>inputs.limit,a0_0x3cfa97:()=>inputs.clock});
      vm.runInContext(body,context);
      return context.a0_0x1343ac;
    };
    const reference=run(original), candidate=run(cached);
    const parts=value=>[value.sign,value.layer,value.mag];
    const compare=(layers)=>{
      for(const layer of layers)assert.deepEqual(parts(candidate(layer)),parts(reference(layer)));
    };
    compare([0,5]);
    inputs.clock=2*hour;
    state.ascension=Array.from({length:260},(_,i)=>Array(9).fill(0).concat(hour+i%3-1));
    inputs.limit=258;
    compare([0,1,2,254,255,256,259]);
    compare([0,1,2,254,255,256,259]);
    state.ascension[5][9]+=2*hour;
    state.ascension[254][9]-=hour;
    compare([0,3,253,254,256]);
    inputs.clock+=1;
    inputs.limit=6;
    compare([0,1,2,6,254]);
  });

test('cached Decimal reciprocal for division by 100 retains exact components',
  {skip:!fs.existsSync(lib)&&'requires original public Decimal source'},
  ()=>{
    const source=fs.readFileSync(lib,'utf8');
    const original=loadDecimal(source), cached=loadDecimal(reuseHundredth(source));
    const parts=value=>[value.sign,value.layer,value.mag];
    for(const sign of [-1,0,1]){
      for(const layer of [0,1,2,3]){
        for(const magnitude of [-Infinity,-16,0,1/9e15,0.5,99.99999999999999,100,16,9e15-1,Infinity,NaN]){
          const a=original.fromComponents(sign,layer,magnitude),b=cached.fromComponents(sign,layer,magnitude);
          for(const divisor of [0,100,100,100.1,1000])
            assert.deepEqual(parts(b.dividedBy(divisor)),parts(a.dividedBy(divisor)));
        }
      }
    }
  });

// This test runs on public pinned game artifacts in CI. It deliberately
// skips in generic source-only CI: neither the game nor the user's save
// is tracked in this repository.
test('real break_eternity: 1000 exact compact reset/reward differentials',
  {skip:!fs.existsSync(lib)&&'requires original public Decimal source'},
  ()=>{
    const Decimal=require(lib);
    let seed=0x5c52db37;
    const random=()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    };
    const pool=[
      new Decimal(0),new Decimal(1),new Decimal(2),new Decimal(3),
      new Decimal(0.9999999999),new Decimal(1e-14),
      new Decimal('1e50'),new Decimal('1e1000'),
      Decimal.fromComponents(1,2,2),Decimal.fromComponents(1,2,100),
      Decimal.fromComponents(1,3,3),Decimal.fromComponents(1,4,9),
      new Decimal('1e-100'),
      new Decimal(23.125),new Decimal(100.00001)
    ];
    const choose=()=>new Decimal(pool[Math.floor(random()*pool.length)]);
    const collect=rows=>({
      rows:JSON.parse(JSON.stringify(rows)),
      components:rows.map(row=>Array.from({length:6},(_,j)=>{
        const d=row[j];
        return {sign:d.sign,layer:d.layer,mag:d.mag};
      }))
    });
    let checked=0;
    for(let i=0;i<1000;i++){
      const n=2+Math.floor(random()*45);
      const upper=1+Math.floor(random()*(n-1));
      const manual=i%2===0;
      const mode=manual?'manual':'auto';
      const flag=i%5===0?undefined:i%5===1?0:i%5===2?1:i%5===3?2:'1';
      const rows=Array.from({length:n},(_,k)=>{
        const row=Array(19).fill(0);
        for(let slot=0;slot<=5;slot++)row[slot]=choose();
        row[16]=flag;row[18]=i*100+k;
        row[7]=Math.floor(random()*100);
        return row;
      });
      const before=collect(rows);
      before.upperFlagDefined=typeof rows[upper][16]!=='undefined';
      const target=rows.map(row=>[...row]);
      const zero=new Decimal(0);
      const transfers=manual?flag==1:flag!==undefined;
      const timestamp=rows[upper][18];
      for(let k=0;k<upper;k++){
        if(transfers){
          let balance=target[upper][0];
          for(let slot=1;slot<=5;slot++){
            const st=target[upper][slot];
            balance=balance.plus(
              st.cmp(zero)<=0?zero:st.pow(new Decimal(2.5)).floor());
          }
          target[k][0]=new Decimal(balance);
        }else target[k][0]=zero;
        for(let slot=1;slot<=5;slot++)target[k][slot]=zero;
        target[k][18]=timestamp;
      }
      const record={mode,upper,before,after:collect(target)};
      const reset=checkResetSlice(record,Decimal);
      assert.equal(reset.ok,true,JSON.stringify({
        operation:'reset',i,reason:reset.reason,row:reset.row,slot:reset.slot
      }));
      checked++;

      const reward=choose();
      const gain=rows.map(row=>[...row]);
      const beforeReward=collect(gain);
      gain[upper][0]=gain[upper][0].plus(reward);
      gain[upper][18]=i+123456;
      const rewardRecord={
        mode:manual?'manualExisting':'auto',
        upper,reward:{sign:reward.sign,layer:reward.layer,mag:reward.mag},
        timestamp:gain[upper][18],before:beforeReward,after:collect(gain)
      };
      const result=checkUpperRewardSlice(rewardRecord,Decimal);
      assert.equal(result.ok,true,JSON.stringify({
        operation:'reward',i,reason:result.reason,row:result.row,slot:result.slot
      }));
      checked++;
    }
    assert.equal(checked,2000);
  });
