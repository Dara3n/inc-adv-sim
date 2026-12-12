#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
try {
  const dir = path.resolve(process.argv[2] || 'incremental-adventures');
  const input = path.join(dir,'gniller-denom.js');
  const output = path.join(dir,'gniller-scale.js');
  let code = fs.readFileSync(input,'utf8');
  const start = code.indexOf('function getAvailablePrestigePoints(');
  const end = code.indexOf('return _0x542c87;',start);
  if (start < 0 || end < 0) throw Error('Unsupported game source: prestige function missing');
  let segment = code.slice(start,end);
  const target = 'let _0x1491fa=_0x853ce6[\'pow\'](a0_0x46929f(_0x4001b8)["sqrt"]());if(_0x1491fa["cmp"](0.8)>0x0)_0x1491fa=new Decimal(0.8);_0x1491fa=_0x1491fa[\'pow\'](_hoistPow);';
  if (segment.split(target).length !== 2 ||
      !code.includes('function getCachedPrestigeDenominator(') ||
      !code.includes('function a0_0x2d40b4(') ||
      !code.includes('function a0_0x573bbc(') ||
      !code.includes('function a0_0x46929f(')) {
    throw Error('Unsupported game source: scaling factor differs from validated version');
  }
  segment = segment.replace(target,'let _0x1491fa=getCachedPrestigeScale(_0x4001b8,_0x853ce6,_hoistPow);');
  const helper = [
    'var _prestigeScaleCache={key:null,values:[]};',
    'function getCachedPrestigeScale(layer,base,hoistPow){',
    // x is determined by the ascension modifiers, not by the current PL points.
    // The main engine resets these globals when an ascension upgrade changes.
    "  const key=String(a0_0x4f0515)+':'+String(a0_0xf14d60)+':'+String(a0_0x1ffbfd);",
    '  if(_prestigeScaleCache.key!==key){',
    '    _prestigeScaleCache.key=key;_prestigeScaleCache.values=[];',
    '  }',
    '  let out=_prestigeScaleCache.values[layer];',
    '  if(out===undefined){',
    '    out=base[\'pow\'](a0_0x46929f(layer)["sqrt"]());',
    '    if(out["cmp"](0.8)>0)out=new Decimal(0.8);',
    '    out=out[\'pow\'](hoistPow);',
    '    _prestigeScaleCache.values[layer]=out;',
    '  }',
    '  return out;',
    '}',
    ''
  ].join('\n');
  code = code.slice(0,start)+helper+segment+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,optimizedExpressionCount:1,
    generatedBytes:Buffer.byteLength(code)}));
} catch(error) {
  console.error('PRESTIGE-SCALE ERROR:',error.message);
  process.exitCode = 1;
}
