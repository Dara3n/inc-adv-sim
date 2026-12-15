'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {applySplitAutoGlobalCore}=
  require('../kernel/auto-global-reset.js');

class D {
  constructor(input=0) {
    if(input instanceof D){this.sign=input.sign;this.layer=input.layer;this.mag=input.mag;}
    else{const x=Number(input);if(!Number.isFinite(x))throw Error('Nonfinite input');
      this.sign=Math.sign(x);this.layer=0;this.mag=Math.abs(x);}
  }
  get number(){return this.sign*this.mag;}
  plus(x){return new D(this.number+Number(x instanceof D?x.number:x));}
  times(x){return new D(this.number*Number(x instanceof D?x.number:x));}
  dividedBy(x){return new D(this.number/Number(x instanceof D?x.number:x));}
  pow(x){return new D(this.number**Number(x instanceof D?x.number:x));}
  cmp(x){return Math.sign(this.number-Number(x instanceof D?x.number:x));}
  floor(){return new D(Math.floor(this.number));}
  round(){return new D(Math.round(this.number));}
  toJSON(){return String(this.number);}
}
function fixture({log=true,time=false,floor=100,heroes=3,perk6=0,trial2=0}={}){
  const options=[];
  options[8]=log?1:0;
  options[10]=time?0:1;
  return {
    game:{
      floor:new D(99),highestFloor:new D(floor),
      blessedCounter:3,level:new D(100),
      currentExperience:new D(71),experience:new D(81),
      heroAmountMultiplier:new D(333),
      teamTurn:1,unitTurn:4,
      lastTimeStamp:1700000000000,
      heroes:Array.from({length:heroes},(_,i)=>({
        name:'Hero'+i,currentHealth:new D(200+i)
      })),
      combatLog:Array.from({length:17},(_,i)=>'past-'+i),
      trials:trial2?[0,0,trial2]:undefined,
      options,enemies:[{name:'Previous'}]
    },
    columns:{
      Decimal:D,length:2,
      tail:[[perk6],['1']]
    }
  };
}
test('reset exact saved first-floor state including enemies and combat log trimming',()=>{
  const {game,columns}=fixture();
  const runtime={};
  const result=applySplitAutoGlobalCore(game,columns,{runtime});
  assert.equal(result.heroesReset,3);
  assert.equal(game.floor.number,1);
  assert.equal(game.level.number,1);
  assert.equal(game.currentExperience.number,1);
  assert.equal(game.experience.number,1);
  assert.equal(game.blessedCounter,0);
  assert.equal(game.heroAmountMultiplier.number,2);
  assert.equal(game.teamTurn,0);
  assert.equal(game.unitTurn,0);
  assert.equal(game.combatLog.length,17);
  assert.equal(game.combatLog.at(-1),
    'You\'ve respawned at floor <span style="font-weight: 600;">1</span>');
  assert.equal(game.enemies.length,1);
  assert.equal(game.enemies[0].name,'Enemy');
  assert.equal(game.enemies[0].level.number,1);
  assert.equal(game.enemies[0].damage.number,5);
  assert.equal(game.enemies[0].currentHealth.number,20);
  assert.equal(game.enemies[0].maxHealth.number,20);
  assert.equal(runtime.floorPower.number,1);
  assert.equal(runtime.floorAmount.number,1);
  assert.equal(runtime.unitPower.number,1);
  assert.deepEqual(game.trials,[0,0]);
  assert.ok(game.heroes.every(h=>h.currentHealth.number===0));
});
test('disabled combat log persists untouched, even without timestamp',()=>{
  const {game,columns}=fixture({log:false,heroes:0});
  delete game.lastTimeStamp;
  const before=JSON.stringify(game.combatLog);
  applySplitAutoGlobalCore(game,columns);
  assert.equal(JSON.stringify(game.combatLog),before);
  assert.equal(game.enemies.length,1);
});
test('timestamped logging is deterministic from persisted lastTimeStamp',()=>{
  const {game,columns}=fixture({time:true});
  applySplitAutoGlobalCore(game,columns);
  const local=new Date(1700000000000);
  const two=x=>String(x).padStart(2,'0');
  const hhmmss=[local.getHours(),local.getMinutes(),local.getSeconds()]
    .map(two).join(':');
  assert.ok(game.combatLog.at(-1).startsWith(hhmmss+' - '));
});
test('trial-2 enemy generation produces same value and object layout',()=>{
  const {game,columns}=fixture({trial2:4,perk6:1,floor:130});
  applySplitAutoGlobalCore(game,columns);
  const enemy=game.enemies[0];
  const exponent=new D(0.88).pow(new D(4).plus(0).times(
    new D(1.12).pow(0))).times(3).plus(4).dividedBy(7);
  assert.equal(enemy.damage.number,5**exponent.number);
  assert.equal(enemy.currentHealth.number,20**exponent.number);
  assert.equal(game.heroAmountMultiplier.number,(1+13+2)/6);
});
test('unsupported saved state fails closed before mutating fields',()=>{
  const {game,columns}=fixture({floor:0});
  const before=JSON.stringify(game);
  assert.throws(()=>applySplitAutoGlobalCore(game,columns),RangeError);
  assert.equal(JSON.stringify(game),before);
  const other=fixture({time:true});
  delete other.game.lastTimeStamp;
  const previous=JSON.stringify(other.game);
  assert.throws(()=>applySplitAutoGlobalCore(other.game,other.columns),TypeError);
  assert.equal(JSON.stringify(other.game),previous);
});
