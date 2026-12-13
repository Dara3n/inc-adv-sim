'use strict';

/**
 * Independent, headless calculation of available Prestige Points.
 *
 * Inputs are a compact PrestigeColumns state plus the numeric game
 * modifiers. No minified-game function is called. The original Decimal
 * backend is retained deliberately to preserve operation ordering and
 * rounding while separating the transition algorithm from browser code.
 *
 * This models the NUMERIC return value of getAvailablePrestigePoints(),
 * not its incidental UI/armory/trial initialization side effects.
 */
function computeAvailablePrestigePoints(columns, context) {
  if (!columns || typeof columns.decimal !== 'function' ||
      !Number.isInteger(columns.length) || !context ||
      !('level' in context))
    throw new TypeError('Expected compact Prestige state and level');
  const Decimal=columns.Decimal;
  const zero=new Decimal(0);
  const one=new Decimal(1);
  const ascent=context.ascension;
  if (ascent !== undefined && !Array.isArray(ascent))
    throw new TypeError('Ascension metadata must be an array or undefined');

  const level=context.level instanceof Decimal
    ?new Decimal(context.level)
    :new Decimal(context.level);
  const trials=context.trials;
  const trial5=Array.isArray(trials)&&trials[5]!=null ? trials[5] : 0;
  // The armory bonus 17 is already resolved by the caller. Unlike the
  // original lookup, this pure kernel must not initialize save options.
  if(typeof context.armory17!=='boolean')
    throw new TypeError('Require resolved armory17 boolean');
  const statSlots=context.armory17?1:5;

  let discount=0,base=new Decimal(0.8),ascensionExponent=0;
  if(ascent!==undefined){
    for(let i=0;i<ascent.length;i++){
      if(ascent[i]?.[7]==1)discount++;
    }
    let baseCount=0;
    for(let i=0;i<ascent.length;i++){
      if(ascent[i]?.[8]==1)baseCount++;
    }
    if(baseCount>0)
      base=base.pow(new Decimal(0.97).pow(baseCount));
    for(let i=2;i<ascent.length;i++){
      if(ascent[i]?.[10]==1)ascensionExponent++;
    }
  }

  const growthExponent=new Decimal(1.25).pow(ascensionExponent);
  let rebateExponent=new Decimal(0.125);
  if(trial5>0){
    // Same expression tree and Decimal call order as a0_0x39b1fd(5).
    const trialFactor=new Decimal(trial5).plus(0).times(
      new Decimal(1.12).pow(ascensionExponent));
    rebateExponent=rebateExponent.pow(new Decimal(0.95).pow(trialFactor));
  }

  const statCost=stat=>{
    if(stat.cmp(zero)<=0)return zero;
    return stat.pow(new Decimal(2.5)).floor();
  };
  // Avoid a hidden native-game call and preserve the original positive
  // balance test, individual stat checks, and sequential Decimal.plus.
  function rowPoints(row,onlyPositiveBalance){
    let points=zero;
    const balance=columns.decimal(row,0);
    if(!onlyPositiveBalance || balance.cmp(zero)>0)
      points=points.plus(balance);
    for(let stat=1;stat<=statSlots;stat++){
      const owned=columns.decimal(row,stat);
      if(owned.cmp(zero)>0)
        points=points.plus(statCost(owned));
    }
    return points;
  }

  let progress=level.cmp(100)<=0 ? level :
    level.dividedBy(context.gdbgDefined?new Decimal(10):new Decimal(100))
      .pow(1.45).times(100).floor();

  let current=zero;
  if(columns.length>0)
    current=rowPoints(0,true);
  if(progress.cmp(100)>0){
    progress=progress.dividedBy(100)
      .times(current.plus(1).pow(rebateExponent))
      .pow(0.8).times(100).floor();
    if(progress.cmp(10000)>0){
      progress=progress.minus(10000)
        .times(new Decimal(0.9).pow(
          progress.log10().minus(4)))
        .plus(10000).floor();
    }
  }

  const available=[progress.dividedBy(100).floor()];
  // The game computes these progress variables for UI. Their values do
  // not affect the numeric result array; in particular we do not call
  // getAvailableAscensionPoints or mutate any UI state.
  function remainder(x,divisor){
    return x.minus(x.dividedBy(new Decimal(divisor))
      .floor().times(divisor));
  }
  let progressRemainder=remainder(progress,100);
  let nextPoint=progress.dividedBy(100).plus(1).floor();
  let nextLayer=1;

  const layerScale=i=>{
    if(ascent===undefined)return new Decimal(i);
    const out=new Decimal(i).minus(discount);
    return out.cmp(one)<0?one:out;
  };
  const now=context.now;
  if(typeof now!=='number')
    throw new TypeError('Require original numeric prestige clock (now)');

  // Important: "owned" means a row is present, not that its balance
  // is nonzero. Owned layers remain in the returned array.
  for(let i=1;i<Number.MAX_SAFE_INTEGER;i++){
    if(context.maxLayerScansForTests!==undefined &&
       i>context.maxLayerScansForTests)
      throw Error('PRESTIGE_TEST_LAYER_SCAN_LIMIT');
    let previous=available[i-1];
    if(previous.cmp(50)<0 && i-1>=columns.length)break;

    if(i-1<columns.length){
      previous=previous.plus(columns.decimal(i-1,0));
      for(let j=1;j<=statSlots;j++){
        const stat=columns.decimal(i-1,j);
        if(stat.cmp(zero)>0)
          previous=previous.plus(statCost(stat));
      }
      current=zero;
      if(i<columns.length)
        current=rowPoints(i,true);
    }
    const scale=layerScale(i);
    const denominator=scale.pow(new Decimal(2))
      .pow(growthExponent);
    let pointProgress=previous.dividedBy(denominator).floor();
    if(i<columns.length && now-columns.tail[i][18-6]<1)
      pointProgress=zero;

    if(pointProgress.cmp(100)>=1){
      let factor=base.pow(layerScale(i).sqrt());
      if(factor.cmp(0.8)>0)factor=new Decimal(0.8);
      factor=factor.pow(growthExponent);
      pointProgress=pointProgress.dividedBy(100)
        .times(current.plus(1).pow(rebateExponent))
        .pow(factor).times(100).floor();
      if(pointProgress.dividedBy(100).cmp(current)>0){
        pointProgress=pointProgress.dividedBy(100)
          .minus(current).sqrt().plus(current).times(100).floor();
      }
    }
    if(pointProgress.cmp(50)>=0){
      progressRemainder=remainder(pointProgress,100);
      nextPoint=pointProgress.dividedBy(100).plus(1).floor();
      nextLayer=i+1;
    }

    const gain=pointProgress.dividedBy(100).floor();
    if(gain.cmp(zero)>0 || i<columns.length){
      available[i]=gain;
    }else{
      break;
    }
  }
  return available;
}

/**
 * Read-only gate from the real split auto-prestige function.
 * The reward must be strictly positive; a level > 1 OR the
 * option at index 1 being == 1 is also required.
 */
function canSplitAutoPrestige(rewards,layer,level,options,Decimal) {
  if(!Array.isArray(rewards)||!Number.isInteger(layer)||layer<0 ||
      typeof Decimal!=='function')
    throw new TypeError('Invalid split-auto eligibility input');
  const reward=rewards[layer];
  if(reward===undefined)return false;
  const enoughLevel=new Decimal(level).cmp(new Decimal(1))>0;
  const optionEnabled=Array.isArray(options) &&
    options[1]!==undefined && options[1]==1;
  return (enoughLevel||optionEnabled)&&reward.cmp(new Decimal(0))>0;
}

module.exports={computeAvailablePrestigePoints,canSplitAutoPrestige};
