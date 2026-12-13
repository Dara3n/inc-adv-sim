'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const tool=path.resolve(__dirname,'../tools/share-reset-seeds.js');
function makeRoutine(name,upper,lower){
  let fn='function '+name+'('+upper+'){let _prestigeResetSeed;'+
    'for(let '+lower+'=0x0;'+lower+'<'+upper+';'+lower+'++){'+
    'if(_prestigeResetSeed===undefined){'+
    'let _seed=a0_0x4acd01["prestige"]['+upper+'][0x0];';
  for(let k=1;k<=5;k++)fn+='_seed=_seed["plus"](getPrestigePointsFromStatUpgrades(' +
    'a0_0x4acd01["prestige"]['+upper+']['+k+']));';
  fn+='_prestigeResetSeed=_seed;}';
  fn+='a0_0x4acd01["prestige"]['+lower+'][0x0]=new Decimal(_prestigeResetSeed);';
  return fn+'}}';
}
const original=makeRoutine('prestige','_0x387fe8','_0x3f438f')+
  makeRoutine('a0_0x2e6ede','_0x45b7a4','_0x5910d0')+'function finalFunction(){}';
function generate(source=original){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-shared-reset-'));
  try{
    fs.writeFileSync(path.join(dir,'gniller-reset-seed-hoist.js'),source);
    const r=spawnSync(process.execPath,[tool,dir],{encoding:'utf8'});
    const fast=path.join(dir,'gniller-reset-seed-shared.js');
    const guard=path.join(dir,'gniller-reset-seed-shared-guard.js');
    return {status:r.status,stderr:r.stderr,stdout:r.stdout,
      fast:fs.existsSync(fast)?fs.readFileSync(fast,'utf8'):null,
      guard:fs.existsSync(guard)?fs.readFileSync(guard,'utf8'):null};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function run(code,mutate,zeroBonus=false){
  const prefix=[
    'class Decimal{constructor(v){this.mag=v instanceof Decimal?v.mag:v;',
    'this.sign=Math.sign(this.mag);this.layer=0;}',
    'plus(v){if(v.mag===0)return this;return new Decimal(this.mag+v.mag);}}',
    'function getPrestigePointsFromStatUpgrades(v){return v;}',
    'var a0_0x4acd01={prestige:Array.from({length:5},(_,i)=>',
    '[new Decimal(10+i),...Array.from({length:5},(_,k)=>new Decimal(k+i+1))])};'
  ].join('\n');
  const suffix=[
    'const states=[];',
    zeroBonus?'for(let k=1;k<=5;k++)a0_0x4acd01.prestige[4][k]=new Decimal(0);':'',
    'function snapshot(){states.push(JSON.stringify(a0_0x4acd01));}',
    'prestige(4);snapshot();',
    'a0_0x4acd01.prestige[4][0]=new Decimal(51);',
    'a0_0x2e6ede(4);snapshot();',
    'const shared=Object.is(a0_0x4acd01.prestige[0][0],a0_0x4acd01.prestige[1][0]);',
    'const upperShared=Object.is(a0_0x4acd01.prestige[0][0],a0_0x4acd01.prestige[4][0]);',
    mutate?'a0_0x4acd01.prestige[0][0].mag=999;':'',
    'return {states,shared,upperShared,counters:typeof _sharedResetSeedGuardCounters=== "undefined"?',
    'null:{..._sharedResetSeedGuardCounters}};'
  ].join('\n');
  return new Function(prefix+code+suffix)();
}
test('shared values match exact serialized original through multiple resets',()=>{
  const candidate=generate();
  assert.equal(candidate.status,0,candidate.stderr||candidate.stdout);
  assert.equal(candidate.fast.includes('_sharedResetSeedGuard'),false);
  assert.doesNotThrow(()=>new Function(candidate.fast));
  assert.doesNotThrow(()=>new Function(candidate.guard));
  const baseline=run(original,false),fast=run(candidate.fast,false),
    guard=run(candidate.guard,false);
  assert.deepEqual(fast.states,baseline.states);
  assert.deepEqual(guard.states,baseline.states);
  assert.equal(baseline.shared,false);
  assert.equal(fast.shared,true);
  assert.equal(guard.shared,true);
  assert.equal(guard.counters.copiesReplaced,8);
  assert.equal(guard.counters.uniqueSharedSeeds,2);
});
test('sharing never aliases a zero-bonus upper row',()=>{
  const generated=generate();
  const originalResult=run(original,false,true);
  const fast=run(generated.fast,false,true);
  const guard=run(generated.guard,false,true);
  assert.deepEqual(fast.states,originalResult.states);
  assert.deepEqual(guard.states,originalResult.states);
  assert.equal(fast.shared,true);
  assert.equal(guard.shared,true);
  assert.equal(fast.upperShared,false);
  assert.equal(guard.upperShared,false);
});
test('guard throws on in-place Decimal mutation instead of silently diverging',()=>{
  const source=generate();
  assert.throws(()=>run(source.guard,true),/SHARED_SEED_MUTATION set mag/);
});
test('unexpected source structure is rejected without creating variants',()=>{
  const changed=generate(original.replace(
    'new Decimal(_prestigeResetSeed)','new Decimal(_prestigeResetSeed).plus(0)'));
  assert.notEqual(changed.status,0);
  assert.equal(changed.fast,null);
  assert.equal(changed.guard,null);
});
