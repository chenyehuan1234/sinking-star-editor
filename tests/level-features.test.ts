import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {GamePackage,sha256} from '../src/core/package';
import {NativeMaterials} from '../src/core/materials';
import {parseEntities,position,writeEntities} from '../src/core/entities';
import {ExeReflection} from '../src/core/reflection';
import {PropertyCodec} from '../src/core/properties';
import {applyProject,buildChanges,levelView,validateProject} from '../src/core/project';
import {captureRegion,stampMaterials,stampPaint,validateBundle} from '../src/core/regions';
import {appendVoxelTerrain,applyTerrain} from '../src/core/terrain';
import {runtimeTerrainFaces} from '../src/core/terrain-paint';
import {writeRuntimeEntities} from '../src/core/runtime-views';
import {createBlank} from '../src/core/blank';
import {configureCameraLayers} from '../src/core/camera';
import {cameraFrame,patchPoseParameters} from '../src/camera-math';
import {readCameraLayers,validateCameraLayers} from '../src/camera-layers';
import {newWorld,WorldCompiler} from '../src/core/world';
import {singleWorld} from '../src/core/share';
import {upgradeSpatialWorld} from '../src/world-space';
import {levelSettingsFields} from '../src/level-settings';
import {withPrismColors} from '../src/prism-settings';
import {terrainMaterialOptions,terrainPlacementFaces,terrainTint} from '../src/terrain-paint';
import {changedPowerRooms,roomBoundaryOpacity,roomPowerObjects,roomPowerPreviewZ} from '../src/room-power';
import {diffPreview} from '../src/preview-delta';
import type {EditorProject,EditOp,Vec3} from '../src/shared';

const root=process.env.SINKING_STAR_GAME??'';
const native=Boolean(root)&&fs.existsSync(path.join(root,'sinking_star.exe'));
const draft:EditorProject={format:'sinking-star-project',version:3,sourceHash:'a'.repeat(64),sourceBuild:'test',name:'test',template:'mirror_1',operations:[]};
let cached:{pkg:GamePackage;codec:PropertyCodec;hash:string}|undefined;
function source(){
  if(cached)return cached;
  const pkg=new GamePackage(fs.readFileSync(path.join(root,'data','levels.package')));
  const codec=new PropertyCodec(new ExeReflection(fs.readFileSync(path.join(root,'sinking_star.exe'))));
  return cached={pkg,codec,hash:sha256(pkg.buffer)};
}

test('验证时序字段与地形色，三棱镜保留非波段标志',()=>{
  assert.throws(()=>validateProject({...draft,operations:[{kind:'levelSettings',id:0,values:{lilyInterval:0}}]}),/超出范围/);
  assert.throws(()=>validateProject({...draft,operations:[{kind:'levelSettings',id:0,values:{per_screen_camera:1}}]}),/未知的关卡设置/);
  assert.throws(()=>validateProject({...draft,operations:[{kind:'terrainPaint',id:0,faces:[{cell:[0,0,0],face:5,color:'#fff'}]}]}),/刷色数据无效/);
  assert.throws(()=>validateProject({...draft,operations:[{kind:'terrainPaint',id:0,materials:[{cell:[0,0,0],face:4,material:'unknown'}]}]}),/材质数据无效/);
  assert.equal(withPrismColors(4096+15,43),4096+43);
});

test('宝石计数器继承原版并可独立覆盖，空白关默认关闭',{skip:!native},()=>{
 const {pkg,codec,hash}=source();
 const read=(project:EditorProject)=>levelView(pkg,project.template,applyProject(pkg,project,codec),codec).levelSettings?.gemHud;
 const blank=createBlank(hash,'test',8,8),original={...draft,sourceHash:hash,template:'promesst1_streamlined'};
 const set=(p:EditorProject,gemHud:boolean):EditorProject=>({...p,operations:[{kind:'levelSettings',id:0,values:{gemHud}}]});
 assert.equal(read(blank),false);
 assert.equal(read(set(blank,true)),true);
 assert.equal(read(original),true);
 assert.equal(read(set(original,false)),false);
});

test('试玩白模开关只修改碰撞体素和编辑器地形贴面的渲染标志',{skip:!native},()=>{
 const {pkg,codec,hash}=source();
 const blank=createBlank(hash,'test',8,8);
 const original={...draft,sourceHash:hash,template:'mirror_1'};
 const setup=(project:EditorProject,showWhitebox?:boolean)=>applyProject(pkg,{
  ...project,operations:showWhitebox===undefined?project.operations:[...project.operations,{kind:'levelSettings',id:0,values:{showWhitebox}}],
 },codec);
 const render=(file:ReturnType<typeof setup>)=>parseEntities(writeRuntimeEntities(file,codec)).records;
 const flags=(r:ReturnType<typeof render>[number])=>BigInt(String(codec.get(r,'entity_flags',0)));
 const walls=(records:ReturnType<typeof render>)=>records.filter(r=>r.type==='Wall_Set'&&Number(codec.get(r,'kind',0))===0);
 const sourceFile=setup(blank);
 assert.equal(levelView(pkg,blank.template,sourceFile,codec).levelSettings?.showWhitebox,true);
 assert.equal(levelView(pkg,original.template,setup(original),codec).levelSettings?.showWhitebox,false);
 const hiddenFile=setup(blank,false);
 assert.deepEqual(hiddenFile.records,sourceFile.records);
 const hidden=render(hiddenFile),shown=render(setup(blank,true));
 assert.ok(walls(hidden).length>0);
 for(const r of walls(hidden)){
  const before=shown.find(row=>row.id===r.id)!;
  assert.equal(flags(r),flags(before)|1n);
  assert.deepEqual(codec.get(r,'wall_data.bits.slots'),codec.get(before,'wall_data.bits.slots'));
  assert.deepEqual(position(r),position(before));
 }
 for(const r of shown.filter(row=>['Settings','Guy','Sun'].includes(row.type))){
  assert.deepEqual(hidden.find(row=>row.id===r.id),r);
 }
 const originalFile=setup(original),originalShown=render(setup(original,true));
 for(const r of walls(originalShown)){
  const before=originalFile.records.find(row=>row.id===r.id)!;
  assert.equal(flags(r),flags(before)&~1n);
 }
 const decorations=originalFile.records.filter(row=>row.type==='Inanimate'&&!row.diff.includes('editor_'));
 assert.ok(decorations.length>0);
 for(const r of decorations)assert.deepEqual(originalShown.find(row=>row.id===r.id),r);
});

test('分层拒绝重复镜头、倒置分界及超出楼层的基准 Z',()=>{
  assert.throws(()=>validateCameraLayers({ground:{cameraId:1},underground:{enabled:true,boundaryZ:-2,cameraId:1}}),/每层需要一台不同/);
  assert.throws(()=>validateCameraLayers({ground:{},underground:{enabled:true,boundaryZ:2},sky:{enabled:true,boundaryZ:0}}),/地下分界 Z 必须低于/);
  assert.throws(()=>validateCameraLayers({ground:{},underground:{enabled:true,boundaryZ:-2,baseZ:-1}}),/基准 Z 必须在该层/);
});

test('空白关卡新增地下层并分别保存取景，关闭和重开可复用地下镜头',{skip:!native},()=>{
  const {pkg,codec,hash}=source();
  const blank={...createBlank(hash,'test',16,12),camera:{mode:'screens' as const,origin:[0,0] as [number,number],screenSize:[8,6] as [number,number]}};
  const compile=(camera:EditorProject['camera'])=>applyProject(pkg,{...blank,camera},codec);
  const config=configureCameraLayers(codec,pkg,compile(blank.camera),blank.camera,{ground:{baseZ:0},underground:{enabled:true,boundaryZ:-2.5,baseZ:-6}},[]);
  const ground=config.layerSettings!.ground.cameraId!,underground=config.layerSettings!.underground!.cameraId!;
  assert.notEqual(ground,underground);
  const first=levelView(pkg,blank.template,compile(config),codec);
  assert.deepEqual(first.camera!.screenSize,[8,6]);
  assert.deepEqual(first.camera!.layers,[{kind:'underground',cameraId:underground,boundaryZ:-2.5,baseZ:-6},{kind:'ground',cameraId:ground,boundaryZ:undefined,baseZ:0}]);
  assert.equal(cameraFrame(first,config,ground,[1,0])!.target[2],0);
  assert.equal(cameraFrame(first,config,underground,[1,0])!.target[2],-6);

  const edited=patchPoseParameters(first,config,underground,{fov:55,upDistance:12},[1,0])!;
  const reloaded=JSON.parse(JSON.stringify(edited)) as EditorProject['camera'];
  const file=parseEntities(writeEntities(compile(reloaded)));
  const cameras=levelView(pkg,blank.template,file,codec).camera!;
  assert.equal(cameras.controls.find(c=>c.id===ground)!.fov,first.camera!.controls.find(c=>c.id===ground)!.fov);
  assert.equal(cameras.controls.find(c=>c.id===underground)!.fov,55);
  assert.equal(cameras.controls.find(c=>c.id===underground)!.upDistance,12);
  const settings=file.records.find(r=>r.type==='Settings')!;
  assert.equal(codec.get(settings,'has_lower_layer'),true);
  assert.equal(codec.get(settings,'underground_barrier'),-2.5);
  assert.equal(codec.get(settings,'underground_z0'),-6);
  assert.equal(levelView(pkg,blank.template,compile({...edited,mode:'single'}),codec).camera!.perScreen,false);
  const disabled=structuredClone(edited.layerSettings!);
  disabled.underground!.enabled=false;
  const off=configureCameraLayers(codec,pkg,file,edited,disabled,[]);
  const offFile=compile(off);
  const offView=levelView(pkg,blank.template,offFile,codec);
  assert.equal(offView.camera!.layered,false);
  assert.equal(offView.camera!.controls.find(c=>c.id===underground)!.primary,false);
  disabled.underground!.enabled=true;
  disabled.underground!.baseZ=-8;
  const on=configureCameraLayers(codec,pkg,offFile,off,disabled,[]);
  const onView=levelView(pkg,blank.template,compile(on),codec);
  assert.equal(onView.camera!.layers?.find(l=>l.kind==='underground')?.cameraId,underground);
  assert.equal(cameraFrame(onView,on,underground)!.fov,55);
  assert.equal(cameraFrame(onView,on,underground)!.target[2],-8);
});

test('改原版地下分界时保留原镜头和引用',{skip:!native},()=>{
  const {pkg,codec,hash}=source(),template='promesst1_streamlined';
  const project={...draft,sourceHash:hash,template},original=applyProject(pkg,project,codec);
  const before=levelView(pkg,template,original,codec).camera!;
  const request=readCameraLayers(before);
  request.underground!.boundaryZ=-3.25;
  const camera=configureCameraLayers(codec,pkg,original,undefined,request,[]);
  const compiled=applyProject(pkg,{...project,camera},codec);
  const after=levelView(pkg,template,compiled,codec).camera!;
  assert.equal(camera.edits,undefined);
  assert.deepEqual(after.controls,before.controls);
  assert.deepEqual(after.screenSize,before.screenSize);
  assert.equal(after.layers?.find(l=>l.kind==='underground')?.boundaryZ,-3.25);
  const lighting=(file:typeof original)=>file.records.filter(r=>r.type==='Sun'||r.type==='Sky');
  assert.deepEqual(lighting(compiled),lighting(original));
});

test('自制关卡启用天空和地下层后，运行包每层都有太阳与天空背景',{skip:!native},()=>{
  const {pkg,codec,hash}=source();
  const blank=createBlank(hash,'test');
  const original=applyProject(pkg,blank,codec);
  const camera=configureCameraLayers(codec,pkg,original,blank.camera,{
    ground:{baseZ:0}, underground:{enabled:true,boundaryZ:-2,baseZ:-5}, sky:{enabled:true,boundaryZ:5,baseZ:8},
  },[]);
  const file=parseEntities(writeEntities(applyProject(pkg,{...blank,camera},codec)));
  for(const type of ['Sun','Sky']){
    const template=original.records.find(r=>r.type===type)!;
    const rows=file.records.filter(r=>r.type===type);
    assert.equal(rows.length,3);
    assert.equal(new Set(rows.map(r=>r.id)).size,3);
    assert.deepEqual(rows.find(r=>r.id===template.id),template);
    const copies=rows.filter(r=>r.id!==template.id);
    assert.deepEqual(copies.map(r=>codec.get(r,'position.z')).sort((a,b)=>Number(a)-Number(b)),[-5,8]);
    for(const r of copies){
      const field=type==='Sun'?'sun_brightness':'brightness';
      assert.equal(codec.get(r,field),codec.get(template,field));
      assert.equal(codec.get(r,'visual_position.z'),codec.get(r,'position.z'));
    }
  }
  const single=applyProject(pkg,{...blank,camera:{...camera,mode:'single'}},codec);
  assert.equal(single.records.filter(r=>r.type==='Sun'||r.type==='Sky').length,2);
});

test('西 1 保留 6×6，镜头改构图不动分屏，新增分屏显式写入 16×16',{skip:!native},()=>{
  const {pkg,codec,hash}=source();
  const west={...draft,sourceHash:hash,template:'promesst1_streamlined'};
  const record=applyProject(pkg,west,codec);
  assert.deepEqual(writeEntities(record),pkg.get('data-common/promesst1_streamlined.entities'));
  const view=levelView(pkg,west.template,record,codec);
  assert.deepEqual(view.camera!.screenSize,[6,6]);
  assert.equal(Math.round(view.levelSettings!.roomGlow!*10),7);
  assert.ok(Math.abs(roomBoundaryOpacity(view.levelSettings)-.7)<1e-6);
  const underground=view.camera!.layers!.find(layer=>layer.kind==='underground')!;
  const undergroundZ=roomPowerPreviewZ(view,underground.cameraId!,0);
  assert.equal(roomPowerPreviewZ(view,underground.cameraId!,-10),-10);
  const undergroundPower=roomPowerObjects(view,{size:view.camera!.screenSize,origin:view.camera!.origin},undergroundZ);
  assert.ok(undergroundPower.some(entry=>entry.type==='Gem_Slot'&&entry.at[2]===-10));
  assert.ok(undergroundPower.every(entry=>entry.at[2]<underground.boundaryZ!));
  const noBoundary=levelView(pkg,'annoying_orange_v3',undefined,codec);
  assert.equal(noBoundary.camera!.perScreen,true);
  assert.equal(roomBoundaryOpacity(noBoundary.levelSettings),0);
  assert.ok(noBoundary.entities.some(e=>e.type==='Gem_Slot'));
  const hidden=levelView(pkg,west.template,applyProject(pkg,{...west,operations:[{kind:'levelSettings',id:0,values:{roomGlow:0}}]},codec),codec);
  assert.equal(roomBoundaryOpacity(hidden.levelSettings),0);
  assert.deepEqual(roomPowerObjects(hidden,{size:[6,6],origin:[0,0]},0),roomPowerObjects(view,{size:[6,6],origin:[0,0]},0));
  assert.ok(changedPowerRooms(view,{size:[6,6],origin:[0,0]},{size:[6,6],origin:[1,0]},0)>0);
  assert.equal(changedPowerRooms(view,{size:[6,6],origin:[0,0]},{size:[6,6],origin:[6,0]},0),0);
  const beamRooms=levelView(pkg,'beam_rooms',undefined,codec);
  assert.equal(beamRooms.camera!.perScreen,false);
  assert.equal(beamRooms.entities.filter(e=>e.type==='Gem_Slot').length,1);
  assert.equal(beamRooms.entities.filter(e=>e.type==='Promesst_Light').length,4);
  const generated=applyProject(pkg,{...createBlank(hash,'test',4,4),camera:{mode:'screens'}},codec);
  assert.deepEqual(levelView(pkg,'mirror_1',generated,codec).camera!.screenSize,[16,16]);
});

test('铺设地板和墙体分别保留每笔颜色和关卡默认色',{skip:!native},()=>{
  const {pkg,codec,hash}=source();
  const blank={...createBlank(hash,'test',4,4),version:3 as const};
  const floor:Vec3=[4,0,-1],wall:Vec3=[4,1,0];
  const operations:EditOp[]=[
    {kind:'terrainPaint',id:0,defaults:{floor:'#a3b7ad',wall:'#8998ad'}},
    {kind:'terrain',id:0,cells:[floor,wall].map(([x,y,z])=>({x,y,z,solid:true}))},
    {kind:'terrainPaint',id:0,faces:[...terrainPlacementFaces([floor],'floor','#229988'),...terrainPlacementFaces([wall],'wall','#b4875b')]},
  ];
  const view=levelView(pkg,blank.template,applyProject(pkg,{...blank,operations},codec),codec);
  const ground=view.terrain!.find(c=>c.x===0&&c.y===0&&c.z===0)!;
  const floorCell=view.terrain!.find(c=>c.x===4&&c.y===0&&c.z===0)!;
  const wallCell=view.terrain!.find(c=>c.x===4&&c.y===1&&c.z===1)!;
  assert.equal(ground.colors?.[4],'#a3b7ad');
  assert.equal(floorCell.colors?.[4],'#229988');
  assert.equal(floorCell.colors?.[0],'#8998ad');
  assert.equal(wallCell.colors?.[4],'#a3b7ad');
  assert.deepEqual([0,1,2,3].map(face=>wallCell.colors?.[face]),Array(4).fill('#b4875b'));
});

test('原生 Settings 写回四类时间和高亮，三棱镜写回保留原版来源',{skip:!native},()=>{
  const {pkg,codec,hash}=source();
  const template='end2_prism_hp';
  const original=applyProject(pkg,{...draft,sourceHash:hash,template},codec);
  const wand=original.records.find(record=>record.type==='Artifact'&&Number(codec.get(record,'kind'))===2)!;
  assert.equal(codec.get(wand,'p3_wand_flags'),43);
  const values={fallingRate:.55,lilyInterval:.51,skipInterval:.17,roverInterval:.92,lilyStart:.23,roomGlow:.7,lowerRoomDimming:.6};
  const operations:EditOp[]=[{kind:'levelSettings',id:0,values},{kind:'properties',id:wand.id,values:{p3_wand_flags:31}}];
  const built=applyProject(pkg,JSON.parse(JSON.stringify({...draft,sourceHash:hash,template,operations})),codec);
  const saved=parseEntities(writeEntities(built));
  const settings=saved.records.find(r=>r.type==='Settings')!;
  for(const [key,expected] of Object.entries(values)){
    const name=levelSettingsFields[key as keyof typeof values].native;
    assert.ok(Math.abs(Number(codec.get(settings,name))-expected)<1e-6,key);
  }
  assert.equal(codec.get(settings,'do_spotlight'),true);
  assert.equal(codec.get(saved.records.find(r=>r.id===wand.id)!,'p3_wand_flags'),31);
  assert.equal(levelView(pkg,template,built,codec).entities.find(e=>e.id===wand.id)?.prismPreset,43);
  const world=upgradeSpatialWorld(newWorld(hash,'test'));
  world.map.objects=operations.slice(0,1);
  const hub=new WorldCompiler(pkg,codec).previewMap(world);
  assert.ok(Math.abs(levelView(pkg,'overworld',hub,codec).levelSettings!.roverInterval!-.92)<1e-6);
});

test('地形刷色只写可见表面，复制时旋转侧面，移除后恢复默认',{skip:!native},()=>{
  const {pkg,codec,hash}=source();
  const blank={...createBlank(hash,'test',4,4),version:3 as const};
  const before=levelView(pkg,blank.template,applyProject(pkg,blank,codec),codec);
  const base=[0,0,-1] as Vec3;
  const brush={cell:base,face:1,color:'#e98150'};
  const operations:EditOp[]=[{kind:'terrainPaint',id:0,defaults:{floor:'#229988',wall:'#283752'},faces:[brush]}];
  const project={...blank,operations};
  const file=applyProject(pkg,project,codec);
  const preview=levelView(pkg,blank.template,file,codec);
  const tile=preview.terrain!.find(c=>c.x===0&&c.y===0&&c.z===0)!;
  assert.equal(tile.colors?.[1],brush.color);
  assert.equal(tile.colors?.[4],'#229988');
  const collision=(f:typeof file)=>f.records.filter(r=>r.type==='Wall_Set').map(r=>[r.id,r.diff.toString('hex')]);
  assert.deepEqual(collision(file),collision(applyProject(pkg,blank,codec)));
  const saved=parseEntities(writeEntities(file));
  const wall=saved.records.find(r=>r.type==='Inanimate'&&Math.abs(Number(codec.get(r,'position.x'))+.51)<1e-6&&codec.get(r,'position.y')===0)!;
  assert.ok(Math.abs(Number(codec.get(wall,'tint_color_a.x'))-terrainTint(brush.color)[0])<1e-6);
  assert.deepEqual(codec.get(wall,'materials'),['BasicTint_A']);
  const blankSurface=applyProject(pkg,blank,codec).records.find(r=>r.type==='Inanimate'&&String(codec.get(r,'entity_name','')).startsWith('editor_voxel_'))!;
  assert.deepEqual(codec.get(blankSurface,'materials'),['White']);
  const door=parseEntities(pkg.get('data-common/mirror_1.entities')).records.find(r=>r.type==='Door')!;
  const playable:EditorProject={...project,operations:[
    ...operations,{kind:'prefab',id:900*0x100000+1,template:'mirror_1',sourceId:door.id,position:[1,1,0]},
  ]};
  const world=singleWorld(playable);
  const built=new WorldCompiler(pkg,codec).build(world);
  const runtime=parseEntities(built.changes.get('data-common/'+built.levelNames[playable.name]+'.entities')!);
  const materials=new NativeMaterials(new GamePackage(fs.readFileSync(path.join(root,'data','materials.package'))));
  const locationAndColor:[Vec3,string][]=[[[-.51,0,-.5],brush.color],[[0,0,.01],'#229988']];
  for(const [point,color] of locationAndColor){
    const surface=runtime.records.find(r=>r.type==='Inanimate'&&position(r)?.every((n,i)=>Math.abs(n-point[i])<1e-6))!;
    assert.ok(surface,'Painted face '+point);
    const material=(codec.get(surface,'materials') as string[])[0];
    const properties=materials.parameters(material);
    assert.equal(properties.relative_to_ec,true);
    assert.equal(properties.DIFFR_tex,'white');
    for(const [i,axis] of [...'xyz'].entries()){
      assert.ok(Math.abs(Number(codec.get(surface,'tint_color_a.'+axis))-terrainTint(color)[i])<1e-6);
    }
  }
  const delta=diffPreview(before,preview,{scene:'blank',revision:2,baseRevision:1});
  assert.ok(delta.chunks?.some(([_,cells])=>cells.some(c=>c.colors?.[1]===brush.color)));
  const bounds={min:[0,0,0] as Vec3,max:[0,0,0] as Vec3};
  const bundle=captureRegion(codec,file,project,{ids:[],bounds,volume:true},['mirror_1']);
  validateBundle(bundle);
  const stamped={kind:'stamp' as const,id:900*0x100000+1,position:[9,9,2] as Vec3,yaw:90,bundle};
  assert.deepEqual(stampPaint(stamped).find(p=>p.color===brush.color),{cell:[9,9,1],face:3,color:brush.color});
  const after=applyProject(pkg,{...blank,operations:[...operations,stamped,{kind:'terrainPaint',id:0,faces:[{...brush,color:null}]}]},codec);
  const view=levelView(pkg,blank.template,after,codec);
  assert.equal(view.terrain!.find(c=>c.x===0&&c.y===0)?.colors?.[1],'#283752');
  assert.equal(view.terrain!.find(c=>c.x===9&&c.y===9&&c.z===2)?.colors?.[3],brush.color);
});

test('游戏导出按最终地形剔除内部面，挖掉相邻格后外侧重新出现',{skip:!native},()=>{
  const {pkg,codec,hash}=source();
  const draft=createBlank(hash,'test',4,4);
  const change=(x:number,y:number,z:number,solid=true):EditOp=>({kind:'terrain',id:0,cells:[{x,y,z,solid}]});
  const project={...draft,operations:[
    change(1,1,2),change(2,1,2),change(1,1,3),
    {kind:'terrainPaint',id:0,faces:[{cell:[1,1,2],face:0,color:'#e98150'},{cell:[1,1,2],face:1,color:'#e98150'}]} satisfies EditOp,
  ]};
  const raw=applyProject(pkg,project,codec);
  const runtime=(p:EditorProject)=>parseEntities(buildChanges(pkg,p,codec).get('data-common/'+p.name+'.entities')!);
  const face=(file:typeof raw,cell:Vec3,point:Vec3)=>file.records.find(record=>
    record.type==='Inanimate'&&codec.get(record,'entity_name','')==='editor_voxel_'+cell.join(',')&&
    position(record)?.every((n,i)=>Math.abs(n-point[i])<.0001)
  );
  const out=runtime(project);
  assert.ok(face(raw,[1,1,2],[1.5,1,2.5]));
  assert.equal(face(out,[1,1,2],[1.5,1,2.5]),undefined);
  assert.equal(face(out,[2,1,2],[1.5,1,2.5]),undefined);
  assert.equal(face(out,[1,1,2],[1,1,3]),undefined);
  assert.ok(face(out,[1,1,3],[1,1,4]));
  assert.equal(face(out,[2,1,2],[2.5,1,2.5]),undefined);
  const painted=face(raw,[1,1,2],[.49,1,2.5])!;
  assert.ok(painted);
  const exportedPainted=out.records.find(record=>record.id===painted.id)!;
  for(const axis of ['x','y']){
    assert.equal(codec.get(exportedPainted,'scale.'+axis,1),1);
    assert.equal(codec.get(face(out,[1,1,3],[1,1,4])!,'scale.'+axis,1),1);
  }
  for(const key of ['materials','tint_color_a.x','tint_color_a.y','tint_color_a.z'])assert.deepEqual(codec.get(exportedPainted,key),codec.get(painted,key));
  assert.deepEqual(out.records.filter(record=>record.type==='Wall_Set'),raw.records.filter(record=>record.type==='Wall_Set'));

  const carved=runtime({...project,operations:[...project.operations,change(2,1,2,false),change(1,1,3,false)]});
  assert.ok(face(carved,[1,1,2],[1.51,1,2.5]));
  assert.ok(face(carved,[1,1,2],[1,1,3]));
});

test('地形材质独立于刷色，存档重开、区域旋转和游戏资源依赖一致',{skip:!native},()=>{
  const {pkg,codec,hash}=source();
  const blank=createBlank(hash,'test',4,4);
  const cell:Vec3=[0,0,-1];
  const ground={cell,face:4,material:'Floor_Tile_A'} as const;
  const wall={cell,face:1,material:'Brick_A'} as const;
  const paint:EditOp={kind:'terrainPaint',id:0,faces:[{cell,face:4,color:'#177195'}],materials:[ground,wall]};
  const project:EditorProject=JSON.parse(JSON.stringify({...blank,operations:[paint]}));
  const file=applyProject(pkg,project,codec);
  const view=()=>levelView(pkg,blank.template,file,codec);
  const tile=view().terrain!.find(c=>c.x===0&&c.y===0)!;
  assert.equal(tile.colors?.[4],'#177195');
  assert.deepEqual(tile.materials,{1:'Brick_A',4:'Floor_Tile_A'});
  const changes=buildChanges(pkg,project,codec);
  const manifest=changes.get('data-common/'+project.name+'.level_manifest')!.toString();
  for(const dependency of ['Floor_Tile_A-DIFFR','Brick_A-DIFFR','Shape_Plane_Square_1'])assert.ok(manifest.includes(dependency));
  const nativeMaterials=new NativeMaterials(new GamePackage(fs.readFileSync(path.join(root,'data','materials.package'))));
  for(const option of terrainMaterialOptions)assert.equal(nativeMaterials.material(option.material).map,option.textures[0]);
  const output=parseEntities(changes.get('data-common/'+project.name+'.entities')!);
  assert.ok(output.records.some(record=>record.type==='Inanimate'&&(codec.get(record,'materials') as string[])?.[0]==='Brick_A'));
  const bundle=captureRegion(codec,file,project,{ids:[],bounds:{min:[0,0,0],max:[0,0,0]},volume:true},['mirror_1']);
  const stamp={kind:'stamp' as const,id:900*0x100000+1,position:[9,9,2] as Vec3,yaw:90,bundle};
  assert.deepEqual(stampMaterials(stamp).find(row=>row.material==='Brick_A'),{cell:[9,9,1],face:3,material:'Brick_A'});
  const reset=applyProject(pkg,{...project,operations:[paint,{kind:'terrainPaint',id:0,materials:[{...ground,material:null}]}]},codec);
  const resetTile=levelView(pkg,blank.template,reset,codec).terrain!.find(c=>c.x===0&&c.y===0)!;
  assert.equal(resetTile.colors?.[4],'#177195');
  assert.deepEqual(resetTile.materials,{1:'Brick_A'});
});

test('跨块及上下层擦除后恢复缺盖且不改动碰撞记录',{skip:!native},()=>{
  const {pkg,codec}=source();
  const file=parseEntities(pkg.get('data-common/3d_intro_heroes.entities'));
  const prototype=file.records.find(record=>record.type==='Wall_Set'&&Number(codec.get(record,'wall_data.bits.count'))===1)!;
  file.records=[];
  let serial=900*0x100000+1;
  appendVoxelTerrain(codec,file,[[15,0,0],[16,0,0],[16,0,1]],prototype,()=>serial++);
  applyTerrain(pkg,codec,file,{kind:'terrain',id:0,cells:[{x:16,y:0,z:1,solid:false},{x:15,y:0,z:0,solid:false}]});
  const runtime=runtimeTerrainFaces(codec,file);
  const tops=runtime.filter(record=>record.type==='Inanimate'&&codec.get(record,'entity_name')==='editor_voxel_16,0,0'&&position(record)?.[2]===1);
  assert.equal(tops.length,1);
  assert.equal(codec.get(tops[0],'scale.x',1),1);
  assert.deepEqual(runtime.filter(record=>record.type==='Wall_Set'),file.records.filter(record=>record.type==='Wall_Set'));
});
