import {nativeRegions} from '../core/native-regions';
import {nativeWorkbench,nativeDocument} from '../native-project';
import {projectFileText} from './project-file-text';
import {shareExpandedLimit} from '../share-types';
import {exportDocument} from '../core/export-scope';
import {exportFormats,type ExportRequest} from '../export-types';
import {StorageManager} from './storage';
import {TestProfiles} from './test-profiles';
import {validateNativeWorld} from '../core/native-world';
import type {NativeWorldProject} from '../v08-types';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import{Updates}from'./updates';
import {ReleaseHistory} from './release-history';
import {releaseHistoryLink} from '../release-history';
import {assertPlaytestCommand} from '../playtest-policy';
import{QuickSlotStore}from'./quick-slot-store';
import{discoverInstallations,inspectInstallation}from'./game-installation';
import{DesignStore}from'./design-store';import{validateBundle}from'../core/regions';
import {AsyncLocalStorage} from 'node:async_hooks';
import {ProjectWindows,type ProjectTab} from './project-windows';
import { app, BrowserWindow, ipcMain, dialog, shell, Menu } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { EditorService, atomicWrite } from './service';
import { validateProject } from '../core/project';
import type { Catalog,EditorProject,WorldProject } from '../shared';
import {upgradeProject,upgradeWorld} from '../core/migrate';
import {HomeLibrary,homeTitle,titleFromFilename} from './home-library';
import {registerHome} from './home-bridge';
import {digest,singleWorld} from '../core/share';
import {defaultEditorLanguage,isEditorLanguage,translate} from '../language';
import {clearWorkspaceMoveMarker,defaultWorkspace,moveWorkspace,planWorkspaceMove,workspacePaths,type WorkspaceMove} from './workspace-migration';
import {savedGamesDirectory} from './save-isolation';

app.setName('沉星之序关卡编辑器');
// Separate local QA profile keeps running user sessions and preferences untouched.
if(process.env.SINKING_STAR_USER_DATA)app.setPath('userData',path.resolve(process.env.SINKING_STAR_USER_DATA));
const lock=app.requestSingleInstanceLock();if(!lock)app.quit();
let projectWindows:ProjectWindows;
if(lock)app.whenReady().then(async()=>{
  Menu.setApplicationMenu(null);
  const installRoot=app.isPackaged?path.dirname(app.getPath('exe')):path.resolve(__dirname,'../..');
  const legacyWorkspace=app.isPackaged?path.join(app.getPath('documents'),'SinkingStarEditor','workspace'):undefined;
  const config=path.join(app.getPath('userData'),'game-path.json');
  type Preferences={gamePath?:string;workspace?:string;workspaceMove?:WorkspaceMove;workspaceOrigins?:string[]};
  let preferences:Preferences={};try{preferences=JSON.parse(await fs.readFile(config,'utf8'));}catch{}
  const languageFile=path.join(app.getPath('userData'),'editor-language.json');
  const storedLanguage:unknown=await fs.readFile(languageFile,'utf8').then(s=>JSON.parse(s)).catch(()=>undefined);
  const language=isEditorLanguage(storedLanguage)?storedLanguage:defaultEditorLanguage;
  const workspaceOverride=process.env.SINKING_STAR_WORKSPACE;
  const persistPreferences=()=>atomicWrite(config,JSON.stringify(preferences));
  const protectedRoots=async(game?:string)=>{
    const saves=process.platform==='win32'?await savedGamesDirectory():path.join(app.getPath('home'),'Saved Games');
    const roots=[app.getPath('exe'),app.getPath('userData'),saves,path.join(installRoot,'resources'),path.join(installRoot,'locales'),...(app.isPackaged?[]:[path.join(installRoot,'.git'),path.join(installRoot,'src')]),...(game?[game]:[])];
    return Promise.all(roots.map(root=>fs.realpath(root).catch(()=>path.resolve(root))));
  };
  const safeSelection=(chosen:string)=>{
    const common=['home','documents','desktop','downloads','appData'] as const;
    if(common.some(name=>!path.relative(app.getPath(name),chosen)))throw Error('请选择专用的工作区文件夹。');
  };
  if(!workspaceOverride&&preferences.workspaceMove){
    const move=preferences.workspaceMove;
    const title=translate(language,'正在迁移工作区');
    const progress=new BrowserWindow({width:460,height:180,center:true,resizable:false,closable:false,title,autoHideMenuBar:true,backgroundColor:'#182226',webPreferences:{sandbox:true}});
    const escaped=title.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]!));
    void progress.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(`<body style="background:#182226;color:#edf2f1;font:16px system-ui;padding:22px"><h3>${escaped}</h3><progress style="width:100%;accent-color:#9bceb8"></progress></body>`)).catch(()=>{});
    progress.setProgressBar(2);
    let reported=0;
    try{
      safeSelection(move.from);safeSelection(move.to);
      await new EditorService(move.from).assertStopped();
      await moveWorkspace(move,{protectedRoots:await protectedRoots(preferences.gamePath),commit:async()=>{
        const next={...preferences,workspace:move.to,workspaceOrigins:[...new Set([...(preferences.workspaceOrigins??[]),move.from])]};
        await atomicWrite(config,JSON.stringify(next));preferences=next;
      },progress:(phase,bytes,total)=>{
        if(!total||bytes!==total&&Date.now()-reported<200)return;
        reported=Date.now();const ratio=bytes/total;
        progress.setTitle(translate(language,phase==='copy'?'正在复制工作区 · {0}%':'正在校验工作区 · {0}%',Math.round(ratio*100)));
        progress.setProgressBar(ratio);
        void progress.webContents.executeJavaScript(`document.querySelector('progress').value=${ratio}`).catch(()=>{});
      }});
      const next={...preferences,workspaceMove:undefined};
      await atomicWrite(config,JSON.stringify(next));preferences=next;
      await clearWorkspaceMoveMarker(move).catch(()=>{});
    }catch(error){
      progress.destroy();
      dialog.showErrorBox(translate(language,'工作区迁移未完成'),translate(language,error instanceof Error?error.message:String(error)));
      // A rename may already have completed when writing the settings failed.
      // Never open a fresh workspace over a half-completed migration.
      if(preferences.workspace!==move.to&&!await fs.access(move.from).then(()=>true,()=>false)){app.quit();return;}
    }finally{if(!progress.isDestroyed())progress.destroy();}
  }
  const directory=workspaceOverride??preferences.workspace??await defaultWorkspace(installRoot,legacyWorkspace);
  const origins=workspaceOverride?[]:(preferences.workspaceOrigins??[]).filter(p=>typeof p==='string'&&path.isAbsolute(p));
  const service=new EditorService(directory,path.join(__dirname,'asset-worker.cjs'),origins);
  const locations=workspacePaths(service.workspace,origins);
  const store=new DesignStore(service.workspace,locations.identity);const quickSlots=new QuickSlotStore(path.join(app.getPath('userData'),'quick-slots'));
  const projectPaths=new Map<string,string>(),lastProject=path.join(app.getPath('userData'),'last-project.json');
  const nativePaths=new Map<string,string>();
  const library=new HomeLibrary(path.join(app.getPath('userData'),'home'),()=>service.workspace,locations);
  const caller=new AsyncLocalStorage<ProjectTab>();
  const tab=()=>caller.getStore()!;
  const parent=()=>tab().owner.window;
  const pathKey=(id:string)=>tab().id+':'+id;
  projectWindows=new ProjectWindows(path.join(__dirname,'../renderer/index.html'),path.join(__dirname,'preload.cjs'),
    ()=>path.join(service.workspace,'projects'),closed=>{
      service.dropValidation(closed.id);
      for(const entries of [projectPaths,nativePaths])
        for(const key of entries.keys())if(key.startsWith(closed.id+':'))entries.delete(key);
    },language,value=>atomicWrite(languageFile,JSON.stringify(value)));
  const rememberProject=async(w:WorldProject,file:string)=>{
    projectPaths.set(pathKey(w.id),file);
    projectWindows.recordFile(tab(),file);
    if(tab().libraryFile===file)return;
    tab().libraryFile=undefined;
    await atomicWrite(lastProject,JSON.stringify({file}));
    await library.rememberOpened(file);
  };
  const standaloneWorld=(p:EditorProject,id:string)=>{
    const w=singleWorld(upgradeProject(p),p.title??p.name,p.name==='world'?'current_level':p.name);
    w.id=id;
    tab().singleLevel=true;
    tab().startScene=w.levels[0].id;
    return w;
  };
  const readWorldFile=async(file:string)=>{
    file=await projectWindows.fileAvailable(tab(),file);
    const original=await library.readFile(file);
    if(original.format==='sinking-star-project'){
      const p=await service.adaptProject(original);
      const id=/^level_([a-f0-9]{12})$/.exec(p.name)?.[1]??digest(locations.identity(file)).slice(0,12);
      const w=standaloneWorld(p,id);
      await rememberProject(w,file);
      return w;
    }
    projectWindows.recordFile(tab(),file);
    tab().singleLevel=false;
    if(original.format==='sinking-star-native-world'){
      const project=await service.adaptNativeWorld(original),index=await service.nativeIndex(project);
      const w=nativeWorkbench(project,index,nativeRegions(service.pkg,service.codec!,await fs.readFile(path.join(service.gamePath,'data/strings/s-cn.localization'),'utf8')));
      nativePaths.set(pathKey(w.id),file);
      await rememberProject(w,file);
      return w;
    }
    const w=await service.adaptWorld(original);
    await service.checkWorld(w);
    await rememberProject(w,file);
    return service.upgradeWorldEntries(upgradeWorld(w));
  };
  const saveStandalone=async(w:WorldProject,saveAs:boolean)=>{
    if(w.native||w.levels.length!==1)throw Error('单关编辑只保存当前关卡');
    const {project}=w.levels[0];
    let title=w.levels[0].title;
    const savedPath=projectPaths.get(pathKey(w.id));
    let file=saveAs?undefined:savedPath;
    if(!file){
      const folder=path.join(service.workspace,'levels');
      await fs.mkdir(folder,{recursive:true});
      const filename=title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[ .]+$/,'')||project.name;
      const r=await dialog.showSaveDialog(parent(),{title:projectWindows.text('保存单关'),defaultPath:path.join(folder,filename+'.sstar.json'),filters:[{name:projectWindows.text('沉星之序单关'),extensions:['sstar.json']}]});
      if(r.canceled||!r.filePath)return null;
      file=r.filePath;
      if(!savedPath&&['新建单关','新关卡 01','New Single Level',projectWindows.text('新建单关')].includes(title)){
        title=titleFromFilename(file)||title;
      }
    }
    const saved={...upgradeProject(project),title};
    await service.checkProject(saved);
    file=await projectWindows.fileAvailable(tab(),file);
    saved.sourceEvidence={...service.evidence(saved),history:project.sourceEvidence?.history};
    const text=projectFileText(saved,true);
    try{
      const previous=await library.readFile(file);
      if(previous.format!=='sinking-star-project')throw Error('请选择新的单关文件名，保留现有工程');
      const backup=singleWorld(upgradeProject(previous));backup.id=w.id;
      await store.saveRecovery(backup,file,'manual');
      if(previous.sourceHash!==saved.sourceHash||previous.sourceBuild!==saved.sourceBuild||previous.version!==saved.version)await atomicWrite(file+'.previous.bak',await fs.readFile(file,'utf8'));
    }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
    const snapshot={...w,name:title,levels:[{...w.levels[0],title,project:{...project,title}}]};
    await store.commitProject(snapshot,file,()=>atomicWrite(file,text));
    await rememberProject(snapshot,file);
    tab().start='file';tab().levelDraft=undefined;
    return {path:file,title};
  };
  const handle=(method:string,fn:(...args:any[])=>Promise<unknown>,exclusive=false)=>ipcMain.handle(`editor:${method}`,async(event,...args)=>{
    const source=projectWindows.editor(event.sender);
    if(method==='discoverGames'||method==='chooseWorkspace'){
      if(event.senderFrame!==event.sender.mainFrame)throw Error('无效的编辑器来源');
      const window=(source?.owner??projectWindows.homeOwner(event)).window;
      return exclusive?service.exclusive(()=>fn(window)):fn(window);
    }
    if(!source&&['meshAsset','textureAsset','materialAsset','previewMesh'].includes(method)){projectWindows.homeOwner(event);return fn(...args);}
    if(!source||event.senderFrame!==event.sender.mainFrame)throw new Error('无效的编辑器来源');
    assertPlaytestCommand(method);
    return caller.run(source,()=>exclusive?service.exclusive(()=>fn(...args)):fn(...args));
  });
  const storage=()=>new StorageManager(service.workspace,app.isPackaged?(path.basename(installRoot)==='win-unpacked'?path.dirname(path.dirname(installRoot)):undefined):installRoot,async()=>{if(process.platform!=='win32')return[process.execPath];const r=await promisify(execFile)('powershell.exe',['-NoProfile','-Command',"[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); @(Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq '沉星之序关卡编辑器.exe' -or $_.Name -eq 'electron.exe' -or $_.Name -eq 'sinking_star.exe' -or $_.Name -eq 'SinkingStarPlaytest.exe') } | ForEach-Object { $_.ExecutablePath; if ($_.CommandLine -match '--app-path=\"([^\"]+)\"') { $Matches[1] } }) | ConvertTo-Json -Compress"],{windowsHide:true});const parsed=JSON.parse(r.stdout.trim()||'[]');return [...(Array.isArray(parsed)?parsed:[parsed]),process.execPath].filter((p):p is string=>typeof p==='string');},()=>[...projectPaths.values(),...nativePaths.values()]);
  let storageManager=storage();const profiles=()=>new TestProfiles(service.workspace);
  handle('exportDesign',async(r:ExportRequest)=>{if(!r||!exportFormats.includes(r.format))throw Error('导出类型无效');
    if(r.format==='study'||r.format==='ai-v3'){
      const project=r.project;
      const levels=project.format==='sinking-star-world'?project.levels:project.scenes??[];
      const groups=project.format==='sinking-star-world'?project.levelGroups:project.directory;
      const wanted=new Set(r.scope.levelIds);
      const selected=levels.filter(level=>wanted.has(level.id));
      const groupId=selected[0]?.folderId;
      const group=r.scope.mode==='subset'&&groupId&&selected.every(level=>level.folderId===groupId)?groups?.find(group=>group.id===groupId):undefined;
      const title=group?group.title:r.scope.mode==='single'&&selected[0]?selected[0].title:project.name;
      const ai=r.format==='ai-v3';
      const result=await dialog.showSaveDialog(parent(),{title:projectWindows.text(ai?'AI 关卡 JSON（v3）':'关卡资料 JSON（供 AI 阅读）'),
        defaultPath:(title||'levels').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')+(ai?'.ai-levels.json':'.level-study.json'),filters:[{name:'JSON',extensions:['json']}]});
      if(result.canceled||!result.filePath)return null;
      return service.exportDesign(r,await projectWindows.fileAvailable(tab(),result.filePath));
    }
    const source=r.project.format==='sinking-star-world'&&r.project.native?nativeDocument(r.project):r.project;
    const document=exportDocument(source,r.scope);if(r.format==='project'){const suffix=document.format==='sinking-star-project'?'.sstar.json':document.format==='sinking-star-world'?'.sstar-world.json':'.sstar-native-world.json';const result=await dialog.showSaveDialog(parent(),{title:projectWindows.text('导出可编辑工程'),defaultPath:((document.format==='sinking-star-project'?document.title:undefined)||document.name||'design').replace(/[<>:"/\\|?*]/g,'_')+suffix,filters:[{name:projectWindows.text('编辑工程'),extensions:['json']}]});if(result.canceled||!result.filePath)return null;return service.exportDesign(r,await projectWindows.fileAvailable(tab(),result.filePath));}const result=await dialog.showOpenDialog(parent(),{title:projectWindows.text('选择原生运行包的目标目录'),properties:['openDirectory','createDirectory']});if(result.canceled)return null;return service.exportDesign(r,result.filePaths[0]);},true);
  handle('storageScan',async()=>{storageManager=storage();return storageManager.inspect();});
  handle('storageClean',async(token,ids)=>{await service.assertStopped();return storageManager.clean(token,ids);},true);
  handle('playPreferences',()=>profiles().preferences());handle('playPreferencesSave',p=>profiles().setPreferences(p),true);
  handle('testLegacyProfiles',()=>profiles().legacy(service.campaigns.saves));handle('testProfileImport',id=>profiles().importLegacy(service.campaigns.saves,id),true);
  handle('testProfiles',()=>profiles().list());handle('testProfileSelect',c=>profiles().select(c));handle('testProfileCreate',(c,n)=>profiles().create(c,n),true);
  handle('testProfileChange',async(id,action,name)=>{await service.assertStopped();return profiles().change(id,action,name);},true);
  handle('nativeImpact',(p,n)=>service.nativeImpact(p,n));
  handle('nativeValidate',p=>service.nativeValidate(p));
  handle('nativeSearch',(p,q)=>service.nativeSearch(p,q));
  handle('nativeIndex',p=>service.nativeIndex(p));handle('nativeAssociations',p=>service.nativeAssociations(p));handle('nativeRegion',r=>service.nativeRegion(r));handle('nativePreviewUpdate',r=>service.nativePreviewUpdate(r,tab().id));handle('nativeBuild',p=>service.nativeBuild(p),true);handle('nativeDeploy',p=>service.nativeDeploy(p),true);
  const nativeProject=async():Promise<NativeWorldProject>=>{await service.unchanged();return{format:'sinking-star-native-world',version:4,id:randomUUID().replaceAll('-','').slice(0,12),name:'原版三层世界',sourceHash:service.sourceHash,sourceBuild:service.build,base:'overworld',edits:{},levelEdits:{},assignments:[]};};
  handle('nativeCreate',nativeProject);
  const saveNative=async(p:NativeWorldProject,saveAs=false)=>{
    validateNativeWorld(p);
    let file=saveAs?undefined:nativePaths.get(pathKey(p.id));
    if(!file){
      await fs.mkdir(path.join(service.workspace,'projects'),{recursive:true});
      const choice=await dialog.showSaveDialog(parent(),{defaultPath:path.join(service.workspace,'projects',p.id+'.sstar-native-world.json'),filters:[{name:projectWindows.text('原版世界 v4／v5'),extensions:['json']}]});
      if(choice.canceled||!choice.filePath)return null;
      file=choice.filePath;
    }
    const target=await projectWindows.fileAvailable(tab(),file);
    const text=projectFileText(p,true);
    const index=await service.nativeIndex(p),world=nativeWorkbench(p,index);
    try{
      const previous=await library.readFile(target);
      if(previous.format!=='sinking-star-native-world')throw Error('请选择新的原版世界文件名');
      const backup=nativeWorkbench(previous,index);
      if(backup.id===world.id)await store.saveRecovery(backup,target,'manual');
      await atomicWrite(target+'.previous.bak',await fs.readFile(target,'utf8'));
    }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
    await store.commitProject(world,target,()=>atomicWrite(target,text));
    nativePaths.set(pathKey(p.id),target);
    await rememberProject(world,target);
    return target;
  };
  handle('nativeSave',saveNative,true);
  handle('nativeLoad',async()=>{
    const choice=await dialog.showOpenDialog(parent(),{defaultPath:path.join(service.workspace,'projects'),filters:[{name:projectWindows.text('原版世界 v4／v5'),extensions:['json']}],properties:['openFile']});
    if(choice.canceled)return null;
    const file=await projectWindows.fileAvailable(tab(),choice.filePaths[0]);
    if((await fs.stat(file)).size>shareExpandedLimit)throw Error('工程文件超过 64 MiB');
    const p=await service.adaptNativeWorld(JSON.parse(await fs.readFile(file,'utf8')));
    const w=nativeWorkbench(p,await service.nativeIndex(p));
    nativePaths.set(pathKey(p.id),file);
    await rememberProject(w,file);
    return p;
  },true);
  const updates=new Updates();handle('updateCheck',()=>updates.check());handle('updateDownload',()=>updates.fetch());handle('updateInstall',async()=>{if(projectWindows.hasDirtyProjects)throw Error('请先保存所有打开的工程');return updates.install(parent());});
  const releaseHistory=new ReleaseHistory();
  handle('releaseHistory',(refresh:unknown)=>releaseHistory.list(refresh===true));
  handle('openReleaseLink',async(value:unknown)=>{
    const url=releaseHistoryLink(value);
    if(!url||typeof value!=='string'||!value.startsWith('https://'))throw Error('版本链接无效');
    await shell.openExternal(url);
  });
  let connection:Promise<Catalog>|undefined,connectionKey='';
  const connectGame=async(selected?:string):Promise<Catalog>=>{const location=selected??preferences.gamePath;if(!location)throw Error('请先选择原游戏目录');const key=path.resolve(location).toLowerCase();if(connection&&connectionKey===key)return connection;if(connection&&projectWindows.size>1)throw Error('请先关闭其他工程标签，再切换游戏目录');
   const pending=service.exclusive(async()=>{const inspected=await inspectInstallation(location);if(!inspected.directoryValid)throw Error(inspected.reason);service.onPlaytestProgress=(text,progress)=>{const target=caller.getStore();if(target&&!target.view.webContents.isDestroyed())target.view.webContents.send('editor:playtest-progress',text,progress);else projectWindows.broadcast('editor:playtest-progress',text,progress);};const catalog=await service.connect(inspected.path);service.onRegionProgress=(job,phase)=>projectWindows.broadcast('editor:region-progress',job,phase);if(!service.codec)throw Error('无法读取原游戏类型信息，请选择完整的 Steam 版安装目录');preferences.gamePath=inspected.path;if(!workspaceOverride)preferences.workspace??=service.workspace;await persistPreferences();return catalog;});connection=pending;connectionKey=key;
   try{return await pending;}catch(e){if(connection===pending){connection=undefined;connectionKey='';}throw e;}
  };
  handle('discoverGames',()=>discoverInstallations(preferences.gamePath,service.workspace,Boolean(workspaceOverride)).then(v=>({...v,pendingWorkspace:preferences.workspaceMove?.to})));
  handle('connect',connectGame);
  let backgroundConnection:Promise<boolean>|undefined;
  const backgroundGame=()=>{
    if(service.codec)return Promise.resolve(true);
    if(connection)return connection.then(()=>true,()=>false);
    return backgroundConnection??=discoverInstallations(preferences.gamePath,service.workspace,Boolean(process.env.SINKING_STAR_WORKSPACE)).then(discovery=>{
      const usable=discovery.installations.filter(i=>i.directoryValid),choice=usable.find(i=>i.saved)??(usable.length===1?usable[0]:undefined);
      return choice?connectGame(choice.path).then(()=>true,()=>false):false;
    }).catch(()=>false).finally(()=>{backgroundConnection=undefined;});
  };
  registerHome(projectWindows,library,()=>service,backgroundGame,lastProject);
  handle('chooseGame',async()=>{if(projectWindows.size>1)throw Error('请先关闭其他工程标签，再切换游戏目录');const r=await dialog.showOpenDialog(parent(),{title:projectWindows.text('选择包含 sinking_star.exe 的原游戏文件夹'),properties:['openDirectory']});if(r.canceled)return null;const catalog=await connectGame(r.filePaths[0]);projectWindows.recordFile(tab());return catalog;});
  handle('chooseWorkspace',async(window:BrowserWindow)=>{
    if(workspaceOverride)throw Error('启动参数已指定工作区，请修改启动参数后重启');
    const r=await dialog.showOpenDialog(window,{title:projectWindows.text('选择新的编辑器工作区'),defaultPath:preferences.workspaceMove?.to??service.workspace,properties:['openDirectory','createDirectory']});
    if(r.canceled)return null;
    const chosen=await fs.realpath(r.filePaths[0]);
    const pending=preferences.workspaceMove;
    if(pending?.from===service.workspace&&pending.to===chosen)return{path:chosen,pendingRestart:true};
    if(pending?.to===service.workspace)throw Error('请先重启编辑器，完成上次工作区清理。');
    safeSelection(chosen);safeSelection(service.workspace);
    await fs.access(chosen,fs.constants.W_OK);
    const roots=await protectedRoots(service.gamePath||preferences.gamePath);
    const discovery=await discoverInstallations(preferences.gamePath,service.workspace,false);
    for(const game of discovery.installations)if(game.directoryValid)roots.push(game.path);
    const move=await planWorkspaceMove(service.workspace,chosen,roots);
    const next={...preferences,workspace:service.workspace,workspaceMove:move??undefined};
    await atomicWrite(config,JSON.stringify(next));preferences=next;
    return{path:chosen,pendingRestart:!!move};
  },true);
  handle('quickSlotsRead',async()=>{if(!service.codec)throw Error('请先连接原游戏');return quickSlots.read(service.sourceHash,service.build,service.codec);});
  handle('quickSlotsWrite',async value=>{if(!service.codec)throw Error('请先连接原游戏');return quickSlots.write(value,service.sourceHash,service.build,service.codec);});
  handle('preparationEstimate',()=>service.preparationEstimate());
  handle('cameraObject',(p,r)=>service.cameraObject(p,r));handle('viewGiverLink',(p,r)=>service.viewGiverLink(p,r));
  handle('previewUpdate',r=>service.previewUpdate(r,tab().id));handle('openLevel',n=>service.openLevel(n));handle('preview',p=>service.preview(p));
  handle('validationUpdate',request=>service.validationUpdate(request,tab().id));
  handle('dialogueLibrary',language=>service.dialogueLibrary(language==='en'?'en':'zh-CN'));
  handle('objectCatalog',()=>service.objectCatalog());handle('worldPreview',w=>service.worldPreview(w));
  handle('levelCreateBlank',(w,h)=>service.levelCreateBlank(w,h));handle('presetPreview',k=>service.presetPreview(k));handle('thumbnailRead',k=>service.thumbnailRead(k));handle('thumbnailWrite',(k,p)=>service.thumbnailWrite(k,p));
  handle('worldExample',()=>service.worldExample());
  handle('worldStudioExample',()=>service.worldStudioExample());
  handle('worldRecreations',()=>service.worldRecreations());
  handle('profileAsset',request=>service.assets!.profile(request));
  handle('savePerformanceReport',async(json:string)=>{
    if(typeof json!=='string'||json.length>4_000_000)throw Error('性能报告大小无效');
    const result=await dialog.showSaveDialog(parent(),{title:projectWindows.text('导出性能报告'),defaultPath:'sinking-star-performance.json',filters:[{name:'JSON',extensions:['json']}]});
    if(result.canceled||!result.filePath)return false;
    await atomicWrite(result.filePath,json);
    return true;
  });
  handle('meshAsset',(n,l)=>service.assets!.mesh(n,l));handle('textureAsset',(n,s)=>service.assets!.texture(n,s));handle('materialAsset',async n=>service.assets!.material(n));handle('assetStatus',async()=>service.assets!.status);
  service.onRegionProgress=(job,phase)=>projectWindows.broadcast('editor:region-progress',job,phase);
  handle('cancelRegionJob',async job=>service.cancelRegionJob(job));
  handle('worldRegionPaste',(request,job)=>service.worldRegionPaste(request,job));
  handle('worldRegionCapture',(w,scene,selection,job)=>service.worldRegionCapture(w,scene,selection,job));
  handle('regionClipboard',async b=>{
    const result=await store.clipboard(b);
    if(b)projectWindows.clipboardChanged(tab());
    return result;
  });
  handle('regionCapture',(p,selection)=>service.regionCapture(p,selection));handle('regionPreview',b=>service.regionPreview(b));
  handle('regionObjectTurn',(bundle,yaw,reverse,step)=>service.regionObjectTurn(bundle,yaw,reverse,step));
  handle('assemblyList',()=>store.assemblies());handle('assemblySave',async b=>{await service.regionPreview(b);return store.saveAssembly(b);},true);handle('assemblyRemove',id=>store.removeAssembly(id),true);
  handle('assemblyRename',(id,name)=>store.renameAssembly(id,homeTitle(name),bundle=>service.regionPreview(bundle)),true);
  handle('assemblyImport',async()=>{const r=await dialog.showOpenDialog(parent(),{filters:[{name:projectWindows.text('原生组合'),extensions:['json']}],properties:['openFile']});if(r.canceled)return null;const st=await fs.stat(r.filePaths[0]);if(st.size>20_000_000)throw Error('组合文件超过20MB');const b=JSON.parse(await fs.readFile(r.filePaths[0],'utf8'));validateBundle(b);await service.regionPreview(b);return store.saveAssembly(b);},true);
  handle('assemblyExport',async b=>{validateBundle(b);const r=await dialog.showSaveDialog(parent(),{defaultPath:b.name+'.sstar-assembly.json',filters:[{name:projectWindows.text('原生组合'),extensions:['json']}]});if(!r.canceled&&r.filePath)await atomicWrite(r.filePath,JSON.stringify(b,null,2));},true);
  handle('recoveryWrite',async(w:WorldProject)=>{const file=projectPaths.get(pathKey(w.id));await service.checkWorld(w);await store.saveRecovery(w,file);});
  handle('recoveryList',async(w:WorldProject)=>store.recoveryStatus(w,projectPaths.get(pathKey(w.id))));
  handle('recoveryRestore',async(w:WorldProject,id:string)=>{
    const recovered=await store.restore(w,id,projectPaths.get(pathKey(w.id)));
    return upgradeWorld(await service.adaptWorld(recovered));
  });
  handle('runValidate',(w,r)=>service.runValidate(w,r));handle('runPlan',(w,r)=>service.runPlan(w,r));handle('runLaunch',(w,r,c)=>service.runLaunch(w,r,c),true);handle('nativeRunPlan',(p,r)=>service.nativeRunPlan(p,r));handle('nativeRunLaunch',(p,r,c)=>service.nativeRunLaunch(p,r,c),true);
  handle('previewMesh',r=>service.assets!.preview(r));
  handle('worldCreate',async()=>{
    const world=await service.worldCreate();
    return {...world,name:projectWindows.text(world.name)};
  });handle('worldValidate',(w,background)=>service.worldValidate(w,false,background===true));handle('worldPrefabs',()=>service.worldPrefabs());
  handle('worldSave',async(w:WorldProject,saveAs=false)=>{
    if(tab().singleLevel)return saveStandalone(w,saveAs);
    const key=pathKey(w.id);
    if(w.native&&(saveAs||nativePaths.has(key)||!projectPaths.has(key))){const file=await saveNative(nativeDocument(w),saveAs);return file?{path:file}:null;}
    await service.checkWorld(w);
    const savedPath=projectPaths.get(key);
    let title=w.name,file=saveAs?undefined:savedPath;
    if(!file){
      const folder=path.join(service.workspace,'projects');
      await fs.mkdir(folder,{recursive:true});
      const choice=await dialog.showSaveDialog(parent(),{defaultPath:path.join(folder,w.name.replace(/[<>:"/\\|?*]/g,'_')+'.sstar-world.json'),filters:[{name:projectWindows.text('大地图工程'),extensions:['sstar-world.json']}]});
      if(choice.canceled||!choice.filePath)return null;
      file=choice.filePath;
      if(!savedPath&&['我的大地图','My Overworld',projectWindows.text('我的大地图')].includes(title))title=titleFromFilename(file)||title;
    }
    const target=await projectWindows.fileAvailable(tab(),file);
    const snapshot=title===w.name?w:{...w,name:title};
    const saved=upgradeWorld(snapshot);
    if(!saved.native)saved.sourceEvidence={...service.evidence(saved),history:w.sourceEvidence?.history};
    const text=projectFileText(saved,saved.version!==4);
    try{
      const previous=await library.readFile(target);
      if(previous.format!=='sinking-star-world')throw Error('请选择新的大地图工程文件名');
      await store.saveRecovery(upgradeWorld(previous),target,'manual');
      if(previous.sourceHash!==w.sourceHash||previous.sourceBuild!==w.sourceBuild||previous.version!==w.version)await atomicWrite(target+'.previous.bak',await fs.readFile(target,'utf8'));
    }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
    await store.commitProject(snapshot,target,()=>atomicWrite(target,text));
    await rememberProject(snapshot,target);
    return {path:target,title};
  },true);
  handle('worldStartup',async()=>{
    const current=tab();
    if(current.start==='blank')return null;
    if(current.start==='blank-level'){
      const id=randomUUID().replaceAll('-','').slice(0,12);
      return standaloneWorld({...await service.levelCreateBlank(),name:'level_'+id,title:projectWindows.text('新建单关')},id);
    }
    if(current.start==='level-draft')return standaloneWorld(await service.adaptProject(current.levelDraft!),randomUUID().replaceAll('-','').slice(0,12));
    if(current.start==='file'){
      try{
        return await readWorldFile(current.file!);
      }catch(e){current.file=undefined;throw e;}
    }
    if(current.start==='native'){const p=await nativeProject(),index=await service.nativeIndex(p);return nativeWorkbench(p,index,nativeRegions(service.pkg,service.codec!,await fs.readFile(path.join(service.gamePath,'data/strings/s-cn.localization'),'utf8')));}
    if(current.start==='studio')return service.worldStudioExample();
    if(current.start==='showcase')return service.worldExample();
    if(current.start==='recreations')return service.worldRecreations();
    let file=process.env.SINKING_STAR_OPEN_PROJECT;try{if(!file)file=JSON.parse(await fs.readFile(lastProject,'utf8')).file;}catch{}if(!file)return null;try{return await readWorldFile(locations.resolve(file));}catch(e){throw Error('上次工程未能打开：'+String(e)+'。原文件保持不变。');}});
  handle('inspectCompatibility',async()=>{const r=await dialog.showOpenDialog(parent(),{title:projectWindows.text('只读查看工程兼容报告'),filters:[{name:projectWindows.text('编辑工程'),extensions:['json']}],properties:['openFile']});if(r.canceled)return null;const file=r.filePaths[0];if((await fs.stat(file)).size>20_000_000)throw Error('工程超过 20MB');const w=JSON.parse(await fs.readFile(file,'utf8'));const issues:string[]=[];try{if(w.format==='sinking-star-native-world')await service.adaptNativeWorld(w);else if(w.format==='sinking-star-world')await service.adaptWorld(w);else await service.adaptProject(w);}catch(e){issues.push(String(e));}return{name:String(w.name??'未知工程'),build:String(w.sourceBuild??'未知'),hash:String(w.sourceHash??''),levels:(w.format==='sinking-star-world'&&Array.isArray(w.levels)?w.levels:w.format==='sinking-star-native-world'&&Array.isArray(w.scenes)?w.scenes:[{title:w.name,project:w}]).map((l:any)=>({name:String(l.title??''),template:String(l.project?.template??''),operations:Array.isArray(l.project?.operations)?l.project.operations.length:0})),issues};});
  handle('worldLoad',async()=>{const r=await dialog.showOpenDialog(parent(),{defaultPath:path.join(service.workspace,'projects'),filters:[{name:projectWindows.text('大地图工程'),extensions:['json']}],properties:['openFile']});if(r.canceled)return null;return readWorldFile(r.filePaths[0]);},true);
  handle('worldImport',async()=>{const r=await dialog.showOpenDialog(parent(),{defaultPath:path.join(service.workspace,'levels'),filters:[{name:projectWindows.text('旧版单关工程'),extensions:['json']}],properties:['openFile']});if(r.canceled)return null;const st=await fs.stat(r.filePaths[0]);if(st.size>20_000_000)throw new Error('单关工程超过20MB');const p=await service.adaptProject(JSON.parse(await fs.readFile(r.filePaths[0],'utf8')));await service.checkProject(p);await service.preview(p);return upgradeProject(p);},true);
  handle('worldBuild',w=>service.worldBuild(w),true);handle('worldDeploy',(w,e)=>service.worldDeploy(w,e),true);handle('worldLaunch',(w,e)=>service.worldLaunch(w,e),true);
  handle('worldReset',async w=>{const r=await dialog.showMessageBox(parent(),{type:'question',message:'重置当前工程的测试进度？',detail:'仅归档并重置本工程的专用测试战役，其他战役不受影响。',buttons:['取消','归档并重置'],defaultId:0,cancelId:0});return r.response===1?service.worldReset(w):'已取消重置';},true);
  handle('save',async(p:EditorProject)=>{await service.checkProject(p);await fs.mkdir(path.join(service.workspace,'levels'),{recursive:true});const r=await dialog.showSaveDialog(parent(),{defaultPath:path.join(service.workspace,'levels',p.name+'.sstar.json'),filters:[{name:projectWindows.text('沉星之序编辑工程'),extensions:['sstar.json']}]});if(r.canceled||!r.filePath)return null;try{await fs.copyFile(r.filePath,r.filePath+'.pre-v06.bak',fs.constants.COPYFILE_EXCL);}catch(e){if(!['ENOENT','EEXIST'].includes((e as NodeJS.ErrnoException).code??''))throw e;}const file=await projectWindows.fileAvailable(tab(),r.filePath);await atomicWrite(file,JSON.stringify({...upgradeProject(p),sourceEvidence:{...service.evidence(p),history:p.sourceEvidence?.history}},null,2));return r.filePath;},true);
  handle('load',async()=>{const r=await dialog.showOpenDialog(parent(),{defaultPath:path.join(service.workspace,'levels'),filters:[{name:projectWindows.text('编辑工程 / 补丁'),extensions:['json']}],properties:['openFile']});if(r.canceled)return null;const st=await fs.stat(r.filePaths[0]);if(st.size>2_000_000)throw new Error('工程文件超过 2 MB');const p=await service.adaptProject(JSON.parse(await fs.readFile(r.filePaths[0],'utf8')));validateProject(p);await service.checkProject(p);await service.preview(p);return upgradeProject(p);},true);
  handle('build',p=>service.buildProject(p),true);handle('prepare',()=>service.prepare(),true);handle('deploy',p=>service.deploy(p),true);handle('launch',()=>service.launch(),true);handle('restore',()=>service.restore(),true);
  handle('reveal',async()=>{await fs.mkdir(service.workspace,{recursive:true});await shell.openPath(service.workspace);});
  const requestedSize=process.env.SINKING_STAR_WINDOW_SIZE?.match(/^(\d+)x(\d+)$/);
  projectWindows.start(
    requestedSize?Math.max(1050,Math.min(2560,Number(requestedSize[1]))):1480,
    requestedSize?Math.max(720,Math.min(1600,Number(requestedSize[2]))):960,
    Boolean(process.env.SINKING_STAR_OPEN_PROJECT)
  );
});
app.on('second-instance',()=>projectWindows?.focusRecent());
app.on('window-all-closed',()=>{if(projectWindows)app.quit();});
