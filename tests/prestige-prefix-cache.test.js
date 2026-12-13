'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm');
const simulator=fs.readFileSync(
  path.join(__dirname,'../simulator/ia-native-active.js'),'utf8');
const start=simulator.indexOf("if (process.env.CACHE_PRESTIGE === '1') {");
const end=simulator.indexOf(
  "if (process.env.PRESTIGE_CACHE_PROFILE === '1'",start);
assert.ok(start>0&&end>start,'Unexpected Prestige cache source structure');
const source=simulator.slice(start,end);
function make(enabled){
  const calls=[];
  const context=vm.createContext({
    virtualNow:10,
    a0_0x4acd01:{level:1,prestige:Array.from({length:5},()=>[])},
    getAvailablePrestigePoints:(arg=false,target=undefined)=>{
      calls.push({arg,target});
      const result=[10,20,30,40,50,60];
      return Number.isSafeInteger(target)&&target>=0?
        result.slice(0,target+1):result;
    }
  });
  const exec=code=>vm.runInContext(code,context);
  new Function('process','runGame','context',source)(
    {env:{CACHE_PRESTIGE:'1',PRESTIGE_PREFIX_QUERY:enabled?'1':'0'}},
    (code)=>exec(code),context);
  return {context,calls,exec};
}
test('candidate reuses a complete cached query for every narrower index',()=>{
  const {exec,calls}=make(true);
  assert.deepEqual(Array.from(exec('getAvailablePrestigePoints()')),
    [10,20,30,40,50,60]);
  assert.equal(exec('getAvailablePrestigePoints(false,3)[3]'),40);
  assert.equal(exec('getAvailablePrestigePoints(false,0)[0]'),10);
  assert.equal(calls.length,1);
  assert.equal(exec('_prestigeCache.hits'),2);
});
test('candidate extends prefix coverage only when a wider target is requested',()=>{
  const {exec,calls}=make(true);
  assert.equal(exec('getAvailablePrestigePoints(false,1)[1]'),20);
  assert.equal(exec('getAvailablePrestigePoints(false,0)[0]'),10);
  assert.equal(calls.length,1);
  assert.equal(exec('getAvailablePrestigePoints(false,3)[3]'),40);
  assert.equal(calls.length,2);
  assert.equal(calls[0].target,1);
  assert.equal(calls[1].target,3);
  assert.equal(exec('getAvailablePrestigePoints()[5]'),60);
  assert.equal(calls.length,3);
  assert.equal(calls[2].target,undefined);
  assert.equal(exec('getAvailablePrestigePoints(false,2)[2]'),30);
  assert.equal(calls.length,3);
});
test('candidate invalidates coverage when the original cache key changes',()=>{
  const {exec,calls}=make(true);
  assert.equal(exec('getAvailablePrestigePoints(false,3)[3]'),40);
  exec('virtualNow=11');
  assert.equal(exec('getAvailablePrestigePoints(false,0)[0]'),10);
  assert.equal(calls.length,2);
});
test('reference wrapper retains original single-argument semantics',()=>{
  const {exec,calls}=make(false);
  assert.equal(exec('getAvailablePrestigePoints()[3]'),40);
  assert.equal(exec('getAvailablePrestigePoints()[5]'),60);
  assert.equal(calls.length,1);
  assert.deepEqual(Object.keys(exec('_prestigeCache')).sort(),
    ['hits','key','misses','value']);
});
