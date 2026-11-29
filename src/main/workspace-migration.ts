import {createHash, randomUUID} from 'node:crypto';
import {constants, createReadStream} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {directoriesOverlap} from './game-installation';

export type WorkspaceMove = {id:string; from:string; to:string};
type Progress = (phase:'copy'|'verify', bytes:number, total:number)=>void;
type Entry = {name:string; directory:boolean; size:number; mtime:number; atime:number; inode:number};
const missing=(error:unknown)=>(error as NodeJS.ErrnoException).code==='ENOENT';
const samePath=(a:string,b:string)=>path.relative(a,b)==='';

export function workspaceRelative(root:string, file:string){
  if(!path.isAbsolute(file))return undefined;
  const relative=path.relative(root,file);
  return relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative)?undefined:relative;
}

export function workspacePaths(current:string, previous:readonly string[]){
  return {
    resolve(file:string){
      if(workspaceRelative(current,file)!==undefined)return file;
      for(const origin of previous){
        const relative=workspaceRelative(origin,file);
        if(relative!==undefined)return path.join(current,relative);
      }
      return file;
    },
    identity(file:string){
      const relative=workspaceRelative(current,file);
      return relative!==undefined&&previous.length?path.join(previous[0],relative):file;
    },
  };
}

async function statIfPresent(folder:string){
  try{return await fs.lstat(folder);}catch(error){if(!missing(error))throw error;}
}

async function ordinaryDirectory(folder:string){
  const info=await statIfPresent(folder);
  if(info&&(!info.isDirectory()||info.isSymbolicLink()||!samePath(await fs.realpath(folder),folder)))
    throw Error('工作区迁移需要实际文件夹，不能使用链接。');
  return info;
}

export async function defaultWorkspace(root:string, legacy?:string){
  if(legacy&&(await ordinaryDirectory(legacy).catch(()=>undefined))&&(await fs.readdir(legacy)).length)return legacy;
  return path.join(root,'workspace');
}

export function validateWorkspaceMove(move:WorkspaceMove, protectedRoots:readonly string[]){
  if(!move||!/^[a-f0-9-]{36}$/.test(move.id)||![move.from,move.to].every(p=>typeof p==='string'&&path.isAbsolute(p)&&p===path.resolve(p)&&p!==path.parse(p).root)||
    directoriesOverlap(move.from,move.to)||[move.from,move.to].some(folder=>protectedRoots.some(root=>directoriesOverlap(root,folder))))
    throw Error('工作区不能与原位置、编辑器文件、游戏目录或正式存档重叠。');
}

async function requireEmpty(folder:string){
  if(await ordinaryDirectory(folder)){
    if((await fs.readdir(folder)).length)throw Error('请选择空文件夹作为新工作区。');
    return true;
  }
  return false;
}

export async function planWorkspaceMove(from:string,to:string,protectedRoots:readonly string[]){
  const source=await fs.realpath(from).catch(error=>{if(missing(error))return path.resolve(from);throw error;});
  const target=await fs.realpath(to);
  if(samePath(source,target))return null;
  const move={id:randomUUID(),from:source,to:target};
  validateWorkspaceMove(move,protectedRoots);
  await requireEmpty(target);
  return move;
}

async function tree(folder:string, marker:string){
  const entries:Entry[]=[];
  async function visit(relative:string){
    for(const item of (await fs.readdir(path.join(folder,relative))).sort()){
      if(!relative&&item===marker)continue;
      const name=path.join(relative,item),stats=await fs.lstat(path.join(folder,name));
      if(stats.isSymbolicLink()||!(stats.isDirectory()||stats.isFile()))throw Error('工作区内含链接或特殊文件，无法安全迁移。');
      entries.push({name,directory:stats.isDirectory(),size:stats.size,mtime:stats.mtimeMs,atime:stats.atimeMs,inode:stats.ino});
      if(stats.isDirectory())await visit(name);
    }
  }
  await visit('');
  return entries;
}

async function hash(file:string){
  const digest=createHash('sha256');
  for await(const bytes of createReadStream(file))digest.update(bytes);
  return digest.digest('hex');
}

function sameTree(a:Entry[],b:Entry[],sameFiles=false){
  return a.length===b.length&&a.every(({name,directory,size,mtime,inode},i)=>{
    const other=b[i];
    return other.name===name&&other.directory===directory&&(directory||other.size===size&&(!sameFiles||other.mtime===mtime&&other.inode===inode));
  });
}

export async function moveWorkspace(move:WorkspaceMove, options:{protectedRoots:readonly string[];commit:()=>Promise<void>;progress?:Progress}){
  validateWorkspaceMove(move,options.protectedRoots);
  const {from,to,id}=move;
  const parentFrom=path.dirname(from),parentTo=path.dirname(to);
  if(!await ordinaryDirectory(parentTo)||await statIfPresent(parentFrom)&&!await ordinaryDirectory(parentFrom))throw Error('工作区上级目录无效。');
  const marker='.sstar-workspace-'+id+'.json';
  const stage=path.join(parentTo,'.sstar-copy-'+id),retired=path.join(parentFrom,'.sstar-retired-'+id);
  const signature=JSON.stringify(move);
  async function owned(folder:string){
    if(!await ordinaryDirectory(folder))return false;
    const file=path.join(folder,marker),info=await statIfPresent(file);
    return Boolean(info?.isFile()&&!info.isSymbolicLink()&&info.size<=8192&&await fs.readFile(file,'utf8')===signature);
  }
  async function removeOwned(folder:string){
    if(!await owned(folder)){
      if(await requireEmpty(folder))await fs.rmdir(folder);
      return;
    }
    for(const entry of await tree(folder,marker))if(path.dirname(entry.name)==='.')
      await fs.rm(path.join(folder,entry.name),{recursive:entry.directory});
    await fs.unlink(path.join(folder,marker));
    await fs.rmdir(folder);
  }
  async function verify(source:Entry[],target:string){
    if(!sameTree(source,await tree(target,marker)))throw Error('迁移后的文件清单与原工作区不一致。');
    const files=source.filter(entry=>!entry.directory),total=files.reduce((sum,entry)=>sum+entry.size,0);
    let checked=0;
    for(const entry of files){
      const [before,after]=await Promise.all([hash(path.join(from,entry.name)),hash(path.join(target,entry.name))]);
      if(before!==after)throw Error('迁移后的文件校验失败。');
      options.progress?.('verify',checked+=entry.size,total);
    }
    if(!sameTree(source,await tree(from,marker),true))throw Error('迁移期间原工作区发生变化，请关闭相关程序后重试。');
  }
  const source=await ordinaryDirectory(from);
  if(!await owned(to)){
    const empty=await requireEmpty(to);
    if(!source){
      if(await statIfPresent(retired)||await statIfPresent(stage))throw Error('迁移未完成，无法找到已验证的新工作区。');
      if(!empty)await fs.mkdir(to);
      await options.commit();
      return;
    }
    const entries=await tree(from,marker);
    if(!await owned(from))await fs.writeFile(path.join(from,marker),signature,{flag:'wx'});
    if(empty)await fs.rmdir(to);
    try{await fs.rename(from,to);}catch(error){
      if((error as NodeJS.ErrnoException).code!=='EXDEV')throw error;
      if(await statIfPresent(stage))await removeOwned(stage);
      const total=entries.filter(entry=>!entry.directory).reduce((sum,entry)=>sum+entry.size,0);
      const disk=await fs.statfs(parentTo);
      if(total>disk.bavail*disk.bsize)throw Error('新工作区所在磁盘空间不足，无法迁移全部文件。');
      await fs.mkdir(stage);
      await fs.writeFile(path.join(stage,marker),signature,{flag:'wx'});
      try{
        let copied=0;
        for(const entry of entries){
          const target=path.join(stage,entry.name);
          if(entry.directory)await fs.mkdir(target);
          else{
            await fs.copyFile(path.join(from,entry.name),target,constants.COPYFILE_EXCL);
            await fs.utimes(target,entry.atime/1000,entry.mtime/1000);
            options.progress?.('copy',copied+=entry.size,total);
          }
        }
        await verify(entries,stage);
        if(await statIfPresent(to))throw Error('迁移期间目标位置已被占用。');
        await fs.rename(stage,to);
      }catch(error){await removeOwned(stage).catch(()=>{});throw error;}
      if(await statIfPresent(retired))throw Error('迁移清理目录已被占用。');
      await fs.rename(from,retired);
    }
  }else if(source){
    // The destination was already promoted before a previous run stopped.
    if(!await owned(from)||await statIfPresent(retired))throw Error('旧工作区的迁移记录不匹配。');
    await verify(await tree(from,marker),to);
    await fs.rename(from,retired);
  }
  if(!await owned(to))throw Error('无法确认迁移目标的归属。');
  await options.commit();
  if(await statIfPresent(retired))await removeOwned(retired);
}

export async function clearWorkspaceMoveMarker(move:WorkspaceMove){
  const file=path.join(move.to,'.sstar-workspace-'+move.id+'.json');
  if(await fs.readFile(file,'utf8').catch(()=>null)===JSON.stringify(move))await fs.unlink(file);
}
