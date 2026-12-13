'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const script=path.resolve(__dirname,'../tools/memoize-reset-stat-bundles.js');
const cost='function getPrestigePointsFromStatUpgrades(_0x11d179){'+
  'if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;'+
  'return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
function reset(name,upper,lower){
  let body='function '+name+'('+upper+'){let _prestigeResetSeed;'+
    'for(let '+lower+'=0x0;'+lower+'<'+upper+';'+lower+'++){'+
    'if(_prestigeResetSeed===undefined){'+
    'let _seed=a0_0x4acd01["prestige"]['+upper+'][0x0];';
  for(let k=1;k<=5;k++)body+='_seed=_seed["plus"](getPrestigePointsFromStatUpgrades('+
    'a0_0x4acd01["prestige"]['+upper+']['+k+']));';
  return body+'_prestigeResetSeed=_seed;}'+
    'a0_0x4acd01["prestige"]['+lower+'][0x0]=new Decimal(_prestigeResetSeed);}}';
}
const source=cost+
  reset('prestige','_0x387fe8','_0x3f438f')+
  reset('a0_0x2e6ede','_0x45b7a4','_0x5910d0')+
  'function afterReset(){}';
function withFixture(callback){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-memo-test-'));
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.join(dir,'gniller-reset-seed-memo.js');
  try{fs.writeFileSync(input,source);return callback({dir,input,output});}
  finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function generate(dir){
  return spawnSync(process.execPath,[script,dir],{encoding:'utf8',timeout:30000});
}
function execute(code){
  const setup=[
    'class Decimal{',
    'constructor(n){this.mag=n instanceof Decimal?n.mag:n;',
    'this.sign=Math.sign(this.mag);this.layer=0;}',
    'plus(o){return new Decimal(this.mag+o.mag);}',
    'cmp(o){return Math.sign(this.mag-o.mag);}',
    'pow(o){return new Decimal(Math.pow(this.mag,o.mag));}',
    'floor(){return new Decimal(Math.floor(this.mag));}',
    '}',
    'var a0_0x4dab4d=new Decimal(0);',
    'var prestigePointsToStatsExponent=new Decimal(2.5);',
    'var a0_0x4acd01={prestige:Array.from({length:4},(_,i)=>',
    '[new Decimal(10+i),...Array.from({length:5},(_,k)=>new Decimal(k+1+i))])};'
  ].join('\n');
  const steps=[
    'const states=[];',
    'const snapshot=()=>states.push(JSON.stringify(a0_0x4acd01));',
    'prestige(3);snapshot();',
    'a0_0x4acd01.prestige[3][0]=new Decimal(50);',
    'a0_0x2e6ede(3);snapshot();',
    'a0_0x4acd01.prestige[3][2].mag=6;',
    'prestige(3);snapshot();',
    'prestigePointsToStatsExponent=new Decimal(3);',
    'a0_0x2e6ede(3);snapshot();',
    'a0_0x4dab4d=new Decimal(0.5);',
    'prestige(3);snapshot();',
    'a0_0x4acd01.prestige[3]=[...a0_0x4acd01.prestige[3]];',
    'a0_0x2e6ede(3);snapshot();',
    'return {states,counters:typeof _resetStatMemoCounters==="undefined"?',
    'null:{..._resetStatMemoCounters}};'
  ].join('\n');
  return new Function(setup+code+steps)();
}
test('reset memo matches original after balance, stat and global mutations',()=>{
  withFixture(({dir,output})=>{
    const run=generate(dir);
    assert.equal(run.status,0,run.stderr||run.stdout);
    const generated=fs.readFileSync(output,'utf8');
    assert.deepEqual(execute(generated).states,execute(source).states);
    const stats=execute(generated).counters;
    assert.equal(stats.calls,6);
    assert.ok(stats.hits>=1);
    assert.ok(stats.misses>=2);
  });
});
test('changed cost formula fails closed',()=>{
  withFixture(({dir,input,output})=>{
    fs.writeFileSync(input,source.replace('prestigePointsToStatsExponent','new Decimal(3)'));
    assert.notEqual(generate(dir).status,0);
    assert.equal(fs.existsSync(output),false);
  });
});
test('changed reset expression fails closed',()=>{
  withFixture(({dir,input,output})=>{
    fs.writeFileSync(input,source.replace('[_0x387fe8][0x0]','[_0x387fe8][1]'));
    assert.notEqual(generate(dir).status,0);
    assert.equal(fs.existsSync(output),false);
  });
});
