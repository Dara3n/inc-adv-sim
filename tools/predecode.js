'use strict';
// Replaces static calls to the obfuscator string decoder with JavaScript literals.
// This modifies only a local derived copy of the user's original game source.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.resolve(process.argv[2] || 'incremental-adventures');
const input = path.join(dir, 'gniller-min.js');
const output = path.join(dir, 'gniller-literals.js');

const source = fs.readFileSync(input, 'utf8');
const sandbox = vm.createContext({
  window: {}, atob, btoa,
  document: {}, localStorage: {}, console: {log: () => {}},
  setTimeout() {}, setInterval() {}, clearTimeout() {}, clearInterval() {}
});
// Evaluation initializes the decoder's reordered lookup table.
// It does not initialize a savefile or advance the game.
vm.runInContext(source, sandbox, {filename: input, timeout: 10000});
const decoder = sandbox.a0_0x50e7;
if (typeof decoder !== 'function') throw new Error('Unsupported game source: decoder not found');

const cache = new Map();
let replacements = 0;
const result = source.replace(/a0_0x50e7\('0x([\da-f]+)'\)/g, (original, hex) => {
  let text;
  if (cache.has(hex)) {
    text = cache.get(hex);
  } else {
    text = decoder('0x' + hex);
    if (typeof text !== 'string') throw new Error('Decoder returned non-string for ' + hex);
    cache.set(hex, text);
  }
  replacements++;
  return JSON.stringify(text);
});
if (replacements < 1000) throw new Error('Unexpected game version: too few decoder calls');
fs.writeFileSync(output, result);
console.log(JSON.stringify({input, output, replacements, uniqueStrings: cache.size, originalBytes: Buffer.byteLength(source), generatedBytes: Buffer.byteLength(result)}));
