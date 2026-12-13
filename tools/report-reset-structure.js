#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const source=fs.readFileSync(input,'utf8');
  function report(name,upper,lower){
    const start=source.indexOf('function '+name+'(');
    const end=source.indexOf('}function ',start);
    if(start<0||end<0)throw Error('Missing function '+name);
    const fn=source.slice(start,end+1);
    const count=x=>fn.split(x).length-1;
    const assignments=[];
    const rowAccess='a0_0x4acd01["prestige"]['+lower+']';
    const matcher=/a0_0x4acd01\[(?:'prestige'|"prestige")\]\[([a-zA-Z0-9_]+)\]\[([^\]]+)\]\s*=/g;
    let match;
    while((match=matcher.exec(fn))!==null){
      if(match[1]!==lower)continue;
      assignments.push({
        slot:match[2],
        statement:fn.slice(match.index,Math.min(fn.indexOf(';',match.index)+1,
          match.index+300)).slice(0,250)
      });
    }
    const names=[
      'getPrestigePointsFromStatUpgrades(','getAvailablePrestigePoints(',
      'getAvailableAscensionPoints(','getStatUpgradesFromPrestigePoints(',
      'new Decimal(','["plus"](','["minus"](','["times"](',
      'for(let ','while('
    ];
    const calls=Object.fromEntries(names.map(x=>[x,count(x)]));
    return {name,functionBytes:Buffer.byteLength(fn),upper,lower,
      matchingRowAssignments:assignments.length,
      assignments:assignments.slice(0,30),truncated:assignments.length>30,
      calls};
  }
  const routines=[report('prestige','_0x387fe8','_0x3f438f'),
    report('a0_0x2e6ede','_0x45b7a4','_0x5910d0')];
  console.log('RESET_STRUCTURE',JSON.stringify({input,routines,
    note:'Source inspection only; no private save content is read.'}));
}catch(e){
  console.error('RESET STRUCTURE ERROR:',e.message);
  process.exitCode=1;
}
