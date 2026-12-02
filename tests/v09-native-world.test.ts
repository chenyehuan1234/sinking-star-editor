import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {GamePackage,sha256} from '../src/core/package';import {ExeReflection} from '../src/core/reflection';import {PropertyCodec} from '../src/core/properties';
import {UnifiedNativeWorldEngine} from '../src/core/native-world-v5';import {nativeWorkbench,nativeDocument} from '../src/native-project';import {nativeRegions} from '../src/core/native-regions';
import {createBlank} from '../src/core/blank';import {parseEntities} from '../src/core/entities';import {gameplayWorld} from '../src/editor-organization';
import {validateNativeWorld} from '../src/core/native-world';import {validName} from '../src/core/project';import type {NativeViewportPreviewRequest,NativeWorldProject} from '../src/v08-types';
import {EditorService} from '../src/main/service';import os from 'node:os';import path from 'node:path';
import {newWorld,WorldCompiler} from '../src/core/world';import {exportWorld} from '../src/core/export-scope';
import {mergePreview} from '../src/preview-delta';
const root=process.env.SINKING_STAR_GAME??'',available=fs.existsSync(root+'/sinking_star.exe');let data:ReturnType<typeof make>|undefined;
function make(){const pkg=new GamePackage(fs.readFileSync(root+'/data/levels.package')),codec=new PropertyCodec(new ExeReflection(fs.readFileSync(root+'/sinking_star.exe'))),localization=fs.readFileSync(root+'/data/strings/s-cn.localization','utf8'),engine=new UnifiedNativeWorldEngine(pkg,codec,sha256(pkg.buffer),'test',localization),legacy:NativeWorldProject={format:'sinking-star-native-world',version:4,id:'0123456789ab',name:'完整世界',sourceHash:sha256(pkg.buffer),sourceBuild:'test',base:'overworld',edits:{},levelEdits:{},assignments:[]},index=engine.index(legacy),world=nativeWorkbench(legacy,index,nativeRegions(pkg,codec,localization));return {pkg,codec,engine,legacy,index,world};}
const fixture=()=>data??=make();
test('整组原版小关导出为带实际地形和物件的 AI 资料 JSON',{skip:!available},async()=>{
 const dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),'sstar-study-'));
 const service=new EditorService(dir);
 try{
  const installed=await service.connect(root),world=structuredClone(fixture().world);
  world.sourceBuild=installed.build;
  for(const level of world.levels)level.project.sourceBuild=installed.build;
  const group=world.levelGroups!.find(group=>{
   const count=world.levels.filter(level=>level.folderId===group.id).length;
   return count>=3&&count<=8;
  })!;
  const levelIds=world.levels.filter(level=>level.folderId===group.id).map(level=>level.id);
  const output=path.join(dir,'关卡图例.level-study.json');
  await service.exportDesign({project:world,scope:{mode:'subset',levelIds},format:'study'},output);
  const text=await fs.promises.readFile(output,'utf8');
  const study=JSON.parse(text);
  assert.equal(study.format,'sstar-level-study');
  assert.equal(study.version,1);
  assert.equal(study.levelCount,levelIds.length);
  assert.deepEqual(study.levels.map((level:{id:string})=>level.id),levelIds);
  assert.deepEqual(study.levelIndex.map((level:{id:string})=>level.id),levelIds);
  assert.match(study.readingGuide.terrainRuns,/inclusive/);
  assert.match(study.readingGuide.water,/byte >>> 2/);
  assert.ok(Buffer.byteLength(text)<Buffer.byteLength(JSON.stringify(study,null,2)));
  for(const level of study.levels){
   assert.equal(level.group,group.title);
   assert.ok(level.terrainRuns.length&&level.terrainRuns.every((run:number[])=>run.length===4&&run[2]<=run[3]));
   assert.ok(level.objects.some((object:{type:string;controlGroup?:number})=>object.type==='Guy'&&object.controlGroup));
   assert.equal(level.summary.objectCounts.Guy,level.objects.filter((object:{type:string})=>object.type==='Guy').length);
   assert.equal(level.operations,undefined);
  }
 }finally{
  await (service as any).previews?.dispose();await service.assets?.dispose();
  await fs.promises.rm(dir,{recursive:true,force:true});
 }
});
test('统一世界预览由后台返回分区差量并校验基础修订',{skip:!available},async()=>{
 const hash=createHash('sha256');
 for await(const chunk of fs.createReadStream(path.join(root,'data/levels.package')))hash.update(chunk);
 const project:NativeWorldProject={format:'sinking-star-native-world',version:4,id:'0123456789ab',name:'分区差量测试',sourceHash:hash.digest('hex'),sourceBuild:'test',base:'overworld',edits:{},levelEdits:{},assignments:[]};
 const service=new EditorService(path.resolve('workspace'));
 service.gamePath=root;service.sourceHash=project.sourceHash;
 service.build=project.sourceBuild;service.unchanged=async()=>{};
 try{
  const entry=(await service.nativeIndex(project)).entryLinks![0];
  const [x,y,z]=entry.position,scene=project.id+':world';
  const common={project,scene,session:project.id,cellId:'world'};
  const first=await service.nativePreviewUpdate({...common,revision:1,bounds:{min:[x-3,y-3,z-1],max:[x+3,y+3,z+1]}});
  assert.ok(first.full?.entities.some(entity=>entity.id===entry.id));
  const request={...common,revision:2,baseRevision:1,bounds:{min:[x-1,y-3,z-1],max:[x+5,y+3,z+1]}} satisfies NativeViewportPreviewRequest;
  const update=await service.nativePreviewUpdate(request);
  assert.equal(update.full,undefined);
  const merged=mergePreview(first.full!,update,1);
  const expected=(await service.nativeRegion(request)).view;
  const byId=(view:typeof expected)=>new Map(view.entities.map(entity=>[entity.id,entity]));
  assert.deepEqual(byId(merged),byId(expected));
  const byCell=(view:typeof expected)=>new Map(view.terrain?.map(cell=>[[cell.x,cell.y,cell.z].join(','),cell]));
  assert.deepEqual(byCell(merged),byCell(expected));
  assert.throws(()=>mergePreview(first.full!,update,0),/修订/);
  assert.ok((await service.nativePreviewUpdate({...request,revision:3,baseRevision:1})).full);
 }finally{await (service as any).previews?.dispose();}
});
test('原生小数场景名合法，仍拒绝路径与上级目录',()=>{for(const s of ['heroes2_10.5','promesst2.5_deeper'])assert.ok(validName(s));for(const s of ['../x','x/level','..','.','x..y'])assert.equal(validName(s),false);});
test('v5 完整目录保留当前版本的关联和辅助场景，原版组及未确认组可独立整理',{skip:!available},()=>{const {world,engine,pkg}=fixture(),p=nativeDocument(world);assert.deepEqual(world.levels.map(l=>l.id).sort(),pkg.entries.filter(e=>e.name.endsWith('.entities')).map(e=>path.basename(e.name,'.entities')).filter(name=>name!=='overworld').sort());assert.equal(engine.index(p).entryCount,920);assert.equal(p.version,5);assert.ok(world.levels.some(l=>l.id==='heroes2_10.5'));assert.ok(world.levelGroups!.length>75);validateNativeWorld(p);assert.ok(engine.build(p).buffer.equals(pkg.buffer));const copy=structuredClone(world);copy.levelGroups!.reverse();copy.levelGroups![0].title='我的区域';copy.levels[0].folderId=copy.levelGroups![0].id;copy.levels[0].title='显示名称';assert.deepEqual(gameplayWorld(copy),gameplayWorld(world));assert.ok(engine.build(nativeDocument(copy)).buffer.equals(pkg.buffer));});
test('新增和独立复制小关写出命名场景与资源别名，不重造原版大世界',{skip:!available},()=>{const {world,engine,pkg}=fixture(),copy=structuredClone(world),project=createBlank(world.sourceHash,world.sourceBuild);copy.levels.push({id:'ed_new_room',title:'中文新关',project},{id:'ed_copy_room',title:'副本',project:structuredClone(project)});copy.levels.at(-1)!.project.operations.push({kind:'transform',id:898*0x100000+1,position:[3,4,0]});const out=engine.build(nativeDocument(copy)),built=new GamePackage(out.buffer);assert.ok(built.get('data-common/overworld.entities').equals(pkg.get('data-common/overworld.entities')));assert.ok(out.changed.includes('data-common/ed_new_room.entities'));assert.ok(out.resources?.some(r=>r.target==='data-common/ed_new_room.all_paint_data'));assert.notDeepEqual(built.get('data-common/ed_new_room.entities'),built.get('data-common/ed_copy_room.entities'));});
test('大世界按全局事务顺序更新，窗口坐标及跨分块移动不改变操作顺序',{skip:!available},()=>{const {world,index,engine}=fixture(),p=nativeDocument(world),entry=index.entryLinks![0],a=[entry.position[0]+30,entry.position[1],entry.position[2]] as [number,number,number],b=[entry.position[0]-30,entry.position[1],entry.position[2]]as[number,number,number];p.operations=[{kind:'transform',id:entry.id,position:a},{kind:'transform',id:entry.id,position:b}];const updated=engine.index(p).entryLinks!.find(e=>e.id===entry.id)!;assert.deepEqual(updated.position,b);const r=engine.region({project:p,session:p.id,revision:3,cellId:'world',bounds:{min:[b[0]-5,b[1]-5,b[2]-2],max:[b[0]+5,b[1]+5,b[2]+2]}});assert.equal(r.revision,3);assert.ok(r.view.entities.some(e=>e.id===entry.id));assert.ok(r.recordCount<20000);assert.ok(r.view.terrain!.every(c=>c.x>=b[0]-5&&c.x<=b[0]+5));assert.throws(()=>engine.region({project:p,session:'old',revision:4,cellId:'world'}),/会话/);});
test('删除有入口的小关必须处理入口，新增入口保留三维位置与目标',{skip:!available},()=>{const {world,index,engine,pkg,codec}=fixture(),p=nativeDocument(world),entry=index.entryLinks![0],source=parseEntities(pkg.get('data-common/overworld.entities')).records.find(r=>r.id===entry.id)!;p.scenes=p.scenes!.filter(l=>l.id!==entry.target);assert.ok(engine.validate(p).some(i=>i.entityId===entry.id));assert.throws(()=>engine.build(p),/入口/);const intact=nativeDocument(world);intact.scenes!.push({id:'ed_added',title:'新增',project:createBlank(world.sourceHash,world.sourceBuild)});intact.operations!.push({kind:'prefab',id:900*0x100000+1,template:'overworld',sourceId:source.id,position:[-3,4,12],values:{level_name:'ed_added',unlocked_by_id:0,unlocked_by_id2:0,unlocked_by_id3:0}});const r=engine.index(intact).entryLinks!.find(e=>e.id===900*0x100000+1);assert.equal(r?.target,'ed_added');assert.deepEqual(r?.position,[-3,4,12]);});
test('v4分区操作按历史应用顺序迁入v5，构建记录不变',{skip:!available},()=>{const {legacy,index,engine}=fixture(),p=structuredClone(legacy),entry=index.entryLinks![0];p.edits[index.cells[0].id]=[{kind:'transform',id:entry.id,position:[8,9,0]}];p.edits[index.cells[1].id]=[{kind:'transform',id:entry.id,position:[9,10,0]}];const migrated=nativeDocument(nativeWorkbench(p,engine.index(p)));assert.deepEqual(migrated.operations,Object.values(p.edits).flat());const a=engine.build(p),b=engine.build(migrated);assert.ok(a.buffer.equals(b.buffer));});
test('关卡组出口改为本次构建名称，进入修改后的副本',{skip:!available},()=>{const {pkg,codec,world}=fixture(),w=newWorld(world.sourceHash,world.sourceBuild),door=parseEntities(pkg.get('data-common/mirror_1.entities')).records.find(r=>r.type==='Door')!;w.levels=['room_a','room_b'].map(id=>({id,title:id,project:{...createBlank(world.sourceHash,world.sourceBuild),name:id,operations:[{kind:'prefab',id:900*0x100000+1,template:'mirror_1',sourceId:door.id,position:[2,2,0],values:{target_level:id==='room_a'?'room_b':''}}]}}));w.map={width:10,height:10,tiles:Array(100).fill(1),spawn:[2,2],entries:w.levels.map((l,i)=>({id:'entry_'+i,title:l.title,levelId:l.id,x:4+i,y:4}))};const result=new WorldCompiler(pkg,codec).build(w),file=parseEntities(result.changes.get('data-common/'+result.levelNames.room_a+'.entities')!),exit=file.records.find(r=>r.type==='Door')!;assert.equal(codec.get(exit,'target_level'),result.levelNames.room_b);});
test('v5导出中文路径、单关重读及新场景资源别名完整',{skip:!available},async()=>{const dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),'sstar-v09-export-')),service=new EditorService(dir);try{const installed=await service.connect(root),p=nativeDocument(fixture().world);p.sourceBuild=installed.build;for(const l of p.scenes!)l.project.sourceBuild=installed.build;const blank=createBlank(installed.sourceHash,installed.build),door=parseEntities(service.pkg.get('data-common/mirror_1.entities')).records.find(r=>r.type==='Door')!;blank.operations.push({kind:'prefab',id:900*0x100000+1,template:'mirror_1',sourceId:door.id,position:[2,2,0],values:{target_level:''}});p.scenes!.push({id:'ed_new_scene',title:'中文测试关',project:blank});const full=path.join(dir,'中文世界.json');await service.exportDesign({project:p,scope:{mode:'world',levelIds:[]},format:'project'},full);assert.equal(JSON.parse(await fs.promises.readFile(full,'utf8')).version,5);const single=path.join(dir,'中文单关.json');await service.exportDesign({project:p,scope:{mode:'single',levelIds:['ed_new_scene']},format:'project'},single);const reopened=JSON.parse(await fs.promises.readFile(single,'utf8'));await service.checkProject(reopened);const output=await service.exportDesign({project:p,scope:{mode:'world',levelIds:[]},format:'runtime'},dir),manifest=JSON.parse(await fs.promises.readFile(path.join(output.path,'manifest.json'),'utf8')),pkg=new GamePackage(await fs.promises.readFile(path.join(output.path,'data/levels.package')));assert.ok(pkg.get('data-common/overworld.entities').equals(service.pkg.get('data-common/overworld.entities')),'overworld changed: '+sha256(pkg.get('data-common/overworld.entities'))+' / '+sha256(service.pkg.get('data-common/overworld.entities')));assert.ok(pkg.get('data-common/ed_new_scene.entities').length);assert.ok(manifest.files.some((r:any)=>r.path==='data-common/ed_new_scene.all_paint_data'));assert.equal(manifest.files.find((r:any)=>r.path==='data/levels.package').sha256,output.hash);}finally{await (service as any).previews?.dispose();await service.assets?.dispose();assert.equal(path.dirname(dir),os.tmpdir());await fs.promises.rm(dir,{recursive:true,force:true});}});

test('v5关卡组导出保留场景身份，新增关卡间出口重新映射',{skip:!available},()=>{const {world,pkg,codec}=fixture(),p=nativeDocument(world),door=parseEntities(pkg.get('data-common/mirror_1.entities')).records.find(r=>r.type==='Door')!;p.scenes=['new_a','new_b'].map(id=>({id,title:id,project:{...createBlank(world.sourceHash,world.sourceBuild),operations:[{kind:'prefab',id:900*0x100000+1,template:'mirror_1',sourceId:door.id,position:[2,2,0],values:{target_level:id==='new_a'?'new_b':''}}]}}));p.directory=[];const scope=exportWorld(p,{mode:'subset',levelIds:['new_a','new_b']});assert.equal(scope.format,'sinking-star-world');if(scope.format!=='sinking-star-world')return;const out=new WorldCompiler(pkg,codec).build(scope),file=parseEntities(out.changes.get('data-common/'+out.levelNames.new_a+'.entities')!);assert.equal(codec.get(file.records.find(r=>r.type==='Door')!,'target_level'),out.levelNames.new_b);});

test('范围外有效引用保持有效，可按后台坐标定位，不误报目标缺失',{skip:!available},()=>{const {world,index,engine}=fixture(),p=nativeDocument(world),a=index.entryLinks![0],b=index.entryLinks!.find(e=>Math.abs(e.position[0]-a.position[0])>20&&Math.abs(e.position[1]-a.position[1])>20)!;p.operations=[{kind:'properties',id:a.id,values:{unlocked_by_id:b.id}}];const result=engine.region({project:p,session:p.id,revision:0,cellId:'world',bounds:{min:[a.position[0]-2,a.position[1]-2,a.position[2]-1],max:[a.position[0]+2,a.position[1]+2,a.position[2]+1]}});assert.equal(result.view.partial,true);assert.ok(!result.view.entities.some(e=>e.id===b.id));assert.deepEqual(result.view.externalTargets?.find(e=>e.id===b.id)?.position,b.position);});
