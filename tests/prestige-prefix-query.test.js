'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const tool=path.resolve(__dirname,'../tools/prestige-prefix-query.js');
const getter=[
  'function getAvailablePrestigePoints(_0x13a460=![]){',
  'var _0x542c87=[];',
  '_0x542c87[0x0]=0;',
  'const _skipUIcalc=typeof a0_0x4acd01["prestige"]!=="undefined";',
  'for(let _0x4001b8=0x1;_0x4001b8<Number["MAX_SAFE_INTEGER"];_0x4001b8++){',
  '  if(_0x4001b8>7)break;',
  '  prestigePointsFromPreviousLayer=_0x542c87[_0x4001b8-0x1]||0;',
  '  prestigePointsFromCurrentLayer=prestigePointsFromPreviousLayer+_0x4001b8;',
  '  availablePrestigePointsForLayer=prestigePointsFromCurrentLayer;',
  '  _0x542c87[_0x4001b8]=availablePrestigePointsForLayer;',
  '}',
  'if(_skipUIcalc){if(!_0x13a460)getAvailableAscensionPoints();}',
  'else{if(!_0x13a460)getAvailableAscensionPoints();}',
  'return _0x542c87;',
  '}'
].join('');
const source=getter+
  'function prestige(_0x387fe8){var _0x15e216=getAvailablePrestigePoints()[_0x387fe8];return _0x15e216;}'+
  'function a0_0x2e6ede(_0x45b7a4){var _0x3c33cb=getAvailablePrestigePoints()[_0x45b7a4];return _0x3c33cb;}'+
  'function afterFunction(){}';
function build(input=source){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-prefix-test-'));
  try{
    fs.writeFileSync(path.join(dir,'gniller-reset-seed-hoist.js'),input);
    const run=spawnSync(process.execPath,[tool,dir],{encoding:'utf8'});
    const out=path.join(dir,'gniller-prestige-prefix-query.js');
    return {status:run.status,stderr:run.stderr,stdout:run.stdout,
      code:fs.existsSync(out)?fs.readFileSync(out,'utf8'):null};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function execute(js){
  const init='var a0_0x4acd01={prestige:Array.from({length:7},()=>[])};'+
    'var asc=0;function getAvailableAscensionPoints(){asc++;return [];}' +
    'var prestigePointsFromPreviousLayer=0;'+
    'var prestigePointsFromCurrentLayer=0;'+
    'var availablePrestigePointsForLayer=0;';
  const end=[
    'const got=[];',
    'for(const idx of [0,1,2,3,6,7,8,19])got.push([',
    '  prestige(idx),a0_0x2e6ede(idx),getAvailablePrestigePoints()[idx]]);',
    'return {got,asc};'
  ].join('');
  return new Function(init+js+end)();
}
test('prefix queries preserve requested index and ascension side effects',()=>{
  const output=build();
  assert.equal(output.status,0,output.stderr||output.stdout);
  assert.doesNotThrow(()=>new Function(output.code));
  assert.deepEqual(execute(output.code),execute(source));
});
test('default full getter is not prefix-limited',()=>{
  const output=build();
  assert.equal(output.status,0,output.stderr);
  const f=new Function('var a0_0x4acd01={prestige:[[],[],[]]};'+
    'function getAvailableAscensionPoints(){};'+output.code+
    'return getAvailablePrestigePoints();');
  assert.equal(f().length,8);
});
test('guard rejects changes to getter/side-effect expression',()=>{
  const modified=build(source.replaceAll('getAvailableAscensionPoints();','getAvailableAscensionPoints(123);'));
  assert.notEqual(modified.status,0);
  assert.equal(modified.code,null);
});
test('guard rejects future-layer reads that invalidate prefix reasoning',()=>{
  const changed=build(source.replace(
    '_0x542c87[_0x4001b8-0x1]',
    '_0x542c87[_0x4001b8+1]'));
  assert.notEqual(changed.status,0);
  assert.equal(changed.code,null);
});
test('guard rejects external consumers of getter scratch globals',()=>{
  const modified=build(source+'function illicit(){return prestigePointsFromCurrentLayer;}');
  assert.notEqual(modified.status,0);
  assert.equal(modified.code,null);
});
