'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const script=path.join(__dirname,'../tools/cache-buyer-stat-costs.js');
const cost='function getPrestigePointsFromStatUpgrades(_0x11d179){'+
  'if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;'+
  'return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
const buyer='function a0_0x1ee8cf(_0x5c25a4,_0x33e758){'+
  'const _hoistOldCost=getPrestigePointsFromStatUpgrades('+
  'a0_0x4acd01["prestige"][_0x5c25a4][_0x33e758]);'+
  'const _hoistNewCost=_hoistOldCost;return _hoistOldCost;}';
const source=cost+buyer+'function a0_0xafter(){}';
function withFixture(f){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-buyer-cost-test-'));
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.join(dir,'gniller-buyer-stat-cache.js');
  try{fs.writeFileSync(input,source);return f({dir,input,output});}
  finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function compile(code){
  const setup=[
    'class Decimal{',
    'constructor(n){this.mag=n instanceof Decimal?n.mag:n;',
    'this.sign=Math.sign(this.mag);this.layer=0;}',
    'cmp(o){return Math.sign(this.mag-o.mag);}',
    'pow(o){return new Decimal(Math.pow(this.mag,o.mag));}',
    'floor(){return new Decimal(Math.floor(this.mag));}',
    '}',
    'var a0_0x4dab4d=new Decimal(0);',
    'var prestigePointsToStatsExponent=new Decimal(2.5);',
    'var a0_0x4acd01={prestige:[[new Decimal(0),new Decimal(3)]]};',
    'a0_0x4acd01.prestige[0][1].layer=1;'
  ].join('\n');
  const suffix=[
    'const originalPrice=getPrestigePointsFromStatUpgrades;',
    'let costCalls=0;',
    'getPrestigePointsFromStatUpgrades=function(...args){',
    'costCalls++;return originalPrice(...args);};',
    'const values=[];',
    'const read=()=>values.push(a0_0x1ee8cf(0,1).mag);',
    'read();read();',
    'a0_0x4acd01.prestige[0][1].mag=4;read();read();',
    'prestigePointsToStatsExponent=new Decimal(3);read();',
    'a0_0x4dab4d=new Decimal(0.5);read();',
    'a0_0x4acd01.prestige[0]=[new Decimal(0),new Decimal(4)];read();',
    'const saved=JSON.stringify(a0_0x4acd01);',
    'return {values,costCalls,saved,',
    'counters:typeof _buyerStatCostCounters==="undefined"?',
    'null:{..._buyerStatCostCounters}};'
  ].join('\n');
  return new Function(setup+code+suffix)();
}
test('cross-call cost cache matches original and detects in-place and global changes',()=>{
  withFixture(({dir,output})=>{
    const run=spawnSync(process.execPath,[script,dir],{encoding:'utf8'});
    assert.equal(run.status,0,run.stderr||run.stdout);
    const candidate=fs.readFileSync(output,'utf8');
    const original=compile(source),optimized=compile(candidate);
    assert.deepEqual(optimized.values,original.values);
    assert.equal(optimized.saved,original.saved);
    assert.equal(optimized.counters.calls,7);
    assert.ok(optimized.counters.hits>=2);
    assert.equal(optimized.counters.misses,4);
    assert.equal(optimized.counters.cheap,1);
    assert.ok(optimized.costCalls<original.costCalls);
  });
});
test('modified price function is rejected',()=>{
  withFixture(({dir,input,output})=>{
    fs.writeFileSync(input,source.replace('prestigePointsToStatsExponent','new Decimal(3)'));
    const r=spawnSync(process.execPath,[script,dir],{encoding:'utf8'});
    assert.notEqual(r.status,0);
    assert.equal(fs.existsSync(output),false);
  });
});
test('modified buyer call site is rejected',()=>{
  withFixture(({dir,input,output})=>{
    fs.writeFileSync(input,source.replace(
      'a0_0x4acd01["prestige"][_0x5c25a4][_0x33e758]',
      'a0_0x4acd01["prestige"][_0x5c25a4][1]'));
    const r=spawnSync(process.execPath,[script,dir],{encoding:'utf8'});
    assert.notEqual(r.status,0);
    assert.equal(fs.existsSync(output),false);
  });
});
