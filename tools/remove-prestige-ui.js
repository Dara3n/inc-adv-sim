#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
try {
  const dir = path.resolve(process.argv[2] || 'incremental-adventures');
  const input = path.join(dir,'gniller-reuse-bonus.js');
  const output = path.join(dir,'gniller-no-prestige-ui.js');
  let code = fs.readFileSync(input,'utf8');
  const start = code.indexOf('function getAvailablePrestigePoints(');
  const end = code.indexOf('return _0x542c87;',start);
  if(start<0 || end<0) throw Error('Unsupported game source: prestige function missing');
  let fn = code.slice(start,end);
  const loop = 'for(let _0x4001b8=0x1;_0x4001b8<Number["MAX_SAFE_INTEGER"];_0x4001b8++)';
  const progress = 'if(_0x2fe9d4[\'cmp\'](0x32)>=0x0){_0x13b392=a0_0x3a7447(_0x2fe9d4,0x64);_0x116092=_0x2fe9d4["dividedBy"](0x64)["plus"](0x1)[\'floor\']();_0x1cf413=_0x4001b8+0x1;}';
  const uiStart = 'if((a0_0x5ddff0||a0_0x4acd01["ascentionStartTime"]==a0_0x3cfa97())&&';
  if(fn.split(loop).length!==2 || fn.split(progress).length!==2 ||
     fn.split(uiStart).length!==2 || !fn.includes('if(!_0x13a460)getAvailableAscensionPoints();'))
    throw Error('Unsupported game source: prestige UI expression differs from validated version');
  fn = fn.replace(loop, 'const _skipUIcalc=typeof a0_0x4acd01["prestige"]!=="undefined";'+loop);
  fn = fn.replace(progress,'if(!_skipUIcalc&&_0x2fe9d4[\'cmp\'](0x32)>=0x0){_0x13b392=a0_0x3a7447(_0x2fe9d4,0x64);_0x116092=_0x2fe9d4["dividedBy"](0x64)["plus"](0x1)[\'floor\']();_0x1cf413=_0x4001b8+0x1;}');
  const uiAt = fn.indexOf(uiStart);
  const originalUI = fn.slice(uiAt);
  // When prestige exists the second condition of the original UI branch
  // is unconditionally true. In headless mode, retain its only gameplay
  // side effect (getAvailableAscensionPoints) while dropping DOM text
  // construction and the per-layer progress-only Decimal calculations.
  // When prestige does not exist, keep the exact original path.
  fn = fn.slice(0,uiAt) +
    'if(_skipUIcalc){if((a0_0x5ddff0||a0_0x4acd01["ascentionStartTime"]==a0_0x3cfa97())&&!_0x13a460)getAvailableAscensionPoints();}else{' +
    originalUI + '}';
  code = code.slice(0,start)+fn+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),removed:'UI progress computations when prestige exists'}));
} catch(error) {
  console.error('PRESTIGE-UI ERROR:',error.message);
  process.exitCode = 1;
}
