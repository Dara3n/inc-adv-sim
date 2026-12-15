'use strict';
const {computeAvailablePrestigePoints,canSplitAutoPrestige}=
  require('./prestige-rewards.js');
const {applySplitAutoGlobalCore}=require('./auto-global-reset.js');
const {prepareManualUnlockClock}=require('./manual-unlock-clock.js');
const {PrestigeColumns,writeLiveLowerReset}=require('./prestige-columns.js');

function matchesReferenceReward(value,reference){
  return reference===undefined||['sign','layer','mag'].every(key=>Object.is(value[key],reference[key]));
}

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
    rewards,upper,context.level,context.options,columns.Decimal)&&
    matchesReferenceReward(rewards[upper],context.referenceReward);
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
      runtime:context.runtime??null,renderedFloor:context.renderedFloor,logTime:context.logTime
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

function resolveManualUnlockPerks(gameState,flags) {
  const gamePerks=gameState?.perks;
  const derived=[0,1,2,3].map(i=>gamePerks?.[i]!=null&&gamePerks[i]==1);
  const perks=flags===undefined&&gameState!==undefined?derived:flags;
  if(!Array.isArray(perks)||perks.length<4||
     perks.slice(0,4).some(v=>typeof v!=='boolean'))
    throw new TypeError('Manual unlock requires four resolved perk flags or saved gameState');
  if(gameState!==undefined&&
     perks.slice(0,4).some((value,i)=>value!==derived[i]))
    throw new TypeError('Resolved manual perk flags disagree with saved gameState');
  return perks;
}

function appendManualLayer(columns,reward,perks,context,finishClock) {
  const upper=columns.length;
  let options=context.options;
  if(upper>0&&options===undefined){
    options=[];
    context.options=options;
    if(context.gameState!==undefined)context.gameState.options=options;
  }
  const created=columns.appendNewLayer(reward,perks,{
    now:context.now,options:upper>0?options:null
  });
  if(!finishClock)return created;
  const bookkeeping=finishClock(context.runtime);
  columns.tail[upper][18-6]=bookkeeping.clockAfter;
  return {...created,bookkeeping};
}

/** Create a manual layer from the available reward and optional saved clock. */
function attemptManualNewLayer(columns,context) {
  if(!columns||!context||typeof context!=='object')
    throw new TypeError('Manual unlock requires context');
  const perks=resolveManualUnlockPerks(context.gameState,context.perks);
  const upper=columns.length;
  const rewards=computeAvailablePrestigePoints(columns,context);
  if(rewards[upper]===undefined)
    return {created:false,upper,availableRewards:rewards.length};
  let finishClock=null;
  if(context.gameState!==undefined){
    if(!context.gameState||context.gameState.tickClock!==context.now||
       !context.runtime||typeof context.runtime!=='object'||
       !Number.isInteger(context.runtime.globalI))
      throw new TypeError('Manual unlock requires matching tickClock and runtime.globalI');
    if(context.options!==context.gameState.options)
      throw new TypeError('Manual unlock options must alias saved gameState options');
    finishClock=prepareManualUnlockClock(context.gameState,columns.Decimal);
  }
  const value=rewards[upper];
  const reward={sign:value.sign,layer:value.layer,mag:value.mag};
  return {...appendManualLayer(columns,reward,perks,context,finishClock),
    reward,availableRewards:rewards.length};
}

/**
 * Apply the headless manual Prestige effects through the lower-row resets.
 * The caller handles action checks and post-transition callbacks. A supplied
 * referenceReward verifies the live caller's reward before any mutation.
 */
function attemptManualPrestigeCore(columns,upper,context) {
  const gameState=context?.gameState;
  const runtime=context?.runtime;
  if(!columns||!Number.isInteger(upper)||upper<0||upper>columns.length)
    throw new RangeError('Expected an existing or next manual Prestige layer');
  if(!gameState||!runtime||typeof runtime!=='object')
    throw new TypeError('Manual Prestige requires saved and transient state');

  const now=gameState.tickClock;
  const options=gameState.options;
  const rewards=computeAvailablePrestigePoints(columns,{
    ...context,now,level:gameState.level,
    trials:gameState.trials,ascension:gameState.ascension
  });
  const value=rewards[upper];
  const availableRewards=rewards.length;
  if(value===undefined)return {applied:false,upper,availableRewards};
  if(!matchesReferenceReward(value,context.referenceReward))
    return {applied:false,upper,availableRewards};

  const created=upper===columns.length;
  if(created&&upper>0&&options!==undefined&&!Array.isArray(options))
    throw new TypeError('Manual Prestige unlock requires saved options array');
  const finishClock=created?prepareManualUnlockClock(gameState,columns.Decimal):null;
  const reward={sign:value.sign,layer:value.layer,mag:value.mag};
  const {heroesReset}=applySplitAutoGlobalCore(gameState,columns,{
    runtime,renderedFloor:context.renderedFloor,logTime:context.logTime
  });
  runtime.globalI=heroesReset;
  if(gameState.prestige===undefined)gameState.prestige=[];

  let layer={created:false};
  if(created){
    layer=appendManualLayer(columns,reward,resolveManualUnlockPerks(gameState),
      {gameState,runtime,now,options},finishClock);
  }else{
    columns.awardUpper(upper,reward,now,'manualExisting');
  }
  const reset=upper>0?columns.resetLower(upper,'manual'):null;
  return {...layer,applied:true,upper,reward,availableRewards,
    lowerRowsReset:reset?.lowerRows??0,transfers:reset?.transfers??false};
}

function tryLivePrestigeCore(mode,upper,gameState,Decimal,zero,reward,runtime,settings,
  readColumns=PrestigeColumns.fromLiveRows){
  const rows=gameState.prestige??[];
  if(!Array.isArray(rows)||!Number.isInteger(upper)||upper<0||upper>rows.length||
     !Array.isArray(gameState.heroes)||!Array.isArray(gameState.combatLog)||
     typeof gameState.tickClock!=='number'||
     typeof gameState.highestFloor?.cmp!=='function'||gameState.highestFloor.cmp(1)<0)return false;
  const isNew=upper===rows.length;
  const options=gameState.options;
  if(isNew){
    if(mode==='auto')return false;
    if(upper>0&&options!==undefined&&(!Array.isArray(options)||
       (options[21]!=null&&!Array.isArray(options[21]))))return false;
    if(typeof gameState.tickCounter!=='number'||
       (gameState.stats!==undefined&&!Array.isArray(gameState.stats))||
       (gameState.perks?.[11]==1&&typeof gameState.perkPoints?.cmp!=='function'))return false;
  }
  const columns=readColumns(rows,Decimal);
  if(!columns)return false;
  const context={
    ...settings,gameState,runtime,referenceReward:reward
  };
  const result=mode==='manual'?attemptManualPrestigeCore(columns,upper,context):
    attemptSplitAutoPrestige(columns,upper,{
      ...context,options,level:gameState.level,now:gameState.tickClock,
      trials:gameState.trials,ascension:gameState.ascension,
      upperFlagDefined:rows[upper][16]!==undefined
    });
  if(!result.applied)return false;
  if(mode==='auto')runtime.globalI=gameState.heroes.length;

  const live=gameState.prestige;
  if(isNew)live[upper]=[reward,zero,zero,zero,zero,zero].concat(columns.tail[upper]);
  else{
    live[upper][0]=columns.decimal(upper,0);
    live[upper][18]=columns.tail[upper][18-6];
  }
  writeLiveLowerReset(columns,upper,live,zero,result.transfers);
  return true;
}

module.exports={attemptSplitAutoPrestige,attemptManualNewLayer,attemptManualPrestigeCore,tryLivePrestigeCore};
