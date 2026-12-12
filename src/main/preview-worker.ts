import {registerMaterialResolver} from '../render-purpose';
import {NativeMaterials} from '../core/materials';
import {captureRegion} from '../core/regions';
import {captureWorldRegion,pasteWorldRegion} from '../core/world-region';
import {nativeDocument} from '../native-project';
import {validateNativeWorld} from '../core/native-world';
import {ValidationSnapshots} from './validation-snapshots';
import {linkViewGiver} from '../core/view-giver';
import {UnifiedNativeWorldEngine as NativeWorldEngine} from '../core/native-world-v5';
import {sha256} from '../core/package';
import {parentPort,workerData} from 'node:worker_threads';
import fs from 'node:fs';
import {serialize} from 'node:v8';
import path from 'node:path';
import {GamePackage} from '../core/package';
import {ExeReflection} from '../core/reflection';
import {PropertyCodec} from '../core/properties';
import {blankFile} from '../core/blank';
import {parseEntities,type EntityFile} from '../core/entities';
import {applyProject,levelView,projectSources,prepareProjectReplay,type ProjectReplayCheckpoint} from '../core/project';
import {WorldCompiler,worldIssues} from '../core/world';
import {validateReferences} from '../core/mechanisms';
import {outOfScopeExits,runExitDependencies,scopedWorld} from '../core/runs';
import {mechanismIssues} from '../core/mechanism-check';
import {diffPreview,missingPreviewProject,type PreviewRequest} from '../preview-delta';
import {gameplayProject} from '../editor-organization';
import type {EditorProject,LevelView,WorldProject,WorldIssue} from '../shared';
const pkg=new GamePackage(fs.readFileSync(path.join(workerData.root,'data/levels.package')));
const exe=fs.readFileSync(path.join(workerData.root,'sinking_star.exe'));
const codec=exe.length>64?new PropertyCodec(new ExeReflection(exe)):undefined;
const materialPath=path.join(workerData.root,'data/materials.package');if(codec&&fs.existsSync(materialPath)){const materials=new NativeMaterials(new GamePackage(fs.readFileSync(materialPath)));registerMaterialResolver(pkg,name=>materials.material(name).shader);}
const compiler=codec?new WorldCompiler(pkg,codec):undefined;
import {compatiblePreview} from '../core/compatible-preview';
const bases=new Map<string,EntityFile>();
function base(p:EditorProject,cache=bases){
  const key=JSON.stringify([p.template,p.base]);
  let b=bases.get(key)??cache.get(key);
  if(!b){
    b=p.base?.kind==='blank'?blankFile(pkg,codec!,p.base.width,p.base.height):parseEntities(pkg.get(`data-common/${p.template}.entities`));
    cache.set(key,b);
    if(cache.size>(cache===bases?16:2))cache.delete(cache.keys().next().value!);
  }
  return {...b,types:[...b.types],records:b.records.map(r=>({...r})),analysisWarnings:b.analysisWarnings?.map(w=>({...w}))};
}
type ReplaySnapshot={operations:string;state:ProjectReplayCheckpoint};
const files=new Map<string,{value:EntityFile;replay?:ReplaySnapshot}>();
const checkpoints=new Map<string,ReplaySnapshot>();
const contextFor=(p:EditorProject)=>JSON.stringify([p.sourceHash,p.sourceBuild,p.name,p.template,p.base]);
function rememberCheckpoint(context:string,replay:ReplaySnapshot){
  checkpoints.delete(context);
  checkpoints.set(context,replay);
  if(checkpoints.size>4)checkpoints.delete(checkpoints.keys().next().value!);
}
type PreparedReplay=ReturnType<typeof prepareProjectReplay>;
type ReplayOptions={
  retainCheckpoint?:boolean;
  operationText?:string;
  prepared?:PreparedReplay;
  backgroundBases?:Map<string,EntityFile>;
};
function file(p:EditorProject,options:ReplayOptions={}){
  const {retainCheckpoint=false,operationText=JSON.stringify(p.operations),prepared,backgroundBases}=options;
  const {operations,...design}=gameplayProject(p);
  const key=JSON.stringify([design,!!p.sourceEvidence?.history?.length])+'\n'+operationText;
  const context=contextFor(p);
  const cached=files.get(key);
  if(cached){
    if(!backgroundBases){files.delete(key);files.set(key,cached);}
    if(retainCheckpoint&&cached.replay)rememberCheckpoint(context,cached.replay);
    return cached.value;
  }
  const previous=checkpoints.get(context);
  const from=previous&&(previous.state.count===operations.length?operationText===previous.operations:
    previous.state.count<operations.length&&(previous.state.count===0||
      operationText[previous.operations.length-1]===','&&operationText.startsWith(previous.operations.slice(0,-1))))?previous.state:undefined;
  let replay:ReplaySnapshot|undefined;
  const value=compatiblePreview(p,candidate=>{
    if(candidate!==p)return applyProject(pkg,candidate,codec,base(candidate,backgroundBases));
    const source=from?undefined:base(p,backgroundBases);
    const reuse={from,cache:retainCheckpoint?(state:ProjectReplayCheckpoint)=>{
      replay={operations:operationText,state};
      rememberCheckpoint(context,replay);
    }:undefined};
    return prepared?prepared(pkg,codec,source,reuse):applyProject(pkg,p,codec,source,reuse);
  });
  if(!backgroundBases){
    files.set(key,{value,replay});
    if(files.size>16)files.delete(files.keys().next().value!);
  }
  return value;
}
type PreviewProjectInput={project:EditorProject;operationText:string};
const sessions=new Map<string,{revision:number;view:LevelView;input?:PreviewProjectInput}>();
const recentViews=new Map<string,{file:EntityFile;view:LevelView}>();
const compiledViews=new Map<EntityFile,LevelView>();
function preview(p:EditorProject,operationText?:string,prepared?:PreparedReplay){
  const compiled=file(p,{retainCheckpoint:true,operationText,prepared}),context=contextFor(p);
  let view=compiledViews.get(compiled);
  if(!view){
    view=levelView(pkg,p.template,compiled,codec,undefined,recentViews.get(context));
  }
  compiledViews.delete(compiled);compiledViews.set(compiled,view);
  if(compiledViews.size>4)compiledViews.delete(compiledViews.keys().next().value!);
  recentViews.delete(context);recentViews.set(context,{file:compiled,view});
  if(recentViews.size>4)recentViews.delete(recentViews.keys().next().value!);
  return view;
}
function worldPreview(w:WorldProject):LevelView{return levelView(pkg,'overworld',compiler!.previewMap(w),codec);}
type CachedIssues={signature:string;issues:WorldIssue[]};
const backgroundLevelIssues=new Map<string,CachedIssues>();
const backgroundMapIssues=new Map<string,CachedIssues>();

function readIssues(cache:Map<string,CachedIssues>,scope:string,signature:string){
  const entry=cache.get(scope);
  return entry?.signature===signature?entry.issues:undefined;
}

function rememberIssues(cache:Map<string,CachedIssues>,scope:string,signature:string,issues:WorldIssue[],limit:number){
  // Bound both cardinality and entry size. Empty results are cache hits.
  if(issues.length>128||JSON.stringify(issues).length>8192)return;
  cache.delete(scope);
  cache.set(scope,{signature,issues});
  if(cache.size>limit)cache.delete(cache.keys().next().value!);
}

function mapDiagnostics(w:WorldProject,signature?:string):WorldIssue[]{
  if(!w.map.objects?.length&&!w.map.entries.length&&!w.map.camera)return [];
  try{
    const file=compiler!.previewMap(w);
    const issues=[...file.replayIssues??[],...validateReferences(codec!,file)].map((message):WorldIssue=>({
      severity:'error',entityId:Number(message.match(/#(\d+)/)?.[1])||undefined,message:'大地图：'+message,
    }));
    if(signature)rememberIssues(backgroundMapIssues,w.id,signature,issues,8);
    return issues;
  }catch(error){
    return [{severity:'error',message:'大地图：'+String(error)}];
  }
}

function inspectLevel(level:WorldProject['levels'][number],compiled:EntityFile,allowed?:ReadonlySet<string>){
  const issues:WorldIssue[]=[];
  if(allowed&&codec)issues.push(...outOfScopeExits(codec,compiled,level,allowed));
  for(const message of compiled.replayIssues??[]){
    issues.push({severity:'error',levelId:level.id,message:level.title+'：'+message});
  }
  if(codec)issues.push(...mechanismIssues(codec,compiled).map(issue=>({...issue,levelId:level.id,message:level.title+'：'+issue.message})));
  if(!compiled.records.some(record=>record.type==='Guy'))issues.push({severity:'error',levelId:level.id,message:level.title+'：缺少主角'});
  if(level.project.base?.kind==='blank'&&!compiled.records.some(record=>record.type==='Door'))issues.push({severity:'error',levelId:level.id,message:level.title+'：缺少出口'});
  if(codec)for(const message of validateReferences(codec,compiled)){
    issues.push({severity:'error',levelId:level.id,entityId:Number(message.match(/#(\d+)/)?.[1])||undefined,message:level.title+'：'+message});
  }
  return issues;
}

function levelDiagnostics(level:WorldProject['levels'][number],allowed?:ReadonlySet<string>,backgroundBases?:Map<string,EntityFile>,cache?:{scope:string;signature:string}){
  try{
    const issues=inspectLevel(level,file(level.project,{backgroundBases}),allowed);
    if(cache)rememberIssues(backgroundLevelIssues,cache.scope,cache.signature,issues,512);
    return issues;
  }catch(error){
    return [{severity:'error',levelId:level.id,message:level.title+'：'+String(error)}] satisfies WorldIssue[];
  }
}

let playtestSource:{packageHash:string;exeHash:string}|undefined;
function buildPlaytest({world,quickEntry,checkExits,exeHash}:{world:WorldProject;quickEntry?:string;checkExits:boolean;exeHash:string}){
  if(!compiler)throw Error('当前游戏缺少已验证的类型信息');
  playtestSource??={packageHash:sha256(pkg.buffer),exeHash:sha256(exe)};
  if(playtestSource.packageHash!==world.sourceHash||playtestSource.exeHash!==exeHash)throw Error('游戏源文件已变化，请重新连接原游戏后再试玩');
  const allowed=checkExits?runExitDependencies(world):undefined,reusedLevels:string[]=[];
  const requireValid=(issues:WorldIssue[])=>{
    const errors=issues.filter(issue=>issue.severity==='error');
    if(errors.length)throw Error(errors.map(issue=>issue.message).join('；'));
  };
  const built=compiler.build(world,quickEntry,{
    checkExits,
    validateMap:()=>requireValid(mapDiagnostics(world)),
    replayLevel:level=>{
      let compiled:EntityFile;
      try{compiled=file(level.project,{retainCheckpoint:true});}
      catch(error){throw Error(level.title+'：'+String(error),{cause:error});}
      requireValid(inspectLevel(level,compiled,allowed));
      return compiled;
    },
    onReusedLevel:id=>reusedLevels.push(id),
  });
  return {...built,reusedLevels};
}

function* validationSteps(w:WorldProject,checkExits:boolean,background=false):Generator<void,WorldIssue[]>{
  yield;
  // Validate the complete snapshot and its cross-level connections even on cache hits.
  const issues=worldIssues(w);
  const allowed=checkExits?runExitDependencies(w):undefined;
  const backgroundBases=background?new Map<string,EntityFile>():undefined;
  yield;
  if(background){
    // previewMap reads map data, world identity/version and source evidence. The
    // structural checks above cover the separate level-directory dependencies.
    const signature=sha256(serialize([w.version,w.sourceHash,w.sourceBuild,w.sourceEvidence,w.map]));
    for(const issue of readIssues(backgroundMapIssues,w.id,signature)??mapDiagnostics(w,signature))issues.push(issue);
  }else for(const issue of mapDiagnostics(w))issues.push(issue);
  for(const level of w.levels){
    yield;
    if(!backgroundBases){
      for(const issue of levelDiagnostics(level,allowed))issues.push(issue);
      continue;
    }
    // Local diagnostics depend on this level alone. Run-scope exit checks
    // never use this cache. Worker restart drops everything on source changes.
    const scope=w.id+':'+level.id,signature=sha256(serialize([level.title,level.project]));
    const local=readIssues(backgroundLevelIssues,scope,signature)??levelDiagnostics(level,undefined,backgroundBases,{scope,signature});
    for(const issue of local)issues.push(issue);
  }
  return issues;
}
function validate(w:WorldProject,checkExits=false){
  const steps=validationSteps(w,checkExits);
  for(let step=steps.next();;step=steps.next())if(step.done)return step.value;
}
async function validateInBackground(w:WorldProject){
  const steps=validationSteps(w,false,true);
  for(let step=steps.next();;step=steps.next()){
    if(step.done)return step.value;
    // Leave time for incoming previews between levels on the same Worker.
    await new Promise<void>(resolve=>setImmediate(resolve));
  }
}
function updatePreview(view:LevelView,request:Pick<PreviewRequest,'scene'|'baseRevision'|'revision'>,started:number,key=request.scene,input?:PreviewProjectInput){
  const previous=sessions.get(key);
  const delta=diffPreview(previous?.revision===request.baseRevision?previous?.view??null:null,view,request);
  delta.milliseconds=performance.now()-started;
  sessions.delete(key);
  sessions.set(key,{revision:request.revision,view,input});
  if(sessions.size>4)sessions.delete(sessions.keys().next().value!);
  return delta;
}

function updateProjectPreview(request:PreviewRequest&{previewOwner?:string},started:number){
  const key=(request.previewOwner??'')+':'+request.scene;
  if(request.world)return updatePreview(worldPreview(request.world),request,started,key);
  const {project,append}=request;
  let input:PreviewProjectInput,prepared:PreparedReplay|undefined;
  if(project)input={project,operationText:JSON.stringify(project.operations)};
  else {
    const previous=sessions.get(key);
    if(!append?.length||previous?.revision!==request.baseRevision||!previous?.input)return missingPreviewProject(request);
    const {project,operationText}=previous.input;
    const next={...project,operations:[...project.operations,...append]};
    prepared=prepareProjectReplay(next);
    // The old prefix is already serialized. Only encode the new operations.
    input={project:next,operationText:operationText.slice(0,-1)+(project.operations.length?',':'')+JSON.stringify(append).slice(1)};
  }
  return updatePreview(preview(input.project,input.operationText,prepared),request,started,key,input);
}

let native:NativeWorldEngine|undefined;
function nativeEngine(meta:any){return native??=new NativeWorldEngine(pkg,codec!,sha256(pkg.buffer),meta.build,fs.readFileSync(path.join(workerData.root,'data/strings/s-cn.localization'),'utf8'));}
const validationSnapshots=new ValidationSnapshots();
async function checkSnapshot(world:WorldProject,single:boolean,build:string){
  if(single){
    // Match createWorkbenchApi.runValidate, including the synthetic selection map
    // and the stricter exit checks used for a standalone level.
    const {native,levelGroups,...ordinary}=world;
    return validate(scopedWorld(ordinary,{mode:'single',levelIds:[ordinary.levels[0].id]}),true);
  }
  if(world.native){
    const project=nativeDocument(world);
    validateNativeWorld(project);
    return nativeEngine({build}).validate(project);
  }
  return validateInBackground(world);
}
parentPort!.on('message',({id,method,value})=>{
  if(method==='forget-validation'){validationSnapshots.drop(value);return;}
  if(method==='validation-update'){
    void validationSnapshots.check(value.owner,value.request,(world,single)=>checkSnapshot(world,single,value.build))
      .then(result=>parentPort!.postMessage({id,value:result}),error=>parentPort!.postMessage({id,error:String(error)}));
    return;
  }
  if(method==='validate-background'){
    void validateInBackground(value).then(result=>parentPort!.postMessage({id,value:result}),error=>parentPort!.postMessage({id,error:String(error)}));
    return;
  }
  try{const start=performance.now();const progress=(phase?:string)=>{if(value.signal&&Atomics.load(new Int32Array(value.signal),0))throw Error('已取消区域操作');if(phase)parentPort!.postMessage({id,progress:phase});};let result:unknown;if(method==='native-associations')result=nativeEngine(value).associations(value.project);else if(method==='view-giver-link')result=linkViewGiver(pkg,codec!,value.project,value.request);else if(method==='capture')result=captureRegion(codec!,file(value.project),value.project,value.selection,projectSources(value.project));else if(method==='world-region-capture'){const{world,scene,selection}=value as {world:WorldProject;scene:string;selection:import('../shared').RegionSelection};progress('读取源工程');if(scene==='world'&&world.native)result=nativeEngine(value).captureRegion(nativeDocument(world),world,selection,progress);else{const project:EditorProject=scene==='world'?{format:'sinking-star-project',version:3,template:'overworld',name:'overworld',sourceHash:world.sourceHash,sourceBuild:world.sourceBuild,operations:world.map.objects??[]}:world.levels.find(level=>level.id===scene)!.project;const source=scene==='world'?compiler!.previewMap(world):file(project);result=captureWorldRegion(codec!,source,world,scene,project,selection,projectSources(project),file,progress);}}else if(method==='world-region-paste'){
 progress('读取目标工程');
 const request=value as import('../shared').RegionPasteRequest&{build:string},w=request.world;
 const target=w.levels.find(l=>l.id===request.scene)?.project;
 const current=request.scene==='world'?w.native?nativeEngine(value).regionFile(nativeDocument(w)):compiler!.previewMap(w):file(target!);
 const updated=pasteWorldRegion(codec!,current,request,progress);
 progress('校验粘贴后的场景');
 if(request.scene==='world'){if(updated.native)nativeEngine(value).regionFile(nativeDocument(updated));else compiler!.previewMap(updated);}
 else file(updated.levels.find(l=>l.id===request.scene)!.project);
 progress();result=updated;
}else if(method==='build-playtest')result=buildPlaytest(value);else if(method==='native-validate')result=nativeEngine(value).validate(value.project);else if(method==='native-impact')result=nativeEngine(value).impact(value.project,value.name);else if(method==='native-search')result=nativeEngine(value).search(value.project,value.query);else if(method==='native-index')result=nativeEngine(value).index(value.project);else if(method==='native-region')result=nativeEngine(value).region(value);else if(method==='native-preview-update')result=updatePreview(nativeEngine(value).region(value).view,value,start,(value.previewOwner??'')+':native:'+value.scene);else if(method==='native-build')result=nativeEngine(value).build(value.project);else if(method==='preview')result=preview(value);else if(method==='worldPreview')result=worldPreview(value);else if(method==='validate'||method==='validate-run-scope')result=validate(value,method==='validate-run-scope');else result=updateProjectPreview(value,start);if(method==='native-build'&&(result as {changed:string[]}).changed.length){const buffer=(result as {buffer:Buffer}).buffer;parentPort!.postMessage({id,value:result},[buffer.buffer as ArrayBuffer]);}else parentPort!.postMessage({id,value:result});}catch(e){parentPort!.postMessage({id,error:String(e)});}});
