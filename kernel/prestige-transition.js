'use strict';
const {computeAvailablePrestigePoints,canSplitAutoPrestige}=
  require('./prestige-rewards.js');
const {applySplitAutoGlobalCore}=require('./auto-global-reset.js');
const {applyManualUnlockClock}=require('./manual-unlock-clock.js');

/**
 * Exact numerical Prestige-substate slice of a split-auto Prestige.
 *
 * The original game also resets combat/experience, invokes side-effect
 * helpers, handles Ascension and updates off-prestige fields. This
 * function DOES NOT claim to implement that entire game transition.
 * Within the Prestige rows, though, it independently calculates the
 * reward, checks eligibility, applies the upper addition, and resets
 * lower layers. It neither requests a reward nor a decision from the
 * original game.
 */
function attemptSplitAutoPrestige(columns,upper,context) {
  if(!columns||!context||!Number.isInteger(upper)||
     upper<0||upper>=columns.length)
    throw new RangeError('Expected existing upper Prestige layer');
  if(typeof context.upperFlagDefined!=='boolean')
    throw new TypeError('upperFlagDefined must preserve original undefined semantics');
  const rewards=computeAvailablePrestigePoints(columns,context);
  const applied=canSplitAutoPrestige(
    rewards,upper,context.level,context.options,columns.Decimal);
  if(!applied)
    return {applied:false,upper,reward:null,
      availableRewards:rewards.length};
  const reward=rewards[upper];
  const components={sign:reward.sign,layer:reward.layer,mag:reward.mag};
  if(context.gameState!==undefined){
    if(!context.gameState||context.gameState.tickClock!==context.now)
      throw new TypeError('gameState.tickClock must match reward clock');
    // Original a0_0x2e6ede invokes respawn/hero reset before granting
    // the upper reward, so recompute heroAmountMultiplier from the
    // PRE-reward Prestige rows. This optional object owns all other
    // persisted fields; the numeric columns remain authoritative.
    applySplitAutoGlobalCore(context.gameState,columns,{
      runtime:context.runtime??null
    });
  }
  columns.awardUpper(upper,components,context.now,'auto');
  const reset=upper>0?
    columns.resetLower(upper,'auto',{
      upperFlagDefined:context.upperFlagDefined
    }):null;
  return {applied:true,upper,reward:components,
    availableRewards:rewards.length,
    lowerRowsReset:reset?.lowerRows||0,
    transfers:reset?.transfers||false};
}

/**
 * Independent numeric new-layer creation from computed available rewards.
 * Does NOT model the manual Prestige function's hero/experience resets,
 * gameplay cache refreshes, passive time accounting, or recursive buyer.
 */
function attemptManualNewLayer(columns,context) {
  if(!columns||!context||typeof context!=='object')
    throw new TypeError('Manual unlock requires context');
  // When complete saved state is supplied, resolve the four original
  // a0_0x340403(0..3) flags independently from the persisted perks.
  const gamePerks=context.gameState?.perks;
  const derived=[0,1,2,3].map(i=>gamePerks?.[i]!=null&&gamePerks[i]==1);
  const perks=context.perks===undefined&&context.gameState!==undefined?
    derived:context.perks;
  if(!Array.isArray(perks)||perks.length<4||
     perks.slice(0,4).some(v=>typeof v!=='boolean'))
    throw new TypeError('Manual unlock requires four resolved perk flags or saved gameState');
  if(context.gameState!==undefined&&
     perks.slice(0,4).some((value,i)=>value!==derived[i]))
    throw new TypeError('Resolved manual perk flags disagree with saved gameState');
  const upper=columns.length;
  const rewards=computeAvailablePrestigePoints(columns,context);
  if(rewards[upper]===undefined)
    return {created:false,upper,availableRewards:rewards.length};
  if(context.gameState!==undefined){
    if(context.options!==context.gameState.options)
      throw new TypeError('Manual unlock options must alias saved gameState options');
    if(!context.gameState||context.gameState.tickClock!==context.now||
       !context.runtime||
       !Number.isInteger(context.runtime.globalI))
      throw new TypeError('Manual unlock requires matching tickClock and runtime.globalI');
  }
  // This is the manual Prestige "typeof prestige[upper]===undefined"
  // branch. The trial/perk lookup is resolved by the caller, but the
  // option-row creation and all Prestige slots are original semantics.
  let options=context.options;
  if(upper>0 && options===undefined){
    options=[];
    context.options=options;
    if(context.gameState!==undefined)
      context.gameState.options=options;
  }
  const value=rewards[upper];
  const reward={sign:value.sign,layer:value.layer,mag:value.mag};
  const created=columns.appendNewLayer(reward,perks,{
    now:context.now,options:upper>0?options:null
  });
  let bookkeeping=null;
  if(context.gameState!==undefined){
    bookkeeping=applyManualUnlockClock(context.gameState,
      columns.Decimal,context.runtime);
    // The original writes row[18] AFTER advancing tickClock.
    columns.tail[upper][18-6]=context.gameState.tickClock;
  }
  return {...created,reward,availableRewards:rewards.length,
    ...(bookkeeping?{bookkeeping}:{})};
}

module.exports={attemptSplitAutoPrestige,attemptManualNewLayer};
