'use strict';

/**
 * Headless, saved-state subset of the original split-auto Prestige reset.
 *
 * The original flow is:
 *   a0_0x2eac57(Decimal(1))    [respawn floor, log, blessed counter]
 *   level/currentExperience/experience = Decimal(1)
 *   a0_0x245104()              [heroAmountMultiplier]
 *   each hero.currentHealth = Decimal(0)
 *
 * This module implements the persisted values written by those calls,
 * without calling the original game engine. Other callbacks after the
 * Prestige rows change (UI, cache invalidation, combat refresh) are not
 * yet included. A separate source-level differential checks this
 * precise saved-state subset against the unmodified game functions.
 */
function applySplitAutoGlobalCore(state,columns) {
  if(!state||!columns||!Array.isArray(state.heroes)||
     !Array.isArray(state.combatLog)||!state.highestFloor||
     typeof state.highestFloor.dividedBy!=='function')
    throw new TypeError('Expected saved hero, floor and combat-log state');
  if(state.options?.[8]!=0 && state.options?.[10]==0 &&
     !Number.isFinite(state.lastTimeStamp))
    throw new TypeError('Timestamped combat log requires lastTimeStamp');
  for(const hero of state.heroes){
    if(!hero||typeof hero!=='object')
      throw new TypeError('Invalid hero state');
  }
  const Decimal=columns.Decimal;
  const one=new Decimal(1),zero=new Decimal(0);

  // a0_0x2eac57(Decimal(1)) respawn path: this writes to a saved
  // combat log. The original renderNumber(Decimal(1)) is exactly "1".
  state.floor=new Decimal(one);
  state.blessedCounter=0;
  if(state.options?.[8]!=0){
    let message='You\x27ve respawned at floor '+
      '<span style="font-weight: 600;">1</span>';
    if(state.options?.[10]==0){
      // The game's headless vm.Date() defaults to the input save's
      // lastTimeStamp. getHours/getMinutes/getSeconds use the process
      // timezone, just as the original library does.
      const clock=new Date(state.lastTimeStamp);
      const two=n=>String(n).padStart(2,'0');
      message=two(clock.getHours())+':'+two(clock.getMinutes())+':'+
        two(clock.getSeconds())+' - '+message;
    }
    if(state.combatLog.length>=15)state.combatLog.shift();
    state.combatLog.push(message);
  }

  state.level=one;
  state.currentExperience=one;
  state.experience=one;

  // Direct port of a0_0x245104; evaluated BEFORE the upper reward
  // and lower-row resets. Owned perks live in metadata slot 6.
  let heroCount=one.plus(state.highestFloor.dividedBy(10).floor());
  for(let i=0;i<columns.length;i++){
    if(columns.tail[i][6-6]==1)
      heroCount=heroCount.plus(1);
  }
  if(heroCount.cmp(6)>0)
    state.heroAmountMultiplier=heroCount.dividedBy(6);
  else
    state.heroAmountMultiplier=one;

  for(const hero of state.heroes)
    hero.currentHealth=zero;
  return {respawned:true,heroesReset:state.heroes.length,
    heroAmountMultiplier:state.heroAmountMultiplier};
}
module.exports={applySplitAutoGlobalCore};
