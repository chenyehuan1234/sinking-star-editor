import {app,clipboard,dialog,ipcMain,net,session,shell} from 'electron';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {HomeLibrary,imageBytes} from './home-library';
import {digest,designLevels,encodeShare,independentDesign,parseShare,previewScene,retargetDesignId,shareLevel,singleWorld,type ShareDesign} from '../core/share';
import {nativeScene,nativeWorkbench} from '../native-project';
import {coverLimit,fullImageLimit,scenePreviewLimit,shareExtension,shareExpandedLimit,shareLimit,type CommunityImage,type CommunityPreviewSource,type ShareDraft,type SharedWork} from '../share-types';
import type {AiZipImportResult,CommunitySignIn,HomePlaySource,HomeShareSource,HomeSolutionSource,LevelImportChoice,LibraryAddResult,LibraryItemRef,LibraryRemoveResult,SceneThumbnail,ThumbnailSource} from '../home-types';
import type {EditorProject,RunRequest,WorldProject} from '../shared';
import {attachSolution,solutionFor} from '../core/solution';
import {SolutionLibrary} from './solution-library';
import {nativeReplayLabels} from './native-solution-controls';
import {PublicationSources,publicationIdentity} from './publication-sources';
import {atomicWrite,type EditorService} from './service';
import {directoriesOverlap} from './game-installation';
import {version as editorVersion} from '../../package.json';
import {DownloadLibrary} from './download-library';
import {appendImportedLevels,fileForLibrary,fileImport,shareImport,type ImportDesign} from './level-import';
import type {ProjectWindows} from './project-windows';
import {CommunityAuthor,CommunityHttpError} from './community-author';
import {CommunityCache} from './community-cache';
import {CommunityConnectionError,communityDeadline,communityTimeout} from '../community-network';
import {suggestionsRoute} from '../community-suggestions';
import {importAiLevel} from './ai-level-import';
import {buildAiZipWorld,loadAiZip} from './ai-zip';

const apiV2Route=/^\/api\/v2\/(?:catalog|(?:account|support|admin)\/[a-z-]{1,20}|(?:works|authors|comments|drafts|messages|blocks)(?:\/[a-f0-9]{32}(?:\/[a-z-]{1,20})?)?|notices|reports|suggestions(?:\/[a-f0-9]{32}(?:\/repl(?:y|ies))?)?|suggestion-replies\/[a-f0-9]{32})(?:\?[^#]{0,1200})?$/;
const apiRoute=/^\/api\/(?:works(?:\/[a-f0-9]{32}(?:\/(?:report|cover|previews\/[\w.-]{1,100}|download))?)?|account\/(?:signup|login|logout|recover|session))(?:\?[^#]{0,1200})?$/;
const defaultCommunity='https://sinking-star-community-preview.lingxiao-clubhub.workers.dev';
const minute=60_000,day=24*60*minute,mib=1024*1024;
class CommunityResponseTooLarge extends Error {}
type RequestBudget={limit?:number;signal?:AbortSignal;timeout?:number};
const offlineCacheAllowed=(error:unknown)=>error instanceof CommunityConnectionError||
  error instanceof CommunityHttpError&&(error.status===429||error.status>=500);
const canExtractLocally=(error:unknown)=>error instanceof CommunityResponseTooLarge||error instanceof CommunityConnectionError||
  error instanceof CommunityHttpError&&(error.status===413||error.status>=500);
const communityImageKey=(route:string,version:string='')=>JSON.stringify([route,version]);
function connectUrl(value:string){
  const url=new URL(value.trim());
  if((url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))||url.username||url.password)throw Error('社区地址配置无效');
  url.hash='';
  return url;
}
async function limited(res:Response, limit:number){
  if(Number(res.headers.get('content-length'))>limit){
    void res.body?.cancel().catch(()=>{});
    throw new CommunityResponseTooLarge('社区返回的文件超过大小上限');
  }
  const reader=res.body?.getReader();if(!reader)return Buffer.alloc(0);
  const parts:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw new CommunityResponseTooLarge('社区返回的文件超过大小上限');parts.push(value);}}
  finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
  return Buffer.concat(parts,size);
}
type PendingShare = ShareDraft & {bytes:Buffer;source:WorldProject;selected?:string;localSource?:HomeShareSource};
type PublicationTarget=Pick<SharedWork,'id'|'manifest'>;

export function registerHome(windows:ProjectWindows,library:HomeLibrary,service:()=>EditorService,backgroundGame:()=>Promise<boolean>,lastProject:string){
  const drafts=new Map<number,PendingShare>();
  const downloads=new DownloadLibrary(path.join(app.getPath('userData'),'home','downloads'));
  const solutions=new SolutionLibrary(path.join(app.getPath('userData'),'home','solutions'));
  const picked=new Map<number,{key:string;file:string}>();
  const address=process.env.SINKING_STAR_COMMUNITY_URL?.trim()||defaultCommunity;
  let community:URL|undefined;
  try{community=connectUrl(address);}catch{/* A development override must not prevent offline startup. */}
  const publicationSources=new PublicationSources(path.join(app.getPath('userData'),'home','publication-sources',digest(community?.href??address).slice(0,24)));
  const cacheRoot=path.join(app.getPath('userData'),'home','community-cache-v1',digest(community?.href??address).slice(0,24));
  const catalogs=new CommunityCache(path.join(cacheRoot,'lists'),{freshMs:5*minute,keepMs:7*day,diskBytes:12*mib,entries:96});
  const details=new CommunityCache(path.join(cacheRoot,'details'),{freshMs:5*minute,keepMs:7*day,diskBytes:12*mib,entries:160});
  const images=new CommunityCache(path.join(cacheRoot,'images'),{freshMs:day,keepMs:30*day,diskBytes:96*mib,entries:1024});
  const sceneDesigns=new CommunityCache(path.join(cacheRoot,'scenes'),{freshMs:90*day,keepMs:90*day,diskBytes:50*mib,entries:2048});
  const communityDesigns=new CommunityCache(path.join(cacheRoot,'designs'),{freshMs:7*day,keepMs:30*day,diskBytes:24*mib,entries:32});
  const credentialFile=path.join(app.getPath('userData'),'home','community-author-'+digest(Buffer.from(community?.origin??address)).slice(0,24)+'.bin');
  const author=new CommunityAuthor(credentialFile,async(action,fields,token,signal)=>{
    const deviceSession=action==='v2/session';
    const endpoint=deviceSession?'/api/v2/account/session':'/api/account/'+action;
    const reply=await send(endpoint,deviceSession?'GET':'POST',fields===undefined?undefined:JSON.stringify(fields),'application/json',undefined,token,{limit:64*1024,signal}).catch(error=>{
      if(deviceSession&&error instanceof CommunityHttpError&&error.status===404)return send('/api/account/session','GET',undefined,undefined,undefined,token,{limit:64*1024,signal});
      throw error;
    });
    return JSON.parse(reply.bytes.toString());
  });
  async function send(route:string,method:string,value?:string|Buffer,contentType='application/json',meta?:string,token?:string,budget:RequestBudget={}){
    if(typeof route!=='string'||!apiRoute.test(route)&&!apiV2Route.test(route)||!['GET','POST','PATCH','DELETE'].includes(method))throw Error('社区请求无效');
    if(!community)throw Error('社区地址配置无效。');
    const url=new URL(route,community);
    for(const [key,item] of community.searchParams)if(!url.searchParams.has(key))url.searchParams.set(key,item);
    const headers:Record<string,string>={'x-sstar-desktop':'1'};
    if(token)headers.Authorization='Bearer '+token;
    if(value!==undefined)headers['Content-Type']=contentType;
    if(meta)headers['x-work-meta']=meta;
    return communityDeadline(budget.timeout??communityTimeout,async signal=>{
      let response:Response,bytes:Buffer;
      try{
        response=await net.fetch(url.toString(),{method,headers,cache:'no-store',credentials:'omit',body:value===undefined?undefined:typeof value==='string'?value:new Uint8Array(value),redirect:'error',signal});
        bytes=await limited(response,response.ok?budget.limit??2_000_000:64*1024);
      }catch(error){
        signal.throwIfAborted();
        if(error instanceof CommunityResponseTooLarge)throw error;
        throw new CommunityConnectionError('无法连接关卡社区，请检查网络后重试。',{cause:error});
      }
      if(!response.ok){let error='社区请求失败（'+response.status+'）';try{error=JSON.parse(bytes.toString()).error??error;}catch{}throw new CommunityHttpError(response.status,String(error));}
      return {headers:response.headers,bytes};
    },budget.signal);
  }
  async function request(route:string,method='GET',value?:string|Buffer,contentType?:string,meta?:string,budget:RequestBudget={}){
    const ownCatalog=route.startsWith('/api/works?')&&new URLSearchParams(route.split('?',2)[1]).get('mine')==='1';
    return communityDeadline(budget.timeout??communityTimeout,async signal=>{
      const social=route.startsWith('/api/v2/');
      const publicSuggestionList=method==='GET'&&(route.split('?',1)[0]===suggestionsRoute||/^\/api\/v2\/suggestions\/[a-f0-9]{32}\/replies(?:\?|$)/.test(route));
      const publicFresh=publicSuggestionList||route==='/api/v2/account/start'||route==='/api/v2/account/claim'||route.startsWith('/api/v2/support/')&&!['queue','review'].includes(route.split('/').at(-1)!);
      const session=!publicFresh&&(social||ownCatalog||method!=='GET'&&!route.endsWith('/report'))?await author.restore(signal):publicFresh?undefined:author.current();
      return send(route,method,value,contentType,meta,session?.token,{...budget,signal}).catch(error=>{
        if(error instanceof CommunityHttpError&&error.status===401)author.forget(session?.token);
        throw error;
      });
    },budget.signal);
  }
  async function browse(route:string,refresh:boolean,localOnly:boolean){
    if(typeof route!=='string'||!/^\/api\/(?:works(?:\?[^#]{0,1200}|\/[a-f0-9]{32})?|v2\/catalog(?:\?[^#]{0,1200})?)$/.test(route))throw Error('社区浏览地址无效');
    const url=new URL(route,defaultCommunity);
    url.searchParams.sort();
    const modern=url.pathname==='/api/v2/catalog';
    if(modern&&['mine','following','bookmarks'].includes(url.searchParams.get('filter')??''))throw Error('社交数据使用独立请求');
    const list=modern||url.pathname==='/api/works',mine=list&&url.searchParams.get('mine')==='1',endpoint=url.pathname+url.search;
    async function reloadProxy(signal:AbortSignal){
      if(refresh&&!localOnly)await session.defaultSession.forceReloadProxyConfig().catch(()=>{});
      signal.throwIfAborted();
    }
    const account=mine?await communityDeadline(communityTimeout,async signal=>{
      await reloadProxy(signal);
      return author.restore(signal);
    }):undefined;
    if(mine&&!account)throw Error('请登录后查看自己的作品');
    const key=account?JSON.stringify([account.username,endpoint]):endpoint;
    const cache=list?catalogs:details;
    if(localOnly){
      const bytes=await cache.peek(key,!mine);
      if(!bytes)return null;
      try{return {data:JSON.parse(bytes.toString()),stale:false};}catch{return null;}
    }
    const load=()=>communityDeadline(communityTimeout,async signal=>{
      if(!mine)await reloadProxy(signal);
      const {bytes}=await send(endpoint,'GET',undefined,undefined,undefined,account?.token,{signal});
      const data=JSON.parse(bytes.toString());
      if(list?!Array.isArray(modern?data?.items:data?.works):data?.id!==url.pathname.split('/').at(-1))throw Error('无法识别社区返回的数据');
      return bytes;
    });
    const options={refresh,persist:!mine,canUseStale:offlineCacheAllowed};
    const entry=await cache.get(key,load,options);
    try{return {data:JSON.parse(entry.bytes!.toString()),stale:entry.stale,checked:entry.checked};}
    catch{
      await cache.invalidate(key);
      const recovered=await cache.get(key,load,{...options,refresh:true});
      return {data:JSON.parse(recovered.bytes!.toString()),stale:recovered.stale,checked:recovered.checked};
    }
  }
  async function invalidateWork(id:string,removed=false){
    if(!removed)catalogs.expire();
    await Promise.all([removed?catalogs.invalidate():undefined,details.invalidate('/api/works/'+id)]);
  }
  async function fetchCommunityShare(id:string,version?:string,level?:string,forPreview=false){
    const query=new URLSearchParams();
    if(version)query.set('version',version);
    if(level)query.set('level',level);
    if(forPreview)query.set('purpose','preview');
    const route='/api/works/'+id+'/download'+(query.size?'?'+query:'');
    const reply=await request(route,'GET',undefined,undefined,undefined,{limit:shareLimit,timeout:level?communityTimeout:minute});
    if(reply.headers.get('x-design-sha256')!==digest(reply.bytes))throw Error('下载校验值不匹配');
    return reply.bytes;
  }
  async function readCommunityWork(id:string,signal?:AbortSignal){
    const response=await request('/api/works/'+id,'GET',undefined,undefined,undefined,{signal});
    return JSON.parse(response.bytes.toString()) as SharedWork;
  }
  async function loadCommunityDesign(id:string,content:string,version?:string,forPreview=false){
    if(!/^[a-f0-9]{32}$/.test(id)||!/^[a-f0-9]{64}$/.test(content))throw Error('作品标识无效');
    const entry=await communityDesigns.get(id+':'+content,async()=>{
      const bytes=await fetchCommunityShare(id,version,undefined,forPreview);
      if(parseShare(bytes).manifest.sha256!==content)throw Error('作品内容已更新，请刷新后重试');
      return bytes;
    },{canUseStale:offlineCacheAllowed});
    if(!entry.bytes)throw Error('无法读取作品设计');
    return entry.bytes;
  }
  async function loadCommunitySelection(work:SharedWork,level?:string){
    if(level&&!work.manifest.levels.some(row=>row.id===level))throw Error('找不到此关卡');
    if(level&&work.manifest.scope!=='level'){
      try{
        const bytes=await fetchCommunityShare(work.id,work.version,level);
        const {manifest}=parseShare(bytes);
        if(manifest.sourceHash!==work.manifest.sourceHash||manifest.scope==='project'||(manifest.primaryId??manifest.levels[0]?.id)!==level)throw Error('下载关卡与所选版本不一致');
        return bytes;
      }catch(error){if(!canExtractLocally(error))throw error;}
      const {design,manifest}=parseShare(await loadCommunityDesign(work.id,work.manifest.sha256,work.version));
      return shareLevel(design,manifest,level).bytes;
    }
    return loadCommunityDesign(work.id,work.manifest.sha256,work.version);
  }
  async function checkImportedShare({manifest,design}:ReturnType<typeof parseShare>){
    if(!await backgroundGame())throw Error(`请先连接 Steam 游戏再导入。作品使用 Build ${manifest.sourceBuild}`);
    const engine=service();
    const copy=independentDesign(design);
    if(design.format==='sinking-star-project'){copy.name=manifest.levels[0].title;if(copy.format==='sinking-star-world')copy.levels[0].title=manifest.levels[0].title;}
    if(copy.format==='sinking-star-world'){
      const adapted=await engine.adaptWorld(copy);
      for(const scene of adapted.levels){
        try{
          if(!scene.project.base&&!engine.pkg.entries.some(e=>e.name===`data-common/${scene.project.template}.entities`))throw Error('缺少原版关卡 '+scene.project.template);
          const preview=await engine.preview(scene.project);
          if(preview.replayIssues?.length)throw Error(preview.replayIssues.join('；'));
        }catch(error){throw Error('「'+scene.title+'」'+(error as Error).message,{cause:error});}
      }
      const overview=await engine.worldPreview(adapted);
      if(overview.replayIssues?.length)throw Error(overview.replayIssues.join('；'));
    }else{
      const adapted=await engine.adaptNativeWorld(copy);
      await engine.nativeIndex(adapted);
      const errors=await engine.nativeValidate(adapted);
      if(errors.some(e=>e.severity==='error'))throw Error(errors.find(e=>e.severity==='error')!.message);
    }
    return {engine,copy};
  }
  async function installShare(bytes:Buffer){
    const {engine,copy}=await checkImportedShare(parseShare(bytes));
    return saveImportedProject(engine,copy);
  }
  async function saveImportedProject(engine:EditorService,copy:ReturnType<typeof independentDesign>){
    const native=copy.format==='sinking-star-native-world';
    const json=JSON.stringify(copy);
    if(Buffer.byteLength(json)>shareExpandedLimit)throw Error('转换后的工程超过本机工程大小上限。');
    const dir=path.join(engine.workspace,'projects');
    await fs.mkdir(dir,{recursive:true});
    const real=await fs.realpath(dir);
    for(const protectedRoot of [engine.gamePath,engine.campaigns.saves,engine.testRoot])if(protectedRoot&&directoriesOverlap(real,await fs.realpath(protectedRoot).catch(()=>protectedRoot)))throw Error('请选择游戏与存档目录之外的导入位置');
    const file=path.join(real,copy.id+(native?'.sstar-native-world.json':'.sstar-world.json'));
    await atomicWrite(file,json);
    return (await library.inspect(await library.rememberOpened(file))).row;
  }
  const handle=(name:string,fn:(host:ReturnType<ProjectWindows['homeOwner']>,...args:any[])=>unknown)=>ipcMain.handle('home:'+name,(event,...args)=>fn(windows.homeOwner(event),...args));
  async function worldForShare(document:WorldProject|Extract<ShareDesign,{format:'sinking-star-native-world'}>){
    if(!await backgroundGame())throw Error('请先连接 Steam 原游戏，以检查关卡依赖。');
    const engine=service();
    if(document.format==='sinking-star-world')return engine.adaptWorld(document);
    const native=await engine.adaptNativeWorld(document);
    return nativeWorkbench(native,await engine.nativeIndex(native));
  }
  async function projectImages(projectKey:string,manifest:ShareDraft['manifest'],coverId:string,cover?:string){
    const thumbnail=(id:string)=>library.thumbnail(projectKey,id).catch(()=>null);
    if(!cover)cover=(await thumbnail(coverId))?.image;
    const files=await Promise.all(manifest.levels.slice(0,12).map(async row=>[row.id,(await thumbnail(row.id))?.image] as const));
    const previews=Object.fromEntries(files.filter((entry):entry is readonly [string,string]=>Boolean(entry[1])));
    return {cover,previews};
  }
  const solutionKey=(source:HomeShareSource,scene:EditorProject)=>JSON.stringify([source.kind,source.key,source.level??scene.name]);
  async function shareSolution(bundle:{bytes:Buffer;manifest:ShareDraft['manifest']},source?:HomeShareSource){
    if(bundle.manifest.scope!=='level')return {bundle,hasSolution:false};
    const {design}=parseShare(bundle.bytes);
    if(design.format!=='sinking-star-project')return {bundle,hasSolution:false};
    const solution=source?await solutions.get(solutionKey(source,design),design):solutionFor(design);
    if(!solution)return {bundle,hasSolution:false};
    if(solution===solutionFor(design))return {bundle,hasSolution:true};
    return {bundle:encodeShare(attachSolution(design,solution),'level',editorVersion,bundle.manifest.levels),hasSolution:true};
  }
  async function storeDraft(host:ReturnType<ProjectWindows['homeOwner']>,input:{bytes:Buffer;manifest:ShareDraft['manifest']},source:WorldProject,selected?:string,images:Pick<ShareDraft,'cover'|'previews'|'fullImages'>={previews:{}},localSource?:HomeShareSource,target?:PublicationTarget){
    if(input.manifest.scope==='group')throw Error('这关依赖其他关卡。请选择可独立游玩的单关，或发布原来的完整工程。');
    if(target&&target.manifest.scope!==input.manifest.scope)throw Error('更新所选范围与原作品不同，请选择同类型的关卡或工程。');
    const {bundle,hasSolution}=await shareSolution(input,localSource);
    const summary={id:randomUUID(),manifest:bundle.manifest,size:bundle.bytes.length,...images,hasSolution,updateId:target?.id};
    if(!host.window.isDestroyed()){
      const id=hostId(host);
      if(!drafts.has(id))host.window.webContents.once('destroyed',()=>drafts.delete(id));
      drafts.set(id,{...summary,bytes:bundle.bytes,source,selected,localSource});
    }
    return summary;
  }
  const recent=()=>fs.readFile(lastProject,'utf8').then(text=>{
    const file=JSON.parse(text).file;
    return typeof file==='string'?library.movedPath(file):undefined;
  }).catch(()=>undefined);
  handle('list',async()=>library.list(await recent()));
  handle('catalog',async()=>library.directories(await recent()));
  handle('levels',async(_host,key)=>{
    const {document}=await library.inspect(key);
    if(document.format==='sinking-star-native-world'&&document.version===4&&await backgroundGame()){
      const index=await service().nativeIndex(await service().adaptNativeWorld(document));
      return index.levels.filter(id=>id!=='overworld').map(id=>({id,title:id}));
    }
    return library.levels(key);
  });
  handle('addDirectory',async host=>{const choice=await dialog.showOpenDialog(host.window,{title:windows.text('添加工程目录'),properties:['openDirectory']});if(choice.canceled)return false;await library.addRoot(choice.filePaths[0]);return true;});
  handle('open',(host,key,level)=>manageItem({kind:'project',key},()=>windows.openPath(host,library.file(key),level)));
  handle('revealItem',async(_host,key:string,source:ThumbnailSource)=>{
    if(source!=='project'&&source!=='library')throw Error('关卡来源无效');
    const file=source==='project'?library.file(key):await downloads.file(key);
    await fs.access(file);
    shell.showItemInFolder(file);
  });
  function closedFile(key:string){
    const file=library.file(key);
    if(windows.isOpen(file))throw Error('请先关闭该工程的编辑标签');
    return file;
  }
  handle('renameProject',(_host,key,title)=>manageItem({kind:'project',key},async()=>{closedFile(key);await library.rename(key,title);}));
  const managingItems=new Set<string>();
  async function manageItem<T>(item:LibraryItemRef,operation:()=>Promise<T>){
    const tag=item.kind+':'+item.key;
    if(managingItems.has(tag))throw Error('该条目正在处理，请稍候。');
    managingItems.add(tag);
    try{return await operation();}finally{managingItems.delete(tag);}
  }
  async function removeProject(key:string,onlyLevel=false){
    const file=closedFile(key),previous=await recent();
    await library.settings();
    const present=await fs.lstat(file).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
    if(present){
      if(!present.isFile()||present.isSymbolicLink())throw Error('工程文件已移动或替换，请先刷新列表');
      const document=await library.readFile(file);
      if(onlyLevel&&document.format!=='sinking-star-project')throw Error('关卡库只能批量删除单关文件。');
      await shell.trashItem(file);
    }
    if(previous&&directoriesOverlap(previous,file))await atomicWrite(lastProject,JSON.stringify({}));
    await library.forget(key);
  }
  handle('removeProject',(_host,key)=>manageItem({kind:'project',key},()=>removeProject(key)));
  handle('feedback',(_host,kind)=>{
    if(kind!=='bug'&&kind!=='idea')throw Error('请选择问题或建议');
    const url=new URL('https://github.com/chenyehuan1234/sinking-star-editor/issues/new');
    url.searchParams.set('title',kind==='bug'?'[问题] ':'[建议] ');
    url.searchParams.set('labels',kind==='bug'?'bug':'enhancement');
    return shell.openExternal(url.toString());
  });
  handle('importFile',async host=>{
    const choice=await dialog.showOpenDialog(host.window,{title:windows.text('导入关卡或社区分享包'),filters:[{name:windows.text('关卡与分享包'),extensions:['json','gz']}],properties:['openFile']});
    if(choice.canceled)return null;
    const file=choice.filePaths[0];
    if(file.toLowerCase().endsWith(shareExtension)){
      if((await fs.stat(file)).size>shareLimit)throw Error('分享包超过 5 MiB');
      return installShare(await fs.readFile(file));
    }
    await library.readFile(file);
    return (await library.inspect(await library.remember(file))).row;
  });
  handle('chooseAiLevel',async host=>{
    const choice=await dialog.showOpenDialog(host.window,{title:windows.text('选择 AI 关卡 JSON'),filters:[{name:'JSON',extensions:['json']}],properties:['openFile']});
    if(choice.canceled)return null;
    const file=await fs.open(choice.filePaths[0],'r');
    try {
      const info=await file.stat();
      if(!info.isFile())throw Error(windows.text('请选择 JSON 文件或粘贴关卡文本。'));
      const bytes=await file.readFile();
      try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
      catch{throw Error(windows.text('请选择 UTF-8 编码的 JSON 文件。'));}
    } finally {await file.close();}
  });
  handle('pasteAiLevel',async()=>{
    const text=await clipboard.readText();
    return text.trim()?text:null;
  });
  handle('importAiLevel',(_host,text:unknown)=>importAiLevel(text,async()=>await backgroundGame()?service():null,downloads,editorVersion));
  handle('importAiZip',async(host):Promise<AiZipImportResult|null>=>{
    const choice=await dialog.showOpenDialog(host.window,{title:windows.text('选择 AI 压缩包'),filters:[{name:'ZIP',extensions:['zip']}],properties:['openFile']});
    if(choice.canceled||!choice.filePaths[0])return null;
    const file=choice.filePaths[0],parsed=await loadAiZip(file);
    if('issues' in parsed)return parsed;
    if(!await backgroundGame())throw Error('请先连接 Steam 原游戏，以转换 AI 关卡。');
    const engine=service(),result=await buildAiZipWorld(file,parsed.levels,engine);
    if(result.issues)return {issues:result.issues};
    return {project:await saveImportedProject(engine,result.world)};
  });
  handle('openLevelFile',async host=>{
    const folder=path.join(service().workspace,'levels');
    const choice=await dialog.showOpenDialog(host.window,{title:windows.text('打开单关'),defaultPath:folder,filters:[{name:windows.text('沉星之序单关'),extensions:['json']}],properties:['openFile']});
    if(choice.canceled)return;
    const file=choice.filePaths[0],document=await library.readFile(file);
    if(document.format!=='sinking-star-project')throw Error('请选择可编辑的单关文件');
    return windows.openPath(host,file);
  });
  handle('openImported',(host,key)=>manageItem({kind:'project',key},()=>windows.openPath(host,library.file(key))));
  handle('thumbnail',(_host,key,level,source:ThumbnailSource='project',sceneOnly=false)=>source==='library'?downloads.thumbnail(key):library.thumbnail(key,level,sceneOnly===true));
  handle('thumbnailSave',(_host,key,level,image:SceneThumbnail,signature,source:ThumbnailSource='project')=>{
    if(source!=='library')return library.thumbnailSave(key,level,image,signature);
    imageBytes(image.image);
    return downloads.thumbnailSave(key,image,signature);
  });
  handle('preview',async(_host,key,id,source:ThumbnailSource='project')=>{
    if(!await backgroundGame())return null;
    const engine=service();
    if(source==='library'){
      const signature=await downloads.signature(key);
      const entry=shareImport(await downloads.bytes(key));
      const stage=entry.levels.find(scene=>scene.id===(id==='primary'?entry.primary:id));
      if(!stage)throw Error('关卡库中没有找到此关卡');
      return {level:await engine.preview(await engine.adaptProject(stage.project)),signature};
    }
    const {document,signature}=await library.inspect(key);
    let level;
    if(document.format==='sinking-star-project')level=await engine.preview(document);
    else if(document.format==='sinking-star-world'){
      const p=await engine.adaptWorld(document);
      level=id==='world'?await engine.worldPreview(p):await engine.preview(p.levels.find(s=>s.id===id)!.project);
    }else{
      const p=await engine.adaptNativeWorld(document);
      level=id==='world'?(await engine.nativeRegion({project:p,session:p.id,revision:0,cellId:'world',homePreview:true})).view:await engine.preview(nativeScene(p,id)!);
    }
    return {level,cameraKey:(document.format==='sinking-star-project'?'':document.id)+':'+id,signature};
  });
  handle('authorSignIn',(_host,input:CommunitySignIn)=>author.signIn(input));
  handle('authorRecovery',()=>author.recovery());
  handle('browse',(_host,route:string,refresh=false,localOnly=false)=>browse(route,refresh===true,localOnly===true));
  handle('request',async(_host,route,method,json)=>{
    if(route==='/api/account/session'&&(!method||method==='GET'))return {username:(await communityDeadline(communityTimeout,signal=>author.restore(signal)))?.username??null};
    if((route==='/api/account/logout'||route==='/api/v2/account/logout')&&method==='POST')return author.logout();
    if(typeof route==='string'&&route.startsWith('/api/v2/')){
      if(!apiV2Route.test(route))throw Error('社区请求无效');
      const payload=json===undefined?method==='POST'?'{}':undefined:JSON.stringify(json);
      const maxPayload=/^\/api\/v2\/works\/[a-f0-9]{32}\/notes$/.test(route)?40_960:16_384;
      if(payload&&Buffer.byteLength(payload)>maxPayload)throw Error('社区请求过大');
      if(route==='/api/v2/account/start'&&method==='POST'&&json&&typeof json==='object'&&'username' in json&&typeof json.username==='string'){
        const remembered=await author.resumeDevice(json.username);
        if(remembered)return remembered;
      }
      const res=await request(route,method,payload).catch(error=>{
        if(route==='/api/v2/account/session'&&error instanceof CommunityHttpError&&error.status===404)throw Error('社区接口不存在（404）');
        throw error;
      });
      const result=JSON.parse(res.bytes.toString());
      if(result.token){await author.rememberDevice(result);delete result.token;}
      const workMutation=route.match(/^\/api\/v2\/works\/([a-f0-9]{32})\/(status|like|feature)$/);
      if(method==='POST'&&workMutation)await invalidateWork(workMutation[1],workMutation[2]==='status');
      return result;
    }
    if(!route.startsWith('/api/works')||method&&method!=='GET'&&!/^\/api\/works\/[a-f0-9]{32}(?:\/report)?$/.test(route))throw Error('请使用专用社区操作入口');
    const reply=await request(route,method,json===undefined?undefined:JSON.stringify(json));
    if(method==='PATCH'||method==='DELETE')await invalidateWork(route.split('/')[3],method==='DELETE');
    return JSON.parse(reply.bytes.toString());
  });
  handle('image',async(_host,route:string,version?:string,refresh=false)=>{
    if(!/^\/api\/works\/[a-f0-9]{32}\/(?:cover|previews\/[\w.-]{1,100})(?:\?size=full)?$/.test(route)||version!==undefined&&(typeof version!=='string'||version.length>40))throw Error('无效的社区图片');
    const entry=await images.get(communityImageKey(route,version),async()=>{
      const res=await send(route,'GET',undefined,undefined,undefined,undefined,{limit:route.endsWith('?size=full')?fullImageLimit:coverLimit});
      return res.headers.get('content-type')==='image/webp'?res.bytes:null;
    },{refresh:refresh===true,canUseStale:offlineCacheAllowed});
    return entry.bytes?'data:image/webp;base64,'+entry.bytes.toString('base64'):null;
  });
  handle('saveImage',async(host,image:string,title='关卡预览')=>{
    const bytes=imageBytes(image,fullImageLimit);
    const name=typeof title==='string'?title.replace(/[^\p{L}\p{N} _.-]/gu,'_').slice(0,80):'关卡预览';
    const choice=await dialog.showSaveDialog(host.window,{title:windows.text('保存预览图片'),defaultPath:(name||'关卡预览')+'.webp',filters:[{name:windows.text('WebP 图片'),extensions:['webp']}]});
    if(choice.canceled||!choice.filePath)return false;
    await atomicWrite(choice.filePath,bytes);
    return true;
  });
  handle('download',async(host,id,level)=>{
    const work=await readCommunityWork(id);
    if(work.localSample)throw Error('此样本可在桌面首页打开');
    const source=community!.origin;
    if(level||work.manifest.scope!=='project'){
      const cached=(await downloads.list()).find(row=>row.work===id&&row.source===source&&row.level===level&&row.version===work.version);
      if(cached&&await downloads.bytes(cached.key).catch(()=>null))return {kind:'level',item:cached};
      return {kind:'level',item:await downloads.save(await loadCommunitySelection(work,level),work,source,level)};
    }
    const bytes=await loadCommunitySelection(work);
    const verified=parseShare(bytes);
    try{
      const {engine,copy}=await checkImportedShare(verified);
      return {kind:'project',project:await saveImportedProject(engine,copy)};
    }catch(error){
      const choice=await dialog.showSaveDialog(host.window,{title:windows.text('保存已校验的社区工程分享包'),
        defaultPath:path.join(app.getPath('downloads'),'SinkingStar-'+work.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)+shareExtension),
        filters:[{name:windows.text('沉星之序社区分享包'),extensions:['gz']}]});
      if(choice.canceled||!choice.filePath)throw error;
      const file=choice.filePath.toLowerCase().endsWith(shareExtension)?choice.filePath:choice.filePath.replace(/\.gz$/i,'')+shareExtension;
      if(file===choice.filePath)await atomicWrite(file,bytes);
      else await fs.writeFile(file,bytes,{flag:'wx'});
      return {kind:'archive',path:file,warning:(error as Error).message};
    }
  });
  handle('downloadSave',async(host,key)=>{
    const item=(await downloads.list()).find(row=>row.key===key);
    if(!item)throw Error('下载记录不存在');
    const choice=await dialog.showSaveDialog(host.window,{title:windows.text('另存关卡分享包'),defaultPath:item.name.replace(/[<>:"/\\|?*]/g,'_')+shareExtension,filters:[{name:windows.text('关卡分享包'),extensions:['gz']}]});
    if(choice.canceled||!choice.filePath)return null;
    const file=choice.filePath.toLowerCase().endsWith(shareExtension)?choice.filePath:choice.filePath.replace(/\.gz$/i,'')+shareExtension;
    await fs.writeFile(file,await downloads.bytes(key),{flag:'wx'});
    return file;
  });
  async function checkClosedLibraryItem(key:string){
    if((await downloads.removalPaths(key)).some(file=>windows.isOpen(file)))throw Error('请先关闭该关卡的编辑标签');
  }
  handle('renameLibraryItem',(_host,key,title)=>manageItem({kind:'library',key},async()=>{await checkClosedLibraryItem(key);await downloads.rename(key,title);}));
  async function removeLibraryItem(key:string){
    await checkClosedLibraryItem(key);
    await downloads.remove(key,file=>shell.trashItem(file));
  }
  handle('removeLibraryItem',(_host,key)=>manageItem({kind:'library',key},()=>removeLibraryItem(key)));
  handle('removeLevelItems',async(_host,items:LibraryItemRef[]):Promise<LibraryRemoveResult>=>{
    if(!Array.isArray(items)||!items.length||items.some(item=>!item||!['project','library'].includes(item.kind)||typeof item.key!=='string'||!/^[a-f0-9]{64}$/.test(item.key)))throw Error('请选择关卡库中的条目。');
    const result:LibraryRemoveResult={removed:[],failed:[]};
    for(const item of new Map(items.map(({kind,key})=>[kind+':'+key,{kind,key}] as const)).values()){
      try{
        await manageItem(item,()=>item.kind==='project'?removeProject(item.key,true):removeLibraryItem(item.key));
        result.removed.push(item);
      }catch(error){result.failed.push({...item,reason:error instanceof Error?error.message:String(error)});}
    }
    return result;
  });
  handle('libraryAddFile',async host=>{
    const choice=await dialog.showOpenDialog(host.window,{title:windows.text('添加到本机关卡库'),filters:[{name:windows.text('关卡文件'),extensions:['json','gz']}],properties:['openFile']});
    if(choice.canceled||!choice.filePaths[0])return null;
    return downloads.saveLocal(await fileForLibrary(choice.filePaths[0],editorVersion));
  });
  handle('libraryAddLevels',async(_host,key:string,ids:string[]):Promise<LibraryAddResult>=>{
    if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'))throw Error('请勾选要加入关卡库的小关');
    const {document}=await library.inspect(key),result:LibraryAddResult={saved:0,failed:[]};
    if(document.format==='sinking-star-project'){
      if(ids.some(id=>id!==document.name))throw Error('所选关卡已变化，请重新展开工程');
      const {bundle}=await shareSolution(encodeShare(document,'level',editorVersion),{kind:'project',key});
      await downloads.saveLocal(bundle.bytes);
      return {saved:1,failed:[]};
    }
    const world=await worldForShare(document);
    const engine=service();
    const titles=new Map(designLevels(world).map(level=>[level.id,level.title]));
    for(const id of new Set(ids)){
      const title=titles.get(id)??id;
      try{
        if(!titles.has(id))throw Error('关卡已移动或删除，请刷新工程列表');
        const {bundle}=await shareSolution(await engine.prepareShare(world,id,editorVersion),{kind:'project',key,level:id});
        await downloads.saveLocal(bundle.bytes,title);
        result.saved++;
      }catch(error){result.failed.push({id,title,reason:error instanceof Error?error.message:String(error)});}
    }
    return result;
  });
  handle('openLibraryItem',(host,key)=>manageItem({kind:'library',key},async()=>{
    const editable=await downloads.editableFile(key);
    if(editable){await windows.openPath(host,editable,undefined,true);return;}
    const bytes=await downloads.bytes(key),{manifest,design}=parseShare(bytes);
    if(design.format==='sinking-star-project'){
      windows.openLevelDraft(host,{...design,title:(await downloads.item(key)).name||manifest.levels[0].title});
      return;
    }
    const project=await installShare(bytes);
    await windows.openPath(host,library.file(project.key));
  }));
  handle('libraryPlay',async(host,key:string)=>{
    const {manifest,design}=parseShare(await downloads.bytes(key));
    if(manifest.scope==='project'||design.format==='sinking-star-native-world')throw Error('请选择库中的单关或关卡组');
    const primary=manifest.levels.find(level=>level.id===manifest.primaryId)??manifest.levels.find(level=>level.title===manifest.title)??manifest.levels[0];
    if(!primary)throw Error('关卡库记录缺少主关卡');
    if(!await backgroundGame())throw Error('请先连接 Steam 原游戏再试玩');
    const snapshot=design.format==='sinking-star-project'?singleWorld(design,primary.title,primary.id):design;
    retargetDesignId(snapshot,snapshot.id,key.slice(0,12));
    return launchHomePlay(host,engine=>engine.adaptWorld(snapshot).then(world=>engine.runLaunch(world,{mode:'world',levelIds:[]},undefined,primary.id)));
  });
  function launchHomePlay(host:ReturnType<ProjectWindows['homeOwner']>,launch:(engine:EditorService)=>Promise<string>){
    const engine=service();
    return engine.exclusive(async()=>{
      const original=engine.onPlaytestProgress;
      engine.onPlaytestProgress=(message,progress)=>{
        if(!host.window.isDestroyed())host.window.webContents.send('home:libraryPlayProgress',message,progress);
      };
      try{return await launch(engine);}
      finally{engine.onPlaytestProgress=original;}
    });
  }
  function playDesign(engine:EditorService,design:ShareDesign,level?:string,primary?:string,title?:string){
    const choice={temporary:true};
    if(design.format==='sinking-star-native-world'){
      const run:RunRequest=level?{mode:'single',levelIds:[level]}:{mode:'world',levelIds:[],start:'fresh'};
      return engine.adaptNativeWorld(design).then(world=>engine.nativeRunLaunch(world,run,choice));
    }
    const world=design.format==='sinking-star-project'?singleWorld(design,title,primary):design;
    return engine.adaptWorld(world).then(adapted=>engine.runLaunch(adapted,{mode:'world',levelIds:[],start:'fresh'},choice,primary));
  }
  async function solutionScene(source:HomeSolutionSource):Promise<EditorProject>{
    if(!source||!['project','library','community'].includes(source.kind))throw Error('解法来源无效。');
    if(source.kind==='project'){
      const {document}=await library.inspect(source.key);
      const level=source.level;
      if(document.format==='sinking-star-project'&&(!level||level===document.name))return document;
      if(document.format==='sinking-star-world'){
        const match=document.levels.find(row=>row.id===level)?.project;
        if(match)return match;
      }
      if(document.format==='sinking-star-native-world'&&level&&level!=='overworld'){
        const match=nativeScene(document,level);if(match)return match;
      }
      throw Error('请选择一个小关。');
    }
    let bytes:Buffer;
    if(source.kind==='community'){
      if(!/^[a-f0-9]{32}$/.test(source.id)||!/^[a-f0-9]{64}$/.test(source.content))throw Error('解法来源无效。');
      const work=await readCommunityWork(source.id);
      if(work.manifest.sha256!==source.content)throw Error('作品内容已更新，请刷新后重试');
      bytes=await loadCommunitySelection(work,source.level);
    }else bytes=await downloads.bytes(source.key);
    const {manifest,design}=parseShare(bytes),level=source.level??manifest.primaryId??manifest.levels[0]?.id;
    const scene=level&&previewScene(design,manifest,level);
    if(!scene)throw Error('请选择一个小关。');
    return scene;
  }
  handle('recordSolution',async(host,source:HomeShareSource)=>{
    if(!source||!['project','library'].includes(source.kind))throw Error('解法来源无效。');
    if(!await backgroundGame())throw Error('请先连接 Steam 原游戏再试玩');
    const original=await solutionScene(source);
    type Completion={ok:true;steps:number}|{ok:false;error:unknown};
    let complete!:(result:Completion)=>void;
    const recording=new Promise<Completion>(resolve=>{complete=resolve;});
    const progress=(message:string)=>{
      if(!host.window.isDestroyed())host.window.webContents.send('home:libraryPlayProgress',message);
    };
    await launchHomePlay(host,async engine=>{
      const project=await engine.adaptProject(original),view=await engine.preview(project);
      const world=singleWorld(project);
      return engine.runLaunch(world,{mode:'single',levelIds:[project.name]},{temporary:true},undefined,session=>{
        const finish=solutions.observe({...session,levelKey:solutionKey(source,original),project:original,view,codec:engine.codec!},()=>{
          progress('已记录通关，正在关闭本次试玩…');
          void session.requestExit().then(closed=>{if(!closed)progress('已记录通关，请关闭本次试玩窗口。');});
        });
        return async normalExit=>{
          try{complete({ok:true,steps:(await finish(normalExit)).steps.length});}
          catch(error){complete({ok:false,error});}
        };
      });
    });
    progress('正在录制解法。通关后自动保存并退出游戏。');
    const result=await recording;
    if(!result.ok)throw result.error;
    return windows.text('已保存解法 · {0} 步',result.steps);
  });
  handle('watchSolution',async(_host,source:HomeSolutionSource)=>{
    const scene=await solutionScene(source);
    const solution=source.kind==='community'?solutionFor(scene):await solutions.get(solutionKey(source,scene),scene);
    if(!solution)throw Error('此关卡的当前版本没有可观看的解法。');
    if(!await backgroundGame())throw Error('连接 Steam 游戏后可查看实时 3D');
    const engine=service(),level=await engine.preview(await engine.adaptProject(scene));
    const known=new Set(level.entities.map(entity=>entity.id));
    if(solution.steps.some(step=>step.actor!==undefined&&!known.has(step.actor)||step.changes.some(change=>!known.has(change.id))))
      throw Error('关卡物件已变化，无法应用这份解法。');
    return {level,solution};
  });
  handle('launchSolution',async(host,source:HomeShareSource)=>{
    if(!source||!['project','library'].includes(source.kind))throw Error('解法来源无效。');
    const scene=await solutionScene(source);
    const history=await solutions.nativeHistory(solutionKey(source,scene),scene);
    if(!history)throw Error('这份解法只有编辑器预览数据。重新录制后即可在游戏里观看。');
    if(!await backgroundGame())throw Error('请先连接 Steam 原游戏再试玩');
    return launchHomePlay(host,async engine=>{
      const project=await engine.adaptProject(scene);
      if(project.sourceHash!==scene.sourceHash)throw Error('录制所用游戏数据已变化，请重新录制解法。');
      return engine.runSolutionPlayback(project,history,{
        step:windows.text(nativeReplayLabels.step),
        instructions:windows.text(nativeReplayLabels.instructions),
      });
    });
  });
  handle('temporaryPlay',async(host,source:HomePlaySource)=>{
    if(!source||!['project','community'].includes(source.kind))throw Error('试玩来源无效');
    if(!await backgroundGame())throw Error('请先连接 Steam 原游戏再试玩');
    return launchHomePlay(host,async engine=>{
      await engine.assertStopped();
      if(source.kind==='project'){
        const {document}=await library.inspect(source.key);
        if(document.format!=='sinking-star-world'||!source.level){
          return playDesign(engine,document,source.level,document.format==='sinking-star-project'?document.name:undefined);
        }
        const world=await engine.adaptWorld(document);
        const {design,manifest}=parseShare((await engine.prepareShare(world,source.level,editorVersion)).bytes);
        return playDesign(engine,design,undefined,manifest.primaryId??manifest.levels[0].id,manifest.levels[0].title);
      }
      if(!host.window.isDestroyed())host.window.webContents.send('home:libraryPlayProgress','正在读取社区作品…');
      const item=await readCommunityWork(source.id);
      const {design,manifest}=parseShare(await loadCommunitySelection(item,source.level));
      const selected=(source.level||manifest.scope!=='project')?manifest.primaryId??manifest.levels[0].id:undefined;
      return playDesign(engine,design,undefined,selected,manifest.levels[0]?.title);
    });
  });
  const hostId=(host:ReturnType<ProjectWindows['homeOwner']>)=>host.window.webContents.id;
  function shareDraft(host:ReturnType<ProjectWindows['homeOwner']>,id?:string){
    const draft=drafts.get(hostId(host));
    if(!draft)throw Error('请先准备分享包');
    if(id!==undefined&&id!==draft.id)throw Error('发布草稿已切换，请重新确认要发布的作品。');
    return draft;
  }
  async function ownedPublication(id:string):Promise<PublicationTarget>{
    if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))throw Error('作品标识无效');
    return communityDeadline(communityTimeout,async signal=>{
      const account=await author.restore(signal);
      if(!account)throw Error('请登录后查看自己的作品');
      const work=await readCommunityWork(id,signal);
      if(work.id!==id||!work.owner)throw Error('只有作者可以更新作品。');
      return work;
    });
  }
  async function buildShareDraft(host:ReturnType<ProjectWindows['homeOwner']>,choice:HomeShareSource,target?:PublicationTarget){
    if(target){
      const file=choice.kind==='project'?library.file(choice.key):await downloads.file(choice.key);
      if(windows.hasUnsavedChanges(file))throw Error('原关卡有未保存的修改。请先保存，再更新作品。');
    }
    if(choice.kind==='project'){
      const {document,row}=await library.inspect(choice.key);
      if(document.format==='sinking-star-project'){
        if(choice.level&&choice.level!==document.name)throw Error('关卡已变化，请刷新工程列表。');
        const bundle=encodeShare(document,'level',editorVersion);
        return storeDraft(host,bundle,singleWorld(document),document.name,await projectImages(choice.key,bundle.manifest,row.cover),choice,target);
      }
      const source=await worldForShare(document);
      const bundle=await service().prepareShare(source,choice.level,editorVersion);
      return storeDraft(host,bundle,source,choice.level,await projectImages(choice.key,bundle.manifest,choice.level??row.cover),choice,target);
    }
    if(choice.kind!=='library')throw Error('作品来源无效。');
    const bytes=await downloads.bytes(choice.key);
    const {manifest,design}=parseShare(bytes);
    const item=await downloads.item(choice.key);
    if(choice.level&&!manifest.levels.some(row=>row.id===choice.level))throw Error('关卡已变化，请刷新关卡库。');
    const bundle=design.format==='sinking-star-project'?encodeShare({...design,title:item.name},'level',editorVersion):choice.level&&manifest.scope!=='level'?shareLevel(design,manifest,choice.level):{bytes,manifest};
    const selected=bundle.manifest.primaryId??bundle.manifest.levels[0].id;
    const selectedDesign=bundle.bytes!==bytes&&bundle.manifest.scope==='level'?parseShare(bundle.bytes).design:design;
    const source=selectedDesign.format==='sinking-star-project'?singleWorld(selectedDesign,bundle.manifest.levels[0].title,selected):
      selectedDesign.format==='sinking-star-world'?selectedDesign:await worldForShare(selectedDesign);
    const thumbnail=(!choice.level||choice.level===(manifest.primaryId??manifest.levels[0].id))?await downloads.thumbnail(choice.key):null;
    return storeDraft(host,bundle,source,selected,{cover:thumbnail?.image,previews:{}},choice,target);
  }
  handle('prepareShareFrom',async(host,choice:HomeShareSource,id?:string)=>buildShareDraft(host,choice,id===undefined?undefined:await ownedPublication(id)));
  async function publicationDesign(choice:HomeShareSource){
    if(choice.kind==='project'){
      const {document}=await library.inspect(choice.key);
      if(!choice.level||document.format==='sinking-star-project')return document;
      return document.format==='sinking-star-world'?document.levels.find(row=>row.id===choice.level)?.project:nativeScene(document,choice.level);
    }
    const {manifest,design}=parseShare(await downloads.bytes(choice.key));
    return choice.level&&manifest.scope!=='level'?previewScene(design,manifest,choice.level):design;
  }
  async function legacyPublicationSource(target:PublicationTarget,catalog:Awaited<ReturnType<HomeLibrary['directories']>>){
    const {design}=parseShare(await loadCommunityDesign(target.id,target.manifest.sha256));
    const identity=publicationIdentity(design),candidates:HomeShareSource[]=[];
    if(design.format==='sinking-star-project'){
      const ids=new Set([design.name,target.manifest.primaryId??target.manifest.levels[0]?.id]);
      for(const row of catalog.projects){
        if(row.missing)continue;
        for(const level of catalog.directories[row.key]?.levels??[]){
          if(ids.has(level.id))candidates.push({kind:'project',key:row.key,level:row.singleLevel?undefined:level.id});
        }
      }
      for(const item of await downloads.list()){
        if(item.origin!=='local')continue;
        for(const level of item.manifest.levels){
          if(ids.has(level.id))candidates.push({kind:'library',key:item.key,level:item.manifest.scope==='level'?undefined:level.id});
        }
      }
    }else{
      for(const row of catalog.projects)if(!row.missing&&!row.singleLevel)candidates.push({kind:'project',key:row.key});
    }
    let match:HomeShareSource|undefined;
    for(const candidate of candidates){
      const local=await publicationDesign(candidate).catch(()=>undefined);
      if(!local||publicationIdentity(local)!==identity)continue;
      if(match)return;
      match=candidate;
    }
    return match;
  }
  handle('preparePublishedUpdate',async(host,id:string)=>{
    const target=await ownedPublication(id);
    const catalog=await library.directories(await recent());
    const link=await publicationSources.read(id);
    if(link){
      const local=await publicationDesign(link.source).catch(()=>undefined);
      if(local&&publicationIdentity(local)===link.identity)return buildShareDraft(host,link.source,target);
    }
    const match=await legacyPublicationSource(target,catalog);
    return match?buildShareDraft(host,match,target):null;
  });
  handle('shareDraft',host=>{const draft=drafts.get(hostId(host));if(!draft)return null;const {id,manifest,size,cover,previews,fullImages,hasSolution,updateId}=draft;return {id,manifest,size,cover,previews,fullImages,hasSolution,updateId};});
  handle('shareClear',(host,id?:string)=>{const key=hostId(host);if(id===undefined||drafts.get(key)?.id===id)drafts.delete(key);});
  handle('publishedThumbnail',async(_host,id:string,content:string,level:string,image?:string)=>{
    if(!/^[a-f0-9]{32}$/.test(id)||!/^[a-f0-9]{64}$/.test(content)||!/^[-\w.]{1,100}$/.test(level))throw Error('预览来源无效');
    const key=JSON.stringify(['generated',id,content,level]);
    if(image!==undefined){await images.store(key,imageBytes(image));return null;}
    const bytes=await images.peek(key);
    return bytes?'data:image/webp;base64,'+bytes.toString('base64'):null;
  });
  let thumbnailDesign:{key:string;data:ReturnType<typeof parseShare>}|undefined;
  async function fullPreviewScene(id:string,version:string,content:string,level:string){
    const key=id+':'+content;
    if(thumbnailDesign?.key!==key)thumbnailDesign={key,data:parseShare(await loadCommunityDesign(id,content,version,true))};
    const {design,manifest}=thumbnailDesign.data;
    const scene=previewScene(design,manifest,level);
    if(!scene)throw Error('找不到要预览的关卡');
    return scene;
  }
  async function onlinePreviewScene(id:string,version:string,content:string,level:string){
    if(thumbnailDesign?.key===id+':'+content)return fullPreviewScene(id,version,content,level);
    const key=JSON.stringify([id,content,level]);
    try{
      const entry=await sceneDesigns.get(key,async()=>{
        const query=new URLSearchParams({version,level,preview:'1'});
        const reply=await request('/api/works/'+id+'/download?'+query,'GET',undefined,undefined,undefined,{limit:scenePreviewLimit});
        if(reply.headers.get('x-design-sha256')!==digest(reply.bytes))throw Error('关卡预览文件校验失败');
        if(reply.headers.get('x-sstar-scene-preview')!=='1')throw new CommunityResponseTooLarge('社区未返回单关预览');
        if(reply.headers.get('x-sstar-work-content')!==content)throw Error('作品已更新，请刷新后再试');
        const {manifest,design}=parseShare(reply.bytes);
        if(manifest.scope!=='level'||design.format!=='sinking-star-project')throw Error('预览文件不是单关');
        return reply.bytes;
      },{canUseStale:offlineCacheAllowed});
      if(!entry.bytes)throw Error('没有可用的关卡预览');
      const {design}=parseShare(entry.bytes);
      if(design.format!=='sinking-star-project')throw Error('预览文件不是单关');
      return design;
    }catch(error){
      if(!canExtractLocally(error)&&!(error instanceof CommunityHttpError&&error.status===404))throw error;
      return fullPreviewScene(id,version,content,level);
    }
  }
  handle('publishedPreview',async(_host,id:string,version:string,level:string,content?:string,source:CommunityPreviewSource='scene')=>{
    if(!/^[a-f0-9]{32}$/.test(id)||typeof version!=='string'||version.length>40||typeof level!=='string'||!/^[-\w.]{1,100}$/.test(level)||
      content!==undefined&&!/^[a-f0-9]{64}$/.test(content)||!['scene','standalone','stage','local'].includes(source))throw Error('预览来源无效');
    if(!await backgroundGame())throw Error('连接 Steam 游戏后可查看实时 3D');
    const engine=service();
    const local=(await downloads.list()).filter(item=>item.work===id&&item.version===version&&item.source===community?.origin&&item.manifest.levels.some(row=>row.id===level));
    for(const item of local){
      const bytes=await downloads.bytes(item.key).catch(()=>null);
      if(!bytes)continue;
      const {design,manifest}=parseShare(bytes),scene=previewScene(design,manifest,level);
      if(scene)return engine.preview(await engine.adaptProject(scene));
    }
    if(!content){
      const work=await readCommunityWork(id);
      if(work.version!==version)throw Error('作品已更新，请刷新后再试');
      content=work.manifest.sha256;
    }
    const scene=await (source==='scene'||source==='stage'?onlinePreviewScene(id,version,content,level):fullPreviewScene(id,version,content,level));
    return engine.preview(await engine.adaptProject(scene));
  });
  handle('thumbnailSource',async(_host,id:string,version:string,content:string,level:string)=>{
    if(!/^[a-f0-9]{32}$/.test(id)||!/^[a-f0-9]{64}$/.test(content)||!/^[-\w.]{1,100}$/.test(level)||typeof version!=='string'||version.length>40)throw Error('缩略图来源无效');
    if(!await backgroundGame())throw Error('请先连接 Steam 原游戏');
    const scene=await onlinePreviewScene(id,version,content,level);
    const engine=service();
    return engine.preview(await engine.adaptProject(scene));
  });
  handle('sharePreview',async(host,level:string,id?:string)=>{
    const draft=shareDraft(host,id);
    if(!await backgroundGame())throw Error('请先连接 Steam 原游戏，再生成场景预览。');
    const engine=service();
    if(level==='world'){
      const selected=draft.source.levels.find(row=>row.id===draft.selected);
      return selected?engine.preview(await engine.adaptProject(selected.project)):engine.worldPreview(draft.source);
    }
    if(!draft.manifest.levels.some(row=>row.id===level))throw Error('该关卡不在分享范围');
    const scene=draft.source.levels.find(row=>row.id===level);
    if(!scene)throw Error('该关卡不在工程中');
    return engine.preview(await engine.adaptProject(scene.project));
  });
  function readImage(image:string|CommunityImage){
    return {thumbnail:imageBytes(typeof image==='string'?image:image.thumbnail),full:typeof image!=='string'&&image.full?imageBytes(image.full,fullImageLimit):undefined};
  }
  async function uploadImage(route:string,image:string|CommunityImage,fullPreview:boolean,signal?:AbortSignal,version?:string){
    const {thumbnail,full}=readImage(image);
    const query=new URLSearchParams();
    if(version)query.set('version',version);
    const endpoint=()=>query.size?route+'?'+query:route;
    if(!full||!fullPreview)return request(endpoint(),'POST',thumbnail,'image/webp',undefined,{limit:64*1024,signal});
    query.set('size','full');
    const size=Buffer.alloc(4);size.writeUInt32BE(thumbnail.length);
    return request(endpoint(),'POST',Buffer.concat([size,thumbnail,full]),'application/octet-stream',undefined,{limit:64*1024,signal});
  }
  handle('shareImage',(host,level:string,image:string|CommunityImage,id?:string)=>{
    const draft=shareDraft(host,id);
    readImage(image);
    const thumbnail=typeof image==='string'?image:image.thumbnail;
    if(level==='world')draft.cover=thumbnail;
    else if(draft.manifest.levels.some(row=>row.id===level))draft.previews[level]=thumbnail;
    else throw Error('关卡不在分享范围');
    const full=typeof image==='string'?undefined:image.full;
    if(full)(draft.fullImages??={})[level]=full;
    else if(draft.fullImages)delete draft.fullImages[level];
  });
  handle('replaceImage',async(_host,id:string,level:string,image:string|CommunityImage,version?:string,fullPreview=false)=>{
    const ending=level==='world'?'cover':'previews/'+level;
    const route='/api/works/'+id+'/'+ending;
    await uploadImage(route,image,fullPreview===true,undefined,version);
    await images.invalidate(communityImageKey(route,version));
    await images.invalidate(communityImageKey(route+'?size=full',version));
    await invalidateWork(id);
  });
  handle('shareSave',async(host,id?:string)=>{
    const draft=shareDraft(host,id);
    const title=draft.manifest.levels.length===1?draft.manifest.levels[0].title:draft.manifest.title;
    const choice=await dialog.showSaveDialog(host.window,{title:windows.text('保存社区分享包'),defaultPath:title.replace(/[<>:"/\\|?*]/g,'_')+shareExtension,filters:[{name:windows.text('沉星之序社区分享包'),extensions:['gz']}]});
    if(choice.canceled||!choice.filePath)return null;
    const file=choice.filePath.toLowerCase().endsWith(shareExtension)?choice.filePath:choice.filePath.replace(/\.gz$/i,'')+shareExtension;
    await fs.writeFile(file,draft.bytes,{flag:'wx'});
    return file;
  });
  handle('publish',async(host,input)=>{
    const draft=shareDraft(host,input.draftId);
    const {title,description,version,id,images,tags}=input;
    if(draft.updateId!==id)throw Error('发布草稿的目标作品已变化，请重新打开更新。');
    const route=id?'/api/works/'+id:'/api/works';
    const metadata=JSON.stringify({title,description,version,tags});
    if(Buffer.byteLength(metadata)>4096)throw Error('作品说明过长');
    let work:(SharedWork&{warning?:string})|undefined;
    try{
      const result=await request(route,id?'PATCH':'POST',draft.bytes,'application/gzip',Buffer.from(metadata).toString('base64'),{limit:64*1024});
      work=JSON.parse(result.bytes.toString()) as SharedWork;
      if(images){
        const workId=work.id;
        const upload=(suffix:string,level:string,thumbnail:string)=>uploadImage(`/api/works/${workId}/${suffix}`,{thumbnail,full:draft.fullImages?.[level]},work?.fullImagePreview===true,undefined,version);
        if(draft.cover&&input.cover!==false)await upload('cover','world',draft.cover);
        const selection=Array.isArray(input.previews)?new Set<string>(input.previews):null;
        const selected=draft.manifest.levels.filter(level=>draft.previews[level.id]&&(!selection||selection.has(level.id)));
        for(let start=0;start<selected.length;start+=4){
          const results=await Promise.allSettled(selected.slice(start,start+4).map(level=>upload('previews/'+level.id,level.id,draft.previews[level.id])));
          const failure=results.find(result=>result.status==='rejected');
          if(failure)throw failure.reason;
        }
      }
    }catch(error){
      if(!work){
        if(error instanceof CommunityConnectionError)throw new CommunityConnectionError(error.message+' 重新发布前，请先刷新「我的发布」确认作品状态。',{cause:error});
        throw error;
      }
      work.warning=error instanceof CommunityConnectionError
        ?'作品已上架，部分预览图因网络问题未上传。连接 VPN 后可在详情中补传。'
        :'作品已上架，部分预览图未上传，可在作品详情中补传。';
    }
    if(!work)throw Error('社区未确认发布结果');
    if(draft.localSource){
      const {design}=parseShare(draft.bytes);
      await publicationSources.remember(work.id,draft.localSource,publicationIdentity(design)).catch(()=>{
        work!.warning??='作品已上架，但本机未能记住来源。';
      });
    }
    await invalidateWork(work.id);
    if(drafts.get(hostId(host))===draft)drafts.delete(hostId(host));
    return work;
  });
  function editor(event:Electron.IpcMainInvokeEvent){
    const tab=windows.editor(event.sender);
    if(!tab||event.senderFrame!==event.sender.mainFrame)throw Error('无效的编辑器来源');
    return tab;
  }
  ipcMain.handle('home:downloads',event=>{
    if(windows.editor(event.sender))editor(event);else windows.homeOwner(event);
    return downloads.list();
  });
  ipcMain.handle('home:libraryAddScene',async(event,project:WorldProject,level:string)=>{
    editor(event);
    if(!project.levels.some(row=>row.id===level))throw Error('请先打开要收藏的小关');
    const {bytes}=await service().prepareShare(project,level,editorVersion);
    return downloads.saveLocal(bytes,project.levels.find(row=>row.id===level)!.title);
  });
  ipcMain.handle('home:standaloneLevels',async event=>{
    editor(event);
    const {projects,directories}=await library.directories(await recent());
    return projects.filter(row=>row.singleLevel&&!row.missing).map(row=>({
      choice:{kind:'standalone',key:row.key},title:row.name,levels:directories[row.key].levels,primary:row.cover,
    }));
  });
  ipcMain.handle('home:importPick',async event=>{
    const tab=editor(event);
    const choice=await dialog.showOpenDialog(tab.owner.window,{title:windows.text('导入单关或关卡组'),filters:[{name:windows.text('关卡文件'),extensions:['json','gz']}],properties:['openFile']});
    if(choice.canceled||!choice.filePaths[0])return null;
    const file=choice.filePaths[0],source=await fileImport(file),key=randomUUID();
    if(!picked.has(event.sender.id))event.sender.once('destroyed',()=>picked.delete(event.sender.id));
    picked.set(event.sender.id,{key,file});
    return {choice:{kind:'file',key},title:source.title,levels:source.directory,primary:source.primary};
  });
  ipcMain.handle('home:importInto',async(event,project:WorldProject,choice:LevelImportChoice,folder?:string)=>{
    editor(event);
    const current=picked.get(event.sender.id);
    let payload:ImportDesign;
    if(choice.kind==='download'){
      const item=(await downloads.list()).find(row=>row.key===choice.key);
      if(!item)throw Error('下载记录不存在，请重新下载');
      payload=shareImport(await downloads.bytes(item.key),item.level);
      if(item.manifest.scope==='level'){
        payload.title=item.name;
        payload.levels[0]={...payload.levels[0],title:item.name};
        payload.directory[0]={...payload.directory[0],title:item.name};
      }
    }else if(choice.kind==='standalone')payload=await fileImport(library.file(choice.key));
    else if(choice.kind==='file'&&current?.key===choice.key)payload=await fileImport(current.file);
    else throw Error('请重新选择要导入的关卡');
    return appendImportedLevels(service(),project,payload,folder);
  });
  ipcMain.handle('home:startScene',event=>{
    const tab=editor(event),scene=tab.startScene;
    tab.startScene=undefined;
    return {scene,singleLevel:tab.singleLevel===true};
  });
  ipcMain.handle('home:useCover',async(event,image)=>{
    const tab=editor(event);if(!tab.file)throw Error('请先保存工程，再设为首页封面');
    if(tab.libraryFile===tab.file){
      const key=path.basename(tab.file,'.sstar.json');
      imageBytes(image,coverLimit);
      await downloads.thumbnailSave(key,{image},await downloads.signature(key));return;
    }
    const key=await library.rememberOpened(tab.file),{row}=await library.inspect(key);
    await library.thumbnailSave(key,row.cover,{image});
  });
  ipcMain.handle('home:prepare',async(event,project:WorldProject,level?:string,image?:string|CommunityImage)=>{
    const tab=editor(event),host=tab.owner;
    if(image)readImage(image);
    const cover=typeof image==='string'?image:image?.thumbnail;
    const bundle=await service().prepareShare(project,level,editorVersion);
    let images:Pick<ShareDraft,'cover'|'previews'|'fullImages'>={cover,previews:{}};
    let replaySource:HomeShareSource|undefined;
    if(tab.file){
      if(tab.libraryFile===tab.file){
        const key=path.basename(tab.file,'.sstar.json');
        replaySource={kind:'library',key};
        if(!cover)images.cover=(await downloads.thumbnail(key))?.image;
      }else{
        const key=await library.rememberOpened(tab.file);
        const row=(await library.inspect(key)).row;
        images=await projectImages(key,bundle.manifest,level??row.cover,cover);
        replaySource={kind:'project',key,level:row.singleLevel?undefined:level};
      }
    }
    if(typeof image==='object'&&image.full)images.fullImages={world:image.full};
    const summary=await storeDraft(host,bundle,project,level,images,replaySource);
    if(host.window.isDestroyed())return summary;
    windows.showHome(host);
    host.window.webContents.send('home:shareDraft');
    return summary;
  });
}
