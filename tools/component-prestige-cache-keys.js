#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const source=fs.readFileSync(input,'utf8');
  const targets=[
    {name:'getCachedPrestigeDenominator',cache:'_denomCache',
     original:"const key=String(a0_0x4f0515)+':'+String(a0_0x1ffbfd);",
     replacement:'const key=_componentKey2(_denomCache,a0_0x4f0515,a0_0x1ffbfd);',
     counter:'denominator'},
    {name:'getCachedPrestigeScale',cache:'_prestigeScaleCache',
     original:"const key=String(a0_0x4f0515)+':'+String(a0_0xf14d60)+':'+String(a0_0x1ffbfd);",
     replacement:'const key=_componentKey3(_prestigeScaleCache,a0_0x4f0515,a0_0xf14d60,a0_0x1ffbfd);',
     counter:'scale'}
  ];
  const count=(s,p)=>s.split(p).length-1;
  for(const t of targets){
    if(count(source,'function '+t.name+'(')!==1||
       count(source,t.original)!==1||
       !source.includes('if('+t.cache+'.key!==key){'+t.cache+'.key=key;'+t.cache+'.values=[];}'))
      throw Error('Unsupported transformed game version: missing '+t.name+' exact cache key');
  }
  if(source.includes('function _componentKey2(')||
     source.includes('function _componentKey3('))
    throw Error('Component-key transform already applied');
  // Cache operations must be observationally identical on any uncertain
  // input: the exact old String(...) expression is still the fallback.
  // We bypass it ONLY when the same known Decimal components (or immutable
  // primitive) were seen at the previous call on this cache object.
  //
  // A Decimal may be mutated in place: snapshot its components, not its
  // reference. Unknown objects deliberately cause fallback every time.
  const helpers=[
    'function _componentModSnapshot(d){',
    '  if(d===null)return ["null"];',
    '  const t=typeof d;',
    '  if(t==="number"||t==="string"||t==="boolean"||t==="undefined"||',
    '     t==="bigint"||t==="symbol")return [t,d];',
    '  if(d instanceof Decimal&&typeof d.sign==="number"&&',
    '     typeof d.layer==="number"&&typeof d.mag==="number")',
    '    return ["decimal",d.sign,d.layer,d.mag];',
    '  return null;',
    '}',
    'function _componentModEquals(d,s){',
    '  if(s===null||s===undefined)return false;',
    '  if(s[0]==="null")return d===null;',
    '  if(s[0]==="decimal")return d instanceof Decimal&&',
    '    Object.is(d.sign,s[1])&&Object.is(d.layer,s[2])&&Object.is(d.mag,s[3]);',
    '  return typeof d===s[0]&&Object.is(d,s[1]);',
    '}',
    'function _componentKey2(cache,a,b){',
    '  const s=cache._modifierSnapshots;',
    '  if(s!==undefined&&_componentModEquals(a,s[0])&&',
    '     _componentModEquals(b,s[1])){',
    '    __COMPONENT_DENOM_FAST__',
    '    return cache.key;',
    '  }',
    '  __COMPONENT_DENOM_FALLBACK__',
    '  const key=String(a)+":"+String(b);',
    '  cache._modifierSnapshots=[_componentModSnapshot(a),_componentModSnapshot(b)];',
    '  return key;',
    '}',
    'function _componentKey3(cache,a,b,c){',
    '  const s=cache._modifierSnapshots;',
    '  if(s!==undefined&&_componentModEquals(a,s[0])&&',
    '     _componentModEquals(b,s[1])&&_componentModEquals(c,s[2])){',
    '    __COMPONENT_SCALE_FAST__',
    '    return cache.key;',
    '  }',
    '  __COMPONENT_SCALE_FALLBACK__',
    '  const key=String(a)+":"+String(b)+":"+String(c);',
    '  cache._modifierSnapshots=[',
    '    _componentModSnapshot(a),_componentModSnapshot(b),_componentModSnapshot(c)];',
    '  return key;',
    '}',
    ''
  ].join('\n');

  function generate(instrumented){
    let out=source;
    for(const t of targets){
      out=out.replace(t.original,t.replacement);
    }
    const start=out.indexOf('function getCachedPrestigeDenominator(');
    if(start<0)throw Error('Missing insertion point');
    const replacements={
      '__COMPONENT_DENOM_FAST__':instrumented?'_componentKeyCounters.denominator.fast++;':'',
      '__COMPONENT_DENOM_FALLBACK__':instrumented?'_componentKeyCounters.denominator.fallback++;':'',
      '__COMPONENT_SCALE_FAST__':instrumented?'_componentKeyCounters.scale.fast++;':'',
      '__COMPONENT_SCALE_FALLBACK__':instrumented?'_componentKeyCounters.scale.fallback++;':''
    };
    let injected=(instrumented?
      'var _componentKeyCounters={denominator:{fast:0,fallback:0},scale:{fast:0,fallback:0}};\n':'')+
      helpers;
    for(const [a,b] of Object.entries(replacements)){
      if(count(injected,a)!==1)throw Error('Missing placeholder '+a);
      injected=injected.replace(a,b);
    }
    out=out.slice(0,start)+injected+out.slice(start);
    if(out.includes('__COMPONENT_'))throw Error('Unreplaced profile placeholder');
    for(const t of targets){
      if(count(out,t.replacement)!==1)throw Error('Unexpected transformed call count '+t.name);
    }
    return out;
  }


  // The actual three ascension modifier globals in this game version
  // are null or small integer counters, not Decimal objects. This second
  // variant uses a much cheaper, fully inlined primitive-only fast path.
  // Any object (including Decimal) takes the exact original String path.
  function generatePrimitive(instrumented){
    let out=source;
    for(const t of targets){
      const mods=t.counter==='denominator'
        ?['a0_0x4f0515','a0_0x1ffbfd']
        :['a0_0x4f0515','a0_0xf14d60','a0_0x1ffbfd'];
      const locals=mods.map((_,i)=>'_cacheMod'+i);
      const declarations=mods.map((x,i)=>'const '+locals[i]+'='+x+';').join('');
      const safe=locals.map(x=>'('+x+'===null||(typeof '+x+'!=="object"&&typeof '+
        x+'!=="function"))').join('&&');
      const equal=locals.map((x,i)=>'Object.is('+x+',_cacheSnap['+i+'])').join('&&');
      const expression=t.original.slice('const key='.length,-1);
      const counterFast=instrumented?
        '_primitiveKeyCounters.'+t.counter+'.fast++;':'';
      const counterFallback=instrumented?
        '_primitiveKeyCounters.'+t.counter+'.fallback++;':'';
      const replacement=declarations+
        'const _cacheSnap='+t.cache+'._primitiveModifierSnapshot;'+
        'const _keyFast=_cacheSnap!==undefined&&'+safe+'&&'+equal+';'+
        'const key=_keyFast?'+t.cache+'.key:('+expression+');'+
        'if(_keyFast){'+counterFast+'}else{'+counterFallback+
        t.cache+'._primitiveModifierSnapshot=['+locals.join(',')+'];}';
      if(count(out,t.original)!==1)throw Error('Missing original key '+t.name);
      out=out.replace(t.original,replacement);
      if(count(out,replacement)!==1)throw Error('Primitive transform postcondition '+t.name);
    }
    if(instrumented){
      const idx=out.indexOf('function getCachedPrestigeDenominator(');
      if(idx<0)throw Error('Missing primitive instrument insertion');
      out=out.slice(0,idx)+
        'var _primitiveKeyCounters={denominator:{fast:0,fallback:0},'+
        'scale:{fast:0,fallback:0}};'+out.slice(idx);
    }
    return out;
  }

  const fast=generate(false),profile=generate(true);
  const primitive=generatePrimitive(false),primitiveProfile=generatePrimitive(true);
  const output=path.join(dir,'gniller-component-cache-keys.js');
  const diagnostic=path.join(dir,'gniller-component-cache-keys-profile.js');
  const primitiveOutput=path.join(dir,'gniller-primitive-cache-keys.js');
  const primitiveDiagnostic=path.join(dir,'gniller-primitive-cache-keys-profile.js');
  // Do not write partial output if a safety assertion failed.
  fs.writeFileSync(output,fast);
  fs.writeFileSync(diagnostic,profile);
  fs.writeFileSync(primitiveOutput,primitive);
  fs.writeFileSync(primitiveDiagnostic,primitiveProfile);
  console.log(JSON.stringify({input,output,diagnostic,
    bytes:[Buffer.byteLength(fast),Buffer.byteLength(profile),
      Buffer.byteLength(primitive),Buffer.byteLength(primitiveProfile)],
    primitiveOutput,primitiveDiagnostic,
    modified:targets.map(t=>t.name),
    safety:'fast path only for unchanged exact Decimal components or primitive values; otherwise original String key'}));
}catch(e){
  console.error('PRESTIGE COMPONENT KEY ERROR:',e.message);
  process.exitCode=1;
}
