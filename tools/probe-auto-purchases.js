#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
try {
  const dir = path.resolve(process.argv[2] || 'incremental-adventures');
  const input = path.join(dir,'gniller-no-prestige-ui.js');
  const output = path.join(dir,'gniller-buy-probe.js');
  let code = fs.readFileSync(input,'utf8');
  const start = code.indexOf('function a0_0x1ee8cf(');
  const end = code.indexOf('}function a0_0x', start);
  if (start < 0 || end < 0) throw Error('Unsupported source: automatic prestige function missing');
  let fn = code.slice(start,end);
  const patches = [
    ["{let _0x5c1ef6=null;", "{_buyProbe.autoCalls++;let _0x5c1ef6=null;"],
    ["a0_0x4acd01['lastAutoUnlockTime']=a0_0x3cfa97();",
      "_buyProbe.unlockAttempts++;a0_0x4acd01['lastAutoUnlockTime']=a0_0x3cfa97();"],
    ['a0_0x4acd01["prestige"][_0x5c25a4][_0x59dbbf]=_0x35c663;',
      "_buyProbe.splitBuys++;_buyProbe.byLayer[_0x5c25a4]=(_buyProbe.byLayer[_0x5c25a4]||0)+1;"+
      'a0_0x4acd01["prestige"][_0x5c25a4][_0x59dbbf]=_0x35c663;'],
    ["a0_0x4acd01['prestige'][_0x5c25a4][_0x33e758]=_0x4cb25e;",
      "_buyProbe.singleBuys++;_buyProbe.byLayer[_0x5c25a4]=(_buyProbe.byLayer[_0x5c25a4]||0)+1;"+
      "a0_0x4acd01['prestige'][_0x5c25a4][_0x33e758]=_0x4cb25e;"]
  ];
  for (const [before,after] of patches) {
    if (fn.split(before).length !== 2)
      throw Error('Unsupported game version: missing or repeated purchase marker '+before.slice(0,55));
    fn=fn.replace(before,after);
  }
  const header='var _buyProbe={autoCalls:0,unlockAttempts:0,splitBuys:0,singleBuys:0,byLayer:[]};';
  code=code.slice(0,start)+header+fn+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),instrumentation:'purchase counters only'}));
} catch (error) {
  console.error('BUY PROBE ERROR:',error.message);
  process.exitCode=1;
}
