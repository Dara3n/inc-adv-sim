#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
try {
  const dir = path.resolve(process.argv[2] || 'incremental-adventures');
  const input = path.join(dir,'gniller-literals.js');
  const output = path.join(dir,'gniller-hoist.js');
  let source = fs.readFileSync(input,'utf8');
  const start = source.indexOf('function getAvailablePrestigePoints(');
  const end = source.indexOf('return _0x542c87;',start);
  if (start < 0 || end < 0) throw Error('Unsupported game source: prestige function missing');
  const before = source.slice(0,start);
  let fn = source.slice(start,end);
  const after = source.slice(end);
  const anchor = 'let _0x853ce6=a0_0x2d40b4();for(let _0x4001b8=0x1;';
  const replace = 'let _0x853ce6=a0_0x2d40b4();const _hoistPow=new Decimal(1.25)["pow"](_0x4c9fdd);for(let _0x4001b8=0x1;';
  const pattern1 = '["pow"](new Decimal(1.25)["pow"](_0x4c9fdd))';
  const pattern2 = "['pow'](new Decimal(1.25)[\"pow\"](_0x4c9fdd))";
  if (fn.split(anchor).length !== 2 || fn.split(pattern1).length !== 2 || fn.split(pattern2).length !== 2)
    throw Error('Unsupported game source: prestige math differs from validated version');
  fn = fn.replace(anchor,replace).replace(pattern1,'["pow"](_hoistPow)').replace(pattern2,"['pow'](_hoistPow)");
  source = before+fn+after;
  fs.writeFileSync(output,source);
  console.log(JSON.stringify({input,output,hoistedCalls:2,bytes:Buffer.byteLength(source)}));
} catch (error) {
  console.error('HOIST ERROR:',error.message);
  process.exitCode = 1;
}
