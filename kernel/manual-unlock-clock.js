'use strict';

/**
 * Saved + runtime bookkeeping executed when manual prestige unlocks a
 * NEW layer (after row/options initialization, before row[18] timestamp).
 *
 * Exact source operations:
 *   a0_0x42cec0(0,2,4,9,26);
 *   const delta = a0_0xb6dc4d();
 *   tickClock += delta;
 *   tickCounter -= delta;
 *   lastAutoUnlockTime = tickClock;
 *
 * "i" is the original game's shared temporary global. At i===23,
 * a0_0x42cec0 clears i rather than writing one stats slot. Keeping
 * it in runtime (NOT the persisted save) is required for exactness.
 */
function prepareManualUnlockClock(game,Decimal) {
  if(!game||typeof Decimal!=='function'||
     typeof game.tickClock!=='number'||
     typeof game.tickCounter!=='number'||
     (game.stats!==undefined&&!Array.isArray(game.stats)))
    throw new TypeError('Expected manual unlock tick/stats');
  const perk11=game.perks?.[11]!=null&&game.perks[11]==1;
  if(perk11&&(!game.perkPoints||typeof game.perkPoints.cmp!=='function'))
    throw new TypeError('Perk 11 requires Decimal perkPoints');

  const zero=new Decimal(0);
  let delta=2000;
  if(perk11){
    if(game.perkPoints.cmp(new Decimal('1.75e9'))>0){
      delta=500;
    }else{
      const amount=Math.floor(new Decimal('4200')
        .times(game.perkPoints.pow(new Decimal('-0.1')))
        .floor().toNumber());
      delta=amount>500?amount:500;
    }
  }
  return function apply(runtime){
    if(!runtime||typeof runtime!=='object'||
       !Number.isInteger(runtime.globalI))
      throw new TypeError('Expected manual unlock runtime.globalI');
    const before=game.tickClock;
    if(game.stats===undefined)game.stats=[];
    game.stats[0]=before;
    for(const index of [2,4,9,26]){
      if(runtime.globalI===23)runtime.globalI=0;
      else game.stats[index]=zero;
    }
    game.tickClock+=delta;
    game.tickCounter-=delta;
    game.lastAutoUnlockTime=game.tickClock;
    return {clockBefore:before,delta,
      clockAfter:game.tickClock,globalI:runtime.globalI};
  };
}

function applyManualUnlockClock(game,Decimal,runtime) {
  return prepareManualUnlockClock(game,Decimal)(runtime);
}

module.exports={applyManualUnlockClock,prepareManualUnlockClock};
