'use strict';

/**
 * First vertical slice of an independent, data-oriented Incremental
 * Adventures engine. This class owns the numeric components of the six
 * live Prestige slots per row in contiguous Float64Arrays; it does NOT
 * proxy game objects or call any original game function.
 *
 * The "wire" values are retained only for precise differential testing
 * and checkpoint export. A future complete engine can eliminate them.
 */
class PrestigeColumns {
  constructor(rows, Decimal, componentRows = null) {
    if (!Array.isArray(rows) || typeof Decimal !== 'function')
      throw new TypeError('Expected JSON prestige rows and a Decimal constructor');
    if (componentRows !== null &&
        (!Array.isArray(componentRows) || componentRows.length !== rows.length))
      throw new TypeError('Invalid component snapshot');

    this.Decimal = Decimal;
    this.length = rows.length;
    const capacity = rows.length * 6;
    this.sign = new Float64Array(capacity);
    this.layer = new Float64Array(capacity);
    this.mag = new Float64Array(capacity);
    this.wire = new Array(capacity);
    this.tail = new Array(rows.length);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row) || row.length < 19)
        throw new TypeError('Invalid Prestige row '+i+' (needs 19 slots)');
      this.tail[i] = row.slice(6);
      for (let j = 0; j < 6; j++) {
        const id = this.index(i,j), wire = row[j];
        const d = componentRows === null
          ? new Decimal(wire)
          : componentRows[i]?.[j];
        if (!d || typeof d.sign !== 'number' ||
            typeof d.layer !== 'number' || typeof d.mag !== 'number')
          throw new TypeError('Missing Decimal components at '+i+':'+j);
        this.sign[id] = d.sign;
        this.layer[id] = d.layer;
        this.mag[id] = d.mag;
        this.wire[id] = wire;
      }
    }
  }

  index(row,slot) {
    if (!Number.isInteger(row) || row < 0 || row >= this.length ||
        !Number.isInteger(slot) || slot < 0 || slot >= 6)
      throw new RangeError('Invalid Prestige slot '+row+':'+slot);
    return row * 6 + slot;
  }

  // Reconstruct from the EXACT recorded binary64 components. Re-parsing
  // Decimal.toJSON() text can round its magnitude and break exact decisions.
  decimal(row,slot) {
    const id = this.index(row,slot), d = new this.Decimal(0);
    d.sign = this.sign[id];
    d.layer = this.layer[id];
    d.mag = this.mag[id];
    return d;
  }

  setDecimal(row,slot,value) {
    const id = this.index(row,slot);
    if (!value || typeof value.sign !== 'number' ||
        typeof value.layer !== 'number' || typeof value.mag !== 'number')
      throw new TypeError('Not a Decimal');
    this.sign[id] = value.sign;
    this.layer[id] = value.layer;
    this.mag[id] = value.mag;
    this.wire[id] = JSON.parse(JSON.stringify(value));
  }

  // Standalone upper reward for split auto prestige: the original branch
  // has a single Decimal.plus(reward) followed by a timestamp write.
  // Use captured binary64 reward fields; no text-to-Decimal conversion.
  awardUpper(upper,reward,timestamp,mode='auto') {
    if(mode!=='auto'&&mode!=='manualExisting')
      throw new TypeError('Expected existing-row auto/manual Prestige reward');
    this.index(upper,0);
    if (!reward || !['sign','layer','mag'].every(
      key => typeof reward[key] === 'number'))
      throw new TypeError('Expected exact Decimal reward components');
    if (typeof timestamp !== 'number')
      throw new TypeError('Expected original upper-row timestamp');
    const points = new this.Decimal(0);
    points.sign = reward.sign;
    points.layer = reward.layer;
    points.mag = reward.mag;
    const updated = this.decimal(upper,0).plus(points);
    this.setDecimal(upper,0,updated);
    this.tail[upper][18-6]=timestamp;
    return {upper,mode,applied:true};
  }

  row(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.length)
      throw new RangeError('Invalid row');
    const prefix = Array.from({length:6},(_,j)=>this.wire[this.index(index,j)]);
    return prefix.concat(this.tail[index]);
  }

  rows() { return Array.from({length:this.length},(_,i)=>this.row(i)); }

  /**
   * Independently execute ONLY the contiguous lower-row reset portion
   * of the original prestige/manual and split auto-prestige routines.
   *
   * The upper row must already contain the granted Prestige balance and
   * timestamp. This kernel does NOT decide whether a reset should occur,
   * does NOT modify upper-row rewards and does NOT execute nested buyers.
   */
  resetLower(upper,mode,{upperFlagDefined=undefined}={}) {
    if (!Number.isInteger(upper) || upper <= 0 || upper >= this.length)
      throw new RangeError('Expected an unlocked upper layer > 0');
    if (mode !== 'manual' && mode !== 'auto')
      throw new TypeError('Expected manual or auto reset mode');

    const upperTail = this.tail[upper];
    const flag = upperTail[16-6];
    const transfers = mode === 'manual' ? flag == 1 :
      (upperFlagDefined === undefined ? flag !== undefined : upperFlagDefined);
    const zero = new this.Decimal(0);
    let seed = zero;
    if (transfers) {
      seed = this.decimal(upper,0);
      const exponent = new this.Decimal(2.5);
      // Original order: each stat cost is added individually, in order.
      for (let slot = 1; slot <= 5; slot++) {
        const stat = this.decimal(upper,slot);
        const cost = stat.cmp(zero) <= 0 ? zero : stat.pow(exponent).floor();
        seed = seed.plus(cost);
      }
      // The reference creates one new Decimal(seed) for every lower row.
      // Here numeric fields are copied to contiguous storage instead.
      seed = new this.Decimal(seed);
    }
    const timestamp = upperTail[18-6];
    for (let row = 0; row < upper; row++) {
      this.setDecimal(row,0,transfers?seed:zero);
      for (let slot = 1; slot <= 5; slot++)
        this.setDecimal(row,slot,zero);
      this.tail[row][18-6] = timestamp;
    }
    return {upper,mode,transfers,lowerRows:upper};
  }
}

function checkResetSlice(record, Decimal) {
  if (!record || !record.before || !record.after ||
      !Array.isArray(record.before.rows) || !Array.isArray(record.after.rows))
    throw new TypeError('Invalid reset-slice record');
  if(record.mode==='auto' &&
      typeof record.before.upperFlagDefined!=='boolean')
    throw new TypeError('Auto reset needs original upperFlagDefined metadata');
  const columns = new PrestigeColumns(
    record.before.rows,Decimal,record.before.components);
  const transition = columns.resetLower(record.upper,record.mode,{
    upperFlagDefined:record.before.upperFlagDefined
  });
  const computed = columns.rows();
  const expected = record.after.rows;
  if (computed.length !== expected.length)
    return {ok:false,reason:'layer count changed',transition};
  for (let i=0;i<computed.length;i++) {
    if (JSON.stringify(computed[i]) !== JSON.stringify(expected[i]))
      return {ok:false,reason:'serialized row mismatch',row:i,
        transition};
    for (let j=0;j<6;j++) {
      const id=columns.index(i,j), original=record.after.components?.[i]?.[j];
      if (!original || !Object.is(columns.sign[id],original.sign) ||
          !Object.is(columns.layer[id],original.layer) ||
          !Object.is(columns.mag[id],original.mag))
        return {ok:false,reason:'numeric component mismatch',row:i,slot:j,
          transition};
    }
  }
  return {ok:true,transition};
}
function checkUpperRewardSlice(record, Decimal) {
  if (!record || !['auto','manualExisting'].includes(record.mode) ||
      !record.before || !record.after ||
      !Array.isArray(record.before.rows) ||
      !Array.isArray(record.after.rows) ||
      !Array.isArray(record.before.components) ||
      !Array.isArray(record.after.components))
    throw new TypeError('Invalid upper reward record');
  const columns = new PrestigeColumns(
    record.before.rows,Decimal,record.before.components);
  const transition=columns.awardUpper(
    record.upper,record.reward,record.timestamp,record.mode);
  const computed=columns.rows(),expected=record.after.rows;
  if(computed.length!==expected.length)
    return {ok:false,reason:'upper reward layer count changed',transition};
  for(let i=0;i<computed.length;i++){
    if(JSON.stringify(computed[i])!==JSON.stringify(expected[i]))
      return {ok:false,reason:'serialized upper reward row mismatch',
        row:i,transition};
    for(let j=0;j<6;j++){
      const id=columns.index(i,j),actual=record.after.components[i]?.[j];
      if(!actual||
          !Object.is(columns.sign[id],actual.sign)||
          !Object.is(columns.layer[id],actual.layer)||
          !Object.is(columns.mag[id],actual.mag))
        return {ok:false,reason:'upper reward Decimal component mismatch',
          row:i,slot:j,transition};
    }
  }
  return {ok:true,transition};
}
module.exports={PrestigeColumns,checkResetSlice,checkUpperRewardSlice};
