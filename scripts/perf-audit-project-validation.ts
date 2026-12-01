
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {PreviewWorker} from '../src/main/preview-client';
import {sha256} from '../src/core/package';
import {setTimeout as delay} from 'node:timers/promises';
import {newWorld} from '../src/core/world';
import {createBlank} from '../src/core/blank';
import type {EditOp,WorldIssue} from '../src/shared';
import type {PreviewDelta} from '../src/preview-delta';

const game=process.env.SINKING_STAR_GAME;
if(!game||process.argv.length!==3)throw Error('Set SINKING_STAR_GAME and pass the baseline preview-worker.cjs path');
const hash=sha256(fs.readFileSync(path.join(game,'data/levels.package')));
const workers=[path.resolve(process.argv[2]),path.resolve('dist/main/preview-worker.cjs')];

function stats(values:number[]){
  const sorted=values.slice().sort((a,b)=>a-b);
  return {samples:sorted.length,p50:sorted[Math.ceil(sorted.length*.5)-1],p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1)};
}
async function measure(concurrency:PreviewWorker,count:number){
  const world=newWorld(hash,'p13-bench');
  const room=createBlank(hash,world.sourceBuild,16,16);
  world.levels=Array.from({length:count},(_,i)=>{
    const id='level_'+i;
    return {id,title:id,project:i===0?room:{
      format:'sinking-star-project',version:3,sourceHash:hash,sourceBuild:world.sourceBuild,name:id,
      template:'green_metamirror',operations:[],
    }};
  });
  world.map.entries=[{id:'entry',title:'Entry',x:7,y:5,levelId:world.levels[0].id}];
  const checks=(method='validate-background')=>concurrency.request<WorldIssue[]>(method,world);
  const edits=Array.from({length:1024},(_,i)=>({x:20+i%32,y:20+Math.floor(i/32),z:0,solid:true}));
  const paint:EditOp={kind:'terrain',id:0,cells:edits};
  const erase:EditOp={kind:'terrain',id:0,cells:edits.map(cell=>({...cell,solid:false}))};
  const scene=world.id+':level_0';
  let revision=1;
  const first=await concurrency.request<PreviewDelta>('update',{scene,revision,project:room});
  assert.ok(first.full);
  for(const op of [paint,erase]){
    const view=await concurrency.request<PreviewDelta>('update',{scene,baseRevision:revision,revision:++revision,append:[op]});
    assert.equal(view.needsProject,undefined);
  }
  room.operations=[...room.operations,paint,erase];
  const coldStart=performance.now(),firstIssues=await checks(),coldMs=performance.now()-coldStart;
  const checksMs:number[]=[],previewMs:number[]=[],backendMs:number[]=[];
  let lastIssues=firstIssues;
  for(let i=0;i<24;i++){
    const next:EditOp={kind:'terrain',id:0,cells:[{x:20+i%12,y:20+Math.floor(i/12),z:0,solid:true}]};
    const start=performance.now();
    const validation=checks().then(out=>{checksMs.push(performance.now()-start);return out;});
    await delay(8);
    const previewStart=performance.now();
    const delta=await concurrency.request<PreviewDelta>('update',{scene,baseRevision:revision,revision:++revision,append:[next]});
    previewMs.push(performance.now()-previewStart);
    backendMs.push(delta.milliseconds);
    assert.ok(delta.chunks?.length);
    lastIssues=await validation;
    room.operations=[...room.operations,next];
  }
  const revised=await checks();
  assert.deepEqual(revised,await checks('validate'));
  return {coldMs,validation:stats(checksMs),preview:stats(previewMs),backend:stats(backendMs),digest:sha256(JSON.stringify([lastIssues,revised]))};
}
for(const count of [16,17,52,100]){
  let expected:string|undefined;
  for(const variant of workers){
    const worker=new PreviewWorker(game,variant);
    try{
      const info=await measure(worker,count);
      assert.equal(info.digest,expected??=info.digest);
      const row={variant:variant===workers[0]?'before':'after',count,...info};
      console.log(JSON.stringify(row));
    }finally{await worker.dispose();}
  }
}
