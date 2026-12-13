#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
try {
  const dir=path.resolve(process.argv[2]||'incremental-adventures');
  const input=path.join(dir,'gniller-no-prestige-ui.js');
  const output=path.join(dir,'gniller-fast-inverse.js');
  let code=fs.readFileSync(input,'utf8');
  const original='function getStatUpgradesFromPrestigePoints(_0xa030b2){return _0xa030b2["pow"](statsToPrestigePointsExponent)["floor"]();}';
  if(code.split(original).length!==2 ||
     code.split('statsToPrestigePointsExponent=').length!==2)
    throw Error('Unsupported source: stat-to-prestige inverse formula has changed');
  // Normalized positive layer-2 Decimal: (10^(10^mag))^0.4
  // is represented by (sign=1,layer=2,mag+log10(0.4)).
  // All other cases use the unmodified original formula.
  const optimized='function getStatUpgradesFromPrestigePoints(_0xa030b2){'+
    'if(_0xa030b2.sign===1&&_0xa030b2.layer===2&&Number.isFinite(_0xa030b2.mag)&&_0xa030b2.mag>=16)'+
    'return Decimal.fromComponents(1,2,_0xa030b2.mag+Math.log10(0.4));'+
    'return _0xa030b2["pow"](statsToPrestigePointsExponent)["floor"]();}';
  code=code.replace(original,optimized);
  fs.writeFileSync(output,code);
  console.log(JSON.stringify({input,output,bytes:Buffer.byteLength(code),fastCases:'positive layer=2'}));
} catch(error) {
  console.error('FAST-INVERSE ERROR:',error.message);
  process.exitCode=1;
}
