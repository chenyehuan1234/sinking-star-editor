import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {sha256} from '../core/package';
import {TestProfiles} from './test-profiles';
import {CampaignManager,type PlaytestCampaign} from './campaigns';
import {directoriesOverlap} from './game-installation';
import {locateNativeSavePath} from './native-save-path';
import type {TestContext} from '../v08-types';

const formalFolder='Order of the Sinking Star';
const originalName=Buffer.from(formalFolder);
const legacyProgram='978b302fd0952e4ea8d869553aec875d9c635278a7d0f8cdb752f5a797a370aa';
// Only verified game builds can opt into these two independent playtest features.
type GameEdit={offset:number;before:string;after:string};
interface PlaytestProfile {
 fastTime:GameEdit[];
 history:GameEdit;
}
const profiles=new Map<string,PlaytestProfile>([
 ['69ddb71fb6768a097f9bff204201f3a9ce960f1a325f5ed3a5c9160dc64a6ae8',{
  fastTime:[{offset:0xa974e,before:'7e38',after:'9090'},{offset:0x265d1e,before:'0f8e02010000',after:'909090909090'}],
  history:{offset:0x25efe1,before:'0f8484000000',after:'90e984000000'}
 }],
 ['7d7b2fcf7f8001771252d6d928be591018a360fa80374da7046f0504543a613e',{
  // Same progress field in action callback and both controller paths.
  // The second controller path jumps to the input handler on positive progress.
  fastTime:[{offset:0xb0cbe,before:'7e22',after:'9090'},
   {offset:0x271b82,before:'0f8efb000000',after:'909090909090'},
   {offset:0x271c7d,before:'0f8f05ffffff',after:'90e905ffffff'}],
  // 27506648 queues deletion on victory. In a fresh recording only, ask
  // the game's autosave writer to commit each turn, including the winning
  // turn after deletion. Normal playtests keep the stock interval of 250.
  history:{offset:0x8192a4,before:'fa000000',after:'01000000'}
 }]
]);
function matches(source:Buffer,{offset,before,after}:GameEdit){
 return before.length===after.length&&source.toString('hex',offset,offset+before.length/2)===before;
}
export const SOURCE_EXE='_editor-source.exe.disabled';
export const RUNTIME_EXE='SinkingStarPlaytest.exe';
export function isolationSupported(source:Buffer){return Boolean(locateNativeSavePath(source))||sha256(source)===legacyProgram;}
export const isolationUnavailable='无法识别当前游戏的存档路径结构，已停止试玩以保护正式存档';
export function isolatedFolder(id:string){if(!/^[a-f0-9]{12}$/.test(id))throw Error('测试存档标识无效');return 'SStar_Editor_'+id;}

export function solutionRecordingSupported(source:Buffer){
 const profile=profiles.get(sha256(source));
 return !!profile&&matches(source,profile.history);
}

export function patchSaveDirectory(source:Buffer,id:string,allowFastTime=false,recordSolution=false){
 const sourceHash=sha256(source),layout=locateNativeSavePath(source);
 if(!layout&&sourceHash!==legacyProgram)throw Error(isolationUnavailable);
 const folder=isolatedFolder(id),replacement=Buffer.from(folder),buffer=Buffer.from(source);
 if(layout){
  buffer.writeInt32LE(layout.relative,layout.displacement);
  buffer.writeUInt32LE(layout.virtualSize,layout.virtualSizeOffset);
 }
 const offset=layout?.stringOffset??source.indexOf(originalName);
 if(offset<0||source[offset+replacement.length]!==0)throw Error(isolationUnavailable);
 replacement.copy(buffer,offset);
 const changes=[{offset,length:replacement.length}];
 if(layout)changes.push({offset:layout.displacement,length:4},{offset:layout.virtualSizeOffset,length:4});
 const profile=profiles.get(sourceHash);
 const apply=({offset,after}:GameEdit)=>{
  const data=Buffer.from(after,'hex');
  data.copy(buffer,offset);changes.push({offset,length:data.length});
 };
 const fastTime=allowFastTime&&!!profile&&profile.fastTime.every(edit=>matches(source,edit));
 if(fastTime)profile.fastTime.forEach(apply);
 if(recordSolution){
  if(!profile||!matches(source,profile.history))throw Error('当前游戏版本尚未验证通关记录，暂时无法录制解法。');
  apply(profile.history);
 }
 return {buffer,folder,offset,changes,sourceHash,hash:sha256(buffer),fastTime};
}

export function reportedSavePath(output:string){
 const paths=[...output.matchAll(/^[ \t]*save_path:[ \t]*(.+)$/gm)];
 if(paths.length!==1||!output.includes('Here is the list of valid arguments'))return;
 return paths[0][1].trim();
}

export async function verifyRuntimeSavePath(file:string,testRoot:string,alias:string,saves:string){
 let output:string;
 try{
  const result=await promisify(execFile)(file,['-help'],{cwd:testRoot,windowsHide:true,timeout:10000,maxBuffer:512*1024});
  output=result.stdout;
 }catch(error){
  // The release executable exits with 1 after successfully printing help.
  const exit=error as {code?:string|number;killed?:boolean;signal?:string|null;stdout?:string};
  if(exit.code!==1||exit.killed||exit.signal||typeof exit.stdout!=='string'||!reportedSavePath(exit.stdout)){
   throw Error('试玩副本未能返回存档路径，请检查游戏副本后重试',{cause:error});
  }
  output=exit.stdout;
 }
 const reported=reportedSavePath(output);
 const normalized=(value:string)=>path.normalize(value).toLowerCase();
 if(!reported||!path.isAbsolute(reported)||normalized(reported)!==normalized(alias)||
    normalized(await fs.realpath(alias))!==normalized(await fs.realpath(saves)))throw Error('试玩副本报告的存档路径与独立目录不一致，已停止启动');
}
let knownFolder:Promise<string>|undefined;
export function savedGamesDirectory(){
 if(process.platform!=='win32')throw Error('独立试玩目前仅支持 Windows');
 return knownFolder??=promisify(execFile)('powershell.exe',['-NoProfile','-Command',`[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class SStarFolders { [DllImport("shell32.dll")] public static extern int SHGetKnownFolderPath(ref Guid id, uint flags, IntPtr token, out IntPtr path); }'; $id=[Guid]'4C5C32FF-BB9D-43B0-B5B4-2D72E54EAAA4'; $ptr=[IntPtr]::Zero; $hr=[SStarFolders]::SHGetKnownFolderPath([ref]$id,0,[IntPtr]::Zero,[ref]$ptr); if($hr -ne 0){throw 'Cannot resolve SavedGames'}; try{[Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringUni($ptr))}finally{[Runtime.InteropServices.Marshal]::FreeCoTaskMem($ptr)}`],{windowsHide:true}).then(r=>{const p=r.stdout.trim();if(!path.isAbsolute(p))throw Error('Windows 存档根路径无效');return p;}).catch(e=>{knownFolder=undefined;throw e;});
}
async function aliasTarget(alias:string){
 const link=await fs.readlink(alias);
 return path.normalize(path.toNamespacedPath(path.resolve(path.dirname(alias),link))).toLowerCase();
}
const normalizedAliasTarget=(target:string)=>path.normalize(path.toNamespacedPath(target)).toLowerCase();

export async function bindIsolatedSaves(workspace:string,id:string,folderRoot?:string,temporary=false,workspaceOrigins:readonly string[]=[]){
 const root=await fs.realpath(workspace),profileRoot=temporary?'temp-playtests':'test-profiles',profiles=path.join(root,profileRoot),profile=path.join(profiles,id);isolatedFolder(id);
 const stat=await fs.lstat(profile);if(stat.isSymbolicLink()||!stat.isDirectory()||(await fs.realpath(profile))!==profile)throw Error('测试存档目录归属无效');
 await validateSaveTree(profile);
 const metadata=JSON.parse(await fs.readFile(path.join(profile,'profile.json'),'utf8'));if(metadata.format!=='sstar-isolated-test-profile'||metadata.profile.id!==id)throw Error('不接管未登记测试存档');
 const saves=path.join(profile,'saves');await fs.mkdir(saves,{recursive:true});if((await fs.lstat(saves)).isSymbolicLink())throw Error('测试存档目标不能是链接');
 const alias=path.join(folderRoot??await savedGamesDirectory(),isolatedFolder(id));
 const current=await fs.lstat(alias).catch(error=>{if(error.code==='ENOENT')return undefined;throw error;});
 if(current){
  if(!current.isSymbolicLink())throw Error('独立存档名称已被其他目录使用，未覆盖');
  const target=await aliasTarget(alias);
  if(target!==normalizedAliasTarget(saves)){
   if(!workspaceOrigins.some(origin=>target===normalizedAliasTarget(path.join(origin,profileRoot,id,'saves'))))throw Error('独立存档名称已被其他目录使用，未覆盖');
   await fs.unlink(alias);
   await fs.symlink(saves,alias,'junction');
  }
 }else await fs.symlink(saves,alias,'junction');
 await fs.writeFile(path.join(saves,'_editor-isolation.json'),JSON.stringify({format:'sstar-save-isolation',version:1,id,workspace:root,alias},null,2),{flush:true});
 return{saves,alias,profile};
}

async function validateSaveTree(file:string){
 const stat=await fs.lstat(file);
 if(stat.isDirectory()&&!stat.isSymbolicLink()){
  for(const child of await fs.readdir(file))await validateSaveTree(path.join(file,child));
 }else if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1)throw Error('测试存档目录中存在链接或异常文件，试玩已停止');
}

type BoundPlaytest = Awaited<ReturnType<typeof bindIsolatedSaves>> & {id:string};
export async function preparePlaytestSaves(workspace:string,sourceHash:string,current:string,options:{mode?:PlaytestCampaign;temporary?:boolean;workspaceOrigins?:readonly string[];verify?:(save:BoundPlaytest)=>Promise<void>},folderRoot?:string){
 const root=await fs.realpath(workspace),savedGames=folderRoot??await savedGamesDirectory();
 const original=path.join(savedGames,formalFolder),formal=await fs.realpath(original).catch(error=>{if(error.code==='ENOENT')return original;throw error;});
 if(directoriesOverlap(root,formal))throw Error('工作区与正式存档目录重叠，试玩已停止');
 const profiles=new TestProfiles(root,options.temporary===true);
 await fs.mkdir(profiles.root,{recursive:true});
 if(await fs.realpath(profiles.root)!==profiles.root)throw Error('测试存档根目录不能是链接');
 const context:TestContext={projectId:sha256((options.workspaceOrigins?.[0]??root).toLowerCase()).slice(0,12),sourceHash,revision:'workspace-playtest',scope:{mode:'world',levelIds:[]}};
 const profile=options.temporary?await profiles.create(context,'临时试玩'):(await profiles.select(context)).compatible[0]??await profiles.create(context,'编辑器试玩');
 const bound=await bindIsolatedSaves(root,profile.id,savedGames,options.temporary,options.workspaceOrigins);

 await options.verify?.({id:profile.id,...bound});
 await profiles.prepareSettings(profile.id,original);
 const campaigns=new CampaignManager(root,bound.saves);
 await campaigns.startSharedPlaytest(current,options.temporary&&options.mode==='resume'?'fresh':options.mode);
 await profiles.used(profile.id);
 return {id:profile.id,...bound,profiles};
}

/** Caller must first verify that no game process is running. Never follow a save alias for deletion. */
export async function cleanupTemporarySaves(workspace:string,folderRoot?:string,workspaceOrigins:readonly string[]=[]){
 const manager=new TestProfiles(workspace,true),rows=await manager.list();if(!rows.length)return 0;
 const root=path.join(await fs.realpath(workspace),'temp-playtests');if((await fs.lstat(root)).isSymbolicLink())throw Error('临时目录不能是链接');
 await manager.captureIndependentSettings();let count=0;
 for(const p of rows){
  const dir=path.join(root,p.id),real=await fs.realpath(dir);if(real!==dir||(await fs.lstat(dir)).isSymbolicLink())throw Error('临时试玩目录归属无效');
  const alias=path.join(folderRoot??await savedGamesDirectory(),isolatedFolder(p.id));
  try{const stat=await fs.lstat(alias);if(!stat.isSymbolicLink())throw Error('临时存档入口被其他目录占用');const target=await aliasTarget(alias);if(![path.join(dir,'saves'),...workspaceOrigins.map(origin=>path.join(origin,'temp-playtests',p.id,'saves'))].some(folder=>normalizedAliasTarget(folder)===target))throw Error('临时存档链接目标已变化');await fs.unlink(alias);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  // Reject nested links before removing the owned session directory.
  const check=async(d:string):Promise<void>=>{for(const e of await fs.readdir(d,{withFileTypes:true})){const child=path.join(d,e.name),st=await fs.lstat(child);if(st.isSymbolicLink())throw Error('临时存档内存在链接，已保留');if(st.isDirectory())await check(child);}};await check(dir);await fs.rm(dir,{recursive:true});count++;
 }
 return count;
}
