import {entranceUnlockFields,isFreezerCondition} from '../association';
import {copyMissingEntryReferences,entryReferenceKey,resolveManagedEntry} from './entry-references';
import {resolveEntityAppearance} from '../render-purpose';
import{applyWater,waterView,validateWaterOp,WATER_TEMPLATE}from'./water';
import {validateEditor,gameplayWorld,gameplayProject} from '../editor-organization';
import {validateSolution} from './solution';
import{applyCharacterControl}from'./character-control';import{applyTopology,topologyView,validateTopology}from'./topology';
import{applyStamp,stampMaterials,stampPaint,validateBundle}from'./regions';
import { GamePackage } from './package';
import { baseFields, canEdit, EDITABLE, parseEntities, patchTransform, position, yawOf, type EntityFile } from './entities';
import type { EditorProject, LevelView, Vec3 } from '../shared';
import{PropertyCodec}from'./properties';
import{MECHANISM_TYPES,REMOVABLE_TYPES,mechanismProperties,validateProperties,transform,rotationValues}from'./mechanisms';
import {editableType,placeNative} from './placement';
import {objectFields,validateNativeProperties,nativeFieldDefault} from './object-catalog';
import {validatePresentation} from '../presentation';
import {applyStory,nativeStory} from './story';
import {applyLevelSettings,levelSettingsView} from './level-settings';
import {validateLevelSettings,type LevelSettings} from '../level-settings';
import {applyTerrainPaint,generatedTerrainName,paintSurfaceTemplate,terrainMaterialTextures,type TerrainPaintReplay} from './terrain-paint';
import {faceKey,faceNormals,validateTerrainFaces,validateTerrainMaterials,validateTerrainPalette,type TerrainFaceMaterial,type TerrainFacePaint,type TerrainPalette} from '../terrain-paint';
import {defaultPrismColors} from '../prism-settings';
import {applyTerrain,TerrainReplay} from './terrain';
import {writeRuntimeEntities} from './runtime-views';
import {mergeManifests} from './manifests';
import {blankFile,updateBlankBounds} from './blank';
import {applyProfile,duplicateRecords} from './profiles';
import {applyCamera,cameraView,validateCamera} from './camera';

export function validateProject(value: unknown): asserts value is EditorProject {
  const p=value as EditorProject;
  if(!p||p.format!=='sinking-star-project'||![1,2,3].includes(p.version)||!/^[a-f0-9]{64}$/.test(p.sourceHash)||typeof p.sourceBuild!=='string'||!validName(p.template)||!validName(p.name)||!Array.isArray(p.operations)||p.operations.length>10000)throw new Error('无效的编辑工程');
  if(p.title!==undefined&&(typeof p.title!=='string'||!p.title.trim()||p.title.length>100))throw Error('关卡标题须为 1–100 字');
  if(p.base){if(![2,3].includes(p.version)||!['blank','template'].includes(p.base.kind))throw new Error('无效的场景基础');if(p.base.kind==='blank'&&![p.base.width,p.base.height].every(n=>Number.isInteger(n)&&n>=4&&n<=128))throw new Error('空白场景尺寸无效');if(p.base.kind==='template'&&p.base.template!==p.template)throw new Error('模板基础与资源模板不一致');}
  validatePresentation(p.presentation);
  validateEditor(p.editor);validateCamera(p.camera);validateTopology(p.topology);
  if(p.editor?.solution!==undefined)validateSolution(p.editor.solution);
  for(const o of p.operations){
    if(!o||!['terrainPaint','levelSettings','water','waterCreate','waterResize','control','stamp','transform','clone','delete','properties','prefab','terrain','profile','duplicate'].includes(o.kind)||!Number.isInteger(o.id)||o.id<0||o.id>0xffffffff)throw new Error('无效的编辑操作');
    if(o.kind==='levelSettings')validateLevelSettings(o.values);
    if(o.kind==='terrainPaint'){
      if(o.defaults===undefined&&o.faces===undefined&&o.materials===undefined)throw Error('缺少地形外观');
      if(o.defaults!==undefined)validateTerrainPalette(o.defaults);
      if(o.faces!==undefined)validateTerrainFaces(o.faces,4096);
      if(o.materials!==undefined)validateTerrainMaterials(o.materials,4096);
    }
    if(o.kind==='water'||o.kind==='waterCreate'||o.kind==='waterResize')validateWaterOp(o);
    if(o.kind==='control'&&(!Array.isArray(o.ids)||!o.ids.includes(o.id)||!o.ids.length||o.ids.length>2000||new Set(o.ids).size!==o.ids.length||o.ids.some(id=>!Number.isInteger(id)||id<1||id>0xffffffff)||o.targetId!==undefined&&(!Number.isInteger(o.targetId)||o.targetId<1||o.targetId>0xffffffff)))throw Error('原生角色控制设置无效');
    if(o.kind==='profile'&&(!validName(o.template)||!Number.isInteger(o.sourceId)||o.sourceId<0||o.sourceId>0xffffffff||o.preserveGateResponse!==undefined&&o.preserveGateResponse!==true))throw new Error('原版配置无效');
    if(o.kind==='stamp'){if(p.version!==3)throw new Error('区域快照需要 v3 工程');validateBundle(o.bundle);if(o.bundle.sourceHash!==p.sourceHash||o.bundle.sourceBuild!==p.sourceBuild)throw Error('区域快照与工程源版本不一致');if(!Number.isInteger(o.yaw)||o.yaw%90)throw new Error('区域旋转必须为90度倍数');}
    if(o.kind==='duplicate'&&o.copyPolicy!==undefined&&!['preserve','independent'].includes(o.copyPolicy))throw Error('复制策略无效');
    if(o.kind==='duplicate'&&o.associations!==undefined&&!['independent','shared'].includes(o.associations))throw new Error('复制关联策略无效');
    if(o.kind==='duplicate'&&(!Array.isArray(o.copies)||!o.copies.length||o.copies.length>2000||o.copies.some(p=>![p.id,p.newId].every(n=>Number.isInteger(n)&&n>0&&n<=0xffffffff))||!Array.isArray(o.offset)||o.offset.length!==3||!o.offset.every(n=>Number.isFinite(n)&&Math.abs(n)<10000)))throw new Error('批量复制无效');
    if(o.kind==='terrain'&&(!Array.isArray(o.cells)||o.cells.length>10000||o.cells.some(p=>!p||![p.x,p.y,p.z].every(v=>Number.isInteger(v)&&Math.abs(v)<10000)||typeof p.solid!=='boolean')))throw new Error('地形笔刷数据无效');
    if('position'in o&&(!Array.isArray(o.position)||o.position.length!==3||!o.position.every(v=>Number.isFinite(v)&&Math.abs(v)<=100000)))throw new Error('坐标无效');
    if(o.kind==='transform'&&o.yaw!==undefined&&(!Number.isFinite(o.yaw)||Math.abs(o.yaw)>36000))throw new Error('朝向无效');
    if(o.kind==='transform')for(const [key,length]of[['rotation',4],['scale',3]]as const){const a=o[key];if(a!==undefined&&(!Array.isArray(a)||a.length!==length||!a.every(v=>Number.isFinite(v)&&Math.abs(v)<=10000)||(key==='rotation'&&Math.abs(Math.hypot(...a)-1)>.01)||(key==='scale'&&a.some(v=>Math.abs(v)<.0001))))throw new Error('旋转或缩放无效');}
    if(o.kind==='clone'&&(!Number.isInteger(o.newId)||o.newId<1||o.newId>0xffffffff||!Array.isArray(o.position)))throw new Error('复制实体 ID 或坐标无效');
    if(o.kind==='prefab'&&(!validName(o.template)||!Number.isInteger(o.sourceId)||o.sourceId<0||o.sourceId>0xffffffff||!Array.isArray(o.position)||o.standaloneFreezer!==undefined&&(typeof o.standaloneFreezer!=='boolean'||o.standaloneFreezer&&o.assembly)))throw new Error('物件预设无效');
    if(o.kind==='properties'&&o.sourceTemplate!==undefined&&!validName(o.sourceTemplate))throw new Error('属性资源来源无效');
    if(o.kind==='properties'&&o.entryTargets!==undefined&&(!o.entryTargets||typeof o.entryTargets!=='object'||Array.isArray(o.entryTargets)||Object.entries(o.entryTargets).some(([field,id])=>!isFreezerCondition(field)||!validName(id)||o.values?.[field]!==0)))throw Error('解冻条件入口引用无效');
    if(o.kind==='properties'&&o.viewCameraId!==undefined&&(!Number.isInteger(o.viewCameraId)||o.viewCameraId<0||o.viewCameraId>0xffffffff||typeof o.values.viewpoint_name!=='string'))throw Error('卷轴镜头标识无效');
  }
}
import {copyReplayBase,ReplayError} from './compatible-preview';

export function validName(s: unknown): s is string {return typeof s==='string'&&/^[a-zA-Z0-9_.-]{1,100}$/.test(s)&&s!=='.'&&!s.includes('..');}
export type ProjectReplayCheckpoint={
  count:number;file:EntityFile;settings:LevelSettings;palette:TerrainPalette;paint:Map<string,TerrainFacePaint>;materials:Map<string,TerrainFaceMaterial>;terrainPaint?:TerrainPaintReplay;
};
type ProjectReplayReuse={from?:ProjectReplayCheckpoint;cache?:(checkpoint:ProjectReplayCheckpoint)=>void};
export function applyNamedProject(pkg:GamePackage,project:EditorProject,title:string,codec:PropertyCodec){
  try{return applyProject(pkg,project,codec);}
  catch(error){throw Error('「'+title+'」'+(error as Error).message,{cause:error});}
}

export function applyProject(pkg:GamePackage,project:EditorProject,codec?:PropertyCodec,base?:EntityFile,reuse?:ProjectReplayReuse):EntityFile {
  validateProject(project);
  return applyValidatedProject(pkg,project,codec,base,reuse);
}

// An appended preview must validate before cache lookup or encoding its
// suffix. Replay the very same worker-owned snapshot without a second pass.
export function prepareProjectReplay(project:EditorProject){
  validateProject(project);
  return (pkg:GamePackage,codec?:PropertyCodec,base?:EntityFile,reuse?:ProjectReplayReuse)=>
    applyValidatedProject(pkg,project,codec,base,reuse);
}
function applyValidatedProject(pkg:GamePackage,project:EditorProject,codec?:PropertyCodec,base?:EntityFile,reuse?:ProjectReplayReuse):EntityFile {
  const prior=reuse?.from;
  const f=prior?copyReplayBase(prior.file):base??(project.base?.kind==='blank'?(codec?blankFile(pkg,codec,project.base.width,project.base.height):(()=>{throw new Error('空白场景需要游戏类型信息');})()):parseEntities(pkg.get(`data-common/${project.template}.entities`)));
  const settings:LevelSettings={...prior?.settings};
  let palette:TerrainPalette=prior?.palette??{};
  let paint=prior?.paint??new Map<string,TerrainFacePaint>();
  let materials=prior?.materials??new Map<string,TerrainFaceMaterial>();
  let terrainReplay:TerrainReplay|undefined;
  const editMaterials=()=>{if(materials===prior?.materials)materials=new Map(materials);};
  const applyMaterials=(rows:TerrainFaceMaterial[])=>{editMaterials();for(const row of rows){const key=faceKey(row.cell,row.face);if(row.material===null)materials.delete(key);else materials.set(key,row);}};
  function editPaint(){if(paint===prior?.paint)paint=new Map(paint);}
  const applyPaint=(rows:TerrainFacePaint[])=>{editPaint();for(const row of rows){const key=faceKey(row.cell,row.face);if(row.color===null)paint.delete(key);else paint.set(key,row);}};
  for(let operationIndex=prior?.count??0;operationIndex<project.operations.length;operationIndex++)try{
    const o=project.operations[operationIndex];
    if(o.kind==='terrainPaint'){if(o.defaults!==undefined)palette=o.defaults;if(o.faces)applyPaint(o.faces);if(o.materials)applyMaterials(o.materials);continue;}
    if(o.kind==='levelSettings'){if(!codec)throw Error('关卡设置需要原生类型信息');Object.assign(settings,o.values);continue;}
    if(o.kind==='water'||o.kind==='waterCreate'||o.kind==='waterResize'){if(!codec)throw Error('水流编辑需要原生类型信息');applyWater(pkg,codec,f,o);continue;}
    if(o.kind==='control'){if(!codec)throw Error('角色同步控制需要原生类型信息');applyCharacterControl(codec,f,o);continue;}
    if(o.kind==='stamp'){if(!codec)throw new Error('区域放置需要类型信息');applyStamp(pkg,codec,f,o);if(o.bundle.terrainPaint?.length)applyPaint(stampPaint(o));if(o.bundle.terrainMaterials?.length)applyMaterials(stampMaterials(o));continue;}
    if(o.kind==='duplicate'){if(!codec)throw new Error('批量复制需要类型信息');if(o.copies.some(p=>!editableType(f.records.find(r=>r.id===p.id)?.type??'')))throw new Error('不能复制内部对象');duplicateRecords(codec,f,o);continue;}
    if(o.kind==='terrain'){
      if(!codec)throw new Error('地形编辑需要游戏类型信息');
      const continues=project.operations[operationIndex+1]?.kind==='terrain';
      if(continues||terrainReplay){
        terrainReplay??=new TerrainReplay(pkg,codec,f);
        terrainReplay.apply(o);
        if(!continues){terrainReplay.finish();terrainReplay=undefined;}
      }else applyTerrain(pkg,codec,f,o);
      for(const {x,y,z,solid} of o.cells)if(!solid){
        editPaint();editMaterials();
        faceNormals.forEach((_,face)=>{const key=faceKey([x,y,z],face);paint.delete(key);materials.delete(key);});
      }
      continue;
    }
    if(o.kind==='prefab'){
      if(!codec)throw new Error('机关预设需要游戏反射信息');
      placeNative(pkg,codec,f,o);continue;
    }
    const index=f.records.findIndex(r=>r.id===o.id),r=f.records[index];
    if(!r||!(codec?editableType(r.type)&&codec.parse(r).complete:canEdit(r)))throw new Error(`实体 ${o.id} 不存在或尚不支持修改`);
    if(o.kind==='profile'){if(!codec)throw new Error('配置切换需要类型信息');f.records[index]=applyProfile(pkg,codec,r,o);f.prismPresets?.delete(r.id);}
    else if(o.kind==='transform'){
      let out=codec?transform(codec,r,o.position,o.yaw):patchTransform(r,o.position,o.yaw);
      if(codec&&(o.rotation||o.scale)){const values:Record<string,number>={};if(o.rotation)Object.assign(values,rotationValues(r.type,o.rotation));o.scale?.forEach((v,i)=>values['scale.'+'xyz'[i]]=v);out=codec.patch(out,values);}f.records[index]=out;
    }
    else if(o.kind==='properties'){
      if(!codec)throw new Error('属性编辑需要反射信息');validateNativeProperties(codec,r.type,o.values,r);
      if(r.type==='Artifact'&&Number(codec.get(r,'kind'))===2&&Object.hasOwn(o.values,'p3_wand_flags')){
        f.prismPresets??=new Map();
        if(!f.prismPresets.has(r.id))f.prismPresets.set(r.id,Number(codec.get(r,'p3_wand_flags',defaultPrismColors)));
      }
      const values={...o.values};
      if(r.type==='Level_Entry'&&entranceUnlockFields.some(k=>Object.hasOwn(values,k))&&!Object.hasOwn(values,'enabled_t_target')){
        values.enabled_t_target=entranceUnlockFields.some(k=>Number(values[k]??codec.get(r,k,0)))?0:1;
      }
      for(const field of Object.keys(values))f.missingEntryTargets?.delete(entryReferenceKey(r.id,field));
      if(o.entryTargets){
        if(r.type!=='Freezer')throw Error('入口条件仅应用于冰封屏障');
        for(const [field,target] of Object.entries(o.entryTargets))values[field]=resolveManagedEntry(f,r.id,field,target);
      }
      f.records[index]=codec.patch(r,values);
    }
    else if(o.kind==='clone'){
      if(!(codec?editableType(r.type):['Mirror','Rock'].includes(r.type)))throw new Error('此对象不能复制');
      if(f.records.some(r=>r.id===o.newId)||(o.newId>>>20)!==(r.id>>>20))throw new Error('新实体 ID 冲突或命名空间不匹配');
      const cloned=codec?codec.patch(transform(codec,r,o.position),{entity_name:''}):patchTransform(r,o.position);
      f.records.push({...cloned,id:o.newId});
      copyMissingEntryReferences(f,r.id,o.newId);
    }else{
      if(!(codec?editableType(r.type):['Mirror','Rock'].includes(r.type)))throw new Error('此对象不能删除');
      f.records.splice(index,1);
      for(const key of f.missingEntryTargets?.keys()??[])if(key.startsWith(r.id+':'))f.missingEntryTargets?.delete(key);
    }
  }catch(error){throw new ReplayError('operation',error,operationIndex);}
  // Keep the operation result before the derived terrain colors, camera and
  // topology are applied, so the next preview can safely append more edits.
  const checkpoint=reuse?.cache?{count:project.operations.length,file:copyReplayBase(f),settings,palette,paint,materials}:undefined;
  let terrainPaint:TerrainPaintReplay|undefined;
  if(project.base?.kind==='blank'&&codec&&!project.topology)updateBlankBounds(codec,f);
  if(!codec&&(paint.size||materials.size||Object.keys(palette).length))throw Error('地形配色需要原生类型信息');
  if(codec){
    if(project.presentation?.cues?.length)applyStory(codec,f,project.presentation.cues);
    try{applyLevelSettings(codec,f,settings);}catch(error){throw new ReplayError('levelSettings',error);}
    try{applyTopology(codec,f,project.topology);}catch(error){throw new ReplayError('topology',error);}
    try{applyCamera(codec,f,project.camera,pkg);}catch(error){throw new ReplayError('camera',error);}
    try{terrainPaint=applyTerrainPaint(codec,f,palette,paint,materials,palette===prior?.palette&&paint===prior?.paint&&materials===prior?.materials?prior?.terrainPaint:undefined,!!checkpoint);}catch(error){throw new ReplayError('terrainPaint',error);}
    // Resolve authoring IDs after camera edits. Native named links then follow a
    // rename without an old rename in history redirecting a newer association.
    const links=new Map<number,{target:number;operationIndex:number}>();
    for(const [operationIndex,op] of project.operations.entries()){if(op.kind==='properties'&&Object.hasOwn(op.values,'viewpoint_name')){if(op.viewCameraId===undefined)links.delete(op.id);else links.set(op.id,{target:op.viewCameraId,operationIndex});}else if(op.kind==='delete'||op.kind==='profile')links.delete(op.id);}
    const recordIndices=links.size?new Map(f.records.map((r,i)=>[r.id,i])):new Map<number,number>();
    for(const [id,{target,operationIndex}]of links)try{const index=recordIndices.get(id);if(index===undefined)continue;const giver=f.records[index];if(giver.type!=='View_Giver')throw Error('视角关联对象不是卷轴');const cameraIndex=recordIndices.get(target),camera=cameraIndex===undefined?undefined:f.records[cameraIndex];if(target&&(!camera||camera.type!=='Camera_Control'||codec.get(camera,'is_for_map_overview',false)||Number(codec.get(camera,'minus_one_if_not_primary',0))!==-1))throw Error('卷轴关联的辅助镜头不可用 #'+target);const name=camera?String(codec.get(camera,'entity_name','')):'';if(camera&&!name)throw Error('卷轴关联的辅助镜头尚未命名');f.records[index]=codec.patch(giver,{viewpoint_name:name});}catch(error){throw new ReplayError('cameraLink',error,operationIndex);}
  }
  if(checkpoint)reuse?.cache?.({...checkpoint,terrainPaint});
  return f;
}
export function areaLabelAnchors(codec:PropertyCodec,file:EntityFile):ReadonlySet<number>{
 const ids=new Set<number>();
 for(const record of file.records){
  if(record.type!=='Area_Pin')continue;
  const id=Number(codec.get(record,'map_label_marker_id',0));
  if(id)ids.add(id);
 }
 return ids;
}
type PreviousLevelView = {file:EntityFile;view:LevelView};
export function levelView(pkg:GamePackage,name:string,file?:EntityFile,codec?:PropertyCodec,bounds?:{min:Vec3;max:Vec3},previous?:PreviousLevelView):LevelView {
  if(!validName(name))throw new Error('无效关卡名称');
  const f=file??parseEntities(pkg.get(`data-common/${name}.entities`));
  const labels=codec?f.areaLabelAnchors??areaLabelAnchors(codec,f):undefined;
  const walls=codec?f.records.filter(r=>r.type==='Wall_Set'):[];
  const previousWalls=previous&&!bounds&&f.terrainColors===previous.file.terrainColors&&f.terrainFaceMaterials===previous.file.terrainFaceMaterials?previous.file.records.filter(r=>r.type==='Wall_Set'):undefined;
  const reuseTerrain=previousWalls?.length===walls.length&&walls.every((record,index)=>record===previousWalls[index]);
  const terrain:NonNullable<LevelView['terrain']>=reuseTerrain?previous!.view.terrain??[]:[];
  if(codec&&!reuseTerrain)for(const r of walls){
    const parsed=codec.parse(r),values=new Map(parsed.fields.map(f=>[f.schema.name,f.value]));if(!parsed.complete||Number(values.get('kind')??0)!==0)continue;const get=(s:string,d=0)=>Number(values.get(s)??d),p=position(r)??[0,0,0];
    const sx=get('wall_data.dimensions.x'),sy=get('wall_data.dimensions.y'),sz=get('wall_data.dimensions.z'),slots=(values.get('wall_data.bits.slots')??[])as string[];const cx=get('wall_data.corner.x'),cy=get('wall_data.corner.y'),cz=get('wall_data.corner.z'),bits=slots.map(v=>BigInt(v));
    if(sx*sy*sz>1000000||sx<1||sy<1||sz<1)continue;
    const generated=generatedTerrainName(String(values.get('entity_name')??''));
    const terrainLimit=bounds||generated?Infinity:30000,corner=[p[0]+cx,p[1]+cy,p[2]+cz+1],dims=[sx,sy,sz],lo=dims.map((_,i)=>bounds?Math.max(0,Math.ceil(bounds.min[i]-corner[i])):0),hi=dims.map((n,i)=>bounds?Math.min(n-1,Math.floor(bounds.max[i]-corner[i])):n-1);
    for(let z=lo[2];z<=hi[2]&&terrain.length<terrainLimit;z++)for(let y=lo[1];y<=hi[1]&&terrain.length<terrainLimit;y++)for(let x=lo[0];x<=hi[0]&&terrain.length<terrainLimit;x++){const i=(z*sy+y)*sx+x;if(((bits[i>>6]??0n)&(1n<<BigInt(i%64)))!==0n){
      const cell={id:r.id,x:corner[0]+x,y:corner[1]+y,z:corner[2]+z};
      const key=generated?[cell.x,cell.y,cell.z-1].join(','):undefined;
      const colors=key?f.terrainColors?.get(key):undefined;
      const materials=key?f.terrainFaceMaterials?.get(key):undefined;
      terrain.push(generated?{...cell,paintable:true,...(colors?{colors}:{}),...(materials?{materials}:{})}:cell);
    }}
  }
  const oceans=f.records.filter(record=>record.type==='Ocean_Map');
  const previousOceans=reuseTerrain&&previous?previous.file.records.filter(record=>record.type==='Ocean_Map'):undefined;
  const reuseWater=previousOceans?.length===oceans.length&&oceans.every((record,index)=>record===previousOceans[index]);
  const waters=reuseWater?previous!.view.waters??[]:codec?oceans.filter(r=>codec.parse(r).complete).map(r=>waterView(codec,f,r)):[];
  let earlier:Map<number,number>|undefined;
  return {name,typeCount:f.types.length,terrain,waters,replayIssues:f.replayIssues,managedSpawnId:f.managedSpawnId,managedEntryIds:f.managedEntryIds?Object.fromEntries(f.managedEntryIds):undefined,missingEntryTargets:f.missingEntryTargets?Object.fromEntries(f.missingEntryTargets):undefined,levelSettings:codec?levelSettingsView(codec,f):undefined,topology:codec?topologyView(codec,f):undefined,camera:codec?cameraView(codec,f):undefined,manifest:f.replayIssues?.length&&!pkg.entries.some(e=>e.name===`data-common/${name}.level_manifest`)?'':pkg.get(`data-common/${name}.level_manifest`).toString('utf8'),entities:f.records.map((r,index)=>{
    const areaLabelAnchor=r.type==='Marker'&&labels?.has(r.id)?true:undefined;
    if(previous){
      let oldIndex:number|undefined=index;
      if(previous.file.records[index]?.id!==r.id){
        // Most edits leave the record order intact. Index only when it shifts.
        earlier??=new Map(previous.file.records.map((record,i)=>[record.id,i]));
        oldIndex=earlier.get(r.id);
      }
      const source=oldIndex===undefined?undefined:previous.file.records[oldIndex];
      const entity=oldIndex===undefined?undefined:previous.view.entities[oldIndex];
      if(entity&&source?.type===r.type&&entity.areaLabelAnchor===areaLabelAnchor&&(r.id===f.managedSpawnId)===(r.id===previous.file.managedSpawnId)&&
          f.prismPresets?.get(r.id)===previous.file.prismPresets?.get(r.id)&&(source===r||r.diff.equals(source.diff)))return entity;
    }
    const field=baseFields(r.diff).fields.find(f=>f.id===0x1f);
    const editable=codec?editableType(r.type)&&codec.parse(r).complete:canEdit(r);
    const raw=codec?Object.fromEntries(codec.parse(r).fields.map(f=>[f.schema.name,f.value])):{};
    const vector=(n:string,d:number)=>['x','y','z'].map(a=>Number(raw[n+'.'+a]??d))as[number,number,number];
    const prism=r.type==='Artifact'&&Number(raw.kind)===2;
    const nativeProperties=codec&&editable?objectFields(codec,r.type).filter(f=>f.access==='design'&&!/^(position|orientation|scale|visual_position|tint_color_[ab])\./.test(f.name)).map(field=>({field,value:raw[field.name]??(prism&&field.name==='p3_wand_flags'?defaultPrismColors:nativeFieldDefault(r.type,field.name,field.kind)),defaulted:raw[field.name]===undefined})):undefined;
    return resolveEntityAppearance(pkg,{story:nativeStory(r.type,raw),...(areaLabelAnchor?{areaLabelAnchor}:{}),nativeFlags:String(raw.entity_flags??0),id:r.id,type:r.type,position:position(r),yaw:yawOf(r),editable,bytes:r.diff.length,mesh:codec?String(raw.mesh??''):field?r.diff.toString('utf8',field.value,field.end):'',cloneable:r.id!==f.managedSpawnId&&editable&&(codec?editableType(r.type):['Mirror','Rock'].includes(r.type)),properties:codec?mechanismProperties(codec,r):[],scale:vector('scale',1),rotation:[...vector('orientation',0),Number(raw['orientation.w']??1)]as[number,number,number,number],tint:vector('tint_color_a',1),materials:Array.isArray(raw.materials)?raw.materials as string[]:[],accessoryMask:r.type==='Monster'?Number(raw.accessory_mask??0):undefined,generatedSurface:['Inanimate','Wall_Set'].includes(r.type)&&String(raw.entity_name??'').startsWith('editor_voxel_'),nativeProperties,prismPreset:prism?(f.prismPresets?.get(r.id)??Number(raw.p3_wand_flags??defaultPrismColors)):undefined});
  })};
}

// Legacy fixture compatibility only: 0x1060 is sound_level_name, not level identity.
// Real-game paths use PropertyCodec and preserve this field.
// Require an exact, unique, length-delimited source value followed by a member boundary.
export function renameSettings(file:EntityFile,from:string,to:string):void {
  if(from===to)return;
  if(!validName(to))throw new Error('关卡名仅允许英文字母、数字、下划线与短横线');
  const settings=file.records.filter(r=>r.type==='Settings');
  if(settings.length!==1)throw new Error('Settings 数量异常，不能另存为');
  const r=settings[0],hits:{start:number;end:number}[]=[];
  for(const member of [0x1061,0x1060,0x1054]){
    const prefix=Buffer.alloc(19);prefix[0]=0xfd;prefix.writeUInt16LE(member,1);prefix.writeBigUInt64LE(BigInt(Buffer.byteLength(from)),11);
    const needle=Buffer.concat([prefix,Buffer.from(from),Buffer.from([0xfd])]);
    let p=r.diff.indexOf(needle);while(p>=0){hits.push({start:p,end:p+needle.length-1});p=r.diff.indexOf(needle,p+1);}
  }
  if(hits.length!==1)throw new Error('此版本的关卡名称字段尚未验证，不能另存为');
  const {start,end}=hits[0],head=Buffer.from(r.diff.subarray(start,start+19));head.writeBigUInt64LE(BigInt(Buffer.byteLength(to)),11);
  r.diff=Buffer.concat([r.diff.subarray(0,start),head,Buffer.from(to),r.diff.subarray(end)]);
}
export function levelManifest(pkg:GamePackage,p:EditorProject,file:EntityFile,codec?:PropertyCodec):Buffer {
  const textures=terrainMaterialTextures(file);
  if(p.base?.kind==='blank'&&codec){
    // A blank scene keeps only its actual models in the initial preload list.
    // Material textures and dynamically spawned assets are resolved by the game.
    const meshes=new Set<string>();
    for(const record of file.records){
      const mesh=codec.get(record,'mesh','');
      if(typeof mesh==='string'&&mesh)meshes.add(mesh);
    }
    return mergeManifests([], [...meshes],textures);
  }
  const sources=projectSources(p);
  return sources.length===1&&!textures.length?pkg.get(`data-common/${p.template}.level_manifest`):mergeManifests(sources.map(n=>pkg.get(`data-common/${n}.level_manifest`).toString()),textures.length?['Shape_Plane_Square_1']:[],textures);
}

export function buildChanges(pkg:GamePackage,p:EditorProject,codec?:PropertyCodec):Map<string,Buffer> {
  const f=applyProject(pkg,p,codec);
  if(p.name!==p.template&&pkg.entries.some(e=>e.name===`data-common/${p.name}.entities`))throw new Error('自定义名称与官方关卡重名');
  if(!codec)renameSettings(f,p.template,p.name);
  const manifest=levelManifest(pkg,p,f,codec);
  return new Map([[`data-common/${p.name}.entities`,writeRuntimeEntities(f,codec)],[`data-common/${p.name}.level_manifest`,manifest]]);
}
export function projectSources(p:EditorProject){return[...new Set([p.template,...p.operations.some(o=>o.kind==='terrainPaint'||o.kind==='stamp'&&Boolean(o.bundle.terrainPaint?.length||o.bundle.terrainMaterials?.length))?[paintSurfaceTemplate]:[],...(p.camera?.edits??[]).flatMap(e=>e.kind==='clone'&&e.sourceTemplate?[e.sourceTemplate]:[]),...p.operations.flatMap(o=>o.kind==='waterCreate'?['mirror_1',WATER_TEMPLATE]:o.kind==='stamp'?o.bundle.sources:o.kind==='prefab'||o.kind==='profile'?[o.template]:o.kind==='properties'&&o.sourceTemplate?[o.sourceTemplate]:[]),...p.base?.kind==='blank'||p.operations.some(o=>o.kind==='terrain'||o.kind==='stamp')?['3d_intro_heroes','heroes1_1']:[]])];}
