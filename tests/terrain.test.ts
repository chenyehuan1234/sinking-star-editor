import {test}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import{GamePackage,sha256}from'../src/core/package';import{ExeReflection}from'../src/core/reflection';import{PropertyCodec}from'../src/core/properties';import{parseEntities}from'../src/core/entities';import{applyProject,levelView,buildChanges}from'../src/core/project';import{WorldCompiler,newWorld}from'../src/core/world';import type{EditorProject}from'../src/shared';
import {applyTerrain,TerrainReplay} from '../src/core/terrain';
import {writeEntities} from '../src/core/entities';
import type {TerrainOp} from '../src/shared';
const root=process.env.SINKING_STAR_GAME??'',available=fs.existsSync(root+'/sinking_star.exe');const pkg=available?new GamePackage(fs.readFileSync(root+'/data/levels.package')):null,c=available?new PropertyCodec(new ExeReflection(fs.readFileSync(root+'/sinking_star.exe'))):null;
function project():EditorProject{return{format:'sinking-star-project',version:1,sourceHash:sha256(pkg!.buffer),sourceBuild:'fixture',template:'mirror_1',name:'mirror_1',operations:[]};}
test('连续体素操作保留碰撞、实体顺序及擦除后复用的编号',{skip:!available},()=>{
  const pack=pkg!,codec=c!,source=parseEntities(pack.get('data-common/mirror_1.entities'));
  const edits:TerrainOp[]=[
    {kind:'terrain',id:1,cells:[{x:-1,y:-1,z:0,solid:true},{x:0,y:-1,z:0,solid:true}]},
    {kind:'terrain',id:2,cells:[{x:-1,y:-1,z:0,solid:false},{x:2,y:2,z:-1,solid:false}]},
    {kind:'terrain',id:3,cells:[{x:1,y:-1,z:1,solid:true},{x:0,y:-1,z:0,solid:false}]},
    {kind:'terrain',id:4,cells:[{x:0,y:-1,z:0,solid:true},{x:1,y:-1,z:1,solid:true}]},
  ];
  const sequential={...source,records:[...source.records]},batched={...source,records:[...source.records]};
  for(const edit of edits)applyTerrain(pack,codec,sequential,edit);
  const replay=new TerrainReplay(pack,codec,batched);
  for(const edit of edits)replay.apply(edit);
  replay.finish();
  assert.deepEqual(writeEntities(batched),writeEntities(sequential));
});
test('矩形擦除逐一清除跨 64 位的重叠原生记录，保留远处记录引用',{skip:!available},()=>{
  const codec=c!,pack=pkg!,original=parseEntities(pack.get('data-common/3d_intro_heroes.entities'));
  const proto=original.records.find(r=>r.type==='Wall_Set'&&Number(codec.get(r,'wall_data.bits.count'))===1)!;
  const wall=(id:number,x:number)=>codec.patch({...proto,id},{
    'position.x':x,'position.y':-7,'position.z':-1,'wall_data.corner.x':0,'wall_data.corner.y':0,'wall_data.corner.z':0,
    'wall_data.dimensions.x':65,'wall_data.dimensions.y':1,'wall_data.dimensions.z':1,
    'wall_data.bits.count':65,'wall_data.bits.slots':[String(2n**64n-1n),'1'],
  });
  const first=wall(1048577,-64),second=wall(1048578,-64),far=wall(1048579,150);
  const file={...original,records:[first,second,far]};
  const cells=Array.from({length:100},(_,i)=>({x:i-99,y:-7,z:-1,solid:false}));
  applyTerrain(pack,codec,file,{kind:'terrain',id:0,cells});
  assert.deepEqual(file.records.map(r=>r.id),[first.id,second.id,far.id]);
  assert.equal(file.records[2],far);
  assert.deepEqual(file.records.slice(0,2).map(r=>codec.get(r,'wall_data.bits.slots')),[['0','0'],['0','0']]);
});
test('三维体素新增、替换、擦除同时改变碰撞位图和新建表面，资源清单含原生材质',{skip:!available},()=>{
  const p=project();p.operations.push({kind:'terrain',id:1,cells:[{x:8,y:8,z:0,solid:true},{x:9,y:8,z:1,solid:true}]});let f=applyProject(pkg!,p,c!);let v=levelView(pkg!,'mirror_1',f,c!);assert.ok(v.terrain?.some(p=>p.x===8&&p.y===8&&p.z===1));assert.ok(v.terrain?.some(p=>p.x===9&&p.y===8&&p.z===2));assert.equal(f.records.filter(r=>String(c!.get(r,'entity_name','')).startsWith('editor_voxel_')).length,12);
  p.operations.push({kind:'terrain',id:2,cells:[{x:8,y:8,z:0,solid:false}]});f=applyProject(pkg!,p,c!);v=levelView(pkg!,'mirror_1',f,c!);assert.ok(!v.terrain?.some(p=>p.x===8&&p.y===8&&p.z===1));assert.equal(f.records.filter(r=>c!.get(r,'entity_name','')==='editor_voxel_8,8,0').length,0);assert.ok(buildChanges(pkg!,p,c!).get('data-common/mirror_1.level_manifest')!.toString().includes('Shape_Plane_Square_1'));
});
test('组合放置保留成对传送器的相对位置并重映射内部 PID',{skip:!available},()=>{
  const file=parseEntities(pkg!.get('data-common/make_thief_goblin_maze_v2.entities')),r=file.records.find(r=>r.type==='Teleporter'&&Number(c!.get(r,'target_id'))!==0)!;const target=file.records.find(t=>t.id===Number(c!.get(r,'target_id')))!;const p=project(),id=900*0x100000+1;p.operations.push({kind:'prefab',id,template:'make_thief_goblin_maze_v2',sourceId:r.id,position:[7,7,0],assembly:true});const out=applyProject(pkg!,p,c!),a=out.records.find(r=>r.id===id)!,b=out.records.find(r=>r.id===Number(c!.get(a,'target_id')))!;assert.ok(b);assert.notEqual(b.id,target.id);assert.equal(c!.get(b,'position.x'),Number(c!.get(target,'position.x'))-Number(c!.get(r,'position.x'))+7);assert.equal(c!.get(b,'position.y'),Number(c!.get(target,'position.y'))-Number(c!.get(r,'position.y'))+7);
});
test('大地图原生装饰进入 hub 和 intro，预览与实际构建一致',{skip:!available},()=>{
  const w=newWorld(sha256(pkg!.buffer),'fixture');w.levels.push({id:'a',title:'a',project:project()});w.map.entries.push({id:'entry',title:'入口',levelId:'a',x:8,y:8});const src=parseEntities(pkg!.get('data-common/mirror_1.entities')).records.find(r=>r.type==='Rock')??parseEntities(pkg!.get('data-common/3d_intro_vanilla.entities')).records.find(r=>r.type==='Rock')!;const template=parseEntities(pkg!.get('data-common/mirror_1.entities')).records.some(r=>r.id===src.id)?'mirror_1':'3d_intro_vanilla';const id=900*0x100000+1;w.map.objects=[{kind:'prefab',id,template,sourceId:src.id,position:[10,10,0]}];const compiler=new WorldCompiler(pkg!,c!),preview=compiler.previewMap(w),build=compiler.build(w);for(const n of ['overworld','intro']){const f=parseEntities(build.changes.get(`data-common/${n}.entities`)!);assert.deepEqual(f.records.find(r=>r.id===id),preview.records.find(r=>r.id===id));}assert.ok(build.changes.get('data-common/overworld.level_manifest')!.toString().includes('Shape_Plane_Square_1'));
});
