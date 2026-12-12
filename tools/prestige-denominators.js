#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
try {
  const dir = path.resolve(process.argv[2] || 'incremental-adventures');
  const input = path.join(dir,'gniller-hoist.js');
  const output = path.join(dir,'gniller-denom.js');
  let code = fs.readFileSync(input,'utf8');
  const start = code.indexOf('function getAvailablePrestigePoints(');
  const end = code.indexOf('return _0x542c87;',start);
  if (start < 0 || end < 0) throw Error('Unsupported game source: prestige function missing');
  let segment = code.slice(start,end);
  const target = 'a0_0x46929f(_0x4001b8)["pow"](a0_0x1f7a9e)["pow"](_hoistPow)';
  const invariant = 'let _0x853ce6=a0_0x2d40b4();const _hoistPow';
  if (!segment.includes(invariant) || segment.split(target).length !== 2 ||
      !code.includes('var a0_0x1f7a9e=new Decimal(0x2)') ||
      !code.includes('function a0_0x46929f(')) {
    throw Error('Unsupported game source: prestige denominator formula differs from tested version');
  }
  segment = segment.replace(target,'getCachedPrestigeDenominator(_0x4001b8,_hoistPow)');
  // The formula depends on the layer index and two cached ascension modifiers.
  // a0_0x4f0515 is the ascension discount to PL indexes; a0_0x1ffbfd
  // is the ascension modifier from a0_0x573bbc. Both become invalidated
  // by the original engine when the corresponding upgrades change.
  const helper = [
    'var _denomCache={key:null,values:[]};',
    'function getCachedPrestigeDenominator(layer,hoistPow){',
    "  const key=String(a0_0x4f0515)+':'+String(a0_0x1ffbfd);",
    '  if(_denomCache.key!==key){_denomCache.key=key;_denomCache.values=[];}',
    '  let out=_denomCache.values[layer];',
    '  if(out===undefined){',
    '    out=a0_0x46929f(layer)["pow"](a0_0x1f7a9e)["pow"](hoistPow);',
    '    _denomCache.values[layer]=out;',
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
  console.error('PRESTIGE-DENOM ERROR:',error.message);
  process.exitCode = 1;
}
