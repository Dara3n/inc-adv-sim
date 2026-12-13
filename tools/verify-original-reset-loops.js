#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {PrestigeColumns,checkResetSlice}=require('../kernel/prestige-columns.js');

const gameDir=path.resolve(process.argv[2]||'incremental-adventures');
const source=fs.readFileSync(path.join(gameDir,'gniller-reset-seed-hoist.js'),'utf8');
const Decimal=require(path.join(gameDir,'break_eternity.min.js'));
const cases=[
  {name:'prestige',mode:'manual',upper:'_0x387fe8',lower:'_0x3f438f'},
  {name:'a0_0x2e6ede',mode:'auto',upper:'_0x45b7a4',lower:'_0x5910d0'}
];
const zero=new Decimal(0),exponent=new Decimal(2.5);
const cost=stat=>stat.cmp(zero)<=0?zero:stat.pow(exponent).floor();
const count=(s,p)=>s.split(p).length-1;

function closingBrace(code,open){
  let depth=0,quote=null,escaped=false;
  for(let i=open;i<code.length;i++){
    const c=code[i];
    if(quote){
      if(escaped){escaped=false;continue;}
      if(c==='\\'){escaped=true;continue;}
      if(c===quote)quote=null;
      continue;
    }
    if(c==="'"||c==='"'||c===String.fromCharCode(96)){quote=c;continue;}
    if(c==='{')depth++;
    if(c==='}'&&--depth===0)return i;
  }
  throw Error('Unclosed loop');
}
function compileOriginal(t){
  const signature='function '+t.name+'(';
  if(count(source,signature)!==1)
    throw Error('Unsupported original function '+t.name);
  const start=source.indexOf(signature),end=source.indexOf('}function ',start);
  const anchor='let _prestigeResetSeed;for(let '+t.lower+'=0x0;'+
    t.lower+'<'+t.upper+';'+t.lower+'++){';
  const at=source.indexOf(anchor,start);
  if(at<0||at>=end||count(source.slice(start,end),anchor)!==1)
    throw Error('Expected final-game lower reset loop missing for '+t.name);
  const opening=at+anchor.length-1,closing=closingBrace(source,opening);
  if(closing>=end)throw Error('Escaped original function');
  const body=source.slice(at,closing+1);
  // Execute the EXACT emitted minified loop, including guard, Decimal
  // additions, stat zeroing, timestamp propagation and branch ordering.
  const runner=new Function('a0_0x4acd01','Decimal','a0_0x4dab4d',
    'getPrestigePointsFromStatUpgrades',t.upper,body);
  return (rows,upper)=>runner({prestige:rows},Decimal,zero,cost,upper);
}
const originalRunners=cases.map(t=>({...t,run:compileOriginal(t)}));

function chooseDecimal(seed){
  const mode=seed%10;
  if(mode===0)return new Decimal(0);
  if(mode===1)return new Decimal(seed%20+1);
  if(mode===2)return new Decimal(-seed%13);
  if(mode===3)return new Decimal('1e'+(10+seed%20));
  if(mode===4)return Decimal.fromComponents(1,1,100+seed%500);
  if(mode===5)return Decimal.fromComponents(1,2,12+seed%50);
  if(mode===6)return new Decimal(0.125+(seed%150)/10);
  if(mode===7)return new Decimal(50+(seed%100));
  if(mode===8)return Decimal.fromComponents(1,1,20+(seed%20));
  return new Decimal(1);
}
function inputRows(n,seed,flag){
  return Array.from({length:n},(_,i)=>{
    const row=Array(19).fill(0);
    row[0]=chooseDecimal(seed+i*11+1);
    for(let j=1;j<=5;j++)row[j]=chooseDecimal(seed+i*3+j*7);
    row[16]=flag;row[18]=seed*100+i;
    return row;
  });
}
function cloneRows(rows){
  return rows.map(row=>row.map((v,i)=>
    i<=5 ? new Decimal(v):v));
}
function snapshot(rows,upper){
  return {
    rows:JSON.parse(JSON.stringify(rows)),
    components:rows.map((row,i)=>Array.from({length:6},(_,j)=>{
      const x=row[j];
      if(!(x instanceof Decimal))throw Error('Not a Decimal '+i+':'+j);
      return {sign:x.sign,layer:x.layer,mag:x.mag};
    })),
    upperFlagDefined:typeof rows[upper][16]!=='undefined'
  };
}
let checked=0,comparedCells=0,zeroTransfers=0,transfers=0;
for(const t of originalRunners){
  for(const flag of [undefined,null,0,1,'1',2]){
    for(const upper of [1,2,5,11]){
      for(let scenario=0;scenario<5;scenario++){
        const seed=17+scenario*53+upper*9;
        const before=inputRows(14,seed,flag);
        const rows=cloneRows(before);
        const recordBefore=snapshot(rows,upper);
        t.run(rows,upper);
        const record={event:checked+1,upper,mode:t.mode,
          before:recordBefore,after:snapshot(rows,upper)};
        const result=checkResetSlice(record,Decimal);
        if(!result.ok)throw Error('SOURCE_RESET_MISMATCH '+JSON.stringify({
          event:record.event,mode:t.mode,flag,upper,scenario,result
        }));
        const columns=new PrestigeColumns(
          recordBefore.rows,Decimal,recordBefore.components);
        columns.resetLower(upper,t.mode,{
          upperFlagDefined:recordBefore.upperFlagDefined
        });
        // Extra guard: check all lower numeric components by Object.is,
        // beyond JSON text and the verifier's own checks.
        for(let i=0;i<rows.length;i++){
          for(let j=0;j<6;j++){
            const id=columns.index(i,j),v=rows[i][j];
            if(!Object.is(columns.sign[id],v.sign)||
               !Object.is(columns.layer[id],v.layer)||
               !Object.is(columns.mag[id],v.mag))
              throw Error('SOURCE_COMPONENT_MISMATCH '+JSON.stringify({
                mode:t.mode,upper,i,j,scenario
              }));
            comparedCells++;
          }
        }
        checked++;
        if(result.transition.transfers)transfers++;
        else zeroTransfers++;
      }
    }
  }
}
console.log('ORIGINAL_SOURCE_RESET_PASS',JSON.stringify({
  checked,resetsByMode:{manual:checked/2,auto:checked/2},
  comparedCells,transfers,zeroTransfers,
  originalGameLoopSource:'gniller-reset-seed-hoist.js',
  numericImplementation:'original break_eternity and independent SoA storage',
  note:'Comparison against ACTUAL generated minified reset loops; no user save required'
}));
