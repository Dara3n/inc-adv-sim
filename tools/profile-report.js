#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Uso: node tools/profile-report.js <archivo.cpuprofile> [más archivos]');
  process.exit(1);
}
for (const filename of files) {
  try {
    const profile = JSON.parse(fs.readFileSync(filename, 'utf8'));
    const nodes = new Map(profile.nodes.map(node => [node.id, node]));
    const hitCount = new Map();
    for (const id of profile.samples || []) hitCount.set(id, (hitCount.get(id) || 0) + 1);
    const total = [...hitCount.values()].reduce((a,b) => a+b, 0);
    const grouped = new Map();
    for (const [id, count] of hitCount) {
      const node = nodes.get(id);
      if (!node) continue;
      const frame = node.callFrame;
      const name = frame.functionName || '(anonymous)';
      const module = frame.url ? path.basename(frame.url) : '(v8/runtime)';
      const key = name + '\u0000' + module;
      grouped.set(key, (grouped.get(key) || 0) + count);
    }
    const rows = [...grouped].sort((a,b) => b[1] - a[1]);
    console.log('\nPROFILE', filename);
    console.log('Samples:', total, '| duración muestreada:', ((profile.endTime-profile.startTime)/1e6).toFixed(2), 's');
    console.log('  Self %  Samples  Function (file)');
    for (const [key, count] of rows.slice(0, 35)) {
      const [name, module] = key.split('\u0000');
      console.log(String((100*count/total).toFixed(1)).padStart(7)+'% '+String(count).padStart(8)+'  '+name+' ('+module+')');
    }
    console.log('NOTA: porcentajes de muestras propias (self), no tiempo inclusivo. Los números son aproximados.');
  } catch (error) {
    console.error('PROFILE ERROR ('+filename+'): '+error.message);
    process.exitCode = 1;
  }
}
