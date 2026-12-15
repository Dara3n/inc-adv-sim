'use strict';

/**
 * First vertical slice of an independent, data-oriented Incremental
 * Adventures engine. This class owns the numeric components of the six
 * live Prestige slots per row in contiguous Float64Arrays; it does NOT
 * proxy game objects or call any original game function.
 *
 * Recorded checkpoints retain their original serialized slot values.
 * Live transitions read and write the numeric columns directly.
 */
class PrestigeColumns {
  static fromLiveRows(rows,Decimal){
    try{
      return new PrestigeColumns(rows,Decimal,rows,false);
    }catch(error){
      if(error instanceof TypeError)return null;
      throw error;
    }
  }

  constructor(rows, Decimal, componentRows = null, keepWire = true) {
    if (!Array.isArray(rows) || typeof Decimal !== 'function')
      throw new TypeError('Expected JSON prestige rows and a Decimal constructor');
    if (componentRows !== null &&
        (!Array.isArray(componentRows) || componentRows.length !== rows.length))
      throw new TypeError('Invalid component snapshot');

    this.Decimal = Decimal;
    this.length = rows.length;
    this.sign = new Float64Array(0);
    this.layer = new Float64Array(0);
    this.mag = new Float64Array(0);
    this.wire = keepWire ? new Array(rows.length*6) : null;
    this.tail = [];
    this.loadRows(rows,componentRows,rows.length);
  }

  reserve(rows) {
    const capacity=this.sign.length;
    if(capacity>=rows*6)return;
    const size=Math.max(rows*6,capacity*2,24);
    for(const field of ['sign','layer','mag']){
      const next=new Float64Array(size);
      next.set(this[field]);
      this[field]=next;
    }
  }

  loadRows(rows,componentRows,length) {
    this.reserve(length);
    this.length=length;
    for (let i = 0; i < length; i++) {
      const row = rows[i];
      if (!Array.isArray(row) || row.length < 19)
        throw new TypeError('Invalid Prestige row '+i+' (needs 19 slots)');
      const tail=this.tail[i]??=[];
      tail.length=row.length-6;
      for(let j=6;j<row.length;j++){
        if(j in row)tail[j-6]=row[j];
        else delete tail[j-6];
      }
      for (let j = 0; j < 6; j++) {
        const id = this.index(i,j), cell = row[j];
        const d = componentRows === null
          ? new this.Decimal(cell)
          : componentRows[i]?.[j];
        if (!d || typeof d.sign !== 'number' ||
            typeof d.layer !== 'number' || typeof d.mag !== 'number')
          throw new TypeError('Missing Decimal components at '+i+':'+j);
        this.sign[id] = d.sign;
        this.layer[id] = d.layer;
        this.mag[id] = d.mag;
        if(this.wire)this.wire[id] = cell;
      }
    }
    this.tail.length=length;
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
    if(this.wire)this.wire[id] = JSON.parse(JSON.stringify(value));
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

  /**
   * Numeric/metadata initialization of a newly unlocked manual Prestige
   * layer. Matches the original new-row assignments, but not the
   * subsequent a0_0x42cec0() refresh calls or global clock effects.
   *
   * options is mutated only if the caller opts into modeling the game's
   * nested options[21][upper] initialization. Do not pass reference
   * engine objects to the independent kernel.
   */
  appendNewLayer(reward,perks,{now,options=null}={}) {
    if(!reward||!['sign','layer','mag'].every(
      key=>typeof reward[key]==='number')||
       !Array.isArray(perks)||perks.length<4||
       perks.slice(0,4).some(v=>typeof v!=='boolean')||
       typeof now!=='number')
      throw new TypeError('Expected exact reward, four resolved perks, numeric time');
    const upper=this.length;
    if(upper>0&&options!==null&&!Array.isArray(options))
      throw new TypeError('Expected options array');
    this.reserve(upper+1);
    const zero=new this.Decimal(0);
    const points=new this.Decimal(0);
    points.sign=reward.sign;
    points.layer=reward.layer;
    points.mag=reward.mag;
    const [p0,p1,p2,p3]=perks;
    const row=new Array(19);
    row[0]=points;
    for(let i=1;i<=5;i++)row[i]=zero;
    row[6]=upper<2&&p0?1:0;
    row[7]=p0&&upper<8?1:0;
    for(let i=8;i<=12;i++)row[i]=p0?1:0;
    row[13]=p0&&upper<7&&
      (upper===0||this.tail[upper-1][13-6]==1)?1:0;
    row[14]=p1?1:0;
    // Slots 15, 16, 17 are intentionally UNDEFINED unless set.
    if(p2)row[16]=1;
    if(p2&&p3)row[17]=1;
    row[18]=now;
    this.length++;
    this.tail.push(row.slice(6));
    for(let i=0;i<6;i++)this.setDecimal(upper,i,row[i]);

    let initializedOption=false;
    if(upper>0&&options!==null){
      if(!Array.isArray(options[21]))options[21]=[];
      if(options[21][upper]===undefined){
        options[21][upper]=[-1,1,1,1,1,1];
        initializedOption=true;
      }
    }
    return {upper,created:true,initializedOption};
  }

  row(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.length)
      throw new RangeError('Invalid row');
    const prefix = Array.from({length:6},(_,j)=>this.wire?
      this.wire[this.index(index,j)]:this.decimal(index,j));
    return prefix.concat(this.tail[index]);
  }

  rows() { return Array.from({length:this.length},(_,i)=>this.row(i)); }

  serializeRows() {
    return Array.from({length:this.length},(_,row)=>{
      const values=Array.from({length:6},(_,slot)=>this.decimal(row,slot));
      return values.concat(this.tail[row]);
    });
  }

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
function writeLiveLowerReset(columns,upper,rows,zero,transfers){
  const timestamp=rows[upper][18];
  for(let i=0;i<upper;i++){
    const row=rows[i];
    row[0]=transfers?columns.decimal(i,0):zero;
    for(let slot=1;slot<=5;slot++)row[slot]=zero;
    row[18]=timestamp;
  }
}

// One workspace per simulator. Refresh from live rows at every handoff
// because the original buyer can change rows between compact transitions.
function createLivePrestigeColumns(){
  let columns;
  return (rows,Decimal,length=rows.length)=>{
    try{
      if(columns?.Decimal!==Decimal)columns=new PrestigeColumns([],Decimal,[],false);
      columns.loadRows(rows,rows,length);
      return columns;
    }catch(error){
      if(error instanceof TypeError)return null;
      throw error;
    }
  };
}

function resetLivePrestigeRows(mode,upper,rows,Decimal,zero,readColumns=createLivePrestigeColumns()){
  if(!Array.isArray(rows)||!Number.isInteger(upper)||upper<=0||upper>=rows.length)
    return false;
  const columns=readColumns(rows,Decimal,upper+1);
  if(!columns)return false;
  const {transfers}=columns.resetLower(upper,mode);
  writeLiveLowerReset(columns,upper,rows,zero,transfers);
  return true;
}

module.exports={PrestigeColumns,checkResetSlice,checkUpperRewardSlice,
  createLivePrestigeColumns,resetLivePrestigeRows,writeLiveLowerReset};
