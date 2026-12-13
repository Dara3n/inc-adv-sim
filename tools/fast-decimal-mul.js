#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
try {
  const dir = path.resolve(process.argv[2] || 'incremental-adventures');
  const input = path.join(dir,'break_eternity.min.js');
  const output = path.join(dir,'break_eternity-fastmul.min.js');
  let code = fs.readFileSync(input,'utf8');
  const original = 'h.prototype.mul=function(t){var r,a,s=i(t);';
  if (code.split(original).length !== 2)
    throw Error('Unsupported break_eternity version: Decimal.prototype.mul differs');
  // Fast paths are restricted to finite, normalized Decimal inputs.
  // The fallback remains the original multiplication implementation.
  const optimized = [
    'h.prototype.mul=function(t){',
    'if(t instanceof h && Number.isFinite(this.layer) && Number.isFinite(t.layer) &&',
    '   Number.isFinite(this.mag) && Number.isFinite(t.mag)){',
    '  const sign=this.sign*t.sign;',
    '  if(this.sign===0||t.sign===0)return n(0,0,0);',
    '  if(this.layer===0&&t.layer===0&&this.mag>0&&t.mag>0)return i(sign*this.mag*t.mag);',
    '  if(this.layer===2&&t.layer===0&&t.mag>0)return e(sign,2,this.mag);',
    '  if(this.layer===0&&t.layer===2&&this.mag>0)return e(sign,2,t.mag);',
    '  if(this.layer===1&&t.layer===0&&t.mag>0)return e(sign,1,this.mag+Math.log10(t.mag));',
    '  if(this.layer===0&&t.layer===1&&this.mag>0)return e(sign,1,t.mag+Math.log10(this.mag));',
    '}',
    'var r,a,s=i(t);'
  ].join('');
  code = code.replace(original,optimized);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),fastCases:5}));
} catch(error) {
  console.error('FAST-MUL ERROR:',error.message);
  process.exitCode = 1;
}
