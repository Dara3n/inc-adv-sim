'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const script=path.resolve(__dirname,'../tools/prestige-epoch-cache-keys.js');
const globals=[
  'var a0_0x4f0515=null;',
  'function a0_0x46929f(x){let _0x2e595d=x;a0_0x4f0515=_0x2e595d;}',
  'var a0_0xf14d60=null;',
  'function a0_0x2d40b4(x){let _0x470483=x;a0_0xf14d60=_0x470483;}',
  'var a0_0x1ffbfd=null;',
  'function a0_0x573bbc(x){let _0x1965de=x;a0_0x1ffbfd=_0x1965de;}',
  'function resetA(){a0_0x4f0515=null;a0_0xf14d60=null;a0_0x1ffbfd=null;}',
  'function resetB(){a0_0x4f0515=null;a0_0xf14d60=null;a0_0x1ffbfd=null;}',
  'function resetC(){a0_0x4f0515=null;a0_0xf14d60=null;a0_0x1ffbfd=null;}'
].join('');
const helpers=[
  'var _denomCache={key:null,values:[]};',
  'function getCachedPrestigeDenominator(layer,hoistPow){',
  "const key=String(a0_0x4f0515)+':'+String(a0_0x1ffbfd);",
  'if(_denomCache.key!==key){_denomCache.key=key;_denomCache.values=[];}',
  'let out=_denomCache.values[layer];',
  'if(out===undefined){out=[layer,hoistPow];_denomCache.values[layer]=out;}',
  'return out;}',
  'var _prestigeScaleCache={key:null,values:[]};',
  'function getCachedPrestigeScale(layer,base,hoistPow){',
  "const key=String(a0_0x4f0515)+':'+String(a0_0xf14d60)+':'+String(a0_0x1ffbfd);",
  'if(_prestigeScaleCache.key!==key){_prestigeScaleCache.key=key;_prestigeScaleCache.values=[];}',
  'let out=_prestigeScaleCache.values[layer];',
  'if(out===undefined){out=[layer,base,hoistPow];_prestigeScaleCache.values[layer]=out;}',
  'return out;}'
].join('\n');
const source=globals+'\n'+helpers;
function build(input=source){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-prestige-epoch-'));
  try{
    fs.writeFileSync(path.join(dir,'gniller-reset-seed-hoist.js'),input);
    const run=spawnSync(process.execPath,[script,dir],{encoding:'utf8'});
    const output=path.join(dir,'gniller-prestige-epoch-keys.js');
    const diagnostic=path.join(dir,'gniller-prestige-epoch-keys-profile.js');
    return {status:run.status,stderr:run.stderr,stdout:run.stdout,
      output:fs.existsSync(output)?fs.readFileSync(output,'utf8'):null,
      diagnostic:fs.existsSync(diagnostic)?fs.readFileSync(diagnostic,'utf8'):null};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function execute(code){
  const suffix=[
    'const state=[];',
    'const run=()=>{',
    '  const a=getCachedPrestigeDenominator(4,17);',
    '  const b=getCachedPrestigeScale(4,23,41);',
    '  state.push(JSON.stringify({a,b,denomKey:_denomCache.key,',
    '    scaleKey:_prestigeScaleCache.key}));',
    '};',
    'run();for(let i=0;i<20;i++)run();',
    'a0_0x46929f(3);run();run();',
    'a0_0x2d40b4(5);run();run();',
    'a0_0x573bbc(8);run();run();',
    'a0_0x46929f(3);run();run();', // redundant assignment must preserve old key
    'resetA();run();run();',
    'a0_0x46929f(7);a0_0x2d40b4(4);a0_0x573bbc(9);run();',
    'resetB();run();',
    'resetC();run();',
    'return {state,counters:typeof _prestigeEpochCounters=== "undefined"?',
    'null:_prestigeEpochCounters,',
    'epoch:typeof _prestigeModifierEpoch==="undefined"?null:_prestigeModifierEpoch};'
  ].join('');
  return new Function(code+suffix)();
}
test('epoch-invalidated result caches match original on every read and reset',()=>{
  const generated=build();
  assert.equal(generated.status,0,generated.stderr||generated.stdout);
  assert.doesNotThrow(()=>new Function(generated.output));
  assert.doesNotThrow(()=>new Function(generated.diagnostic));
  const baseline=execute(source);
  const optimized=execute(generated.output);
  const instrumented=execute(generated.diagnostic);
  assert.deepEqual(optimized.state,baseline.state);
  assert.deepEqual(instrumented.state,baseline.state);
  assert.ok(instrumented.epoch>15,'each known assignment must advance epoch');
  assert.ok(instrumented.counters.denominator.reuse>=20);
  assert.ok(instrumented.counters.scale.reuse>=20);
  assert.ok(instrumented.counters.denominator.refresh>=5);
  assert.ok(instrumented.counters.scale.refresh>=5);
});
test('unknown modifier assignment fails closed',()=>{
  const extra=build(source+'function rogue(){a0_0x4f0515=99;}');
  assert.notEqual(extra.status,0);
  assert.equal(extra.output,null);
  assert.equal(extra.diagnostic,null);
});
test('changed modifier formula fails closed',()=>{
  const extra=build(source.replace('a0_0xf14d60=_0x470483;',
    'a0_0xf14d60=_0x470483+1;'));
  assert.notEqual(extra.status,0);
});
test('changed cache-key expression fails closed',()=>{
  const extra=build(source.replace(
    "String(a0_0x4f0515)+':'+String(a0_0x1ffbfd)",
    "String(a0_0x4f0515)+' / '+String(a0_0x1ffbfd)"));
  assert.notEqual(extra.status,0);
});
