#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.join(dir,'gniller-reset-slice-probe.js');
  let code=fs.readFileSync(input,'utf8');
  if(code.includes('_resetSliceBefore')||code.includes('__resetSliceStart('))
    throw Error('Reset probe already installed');
  const targets=[
    {name:'prestige',mode:'manual',upper:'_0x387fe8',lower:'_0x3f438f'},
    {name:'a0_0x2e6ede',mode:'auto',upper:'_0x45b7a4',lower:'_0x5910d0'}
  ];
  const count=(s,p)=>s.split(p).length-1;

  function closingBrace(source,open){
    let depth=0,quote=null,escape=false;
    for(let i=open;i<source.length;i++){
      const c=source[i];
      if(quote){
        if(escape){escape=false;continue;}
        if(c==='\\'){escape=true;continue;}
        if(c===quote)quote=null;
        continue;
      }
      if(c==="'"||c==='"'||c===String.fromCharCode(96)){quote=c;continue;}
      if(c==='{')depth++;
      if(c==='}'&&--depth===0)return i;
    }
    throw Error('Unclosed reset-loop body');
  }
  for(const t of targets){
    const functionToken='function '+t.name+'(';
    const start=code.indexOf(functionToken);
    const end=code.indexOf('}function ',start);
    if(start<0||end<0||count(code,functionToken)!==1)
      throw Error('Missing or duplicated function '+t.name);
    const anchor='let _prestigeResetSeed;for(let '+t.lower+'=0x0;'+
      t.lower+'<'+t.upper+';'+t.lower+'++){';
    const at=code.indexOf(anchor,start);
    if(at<0||at>=end||count(code.slice(start,end),anchor)!==1)
      throw Error('Unsupported reset-loop layout in '+t.name);
    const opening=at+anchor.length-1;
    const close=closingBrace(code,opening);
    if(close>=end)throw Error('Loop closes outside function '+t.name);
    const rows='a0_0x4acd01["prestige"]';
    const before='let _resetSliceBefore=__resetSliceStart("'+t.mode+
      '",'+t.upper+','+rows+');';
    const after='__resetSliceFinish("'+t.mode+'",'+t.upper+
      ',_resetSliceBefore,'+rows+');';
    // Insert at the loop boundary, not the function entry/exit. In
    // particular, manual Prestige performs recursive auto-buy *after*
    // this loop, and capturing at function exit would be too late.
    code=code.slice(0,close+1)+after+code.slice(close+1);
    code=code.slice(0,at)+before+code.slice(at);
    if(count(code.slice(start,code.indexOf('}function ',start)),
        '__resetSliceFinish("'+t.mode+'"')!==1)
      throw Error('Failed to install '+t.mode+' reset probe');
  }
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    capturedModes:targets.map(t=>t.mode),
    scope:'exact before/after boundary of the lower-layer reset loop'}));
}catch(e){
  console.error('RESET SLICE PROBE ERROR:',e.message);
  process.exitCode=1;
}
