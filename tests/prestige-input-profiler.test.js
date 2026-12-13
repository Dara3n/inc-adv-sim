'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createPrestigeInputProfiler} = require('../simulator/prestige-input-profiler');
const decimal = mag => ({sign:1,layer:0,mag});
function state(mags) {
  return {
    prestige: mags.map((mag,i) => [decimal(mag),decimal(i),0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,i]),
    floor:decimal(1),level:decimal(1),ascension:[],finishedAscensionRecovery:false
  };
}
test('observes changed prefixes and untouched suffixes without mutating state', () => {
  const p = createPrestigeInputProfiler(), s=state([1,2,3,4,5]);
  const before=JSON.stringify(s);
  p.observe(s,[false],[1]);
  assert.equal(JSON.stringify(s), before);
  s.prestige[0][0]=decimal(10);
  s.prestige[1][0]=decimal(20);
  p.observe(s,[false],[1]);
  let o=p.summary();
  assert.equal(o.changedPrefix,1);
  assert.equal(o.totalUnchangedSuffixRows,3);
  assert.equal(o.totalReusableCandidateSuffixRows,3);
  assert.equal(o.changedRows,2);
  assert.equal(o.sameParameters,1);
  p.observe(s,[false],[1]);
  o=p.summary();
  assert.equal(o.sameRowsAndParameters,1);
  assert.equal(o.totalReusableCandidateSuffixRows,8);
});
test('global changes conservatively veto candidate reuse', () => {
  const p=createPrestigeInputProfiler(),s=state([1,2,3]);
  p.observe(s,[],[1]);
  s.prestige[0][0]=decimal(9);
  p.observe(s,[],[2]);
  const o=p.summary();
  assert.equal(o.totalUnchangedSuffixRows,2);
  assert.equal(o.totalReusableCandidateSuffixRows,0);
});
test('layer count change invalidates index-aligned suffix', () => {
  const p=createPrestigeInputProfiler(),s=state([1,2,3]);
  p.observe(s,[],[]);
  s.prestige.push([decimal(4)]);
  p.observe(s,[],[]);
  assert.equal(p.summary().layerCountChanges,1);
  assert.equal(p.summary().totalUnchangedSuffixRows,0);
});
test('sampling is bounded; updates to an existing Decimal object are seen', () => {
  const p=createPrestigeInputProfiler({maxSamples:2,sampleEvery:2}),s=state([1,2]);
  p.observe(s,[],[]);
  p.observe(s,[],[]);
  s.prestige[1][0].mag=55;
  p.observe(s,[],[]);
  p.observe(s,[],[]);
  p.observe(s,[],[]);
  const o=p.summary();
  assert.equal(o.totalCalls,5);
  assert.equal(o.sampledCalls,2);
  assert.equal(o.changedContiguousNonPrefix,1);
});
test('argument changes make otherwise unchanged inputs ineligible', () => {
  const p=createPrestigeInputProfiler(),s=state([1,2]);
  p.observe(s,[false],[]);
  p.observe(s,[true],[]);
  const o=p.summary();
  assert.equal(o.allRowsUnchanged,1);
  assert.equal(o.sameRowsAndParameters,0);
  assert.equal(o.totalReusableCandidateSuffixRows,0);
});
test('invalid sampling parameters are rejected', () => {
  assert.throws(() => createPrestigeInputProfiler({sampleEvery:0}));
  assert.throws(() => createPrestigeInputProfiler({maxSamples:1.5}));
});
