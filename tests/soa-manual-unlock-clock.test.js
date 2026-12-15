'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {applyManualUnlockClock}=
  require('../kernel/manual-unlock-clock.js');

class D {
  constructor(input=0) {
    const n=input instanceof D?input.number:Number(input);
    if(!Number.isFinite(n))throw Error('Nonfinite test input');
    this.sign=Math.sign(n);this.layer=0;this.mag=Math.abs(n);
  }
  get number(){return this.sign*this.mag;}
  cmp(x){return Math.sign(this.number-(x instanceof D?x.number:Number(x)));}
  times(x){return new D(this.number*(x instanceof D?x.number:Number(x)));}
  pow(x){return new D(this.number**(x instanceof D?x.number:Number(x)));}
  floor(){return new D(Math.floor(this.number));}
  toNumber(){return this.number;}
  toJSON(){return String(this.number);}
}
function fixture({perk11=0,perkPoints=1000,globalI=0}={}){
  const perks=Array(15).fill(0);
  perks[11]=perk11;
  return {
    game:{perks,perkPoints:new D(perkPoints),
      tickClock:100000,tickCounter:6500,stats:Array(27).fill(73),
      lastAutoUnlockTime:3},
    runtime:{globalI}
  };
}
test('missing perk 11 adds exactly 2000, resets five stats',()=>{
  const {game,runtime}=fixture();
  const result=applyManualUnlockClock(game,D,runtime);
  assert.equal(result.delta,2000);
  assert.equal(game.tickClock,102000);
  assert.equal(game.tickCounter,4500);
  assert.equal(game.lastAutoUnlockTime,102000);
  assert.equal(game.stats[0],100000);
  for(const key of [2,4,9,26])assert.equal(game.stats[key].number,0);
});
test('with perk 11, high perkPoints clamps time advance to 500',()=>{
  const {game,runtime}=fixture({perk11:'1',perkPoints:1e11});
  const result=applyManualUnlockClock(game,D,runtime);
  assert.equal(result.delta,500);
  assert.equal(game.lastAutoUnlockTime,100500);
});
test('global i==23 skips the first stat reset and is itself reset to zero',()=>{
  const {game,runtime}=fixture({globalI:23});
  const result=applyManualUnlockClock(game,D,runtime);
  assert.equal(result.globalI,0);
  assert.equal(game.stats[0],100000);
  assert.equal(game.stats[2],73);
  for(const key of [4,9,26])assert.equal(game.stats[key].number,0);
});
test('malformed clocks and perkPoints fail before writes',()=>{
  const {game,runtime}=fixture({perk11:1});
  delete game.perkPoints;
  const before=JSON.stringify(game);
  assert.throws(()=>applyManualUnlockClock(game,D,runtime),TypeError);
  assert.equal(JSON.stringify(game),before);
  const a=fixture();
  a.game.tickClock='100000';
  assert.throws(()=>applyManualUnlockClock(a.game,D,a.runtime),TypeError);
});
