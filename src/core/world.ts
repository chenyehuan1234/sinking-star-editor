import {levelSets} from './level-sequences';
import {validateSequences} from '../presentation';
import {nativeDocument,validateFolders} from '../native-project';
import {validateNativeWorld} from './native-world';
import {validateEditor,gameplayWorld,gameplayProject} from '../editor-organization';
import { GamePackage,sha256 } from './package';
import {parseEntities,type EntityFile,type EntityRecord}from './entities';
import{PropertyCodec}from './properties';
import{applyNamedProject,applyProject,validateProject,validName,projectSources,levelManifest}from './project';
import type{EditorProject,Vec3,WorldProject,WorldIssue,WorldLevel}from '../shared';
import{validateReferences}from'./mechanisms';
import {cellKey,mapOrigin,mapSpawn,spatialEntryId,worldContains,worldVoxels,worldVerticalBounds,worldXYLimit} from '../world-space';
import {waterLayout} from './water';
import {appendVoxelTerrain} from './terrain';
import {writeRuntimeEntities} from './runtime-views';
import {plainTerrainMaterial} from '../terrain-paint';
import {legacyMapSurface,terrainMaterialTextures} from './terrain-paint';
export type{WorldProject,WorldIssue}from'../shared';
export interface WorldBuild {changes:Map<string,Buffer>;resources:{source:string;target:string}[];sceneData:Map<string,Buffer>;issues:WorldIssue[];levelNames:Record<string,string>;revision:number}
interface BuiltLevel {entities:Buffer;manifest:Buffer}
interface PlaytestBuild {
  checkExits:boolean;
  validateMap:()=>void;
  replayLevel:(level:WorldLevel)=>EntityFile;
  onReusedLevel?:(id:string)=>void;
}
import {mergeManifests} from './manifests';
export {mergeManifests} from './manifests';
const HUB_NAMESPACE=800;
export const worldNameLimit=100;
import {mapProject} from '../scene-project';
import {compatiblePreview,copyReplayBase} from './compatible-preview';
import {independentFreezer} from './placement';

export function newWorld(hash:string,build:string):WorldProject {
  const id=globalThis.crypto.randomUUID().replaceAll('-','').slice(0,12),width=32,height=32;
  return{format:'sinking-star-world',version:1,id,name:'我的大地图',sourceHash:hash,sourceBuild:build,map:{width,height,tiles:Array.from({length:width*height},(_,i)=>{const x=i%width,y=Math.floor(i/width);return x>=2&&x<=18&&y>=2&&y<=14?1:0;}),spawn:[6,5],entries:[]},levels:[]};
}
export function validateWorld(w:WorldProject){
  if(w?.native){validateNativeWorld(nativeDocument(w));return;}validateFolders(w?.levelGroups,w?.levels??[]);
  if(!w||w.format!=='sinking-star-world'||![1,2,3,4].includes(w.version)||!/^[a-f0-9]{12}$/.test(w.id)||typeof w.name!=='string'||w.name.length>worldNameLimit||!/^[a-f0-9]{64}$/.test(w.sourceHash)||typeof w.sourceBuild!=='string')throw new Error('大地图工程格式无效');
  validateEditor(w.map?.editor);
  const m=w.map,spatial=w.version===4,limit=spatial?worldXYLimit:128;
  const coordinate=(n:unknown)=>typeof n==='number'&&Number.isInteger(n)&&Math.abs(n)<10000;
  if(!m||![m.width,m.height].every(n=>Number.isInteger(n)&&n>=4&&n<=limit)||!Array.isArray(m.tiles))throw Error('地图尺寸无效');
  if(spatial){
    if(m.tiles.length||!Array.isArray(m.origin)||m.origin.length!==2||!m.origin.every(coordinate)||
      !Array.isArray(m.voxels)||m.voxels.length>1_000_000||m.voxels.some(p=>!Array.isArray(p)||p.length!==3||!p.every(coordinate)||!worldContains(m,p[0],p[1]))||
      new Set(m.voxels.map(cellKey)).size!==m.voxels.length)throw Error('大地图体素或坐标无效');
  }else if(m.tiles.length!==m.width*m.height||!m.tiles.every(t=>[0,1,2].includes(t)))throw Error('地图地形无效');
  if(m.objects||m.camera)validateProject(mapProject(w));
  const point=(p:unknown)=>Array.isArray(p)&&p.length===2&&p.every(coordinate)&&worldContains(m,p[0],p[1]);
  if(!point(m.spawn)||!coordinate(m.spawnZ??0)||!Array.isArray(m.entries)||m.entries.length>5000||!Array.isArray(w.levels)||w.levels.length>5000)throw new Error('地图出生点或关卡数量无效');
  validateSequences(w.sequences,w.levels);
  const ids=new Set<string>(),names=new Set<string>();for(const l of w.levels){if(!validName(l.id)||ids.has(l.id)||typeof l.title!=='string')throw new Error('小关卡标识无效或重复');ids.add(l.id);validateProject(l.project);if(l.project.sourceHash!==w.sourceHash||l.project.sourceBuild!==w.sourceBuild)throw new Error('合集内关卡的源版本不一致');}
  for(const e of m.entries){
    if(!validName(e.id)||names.has(e.id)||typeof e.title!=='string'||typeof e.levelId!=='string'||!point([e.x,e.y])||!coordinate(e.z??0))throw Error('入口标识或位置无效');
    if(e.prototype&&(!validName(e.prototype.template)||!Number.isInteger(e.prototype.sourceId)||e.prototype.sourceId<1||e.prototype.sourceId>0xffffffff))throw Error('入口样式无效');
    if(e.appearance!==undefined&&(typeof e.appearance!=='string'||e.appearance.length>100000||!/^[A-Za-z0-9+/]*={0,2}$/.test(e.appearance)))throw Error('入口样式快照无效');
    if(e.unlocks&&(!Array.isArray(e.unlocks)||e.unlocks.length>3||e.unlocks.some(id=>id!=null&&!validName(id))||e.unlocks.includes(e.id)))throw Error('入口解锁关联无效');
    if(e.rotation&&(!Array.isArray(e.rotation)||e.rotation.length!==4||!e.rotation.every(Number.isFinite)||Math.abs(Math.hypot(...e.rotation)-1)>.01))throw Error('入口旋转无效');
    if(e.scale&&(!Array.isArray(e.scale)||e.scale.length!==3||!e.scale.every(v=>Number.isFinite(v)&&Math.abs(v)>=.0001&&Math.abs(v)<=10000)))throw Error('入口缩放无效');
    if(e.size!==undefined&&(!Number.isFinite(e.size)||e.size<0||e.size>10000))throw Error('入口大小无效');
    if(e.nativeGroupId!==undefined&&(!Number.isInteger(e.nativeGroupId)||e.nativeGroupId<0||e.nativeGroupId>0xffffffff))throw Error('入口原生分组无效');
    names.add(e.id);
  }
  if(spatial)worldVerticalBounds(m);
}
export function worldIssues(w:WorldProject):WorldIssue[]{
  validateWorld(w);
  const m=w.map,issues:WorldIssue[]=[],cells=new Set(worldVoxels(m).map(cellKey));
  const floor=([x,y,z]:Vec3)=>cells.has(cellKey([x,y,z-1]))&&!cells.has(cellKey([x,y,z]));
  const spawn=mapSpawn(m);
  if(!floor(spawn))issues.push({severity:'error',message:'出生点必须位于地面上'});
  if(!m.entries.length)issues.push({severity:'error',message:'请至少放置一个关卡入口'});
  const reached=new Set<string>(),queue=floor(spawn)?[spawn]:[];
  for(let i=0;i<queue.length;i++){
    const [x,y,z]=queue[i],key=cellKey(queue[i]);
    if(reached.has(key))continue;
    reached.add(key);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const neighbor:Vec3=[x+dx,y+dy,z];
      if(floor(neighbor)&&!reached.has(cellKey(neighbor)))queue.push(neighbor);
    }
  }
  const entryIds=new Set(m.entries.map(e=>e.id)),levelIds=new Set(w.levels.map(level=>level.id));
  const occupied=new Set<string>(),entered=new Set<string>();
  for(const e of m.entries){const point:Vec3=[e.x,e.y,e.z??0],loc=cellKey(point);if(occupied.has(loc))issues.push({severity:'error',message:`入口「${e.title}」与其他入口重叠`,entryId:e.id});occupied.add(loc);
    entered.add(e.levelId);
    if(!levelIds.has(e.levelId))issues.push({severity:'error',message:`入口「${e.title}」尚未关联有效关卡`,entryId:e.id});
    if(!floor(point))issues.push({severity:'error',message:`入口「${e.title}」必须位于地面`,entryId:e.id});
    else if(!reached.has(loc))issues.push({severity:'warning',message:`从出生点沿同层地面无法到达「${e.title}」`,entryId:e.id});
    if(e.unlocks?.some(id=>id&&!entryIds.has(id)))issues.push({severity:'error',message:`入口「${e.title}」有失效的解锁条件`,entryId:e.id});
  }
  for(const l of w.levels)if(!entered.has(l.id))issues.push({severity:'warning',message:`「${l.title}」没有地图入口`,levelId:l.id});
  return issues;
}
export class WorldCompiler {
  private files=new Map<string,EntityFile>();
  private playtestLevels=new Map<string,BuiltLevel>();
  private playtestLevelBytes=0;
  constructor(readonly pkg:GamePackage,readonly codec:PropertyCodec){}
  file(n:string){let f=this.files.get(n);if(!f){f=parseEntities(this.pkg.get(`data-common/${n}.entities`));this.files.set(n,f);}return f;}
  find(level:string,type:string,predicate?:(r:EntityRecord)=>boolean){const r=this.file(level).records.find(r=>r.type===type&&(!predicate||predicate(r)));if(!r)throw new Error(`模板 ${level} 中缺少 ${type}`);return r;}
  move(r:EntityRecord,p:Vec3){return this.codec.patch(r,{'position.x':p[0],'position.y':p[1],'position.z':p[2],'visual_position.x':p[0],'visual_position.y':p[1],'visual_position.z':p[2]});}
  bare(type:string,id:number):EntityRecord{const f=this.file('mirror_1');const typeIndex=f.types.indexOf(type);if(typeIndex<0)throw new Error(`未知类型 ${type}`);return{id,typeIndex,type,diff:Buffer.from([0xfd])};}
  private stripGroup(r:EntityRecord){return this.codec.patch(r,{group_id:0,entity_name:''});}
  previewMap(w:WorldProject){return this.mapFile(w,'overworld',1000,mapSpawn(w.map),true);}
  private mapFile(w:WorldProject,name:string,revision:number,spawn:Vec3,preview=false):EntityFile{
    const c=this.codec,m=w.map,original=this.file('mirror_1'),spatial=w.version===4,[ox,oy]=mapOrigin(m);
    const vertical=spatial?worldVerticalBounds(m):{corner:-2,size:8};
    let serial=1;const id=()=>{if(serial>=0x100000)throw Error('地形外观超过大地图的原生实体编号容量');return HUB_NAMESPACE*0x100000+serial++;};
    const records:EntityRecord[]=[];
    const cells=spatial?worldVoxels(m):m.tiles.flatMap((t,i)=>t?[[i%m.width,Math.floor(i/m.width)]]:[]);
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const [x,y] of cells){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
    if(!cells.length){minX=ox;minY=oy;maxX=ox+m.width-1;maxY=oy+m.height-1;}
    const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2,cameraHeight=Math.max(18,(maxY-minY+7)*1.05,(maxX-minX+7)*.65);
    for(const type of ['Camera_Control','Sun','Sky','Wind','Fog','Marker']){const rs=original.records.filter(r=>r.type===type);for(let r of rs){
      if(type==='Camera_Control'){
        const x=Number(c.get(r,'orientation.x')),y=Number(c.get(r,'orientation.y')),z=Number(c.get(r,'orientation.z')),q=Number(c.get(r,'orientation.w',1));
        const fx=1-2*(y*y+z*z),fy=2*(x*y+q*z),fz=2*(x*z-q*y);
        if(fz<-.1)r=this.move(r,[centerX+fx*cameraHeight/fz,centerY+fy*cameraHeight/fz,cameraHeight+spawn[2]]);
      }
      records.push({...r,diff:Buffer.from(r.diff)});
    }}
    for(const label of ['overhead_onground','minimap_onground']){const camera=this.find('overworld','Camera_Control',r=>c.get(r,'entity_name')===label);records.push({...c.patch(this.move(camera,[ox+m.width/2,oy+m.height/2,spawn[2]+(label.startsWith('mini')?89:1)]),{position_id:0,look_at_id:0,adjust_to_explored_fog:false,up_distance:Math.max(14.5,m.width*.7,m.height*.7)}),id:id()});}
    let settings=this.find('overworld','Settings');
    settings=c.patch(settings,{'grid.squares_x':m.width+4,'grid.squares_y':m.height+4,'grid.num_squares':(m.width+4)*(m.height+4),'grid.wrapping':false,'grid.corner.x':ox-2,'grid.corner.y':oy-2,'grid.corner.z':vertical.corner,squares_z:vertical.size,can_walk_into_water:false,per_screen_camera:false,has_lower_layer:false,has_upper_layer:false,special_level:1,fog_present:false,disable_local_area_map:false,has_prelude:false,story_tag:'',intro_cutscene:'',outro_cutscene:'',story_proc:'',sound_level_name:'mirror_1',level_data_version:revision,lock_grid:true});
    records.push(settings);
    const queen=this.stripGroup(this.find('overworld','Guy'));
    records.push(c.patch(this.move(queen,spawn),{initial_bark:'',win_bark:'','pre_move_position.x':spawn[0],'pre_move_position.y':spawn[1],'pre_move_position.z':spawn[2]}));
    const fast=this.file('overworld').records.filter(r=>r.type==='Camera_Marker'&&c.get(r,'overhead_map_type')===1);
    for(const r of fast.slice(0,3))records.push({...c.patch(this.move(this.stripGroup(r),[ox+m.width/2,oy+m.height/2,spatial?vertical.corner+vertical.size/2:1]),{overhead_map_id:0,'props.box_extents.x':m.width/2,'props.box_extents.y':m.height/2,'props.box_extents.z':spatial?vertical.size/2:2}),id:id()});
    const wallProto=this.find('3d_intro_heroes','Wall_Set',r=>Number(c.get(r,'wall_data.bits.count'))===1);
    if(spatial)appendVoxelTerrain(c,{...original,records},worldVoxels(m),wallProto,id);
    else for(const z of[-1,0]){
      const slots=Array.from({length:Math.ceil(m.width*m.height/64)},()=>0n);
      m.tiles.forEach((t,i)=>{if(z===-1?t!==0:t===2)slots[i>>6]|=1n<<BigInt(i%64);});
      const wall=c.patch(this.move(this.stripGroup(wallProto),[0,0,z]),{'wall_data.corner.x':0,'wall_data.corner.y':0,'wall_data.corner.z':0,'wall_data.dimensions.x':m.width,'wall_data.dimensions.y':m.height,'wall_data.dimensions.z':1,'wall_data.bits.slots':slots.map(String),'wall_data.bits.count':m.width*m.height});
      records.push({...wall,id:id()});
    }
    for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++)if(m.tiles[y*m.width+x]){
      const z=m.tiles[y*m.width+x]===2?1:0;
      const tile=c.patch(this.move(this.bare('Inanimate',id()),[x,y,z]),{entity_name:legacyMapSurface,mesh:'Shape_Plane_Square_1',materials:[plainTerrainMaterial],'tint_color_a.x':z?.28:.62,'tint_color_a.y':z?.35:.67,'tint_color_a.z':z?.39:.58,'orientation.x':0,'orientation.w':1});
      records.push(tile);
      if(z===1){
        for(const[dx,dy,qx,qy]of[[1,0,0,Math.SQRT1_2],[-1,0,0,-Math.SQRT1_2],[0,1,-Math.SQRT1_2,0],[0,-1,Math.SQRT1_2,0]]){
          if(x+dx>=0&&x+dx<m.width&&y+dy>=0&&y+dy<m.height&&m.tiles[(y+dy)*m.width+x+dx]===2)continue;
          records.push({...c.patch(this.move(tile,[x+dx/2,y+dy/2,.5]),{'orientation.x':qx,'orientation.y':qy,'orientation.w':Math.SQRT1_2}),id:id()});
        }
      }
    }
    const baseEntries=this.file('overworld').records.filter(r=>r.type==='Level_Entry');
    const entryProto=baseEntries.find(r=>c.parse(r).complete&&Number(c.get(r,'style',0))===0&&Number(c.get(r,'size',0))===0&&c.get(r,'mesh')==='GAME_OVER_Entry_Locked_A')??this.find('overworld','Level_Entry',r=>c.parse(r).complete);
    const entryIds=new Map(m.entries.map((e,i)=>[e.id,spatial?spatialEntryId(i):id()]));
    const entryIssues:string[]=[];
    for(const e of m.entries){
      let proto:EntityRecord|undefined;
      try{
        proto=e.appearance?{...entryProto,diff:Buffer.from(e.appearance,'base64')}:e.prototype?this.file(e.prototype.template).records.find(r=>r.id===e.prototype!.sourceId&&r.type==='Level_Entry'):entryProto;
        if(!proto||!c.parse(proto).complete)throw Error('原生样式不存在或无法解析');
      }catch(error){
        const message='入口「'+e.title+'」的原生样式无法读取：'+(error instanceof Error?error.message:String(error));
        if(!preview||!w.sourceEvidence?.history?.length)throw Error(message);
        entryIssues.push(message+'，预览使用默认样式');proto=entryProto;
      }
      // Native entries start disabled when gated. Keep conditions contiguous
      // even in older designs where removing a prerequisite left an empty slot.
      const [first,second,third]=(e.unlocks??[]).flatMap(key=>key?[entryIds.get(key)??0]:[]);
      let r=this.move(this.stripGroup(proto),[e.x,e.y,e.z??0]);
      r=c.patch(r,{level_name:e.levelId?`ed_${w.id}_${e.levelId}`:'',unlocked_by_id:first??0,unlocked_by_id2:second??0,unlocked_by_id3:third??0,unlock_is_or_gate:e.unlockAny??false,tower_flags:0,dropdown:false,currently_broken:false,currently_disfavored:false,can_move:false,riding_on_id:0,enabled_t_target:first===undefined?1:0});
      const fields:Record<string,number>={};
      e.rotation?.forEach((value,i)=>fields['orientation.'+'xyzw'[i]]=value);
      e.scale?.forEach((value,i)=>fields['scale.'+'xyz'[i]]=value);
      if(e.size!==undefined)fields.size=e.size;
      if(e.nativeGroupId!==undefined)fields.group_id=e.nativeGroupId;
      if(Object.keys(fields).length)r=c.patch(r,fields);
      records.push({...r,id:entryIds.get(e.id)!});
    }
    const result={prefix:Buffer.from(original.prefix),types:[...original.types],records,managedEntryIds:entryIds,managedSpawnId:queen.id,replayIssues:entryIssues.length?entryIssues:undefined};
    // Source environment IDs remain stable, while fresh terrain and entrances use a disjoint namespace.
    if(new Set(records.map(r=>r.id)).size!==records.length)throw new Error('地图实体 ID 冲突');
    const project=mapProject(w);
    const built=preview?compatiblePreview(project,candidate=>applyProject(this.pkg,candidate,c,copyReplayBase(result))):applyProject(this.pkg,project,c,result);
    // Older region snapshots can still contain transient flags from the source puzzle.
    for(const [index,record] of built.records.entries()){
      if(record.type==='Freezer')built.records[index]=independentFreezer(c,record);
    }
    if(spatial&&m.objects?.length){
      const positions:Vec3[]=[];
      for(const r of built.records){
        if((r.id>>>20)!==900)continue;
        if(r.type==='Ocean_Map'){
          const layout=waterLayout(c,r);
          positions.push([layout.x,layout.y,layout.gridZ],[layout.x+layout.worldWidth-1,layout.y+layout.worldHeight-1,layout.gridZ]);
        }else positions.push(['x','y','z'].map(axis=>Number(c.get(r,'position.'+axis))) as Vec3);
      }
      const bounds=worldVerticalBounds(m,positions);
      built.records=built.records.map(r=>r.type==='Settings'?c.patch(r,{'grid.corner.z':bounds.corner,squares_z:bounds.size}):r);
    }
    return built;
  }
  private buildLevel(w:WorldProject,level:WorldLevel,levelNames:Record<string,string>,playtest?:PlaytestBuild):BuiltLevel{
    const {project,title}=level;
    const source=playtest?playtest.replayLevel(level):applyNamedProject(this.pkg,project,title,this.codec);
    // Preview checkpoints can still refer to the unlinked scene.
    const file={...source,records:source.records.map(record=>{
      if(record.type!=='Door')return record;
      const values:Record<string,string>={};
      for(const field of ['target_level','switch_to_level_set']){
        const target=String(this.codec.get(record,field,''));
        const destination=w.levels.find(row=>row.id===target||row.project.name===target);
        if(field==='switch_to_level_set'&&target){
          const id=destination?.id??w.levels.find(l=>levelNames[l.id]===target)?.id;
          const sequence=id&&w.sequences?.find(s=>s.levelIds.indexOf(id)>0);
          if(sequence)throw Error('「'+title+'」出口 #'+record.id+' 指向序列「'+sequence.title+'」的中间关卡组，请改用目标关卡或选择序列首关');
        }
        if(destination)values[field]=levelNames[destination.id];
      }
      return Object.keys(values).length?this.codec.patch(record,values):record;
    })};
    const refs=validateReferences(this.codec,file);
    if(refs.length)throw Error(`「${title}」：${refs.join('；')}`);
    if(!file.records.some(r=>r.type==='Guy'))throw Error(`「${title}」缺少主角`);
    if(project.base?.kind==='blank'&&!file.records.some(r=>r.type==='Door'))throw Error(`「${title}」缺少出口`);
    const revision=Number.parseInt(sha256('world-compiler-5'+JSON.stringify(gameplayProject(project))).slice(0,7),16)+1000;
    file.records=file.records.map(record=>record.type==='Settings'?this.codec.patch(record,{level_data_version:revision}):record);
    return {entities:writeRuntimeEntities(file,this.codec),manifest:levelManifest(this.pkg,project,file,this.codec)};
  }

  private rememberPlaytestLevel(key:string,compiled:BuiltLevel){
    const limit=128*1024*1024,size=compiled.entities.length+compiled.manifest.length;
    if(size>limit)return;
    this.playtestLevels.set(key,compiled);
    this.playtestLevelBytes+=size;
    while(this.playtestLevelBytes>limit||this.playtestLevels.size>512){
      const [oldest,level]=this.playtestLevels.entries().next().value!;
      this.playtestLevels.delete(oldest);
      this.playtestLevelBytes-=level.entities.length+level.manifest.length;
    }
  }

  build(w:WorldProject,quickEntry?:string,playtest?:PlaytestBuild):WorldBuild{
    const issues=worldIssues(w);if(issues.some(i=>i.severity==='error'))throw new Error(issues.filter(i=>i.severity==='error').map(i=>i.message).join('\n'));
    const selected=quickEntry?w.map.entries.find(e=>e.id===quickEntry):undefined;if(quickEntry&&!selected)throw new Error('快速选关入口不存在');
    playtest?.validateMap();
    // Door aliases use directory order. Scoped exit validation also accepts template names.
    const bindings=playtest?sha256(JSON.stringify([w.id,playtest.checkExits,w.sequences?.map(s=>s.levelIds),w.levels.map(l=>[l.id,l.project.name,l.project.template])])):undefined;
    const spawn:Vec3=selected?[selected.x,selected.y,selected.z??0]:mapSpawn(w.map);
    const revision=(Number.parseInt(sha256('world-compiler-6'+JSON.stringify(gameplayWorld(w))).slice(0,7),16)%0x3fffffff)+1000;
    const changes=new Map<string,Buffer>(),resources:WorldBuild['resources']=[],levelNames:Record<string,string>={};
    const sceneData=new Map<string,Buffer>(),paint=Buffer.alloc(16),light=Buffer.alloc(8);
    paint.write('allp');paint.writeUInt32LE(6,4);light.writeUInt32LE(3);
    const emptySceneData=(name:string)=>{
      sceneData.set(`data-common/${name}.all_paint_data`,paint);
      sceneData.set(`data-common/${name}.all_lightmap_data`,light);
    };
    for(const l of w.levels)levelNames[l.id]=`ed_${w.id}_${l.id}`;
    for(const [key,body] of levelSets(w,levelNames))changes.set(key,body);
    for(const l of w.levels){
      const name=levelNames[l.id];
      const key=bindings?sha256(JSON.stringify([bindings,l.id,l.project])):undefined;
      let compiled=key?this.playtestLevels.get(key):undefined;
      if(compiled&&key){
        this.playtestLevels.delete(key);
        this.playtestLevels.set(key,compiled);
        playtest?.onReusedLevel?.(l.id);
      }else{
        compiled=this.buildLevel(w,l,levelNames,playtest);
        if(key)this.rememberPlaytestLevel(key,compiled);
      }
      changes.set(`data-common/${name}.entities`,compiled.entities);
      changes.set(`data-common/${name}.level_manifest`,compiled.manifest);

      if(l.project.base?.kind==='blank')emptySceneData(name);
      else for(const ext of['all_paint_data','all_lightmap_data'])resources.push({source:`data-common/${l.project.template}.${ext}`,target:`data-common/${name}.${ext}`});
    }
    for(const name of['overworld','intro']){
      emptySceneData(name);
      const hub=this.mapFile(w,name,revision,spawn),refs=validateReferences(this.codec,hub);if(refs.length)throw new Error('大地图：'+refs.join('；'));
      changes.set(`data-common/${name}.entities`,writeRuntimeEntities(hub,this.codec));
      changes.set(`data-common/${name}.level_manifest`,mergeManifests(['mirror_1','3d_intro_heroes',...(w.map.entries.some(e=>e.appearance)?['overworld']:[]),...w.map.entries.flatMap(e=>e.prototype?[e.prototype.template]:[]),...projectSources(mapProject(w))].map(t=>this.pkg.get(`data-common/${t}.level_manifest`).toString()),['Shape_Plane_Square_1','GAME_OVER_Entry_Locked_A','queen'],terrainMaterialTextures(hub)));
    }
    return{changes,resources,sceneData,issues,levelNames,revision};
  }
}
