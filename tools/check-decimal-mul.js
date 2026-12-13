#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.resolve(process.argv[2] || 'incremental-adventures');
function load(filename) {
  const ctx = vm.createContext({});
  ctx.self = ctx;
  vm.runInContext(fs.readFileSync(path.join(dir,filename),'utf8'),ctx,
    {filename:'decimal-library.js',timeout:5000});
  return ctx.Decimal;
}
try {
  const A = load('break_eternity.min.js');
  const B = load('break_eternity-fastmul.min.js');
  const specs=[];
  for(const sign of [-1,1])
    for(const layer of [0,1,2,3])
      for(const mag of [-250,-50,-2,-0.5,0,0.5,1,12,100,1000])
        specs.push([sign,layer,mag]);
  for(const value of [0,1,-1,2,-2,1e-10,1e15,1e100,-1e100])
    specs.push([value]);
  const values = D => specs.map(spec=>spec.length===1
    ? new D(spec[0]) : D.fromComponents(...spec));
  const av=values(A),bv=values(B);
  let count=0;
  for(let i=0;i<av.length;i++)for(let j=0;j<av.length;j++){
    let left,right,leftError,rightError;
    try{left=av[i].mul(av[j]);}catch(error){leftError=error.message;}
    try{right=bv[i].mul(bv[j]);}catch(error){rightError=error.message;}
    if(leftError!==rightError || (!leftError &&
      (!Object.is(left.sign,right.sign) ||
       !Object.is(left.layer,right.layer) ||
       !Object.is(left.mag,right.mag)))){
      console.error('MUL MISMATCH',JSON.stringify({left:specs[i],right:specs[j],
        leftError,rightError,leftResult:left&&[left.sign,left.layer,left.mag],
        rightResult:right&&[right.sign,right.layer,right.mag]}));
      process.exit(1);
    }
    count++;
  }
  console.log('PASS',count,'Decimal multiplication pairs with identical sign, layer and mag');
} catch(error) {
  console.error('MUL CHECK ERROR:',error.message);
  process.exitCode=2;
}
