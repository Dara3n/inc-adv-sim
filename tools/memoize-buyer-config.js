#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-no-prestige-ui.js');
  const output=path.join(dir,'gniller-buyer-memo.js');
  let code=fs.readFileSync(input,'utf8');
  const start=code.indexOf('function a0_0x1ee8cf(');
  const end=code.indexOf('}function ',start);
  if(start<0||end<0)throw Error('Unsupported game version: missing auto-buyer');
  let fn=code.slice(start,end+1);
  const mode='a0_0x2c6e59()',flag='a0_0x2c3c94(0x11)';
  const count=(s,v)=>s.split(v).length-1;
  if(count(fn,mode)!==3 || count(fn,flag)!==8 ||
     count(fn,'{let _0x5c1ef6=null;')!==1 ||
     code.includes('function _autoMemoMode('))
    throw Error('Unsupported game version: unexpected auto-buyer configuration expressions');
  // Delay the first evaluation until the exact point where the original
  // function calls it. This matters because the trial-17 query can initialize
  // state/options. Each (possibly recursive) buyer invocation gets fresh caches.
  fn=fn.replaceAll(mode,'_autoMemoMode()').replaceAll(flag,'_autoMemoAllStats()');
  fn=fn.replace('{let _0x5c1ef6=null;',
    '{let _autoMemoModeValue,_autoMemoAllStatsValue;'+
    'function _autoMemoMode(){if(_autoMemoModeValue===undefined)'+
    '_autoMemoModeValue=a0_0x2c6e59();return _autoMemoModeValue;}'+
    'function _autoMemoAllStats(){if(_autoMemoAllStatsValue===undefined)'+
    '_autoMemoAllStatsValue=a0_0x2c3c94(0x11);return _autoMemoAllStatsValue;}'+
    'let _0x5c1ef6=null;');
  code=code.slice(0,start)+fn+code.slice(end+1);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    memoizedModeCalls:3,memoizedTrial17Calls:8}));
}catch(error){
  console.error('BUYER-MEMO ERROR:',error.message);process.exitCode=1;
}
