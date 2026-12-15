#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const root=path.resolve(__dirname,'..');
function fixture(name){
  if(name==='fresh')return {heroes:[],lastTimeStamp:1700000000000};
  if(!['recursive','recursive-logs','armory'].includes(name))
    throw Error('Use fixture fresh|recursive|recursive-logs|armory');
  const recursive=name!=='armory';
  const options=Array(30).fill(null);
  options[0]=0;
  options[5]=0;
  options[29]=3;
  const perks=Array(18).fill(1);
  if(recursive){
    options[8]=name==='recursive-logs'?1:0;
    options[10]=name==='recursive-logs'?0:1;
    for(const slot of [5,6,7])perks[slot]=0;
  }
  return {
    heroes:[{name:'Warrior',baseArmor:'5',baseHealing:'0',baseDamage:'100',
      baseHealth:'400',currentHealth:'0',level:'1'}],
    enemies:[],level:'1e12',currentExperience:'1e17',experience:'1e17',
    floor:'1',teamTurn:0,unitTurn:0,tickCounter:0,combatLog:[],highestFloor:'1000',
    lastTimeStamp:1700000000000,tickClock:20000,options,heroAmountMultiplier:'1',
    prestige:Array.from({length:24},()=>[
      '1e20','10','12','10','10','10',...Array(9).fill(1),null,1,1,0
    ]),
    ascension:[['1000','2',...Array(10).fill(1)]],highestAscensionLevel:'1e30',
    perks,perkPoints:'1000',
    ...(recursive?{}:{armory:[...Array(17).fill('0'),'1'],gold:'0'})
  };
}

function execute(args,env){
  const result=spawnSync(process.execPath,args,{
    cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:180000
  });
  if(result.error||result.status!==0){
    const lines=(result.stderr||'').split('\n').filter(line=>line.length<2500);
    throw Error((result.error?.message||[result.stdout,...lines].join('\n')).slice(-7000));
  }
  return result.stdout;
}

if(process.argv[2]==='--fixture'){
  console.log(JSON.stringify(fixture(process.argv[3])));
}else{
  const gameDir=path.resolve(process.argv[2]||path.join(root,'incremental-adventures'));
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ia-synthetic-waves-'));
  try{
    for(const name of ['fresh','recursive','recursive-logs','armory']){
      fs.writeFileSync(path.join(temp,name+'.json'),JSON.stringify(fixture(name))+'\n');
    }
    const engine=path.join(root,'simulator','ia-native-active.js');
    const fresh=execute([engine,gameDir,path.join(temp,'fresh.json')],{
      UI:'0',SAVE:'0',HASH:'1',RNG_SEED:'8128'
    }).split('\n').find(line=>line.startsWith('BENCH '));
    assert.ok(fresh,'Missing fresh-save checkpoint');
    assert.equal(JSON.parse(fresh.slice(6)).state.PL,0);

    const compare=path.join(root,'tools','compare-buyer-wave-traces.js');
    for(const [name,variants] of [
      ['recursive',['chain','direct','multibuy','soa','core','tuned-power','tuned-rewards']],
      ['recursive-logs',['core']],
      ['armory',['chain','soa','core','layer-one','stat-cost-cache','headless','tuned','tuned-power','tuned-rewards']]
    ]){
      for(const variant of variants){
        const longRun=name==='armory'&&(variant==='chain'||variant==='core');
        const output=execute([compare],{
          GAME_DIR:gameDir,SAVE_FILE:path.join(temp,name+'.json'),
          HOURS:longRun?'1':'0.02',RNG_SEED:'8128',
          TRACE_MAX:longRun?'25000':'1000',BUY_VARIANT:variant,
          KEEP_TRACE:'0',DIRECT_CONTEXT:'0'
        });
        const line=output.split('\n').find(line=>line.startsWith('PASS '));
        assert.ok(line,output);
        const result=JSON.parse(line.slice(5));
        assert.ok(result.comparedBuyerWaves>0&&!result.reachedTraceLimit,output);
        if(name!=='armory')assert.ok(result.recursiveWaves>0&&result.maxDepth>1,output);
        if(variant==='soa')assert.ok(result.soaResets[name==='armory'?'auto':'manual']>0,output);
        if(variant==='core')assert.ok(result.soaResets[name==='armory'?'autoCores':'manualCores']>0,output);
        console.log('SYNTHETIC_BUYER_WAVES_PASS',JSON.stringify({name,variant,...result}));
      }
    }
  }finally{
    fs.rmSync(temp,{recursive:true,force:true});
  }
}
