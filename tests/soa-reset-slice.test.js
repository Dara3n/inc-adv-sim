'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {PrestigeColumns,checkResetSlice,createLivePrestigeColumns,resetLivePrestigeRows}=
  require('../kernel/prestige-columns.js');

class MockDecimal {
  constructor(input=0) {
    if(input instanceof MockDecimal){
      this.sign=input.sign;this.layer=input.layer;this.mag=input.mag;
    }else{
      const n=Number(input);
      if(!Number.isFinite(n))throw Error('Mock only supports finite values');
      this.sign=Math.sign(n);this.layer=0;this.mag=Math.abs(n);
    }
  }
  get number(){return this.sign*this.mag;}
  cmp(x){return Math.sign(this.number-(x instanceof MockDecimal?x.number:Number(x)));}
  pow(x){return new MockDecimal(this.number ** (x instanceof MockDecimal?x.number:Number(x)));}
  floor(){return new MockDecimal(Math.floor(this.number));}
  plus(x){return new MockDecimal(this.number+(x instanceof MockDecimal?x.number:Number(x)));}
  toJSON(){return String(this.number);}
}
const wire=x=>JSON.parse(JSON.stringify(new MockDecimal(x)));
function fixture(n,flag,statValues=[0,1,2,3,4]){
  return Array.from({length:n},(_,i)=>{
    const row=Array(19).fill(0);
    for(let s=0;s<6;s++)
      row[s]=wire(s===0?100+i:s+statValues[(s-1)%5]);
    row[16]=flag;row[18]=i*111;
    row[7]=Math.floor(i/2);
    return row;
  });
}
function components(rows){
  return rows.map(row=>Array.from({length:6},(_,i)=>{
    const d=new MockDecimal(row[i]);
    return {sign:d.sign,layer:d.layer,mag:d.mag};
  }));
}
function originalLowerReset(rows,upper,mode){
  const copy=structuredClone(rows),flag=rows[upper][16];
  const transfers=mode==='manual'?flag==1:flag!==undefined;
  const zero=new MockDecimal(0);
  for(let i=0;i<upper;i++){
    if(transfers){
      let current=new MockDecimal(rows[upper][0]);
      for(let j=1;j<=5;j++){
        const d=new MockDecimal(rows[upper][j]);
        current=current.plus(d.cmp(zero)<=0?zero:d.pow(new MockDecimal(2.5)).floor());
      }
      copy[i][0]=JSON.parse(JSON.stringify(new MockDecimal(current)));
    }else copy[i][0]=wire(0);
    for(let j=1;j<=5;j++)copy[i][j]=wire(0);
    copy[i][18]=rows[upper][18];
  }
  return copy;
}
test('independent typed columns reproduce both reset modes and all transfer flags',()=>{
  for(const flag of [0,1,undefined,'1']){
    for(const mode of ['manual','auto']){
      const rows=fixture(12,flag);
      const before=JSON.stringify(rows);
      const columns=new PrestigeColumns(rows,MockDecimal,components(rows));
      assert.ok(columns.sign instanceof Float64Array);
      assert.ok(columns.layer instanceof Float64Array);
      assert.ok(columns.mag instanceof Float64Array);
      columns.resetLower(9,mode);
      const expected=originalLowerReset(rows,9,mode);
      assert.deepEqual(columns.rows(),expected,JSON.stringify({mode,flag}));
      assert.equal(JSON.stringify(rows),before,'must not modify source arrays');
      assert.deepEqual(columns.row(11),rows[11],'unaffected top rows stay intact');
      assert.equal(columns.tail[0][18-6],rows[9][18]);
      assert.deepEqual(checkResetSlice({
        upper:9,mode,before:{rows,components:components(rows),
          upperFlagDefined:typeof rows[9][16]!=='undefined'},
        after:{rows:expected,components:components(expected)}
      },MockDecimal).ok,true);
    }
  }
});
test('a tampered lower-row outcome is detected with row and slot diagnostics',()=>{
  const rows=fixture(8,1);
  const expected=originalLowerReset(rows,6,'manual');
  expected[2][4]='999';
  const result=checkResetSlice({
    upper:6,mode:'manual',before:{rows,components:components(rows)},
    after:{rows:expected,components:components(expected)}
  },MockDecimal);
  assert.equal(result.ok,false);
  assert.equal(result.row,2);
});
test('JSON null does not masquerade as an originally undefined transfer flag',()=>{
  const rows=fixture(8,undefined);
  const onWire=JSON.parse(JSON.stringify(rows));
  const resultRows=JSON.parse(JSON.stringify(originalLowerReset(rows,5,'auto')));
  const record={
    upper:5,mode:'auto',
    before:{rows:onWire,components:components(rows),upperFlagDefined:false},
    after:{rows:resultRows,components:components(resultRows)}
  };
  assert.equal(checkResetSlice(record,MockDecimal).ok,true);
  const missing=structuredClone(record);
  delete missing.before.upperFlagDefined;
  assert.throws(()=>checkResetSlice(missing,MockDecimal),/upperFlagDefined/);
});
test('input and mode validation fails closed',()=>{
  const rows=fixture(8,1),columns=new PrestigeColumns(rows,MockDecimal);
  assert.throws(()=>columns.resetLower(0,'manual'),RangeError);
  assert.throws(()=>columns.resetLower(8,'manual'),RangeError);
  assert.throws(()=>columns.resetLower(2,'other'),TypeError);
  assert.throws(()=>new PrestigeColumns([[1,2,3]],MockDecimal),TypeError);
});
test('live reset leaves legacy rows for the original reset loop',()=>{
  const rows=fixture(3,1).map(row=>row.map((value,slot)=>slot<6?new MockDecimal(value):value));
  rows[0].length=18;
  const before=JSON.stringify(rows);
  assert.equal(resetLivePrestigeRows('manual',2,rows,MockDecimal,new MockDecimal(0)),false);
  assert.equal(JSON.stringify(rows),before);
});
test('live reset uses numeric components without invoking serialization',()=>{
  class LiveDecimal extends MockDecimal {
    toJSON(){throw Error('Live slots are not serialized');}
  }
  const rows=fixture(3,1).map(row=>row.map((value,slot)=>slot<6?new LiveDecimal(value):value));
  assert.equal(resetLivePrestigeRows('manual',2,rows,LiveDecimal,new LiveDecimal(0)),true);
  assert.equal(rows[0][0].number,rows[1][0].number);
  assert.equal(rows[0][1].number,0);
  assert.equal(rows[0][18],rows[2][18]);
});
test('live workspace reuses its columns and refreshes changed rows and sparse metadata',()=>{
  const rows=fixture(4,1).map(row=>row.map((value,slot)=>slot<6?new MockDecimal(value):value));
  const read=createLivePrestigeColumns();
  const first=read(rows,MockDecimal);
  const buffer=first.mag;
  rows[2][0]=new MockDecimal(125);
  delete rows[2][16];
  assert.equal(read(rows,MockDecimal,3),first);
  assert.equal(first.mag,buffer);
  assert.equal(first.length,3);
  assert.equal(first.decimal(2,0).number,125);
  assert.equal(10 in first.tail[2],false);
  rows[1][1]=null;
  assert.equal(read(rows,MockDecimal),null);
  rows[1][1]=new MockDecimal(17);
  assert.equal(read(rows,MockDecimal),first);
  assert.equal(first.decimal(1,1).number,17);
  assert.equal(first.length,4);
});
test('reset probe wraps the real loop boundary, not the enclosing function',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-reset-slice-test-'));
  const source=[
    'var a0_0x4acd01={prestige:Array.from({length:5},()=>Array(19).fill(0))};',
    'function prestige(_0x387fe8){if(_0x387fe8>0){',
    'let _prestigeResetSeed;for(let _0x3f438f=0x0;_0x3f438f<_0x387fe8;_0x3f438f++){',
    'if(true){a0_0x4acd01.prestige[_0x3f438f][18]=7;}',
    '}a0_0x4acd01.prestige[4][18]=99;}}',
    'function a0_0x2e6ede(_0x45b7a4){if(_0x45b7a4>0){',
    'let _prestigeResetSeed;for(let _0x5910d0=0x0;_0x5910d0<_0x45b7a4;_0x5910d0++){',
    'a0_0x4acd01.prestige[_0x5910d0][18]=8;',
    '}}}function unused(){}'
  ].join('');
  try{
    fs.writeFileSync(path.join(dir,'gniller-reset-seed-hoist.js'),source);
    const script=path.join(__dirname,'../tools/build-reset-slice-probe.js');
    const result=spawnSync(process.execPath,[script,dir],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr||result.stdout);
    const generated=fs.readFileSync(path.join(dir,'gniller-reset-slice-probe.js'),'utf8');
    assert.doesNotThrow(()=>new Function(generated));
    const execute=new Function('const observed=[];'+
      'function __resetSliceStart(mode,upper,rows){observed.push({when:"before",mode,upper,row18:rows[0][18]});return 1;}'+
      'function __resetSliceFinish(mode,upper,token,rows){observed.push({when:"after",mode,upper,row18:rows[0][18],last:rows[4][18]});}'+
      generated+'prestige(3);a0_0x2e6ede(3);return observed;');
    assert.deepEqual(execute(),[
      {when:'before',mode:'manual',upper:3,row18:0},
      {when:'after',mode:'manual',upper:3,row18:7,last:0},
      {when:'before',mode:'auto',upper:3,row18:7},
      {when:'after',mode:'auto',upper:3,row18:8,last:99}
    ]);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
