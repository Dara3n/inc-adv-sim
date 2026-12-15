#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
try {
  const dir = path.resolve(process.argv[2] || 'incremental-adventures');
  const input = path.join(dir,'gniller-scale.js');
  const output = path.join(dir,'gniller-reuse-bonus.js');
  let code = fs.readFileSync(input,'utf8');
  const start = code.indexOf('function getAvailablePrestigePoints(');
  const end = code.indexOf('return _0x542c87;',start);
  if (start < 0 || end < 0) throw Error('Unsupported game source: prestige function missing');
  let segment = code.slice(start,end);
  const declaration='var _0x542c87=[];';
  const baseCost='getPrestigePointsFromStatUpgrades(a0_0x4acd01[\'prestige\'][0x0][_0x704981])';
  const currentCost='getPrestigePointsFromStatUpgrades(a0_0x4acd01["prestige"][_0x4001b8][_0x2062e4])';
  const previousCost='getPrestigePointsFromStatUpgrades(a0_0x4acd01["prestige"][_0x4001b8-0x1][_0x26e205])';
  if([declaration,baseCost,currentCost,previousCost].some(token=>segment.split(token).length!==2)||
     !(segment.indexOf(baseCost)<segment.indexOf(previousCost)&&
       segment.indexOf(previousCost)<segment.indexOf(currentCost)))
    throw Error('Unsupported game source: stat-upgrade cost expressions changed');
  // Cache each cost computed for the current row. The next iteration
  // reads that cost after checking the same row's positive stat.
  // Keep the original addition order for Decimal rounding and balances.
  segment = segment.replace(declaration,declaration+'const _prestigeStatCosts=[];')
    .replace(baseCost,'_prestigeStatCosts[_0x704981]='+baseCost)
    .replace(previousCost,'_prestigeStatCosts[_0x26e205]')
    .replace(currentCost,'_prestigeStatCosts[_0x2062e4]='+currentCost);
  code = code.slice(0,start)+segment+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,reusedStatCostPaths:2,
    generatedBytes:Buffer.byteLength(code)}));
} catch(error) {
  console.error('PRESTIGE-BONUS ERROR:',error.message);
  process.exitCode = 1;
}
