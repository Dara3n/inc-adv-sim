#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.resolve(process.argv[3]||'/tmp/ia-transition-functions.js');
  const source=fs.readFileSync(input,'utf8');
  const funcs=[
    'a0_0x1ee8cf',        // Automatic buyer
    'prestige',           // Manual/auto Prestige reset
    'a0_0x2e6ede',        // Additional lower-layer reset
    'getAvailablePrestigePoints',
    'a0_0x386f93'         // Main event loop
  ];
  const pieces=[
    '// Extracted game functions for source-level transition-kernel research.',
    '// Source-only: no private save, no player state, no credentials.',
    '// These are fragments and are NOT a runnable game implementation.',
    ''
  ];
  const report=[];
  for(const name of funcs){
    const token='function '+name+'(';
    const start=source.indexOf(token);
    if(start<0||source.indexOf(token,start+1)>=0)
      throw Error('Unsupported game version: missing/repeated function '+name);
    let end=source.indexOf('}function ',start);
    if(end<0){
      // Fallback for an end-of-file function or a non-function successor.
      let depth=0,quote=null,escape=false,started=false;
      for(let i=source.indexOf('{',start);i<source.length;i++){
        const ch=source[i];
        if(quote){
          if(escape){escape=false;continue;}
          if(ch==='\\'){escape=true;continue;}
          if(ch===quote)quote=null;
          continue;
        }
        if(ch==='"'||ch==="'"||ch==='`'){quote=ch;continue;}
        if(ch==='{'){depth++;started=true;}
        if(ch==='}'&&started&&--depth===0){end=i;break;}
      }
    }
    if(end<0)throw Error('Cannot locate closing brace for '+name);
    const fn=source.slice(start,end+1);
    pieces.push('// '+name,fn,'');
    report.push({name,bytes:Buffer.byteLength(fn)});
  }
  fs.mkdirSync(path.dirname(output),{recursive:true});
  // Write locally only. Never commit game source or the private save.
  fs.writeFileSync(output,pieces.join('\n')+'\n',{mode:0o600});
  console.log('TRANSITION_SOURCE_EXTRACT',JSON.stringify({input,output,
    functions:report,includesSave:false,
    note:'Locally extracted third-party game source; keep private and share only intentionally.'}));
}catch(e){
  console.error('TRANSITION EXTRACT ERROR:',e.message);
  process.exitCode=1;
}
