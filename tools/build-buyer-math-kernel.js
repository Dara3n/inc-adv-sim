#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
try{
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-reset-seed-hoist.js');
  const output=path.join(dir,'gniller-buyer-math-kernel.js');
  let source=fs.readFileSync(input,'utf8');
  const inverse='function getStatUpgradesFromPrestigePoints(_0xa030b2){return _0xa030b2["pow"](statsToPrestigePointsExponent)["floor"]();}';
  const cost='function getPrestigePointsFromStatUpgrades(_0x11d179){if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
  const count=(text,part)=>text.split(part).length-1;
  if(count(source,inverse)!==1||count(source,cost)!==1 ||
     source.includes('_buyerMathInvEnabled')||source.includes('_buyerMathCostEnabled'))
    throw Error('Unsupported game version: cost/inverse function bodies changed');
  const optimizedInverse='function getStatUpgradesFromPrestigePoints(_0xa030b2){'+
    'if(_buyerMathInvEnabled&&_0xa030b2.sign===1&&_0xa030b2.layer===2&&'+
    'Number.isFinite(_0xa030b2.mag)&&_0xa030b2.mag>=16&&'+
    'statsToPrestigePointsExponent.sign===1&&'+
    'statsToPrestigePointsExponent.layer===0&&'+
    'Object.is(statsToPrestigePointsExponent.mag,0.4))'+
    'return Decimal.fromComponents(1,2,_0xa030b2.mag+Math.log10(0.4));'+
    'return _0xa030b2["pow"](statsToPrestigePointsExponent)["floor"]();}';
  const optimizedCost='function getPrestigePointsFromStatUpgrades(_0x11d179){'+
    'if(_0x11d179["cmp"](a0_0x4dab4d)<=0x0)return a0_0x4dab4d;'+
    'if(_buyerMathCostEnabled&&_0x11d179.sign===1&&_0x11d179.layer===2&&'+
    'Number.isFinite(_0x11d179.mag)&&_0x11d179.mag>=16&&'+
    'prestigePointsToStatsExponent.sign===1&&'+
    'prestigePointsToStatsExponent.layer===0&&'+
    'Object.is(prestigePointsToStatsExponent.mag,2.5))'+
    'return Decimal.fromComponents(1,2,_0x11d179.mag+Math.log10(2.5));'+
    'return _0x11d179["pow"](prestigePointsToStatsExponent)["floor"]();}';
  // Loader replaces placeholders BEFORE eval with boolean literals.
  // The disabled experiment is thus close to the untransformed engine
  // and costs no runtime lookup for process.env.
  const globals='const _buyerMathInvEnabled=__BUYER_MATH_INVERSE_ON__;'+
    'const _buyerMathCostEnabled=__BUYER_MATH_COST_ON__;';
  const insert=source.indexOf(inverse);
  source=source.slice(0,insert)+globals+source.slice(insert);
  source=source.replace(inverse,optimizedInverse).replace(cost,optimizedCost);
  if(count(source,'__BUYER_MATH_INVERSE_ON__')!==1||
     count(source,'__BUYER_MATH_COST_ON__')!==1)
    throw Error('Placeholder integrity check failed');
  fs.writeFileSync(output,source);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(source),
    scope:'two guarded Decimal layer-2 paths on final optimized buyer engine'}));
}catch(e){console.error('BUYER MATH KERNEL ERROR:',e.message);process.exitCode=1;}
