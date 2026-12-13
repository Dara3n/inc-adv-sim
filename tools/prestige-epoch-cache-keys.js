#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const source=fs.readFileSync(input,'utf8');
  const count=(s,p)=>s.split(p).length-1;
  const modifiers=[
    {name:'a0_0x4f0515',computed:'_0x2e595d'},
    {name:'a0_0xf14d60',computed:'_0x470483'},
    {name:'a0_0x1ffbfd',computed:'_0x1965de'}
  ];
  const caches=[
    {name:'denominator',functionName:'getCachedPrestigeDenominator',
      cache:'_denomCache',
      key:"const key=String(a0_0x4f0515)+':'+String(a0_0x1ffbfd);",
      invalidation:'if(_denomCache.key!==key){_denomCache.key=key;_denomCache.values=[];}'},
    {name:'scale',functionName:'getCachedPrestigeScale',
      cache:'_prestigeScaleCache',
      key:"const key=String(a0_0x4f0515)+':'+String(a0_0xf14d60)+':'+String(a0_0x1ffbfd);",
      invalidation:'if(_prestigeScaleCache.key!==key){_prestigeScaleCache.key=key;_prestigeScaleCache.values=[];}'}
  ];

  const firstDeclaration='var a0_0x4f0515=null;';
  if(count(source,firstDeclaration)!==1||
     source.includes('var _prestigeModifierEpoch='))
    throw Error('Unsupported game source: modifier initialization differs');
  for(const {name,computed} of modifiers){
    const literalNull=name+'=null;';
    const literalComputed=name+'='+computed+';';
    // Exact verified version: declaration + 3 invalidation points,
    // plus one initialization from an integer counter.
    const allAssignments=[...source.matchAll(
      new RegExp('\\b'+name+'\\s*=(?!=|>)','g'))];
    if(allAssignments.length!==5||count(source,literalNull)!==4||
       count(source,literalComputed)!==1||
       count(source,'var '+name+'=null;')!==1)
      throw Error('Unexpected writes to modifier '+name+
        ' (including possible uninstrumented invalidation)');
  }
  for(const t of caches){
    if(count(source,'function '+t.functionName+'(')!==1||
       count(source,t.key)!==1||count(source,t.invalidation)!==1)
      throw Error('Unsupported cache helper: '+t.functionName);
    const start=source.indexOf(t.key),end=source.indexOf(t.invalidation,start);
    if(start<0||end<0||source.slice(start+t.key.length,end).trim()!=='')
      throw Error('Nonadjacent cache key and invalidation: '+t.functionName);
  }

  function build(instrumented){
    let out=source.replace(firstDeclaration,
      'var _prestigeModifierEpoch=0;'+firstDeclaration);
    for(const {name,computed} of modifiers){
      const literalNull=name+'=null;';
      const literalComputed=name+'='+computed+';';
      // All five original assignment statements remain in precisely the
      // original order. Increment an unsaved integer after each assignment.
      out=out.replaceAll(literalNull,literalNull+'_prestigeModifierEpoch++;');
      out=out.replace(literalComputed,literalComputed+'_prestigeModifierEpoch++;');
    }
    for(const t of caches){
      const start=out.indexOf(t.key),at=out.indexOf(t.invalidation,start);
      if(start<0||at<0||out.slice(start+t.key.length,at).trim()!=='')
        throw Error('Changed cache helper while transforming '+t.name);
      const rewritten='if('+t.cache+'._modifierEpoch!==_prestigeModifierEpoch){'+
        (instrumented?'_prestigeEpochCounters.'+t.name+'.refresh++;':'')+
        t.key+t.invalidation+
        t.cache+'._modifierEpoch=_prestigeModifierEpoch;'+
        '}'+(instrumented?'else{_prestigeEpochCounters.'+
          t.name+'.reuse++;}':'');
      out=out.slice(0,start)+rewritten+out.slice(at+t.invalidation.length);
    }
    if(instrumented){
      const i=out.indexOf('var _prestigeModifierEpoch=0;');
      out=out.slice(0,i)+
        'var _prestigeEpochCounters={denominator:{reuse:0,refresh:0},'+
        'scale:{reuse:0,refresh:0}};'+out.slice(i);
    }
    // Both helpers still construct their original String key on revision
    // changes and perform their original exact string-key invalidation.
    for(const t of caches)
      if(count(out,t.key)!==1||count(out,t.invalidation)!==1||
         count(out,t.cache+'._modifierEpoch=_prestigeModifierEpoch;')!==1)
        throw Error('Postcondition failed for '+t.name);
    for(const {name} of modifiers){
      if(count(out,name+'=null;_prestigeModifierEpoch++;')!==4)
        throw Error('Modifier invalidation rewrite failed for '+name);
    }
    return out;
  }

  const fast=build(false),profile=build(true);
  const output=path.join(dir,'gniller-prestige-epoch-keys.js');
  const diagnostic=path.join(dir,'gniller-prestige-epoch-keys-profile.js');
  fs.writeFileSync(output,fast);
  fs.writeFileSync(diagnostic,profile);
  console.log(JSON.stringify({input,output,diagnostic,
    bytes:[Buffer.byteLength(fast),Buffer.byteLength(profile)],
    watchedModifierAssignments:modifiers.length*5,
    guardedCaches:caches.map(x=>x.name),
    safety:'original keys recomputed on every tracked modifier assignment; otherwise bypass String completely'}));
}catch(e){
  console.error('PRESTIGE EPOCH KEY ERROR:',e.message);
  process.exitCode=1;
}
