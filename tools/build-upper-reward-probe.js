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

  // Manual Prestige has two different upper-row branches. Only an
  // *existing* upper row is awarded by Decimal.plus. New-layer unlocks
  // initialize 19 slots and several unrelated game fields; do not
  // pretend this kernel models that branch.
  const manualName='function prestige(';
  const manualStart=code.indexOf(manualName);
  const manualEnd=code.indexOf('}function ',manualStart);
  if(manualStart<0||manualEnd<0||code.split(manualName).length!==2)
    throw Error('Unsupported manual Prestige function version');
  let manual=code.slice(manualStart,manualEnd);
  const manualAssign='a0_0x4acd01["prestige"][_0x387fe8][0x0]='+
    'a0_0x4acd01["prestige"][_0x387fe8][0x0]["plus"](_0x15e216);';
  const manualClock='a0_0x4acd01["prestige"][_0x387fe8][0x12]=a0_0x3cfa97();';
  const manualPair='else{'+manualAssign+'}'+manualClock;
  if(manual.split(manualPair).length!==2||
     !manual.includes('getAvailablePrestigePoints()[_0x387fe8]')||
     !manual.includes('__resetSliceFinish("manual"'))
    throw Error('Unknown manual Prestige reward/unlock structure');
  const manualReplaced='else{var _manualUpperBefore='+
    '__upperRewardStart("manualExisting",_0x387fe8,'+
    '_0x15e216,a0_0x4acd01["prestige"]);'+manualAssign+'}'+
    manualClock+
    'if(_manualUpperBefore!=null)__upperRewardFinish("manualExisting",'+
    '_0x387fe8,_manualUpperBefore,a0_0x4acd01["prestige"]);';
  manual=manual.replace(manualPair,manualReplaced);
  code=code.slice(0,manualStart)+manual+code.slice(manualEnd);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    rewardOperation:'exact Decimal.plus on upper balance',
    timestampOperation:'original a0_0x3cfa97() evaluated exactly once',
    scope:'auto plus existing-manual upper reward; new manual unlock excluded'}));
}catch(e){
  console.error('UPPER REWARD PROBE ERROR:',e.message);process.exitCode=1;
}
