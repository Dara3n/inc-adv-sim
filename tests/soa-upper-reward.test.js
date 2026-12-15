'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {PrestigeColumns,checkUpperRewardSlice}=require('../kernel/prestige-columns.js');

class D {
  constructor(input=0) {
    if(input instanceof D){this.sign=input.sign;this.layer=input.layer;this.mag=input.mag;}
    else{const n=Number(input);this.sign=Math.sign(n);this.layer=0;this.mag=Math.abs(n);}
  }
  get number(){return this.sign*this.mag;}
  plus(p){return new D(this.number+(p instanceof D?p.number:Number(p)));}
  toJSON(){return String(this.number);}
}
const wire=x=>JSON.parse(JSON.stringify(new D(x)));
function fixture(n){
  return Array.from({length:n},(_,i)=>{
    const row=Array(19).fill(0);
    for(let j=0;j<6;j++)row[j]=wire(i*13+j+1);
    row[16]=1;row[18]=i*23;
    return row;
  });
}
function components(rows) {
  return rows.map(r=>Array.from({length:6},(_,j)=>{
    const d=new D(r[j]);
    return {sign:d.sign,layer:d.layer,mag:d.mag};
  }));
}
function recordFor(rows,upper,points,timestamp){
  const before=structuredClone(rows),after=structuredClone(rows);
  after[upper][0]=wire(new D(rows[upper][0]).plus(new D(points)));
  after[upper][18]=timestamp;
  const d=new D(points);
  return {mode:'auto',upper,
    reward:{sign:d.sign,layer:d.layer,mag:d.mag},timestamp,
    before:{rows:before,components:components(before)},
    after:{rows:after,components:components(after)}};
}
test('independent typed upper reward applies one Decimal addition and timestamp',()=>{
  for(const upper of [0,1,7]){
    const record=recordFor(fixture(10),upper,1234.5,999);
    const columns=new PrestigeColumns(record.before.rows,D,record.before.components);
    assert.deepEqual(columns.awardUpper(
      upper,record.reward,record.timestamp),{upper,mode:'auto',applied:true});
    assert.deepEqual(columns.rows(),record.after.rows);
    assert.deepEqual(checkUpperRewardSlice(record,D).ok,true);
  }
});
test('reward verifier checks every numeric component and every serialized row',()=>{
  const record=recordFor(fixture(8),5,143,777);
  record.after.components[5][0].mag+=1;
  assert.deepEqual(checkUpperRewardSlice(record,D).ok,false);
  const rec=recordFor(fixture(8),5,143,777);
  rec.after.rows[2][8]=42;
  const mismatch=checkUpperRewardSlice(rec,D);
  assert.equal(mismatch.ok,false);
  assert.equal(mismatch.row,2);
});
test('manual existing-row reward uses the same component-exact addition',()=>{
  const record=recordFor(fixture(7),6,17,1000);
  record.mode='manualExisting';
  assert.equal(checkUpperRewardSlice(record,D).ok,true);
});
test('invalid reward or timestamp fails without silently parsing strings',()=>{
  const record=recordFor(fixture(7),4,3,111);
  assert.throws(()=>checkUpperRewardSlice({...record,reward:'3'},D),TypeError);
  assert.throws(()=>checkUpperRewardSlice({...record,timestamp:'111'},D),TypeError);
  assert.throws(()=>checkUpperRewardSlice({...record,mode:'manual'},D),TypeError);
});
const source=[
  'class D {constructor(n){this.n=n;}plus(x){return new D(this.n+x.n)}}',
  'var a0_0x4acd01={prestige:Array.from({length:5},()=>Array(19).fill(0))};',
  'for(let i=0;i<5;i++)a0_0x4acd01.prestige[i][0]=new D(i);',
  'function a0_0x3cfa97(){return 333;}',
  'function getAvailablePrestigePoints(){return Array.from({length:5},()=>new D(7));}',
  'function prestige(_0x387fe8){',
  'var _0x15e216=getAvailablePrestigePoints()[_0x387fe8];',
  'if(false){a0_0x4acd01.prestige[_0x387fe8][0]=new D(1);}',
  'else{a0_0x4acd01["prestige"][_0x387fe8][0x0]=',
  'a0_0x4acd01["prestige"][_0x387fe8][0x0]["plus"](_0x15e216);}',
  'a0_0x4acd01["prestige"][_0x387fe8][0x12]=a0_0x3cfa97();',
  '__resetSliceFinish("manual",_0x387fe8,null,a0_0x4acd01.prestige);}',
  'function a0_0x2e6ede(_0x45b7a4){',
  'var _0x3c33cb=getAvailablePrestigePoints()[_0x45b7a4];',
  'a0_0x4acd01["prestige"][_0x45b7a4][0x0]=',
  'a0_0x4acd01["prestige"][_0x45b7a4][0x0]["plus"](_0x3c33cb);',
  'a0_0x4acd01["prestige"][_0x45b7a4][0x12]=a0_0x3cfa97();',
  'let _prestigeResetSeed;for(let _0x5910d0=0x0;_0x5910d0<_0x45b7a4;_0x5910d0++){',
  'a0_0x4acd01.prestige[_0x5910d0][0]=new D(0);',
  '}__resetSliceFinish("auto",_0x45b7a4,null,a0_0x4acd01.prestige);}',
  'function trailing(){}'
].join('');
function make(input=source){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-upper-reward-gen-'));
  try{
    fs.writeFileSync(path.join(dir,'gniller-reset-slice-probe.js'),input);
    const r=spawnSync(process.execPath,[
      path.join(__dirname,'../tools/build-upper-reward-probe.js'),dir
    ],{encoding:'utf8'});
    const output=path.join(dir,'gniller-reset-upper-reward-probe.js');
    return {status:r.status,message:r.stderr||r.stdout,
      output:fs.existsSync(output)?fs.readFileSync(output,'utf8'):null};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
test('upper reward instrumenter brackets original plus/timestamp only',()=>{
  const result=make();
  assert.equal(result.status,0,result.message);
  assert.doesNotThrow(()=>new Function(result.output));
  const trace=new Function(
    'const recorded=[];'+
    'function __upperRewardStart(mode,upper,points,rows){'+
    'recorded.push({when:"before",balance:rows[upper][0].n,ts:rows[upper][18]});return 1;}'+
    'function __upperRewardFinish(mode,upper,token,rows){'+
    'recorded.push({when:"after",balance:rows[upper][0].n,ts:rows[upper][18]});}'+
    'function __resetSliceFinish(){};'+
    result.output+'a0_0x2e6ede(3);return recorded;')();
  assert.deepEqual(trace,[
    {when:'before',balance:3,ts:0},
    {when:'after',balance:10,ts:333}
  ]);
  const manualTrace=new Function(
    'const recorded=[];'+
    'function __upperRewardStart(mode,upper,points,rows){'+
    'recorded.push({when:"before",mode,balance:rows[upper][0].n});return 1;}'+
    'function __upperRewardFinish(mode,upper,token,rows){'+
    'recorded.push({when:"after",mode,balance:rows[upper][0].n,ts:rows[upper][18]});}'+
    'function __resetSliceFinish(){};'+
    result.output+'prestige(2);return recorded;')();
  assert.deepEqual(manualTrace,[
    {when:'before',mode:'manualExisting',balance:2},
    {when:'after',mode:'manualExisting',balance:9,ts:333}
  ]);

});
test('upper reward source guard rejects changed update formula',()=>{
  const changed=make(source.replace('["plus"](_0x3c33cb)','["times"](_0x3c33cb)'));
  assert.notEqual(changed.status,0);
  assert.equal(changed.output,null);
});
