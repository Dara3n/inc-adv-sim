'use strict';
const {computeAvailablePrestigePoints,canSplitAutoPrestige}=
  require('./prestige-rewards.js');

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

module.exports={attemptSplitAutoPrestige};
