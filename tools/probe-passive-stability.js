#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
try {
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-no-prestige-ui.js');
  const output=path.join(dir,'gniller-event-probe.js');
  let code=fs.readFileSync(input,'utf8');
  const start=code.indexOf('function a0_0x386f93(');
  const end=code.indexOf('}function a0_0x',start);
  if(start<0||end<0)throw Error('Unsupported game source: event loop missing');
  let fn=code.slice(start,end);
  const anchor='a0_0x1ee8cf(!![],a0_0x4acd01["prestige"]["length"]-0x1,!![],![]);';
  if(fn.split(anchor).length!==2)throw Error('Unsupported game source: passive event hook missing');
  fn=fn.replace(anchor,anchor+'_passiveProbeObserve();');
  const helper=[
    'var _passiveProbe={events:0,runs:0,maxRun:0,currentRun:0,',
    'runAtLeast2:0,runAtLeast4:0,runAtLeast8:0,runAtLeast16:0,runAtLeast64:0,',
    'runAtLeast128:0,totalInRunsOf2:0,prev:null,prevPL:null,',
    'layerCountChanges:0,samePLSignatureChanges:0};',
    'function _passiveProbeObserve(){',
    ' const state=a0_0x4acd01,rows=state.prestige||[];',
    " let sig=String(rows.length)+':'+String(state.floor)+':'+",
    "  String(a0_0x4bb2e4)+':'+String(a0_0x2c3c94(0x11))+';';",
    ' for(let i=0;i<rows.length;i++){',
    '  const r=rows[i];if(!r)continue;',
    '  for(let k=1;k<=5;k++){',
    "   const d=r[k];if(d==null){sig+='x;';continue;}",
    "   sig+=d.sign+','+d.layer+','+d.mag+';';",
    '  }',
    "  sig+=r[17]+';';",
    ' }',
    ' const p=_passiveProbe;p.events++;',
    ' if(p.prev!==null){',
    '  if(rows.length!==p.prevPL)p.layerCountChanges++;',
    '  else if(sig!==p.prev)p.samePLSignatureChanges++;',
    ' }',
    ' p.prevPL=rows.length;',
    ' if(sig===p.prev){p.currentRun++;}else{',
    '  const n=p.currentRun;',
    '  if(n){',
    '   p.runs++;p.maxRun=Math.max(p.maxRun,n);',
    '   if(n>=2){p.runAtLeast2++;p.totalInRunsOf2+=n;}',
    '   if(n>=4)p.runAtLeast4++;if(n>=8)p.runAtLeast8++;',
    '   if(n>=16)p.runAtLeast16++;if(n>=64)p.runAtLeast64++;',
    '   if(n>=128)p.runAtLeast128++;',
    '  }',
    '  p.prev=sig;p.currentRun=1;',
    ' }',
    '}',
    ''
  ].join('\n');
  code=code.slice(0,start)+helper+fn+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    instrumentation:'passive-event snapshots; does not change generator arithmetic'}));
} catch(error) {
  console.error('EVENT PROBE ERROR:',error.message);
  process.exitCode=1;
}
