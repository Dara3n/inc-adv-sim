'use strict';
const fs=require('node:fs'),path=require('node:path');
const test=require('node:test');
const assert=require('node:assert/strict');
const lib=path.join(__dirname,'../incremental-adventures/break_eternity.min.js');
const {PrestigeColumns,checkResetSlice,checkUpperRewardSlice}=
  require('../kernel/prestige-columns.js');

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
