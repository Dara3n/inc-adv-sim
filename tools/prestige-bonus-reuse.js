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
  const first = 'prestigePointsFromPreviousLayer=prestigePointsFromPreviousLayer["plus"](a0_0x4acd01["prestige"][_0x4001b8-0x1][0x0]);';
  const after = 'prestigePointsFromCurrentLayer=a0_0x4dab4d;';
  const i = segment.indexOf(first);
  const j = segment.indexOf(after,i);
  if (i < 0 || j < 0 || segment.indexOf(first,i+first.length) >= 0)
    throw Error('Unsupported game source: expected previous-layer bonus block not found');
  const old = segment.slice(i,j);
  if (!old.includes('getPrestigePointsFromStatUpgrades(') ||
      !old.includes('_0x26e205') ||
      !old.endsWith('}}')) throw Error('Unexpected game version: stat-upgrade loop differs');
  // The "current layer bonus" from the previous iteration equals exactly the
  // "previous layer bonus" recomputed in this iteration. No game state is
  // mutated during this portion of the function.
  segment = segment.slice(0,i) +
    'prestigePointsFromPreviousLayer=prestigePointsFromPreviousLayer["plus"](prestigePointsFromCurrentLayer);' +
    segment.slice(j);
  code = code.slice(0,start)+segment+code.slice(end);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,eliminatedBlockBytes:Buffer.byteLength(old),
    generatedBytes:Buffer.byteLength(code)}));
} catch(error) {
  console.error('PRESTIGE-BONUS ERROR:',error.message);
  process.exitCode = 1;
}
