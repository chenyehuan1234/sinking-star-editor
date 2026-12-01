import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {appearancePurpose,rememberEntityPurpose} from '../src/render-purpose';
import {categoryOf,defaultDisplay,visibility} from '../src/renderer/scene-display';
import {GamePackage,sha256} from '../src/core/package';import {parseEntities,writeEntities} from '../src/core/entities';
import {PropertyCodec} from '../src/core/properties';import {ExeReflection} from '../src/core/reflection';
import {applyProject,buildChanges,levelView,prepareProjectReplay,type ProjectReplayCheckpoint} from '../src/core/project';import {createBlank} from '../src/core/blank';
import {cameraEditConfig,newCameraClone,sourceCamera} from '../src/core/camera-objects';
import {linkViewGiver} from '../src/core/view-giver';import {cameraViewGivers} from '../src/camera-switching';
import {validateReferences} from '../src/core/mechanisms';
import {cameraViewFrame} from '../src/camera-math';
import {writeRuntimeEntities} from '../src/core/runtime-views';
import type {CameraPose,EditorProject,EntityView,ViewGiverLinkRequest} from '../src/shared';

test('视角卷轴与相机辅助模型按类型区分，默认可见可选，不受装饰开关误隐藏',()=>{
 const e={id:1,type:'View_Giver',editable:true,mesh:'GAME_EX_CamControl_Scroll',position:[0,0,0],bytes:0,yaw:0,cloneable:true}as EntityView;
 assert.equal(appearancePurpose(e),'scenery');assert.equal(categoryOf(e),'mechanism');assert.equal(visibility(e,defaultDisplay(),0),'visible');
 rememberEntityPurpose(e,'helper');assert.equal(appearancePurpose({...e,renderPurpose:'helper'}),'scenery');assert.equal(appearancePurpose(e),'scenery');
 assert.equal(appearancePurpose({...e,type:'Inanimate',mesh:'GAME_EX_CamControl_Arrow'}),'helper');
});

const game=process.env.SINKING_STAR_GAME??'',available=fs.existsSync(game+'/sinking_star.exe');
const pkg=available?new GamePackage(fs.readFileSync(game+'/data/levels.package')):null,c=available?new PropertyCodec(new ExeReflection(fs.readFileSync(game+'/sinking_star.exe'))):null;
const hash=pkg?sha256(pkg.buffer):'',id=900*0x100000+1;
function fixture(){const p=createBlank(hash,'native-test'),scroll=parseEntities(pkg!.get('data-common/3d_intro_heroes.entities')).records.find(r=>r.type==='View_Giver')!;p.operations.push({kind:'prefab',id,template:'3d_intro_heroes',sourceId:scroll.id,position:[2,3,0]});return p;}
const view=(p:EditorProject)=>levelView(pkg!,p.template,applyProject(pkg!,p,c!),c!);
const link=(p:EditorProject,cameraId:number,slot:ViewGiverLinkRequest['slot']='view',ids=[id])=>linkViewGiver(pkg!,c!,p,{ids,cameraId,slot});

test('下拉关联主镜头时复制辅助视角，保留主镜头、原工程和完整构图；撤销可完整恢复',{skip:!available},()=>{
 const p=fixture(),main=view(p).camera!.controls[0],pose={position:[4,-8,14]as[number,number,number],target:[2,3,0]as[number,number,number],up:[0,0,1]as[number,number,number]};
 p.camera={mode:'single',controls:[{id:main.id,fov:39,nativePose:pose}]};
 const before=JSON.stringify(p),bytes=writeEntities(applyProject(pkg!,p,c!)),result=link(p,main.id),after=view(result.project),aux=after.camera!.controls.find(v=>v.id===result.cameraId)!;
 assert.equal(JSON.stringify(p),before);assert.ok(result.copied);assert.notEqual(aux.id,main.id);assert.equal(aux.primary,false);assert.equal(aux.overview,false);assert.ok(aux.name);
 assert.equal(after.camera!.controls.find(v=>v.id===main.id)!.primary,true);assert.equal(aux.fov,39);assert.deepEqual(result.project.camera!.controls!.find(v=>v.id===aux.id)!.nativePose,pose);
 assert.deepEqual(cameraViewGivers(after)[0].cameras.map(v=>v.id),[aux.id]);assert.deepEqual(validateReferences(c!,applyProject(pkg!,result.project,c!)),[]);
 assert.deepEqual(writeEntities(applyProject(pkg!,p,c!)),bytes);assert.deepEqual(writeEntities(applyProject(pkg!,JSON.parse(JSON.stringify(result.project)),c!)),writeEntities(applyProject(pkg!,result.project,c!)));
});

test('已有辅助镜头直接关联，重复选择不增加相机；批量卷轴使用同一镜头',{skip:!available},()=>{
 const p=fixture(),main=view(p).camera!.controls[0],first=link(p,main.id),count=view(first.project).camera!.controls.length;
 const again=link(first.project,first.cameraId);assert.equal(again.copied,false);assert.equal(view(again.project).camera!.controls.length,count);
 const other=structuredClone(p.operations[0]);other.id=id+500;again.project.operations.push(other);
 const both=link(again.project,first.cameraId,'view',[id,id+500]);assert.deepEqual(cameraViewGivers(view(both.project)).map(g=>g.cameras.map(v=>v.id)),[[first.cameraId],[first.cameraId]]);
});

test('规则分屏主镜头关联卷轴时复制普通取景，卷轴不继承分屏姿态和视角',{skip:!available},()=>{
 const p=fixture(),main=view(p).camera!.controls[0],nativePose:CameraPose={position:[4,-8,14],target:[2,3,0],up:[0,0,1]};
 p.camera={mode:'screens',screenCameraId:main.id,controls:[{id:main.id,nativePose,fov:48,screenFov:30,pose:{position:[0,-4,8],target:[0,0,0],up:[0,0,1]}}]};
 const result=link(p,main.id),after=view(result.project),linked=cameraViewGivers(after)[0].cameras[0];
 assert.equal(linked.id,result.cameraId);
 assert.deepEqual(linked.position,[4,-8,14]);
 assert.equal(linked.fov,48);
 assert.equal(after.camera!.controls.find(camera=>camera.id===main.id)!.fov,30);
 assert.equal(result.project.camera!.controls!.find(control=>control.id===linked.id)!.pose,undefined);
});

test('辅助镜头改名同步原生名称关联，保存重开与撤销均保持正确目标',{skip:!available},()=>{
 const p=fixture(),result=link(p,view(p).camera!.controls[0].id),before=structuredClone(result.project);
 result.project.camera=cameraEditConfig(result.project.camera,{kind:'patch',id:result.cameraId,values:{entity_name:'我自己的俯视图'}});
 const after=view(JSON.parse(JSON.stringify(result.project))),giver=cameraViewGivers(after)[0];assert.equal(giver.name,'我自己的俯视图');assert.deepEqual(giver.cameras.map(v=>v.id),[result.cameraId]);
 assert.notEqual(cameraViewGivers(view(before))[0].name,giver.name);
});

test('两个总览槽按 ID 独立关联，清除辅助关联不改总览和存在组',{skip:!available},()=>{
 const p=fixture(),source=sourceCamera(c!,pkg!,'overview');p.camera=cameraEditConfig(undefined,newCameraClone(c!,applyProject(pkg!,p,c!),source.file,source.root.id,[0,0,0],source.template));
 const map=view(p).camera!.controls.find(v=>v.overview)!,a=link(p,map.id,'overview'),b=link(a.project,map.id,'overview2'),linked=link(b.project,view(p).camera!.controls.find(v=>!v.overview)!.id),cleared=link(linked.project,0);
 const r=applyProject(pkg!,cleared.project,c!).records.find(r=>r.id===id)!;assert.equal(c!.get(r,'viewpoint_name',''),'');assert.equal(c!.get(r,'map_overview_id'),map.id);assert.equal(c!.get(r,'map_overview_id_2'),map.id);assert.equal(c!.get(r,'group_id',0),0);
 assert.throws(()=>link(p,map.id),/请选择玩法镜头/);assert.throws(()=>link(p,view(p).camera!.controls.find(v=>!v.overview)!.id,'overview'),/请选择地图总览/);
});

test('单屏构建用卷轴解锁命名总览，规则分屏保留原生 ID，工程和预览保留两个槽',{skip:!available},()=>{
 const p=fixture(),source=sourceCamera(c!,pkg!,'overview');
 p.camera=cameraEditConfig({mode:'single'},newCameraClone(c!,applyProject(pkg!,p,c!),source.file,source.root.id,[0,0,0],source.template));
 const map=view(p).camera!.controls.find(v=>v.overview)!,authored=link(p,map.id,'overview2').project;
 const before=writeEntities(applyProject(pkg!,authored,c!));
 const built=(project:EditorProject)=>parseEntities(buildChanges(pkg!,project,c!).get(`data-common/${project.name}.entities`)!);
 const single=built(authored),scroll=single.records.find(r=>r.id===id)!,camera=single.records.find(r=>r.id===map.id)!;
 assert.equal(c!.get(scroll,'viewpoint_name'),c!.get(camera,'entity_name'));
 assert.equal(c!.get(scroll,'map_overview_id_2'),0);
 assert.equal(c!.get(camera,'is_for_map_overview'),false);
 assert.equal(c!.get(camera,'minus_one_if_not_primary'),-1);
 for(const field of ['orientation.w','position.z','fov_vertical','exposure_in_stops'])assert.equal(c!.get(camera,field),c!.get(parseEntities(before).records.find(r=>r.id===map.id)!,field));
 assert.deepEqual(writeEntities(applyProject(pkg!,authored,c!)),before);

 const split={...authored,camera:{...authored.camera!,mode:'screens' as const}};
 const splitAuthored=applyProject(pkg!,split,c!),splitBuilt=built(split);
 const originalScroll=splitAuthored.records.find(r=>r.id===id)!,runtimeScroll=splitBuilt.records.find(r=>r.id===id)!;
 assert.equal(c!.get(originalScroll,'viewpoint_name',''),'');
 assert.equal(c!.get(runtimeScroll,'viewpoint_name'),'overview');
 assert.equal(c!.get(runtimeScroll,'map_overview_id',0),0);
 assert.equal(c!.get(runtimeScroll,'map_overview_id_2'),map.id);
 const nonTerrain=(r:typeof originalScroll)=>r.id!==id&&!(r.type==='Inanimate'&&r.diff.includes('editor_voxel_'));
 assert.deepEqual(splitBuilt.records.filter(nonTerrain),splitAuthored.records.filter(nonTerrain));

 const onlyFirst=link({...p,camera:{...p.camera!,mode:'screens'}},map.id,'overview').project;
 const firstScroll=built(onlyFirst).records.find(r=>r.id===id)!;
 assert.equal(c!.get(firstScroll,'viewpoint_name'),'overview');
 assert.equal(c!.get(firstScroll,'map_overview_id'),map.id);
 assert.equal(c!.get(firstScroll,'map_overview_id_2',0),0);

 const extra=link(authored,view(p).camera!.controls.find(v=>!v.overview)!.id),extraFile=built(extra.project);
 const extraScroll=extraFile.records.find(r=>r.id===id)!,extraCamera=extraFile.records.find(r=>r.id===extra.cameraId)!;
 assert.equal(c!.get(extraScroll,'viewpoint_name'),c!.get(extraCamera,'entity_name'));
 assert.equal(c!.get(extraScroll,'map_overview_id_2'),0);
});

test('分屏中从正常游玩镜头复制的卷轴视角写入原生总览槽，主镜头与工程关联保留',{skip:!available},()=>{
 const p=fixture(),main=view(p).camera!.controls[0];
 p.camera={mode:'screens',screenCameraId:main.id,controls:[{id:main.id,fov:39}]};
 const {project,cameraId}=link(p,main.id);
 const pose:CameraPose={position:[3,4,20],target:[3,4,0],up:[0,1,0]};
 project.camera!.controls=[{id:main.id,screenFov:39},{id:cameraId,nativePose:pose,fov:35}];
 const authored=applyProject(pkg!,project,c!),before=writeEntities(authored);
 const built=parseEntities(buildChanges(pkg!,project,c!).get(`data-common/${project.name}.entities`)!);
 const scroll=built.records.find(r=>r.id===id)!,aux=built.records.find(r=>r.id===cameraId)!;
 assert.equal(c!.get(scroll,'viewpoint_name'),'overview');
 assert.equal(c!.get(scroll,'map_overview_id'),cameraId);
 assert.equal(c!.get(scroll,'map_overview_id_2'),0);
 assert.equal(c!.get(aux,'is_for_map_overview'),true);
 assert.equal(c!.get(aux,'minus_one_if_not_primary'),-1);
 assert.equal(c!.get(aux,'position.z'),20);
 assert.equal(c!.get(aux,'fov_vertical'),35);
 assert.deepEqual(built.records.find(r=>r.id===main.id)!.diff,authored.records.find(r=>r.id===main.id)!.diff);
 assert.deepEqual(writeEntities(applyProject(pkg!,project,c!)),before);
 assert.deepEqual(validateReferences(c!,built),[]);
});

test('多层分屏为卷轴选取同层总览，关联范围跟随，编辑器只预览俯视构图',{skip:!available},()=>{
 const p=fixture(),source=sourceCamera(c!,pkg!,'overview');
 p.camera=cameraEditConfig({mode:'screens'},newCameraClone(c!,applyProject(pkg!,p,c!),source.file,source.root.id,[0,0,0],source.template));
 const map=view(p).camera!.controls.find(v=>v.overview)!;
 const authored=applyProject(pkg!,link(p,map.id,'overview').project,c!);
 const settings=authored.records.find(r=>r.type==='Settings')!,scroll=authored.records.find(r=>r.id===id)!;
 const camera=authored.records.find(r=>r.id===map.id)!,markerSource=sourceCamera(c!,pkg!,'overview-region').root;
 const [groundMarker,upperScroll]=[id+400,id+401];
 authored.records=authored.records.map(r=>r===settings?c!.patch(r,{has_upper_layer:true,skyground_barrier:5}):r===camera?c!.patch(r,{'position.z':19,'visual_position.z':19}):r);
 authored.records.push(
  {...c!.patch(scroll,{'position.z':18}),id:upperScroll},
  {...c!.patch(markerSource,{overhead_map_id:map.id,use_for_overhead:true,'position.x':4,'position.y':7,'position.z':0,'props.box_extents.x':6,'props.box_extents.y':4}),id:groundMarker},
 );
 const bytes=writeEntities(authored),runtime=parseEntities(writeRuntimeEntities(authored,c!));
 const record=(id:number)=>runtime.records.find(r=>r.id===id)!;
 const groundCamera=Number(c!.get(record(id),'map_overview_id'));
 assert.notEqual(groundCamera,map.id);
 assert.equal(c!.get(record(groundCamera),'position.z'),0);
 assert.equal(c!.get(record(id),'viewpoint_name'),'overview');
 assert.equal(c!.get(record(upperScroll),'map_overview_id'),map.id);
 assert.equal(c!.get(record(groundMarker),'overhead_map_id'),groundCamera);
 assert.deepEqual(writeEntities(authored),bytes);

 const level=levelView(pkg!,p.template,authored,c!),target={kind:'camera' as const,id:map.id};
 const ground=cameraViewFrame(level,{mode:'screens',controls:[{id:map.id,overviewFloor:'ground'}]},target,1.5)!;
 assert.deepEqual(ground.target,[4,7,0]);
 assert.deepEqual(ground.position.slice(0,2),[4,7]);
 assert.equal(ground.orthographicSpan,8);
 assert.equal(ground.ceiling,5);
 assert.equal(cameraViewFrame(level,{mode:'single'},target)?.orthographicSpan,undefined);
});

test('同名辅助镜头选择后获得唯一原生名称，不篡改其他相机与未知目标',{skip:!available},()=>{
 const p=fixture(),main=view(p).camera!.controls[0],a=link(p,main.id),f=applyProject(pkg!,a.project,c!),edit=newCameraClone(c!,f,f,a.cameraId,[2,0,0]);assert.equal(edit.kind,'clone');if(edit.kind!=='clone')return;
 const other=edit.ids[a.cameraId];a.project.camera=cameraEditConfig(a.project.camera,edit);a.project.camera=cameraEditConfig(a.project.camera,{kind:'patch',id:other,values:{entity_name:view(a.project).camera!.controls.find(v=>v.id===a.cameraId)!.name}});
 const before=JSON.stringify(a.project),result=link(a.project,other),after=view(result.project);assert.equal(JSON.stringify(a.project),before);assert.notEqual(after.camera!.controls.find(v=>v.id===other)!.name,after.camera!.controls.find(v=>v.id===a.cameraId)!.name);assert.deepEqual(cameraViewGivers(after)[0].cameras.map(v=>v.id),[other]);
 assert.throws(()=>link(a.project,0x7fffffff),/不存在/);assert.throws(()=>linkViewGiver(pkg!,c!,p,{ids:[main.id],slot:'view',cameraId:0}),/有效的视角卷轴/);
});

test('先改名再把旧名称给另一镜头，新的下拉关联按稳定 ID 写入，不被旧改名历史覆盖',{skip:!available},()=>{
 const p=fixture(),a=link(p,view(p).camera!.controls[0].id),old=view(a.project).camera!.controls.find(v=>v.id===a.cameraId)!.name;
 a.project.camera=cameraEditConfig(a.project.camera,{kind:'patch',id:a.cameraId,values:{entity_name:'renamed'}});
 const b=link(a.project,view(a.project).camera!.controls.find(v=>v.primary)!.id),other=b.cameraId;
 b.project.camera=cameraEditConfig(b.project.camera,{kind:'patch',id:other,values:{entity_name:old}});
 const final=link(b.project,other);assert.deepEqual(cameraViewGivers(view(final.project))[0].cameras.map(v=>v.id),[other]);
 const raw=structuredClone(final.project);raw.operations.push({kind:'properties',id,values:{viewpoint_name:'manual'}});assert.equal(cameraViewGivers(view(raw))[0].name,'manual');
 const cleared=link(final.project,0);cleared.project.camera=cameraEditConfig(cleared.project.camera,{kind:'delete',ids:[other]});assert.doesNotThrow(()=>applyProject(pkg!,cleared.project,c!));
 const deleted=structuredClone(final.project);deleted.operations.push({kind:'delete',id});assert.doesNotThrow(()=>applyProject(pkg!,deleted,c!));
});

test('追加检查点与完整回放的卷轴改名、清除、重连和删除原生字节一致',{skip:!available},()=>{
 const p=fixture(),linked=link(p,view(p).camera!.controls[0].id);
 let checkpoint:ProjectReplayCheckpoint|undefined;
 const compile=(project:EditorProject)=>{
   const next=prepareProjectReplay(project)(pkg!,c!,undefined,{from:checkpoint,cache:result=>{checkpoint=result;}});
   assert.deepEqual(writeEntities(next),writeEntities(applyProject(pkg!,project,c!)));
   return next;
 };
 const initial=compile(linked.project);
 const renamed={...linked.project,camera:cameraEditConfig(linked.project.camera,{kind:'patch',id:linked.cameraId,values:{entity_name:'audit rename'}})};
 const renameFile=compile(renamed);
 assert.notDeepEqual(writeEntities(initial),writeEntities(renameFile));
 const cleared=link(renamed,0).project;
 compile(cleared);
 const relinked=link(cleared,linked.cameraId).project;
 compile(relinked);
 const deleted=compile({...relinked,operations:[...relinked.operations,{kind:'delete',id}]});
 assert.ok(!deleted.records.some(record=>record.id===id));
 const invalid={...relinked,operations:[...relinked.operations,{kind:'transform' as const,id,position:[Infinity,0,0] as [number,number,number]}]};
 assert.throws(()=>prepareProjectReplay(invalid),/坐标无效/);
 assert.throws(()=>applyProject(pkg!,invalid,c!),/坐标无效/);
});
