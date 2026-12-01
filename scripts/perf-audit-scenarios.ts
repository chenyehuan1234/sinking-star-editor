import {strict as assert} from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {BoxGeometry,Group,InstancedMesh,Mesh,MeshBasicMaterial,Ray,Vector3} from 'three';
import {GamePackage,sha256} from '../src/core/package';
import {ExeReflection} from '../src/core/reflection';
import {PropertyCodec} from '../src/core/properties';
import {parseEntities,writeEntities,type EntityFile} from '../src/core/entities';
import {applyTerrain} from '../src/core/terrain';
import {UnifiedNativeWorldEngine} from '../src/core/native-world-v5';
import {nativeDocument,nativeWorkbench} from '../src/native-project';
import type {NativeWorldProject} from '../src/v08-types';
import {diffPreview,mergePreview,type PreviewDelta,type PreviewRequest} from '../src/preview-delta';
import {TerrainChunks} from '../src/renderer/terrain-chunks';
import {defaultDisplay} from '../src/renderer/scene-display';
import {EditorService} from '../src/main/service';
import type {EditOp,LevelView,TerrainOp,Vec3,WorldProject} from '../src/shared';
import {setTimeout as wait} from 'node:timers/promises';
import {LatestValidation} from '../src/renderer/latest-validation';
import {LatestPointerFrame} from '../src/renderer/latest-pointer-frame';
import {PreviewSession} from '../src/renderer/preview-session';
import {SceneModelBatches} from '../src/renderer/scene-model-batches';
import {VoxelIndex} from '../src/terrain-edit';
import {createBlank} from '../src/core/blank';
import * as replay from '../src/core/project';
import type {ProjectReplayCheckpoint} from '../src/core/project';

const root=process.env.SINKING_STAR_GAME;
if(!root)throw Error('Set SINKING_STAR_GAME to the Steam installation');
const baseline=process.env.SSTAR_AUDIT_VARIANT==='before';
const selection=process.argv.slice(2),results:object[]=[];
const wants=(id:string)=>!selection.length||selection.includes(id);
const packagePath=path.join(root,'data/levels.package');
const pkg=new GamePackage(fs.readFileSync(packagePath));
const codec=new PropertyCodec(new ExeReflection(fs.readFileSync(path.join(root,'sinking_star.exe'))));
const sourceHash=sha256(pkg.buffer);
const fixture=(overrides:Partial<LevelView>={}):LevelView=>({name:'perf-audit',typeCount:0,manifest:'',entities:[],...overrides});
const resultHash=(data:unknown)=>sha256(JSON.stringify(data));

async function sample<T>(name:string,count:number,run:(i:number)=>T|Promise<T>,digest:(value:T)=>string,hooks?:{prepare:()=>void}){
  global.gc?.();
  const startMemory=process.memoryUsage().external;
  let externalGrowth=0,output=await run(-1);
  const samples:number[]=[];
  for(let i=0;i<count;i++){
    hooks?.prepare();
    const started=performance.now();
    output=await run(i);
    samples.push(performance.now()-started);
    externalGrowth=Math.max(externalGrowth,process.memoryUsage().external-startMemory);
  }
  samples.sort((a,b)=>a-b);
  const q=(fraction:number)=>samples[Math.ceil(fraction*samples.length)-1];
  results.push({name,samples:count,p50:q(.5),p95:q(.95),max:samples.at(-1),externalGrowth,digest:digest(output)});
}

if(wants('P11')){
  const source=parseEntities(pkg.get('data-common/3d_intro_heroes.entities'));
  const proto=source.records.find(record=>record.type==='Wall_Set'&&Number(codec.get(record,'wall_data.bits.count'))===1)!;
  const records=Array.from({length:10000},(_,i)=>codec.patch({...proto,id:1048576+i},{
    'position.x':i%100-50,'position.y':Math.floor(i/100)-50,'position.z':0,
    'wall_data.corner.x':0,'wall_data.corner.y':0,'wall_data.corner.z':0,
  }));
  const run=(cells:TerrainOp['cells'])=>{
    const file:EntityFile={...source,records:records.slice()};
    applyTerrain(pkg,codec,file,{kind:'terrain',id:0,cells});
    return file;
  };
  const erase=Array.from({length:1024},(_,i)=>({x:i%32-16,y:Math.floor(i/32)-16,z:0,solid:false}));
  await sample('P11 native codec, 10k records, delete 32×32',11,()=>run(erase),f=>sha256(writeEntities(f)));
  await sample('P11 native codec, 10k records, delete 1 cell',23,()=>run(erase.slice(0,1)),f=>sha256(writeEntities(f)));
}

if(wants('P01')){
  const entities=Array.from({length:40000},(_,id)=>({id,type:'Rock'} as LevelView['entities'][number]));
  const level=fixture({entities,terrain:[{x:-1,y:0,z:0}]});
  const delta:PreviewDelta={scene:'audit',baseRevision:1,revision:2,milliseconds:0,chunks:[['-1,0,0',[{x:-2,y:0,z:0}]]]};
  await sample('P01 merge, 40k entities, one terrain chunk',301,()=>mergePreview(level,delta,1),resultHash);
}

if(wants('P02')){
  const root=new Group(),chunks=new TerrainChunks(root),d=defaultDisplay();
  const terrain=Array.from({length:32768},(_,i)=>({x:i%32-16,y:Math.floor(i/32)%32,z:Math.floor(i/1024)-16,
    ...i%41===0?{colors:{4:'#44bb88'}}:{}}));
  const level=fixture({terrain});
  chunks.update(level,d,0,true,false);
  const initial=[...root.children];
  await sample('P02 Three.js, 32k cells, reused mesh chunks',93,()=>{
    chunks.update(level,d,0,true,false);
    return root.children;
  },meshes=>{
    assert.deepEqual(meshes,initial);
    return resultHash(meshes.map(mesh=>Array.from((mesh as InstancedMesh).instanceMatrix.array)));
  });
  chunks.dispose();
}

if(wants('P07')){
  const engine=new UnifiedNativeWorldEngine(pkg,codec,sourceHash,'benchmark');
  const legacy:NativeWorldProject={format:'sinking-star-native-world',version:4,id:'0123456789ab',name:'audit',
    sourceHash,sourceBuild:'benchmark',base:'overworld',edits:{},levelEdits:{},assignments:[]};
  const project=nativeDocument(nativeWorkbench(legacy,engine.index(legacy)));
  const windows:string[]=[];
  const run=(i:number)=>{
    const x=10+5*i,y=32+i%3*7;
    const bounds={min:[x-15,y-12,-15] as Vec3,max:[x+15,y+12,18] as Vec3};
    return engine.region({project,cellId:'world',session:project.id,revision:i+2,bounds,overview:i%3===0});
  };
  await sample('P07 original world, distinct windows',15,i=>{
    const result=run(i);
    if(i>=0)windows.push(resultHash(result.view));
    return result;
  },()=>resultHash(windows));
}

if(wants('P12')){
  const service=new EditorService(path.resolve('workspace/perf-audit'));
  const stat=fs.statSync(packagePath);
  Object.assign(service,{gamePath:root,pkg,sourceHash,stamp:stat.size+':'+stat.mtimeMs});
  await sample('P12 complete SHA-256, original levels.package',9,()=>service.verifySourceHash(),()=>sourceHash,{prepare:()=>global.gc?.()});
  const names=pkg.entries.map(entry=>entry.name);
  await sample('P12 original package, ordered lookups of all entries',15,()=>{
    let check=0;
    for(const name of names){const data=pkg.get(name);check+=data.length+(data[0]??0);}
    return check;
  },resultHash);
  const middle=names[Math.floor(names.length/2)];
  const changes=new Map([[middle,pkg.get(middle)],['data-common/perf-audit-new.txt',Buffer.from('read-only test')]]);
  await sample('P12 rebuild, one replacement and one addition',5,()=>pkg.rebuild(changes),sha256,{prepare:()=>global.gc?.()});
}


if(wants('P03')){
  const count=12;
  await sample('P03 synthetic slow FIFO validator, 12 checks to latest applied result',9,async()=>{
    let calls=0,tail:Promise<unknown>=Promise.resolve();
    const run=(index:number)=>{
      calls++;
      const done=tail.then(async()=>{await wait(8);return index;});
      tail=done;
      return done;
    };
    const queue=new LatestValidation<number>();
    const jobs=Array.from({length:count},(_,i)=>baseline?run(i):queue.submit(()=>run(i)));
    const value=await jobs.at(-1);
    assert.equal(calls,baseline?count:2);
    return value;
  },resultHash);
}

if(wants('P04')){
  const count=12,payload={world:{} as WorldProject};
  await sample('P04 synthetic slow preview backend, 12 windows to latest ACK',9,async()=>{
    let calls=0;
    const send=(name:string)=>async(request:PreviewRequest)=>{
      calls++;
      await wait(8);
      return diffPreview(null,fixture({name}),request);
    };
    // The pre-optimization code reads the last range when each queued job starts.
    const session=new PreviewSession({previewUpdate:send('window '+(count-1))});
    const first=session.request('overworld',payload);
    const rest=Array.from({length:count-1},(_,i)=>baseline?session.request('overworld',payload):
      session.requestViewport('overworld',payload,send('window '+(i+1))));
    const latest=await rest.at(-1);
    await first;
    assert.equal(calls,baseline?count:2);
    return latest;
  },resultHash);
}

if(wants('P05')){
  const terrain=new VoxelIndex(Array.from({length:80*80},(_,i)=>({x:i%80,y:Math.floor(i/80),z:0})));
  const ray=new Ray(new Vector3(),new Vector3(0,0,-1));
  await sample('P05 passive pointer, 16 events across one frame, terrain ray work',101,()=>{
    let calls=0,hit:Vec3|undefined,tick:FrameRequestCallback|undefined;
    const read=(at:number)=>{
      calls++;
      ray.origin.set(at%80,Math.floor(at/80),10);
      hit=terrain.hit(ray)?.cell;
    };
    const queue=new LatestPointerFrame(read,callback=>{tick=callback;return 1;},()=>{tick=undefined;});
    for(let i=0;i<16;i++)if(baseline)read(2*80+i);else queue.push(2*80+i);
    tick?.(0);
    assert.equal(calls,baseline?16:1);
    return hit;
  },resultHash);
}

if(wants('P06')){
  const source=new Group(),models=new SceneModelBatches(source),geometry=new BoxGeometry(),material=new MeshBasicMaterial();
  for(let i=0;i<10000;i++){
    const group=new Group();
    group.userData.framingVisible=true;
    group.position.set(i%100,Math.floor(i/100),0);
    group.add(new Mesh(geometry,material));
    source.add(group);
  }
  const draw=()=>{assert.equal(source.children[0].children[0].visible,false);};
  models.render(draw);
  const matrices=()=>resultHash(models.root.children.map(mesh=>Array.from((mesh as InstancedMesh).instanceMatrix.array)));
  await sample('P06 Three.js batches, 10k models, stable frame CPU',101,()=>{models.render(draw);},matrices);
  await sample('P06 Three.js batches, 10k models, one moving object frame CPU',101,i=>{
    source.children[0].position.x=i/110;
    models.render(draw);
  },matrices);
  models.dispose();geometry.dispose();material.dispose();
}

if(wants('P08')){
  const blank=createBlank(sourceHash,'benchmark');
  const project={...blank,operations:Array.from({length:9999},(_,i):EditOp=>({kind:'levelSettings',id:0,values:{fallingRate:1+i%10/20}}))};
  let checkpoint:ProjectReplayCheckpoint|undefined;
  replay.applyProject(pkg,project,codec,undefined,{cache:c=>{checkpoint=c;}});
  const next={...project,operations:[...project.operations,{kind:'levelSettings',id:0,values:{fallingRate:1}} as EditOp]};
  await sample('P08 append, validation and replay with 9999 history operations',151,
    ()=>{
      const reuse={from:checkpoint};
      if(baseline){replay.validateProject(next);return replay.applyProject(pkg,next,codec,undefined,reuse);}
      const prepare:typeof replay.prepareProjectReplay=Reflect.get(replay,'prepareProjectReplay');
      return prepare(next)(pkg,codec,undefined,reuse);
    },f=>sha256(writeEntities(f)));
}

console.log(JSON.stringify(results));
