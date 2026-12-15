import {overrideLevelGlyphs} from './level-sequences';
import type {EditorProject,LevelView,RegionSelection,Vec3,WorldIssue,WorldProject} from '../shared';
import {captureWorldRegion} from './world-region';
import type {NativeWorldProject,NativeWorldIndex,NativeRegionRequest,NativeRegionResult} from '../v08-types';
import {nativeOperations,nativeScene} from '../native-project';
import {NativeWorldEngine,validateNativeWorld} from './native-world';
import {sha256} from './package';
import {parseEntities,position,type EntityFile,type EntityRecord} from './entities';
import {writeRuntimeEntities} from './runtime-views';
import {applyNamedProject,applyProject,areaLabelAnchors,levelView,projectSources} from './project';
import {validateReferences} from './mechanisms';
import {mergeManifests} from './manifests';
import {terrainMaterialTextures} from './terrain-paint';
import {editableType} from './placement';
import type {IndexedAssociation} from '../association';
import {compatiblePreview,copyReplayBase} from './compatible-preview';

/** Keep the original world as the base; viewport windows and scene folders never rebuild the hub. */
export class UnifiedNativeWorldEngine extends NativeWorldEngine {
 private snapshots=new Map<string,EntityFile>();
 private windows=new Map<string,NativeRegionResult>();
 private associationCache=new WeakMap<EntityFile,IndexedAssociation[]>();
 private windowGroups=new WeakMap<EntityFile,Map<number,EntityRecord>>();
 private areaLabels=new WeakMap<EntityFile,ReadonlySet<number>>();
 private originalReferenceIssues?:Set<string>;
 private changedWorldReferences(file:EntityFile){
  this.originalReferenceIssues??=new Set(validateReferences(this.codec,this.file,{transient:true,nativeWorld:true}));
  return validateReferences(this.codec,file,{transient:true,nativeWorld:true}).filter(message=>!this.originalReferenceIssues!.has(message));
 }
 private plain(p:NativeWorldProject):NativeWorldProject {
  validateNativeWorld(p);if(p.version===4)return p;
  const cell=super.index().cells[0].id;
  return {...p,version:4,edits:{[cell]:p.operations??[]},levelEdits:{}};
 }
 private worldProject(p:NativeWorldProject):EditorProject {return {format:'sinking-star-project',version:3,sourceHash:p.sourceHash,sourceBuild:p.sourceBuild,sourceEvidence:p.sourceEvidence,template:'overworld',name:'overworld',operations:nativeOperations(p),camera:p.camera,topology:p.topology};}
 private snapshot(p:NativeWorldProject) {
  const project=this.worldProject(p),key=sha256(JSON.stringify(project));let file=this.snapshots.get(key);
  if(!file){file=project.operations.length||p.camera||p.topology?compatiblePreview(project,candidate=>applyProject(this.pkg,candidate,this.codec,copyReplayBase(this.file))):this.file;this.snapshots.set(key,file);if(this.snapshots.size>2)this.snapshots.delete(this.snapshots.keys().next().value!);}
  return file;
 }
 regionFile(p:NativeWorldProject){return this.snapshot(p);}
 associations(p:NativeWorldProject){
  const file=this.snapshot(p),cached=this.associationCache.get(file);
  if(cached)return cached;
  const scenery=new Set(['Inanimate','Decal','Animating','Procedurally_Animating','Particle_Source']);
  const rows=file.records.flatMap<IndexedAssociation>(record=>{
   if(!editableType(record.type)||scenery.has(record.type))return [];
   const c=this.codec;
   const valid=record.type==='Switch'?Number(c.get(record,'special_type'))===0:record.type==='Gate'&&!c.get(record,'is_monster_gate',false);
   const name=String(c.get(record,'entity_name',''))||(record.type==='Level_Entry'?String(c.get(record,'level_name','')):'');
   return [{id:record.id,type:record.type,name,position:position(record),channel:valid?String(c.get(record,'flavor',0)):undefined}];
  });
  this.associationCache.set(file,rows);
  return rows;
 }
 captureRegion(p:NativeWorldProject,workbench:WorldProject,selection:RegionSelection,progress?:(phase?:string)=>void){
  const source=this.worldProject(p);
  return captureWorldRegion(this.codec,this.snapshot(p),workbench,'world',source,selection,projectSources(source),level=>applyProject(this.pkg,level,this.codec),progress);
 }
 override index(p?:NativeWorldProject):NativeWorldIndex {
  const index=super.index(p?this.plain(p):undefined);
  const links=p?.version===5?this.snapshot(p).records.filter(e=>e.type==='Level_Entry').map(e=>({id:e.id,target:String(this.codec.get(e,'level_name','')),position:position(e)??[0,0,0] as Vec3})):index.cells.flatMap(c=>c.entries.map(e=>({id:e.id,target:e.name,position:e.position})));const settings=this.file.records.find(e=>e.type==='Settings')!,lower=Number(this.codec.get(settings,'underground_barrier',-4)),upper=Number(this.codec.get(settings,'skyground_barrier',10)),zs=links.map(e=>e.position[2]),heightRanges=[{title:'地下',min:Math.floor(Math.min(...zs)),max:Math.ceil(lower)-1},{title:'地表',min:Math.ceil(lower),max:Math.floor(upper)},{title:'天空',min:Math.floor(upper)+1,max:Math.ceil(Math.max(...zs))}];return {...index,heightRanges,entryCount:links.length,levels:p?.version===5?['overworld',...p.scenes!.map(l=>l.id)]:index.levels,entryLinks:links};
 }
 override search(p:NativeWorldProject,query:string){return super.search(this.plain(p),query);}
 override region(r:NativeRegionRequest):NativeRegionResult {
  const start=performance.now();this.index(r.project);
  if(r.session!==r.project.id||!Number.isSafeInteger(r.revision)||r.revision<0)throw Error('预览会话或修订号无效');
  if(r.homePreview&&r.cellId==='world'){
   const file=this.snapshot(r.project),types=new Set(['Settings','Wall_Set','Ocean_Map','Level_Entry']);
   const records=file.records.filter(record=>types.has(record.type));
   // The home preview covers the whole design, including changes outside the editor's current window.
   const bounds={min:[-Infinity,-Infinity,-Infinity] as Vec3,max:[Infinity,Infinity,Infinity] as Vec3};
   const view=levelView(this.pkg,'overworld',{...file,records},this.codec,bounds);
   view.entities=view.entities.filter(entity=>entity.type==='Level_Entry');
   return {session:r.session,revision:r.revision,cellId:r.cellId,view,recordCount:records.length,elapsedMs:performance.now()-start};
  }
  if(r.cellId.startsWith('level:')&&r.project.version===5){const name=r.cellId.slice(6),p=nativeScene(r.project,name);if(!p)throw Error('关卡已不存在');const file=compatiblePreview(p,candidate=>applyProject(this.pkg,candidate,this.codec));return {session:r.session,revision:r.revision,cellId:r.cellId,view:levelView(this.pkg,p.template,file,this.codec),recordCount:file.records.length,elapsedMs:performance.now()-start,nextId:this.availableId(file)};}
  if(!r.bounds&&r.cellId!=='world')return super.region({...r,project:this.plain(r.project)});
  const bounds=r.bounds??{min:[-1,-1,-100]as Vec3,max:[190,156,100]as Vec3};
  if(![...bounds.min,...bounds.max].every(Number.isFinite)||bounds.min.some((v,i)=>v>bounds.max[i]))throw Error('可视范围无效');
  const key=sha256(JSON.stringify([this.worldProject(r.project),bounds,!!r.overview,!!r.includeBackground]));const cached=this.windows.get(key);
  if(cached)return {...cached,session:r.session,revision:r.revision,elapsedMs:performance.now()-start};
  const file=this.snapshot(r.project),inside=(p:Vec3,padding=0)=>p.every((v,i)=>v>=bounds.min[i]-padding&&v<=bounds.max[i]+padding);
  const scenery=new Set(['Inanimate','Decal','Animating','Procedurally_Animating','Particle_Source']);
  let records=file.records.filter(e=>r.overview?e.type==='Level_Entry'&&inside(position(e)??[0,0,0]):(!scenery.has(e.type)||r.includeBackground||(e.id>>>20)>=899)&&(['Settings','Camera_Control','Camera_Marker','Wall_Set','Ocean_Map','Group'].includes(e.type)||inside(position(e)??[0,0,0],2)));
  const cameraTargets=new Set(records.filter(e=>e.type==='Camera_Control').flatMap(e=>['position_id','look_at_id'].map(k=>Number(this.codec.get(e,k,0)))).filter(Boolean));
  let groups=this.windowGroups.get(file);
  if(!groups){
   groups=new Map();
   for(const record of file.records)if(record.type==='Group')groups.set(record.id,record);
   this.windowGroups.set(file,groups);
  }
  if(cameraTargets.size)for(const record of file.records)if(cameraTargets.has(record.id)&&!records.includes(record))records.push(record);
  const ids=new Set(records.map(e=>e.id));
  for(let i=0;i<records.length;i++){const group=groups.get(Number(this.codec.get(records[i],'group_id',0)));if(group&&!ids.has(group.id)){ids.add(group.id);records.push(group);}}
  let view:LevelView;
  if(r.overview){view={name:'overworld',entities:levelView(this.pkg,'overworld',{...this.file,records},this.codec).entities.map(e=>({...e,mesh:''})),typeCount:this.file.types.length,manifest:'',topology:this.index(r.project).topology,terrain:[]};const terrain=levelView(this.pkg,'overworld',{...this.file,records:file.records.filter(e=>e.type==='Wall_Set')},this.codec,bounds).terrain??[],coarse=new Map<string,{x:number;y:number;z:number}>();for(const c of terrain){const x=Math.floor(c.x/4)*4+1.5,y=Math.floor(c.y/4)*4+1.5,key=x+','+y+','+Math.floor(c.z/4),old=coarse.get(key);if(!old||old.z<c.z)coarse.set(key,{x,y,z:c.z});}view.terrain=[...coarse.values()];view.overview=true;}
  else {
   let labels=this.areaLabels.get(file);
   if(!labels){labels=areaLabelAnchors(this.codec,file);this.areaLabels.set(file,labels);}
   view=levelView(this.pkg,'overworld',{...file,records,areaLabelAnchors:labels},this.codec,bounds);for(const w of view.waters??[]){const x=Math.max(w.x,Math.ceil(bounds.min[0])),y=Math.max(w.y,Math.ceil(bounds.min[1])),width=Math.max(0,Math.min(w.x+w.width,Math.ceil(bounds.max[0]))-x),height=Math.max(0,Math.min(w.y+w.height,Math.ceil(bounds.max[1]))-y),cells:number[]=[];for(let j=0;j<height;j++)for(let i=0;i<width;i++)cells.push(w.cells[(y+j-w.y)*w.width+x+i-w.x]);Object.assign(w,{x,y,width,height,cells});}}
  view.replayIssues=file.replayIssues;view.partial=true;const visibleIds=new Set(view.entities.map(e=>e.id)),targets=new Set(view.entities.flatMap(e=>(e.nativeProperties??[]).filter(p=>p.field.kind==='reference'&&Number(p.value)&&!visibleIds.has(Number(p.value))).map(p=>Number(p.value))));view.externalTargets=file.records.filter(e=>targets.has(e.id)).map(e=>({id:e.id,type:e.type,position:position(e)??[0,0,0] as Vec3}));
  const result={session:r.session,revision:r.revision,cellId:'world',view,recordCount:records.length,elapsedMs:performance.now()-start,nextId:this.availableId(file)};
  this.windows.set(key,result);if(this.windows.size>6)this.windows.delete(this.windows.keys().next().value!);return result;
 }
 private availableId(file:EntityFile){return Math.max(900*0x100000,...file.records.filter(r=>r.id>>>20===900).map(r=>r.id))+1;}
 validate(p:NativeWorldProject):WorldIssue[] {
  const index=this.index(p),issues:WorldIssue[]=[],names=new Set(index.levels);
  const file=this.snapshot(p);
  for(const message of file.replayIssues??[])issues.push({severity:'error',message:'大世界：'+message});
  if(nativeOperations(p).length)for(const message of this.changedWorldReferences(file))issues.push({severity:'error',entityId:Number(message.match(/#(\d+)/)?.[1])||undefined,message:'大世界：'+message});
  for(const entry of index.entryLinks??[])if(!names.has(entry.target))issues.push({severity:'error',entityId:entry.id,message:'入口 #'+entry.id+' 关联的关卡不存在：'+entry.target});
  if(p.version===5)for(const l of p.scenes!){const project=l.project;if(project.template===l.id&&project.base?.kind!=='blank'&&!project.operations.length&&!project.camera&&!project.topology&&!project.presentation?.cues?.length)continue;
   try{const f=applyProject(this.pkg,project,this.codec);if(!f.records.some(r=>r.type==='Guy'))issues.push({severity:'error',levelId:l.id,message:l.title+'：缺少主角'});if(project.base?.kind==='blank'&&!f.records.some(r=>r.type==='Door'))issues.push({severity:'error',levelId:l.id,message:l.title+'：缺少出口'});for(const message of validateReferences(this.codec,f))issues.push({severity:'error',levelId:l.id,message:l.title+'：'+message});}catch(e){issues.push({severity:'error',levelId:l.id,message:l.title+'：'+String(e)});}
  }
  return issues;
 }
 impact(p:NativeWorldProject,name:string):{entries:number[];references:string[]} {
  const entries=(this.index(p).entryLinks??[]).filter(e=>e.target===name).map(e=>e.id),entryIds=new Set(entries),references:string[]=[];
  for(const r of this.snapshot(p).records){if(entryIds.has(r.id))continue;for(const field of this.codec.parseTransient(r).fields)if(field.schema.pid&&entryIds.has(Number(field.value)))references.push(r.type+' #'+r.id+' → 入口 #'+field.value+'（'+field.schema.name+'）');}
  // Explicit scene exits are dependencies, not editor folder membership.
  for(const scene of this.index(p).levels){if(scene==='overworld'||scene===name)continue;const project=nativeScene(p,scene);if(!project)continue;const f=compatiblePreview(project,candidate=>applyProject(this.pkg,candidate,this.codec));for(const r of f.records.filter(r=>r.type==='Door'))for(const field of ['target_level','switch_to_level_set'])if(this.codec.get(r,field,'')===name)references.push(scene+' #'+r.id+' → '+name+'（'+field+'）');}
  for(const entry of this.pkg.entries)if(entry.name.endsWith('.level_set')&&entry.data.toString().split(/\r?\n/).some(line=>line.split('#')[0].trim()===name))references.push('原生关卡序列 '+entry.name+' → '+name+'（先保留此场景，可单独移除地图入口）');
  return {entries,references};
 }
 override build(p:NativeWorldProject):{buffer:Buffer;changed:string[];resources?:{source:string;target:string}[]} {
  if(p.version===4)return super.build(p);this.index(p);
  const changes=new Map<string,Buffer>(),removed=new Set<string>(),resources:{source:string;target:string}[]=[],base=super.index(),names=new Set(p.scenes!.map(l=>l.id));
  const unchanged=(l:NonNullable<NativeWorldProject['scenes']>[number])=>base.levels.includes(l.id)&&l.project.template===l.id&&l.project.base?.kind!=='blank'&&!l.project.operations.length&&!l.project.camera&&!l.project.topology&&!l.project.presentation; if(!nativeOperations(p).length&&!p.camera&&!p.topology&&p.scenes!.every(unchanged)&&names.size===base.levels.length-1)return {buffer:this.pkg.buffer,changed:[],resources:[]};
  const file=this.snapshot(p);
  if(file.replayIssues?.length)throw Error('大世界：'+file.replayIssues.join('；'));
  const problems=this.changedWorldReferences(file);if(problems.length)throw Error('大世界无效引用：'+problems.slice(0,8).join('；'));
  for(const r of file.records)if(r.type==='Level_Entry'&&!names.has(String(this.codec.get(r,'level_name',''))))throw Error('入口 #'+r.id+' 关联的关卡不存在，请先处理入口');
  if(nativeOperations(p).length||p.camera||p.topology){changes.set('data-common/overworld.entities',writeRuntimeEntities(file,this.codec));const sources=projectSources(this.worldProject(p));const textures=terrainMaterialTextures(file);if(textures.length||sources.some(n=>n!=='overworld'))changes.set('data-common/overworld.level_manifest',mergeManifests(sources.map(n=>this.pkg.get('data-common/'+n+'.level_manifest').toString()),textures.length?['Shape_Plane_Square_1']:[],textures));}
  for(const l of p.scenes!){const project=l.project,original=base.levels.includes(l.id);if(original&&project.template===l.id&&project.base?.kind!=='blank'&&!project.operations.length&&!project.camera&&!project.topology&&!project.presentation?.cues?.length)continue;
   const f=applyNamedProject(this.pkg,project,l.title,this.codec),before=original?new Set(validateReferences(this.codec,parseEntities(this.pkg.get('data-common/'+l.id+'.entities')),{transient:true})):new Set<string>();
   const issues=validateReferences(this.codec,f,{transient:true}).filter(v=>!before.has(v));if(issues.length)throw Error(l.title+' 无效引用：'+issues.slice(0,8).join('；'));
   const textures=terrainMaterialTextures(f);
   changes.set('data-common/'+l.id+'.entities',writeRuntimeEntities(f,this.codec));changes.set('data-common/'+l.id+'.level_manifest',mergeManifests(projectSources(project).map(n=>this.pkg.get('data-common/'+n+'.level_manifest').toString()),textures.length?['Shape_Plane_Square_1']:[],textures));
   if(!original){changes.set('data/level_sets/'+l.id+'.level_set',Buffer.from('[1]\n'+l.id+'\n'));for(const ext of ['all_paint_data','all_lightmap_data'])resources.push({source:'data-common/'+project.template+'.'+ext,target:'data-common/'+l.id+'.'+ext});}
  }
  const glyphs=new Map<string,string>();
  for(const l of p.scenes!)if(l.project.presentation?.glyph){
    if(base.levels.includes(l.id))glyphs.set(l.id,l.project.presentation.glyph);
    else changes.set('data/level_sets/'+l.id+'.level_set',Buffer.from('[1]\n*glyphs '+l.project.presentation.glyph+'\n'+l.id+'\n'));
  }
  if(glyphs.size)for(const entry of this.pkg.entries)if(entry.name.endsWith('.level_set')){
    const data=entry.data,updated=overrideLevelGlyphs(data,glyphs);
    if(updated!==data)changes.set(entry.name,updated);
  }
  const deleted=new Set(p.deletedScenes);
  for(const name of base.levels)if(name!=='overworld'&&!names.has(name)&&(!p.sourceEvidence?.history?.length||deleted.has(name))){for(const entry of this.pkg.entries)if(entry.name.endsWith('.level_set')&&entry.data.toString().split(/\r?\n/).some(line=>line.split('#')[0].trim()===name))throw Error('关卡 '+name+' 仍被原生序列 '+entry.name+' 引用，不能删除');for(const file of ['data-common/'+name+'.entities','data-common/'+name+'.level_manifest','data/level_sets/'+name+'.level_set'])removed.add(file);}
  return {buffer:changes.size||removed.size?this.pkg.rebuild(changes,removed):this.pkg.buffer,changed:[...changes.keys(),...removed],resources};
 }
}
