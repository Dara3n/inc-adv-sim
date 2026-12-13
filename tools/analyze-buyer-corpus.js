#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const readline=require('node:readline');
const {createHash}=require('node:crypto');

const filename=path.resolve(process.argv[2]||'buyer-corpus.jsonl');
const hash=json=>createHash('sha256').update(json).digest('hex');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const buckets={'0':0,'1':0,'2-4':0,'5-9':0,'10-19':0,'20-49':0,'50+':0};
const bin=n=>n===0?'0':n===1?'1':n<5?'2-4':n<10?'5-9':n<20?'10-19':n<50?'20-49':'50+';

async function main(){
  if(!fs.existsSync(filename))throw Error('Missing trace file: '+filename);
  const input=readline.createInterface({
    input:fs.createReadStream(filename,{encoding:'utf8'}),crlfDelay:Infinity
  });
  const result={events:0,afterHashVerified:0,beforeHashVerified:0,
    unchangedSaves:0,changedSaves:0,addedLayers:0,removedLayers:0,
    layerCountIncreased:0,layerCountDecreased:0,
    changedBalances:0,changedStats:0,changedMetadata:0,
    floorChanged:0,changedRowCount:0,maxChangedRows:0,
    contiguousChangedWaves:0,prefixChangedWaves:0,noncontiguousChangedWaves:0,
    touchedLayerBuckets:buckets,firstEvent:null,lastEvent:null};
  let previous=null;
  for await (const line of input){
    if(!line.trim())continue;
    const event=JSON.parse(line);
    if(!event.beforeState || !event.state)
      throw Error('Trace event '+event.event+' lacks beforeState/state. Set BUY_TRACE_FULL=1 and BUY_TRACE_BEFORE=1');
    const beforeJson=JSON.stringify(event.beforeState);
    const afterJson=JSON.stringify(event.state);
    if(event.beforeSHA256!==hash(beforeJson) || event.sha256!==hash(afterJson))
      throw Error('Trace SHA-256 mismatch at event '+event.event);
    result.beforeHashVerified++;
    result.afterHashVerified++;
    if(previous!==null && event.event!==previous+1)
      throw Error('Missing or out-of-order wave event '+event.event);
    if(result.firstEvent===null)result.firstEvent=event.event;
    result.lastEvent=event.event;
    previous=event.event;
    result.events++;
    if(beforeJson===afterJson)result.unchangedSaves++;
    else result.changedSaves++;

    const oldRows=event.beforeState.prestige||[];
    const newRows=event.state.prestige||[];
    if(newRows.length>oldRows.length){
      result.addedLayers+=newRows.length-oldRows.length;
      result.layerCountIncreased++;
    }else if(oldRows.length>newRows.length){
      result.removedLayers+=oldRows.length-newRows.length;
      result.layerCountDecreased++;
    }
    if(!eq(event.beforeState.floor,event.state.floor))result.floorChanged++;

    let touched=0,firstChanged=-1,lastChanged=-1;
    const markChanged=i=>{touched++;if(firstChanged<0)firstChanged=i;lastChanged=i;};
    for(let i=0;i<Math.max(oldRows.length,newRows.length);i++){
      const a=oldRows[i],b=newRows[i];
      if(!a||!b){
        if(!eq(a,b))markChanged(i);
        continue;
      }
      let changed=false;
      if(!eq(a[0],b[0])){result.changedBalances++;changed=true;}
      for(let j=1;j<=5;j++){
        if(!eq(a[j],b[j])){result.changedStats++;changed=true;}
      }
      // Note: changes in metadata (e.g., reset timestamp / passive flag)
      // count as affected rows, not purchased-stat updates.
      for(let j=6;j<Math.max(a.length,b.length);j++){
        if(!eq(a[j],b[j])){result.changedMetadata++;changed=true;}
      }
      if(changed)markChanged(i);
    }
    if(touched>0){
      if(touched===lastChanged-firstChanged+1){
        result.contiguousChangedWaves++;
        if(firstChanged===0)result.prefixChangedWaves++;
      }else result.noncontiguousChangedWaves++;
    }
    buckets[bin(touched)]++;
    result.changedRowCount+=touched;
    result.maxChangedRows=Math.max(result.maxChangedRows,touched);
  }
  if(!result.events)throw Error('Trace contains no events');
  result.meanChangedRows=result.changedRowCount/result.events;
  console.log('BUYER_CORPUS_SUMMARY',JSON.stringify(result));
  console.log('LIMITATIONS','Root buyer snapshots only. No hidden runtime globals, in-call histories or standalone replay; do not publish private save traces.');
}
main().catch(error=>{console.error('BUYER CORPUS ERROR:',error.message);process.exitCode=1;});
