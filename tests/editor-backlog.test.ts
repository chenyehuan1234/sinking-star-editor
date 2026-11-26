import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {test} from 'node:test';
import {Ray,Vector3} from 'three';
import {assetFamilies} from '../src/asset-variants';
import {beamCardColors,beamColorValues,beamDirection,configureBeam,nextBeamRotation,resolveBeam,type BeamMount} from '../src/beam-emitter';
import type {ObjectCatalog,ObjectPreset} from '../src/catalog-types';
import {applyCameraEdits} from '../src/core/camera-objects';
import {applyCamera} from '../src/core/camera';
import {parseEntities,writeEntities} from '../src/core/entities';
import {GamePackage} from '../src/core/package';
import {duplicateRecords} from '../src/core/profiles';
import {placeNative} from '../src/core/placement';
import {rotateSampledObject} from '../src/core/regions';
import {PropertyCodec} from '../src/core/properties';
import {ExeReflection} from '../src/core/reflection';
import {standaloneTitle} from '../src/main/home-library';
import {adjacentTerrainSide,VoxelIndex} from '../src/terrain-edit';
import type {EditorProject,RegionBundle} from '../src/shared';

function emitter(key:string,mount:BeamMount):ObjectPreset{
  return {key:key.repeat(24),type:'Promesst_Light',template:'mirror_1',sourceId:1,category:'mechanism',label:'Beam',mesh:'emitter',materials:[],
    signature:{vertical_up:mount==='up',vertical_down:mount==='down'},values:{},tags:[],parsed:true,placement:'single',verification:'native-data'};
}

test('发射器分类各九色，竖直四步循环与反向旋转可往返',()=>{
  const catalog:ObjectCatalog={
    version:1,schemaRevision:4,sourceHash:'fixture',exeHash:'fixture',build:'fixture',generatedAt:'',
    presets:[emitter('a','horizontal'),emitter('b','up'),emitter('c','down')],types:[],
    totals:{levels:1,entities:3,types:1,meshes:3,textures:0,presets:3},
  };
  const families=assetFamilies(catalog);
  assert.equal(families.length,2);
  for(const family of families){
    assert.deepEqual(family.variants.map(v=>v.preset.signature.color),beamCardColors);
    assert.equal(family.variants.length,9);
    assert.equal(family.variants[0].preset.placementValues?.color,0);
    for(const variant of family.variants)assert.deepEqual(resolveBeam(catalog,variant.preset.key),variant.preset);
  }
  let pose:{mount:BeamMount;yaw:number}={mount:'up',yaw:0};
  for(const expected of [{mount:'up',yaw:90},{mount:'down',yaw:90},{mount:'down',yaw:0},{mount:'up',yaw:0}]){
    const next=nextBeamRotation(pose.mount,pose.yaw);
    assert.deepEqual(next,expected);
    assert.deepEqual(nextBeamRotation(next.mount,next.yaw,true),pose);
    pose=next;
  }
  assert.deepEqual([0,90,180,270].map(yaw=>beamDirection('horizontal',yaw).label),['+X','+Y','−X','−Y']);
  for(const mount of ['horizontal','up','down'] as const){
    const next=nextBeamRotation(mount,0,false,45);
    assert.deepEqual(next,{mount,yaw:45});
    assert.deepEqual(nextBeamRotation(mount,next.yaw,true,45),{mount,yaw:0});
    const configured=configureBeam(catalog.presets[0],0,mount,45);
    assert.deepEqual(resolveBeam(catalog,configured.key),configured);
  }
  assert.equal(beamDirection('horizontal',45).label,'+X +Y');
  assert.equal(beamDirection('down',90).label,'−Z');
  assert.equal(beamColorValues(0)['tint_color_a.x'],.1);
});

test('未命名的单关采用文件名，显式标题独立于文件名和原生 ID',()=>{
  const level={name:'level_1234'} as EditorProject;
  assert.equal(standaloneTitle('西侧机关.sstar.json',level),'西侧机关');
  assert.equal(standaloneTitle('旧文件名.sstar.json',{...level,title:'北侧机关'}),'北侧机关');
});

test('高墙两侧吸附到同高外侧格，较近支撑面仍优先',()=>{
  const wall=new VoxelIndex([{x:-2,y:1,z:3},{x:-2,y:1,z:4}]);
  const fromWest=new Ray(new Vector3(-9,1,3.5),new Vector3(1,0,0));
  const fromSouth=new Ray(new Vector3(-2,-5,2.5),new Vector3(0,1,0));
  assert.deepEqual(adjacentTerrainSide(wall,fromWest),[-3,1,3]);
  assert.deepEqual(adjacentTerrainSide(wall,fromSouth),[-2,0,2]);
  assert.equal(adjacentTerrainSide(wall,fromWest,new Vector3(-5,1,3.5)),undefined);
  assert.equal(adjacentTerrainSide(wall,new Ray(new Vector3(-2,1,10),new Vector3(0,0,-1))),undefined);
});

const root=process.env.SINKING_STAR_GAME??'';
const available=existsSync(root+'/sinking_star.exe');
function native(){
  const pkg=new GamePackage(readFileSync(root+'/data/levels.package'));
  const codec=new PropertyCodec(new ExeReflection(readFileSync(root+'/sinking_star.exe')));
  const open=(name:string)=>parseEntities(pkg.get('data-common/'+name+'.entities'));
  return {pkg,codec,open};
}

test('原生发射器写回蓝色与上下模型，盗贼衣柜独立放置清除存在组标志',{skip:!available},()=>{
  const {pkg,codec,open}=native();
  const beams=open('elevator_mechanic'),source=beams.records.find(r=>r.type==='Promesst_Light'&&codec.get(r,'vertical_up'))!;
  assert.ok(source);
  const target={...beams,records:[] as typeof beams.records};
  const template=configureBeam(emitter('a','up'),9,'down',90);
  placeNative(pkg,codec,target,{kind:'prefab',template:'elevator_mechanic',sourceId:source.id,id:900*0x100000+1,position:[1,2,3],values:template.placementValues});
  const reread=parseEntities(writeEntities(target)).records[0];
  assert.equal(codec.get(reread,'color'),9);
  assert.equal(codec.get(reread,'mesh'),'GAME_PROM_Laser_Base_Down');
  assert.equal(codec.get(reread,'vertical_up'),false);
  assert.equal(codec.get(reread,'vertical_down'),true);
  const bundle:RegionBundle={format:'sstar-region',version:1,sourceHash:'0'.repeat(64),sourceBuild:'fixture',name:'beam',sources:['elevator_mechanic'],
    records:[{id:reread.id,type:reread.type,diff:reread.diff.toString('base64')}],terrain:[],warnings:[]};
  const flipped=rotateSampledObject(codec,bundle,0,true).records[0];
  const sampled={...reread,diff:Buffer.from(flipped.diff,'base64')};
  assert.equal(codec.get(sampled,'color'),9);
  assert.equal(codec.get(sampled,'vertical_up'),true);
  assert.equal(codec.get(sampled,'mesh'),'GAME_PROM_Laser_Base_Up');
  const costumes=new Set<string>(),flagsType=codec.reflection.flatten('Undoable_Entity_Data').find(f=>f.name==='entity_flags')!.type;
  const groupBit=BigInt(codec.reflection.enumValues(flagsType).find(f=>f.name==='IN_EXISTENCE_GROUP')!.value);
  for(const entry of pkg.entries.filter(e=>e.name.endsWith('.entities'))){
    for(const wardrobe of parseEntities(entry.data).records.filter(r=>r.type==='Wardrobe'&&Number(codec.get(r,'skill_flags'))===4)){
      const mesh=String(codec.get(wardrobe,'mesh'));
      const appearance=JSON.stringify([mesh,codec.get(wardrobe,'materials',[])]);
      if(costumes.has(appearance)||!(BigInt(String(codec.get(wardrobe,'entity_flags')))&groupBit))continue;
      costumes.add(appearance);
      const id=900*0x100000+target.records.length+1;
      placeNative(pkg,codec,target,{kind:'prefab',template:entry.name.slice(12,-9),sourceId:wardrobe.id,id,position:[1,2,3]});
      const placed=target.records.find(r=>r.id===id)!;
      assert.equal(codec.get(placed,'mesh'),mesh);
      assert.deepEqual(codec.get(placed,'materials'),codec.get(wardrobe,'materials'));
      assert.equal(codec.get(placed,'skill_flags'),4);
      assert.equal(codec.get(placed,'group_id'),0);
      assert.equal(BigInt(String(codec.get(placed,'entity_flags')))&groupBit,0n);
    }
    if(costumes.size>=2)break;
  }
  assert.ok(costumes.size>=2);
});

test('原地复制保留门闸频道和视觉偏移，角色副本保留控制身份',{skip:!available},()=>{
  const {codec,open}=native(),file=open('make_thief_goblin_maze_v2');
  const gate=file.records.find(r=>r.type==='Gate')!;
  const actor=file.records.find(r=>r.type==='Guy')!;
  const gateId=900*0x100000+25,actorId=gateId+1;
  const before=codec.patch(gate,{'position.x':75,'visual_position.x':76.5,flavor:777,notted:true});
  file.records[file.records.indexOf(gate)]=before;
  duplicateRecords(codec,file,{kind:'duplicate',id:gate.id,copies:[{id:gate.id,newId:gateId},{id:actor.id,newId:actorId}],offset:[0,0,0],copyPolicy:'preserve'});
  const clone=file.records.find(r=>r.id===gateId)!;
  for(const field of ['position.x','visual_position.x','flavor','notted','mesh'])assert.equal(codec.get(clone,field),codec.get(before,field));
  const copiedActor=file.records.find(r=>r.id===actorId)!;
  assert.equal(codec.get(copiedActor,'turn_order_id'),codec.get(actor,'turn_order_id')||actor.id);
});

test('总览匹配本关主镜头曝光，保留取景和缺省字段',{skip:!available},()=>{
  const {pkg,codec,open}=native(),file=open('mirror_1'),source=file.records.find(r=>r.type==='Camera_Control')!;
  const overview=open('skipping_near_beams_v2').records.find(r=>r.type==='Camera_Control'&&codec.get(r,'is_for_map_overview',false))!;
  const id=900*0x100000+1,template='skipping_near_beams_v2';
  applyCameraEdits(codec,file,[{kind:'clone',sourceId:overview.id,sourceTemplate:template,ids:{[overview.id]:id},offset:[0,0,0]}],pkg);
  const original=file.records.find(r=>r.id===id)!;
  assert.notEqual(codec.get(original,'exposure_in_stops'),codec.get(source,'exposure_in_stops'));
  applyCameraEdits(codec,file,[{kind:'match-exposure',id,sourceId:source.id}],pkg);
  const result=file.records.find(r=>r.id===id)!;
  for(const key of ['position.x','position.z','orientation.w','position_id','fov_vertical','is_for_map_overview'])assert.equal(codec.get(result,key),codec.get(original,key));
  for(const key of ['manual_exposure','exposure_in_stops','auto_exposure_tau'])assert.equal(codec.get(result,key),codec.get(source,key));
});

test('旧模板创建的总览沿用当前分屏镜头曝光，原版关卡的现有总览保持字节一致',{skip:!available},()=>{
  const {pkg,codec,open}=native(),file=open('mirror_1');
  const main=file.records.find(record=>record.type==='Camera_Control')!;
  const nativeOverview=open('skipping_near_beams_v2'),source=nativeOverview.records.find(record=>record.type==='Camera_Control'&&codec.get(record,'is_for_map_overview',false))!;
  const id=900*0x100000+1,otherId=id+1;
  file.records.push({...codec.patch(main,{exposure_in_stops:13}),id:otherId});
  const template='skipping_near_beams_v2';
  applyCamera(codec,file,{mode:'screens',screenCameraId:main.id,screenSize:[5,5],edits:[
    {kind:'clone',sourceId:source.id,sourceTemplate:template,ids:{[source.id]:id},offset:[0,0,0]},
  ]},pkg);
  const overview=file.records.find(record=>record.id===id)!;
  assert.equal(codec.get(overview,'exposure_in_stops'),codec.get(main,'exposure_in_stops'));
  assert.equal(codec.get(overview,'position.z'),codec.get(source,'position.z'));
  assert.equal(codec.get(overview,'fov_vertical'),codec.get(source,'fov_vertical'));
  applyCamera(codec,nativeOverview,{mode:'template'},pkg);
  assert.deepEqual(nativeOverview.records.find(record=>record.id===source.id)?.diff,source.diff);
});
