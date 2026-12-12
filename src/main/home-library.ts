import path from 'node:path';
import fs from 'node:fs/promises';
import type {HomeDirectory,HomeProject,SceneThumbnail} from '../home-types';
import type {ShareDesign} from '../core/share';
import {designGroups,designLevels,digest} from '../core/share';
import {atomicWrite} from './service';
import {projectFileText} from './project-file-text';
import {coverLimit,shareExpandedLimit} from '../share-types';

const supported = /^(?!.*\.last-deployed\.)[^.].*\.json$/i;
type Metadata = {roots:string[]; recent:string[]};
const indexReadError='无法读取资料库索引，已保留原文件。请检查 library.json 后刷新。';
const indexWriteError='无法更新资料库索引，请检查 library.json 的写入权限后重试。';
export function homeTitle(title:string){
  if(typeof title!=='string'||!title.trim()||title.trim().length>100||/[\x00-\x1f]/.test(title))throw Error('名称须为 1–100 个可见字符');
  return title.trim();
}
export function titleFromFilename(file:string){
  return path.basename(file).replace(/(?:\.sstar(?:-(?:native-)?world)?)?\.json$/i,'').trim().slice(0,100).replace(/[\uD800-\uDBFF]$/,'');
}
export function standaloneTitle(file:string,document:Extract<ShareDesign,{format:'sinking-star-project'}>){
  return (typeof document.title==='string'&&document.title.trim())||titleFromFilename(file)||document.name;
}

export class HomeLibrary {
  private unrecorded = new Set<string>();
  private files = new Map<string,string>();
  private index = new Map<string,{signature:string; row:HomeProject; document:ShareDesign}>();
  private summaries = new Map<string,{signature:string;row:HomeProject;directory:HomeDirectory}>();
  private writes = Promise.resolve();
  constructor(private readonly folder:string,private readonly workspace:()=>string,
    private readonly locations={resolve:(file:string)=>file,identity:(file:string)=>file}){}
  movedPath(file:string){return this.locations.resolve(file);}
  async settings():Promise<Metadata>{
    let text:string;
    try{ text=await fs.readFile(path.join(this.folder,'library.json'),'utf8'); }
    catch(error){
      if((error as NodeJS.ErrnoException).code==='ENOENT')return {roots:[],recent:[]};
      throw Error(indexReadError,{cause:error});
    }
    try{
      const value=JSON.parse(text);
      if(!value||typeof value!=='object'||(!('roots' in value)&&!('recent' in value)))throw Error(indexReadError);
      const locations=(files:unknown=[])=>{
        if(!Array.isArray(files)||files.some(file=>typeof file!=='string'||!file.trim()||file.includes('\0')))throw Error(indexReadError);
        return [...new Set(files.map(file=>this.movedPath(file)))];
      };
      return {...value,roots:locations(value.roots),recent:locations(value.recent)};
    }catch(error){throw Error(indexReadError,{cause:error});}
  }
  // Serialize the read too. A failed write must not make a retry look like a no-op.
  private change(fn:(current:Metadata)=>Metadata){
    const next=this.writes.then(async()=>{
      const current=await this.settings(),updated=fn(current);
      if(updated!==current){
        try{await atomicWrite(path.join(this.folder,'library.json'),JSON.stringify(updated));}
        catch(error){throw Error(indexWriteError,{cause:error});}
      }
    });
    this.writes=next.catch(()=>{});
    return next;
  }
  async addRoot(root:string){
    const location=await fs.realpath(root);
    await this.change(s=>s.roots.includes(location)?s:{...s,roots:[...s.roots,location]});
  }
  async remember(file:string){return this.record(file,false);}
  // The document is already open or committed. Keep it accessible for this session.
  async rememberOpened(file:string){return this.record(file,true);}
  private async record(file:string,alreadyOpened:boolean){
    const resolved=await fs.realpath(file).catch(()=>path.resolve(file));
    try{
      await this.change(s=>s.recent[0]===resolved?s:{...s,recent:[resolved,...s.recent.filter(f=>f!==resolved)].slice(0,150)});
      this.unrecorded.delete(resolved);
    }catch(error){
      if(!alreadyOpened)throw error;
      this.unrecorded.add(resolved);
    }
    return this.register(resolved);
  }
  private register(file:string){const identity=this.locations.identity(file),key=digest(process.platform==='win32'?identity.toLowerCase():identity);this.files.set(key,file);return key;}
  file(key:string){const file=this.files.get(key);if(!file)throw Error('工程不在当前资料库');return file;}
  async rename(key:string,title:string){
    const name=homeTitle(title),file=this.file(key);
    const document=await this.readFile(file);
    if(document.format==='sinking-star-project')document.title=name;
    else document.name=name;
    await atomicWrite(file,projectFileText(document));
    this.index.delete(key);
    this.summaries.delete(key);
  }
  async forget(key:string){
    const file=this.file(key);
    await this.change(s=>s.recent.includes(file)?{...s,recent:s.recent.filter(value=>value!==file)}:s);
    this.unrecorded.delete(file);
    this.files.delete(key);this.index.delete(key);this.summaries.delete(key);
  }
  async readFile(file:string){
    const stat=await fs.stat(file);
    if(!stat.isFile()||stat.size>shareExpandedLimit)throw Error('工程大小无效');
    const document=JSON.parse(await fs.readFile(file,'utf8')) as ShareDesign;
    if(!document||!['sinking-star-project','sinking-star-world','sinking-star-native-world'].includes(document.format))throw Error('无法识别工程格式');
    return document.format==='sinking-star-project'?{...document,title:standaloneTitle(file,document)}:document;
  }
  async inspect(key:string){
    const file=this.file(key),stat=await fs.stat(file),signature=`${stat.mtimeMs}:${stat.size}`;
    const cached=this.index.get(key);
    if(cached?.signature===signature)return cached;
    const document=await this.readFile(file),levels=designLevels(document);
    const row={key,path:file,name:(document.format==='sinking-star-project'?document.title:undefined)||document.name||path.basename(file),count:levels.length,modified:stat.mtimeMs,
      cover:document.format==='sinking-star-project'?levels[0].id:'world',singleLevel:document.format==='sinking-star-project',directoryPending:document.format==='sinking-star-native-world'&&document.version===4&&!document.scenes};
    // Keep full documents only for the most recently accessed rows.
    const entry={signature,row,document};
    this.summaries.set(key,{signature,row,directory:{levels,groups:designGroups(document)}});
    if(stat.size<=3_000_000){
      if(this.index.size>=6)this.index.delete(this.index.keys().next().value!);
      this.index.set(key,entry);
    }
    return entry;
  }
  async list(last?:string){return (await this.scan(last)).projects;}
  private async scan(last?:string){
    let indexWarning:string|undefined;
    const settings=await this.settings().catch(():Metadata=>{
      indexWarning=indexReadError;
      return {roots:[],recent:[]};
    });
    const rows=new Map<string,HomeProject>();
    for(const file of settings.recent)this.unrecorded.delete(file);
    if(!indexWarning&&this.unrecorded.size)indexWarning='部分工程只在本次会话中登记，请检查 library.json 后重新打开或保存这些工程。';
    const recent=[...settings.recent,...this.unrecorded,...(last?[this.movedPath(last)]:[])],discovered=new Set(recent);
    for(const root of [path.join(this.workspace(),'projects'),path.join(this.workspace(),'levels'),...settings.roots]){
      for(const entry of await fs.readdir(root,{withFileTypes:true}).catch(()=>[]))if(entry.isFile()&&supported.test(entry.name))discovered.add(path.join(root,entry.name));
    }
    for(const file of discovered){
      const real=await fs.realpath(file).catch(()=>path.resolve(file)),key=this.register(real);
      try{
        const stat=await fs.stat(real),cached=this.summaries.get(key);
        rows.set(key,cached?.signature===`${stat.mtimeMs}:${stat.size}`?cached.row:(await this.inspect(key)).row);
      }
      catch(e){if(recent.includes(file)&&(e as NodeJS.ErrnoException).code==='ENOENT')rows.set(key,{key,path:file,name:path.basename(file),count:0,modified:0,cover:'world',missing:true});}
    }
    return {projects:[...rows.values()].sort((a,b)=>b.modified-a.modified),indexWarning};
  }
  async levels(key:string){return designLevels((await this.inspect(key)).document);}
  async directories(last?:string){
    const {projects,indexWarning}=await this.scan(last);
    return {projects,indexWarning,directories:Object.fromEntries(projects.filter(row=>!row.missing).map(row=>[row.key,this.summaries.get(row.key)!.directory]))};
  }
  private imagePath(key:string,level:string,custom=false){this.file(key);return path.join(this.folder,'covers',digest(key+'\0'+level)+(custom?'.cover':'.json'));}
  async thumbnail(key:string,level:string,sceneOnly=false){
    const custom=sceneOnly?null:await fs.readFile(this.imagePath(key,level,true),'utf8').catch(()=>null);
    if(custom)return {image:custom};
    const cached=await fs.readFile(this.imagePath(key,level),'utf8').then(text=>JSON.parse(text)).catch(()=>null);
    if(!cached)return null;
    const stat=await fs.stat(this.file(key));
    return cached.renderer===2&&cached.signature===`${stat.mtimeMs}:${stat.size}`&&typeof cached.image==='string'?{image:cached.image,fallback:cached.fallback===true}:null;
  }
  async thumbnailSave(key:string,level:string,thumb:SceneThumbnail,signature?:string){
    imageBytes(thumb.image);
    const stat=await fs.stat(this.file(key));
    if(signature&&signature!==`${stat.mtimeMs}:${stat.size}`)throw Error('工程已更新，请重新生成预览');
    await atomicWrite(this.imagePath(key,level,!signature),signature?JSON.stringify({signature,renderer:2,image:thumb.image,fallback:thumb.fallback===true}):thumb.image);
  }
}

export function imageBytes(image:string,limit=coverLimit){
  if(typeof image!=='string'||image.length>Math.ceil(limit/3)*4+32||!/^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(image))throw Error('预览图片无效或过大');
  const bytes=Buffer.from(image.slice(image.indexOf(',')+1),'base64');
  if(bytes.length>limit||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('不是有效的 WebP 图片');
  return bytes;
}
