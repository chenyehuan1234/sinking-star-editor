import fs from 'node:fs/promises';
import path from 'node:path';
import {atomicWrite} from './service';
import {digest,encodeShare,parseShare} from '../core/share';
import {shareExpandedLimit,shareLimit,type SharedWork} from '../share-types';
import {projectFileText} from './project-file-text';
import type {DownloadedLevel,SceneThumbnail} from '../home-types';
import type {EditorProject} from '../shared';
import {validateProject} from '../core/project';
import {homeTitle} from './home-library';

export class DownloadLibrary {
  private readonly materializing=new Map<string,Promise<string|undefined>>();
  constructor(private readonly folder:string){}
  private async editStat(key:string){
    const stat=await fs.lstat(this.filename(key,'sstar.json')).catch(error=>{if(error.code!=='ENOENT')throw error;});
    if(!stat)return;
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>shareExpandedLimit)throw Error('本机关卡文件无效');
    return stat;
  }
  private async readEdit(key:string){
    const doc=JSON.parse(await fs.readFile(this.filename(key,'sstar.json'),'utf8')) as EditorProject;
    validateProject(doc);
    return doc;
  }
  private filename(key:string,ext:string){
    if(!/^[a-f0-9]{64}$/.test(key))throw Error('下载记录无效');
    return path.join(this.folder,key+'.'+ext);
  }
  async list(){
    const names=await fs.readdir(this.folder).catch(error=>{if(error.code==='ENOENT')return [];throw error;});
    const rows=await Promise.all(names.filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).map(async name=>{
      try {
        const entry=JSON.parse(await fs.readFile(path.join(this.folder,name),'utf8')) as DownloadedLevel;
        if(entry.key+'.json'!==name)return null;
        return await this.withLocalEdit(entry).catch(()=>entry);
      }catch{return null;}
    }));
    return rows.filter((row):row is DownloadedLevel=>row!==null).sort((a,b)=>b.at.localeCompare(a.at));
  }
  async save(bytes:Buffer,work:Pick<SharedWork,'id'|'title'|'version'|'author'|'manifest'>,source:string,level?:string,origin:'local'|'community'='community'){
    const {manifest}=parseShare(bytes);
    if(manifest.scope==='project')throw Error('请选择单关或关卡组');
    const key=digest(JSON.stringify([source,work.id,work.version,level??'']));
    const cached=await this.item(key).catch(()=>null);
    if(cached&&await this.bytes(key).catch(()=>null))return cached;
    const item:DownloadedLevel={key,name:level?work.manifest.levels.find(row=>row.id===level)?.title??work.title:work.title,
      author:work.author,version:work.version,at:new Date().toISOString(),manifest,work:work.id,source,level,size:bytes.length,origin};
    await atomicWrite(this.filename(key,'gz'),bytes);
    await atomicWrite(this.filename(key,'json'),JSON.stringify(item));
    return item;
  }
  async saveLocal(bytes:Buffer,title?:string){
    const {manifest}=parseShare(bytes);
    const name=title??manifest.levels.find(level=>level.id===manifest.primaryId)?.title??(manifest.scope==='level'?manifest.levels[0].title:manifest.title);
    return this.save(bytes,{id:digest(bytes),title:name,version:manifest.sourceBuild,author:'本机关卡',manifest},'local',undefined,'local');
  }
  async bytes(key:string){
    const item=await this.rawItem(key);
    if(item.origin==='local'&&await this.editStat(key)){
      const design=await this.readEdit(key);
      return encodeShare(design,'level',item.manifest.editorVersion).bytes;
    }
    const file=this.filename(key,'gz');
    if((await fs.stat(file)).size>shareLimit)throw Error('下载文件超过大小上限');
    const bytes=await fs.readFile(file);parseShare(bytes);return bytes;
  }
  private async rawItem(key:string){
    const value=JSON.parse(await fs.readFile(this.filename(key,'json'),'utf8')) as DownloadedLevel;
    if(value?.key!==key)throw Error('关卡库记录无效');
    return value;
  }
  private async withLocalEdit(item:DownloadedLevel){
    if(item.origin!=='local')return item;
    const stat=await this.editStat(item.key);
    if(!stat)return item;
    const local=await this.readEdit(item.key),title=local.title??local.name;
    const manifest={...item.manifest,title,levels:[{id:local.name,title}],sourceHash:local.sourceHash,sourceBuild:local.sourceBuild};
    return {...item,name:title,version:local.sourceBuild,at:stat.mtime.toISOString(),manifest};
  }
  async item(key:string){return this.withLocalEdit(await this.rawItem(key));}
  editableFile(key:string){
    const existing=this.materializing.get(key);
    if(existing)return existing;
    const job=this.materialize(key).finally(()=>this.materializing.delete(key));
    this.materializing.set(key,job);
    return job;
  }
  private async materialize(key:string){
    const item=await this.rawItem(key);
    if(item.origin!=='local'||item.manifest.scope!=='level')return;
    const file=this.filename(key,'sstar.json');
    if(await this.editStat(key))return file;
    const {design}=parseShare(await fs.readFile(this.filename(key,'gz')));
    if(design.format!=='sinking-star-project')return;
    await atomicWrite(file,projectFileText({...design,title:item.name},true));
    return file;
  }
  async rename(key:string,title:string){
    const item=await this.rawItem(key);
    item.name=homeTitle(title);
    await this.materializing.get(key);
    if(item.origin==='local'&&await this.editStat(key)){
      const local=await this.readEdit(key);
      await atomicWrite(this.filename(key,'sstar.json'),projectFileText({...local,title:item.name}));return;
    }
    await atomicWrite(this.filename(key,'json'),JSON.stringify(item));
  }
  async removalPaths(key:string){
    const item=await this.rawItem(key);
    await this.materializing.get(key);
    const names=[...(item.origin==='local'&&await this.editStat(key)?[this.filename(key,'sstar.json')]:[]),this.filename(key,'gz'),this.filename(key,'json')];
    const present=[];
    for(const name of names){
      const info=await fs.lstat(name).catch(error=>{if(error.code!=='ENOENT')throw error;});
      if(!info)continue;
      if(!info.isFile()||info.isSymbolicLink())throw Error('关卡库文件已移动或替换，请先刷新列表');
      present.push(name);
    }
    return present;
  }
  async remove(key:string,trash:(file:string)=>Promise<void>){
    const files=await this.removalPaths(key);
    let removed=0;
    try{for(const file of files){await trash(file);removed++;}}
    catch(error){
      if(!removed)throw error;
      throw Error('此条目部分文件已移入回收站，可重试清理剩余文件。'+(error instanceof Error?error.message:String(error)));
    }
    await fs.rm(this.filename(key,'preview.json'),{force:true}).catch(()=>{});
  }
  async file(key:string){const item=await this.rawItem(key);const file=this.filename(key,item.origin==='local'&&await this.editStat(key)?'sstar.json':'gz');await fs.access(file);return file;}
  async signature(key:string){
    const stat=await fs.stat(await this.file(key));
    return `${stat.mtimeMs}:${stat.size}`;
  }
  async thumbnail(key:string):Promise<SceneThumbnail|null>{
    const cached=await fs.readFile(this.filename(key,'preview.json'),'utf8').then(text=>JSON.parse(text)).catch(()=>null);
    if(!cached||cached.signature!==await this.signature(key)||typeof cached.image!=='string')return null;
    return {image:cached.image,fallback:cached.fallback===true};
  }
  async thumbnailSave(key:string,thumb:SceneThumbnail,signature:string){
    if(signature!==await this.signature(key))throw Error('关卡文件已更新，请重新生成预览');
    await atomicWrite(this.filename(key,'preview.json'),JSON.stringify({...thumb,signature}));
  }
}
