import fs from 'node:fs/promises';import path from 'node:path';import {randomUUID,createHash} from 'node:crypto';
import type {PlayPreferences,TestContext,TestProfile,LegacyTestProfile} from '../v08-types';
import {treeInfo} from './storage';
import {newCampaign,writeCampaign,readCampaign,apolloNow} from '../core/campaign';
const key=(c:TestContext)=>JSON.stringify([c.projectId,c.scope.mode,[...c.scope.levelIds].sort()]);
const missing=(e:unknown)=>(e as NodeJS.ErrnoException).code==='ENOENT';
type SettingsSession={id:string;mode:PlayPreferences['settings'];temporary?:boolean};
function validSettingsSession(value:unknown):value is SettingsSession{
 const entry=value as SettingsSession;
 return !!entry&&typeof entry.id==='string'&&/^[a-f0-9]{12}$/.test(entry.id)&&
   (entry.mode==='original'||entry.mode==='independent')&&(entry.temporary===undefined||typeof entry.temporary==='boolean');
}
export class TestProfiles {
 readonly root:string;
 constructor(readonly workspace:string,readonly temporary=false){this.root=path.join(workspace,temporary?'temp-playtests':'test-profiles');}
 private get settingsRoot(){return path.join(this.workspace,'test-profiles');}
 private dir(id:string){if(!/^[a-f0-9]{12}$/.test(id))throw Error('测试存档标识无效');return path.join(this.root,id);}
 private async write(file:string,value:unknown){
  await fs.mkdir(path.dirname(file),{recursive:true});
  const temp=file+'.'+randomUUID()+'.tmp';
  try{
   await fs.writeFile(temp,JSON.stringify(value,null,2),{flag:'wx',flush:true});
   await fs.rename(temp,file);
  }finally{await fs.rm(temp,{force:true});}
 }
 async list(){const rows:TestProfile[]=[];for(const e of await fs.readdir(this.root,{withFileTypes:true}).catch(()=>[])){if(!e.isDirectory()||e.isSymbolicLink()||!/^[a-f0-9]{12}$/.test(e.name))continue;try{const value=JSON.parse(await fs.readFile(path.join(this.dir(e.name),'profile.json'),'utf8'));if(value.format==='sstar-isolated-test-profile'&&value.profile.id===e.name)rows.push(value.profile);}catch{}}return rows.sort((a,b)=>b.lastUsed.localeCompare(a.lastUsed));}
 async select(context:TestContext){this.validate(context);const rows=await this.list();return{compatible:rows.filter(r=>!r.archived&&r.projectId===context.projectId&&r.scope===key(context)&&r.sourceHash===context.sourceHash&&r.revision===context.revision),incompatible:rows.filter(r=>!r.archived&&r.projectId===context.projectId&&(r.scope!==key(context)||r.sourceHash!==context.sourceHash||r.revision!==context.revision))};}
 private validate(c:TestContext){if(!c||!/^[a-f0-9]{12}$/.test(c.projectId)||!/^[a-f0-9]{64}$/.test(c.sourceHash)||typeof c.revision!=='string'||c.revision.length>100||!['world','single','subset'].includes(c.scope?.mode)||!Array.isArray(c.scope.levelIds)||c.scope.levelIds.some(n=>typeof n!=='string'))throw Error('试玩上下文无效');}
 async create(c:TestContext,name:string){this.validate(c);const id=randomUUID().replaceAll('-','').slice(0,12),now=new Date().toISOString();const p:TestProfile={id,name:this.name(name),projectId:c.projectId,scope:key(c),revision:c.revision,sourceHash:c.sourceHash,createdAt:now,lastUsed:now,archived:false};await this.write(path.join(this.dir(id),'profile.json'),{format:'sstar-isolated-test-profile',profile:p});return p;}
 async legacy(originalSaves:string):Promise<LegacyTestProfile[]>{const result:LegacyTestProfile[]=[];for(const e of await fs.readdir(originalSaves,{withFileTypes:true}).catch(()=>[])){if(!e.isDirectory()||e.isSymbolicLink()||!/^Editor_[a-f0-9]{12}$/.test(e.name))continue;const dir=path.join(originalSaves,e.name);try{const owner=JSON.parse(await fs.readFile(path.join(dir,'_editor-owner.json'),'utf8'));if(owner.format==='sinking-star-test-campaign'&&e.name==='Editor_'+owner.worldId&&/^[a-f0-9]{64}$/.test(owner.sourceHash))result.push({id:owner.worldId,sourceHash:owner.sourceHash,name:'旧测试战役 '+owner.worldId,path:dir});}catch{}}return result;}
 async importLegacy(originalSaves:string,id:string){const legacy=(await this.legacy(originalSaves)).find(r=>r.id===id);if(!legacy)throw Error('不是已登记的旧测试战役');const existing=(await this.list()).find(p=>p.legacySource===id&&p.sourceHash===legacy.sourceHash);if(existing)return existing;await treeInfo(legacy.path);const p=await this.create({projectId:id,scope:{mode:'world',levelIds:[]},revision:'legacy-import',sourceHash:legacy.sourceHash},legacy.name);await fs.cp(legacy.path,path.join(this.dir(p.id),'saves','Editor_'+id),{recursive:true,preserveTimestamps:true});p.legacy=true;p.legacySource=id;await this.write(path.join(this.dir(p.id),'profile.json'),{format:'sstar-isolated-test-profile',profile:p});return p;}
 private name(name:string){if(typeof name!=='string'||!name.trim()||name.trim().length>80||/[\x00-\x1f]/.test(name))throw Error('存档名称需为1–80个可见字符');return name.trim();}
 private async owned(id:string){const dir=this.dir(id),stat=await fs.lstat(dir);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('存档目录归属无效');const raw=JSON.parse(await fs.readFile(path.join(dir,'profile.json'),'utf8'));if(raw.format!=='sstar-isolated-test-profile'||raw.profile.id!==id)throw Error('不接管未登记存档');return{dir,p:raw.profile as TestProfile};}
 async change(id:string,action:'rename'|'archive'|'delete'|'reset',name?:string){const{dir,p}=await this.owned(id);if(action==='rename')p.name=this.name(name!);else if(action==='archive')p.archived=!p.archived;else if(action==='delete'||action==='reset'){
   await this.captureIndependentSettings();await treeInfo(dir);const snapshot=path.join(this.workspace,'backups','test-profile-'+id+'-'+Date.now());await fs.cp(dir,snapshot,{recursive:true,preserveTimestamps:true});
   const target=action==='reset'?path.join(dir,'saves'):dir;try{const real=await fs.realpath(target),base=await fs.realpath(this.root),rel=path.relative(base,real);if(!rel||rel.startsWith('..')||path.isAbsolute(rel))throw Error('存档路径越界');await fs.rm(real,{recursive:true});}catch(e){if(!missing(e))throw e;}if(action==='delete')return;
  }else throw Error('未知存档操作');await this.write(path.join(dir,'profile.json'),{format:'sstar-isolated-test-profile',profile:p});}
 async preferences():Promise<PlayPreferences>{try{const p=JSON.parse(await fs.readFile(path.join(this.settingsRoot,'preferences.json'),'utf8'));if(!['original','independent'].includes(p.settings))throw Error();return{settings:p.settings,cacheLimitBytes:2*2**30};}catch{return{settings:'original',cacheLimitBytes:2*2**30};}}
 async setPreferences(p:PlayPreferences){if(!p||!['original','independent'].includes(p.settings))throw Error('试玩设置来源无效');await this.write(path.join(this.settingsRoot,'preferences.json'),{settings:p.settings,cacheLimitBytes:2*2**30});return this.preferences();}
 async startCampaign(id:string,current:string){const{dir}=await this.owned(id);if((!/^[a-zA-Z0-9_.-]{1,100}$/.test(current)||current.includes('..')||current==='.'))throw Error('测试起始关卡无效');await treeInfo(dir);const campaign=path.join(dir,'saves','Editor_'+id);await fs.mkdir(campaign,{recursive:true});const status=path.join(campaign,'Status.sokoban_status');let data:Buffer;try{data=await fs.readFile(status);readCampaign(data);}catch(e){if(!missing(e))throw e;data=newCampaign();}await fs.writeFile(status+'.tmp',writeCampaign(data,{current,time:apolloNow()}));await fs.rename(status+'.tmp',status);return campaign;}
 async resetForContext(id:string,context:TestContext){this.validate(context);const{p}=await this.owned(id);if(p.projectId!==context.projectId)throw Error('不能重置其他工程的测试档');await this.change(id,'reset');const{dir}=await this.owned(id);p.sourceHash=context.sourceHash;p.revision=context.revision;p.scope=key(context);delete p.legacy;delete p.legacySource;await this.write(path.join(dir,'profile.json'),{format:'sstar-isolated-test-profile',profile:p});return p;}
 async used(id:string){const{dir,p}=await this.owned(id);p.lastUsed=new Date().toISOString();await this.write(path.join(dir,'profile.json'),{format:'sstar-isolated-test-profile',profile:p});}
 private readonly settingsNames=['settings.menu_state','Unsynced_Settings.menu_state'];
 private async copySetting(source:string,target:string){
  try{
   const stat=await fs.lstat(source);
   if(!stat.isFile()||stat.isSymbolicLink())throw Error('设置文件必须是普通文件');
   const data=await fs.readFile(source),temp=target+'.'+randomUUID()+'.tmp';
   await fs.writeFile(temp,data,{flag:'wx'});
   try{await fs.rename(temp,target);}finally{await fs.rm(temp,{force:true});}
   return true;
  }catch(e){if(!missing(e))throw e;return false;}
 }
 private async settingsCache(){const dir=path.join(this.settingsRoot,'independent-settings');await fs.mkdir(dir,{recursive:true});if((await fs.lstat(dir)).isSymbolicLink())throw Error('独立设置目录不能是链接');return dir;}
 private async settingsSession():Promise<SettingsSession|undefined>{
  const root=await fs.lstat(this.settingsRoot).catch(error=>{if(!missing(error))throw error;});
  if(!root)return;
  if(!root.isDirectory()||root.isSymbolicLink())throw Error('测试存档根目录不能是链接');
  const file=path.join(this.settingsRoot,'settings-session.json');
  const stat=await fs.lstat(file).catch(error=>{if(!missing(error))throw error;});
  if(!stat)return;
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1)throw Error('设置文件必须是普通文件');
  const contents=await fs.readFile(file,'utf8');
  try{
   const value:unknown=JSON.parse(contents);
   if(validSettingsSession(value))return value;
  }catch(error){if(!(error instanceof SyntaxError))throw error;}
  // This file tracks which test profile last supplied display/audio preferences.
  // A missing record can be regenerated without discarding any saved progress.
  await fs.rename(file,file+'.damaged-'+randomUUID());
 }
 async captureIndependentSettings(){
  const session=await this.settingsSession();
  if(session?.mode!=='independent')return;
  let owned;
  try{owned=await new TestProfiles(this.workspace,session.temporary).owned(session.id);}
  catch(error){if(!missing(error)&&!(error instanceof SyntaxError))throw error;return;}
  await treeInfo(owned.dir);
  const cache=await this.settingsCache();
  for(const name of this.settingsNames)await this.copySetting(path.join(owned.dir,'saves',name),path.join(cache,name));
 }
 /** Only known display/audio files enter the independent settings store. */
 async prepareSettings(id:string,originalSaves:string){const{dir}=await this.owned(id),dest=path.join(dir,'saves');await treeInfo(dir);await this.captureIndependentSettings();await fs.mkdir(dest,{recursive:true});const p=await this.preferences(),cache=p.settings==='independent'?await this.settingsCache():null;
  for(const name of this.settingsNames){const target=path.join(dest,name);if(cache){const cached=path.join(cache,name);let exists=false;try{await fs.access(cached);exists=true;}catch(e){if(!missing(e))throw e;}if(!exists){if(!await this.copySetting(target,cached))await this.copySetting(path.join(originalSaves,name),cached);}await this.copySetting(cached,target);}else await this.copySetting(path.join(originalSaves,name),target);}
  await this.write(path.join(this.settingsRoot,'settings-session.json'),{id,mode:p.settings,temporary:this.temporary});return dest;}

}
export function testRevision(value:unknown){return createHash('sha256').update(JSON.stringify(value)).digest('hex');}
