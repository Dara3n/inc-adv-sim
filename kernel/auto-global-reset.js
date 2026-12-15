'use strict';

/**
 * Headless, saved-state subset of the original split-auto Prestige reset.
 *
 * The original flow is:
 *   a0_0x2eac57(Decimal(1))    [respawn floor, log, turns, enemies]
 *   level/currentExperience/experience = Decimal(1)
 *   a0_0x245104()              [heroAmountMultiplier]
 *   each hero.currentHealth = Decimal(0)
 *
 * This module implements the persisted values written by those calls,
 * including deterministic first-floor enemies, without calling the
 * original game engine. Other callbacks after the Prestige rows change
 * (UI, cache invalidation, later combat refresh) are not included. A separate source-level differential checks this
 * precise saved-state subset against the unmodified game functions.
 */
function applySplitAutoGlobalCore(state,columns,{runtime=null,renderedFloor='1',logTime}={}) {
  if(!state||!columns||!Array.isArray(state.heroes)||
     !Array.isArray(state.combatLog)||!state.highestFloor||
     typeof state.highestFloor.dividedBy!=='function')
    throw new TypeError('Expected saved hero, floor and combat-log state');
  if(state.options?.[8]!=0 && state.options?.[10]==0 &&
     !Number.isFinite(logTime??state.lastTimeStamp))
    throw new TypeError('Timestamped combat log requires lastTimeStamp');
  for(const hero of state.heroes){
    if(!hero||typeof hero!=='object')
      throw new TypeError('Invalid hero state');
  }
  if(runtime!==null&&(!runtime||typeof runtime!=='object'))
    throw new TypeError('Expected mutable transient combat state');
  const Decimal=columns.Decimal;
  const one=new Decimal(1),zero=new Decimal(0);
  if(state.highestFloor.cmp(one)<0)
    throw new RangeError('Unsupported first-floor respawn where highestFloor < 1');

  // a0_0x2eac57(Decimal(1)) respawn path: this writes to a saved
  // combat log. The original renderNumber(Decimal(1)) is exactly "1".
  state.floor=new Decimal(one);
  state.blessedCounter=0;
  if(state.options?.[8]!=0){
    let message='You\x27ve respawned at floor '+
      '<span style="font-weight: 600;">'+renderedFloor+'</span>';
    if(state.options?.[10]==0){
      // The game's headless vm.Date() defaults to the input save's
      // lastTimeStamp. getHours/getMinutes/getSeconds use the process
      // timezone, just as the original library does.
      const clock=new Date(logTime??state.lastTimeStamp);
      const two=n=>String(n).padStart(2,'0');
      message=two(clock.getHours())+':'+two(clock.getMinutes())+':'+
        two(clock.getSeconds())+' - '+message;
    }
    if(state.combatLog.length>=15)state.combatLog.shift();
    state.combatLog.push(message);
  }

  // a0_0x2eac57() continues AFTER the respawn-specific if/else.
  // Because floor was just set to 1, the floorAmount condition
  // short-circuits to one: no RNG and no Armory 16 lookup occurs.
  state.teamTurn=0;
  state.unitTurn=0;
  const floorPower=one.pow(new Decimal(1.06).pow(one)).floor();
  const floorAmount=one.round();
  const unitPower=floorPower.dividedBy(floorAmount)
    .times(one).floor();
  // These globals are NOT persisted in the save, but later combat
  // ticks read them. Preserve them in a separate runtime object when
  // a complete engine state is supplied, never inside saved game data.
  if(runtime!==null){
    runtime.floorPower=floorPower;
    runtime.floorAmount=floorAmount;
    runtime.unitPower=unitPower;
  }
  const enemy={name:'Enemy',level:new Decimal(unitPower)};

  // The actual a0_0x1fc040 constructor asks for trial 2 and can
  // initialize trials[0..1] as an observable save side effect.
  if(state.trials===undefined)
    state.trials=[0,0];
  const trial2=state.trials?.[2]==null?0:state.trials[2];
  if(trial2>0){
    let ascentBonus=0;
    for(let i=2;i<(state.ascension?.length||0);i++){
      if(state.ascension[i]?.[10]==1)
        ascentBonus++;
    }
    const factor=new Decimal(0.88)
      .pow(new Decimal(trial2).plus(0).times(
        new Decimal(1.12).pow(ascentBonus)))
      .times(3).plus(4).dividedBy(7);
    enemy.damage=enemy.level.times(new Decimal(5)).pow(factor);
    enemy.currentHealth=enemy.level.times(new Decimal(20)).pow(factor);
    enemy.maxHealth=enemy.level.times(new Decimal(20)).pow(factor);
  }else{
    enemy.damage=enemy.level.times(new Decimal(5));
    enemy.currentHealth=enemy.level.times(new Decimal(20));
    enemy.maxHealth=enemy.level.times(new Decimal(20));
  }
  state.enemies=[enemy];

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
