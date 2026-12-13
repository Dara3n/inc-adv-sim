'use strict';

// Read-only diagnostic of inputs seen by the expensive original Prestige
// routine. It measures opportunities; it DOES NOT authorize caching.
function createPrestigeInputProfiler(options = {}) {
  const maxSamples = options.maxSamples ?? 20000;
  const sampleEvery = options.sampleEvery ?? 1;
  if (!Number.isInteger(maxSamples) || maxSamples < 1 || maxSamples > 1000000 ||
      !Number.isInteger(sampleEvery) || sampleEvery < 1 || sampleEvery > 1000000) {
    throw Error('maxSamples and sampleEvery must be integers in [1,1000000]');
  }
  let previous = null;
  const metrics = {
    totalCalls: 0, sampledCalls: 0, samplePairComparisons: 0,
    sameRowsAndParameters: 0, sameParameters: 0, layerCountChanges: 0,
    changedPrefix: 0, changedContiguousNonPrefix: 0, changedScattered: 0,
    allRowsUnchanged: 0, totalRowsCompared: 0,
    totalUnchangedRows: 0, totalUnchangedSuffixRows: 0,
    totalReusableCandidateSuffixRows: 0,
    changedRows: 0, maxChangedRows: 0,
    changedRowsHistogram: {'0':0, '1':0, '2-4':0, '5-9':0,
      '10-19':0, '20-49':0, '50+':0}
  };
  function bucket(n) {
    return n === 0 ? '0' : n === 1 ? '1' : n < 5 ? '2-4' :
      n < 10 ? '5-9' : n < 20 ? '10-19' : n < 50 ? '20-49' : '50+';
  }
  function observe(state, args, modifiers) {
    metrics.totalCalls++;
    if ((metrics.totalCalls - 1) % sampleEvery !== 0 ||
        metrics.sampledCalls >= maxSamples) return;

    // Copy values, not mutable Decimal/row references. Include every row
    // field so changes to metadata also invalidate the candidate suffix.
    const rows = (state.prestige || []).map(row => JSON.stringify(row));
    const params = JSON.stringify({
      args, floor: state.floor, level: state.level,
      highestAscensionLevel: state.highestAscensionLevel,
      finishedAscensionRecovery: state.finishedAscensionRecovery,
      ascension: state.ascension, modifiers
    });
    metrics.sampledCalls++;
    const current = {rows, params};
    if (previous !== null) {
      metrics.samplePairComparisons++;
      const sameParameters = previous.params === params;
      if (sameParameters) metrics.sameParameters++;
      const equalLength = previous.rows.length === rows.length;
      if (!equalLength) metrics.layerCountChanges++;
      let changed = 0, first = -1, last = -1, equal = 0;
      if (equalLength) {
        for (let i=0; i<rows.length; i++) {
          if (previous.rows[i] === rows[i]) equal++;
          else {
            changed++;
            if (first < 0) first = i;
            last = i;
          }
        }
      } else {
        changed = Math.max(rows.length, previous.rows.length);
      }
      // A new/removed layer invalidates all suffix indices conservatively.
      let suffix = 0;
      if (equalLength) {
        while (suffix < rows.length &&
               rows[rows.length-1-suffix] === previous.rows[rows.length-1-suffix]) suffix++;
      }
      if (changed === 0) metrics.allRowsUnchanged++;
      if (changed === 0 && sameParameters) metrics.sameRowsAndParameters++;
      if (changed > 0 && equalLength) {
        if (first === 0 && changed === last + 1) metrics.changedPrefix++;
        else if (changed === last - first + 1) metrics.changedContiguousNonPrefix++;
        else metrics.changedScattered++;
      }
      metrics.totalRowsCompared += rows.length;
      metrics.totalUnchangedRows += equal;
      metrics.totalUnchangedSuffixRows += suffix;
      if (sameParameters) metrics.totalReusableCandidateSuffixRows += suffix;
      metrics.changedRows += changed;
      metrics.maxChangedRows = Math.max(metrics.maxChangedRows, changed);
      metrics.changedRowsHistogram[bucket(changed)]++;
    }
    previous = current;
  }
  function summary() {
    return {
      ...metrics, maxSamples, sampleEvery,
      potentialSameParameterSuffixFraction: metrics.totalRowsCompared ?
        metrics.totalReusableCandidateSuffixRows / metrics.totalRowsCompared : 0,
      note: 'Observational upper bound only. Hidden runtime inputs and side effects are not fully tracked; do not treat as a safe cache key.'
    };
  }
  return {observe, summary};
}
module.exports = {createPrestigeInputProfiler};
