'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const script=path.resolve(__dirname,'../tools/component-prestige-cache-keys.js');
const denominator=[
  'var _denomCache={key:null,values:[]};',
  'function getCachedPrestigeDenominator(layer,hoistPow){',
  "const key=String(a0_0x4f0515)+':'+String(a0_0x1ffbfd);",
  'if(_denomCache.key!==key){_denomCache.key=key;_denomCache.values=[];}',
  'let out=_denomCache.values[layer];',
  'if(out===undefined){out=[layer,hoistPow];_denomCache.values[layer]=out;}',
  'return out;',
  '}'
].join('');
const scale=[
  'var _prestigeScaleCache={key:null,values:[]};',
  'function getCachedPrestigeScale(layer,base,hoistPow){',
  "const key=String(a0_0x4f0515)+':'+String(a0_0xf14d60)+':'+String(a0_0x1ffbfd);",
  'if(_prestigeScaleCache.key!==key){_prestigeScaleCache.key=key;_prestigeScaleCache.values=[];}',
  'let out=_prestigeScaleCache.values[layer];',
  'if(out===undefined){out=[layer,base,hoistPow];_prestigeScaleCache.values[layer]=out;}',
  'return out;',
  '}'
].join('');
const original=denominator+scale;
function generate(input=original){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-component-keys-'));
  try{
    fs.writeFileSync(path.join(dir,'gniller-reset-seed-hoist.js'),input);
    const result=spawnSync(process.execPath,[script,dir],{encoding:'utf8'});
    const output=path.join(dir,'gniller-component-cache-keys.js');
    const diagnostic=path.join(dir,'gniller-component-cache-keys-profile.js');
    const primitive=path.join(dir,'gniller-primitive-cache-keys.js');
    const primitiveDiagnostic=path.join(dir,'gniller-primitive-cache-keys-profile.js');
    return {status:result.status,stderr:result.stderr,stdout:result.stdout,
      output:fs.existsSync(output)?fs.readFileSync(output,'utf8'):null,
      diagnostic:fs.existsSync(diagnostic)?fs.readFileSync(diagnostic,'utf8'):null,
      primitive:fs.existsSync(primitive)?fs.readFileSync(primitive,'utf8'):null,
      primitiveDiagnostic:fs.existsSync(primitiveDiagnostic)?fs.readFileSync(primitiveDiagnostic,'utf8'):null};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function run(code){
  const setup=[
    'let toStrings=0;',
    'class Decimal{',
    'constructor(n){this.sign=1;this.layer=0;this.mag=n;}',
    'toString(){toStrings++;return String(this.mag);}',
    '}',
    'var a0_0x4f0515=new Decimal(2);',
    'var a0_0xf14d60=new Decimal(3);',
    'var a0_0x1ffbfd=new Decimal(4);'
  ].join('');
  const steps=[
    'const output=[];',
    'function query(){',
    '  output.push(JSON.stringify({',
    '    denominator:getCachedPrestigeDenominator(7,11),',
    '    scale:getCachedPrestigeScale(7,13,17),',
    '    denomKey:_denomCache.key,scaleKey:_prestigeScaleCache.key',
    '  }));',
    '}',
    'query();for(let i=0;i<20;i++)query();',
    'a0_0x4f0515.mag=9;query();',
    'a0_0xf14d60.mag=8;query();',
    'a0_0x1ffbfd.mag=7;query();',
    'a0_0x4f0515=new Decimal(9);query();',
    'a0_0x4f0515=-0;query();',
    'a0_0x4f0515=0;query();',
    'a0_0x4f0515={toString(){return "special";}};query();query();',
    'a0_0x4f0515=11;a0_0xf14d60=12;a0_0x1ffbfd=13;',
    'for(let i=0;i<20;i++)query();',
    'return {output,toStrings,keys:[_denomCache.key,_prestigeScaleCache.key],',
    '  counters:typeof _componentKeyCounters!=="undefined"?_componentKeyCounters:',
    '    typeof _primitiveKeyCounters!=="undefined"?_primitiveKeyCounters:null};'
  ].join('');
  return new Function(setup+code+steps)();
}
test('component cache keys preserve values, invalidation and original keys',()=>{
  const generated=generate();
  assert.equal(generated.status,0,generated.stderr||generated.stdout);
  assert.doesNotThrow(()=>new Function(generated.output));
  const baseline=run(original),candidate=run(generated.output);
  assert.deepEqual(candidate.output,baseline.output);
  assert.deepEqual(candidate.keys,baseline.keys);
  assert.doesNotThrow(()=>new Function(generated.primitive));
  const primitive=run(generated.primitive);
  assert.deepEqual(primitive.output,baseline.output);
  assert.deepEqual(primitive.keys,baseline.keys);
  assert.ok(candidate.toStrings<baseline.toStrings/3,
    'expected fewer Decimal-to-string calls, got '+candidate.toStrings+
    ' vs '+baseline.toStrings);
  const diagnostics=run(generated.diagnostic);
  assert.deepEqual(diagnostics.output,baseline.output);
  assert.ok(diagnostics.counters.denominator.fast>=20);
  assert.ok(diagnostics.counters.scale.fast>=20);
  assert.ok(diagnostics.counters.denominator.fallback>=3);
  assert.ok(diagnostics.counters.scale.fallback>=4);
  const primitiveDiag=run(generated.primitiveDiagnostic);
  assert.deepEqual(primitiveDiag.output,baseline.output);
  assert.ok(primitiveDiag.counters.denominator.fast>=19);
  assert.ok(primitiveDiag.counters.scale.fast>=19);
  assert.ok(primitiveDiag.counters.denominator.fallback>=20);
  assert.ok(primitiveDiag.counters.scale.fallback>=20);
});
test('generator fails closed on unknown source formulas',()=>{
  const bad=generate(original.replace(
    "String(a0_0x4f0515)+':'+String(a0_0x1ffbfd)",
    "String(a0_0x4f0515)+' / '+String(a0_0x1ffbfd)"));
  assert.notEqual(bad.status,0);
  assert.equal(bad.output,null);
  assert.equal(bad.diagnostic,null);
  assert.equal(bad.primitive,null);
  assert.equal(bad.primitiveDiagnostic,null);
});
test('generator fails closed when cache invalidation semantics change',()=>{
  const bad=generate(original.replace(
    '_prestigeScaleCache.values=[];',
    '_prestigeScaleCache.values=new Map();'));
  assert.notEqual(bad.status,0);
  assert.equal(bad.output,null);
  assert.equal(bad.diagnostic,null);
  assert.equal(bad.primitive,null);
  assert.equal(bad.primitiveDiagnostic,null);
});
