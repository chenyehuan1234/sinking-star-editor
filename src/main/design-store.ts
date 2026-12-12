import fs from'node:fs/promises';import path from'node:path';import{randomUUID,createHash}from'node:crypto';import type{WorldProject,RecoveryItem,AssemblyItem,RegionBundle}from'../shared';import{validateBundle,validateRegionTransfer}from'../core/regions';
import {upgradeWorld} from '../core/migrate';
import {isDeepStrictEqual} from 'node:util';
import {recoveryIndex} from './recovery-index';
function editableWorld(world:WorldProject){
 return JSON.parse(JSON.stringify(upgradeWorld(world),(key,value)=>['sourceEvidence','sourceHash','sourceBuild'].includes(key)?undefined:value));
}
async function writeText(file:string,text:string){
 await fs.mkdir(path.dirname(file),{recursive:true});
 const temp=file+'.'+randomUUID()+'.tmp';
 try{await fs.writeFile(temp,text,{flag:'wx'});await fs.rename(temp,file);}
 catch(e){await fs.rm(temp,{force:true});throw e;}
}
async function write(file:string,data:unknown){await writeText(file,JSON.stringify(data));}
export class DesignStore{
 async clipboard(bundle?:RegionBundle):Promise<RegionBundle|null>{
  const file=path.join(this.root,'region-clipboard.json');
  if(bundle){validateRegionTransfer(bundle);await this.serial(()=>write(file,bundle));return bundle;}
  try{
   const stored=JSON.parse(await fs.readFile(file,'utf8')) as RegionBundle;
   validateRegionTransfer(stored);
   return stored;
  }catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}
 }
 private queue=Promise.resolve();private lastTime=0;constructor(readonly root:string,private readonly identity=(file:string)=>file){}
 private serial<T>(fn:()=>Promise<T>){const next=this.queue.then(fn);this.queue=next.then(()=>{},()=>{});return next;}
 private key(w:WorldProject,file?:string){return createHash('sha256').update(w.id+':'+(file?this.identity(path.resolve(file)).toLowerCase():'unsaved')).digest('hex').slice(0,24);}
 private directory(w:WorldProject,file?:string){return path.join(this.root,'recovery',this.key(w,file));}
 commitProject(w:WorldProject,file:string,save:()=>Promise<void>){return this.serial(async()=>{
   await save();
   this.lastTime=Math.max(Date.now(),this.lastTime)+1;
   await write(path.join(this.directory(w,file),'saved.json'),{cutoff:this.lastTime}).catch(()=>{});
 });}
 async recoveryStatus(w:WorldProject,file?:string){
   await this.queue;
   const rows=await this.recoveries(w,file),latest=rows.find(row=>row.kind==='auto');
   if(!latest)return rows;
   let cutoff=file?(await fs.stat(file)).mtimeMs:0;
   if(file)try{
     const marker=JSON.parse(await fs.readFile(path.join(this.directory(w,file),'saved.json'),'utf8'));
     if(Number.isSafeInteger(marker.cutoff))cutoff=Math.max(cutoff,marker.cutoff);
   }catch{/* Existing projects may only have a file timestamp. */}
   const recoverable=Date.parse(latest.at)>cutoff&&!isDeepStrictEqual(editableWorld(w),editableWorld(await this.restore(w,latest.id,file)));
   return rows.map(row=>({...row,recoverable:row.id===latest.id&&recoverable}));
 }
 recoveries(w:WorldProject,file?:string):Promise<RecoveryItem[]>{
  return this.serial(async()=>{
   const index=await recoveryIndex(this.directory(w,file),w.id);
   await index.flush(write);
   return index.items;
  });
 }
 saveRecovery(w:WorldProject,file?:string,kind:'auto'|'manual'='auto'){
  // Freeze at enqueue time, just as before. Reuse the exact bytes for the hash and file.
  const dir=this.directory(w,file),worldId=w.id,name=w.name,text=JSON.stringify(w);
  const summary=w.levels.length+' 个关卡 · '+w.map.entries.length+' 个入口';
  return this.serial(async()=>{
   const index=await recoveryIndex(dir,worldId);
   const hash=createHash('sha256').update(text).digest('hex').slice(0,12);
   const latest=index.items[0];
   if(latest?.id.endsWith(hash)&&latest.kind===kind){await index.flush(write);return;}
   const time=Math.max(Date.now(),this.lastTime+1);
   this.lastTime=time;
   const item:RecoveryItem={id:time+'-'+hash,name,at:new Date(time).toISOString(),kind,summary};
   await writeText(path.join(dir,item.id+'.json'),'{"item":'+JSON.stringify(item)+',"world":'+text+'}');
   await index.added(item);
   await index.prune(kind);
   await index.flush(write);
  });
 }
 async restore(w:WorldProject,id:string,file?:string){if(!/^[0-9]+-[a-f0-9]{12}$/.test(id))throw Error('恢复记录无效');const v=JSON.parse(await fs.readFile(path.join(this.directory(w,file),id+'.json'),'utf8'));if(v.world.id!==w.id)throw Error('恢复记录不属于当前工程');return v.world as WorldProject;}
 async assemblies():Promise<AssemblyItem[]>{try{const files=await fs.readdir(path.join(this.root,'library'));const rows=await Promise.all(files.filter(n=>/^[a-f0-9]{24}\.json$/.test(n)).map(async n=>{const row=JSON.parse(await fs.readFile(path.join(this.root,'library',n),'utf8'))as AssemblyItem;validateBundle(row.bundle);return row;}));return rows.sort((a,b)=>b.at.localeCompare(a.at));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return[];throw e;}}
 private assemblyPath(id:string){
  if(typeof id!=='string'||!/^[a-f0-9]{24}$/.test(id))throw Error('组合编号无效');
  return path.join(this.root,'library',id+'.json');
 }
 async saveAssembly(bundle:RegionBundle){
  validateBundle(bundle);
  const id=randomUUID().replaceAll('-','').slice(0,24);
  const item:AssemblyItem={id,name:bundle.name,at:new Date().toISOString(),bundle};
  await this.serial(()=>write(this.assemblyPath(id),item));
  return item;
 }
 async renameAssembly(id:string,name:string,preview:(bundle:RegionBundle)=>Promise<unknown>){
  const file=this.assemblyPath(id);
  await this.serial(async()=>{
   const item=JSON.parse(await fs.readFile(file,'utf8')) as AssemblyItem;
   if(item.id!==id)throw Error('组合编号无效');
   const bundle={...item.bundle,name};
   validateBundle(bundle);
   await preview(bundle);
   await write(file,{...item,name,bundle});
  });
 }
 async removeAssembly(id:string){const file=this.assemblyPath(id);await this.serial(()=>fs.rm(file,{force:true}));}
}
