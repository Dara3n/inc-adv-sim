'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PrestigeColumns}=require('../kernel/prestige-columns.js');

class D {
  constructor(input=0) {
    if(input instanceof D){
      this.sign=input.sign;this.layer=input.layer;this.mag=input.mag;
    }else{
      const n=Number(input);
      if(!Number.isFinite(n))throw Error('Nonfinite test input');
      this.sign=Math.sign(n);this.layer=0;this.mag=Math.abs(n);
    }
  }
  toJSON(){return String(this.sign*this.mag);}
}
const components=d=>({sign:d.sign,layer:d.layer,mag:d.mag});
test('new-layer SoA grows without losing previous binary components',()=>{
  const columns=new PrestigeColumns([],D);
  const options=[];
  const first=columns.appendNewLayer(components(new D(123)),[true,true,false,false],
    {now:17,options});
  assert.equal(first.upper,0);
  assert.equal(columns.length,1);
  assert.equal(columns.row(0)[0],'123');
  assert.equal(columns.row(0)[13],1);
  assert.equal(columns.row(0)[14],1);
  assert.equal(columns.row(0)[16],undefined);
  assert.equal(columns.row(0)[18],17);
  for(let i=1;i<80;i++){
    columns.appendNewLayer(components(new D(i)),[true,i%3===0,
      i%5===0,i%7===0],{now:i+17,options});
  }
  assert.equal(columns.length,80);
  assert.ok(columns.sign instanceof Float64Array);
  assert.ok(columns.sign.length>=80*6);
  assert.deepEqual(columns.row(0).slice(0,6),['123','0','0','0','0','0']);
  assert.deepEqual(columns.row(79).slice(0,6),['79','0','0','0','0','0']);
  assert.deepEqual(options[21][79],[-1,1,1,1,1,1]);
  assert.equal(columns.row(79)[18],96);
});
test('one Prestige state survives 300 transitions and serializes sparse metadata',()=>{
  const columns=new PrestigeColumns([],D);
  const options=[];
  for(let upper=0;upper<300;upper++){
    columns.appendNewLayer(components(new D(upper+1)),
      [upper%2===0,upper%3===0,false,false],
      {now:upper*1000,options});
    if(upper>0)columns.resetLower(upper,'auto',{upperFlagDefined:false});
  }
  assert.equal(columns.length,300);
  assert.ok(columns.sign.length>=300*6);
  assert.equal(columns.row(299)[18],299000);
  assert.equal(columns.row(299).includes(undefined),true);
  const serialized=columns.serializeRows();
  assert.equal(serialized.length,300);
  assert.ok(serialized[0][0] instanceof D);
  assert.equal(15 in serialized[299],false);
  assert.equal(16 in serialized[299],false);
  assert.equal(serialized[299][18],299000);
  const restored=new PrestigeColumns(serialized,D);
  assert.deepEqual(restored.serializeRows().map(row=>row.map(
    value=>value instanceof D?components(value):value)),
    serialized.map(row=>row.map(value=>value instanceof D?components(value):value)));
});
test('manual prestige option initialization does not overwrite existing data',()=>{
  const columns=new PrestigeColumns([],D),opts=[];
  columns.appendNewLayer(components(new D(1)),[false,false,false,false],
    {now:1,options:opts});
  opts[21]=[];
  opts[21][1]=[-1,0,1,0,1,0];
  const result=columns.appendNewLayer(components(new D(17)),
    [false,true,true,true],{now:2,options:opts});
  assert.equal(result.initializedOption,false);
  assert.deepEqual(opts[21][1],[-1,0,1,0,1,0]);
  assert.equal(columns.row(1)[13],0);
  assert.equal(columns.row(1)[14],1);
  assert.equal(columns.row(1)[16],1);
  assert.equal(columns.row(1)[17],1);
});
test('malformed unlock input fails without mutating state',()=>{
  const columns=new PrestigeColumns([],D);
  assert.throws(()=>columns.appendNewLayer(null,[true,true,true,true],{now:0}),
    TypeError);
  assert.throws(()=>columns.appendNewLayer(
    components(new D(3)),['yes',false,false,false],{now:0}),TypeError);
  assert.throws(()=>columns.appendNewLayer(
    components(new D(3)),[true,true,true,true],{now:'0'}),TypeError);
  assert.equal(columns.length,0);
});
