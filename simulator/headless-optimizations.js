'use strict';

const {createHash}=require('node:crypto');

function rewriteFunction(source, name, rewrite) {
  const signature=`function ${name}(`;
  const start=source.indexOf(signature);
  const end=source.indexOf('}function ',start);
  if(start<0||end<0||source.split(signature).length!==2)
    throw new Error(`Unsupported source for ${name}`);
  return source.slice(0,start)+rewrite(source.slice(start,end))+source.slice(end);
}

function removeAscensionProgress(source) {
  return rewriteFunction(source,'getAvailableAscensionPoints',body=>{
    const first='var _0x5eb07f=_0x447f56["dividedBy"](0x64)["plus"](0x1)["floor"]();var _0x3099d1=0x1;_0x447f56=a0_0x3a7447(_0x447f56,0x64);';
    const row='if(_0x1b775c["cmp"](0x32)>=0x0){_0x447f56=a0_0x3a7447(_0x1b775c,0x64);_0x5eb07f=_0x1b775c["dividedBy"](0x64)["plus"](0x1)["floor"]();_0x3099d1=_0xdfd5df+0x1;}';
    const ui='if((a0_0x5ddff0||a0_0x4acd01["ascentionStartTime"]==a0_0x3cfa97())&&';
    const finish='a0_0x2d8d76=_0x4a2e93;return _0x4a2e93;';
    const displayStart=body.indexOf(ui),displayEnd=body.indexOf(finish,displayStart);
    if([first,row,ui,finish].some(token=>body.split(token).length!==2)||displayEnd<0)
      throw new Error('Unsupported Ascension progress display boundary');
    const display=body.slice(displayStart,displayEnd);
    if(createHash('sha256').update(display).digest('hex')!==
       'b7f5bb375b9217f73dd58080f20541689248e1d96be19760ebfe61a992115e64')
      throw new Error('Unsupported Ascension progress display code');
    return (body.slice(0,displayStart)+body.slice(displayEnd)).replace(first,'').replace(row,'');
  });
}

function optimizeDecimalComparison(source) {
  const original='h.prototype.cmp=function(t){var r=i(t);return this.sign>r.sign?1:this.sign<r.sign?-1:this.sign*this.cmpabs(t)}';
  if(source.split(original).length!==2)throw new Error('Unsupported Decimal comparison source');
  // The supported numbers normalize to layer zero in the pinned Decimal library.
  const scalar=`if(typeof t==='number' && t>=0 && t<=1e6 && (t===0 || t>=1)){
    const sign=t===0?0:1;
    if(this.sign>sign)return 1;
    if(this.sign<sign)return -1;
    const order=this.mag>0?this.layer:-this.layer;
    return this.sign*(order>0?1:order<0?-1:this.mag>t?1:this.mag<t?-1:0);
  }`;
  return source.replace(original,original.replace('function(t){','function(t){'+scalar)
    .replace('this.cmpabs(t)','this.cmpabs(r)'));
}

function optimizeDecimalConstruction(source) {
  const start='function h(t){this.sign=Number.NaN,this.layer=Number.NaN,this.mag=Number.NaN,';
  if(source.split(start).length!==2)throw new Error('Unsupported Decimal constructor source');
  const scalar=`if(t===undefined){this.sign=0;this.layer=0;this.mag=0;return;}
    if(typeof t==='number' && t>=1 && t<9e15){this.sign=1;this.layer=0;this.mag=t;return;}`;
  return source.replace(start,start.replace('function h(t){','function h(t){'+scalar));
}

function optimizeDecimalComponents(source) {
  const original='h.prototype.fromComponents=function(t,r,i){return this.sign=t,this.layer=r,this.mag=i,this.normalize(),this}';
  if(source.split(original).length!==2)throw new Error('Unsupported Decimal component constructor');
  const optimized=`h.prototype.fromComponents=function(t,r,i){
    this.sign=t;this.layer=r;this.mag=i;
    if((t===1||t===-1) && ((r===0&&i>=1/9e15&&i<9e15) ||
         (r>=1&&((i>=16&&i<9e15)||(i<=-16&&i>-9e15))))) return this;
    this.normalize();return this;
  }`;
  return source.replace(original,optimized);
}

function optimizeDecimalPower(source) {
  const start='h.prototype.pow=function(t){';
  if(source.split(start).length!==2)throw new Error('Unsupported Decimal power function');
  // Collapse absLog10().mul(exponent).pow10() for normalized positive operands.
  // Preserve the pinned operation order, including promotion on overflow.
  const power=`if(this.sign===1 && this.mag<9e15 &&
      (this.layer===0?this.mag>=2:(this.layer===1||this.layer===2)&&this.mag>=16)){
    const exponent=typeof t==='number'?t:t instanceof h&&t.sign===1&&t.layer===0?t.mag:0;
    if(exponent>=0.02 && exponent<=8 && exponent!==1){
      if(this.layer<=1){
        const scaled=(this.layer===0?Math.log10(this.mag):this.mag)*exponent;
        if(scaled<309){
          const result=Math.pow(10,scaled);
          if(Number.isFinite(result))return h.fromComponents(1,0,result);
        }
        return h.fromComponents(1,2,Math.log10(scaled));
      }
      const magnitude=this.mag+Math.log10(exponent);
      if(magnitude>=16 && magnitude<9e15)return n(1,2,magnitude);
    }
  }`;
  return source.replace(start,start+power);
}

function replaceVerified(source, original, replacement) {
  if(source.split(original).length!==2)throw new Error(`Unsupported reward source for ${original}`);
  return source.replace(original,replacement);
}

function cacheAscensionAgeFactors(source) {
  return rewriteFunction(source,'a0_0x1343ac',body=>{
    if(createHash('sha256').update(body).digest('hex')!==
       'abc19e334eba1a9315feb14eb38af09399c14f0a44038865440d26fd256bb81c')
      throw new Error('Unsupported Ascension age factor calculation');
    return `var _rewardAgeTimes=[],_rewardAgeFactors=[];
    function _rewardAgeFactor(age,index){
      if(index<256 && _rewardAgeTimes[index]===age)return _rewardAgeFactors[index];
      const elapsedHours=new Decimal(age/3600000);
      const adjusted=age>3600000?elapsedHours.pow(a0_0x2dc894):elapsedHours;
      const factor=a0_0x140ab5.plus(adjusted.times(a0_0x47e4e1));
      if(index<256){_rewardAgeTimes[index]=age;_rewardAgeFactors[index]=factor;}
      return factor;
    }
    function a0_0x1343ac(layer){
      const rows=a0_0x4acd01.ascension;
      let product=a0_0x140ab5;
      if(rows===undefined || rows[layer]===undefined)return product;
      let limit=a0_0x15467f(8)+2;
      if(rows.length<limit)limit=rows.length;
      const clock=a0_0x3cfa97();
      for(let index=layer==0?2:layer+1;index<limit;index++){
        const age=clock-rows[index][9];
        if(age>0)product=product.times(_rewardAgeFactor(age,index));
      }
      return product;`;
  });
}

function cacheAscensionCurves(source) {
  return rewriteFunction(source,'getAvailableAscensionPoints',body=>{
    if(createHash('sha256').update(body).digest('hex')!==
       'd857eb7147f54ff4678335136e53a89407798b0a72eed24c5e5f10d66450fa52')
      throw new Error('Unsupported Ascension reward curve calculation');
    const helpers=`var _rewardDenominators,_rewardScales;
    function _rewardCurve(previous,input){
      if(previous && Object.is(previous.sign,input.sign) && Object.is(previous.layer,input.layer) &&
         Object.is(previous.mag,input.mag))return previous;
      return {sign:input.sign,layer:input.layer,mag:input.mag,values:[]};
    }
    function _rewardDenominator(layer,input){
      return new Decimal(layer).pow(a0_0x1f7a9e.pow(input));
    }
    function _rewardScale(layer,input){
      return new Decimal(0.85).pow(new Decimal(layer).pow(new Decimal(0.5).pow(input)));
    }
    `;
    let updated=replaceVerified(body,'let _0x586ac7=a0_0x1f0b21();',
      `let _0x586ac7=a0_0x1f0b21();
      const _denominators=(_rewardDenominators=_rewardCurve(_rewardDenominators,_0x558ec2)).values;
      const _scales=(_rewardScales=_rewardCurve(_rewardScales,_0x586ac7)).values;`);
    updated=replaceVerified(updated,"new Decimal(_0xdfd5df)['pow'](a0_0x1f7a9e['pow'](_0x558ec2))",
      '(_0xdfd5df<256?(_denominators[_0xdfd5df]??=_rewardDenominator(_0xdfd5df,_0x558ec2)):'+
      '_rewardDenominator(_0xdfd5df,_0x558ec2))');
    updated=replaceVerified(updated,'new Decimal(0.85)["pow"](new Decimal(_0xdfd5df)["pow"](new Decimal(0.5)["pow"](_0x586ac7)))',
      '(_0xdfd5df<256?(_scales[_0xdfd5df]??=_rewardScale(_0xdfd5df,_0x586ac7)):'+
      '_rewardScale(_0xdfd5df,_0x586ac7))');
    return helpers+updated;
  });
}

function reuseRewardFactors(source) {
  // The cache relies on the age coefficients and curve bases being fixed.
  const hash=createHash('sha256').update(source).digest('hex');
  if(hash!=='45280f0a846a81492ad859e3b0ff008544207df6357e8914657f8cc35a9c61d5' &&
     hash!=='faab616f033c535ed4ca16ed9702810c296e2304cc4aedb92e01aa53fd2fbc87')
    throw new Error('Unsupported game source for reward factor caching');
  source=cacheAscensionAgeFactors(source);
  source=cacheAscensionCurves(source);
  // Decimal division multiplies by the reciprocal. Store that value in the
  // existing layer cache so its version check also covers the reciprocal.
  source=replaceVerified(source,'out=a0_0x46929f(layer)["pow"](a0_0x1f7a9e)["pow"](hoistPow);',
    'out=a0_0x46929f(layer)["pow"](a0_0x1f7a9e)["pow"](hoistPow).recip();');
  return replaceVerified(source,'prestigePointsFromPreviousLayer["dividedBy"](getCachedPrestigeDenominator(_0x4001b8,_hoistPow,_denomVersionKey))',
    'prestigePointsFromPreviousLayer.times(getCachedPrestigeDenominator(_0x4001b8,_hoistPow,_denomVersionKey))');
}

function reuseHundredth(source) {
  return replaceVerified(source,'h.prototype.dividedBy=function(t){return this.div(t)}',
    `h.prototype.dividedBy=(function(){
      let hundredth;
      return function(t){
        if(t===100)return this.mul(hundredth??=n(1,0,0.01));
        return this.div(t);
      };
    })()`);
}

const headlessFlags=Object.freeze({
  NO_ASCENSION_PROGRESS:'1', FAST_DECIMAL_CMP:'1', FAST_DECIMAL_CTOR:'1'
});
const tunedFlags=Object.freeze({
  ...headlessFlags, FAST_DECIMAL_COMPONENTS:'1', FAST:'2', FAST_COST_LAYER1:'1', MULTIBUY_OLD_COST:'1'
});
const tunedPowerFlags=Object.freeze({...tunedFlags, FAST_DECIMAL_POW:'1'});
const tunedRewardFlags=Object.freeze({...tunedPowerFlags, CACHE_REWARD_FACTORS:'1'});

module.exports={removeAscensionProgress,optimizeDecimalComparison,
  optimizeDecimalConstruction,optimizeDecimalComponents,optimizeDecimalPower,
  cacheAscensionAgeFactors,reuseRewardFactors,reuseHundredth,
  headlessFlags,tunedFlags,tunedPowerFlags,tunedRewardFlags};
