#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-slice-probe.js');
  const output=path.join(dir,'gniller-reset-upper-reward-probe.js');
  let code=fs.readFileSync(input,'utf8');
  const name='function a0_0x2e6ede(';
  const start=code.indexOf(name),end=code.indexOf('}function ',start);
  if(start<0||end<0||code.split(name).length!==2)
    throw Error('Unsupported split auto-prestige function version');
  let fn=code.slice(start,end);
  const reward='a0_0x4acd01["prestige"][_0x45b7a4][0x0]='+
    'a0_0x4acd01["prestige"][_0x45b7a4][0x0]["plus"](_0x3c33cb);';
  const timestamp='a0_0x4acd01["prestige"][_0x45b7a4][0x12]=a0_0x3cfa97();';
  const pair=reward+timestamp;
  if(fn.split(pair).length!==2||
     fn.includes('__upperRewardStart')||
     !fn.includes('getAvailablePrestigePoints()[_0x45b7a4]')||
     !fn.includes('__resetSliceFinish("auto"'))
    throw Error('Unknown split-auto reward / reset-slice structure');
  const replacement='let _upperRewardBefore=__upperRewardStart("auto",'+
    '_0x45b7a4,_0x3c33cb,a0_0x4acd01["prestige"]);'+
    pair+
    '__upperRewardFinish("auto",_0x45b7a4,_upperRewardBefore,'+
    'a0_0x4acd01["prestige"]);';
  fn=fn.replace(pair,replacement);
  code=code.slice(0,start)+fn+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    rewardOperation:'exact Decimal.plus on upper balance',
    timestampOperation:'original a0_0x3cfa97() evaluated exactly once',
    scope:'auto-prestige upper-row reward, immediately before lower reset'}));
}catch(e){
  console.error('UPPER REWARD PROBE ERROR:',e.message);process.exitCode=1;
}
