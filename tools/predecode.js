'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function main() {
  const dir = path.resolve(process.argv[2] || 'incremental-adventures');
  const input = path.join(dir, 'gniller-min.js');
  const output = path.join(dir, 'gniller-literals.js');
  const source = fs.readFileSync(input, 'utf8');

  // Evaluate the lookup table and decoder only: the full game requires
  // Decimal and many browser APIs that are irrelevant for this transformation.
  const decoderStart = source.indexOf('const a0_0x50e7=');
  const decoderEnd = source.indexOf('const a0_0x754910=', decoderStart);
  if (decoderStart < 0 || decoderEnd < 0 || decoderEnd - decoderStart > 10000) {
    throw new Error('Unsupported game source: decoder boundaries not found');
  }
  const sandbox = vm.createContext({
    window: {}, atob, btoa,
    console: {log() {}, warn() {}, error() {}}
  });
  vm.runInContext(source.slice(0, decoderEnd), sandbox, {
    filename: 'decoder-bootstrap.js', timeout: 5000
  });
  // Top-level const declarations are lexical, not sandbox object properties.
  const decoder = vm.runInContext('a0_0x50e7', sandbox);
  if (typeof decoder !== 'function') throw new Error('Unsupported game source: decoder not found');

  const cache = new Map();
  let replacements = 0;
  const result = source.replace(/a0_0x50e7\('0x([\da-f]+)'\)/g, (original, hex) => {
    let decoded = cache.get(hex);
    if (decoded === undefined) {
      decoded = decoder('0x' + hex);
      if (typeof decoded !== 'string') throw new Error('Non-string decoder output for 0x' + hex);
      cache.set(hex, decoded);
    }
    replacements++;
    return JSON.stringify(decoded);
  });
  if (replacements < 1000) throw new Error('Unexpected game version: too few decoder calls');
  fs.writeFileSync(output, result);
  console.log(JSON.stringify({
    input, output, replacements, uniqueStrings: cache.size,
    originalBytes: Buffer.byteLength(source), generatedBytes: Buffer.byteLength(result)
  }));
}

try {
  main();
} catch (error) {
  // Avoid displaying an entire minified source line in error stacks.
  console.error('PREDECODE ERROR:', error.message);
  process.exitCode = 1;
}
