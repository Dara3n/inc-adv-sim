'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const script=path.join(__dirname,'../tools/build-buyer-math-kernel.js');
const gameDir=path.join(__dirname,'../incremental-adventures');
const decimalPath=path.join(gameDir,'break_eternity.min.js');
const inv='function getStatUpgradesFromPrestigePoints(_0xa030b2){return _0xa030b2["pow"](statsToPrestigePointsExponent)["floor"]();}';
const cost='function getPrestigePointsFromStatUpgrades(_0x11d179){if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
const original=inv+cost;
function generate(text=original){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-math-kernel-'));
  try{
    fs.writeFileSync(path.join(dir,'gniller-reset-seed-hoist.js'),text);
    const r=spawnSync(process.execPath,[script,dir],{encoding:'utf8',timeout:30000});
    const out=path.join(dir,'gniller-buyer-math-kernel.js');
    return {status:r.status,stderr:r.stderr,stdout:r.stdout,
      source:fs.existsSync(out)?fs.readFileSync(out,'utf8'):null};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function select(source,invFlag,costFlag){
  return source.replace('__BUYER_MATH_INVERSE_ON__',String(invFlag))
    .replace('__BUYER_MATH_COST_ON__',String(costFlag));
}
test('builder specializes both exact function bodies and compiles every mode',()=>{
  const out=generate();
  assert.equal(out.status,0,out.stderr||out.stdout);
  assert.equal(out.source.includes('const _buyerMathInvEnabled='),true);
  assert.equal(out.source.includes('const _buyerMathCostEnabled='),true);
  for(const a of [false,true])for(const b of [false,true])
    assert.doesNotThrow(()=>new Function(select(out.source,a,b)));
});
test('builder rejects altered formulas, including changed exponent expression',()=>{
  const changed=generate(original.replace('statsToPrestigePointsExponent','new Decimal(0.5)'));
  assert.notEqual(changed.status,0);
  assert.equal(changed.source,null);
  const other=generate(original.replace('prestigePointsToStatsExponent','new Decimal(2)'));
  assert.notEqual(other.status,0);
});
test('all math modes match original Decimal components',
  {skip:!fs.existsSync(decimalPath)&&'requires local break_eternity.min.js'},()=>{
  const Decimal=require(decimalPath);
  const built=generate();
  assert.equal(built.status,0,built.stderr);
  function evaluator(source){
    return new Function('Decimal',
      'const statsToPrestigePointsExponent=new Decimal(0.4);'+
      'const prestigePointsToStatsExponent=new Decimal(2.5);'+
      'const a0_0x4dab4d=new Decimal(0);'+source+
      'return {inverse:getStatUpgradesFromPrestigePoints,'+
      'cost:getPrestigePointsFromStatUpgrades};')(Decimal);
  }
  const reference=evaluator(original);
  const candidates=[];
  for(const a of [false,true])for(const b of [false,true])
    candidates.push(evaluator(select(built.source,a,b)));
  const values=[new Decimal(0),new Decimal(1),new Decimal(100),
    new Decimal('1e100'),new Decimal('1e-10'),
    ...[1,15,16,16.0001,18,40,100,500,1e5].map(x=>
      Decimal.fromComponents(1,2,x)),
    ...[10,17,100].map(x=>Decimal.fromComponents(1,1,x))];
  const same=(a,b)=>Object.is(a.sign,b.sign)&&
    Object.is(a.layer,b.layer)&&Object.is(a.mag,b.mag);
  for(const value of values){
    for(const mode of candidates){
      assert.ok(same(mode.inverse(value),reference.inverse(value)),
        'inverse mismatch for '+String(value));
      assert.ok(same(mode.cost(value),reference.cost(value)),
        'cost mismatch for '+String(value));
    }
  }
});
