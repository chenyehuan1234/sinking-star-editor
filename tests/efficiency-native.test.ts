import {test} from 'node:test';
import {PreviewSession} from '../src/renderer/preview-session';
import {ValidationSession} from '../src/renderer/validation-session';
import type {ValidationResponse} from '../src/validation-delta';
import {withSceneParameters,withSceneCamera} from '../src/scene-project';
import {nativeDocument} from '../src/native-project';
import {createWorkbenchApi} from '../src/renderer/native-session';
import {nativeWorkbench} from '../src/native-project';
import type {NativeViewportPreviewRequest,NativeWorldIndex,NativeWorldProject} from '../src/v08-types';
import type {EditorApi,LevelView,Vec3,WorldIssue} from '../src/shared';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {createBlank,blankHeroId} from '../src/core/blank';
import {scopedWorld} from '../src/core/runs';
import type {ProjectReplayCheckpoint} from '../src/core/project';
import type {WorldBuild} from '../src/core/world';
import {GamePackage,sha256} from '../src/core/package';import {ExeReflection} from '../src/core/reflection';import {PropertyCodec} from '../src/core/properties';import {applyProject,levelView} from '../src/core/project';import {WorldCompiler} from '../src/core/world';import {exampleFixture} from './native-fixture';import {parseEntities,writeEntities} from '../src/core/entities';import {arrayOperations} from '../src/batch-edit';import {entityKey} from '../src/editor-organization';import {PreviewWorker} from '../src/main/preview-client';import {mergePreview,type PreviewDelta} from '../src/preview-delta';
const game=process.env.SINKING_STAR_GAME??'',available=fs.existsSync(path.join(game,'sinking_star.exe'));const pkg=available?new GamePackage(fs.readFileSync(path.join(game,'data/levels.package'))):null,c=available?new PropertyCodec(new ExeReflection(fs.readFileSync(path.join(game,'sinking_star.exe')))):null;
test('native: 编辑分组不改变任何生成记录、战役修订或原生对象身份',{skip:!available},()=>{const w=exampleFixture('studio-v05',pkg,c),compiler=new WorldCompiler(pkg!,c!),before=compiler.build(w),p=w.levels[0].project,f=applyProject(pkg!,p,c!),id=f.records.find(r=>r.type==='Guy')!.id;p.editor={groups:[{id:'organize',name:'只用于编辑',members:[entityKey(id)]}]};w.map.editor={groups:[]};const after=compiler.build(w);assert.equal(before.revision,after.revision);for(const[k,v]of before.changes)assert.ok(after.changes.get(k)?.equals(v),k);assert.ok(writeEntities(f).equals(writeEntities(applyProject(pkg!,p,c!))));});
test('native: 阵列各副本频道独立且内部开关门配对',{skip:!available},()=>{const w=exampleFixture('studio-v05',pkg,c),p=w.levels[0].project,initial=applyProject(pkg!,p,c!),view=levelView(pkg!,p.template,initial,c!),gate=view.entities.find(e=>e.type==='Gate')!,sw=view.entities.find(e=>e.type==='Switch')!;const ops=arrayOperations([sw,gate],view.entities.map(e=>e.id),900*0x100000+5000,{counts:[3,1,1],spacing:[4,0,0],associations:'independent'});p.operations.push(...ops);const f=applyProject(pkg!,p,c!);const channel=(id:number)=>String(c!.get(f.records.find(r=>r.id===id)!,'flavor'));assert.equal(channel(ops[0].copies[0].newId),channel(ops[0].copies[1].newId));assert.notEqual(channel(ops[0].copies[0].newId),channel(ops[1].copies[0].newId));assert.notEqual(channel(ops[0].copies[0].newId),channel(sw.id));});
test('native: 预览线程支持全量、差量及错误基线恢复',{skip:!available||!fs.existsSync('dist/main/preview-worker.cjs')},async()=>{const worker=new PreviewWorker(game,path.resolve('dist/main/preview-worker.cjs'));try{const w=exampleFixture('studio-v05',pkg,c),p=w.levels[0].project;const first=await worker.request<PreviewDelta>('update',{scene:'a',revision:1,project:p});assert.ok(first.full);const id=first.full!.entities.find(e=>e.type==='Guy')!.id;p.operations.push({kind:'transform',id,position:[4,4,0]});const next=await worker.request<PreviewDelta>('update',{scene:'a',revision:2,baseRevision:1,project:p});assert.equal(next.full,undefined);assert.equal(next.entities!.filter(e=>e.id===id).length,1);assert.deepEqual(mergePreview(first.full!,next,1).entities.find(e=>e.id===id)!.position,[4,4,0]);const reset=await worker.request<PreviewDelta>('update',{scene:'a',revision:3,baseRevision:0,project:p});assert.ok(reset.full);}finally{await worker.dispose();}});

test('native: 按标签和修订隔离增量请求，放置及删除与完整预览一致',{skip:!available||!fs.existsSync('dist/main/preview-worker.cjs')},async()=>{
  const worker=new PreviewWorker(game,path.resolve('dist/main/preview-worker.cjs'));
  try{
    const project=createBlank(sha256(pkg!.buffer),'native-test',8,8);
    const scene='shared-scene',request=(value:import('../src/preview-delta').PreviewRequest,previewOwner='tab-a')=>worker.request<PreviewDelta>('update',{...value,previewOwner});
    const first=await request({scene,revision:1,project});
    assert.ok(first.full);
    const id=900*0x100000+1,template='heroes1_1';
    const hero=parseEntities(pkg!.get('data-common/'+template+'.entities')).records.find(r=>r.type==='Guy')!;
    const append=[{kind:'prefab',id,template,sourceId:hero.id,position:[5,5,0]}] satisfies import('../src/shared').EditOp[];
    assert.equal((await request({scene,revision:2,baseRevision:1,append},'tab-b')).needsProject,true);
    assert.equal((await request({scene,revision:2,baseRevision:0,append})).needsProject,true);
    await assert.rejects(request({scene,revision:2,baseRevision:1,append:[{...append[0],id:-1}]}),/编辑操作/);
    const placed=await request({scene,revision:2,baseRevision:1,append});
    assert.equal(placed.entities?.[0]?.id,id);
    const withObject=mergePreview(first.full,placed,1);
    const full=await request({scene,revision:1,project:{...project,operations:append}},'tab-b');
    assert.deepEqual(withObject,full.full);
    const removed=await request({scene,revision:3,baseRevision:2,append:[{kind:'delete',id}]});
    assert.deepEqual(removed.removed,[id]);
    assert.deepEqual(mergePreview(withObject,removed,2),first.full);
  }finally{await worker.dispose();}
});

test('native: 试玩范围外的出口在后台校验中仍会报告',{skip:!available||!fs.existsSync('dist/main/preview-worker.cjs')},async()=>{
  const worker=new PreviewWorker(game,path.resolve('dist/main/preview-worker.cjs'));
  try{
    const world=exampleFixture('studio-v05',pkg,c),level=world.levels[0];
    const door=applyProject(pkg!,level.project,c!).records.find(record=>record.type==='Door')!;
    level.project.operations.push({kind:'properties',id:door.id,values:{target_level:'outside_test_scope'}});
    const scoped=scopedWorld(world,{mode:'single',levelIds:[level.id]});
    const issues=await worker.request<import('../src/shared').WorldIssue[]>('validate-run-scope',scoped);
    assert.ok(issues.some(issue=>issue.entityId===door.id&&issue.message.includes('出口依赖范围外关卡 outside_test_scope')));
  }finally{await worker.dispose();}
});

test('native: 本地试玩只重建改过的关卡，复用结果仍符合完整构建与范围校验',{skip:!available||!fs.existsSync('dist/main/preview-worker.cjs')},async()=>{
  const worker=new PreviewWorker(game,path.resolve('dist/main/preview-worker.cjs'));
  try{
    const world=exampleFixture('studio-v05',pkg,c);
    const first=world.levels[0],unchanged='playtest_cache_peer';
    world.levels.push({id:unchanged,title:'相邻关卡',project:{...structuredClone(first.project),name:unchanged}});
    const exeHash=sha256(fs.readFileSync(path.join(game,'sinking_star.exe')));
    const build=(checkExits=false)=>worker.request<WorldBuild&{reusedLevels:string[]}>('build-playtest',{world,checkExits,exeHash});
    const cold=await build();
    assert.deepEqual(cold.reusedLevels,[]);
    const hero=applyProject(pkg!,first.project,c!).records.find(record=>record.type==='Guy')!;
    first.project.operations.push({kind:'transform',id:hero.id,position:[4,5,0]});
    const warm=await build(),reference=new WorldCompiler(pkg!,c!).build(world);
    assert.deepEqual(warm.reusedLevels,world.levels.slice(1).map(level=>level.id));
    assert.equal(warm.revision,reference.revision);
    assert.deepEqual(warm.resources,reference.resources);
    for(const [name,bytes] of reference.changes)assert.ok(Buffer.from(warm.changes.get(name)!).equals(bytes),name);
    for(const [name,bytes] of reference.sceneData)assert.ok(Buffer.from(warm.sceneData.get(name)!).equals(bytes),name);
    const door=applyProject(pkg!,first.project,c!).records.find(record=>record.type==='Door')!;
    first.project.operations.push({kind:'properties',id:door.id,values:{target_level:'outside_test_scope'}});
    await build();
    await assert.rejects(build(true),/出口依赖范围外关卡 outside_test_scope/);
  }finally{await worker.dispose();}
});

test('native: 连续编辑复用操作前缀后，地形配色与原生记录仍和完整重放一致',{skip:!available},()=>{
  const project=createBlank(sha256(pkg!.buffer),'native-test',16,16);
  project.operations.push(
    {kind:'terrain',id:900*0x100000+100,cells:[{x:5,y:5,z:0,solid:true}]},
    {kind:'terrainPaint',id:0,defaults:{floor:'#b4875b',wall:'#A8926E'}},
  );
  let checkpoint:ProjectReplayCheckpoint|undefined;
  const before=applyProject(pkg!,project,c!,undefined,{cache:value=>{checkpoint=value;}});
  assert.ok(checkpoint);
  const checkpointBytes=writeEntities(checkpoint.file);
  project.operations.push({kind:'transform',id:blankHeroId,position:[6,7,0]});
  const incremental=applyProject(pkg!,project,c!,undefined,{from:checkpoint});
  const complete=applyProject(pkg!,project,c!);
  assert.deepEqual(writeEntities(incremental),writeEntities(complete));
  assert.deepEqual(incremental.terrainColors,complete.terrainColors);
  assert.deepEqual(writeEntities(checkpoint.file),checkpointBytes);
  assert.notDeepEqual(writeEntities(incremental),writeEntities(before));
  const oldView=levelView(pkg!,project.template,before,c!);
  const steadyView=levelView(pkg!,project.template,incremental,c!,undefined,{file:before,view:oldView});
  assert.deepEqual(steadyView,levelView(pkg!,project.template,complete,c!));
  const unchanged=oldView.entities.find(entity=>entity.id!==blankHeroId&&entity.type==='Wall_Set')!;
  assert.ok(unchanged);
  assert.equal(steadyView.entities.find(entity=>entity.id===unchanged.id),unchanged);
  assert.equal(steadyView.terrain,oldView.terrain);
  assert.equal(incremental.terrainColors,before.terrainColors);
  assert.notEqual(steadyView.entities.find(entity=>entity.id===blankHeroId),oldView.entities.find(entity=>entity.id===blankHeroId));

  // Occupying an ID that was assigned to a painted face must evict that result.
  const placed=checkpoint.terrainPaint!.added[0].id,template='heroes1_1';
  const source=parseEntities(pkg!.get('data-common/'+template+'.entities')).records.find(record=>record.type==='Guy')!;
  for(const operation of [
    {kind:'prefab',id:placed,sourceId:source.id,template,position:[6,7,0]},
    {kind:'delete',id:placed},
    {kind:'terrainPaint',id:0,defaults:{floor:'#507A90',wall:'#9C8872'}},
    {kind:'terrain',id:0,cells:[{x:5,y:5,z:0,solid:false}]},
  ] satisfies import('../src/shared').EditOp[]){
    project.operations.push(operation);
    const updated=applyProject(pkg!,project,c!,undefined,{from:checkpoint,cache:value=>{checkpoint=value;}});
    const replayed=applyProject(pkg!,project,c!);
    assert.deepEqual(writeEntities(updated),writeEntities(replayed),operation.kind);
    assert.deepEqual(updated.terrainColors,replayed.terrainColors,operation.kind);
  }
});

test('native: 原版窗口合并后与同一范围的全量预览一致',{skip:!available||!fs.existsSync('dist/main/preview-worker.cjs')},async()=>{
  const worker=new PreviewWorker(game,path.resolve('dist/main/preview-worker.cjs'));
  try{
    const legacy:NativeWorldProject={format:'sinking-star-native-world',version:4,id:'0123456789ab',name:'audit',
      sourceHash:sha256(pkg!.buffer),sourceBuild:'native-test',base:'overworld',edits:{},levelEdits:{},assignments:[]};
    const build=legacy.sourceBuild;
    const index=await worker.request<NativeWorldIndex>('native-index',{project:legacy,build});
    const world=nativeWorkbench(legacy,index),scene=world.id+':world';
    const requests:NativeViewportPreviewRequest[]=[];
    const bridge=createWorkbenchApi({nativePreviewUpdate:(request:NativeViewportPreviewRequest)=>{
      requests.push(request);
      return worker.request<PreviewDelta>('native-preview-update',{...request,build});
    }} as EditorApi);
    const session=new PreviewSession(bridge.api);
    const range=(x:number)=>({min:[x,10,-8] as Vec3,max:[x+25,35,5] as Vec3,overview:false});
    bridge.setRange(range(0));
    const first=session.request(scene,{world});
    await Promise.resolve();
    bridge.setRange(range(10));
    const obsolete=session.requestViewport(scene,{world},bridge.viewportRequest());
    const finalRange=range(25);
    bridge.setRange(finalRange);
    const last=session.requestViewport(scene,{world},bridge.viewportRequest());
    await first;
    assert.equal(await obsolete,undefined);
    const merged=await last;
    assert.deepEqual(requests.map(r=>[r.revision,r.baseRevision,r.bounds?.min[0]]),[[1,undefined,0],[2,1,25]]);
    const full=await worker.request<PreviewDelta>('native-preview-update',{...requests.at(-1),scene:'reference-window',baseRevision:undefined,build});
    assert.ok(full.full);
    const stable=(value:unknown)=>JSON.stringify(value,(_key,member)=>
      member&&typeof member==='object'&&!Array.isArray(member)?
        Object.fromEntries(Object.keys(member).sort().map(key=>[key,member[key]])):member);
    assert.ok(merged);
    const byCell=(cells:LevelView['terrain'])=>cells?.slice().sort((a,b)=>a.z-b.z||a.y-b.y||a.x-b.x);
    const byId=(entities:LevelView['entities'])=>entities.slice().sort((a,b)=>a.id-b.id);
    for(const key of Object.keys(full.full) as (keyof LevelView)[]){
      const actual:unknown=key==='terrain'?byCell(merged.terrain):key==='entities'?byId(merged.entities):merged[key];
      const expected:unknown=key==='terrain'?byCell(full.full.terrain):key==='entities'?byId(full.full.entities):full.full[key];
      assert.equal(sha256(stable(actual)??''),sha256(stable(expected)??''),key);
    }
  }finally{await worker.dispose();}
});

test('native: 增量传输与独立完整校验逐项一致，单关保留严格出口检查，清理后恢复基线',{skip:!available||!fs.existsSync('dist/main/preview-worker.cjs')},async()=>{
  const worker=new PreviewWorker(game,path.resolve('dist/main/preview-worker.cjs'));
  try{
    const w=exampleFixture('studio-v05',pkg,c),owner='qa';
    const frames:string[]=[];
    const unexpected=async()=>{throw Error('unexpected fallback');};
    const session=new ValidationSession({runValidate:unexpected,worldValidate:unexpected,validationUpdate:request=>{
      frames.push('world' in request?'full':'delta');
      return worker.request<ValidationResponse>('validation-update',{owner,request,build:'native-test'});
    }});
    const first=w.levels[0];
    const exit=applyProject(pkg!,first.project,c!).records.find(record=>record.type==='Door')!;
    const a=withSceneParameters(w,first.id,[{kind:'properties',id:exit.id,values:{target_level:'missing_outside'}}]);
    const b=withSceneCamera(a,first.id,{mode:'screens',screenSize:[10,10]},{columns:2,rows:2,start:[0,0]});
    const edited={...b,map:{...b.map,entries:b.map.entries.map(entry=>({...entry,levelId:'missing'}))}};
    for(const world of [w,a,b,edited,w]){
      assert.deepEqual(await session.check(world,false),await worker.request('validate',world));
    }
    worker.dropValidation(owner);
    assert.deepEqual(await session.check(w,false),await worker.request('validate',w));
    for(const world of [w,a]){
      const scoped=scopedWorld(world,{mode:'single',levelIds:[first.id]});
      const issues=await session.check(world,true);
      assert.deepEqual(issues,await worker.request('validate-run-scope',scoped));
      if(world===a)assert.ok(issues.some(issue=>issue.message.includes('出口依赖范围外关卡 missing_outside')));
    }
    assert.deepEqual(frames,['full','delta','delta','delta','delta','delta','full','full','delta']);
    const legacy:NativeWorldProject={format:'sinking-star-native-world',version:4,id:'0123456789ab',name:'audit',sourceHash:sha256(pkg!.buffer),sourceBuild:'native-test',base:'overworld',edits:{},levelEdits:{},assignments:[]};
    const index=await worker.request<NativeWorldIndex>('native-index',{project:legacy,build:legacy.sourceBuild});
    const native=nativeWorkbench(legacy,index);
    for(const snapshot of [native,{...native,name:'updated'}]){
      const reference=await worker.request('native-validate',{project:nativeDocument(snapshot),build:legacy.sourceBuild});
      assert.deepEqual(await session.check(snapshot,false),reference);
    }
    assert.deepEqual(frames.slice(-2),['full','delta']);
  }finally{await worker.dispose();}
});

test('native: 后台整工程检查让出预览线程，报告与同步校验一致',{skip:!available||!fs.existsSync('dist/main/preview-worker.cjs')},async()=>{
  const worker=new PreviewWorker(game,path.resolve('dist/main/preview-worker.cjs'));
  try{
    const world=exampleFixture('studio-v05',pkg,c),source=world.levels[0].project;
    for(let i=0;i<24;i++){
      const id='validation_'+i;
      world.levels.push({id,title:id,project:{...source,name:id}});
    }
    const first=await worker.request<PreviewDelta>('update',{scene:'before-check',revision:1,project:source});
    assert.ok(first.full);
    const order:string[]=[];
    const background=worker.request<WorldIssue[]>('validate-background',world).then(issues=>{order.push('checked');return issues;});
    const preview=worker.request<PreviewDelta>('update',{scene:'foreground',revision:1,project:source})
      .then(delta=>{order.push('preview');return delta;});
    const [issues,next]=await Promise.all([background,preview]);
    assert.ok(next.full);
    assert.deepEqual(order,['preview','checked']);
    assert.deepEqual(issues,await worker.request<WorldIssue[]>('validate',world));
    const broken={...world,levels:[{...world.levels[0],project:{...source,format:'invalid'}}]};
    await assert.rejects(worker.request('validate-background',broken),/编辑工程/);
  }finally{await worker.dispose();}
});

test('native: 工程后台诊断缓存随关卡内容、名称和地图入口更新，严格作用域独立',{skip:!available||!fs.existsSync('dist/main/preview-worker.cjs')},async()=>{
  const worker=new PreviewWorker(game,path.resolve('dist/main/preview-worker.cjs'));
  try{
    const world=exampleFixture('studio-v05',pkg,c),source=world.levels[0].project;
    const blank=createBlank(sha256(pkg!.buffer),world.sourceBuild,8,8);
    const firstId='p13_first',secondId='p13_second';
    for(let i=0;i<17;i++){
      const id=i===0?firstId:i===1?secondId:'p13_scene_'+i;
      const project=i<2?{...blank,name:id}:{...source,name:id};
      world.levels.push({id,title:id,project});
    }
    const background=(snapshot=world)=>worker.request<WorldIssue[]>('validate-background',snapshot);
    const strict=()=>worker.request<WorldIssue[]>('validate',world);
    const differential=async()=>{const result=await background();assert.deepEqual(result,await strict());return result;};
    const scene='p13-hot-preview';
    await worker.request<PreviewDelta>('update',{scene,revision:1,project:source});
    const original=await background();
    const hot=await worker.request<PreviewDelta>('update',{scene,revision:2,baseRevision:1,project:source});
    // Reusing the exact LevelView takes the identity path, even after scanning 17 other levels.
    assert.equal(hot.full,undefined);
    assert.equal(hot.entities,undefined);
    assert.deepEqual(original,await strict());
    assert.deepEqual(await background(),original);
    const first=world.levels.find(level=>level.id===firstId)!;
    const second=world.levels.find(level=>level.id===secondId)!;
    assert.ok(original.some(issue=>issue.levelId===secondId&&issue.message.includes('缺少出口')));
    first.title='复核后的第一关';
    first.project={...first.project,operations:[{kind:'terrain',id:0,cells:[{x:3,y:3,z:0,solid:true}]},{kind:'delete',id:blankHeroId}]};
    const edited=await differential();
    assert.ok(edited.some(issue=>issue.levelId===firstId&&issue.message==='复核后的第一关：缺少主角'));
    assert.deepEqual(edited.filter(i=>i.levelId===secondId),original.filter(i=>i.levelId===secondId));
    const snapshot=structuredClone(world);
    const sourceExit=applyProject(pkg!,source,c!).records.find(record=>record.type==='Door');
    assert.ok(sourceExit);
    const scope=world.levels[0].project;
    world.levels[0].project={...scope,operations:[...scope.operations,{kind:'properties',id:sourceExit.id,values:{target_level:'p13_outside'}}]};
    const strictScope=await worker.request<WorldIssue[]>('validate-run-scope',world);
    assert.ok(strictScope.some(issue=>issue.entityId===sourceExit.id&&issue.message.includes('出口依赖范围外关卡 p13_outside')));
    assert.ok(!(await differential()).some(issue=>issue.message.includes('出口依赖范围外关卡 p13_outside')));
    const entry=world.map.entries[0];
    assert.ok(entry);
    entry.levelId=firstId;
    world.levels=world.levels.filter(level=>level!==first).reverse();
    const removed=await differential();
    assert.ok(removed.some(issue=>issue.entryId===entry.id&&issue.message.includes('尚未关联有效关卡')));
    assert.ok(!removed.some(issue=>issue.levelId===firstId));
    assert.deepEqual(await background(snapshot),edited);
    const invalid=structuredClone(snapshot);
    invalid.levels[1].id=invalid.levels[0].id;
    await assert.rejects(background(invalid),/重复/);
    assert.equal(second.title,secondId);
  }finally{await worker.dispose();}
});
