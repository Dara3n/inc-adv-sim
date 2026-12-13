#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.join(dir,'gniller-buyer-stat-cache.js');
  let code=fs.readFileSync(input,'utf8');
  const count=(s,p)=>s.split(p).length-1;
  const costFormula='function getPrestigePointsFromStatUpgrades(_0x11d179){'+
    'if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;'+
    'return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
  if(count(code,costFormula)!==1||code.includes('function _buyerStatCost('))
    throw Error('Unsupported source: stat-cost purity guard failed');
  const start=code.indexOf('function a0_0x1ee8cf(');
  const end=code.indexOf('}function a0_0x',start);
  if(start<0||end<0)throw Error('Missing auto-buyer routine');
  let buyer=code.slice(start,end);
  const original='const _hoistOldCost=getPrestigePointsFromStatUpgrades(a0_0x4acd01["prestige"][_0x5c25a4][_0x33e758]);';
  if(count(buyer,original)!==1||
     count(buyer,'const _hoistNewCost=')!==1)
    throw Error('Missing guarded old-stat cost call');
  const updated='const _hoistOldCost=_buyerStatCost('+
    'a0_0x4acd01["prestige"][_0x5c25a4],_0x33e758);';
  buyer=buyer.replace(original,updated);
  code=code.slice(0,start)+buyer+code.slice(end);

  // The cache belongs to the source file, not to the persisted save.
  // Never reuse a result on an altered stat, exponent or comparison zero.
  // Snapshot numeric components to survive in-place Decimal mutation.
  const helper=[
    'var _buyerStatCostMap = new WeakMap();',
    'var _buyerStatCostCounters = {calls:0,hits:0,misses:0,fallbacks:0,cheap:0};',
    'function _buyerStatCost(row,index){',
    '  _buyerStatCostCounters.calls++;',
    '  const value=row[index], exp=prestigePointsToStatsExponent, zero=a0_0x4dab4d;',
    '  const valid=d=>d&&typeof d==="object"&&',
    '    Number.isFinite(d.sign)&&Number.isFinite(d.layer)&&Number.isFinite(d.mag);',
    '  if(!Array.isArray(row)||!Number.isInteger(index)||',
    '      !valid(value)||!valid(exp)||!valid(zero)){',
    '    _buyerStatCostCounters.fallbacks++;',
    '    return getPrestigePointsFromStatUpgrades(value);',
    '  }',
    '  // Small/zero costs are cheaper to recompute than to look up in a map.',
    '  if(value.sign<=0||value.layer===0){',
    '    _buyerStatCostCounters.cheap++;',
    '    return getPrestigePointsFromStatUpgrades(value);',
    '  }',
    '  const slots=_buyerStatCostMap.get(row);',
    '  const entry=slots===undefined?undefined:slots[index];',
    '  if(entry&&Object.is(entry.s,value.sign)&&',
    '    Object.is(entry.l,value.layer)&&Object.is(entry.m,value.mag)&&',
    '    Object.is(entry.es,exp.sign)&&Object.is(entry.el,exp.layer)&&',
    '    Object.is(entry.em,exp.mag)&&Object.is(entry.zs,zero.sign)&&',
    '    Object.is(entry.zl,zero.layer)&&Object.is(entry.zm,zero.mag)){',
    '    _buyerStatCostCounters.hits++;',
    '    return entry.cost;',
    '  }',
    '  _buyerStatCostCounters.misses++;',
    '  const cost=getPrestigePointsFromStatUpgrades(value);',
    '  const snapshot={s:value.sign,l:value.layer,m:value.mag,',
    '    es:exp.sign,el:exp.layer,em:exp.mag,',
    '    zs:zero.sign,zl:zero.layer,zm:zero.mag,cost};',
    '  if(slots===undefined){',
    '    const newSlots=[];newSlots[index]=snapshot;',
    '    _buyerStatCostMap.set(row,newSlots);',
    '  }else slots[index]=snapshot;',
    '  return cost;',
    '}',
    ''
  ].join('\n');
  const insertion=code.indexOf('function a0_0x1ee8cf(');
  code=code.slice(0,insertion)+helper+code.slice(insertion);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),
    optimized:'reuse verified old-stat cost across buyer operations'}));
}catch(e){
  console.error('BUYER STAT COST CACHE ERROR:',e.message);
  process.exitCode=1;
}
