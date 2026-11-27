import fs from 'node:fs/promises';
import path from 'node:path';
import {Readable} from 'node:stream';
import {promisify,TextDecoder} from 'node:util';
import {crc32,inflateRaw} from 'node:zlib';
import {parseAiLevelDocument,type AiLevel,type AiLevelIssue} from '../ai-level';
import {AiLevelConversionError,buildAiLevel} from '../core/ai-level';
import {levelSelectionMap} from '../core/runs';
import {newWorld,validateWorld} from '../core/world';
import type {EditorService} from './service';

const limits={compressed:20*1024*1024,expanded:32*1024*1024,levels:200,entries:2048};
const inflate=promisify(inflateRaw);
const decode=new TextDecoder('utf-8',{fatal:true});
const fileOrder=new Intl.Collator('zh-CN',{numeric:true});
type ZipLevel={level:AiLevel;path:string;folder:string};

function checkDirectory(bytes:Buffer){
  const min=Math.max(0,bytes.length-65557);
  for(let at=bytes.length-22;at>=min;at--){
    if(bytes.readUInt32LE(at)!==0x06054b50||at+22+bytes.readUInt16LE(at+20)!==bytes.length)continue;
    const entries=bytes.readUInt16LE(at+10);
    if(bytes.readUInt16LE(at+4)||bytes.readUInt16LE(at+6)||bytes.readUInt16LE(at+8)!==entries)throw Error('请选择完整的单卷 ZIP。');
    if(entries>limits.entries)throw Error('ZIP 包内条目过多。');
    const start=bytes.readUInt32LE(at+16);
    if(start+bytes.readUInt32LE(at+12)!==at)throw Error('ZIP 目录损坏或使用了不支持的 ZIP64 格式。');
    return {start,end:at,entries};
  }
  throw Error('ZIP 文件损坏或格式不支持。');
}

export async function readAiZip(bytes:Buffer):Promise<{levels:ZipLevel[]}|{issues:AiLevelIssue[]}>{
  if(bytes.length>limits.compressed)throw Error('AI 压缩包上限为 20 MiB。');
  const header=checkDirectory(bytes);
  // Load the ZIP parser only when importing. Inflation is bounded by the checked entry size.
  const {default:openDirectory}=await import('unzipper/lib/Open/directory.js');
  const directory=await openDirectory({
    size:async()=>bytes.length,
    stream:(offset:number)=>Readable.from([bytes.subarray(offset)]),
  },{tailSize:bytes.length-header.end}).catch(()=>{throw Error('ZIP 文件损坏或格式不支持。');});
  if(directory.files.length!==header.entries)throw Error('ZIP 文件损坏或格式不支持。');
  const paths=new Map<string,string>(),files=[];
  for(const entry of directory.files){
    let decodedPath:string;
    try{decodedPath=decode.decode(entry.pathBuffer);}catch{throw Error('ZIP 文件名须使用 UTF-8。');}
    const name=decodedPath.replaceAll('\\','/').replace(/\/$/,'').normalize('NFC');
    const parts=name.split('/');
    if(!name||parts.some(part=>!part||part==='.'||part==='..'||/[<>:"|?*\x00-\x1f]/.test(part)||/[. ]$/.test(part)))return {issues:[{path:name,message:'ZIP 内有无效路径。'}]};
    if(parts.some(part=>part==='__MACOSX'||part.startsWith('.')))continue;
    const key=name.toLowerCase();
    if(paths.has(key))return {issues:[{path:name,message:'ZIP 内有重复路径。'}]};
    paths.set(key,name);
    if(entry.type==='Directory'||!name.toLowerCase().endsWith('.json'))continue;
    if(entry.flags&1||((entry.externalFileAttributes>>>16)&0xf000)===0xa000||![0,8].includes(entry.compressionMethod))return {issues:[{path:name,message:'ZIP 内有不可读取的 JSON。'}]};
    files.push({entry,name,folder:parts.slice(0,-1).join('/')});
  }
  files.sort((a,b)=>fileOrder.compare(a.name,b.name)||(a.name<b.name?-1:1));
  const levels:ZipLevel[]=[],issues:AiLevelIssue[]=[];
  let expanded=0;
  for(const {entry,name,folder} of files){
    if(issues.length>=40)break;
    expanded+=entry.uncompressedSize;
    if(expanded>limits.expanded)throw Error('ZIP 内 JSON 解压总量上限为 32 MiB。');
    const issue=(message:string)=>issues.push({path:name,message});
    const offset=entry.offsetToLocalFileHeader;
    if(offset+30>header.start||bytes.readUInt32LE(offset)!==0x04034b50||
      bytes.readUInt16LE(offset+6)!==entry.flags||bytes.readUInt16LE(offset+8)!==entry.compressionMethod){
      issue('ZIP 内 JSON 大小与目录记录不一致。');continue;
    }
    const nameLength=bytes.readUInt16LE(offset+26),start=offset+30+nameLength+bytes.readUInt16LE(offset+28);
    const end=start+entry.compressedSize;
    if(end>header.start||!entry.pathBuffer.equals(bytes.subarray(offset+30,offset+30+nameLength))){
      issue('ZIP 内 JSON 大小与目录记录不一致。');continue;
    }
    const stored=bytes.subarray(start,end);
    let contents:Buffer;
    try{contents=entry.compressionMethod===0?stored:await inflate(stored,{maxOutputLength:Math.max(1,entry.uncompressedSize)});}
    catch{issue('ZIP 内 JSON 校验失败。');continue;}
    if(contents.length!==entry.uncompressedSize||crc32(contents)!==entry.crc32){issue('ZIP 内 JSON 校验失败。');continue;}
    let text:string;
    try{text=decode.decode(contents);}catch{issue('请选择 UTF-8 编码的 JSON 文件。');continue;}
    const parsed=parseAiLevelDocument(text);
    if('issues' in parsed){
      issues.push(...parsed.issues.map(issue=>({...issue,path:name+' · '+issue.path})));
      if(issues.length>=40)break;
      continue;
    }
    if(levels.length+parsed.levels.length>limits.levels)throw Error('AI 压缩包最多导入 200 关。');
    levels.push(...parsed.levels.map(row=>({level:row.level,path:name+' · '+row.path,folder})));
  }
  if(issues.length)return {issues:issues.slice(0,40)};
  if(!levels.length)throw Error('ZIP 中没有可导入的 AI 关卡 JSON。');
  return {levels};
}

export async function loadAiZip(file:string){
  const handle=await fs.open(file,'r');
  try{
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size>limits.compressed)throw Error('AI 压缩包上限为 20 MiB。');
    const bytes=Buffer.alloc(stat.size);
    let offset=0;
    while(offset<bytes.length){
      const {bytesRead}=await handle.read(bytes,offset,bytes.length-offset,offset);
      if(!bytesRead)break;
      offset+=bytesRead;
    }
    const end=await handle.stat();
    if(offset!==stat.size||end.size!==stat.size||end.mtimeMs!==stat.mtimeMs)throw Error('ZIP 文件已变化，请重新选择。');
    return readAiZip(bytes);
  }finally{await handle.close();}
}

export async function buildAiZipWorld(title:string,levels:ZipLevel[],engine:EditorService){
  const catalog=await engine.objectCatalog();
  const world=newWorld(catalog.sourceHash,catalog.build);
  world.version=3;
  world.name=path.basename(title,path.extname(title)).trim().slice(0,100).replace(/[\uD800-\uDBFF]$/,'')||'AI 工程';
  world.levelGroups=[];
  const groups=new Map<string,string>();
  for(const [index,row] of levels.entries()){
    const id='level_'+(index+1);
    try{
      const project=buildAiLevel(row.level,id,catalog,engine.pkg,engine.codec!);
      const preview=await engine.preview(project);
      if(preview.replayIssues?.length)throw Error(preview.replayIssues.join('；'));
      if(row.folder&&!groups.has(row.folder)){
        const group='folder_'+(groups.size+1);
        groups.set(row.folder,group);
        world.levelGroups.push({id:group,title:row.folder.slice(0,100).replace(/[\uD800-\uDBFF]$/,'')});
      }
      world.levels.push({id,title:row.level.name,project,folderId:groups.get(row.folder)});
    }catch(error){
      const issue:AiLevelIssue=error instanceof AiLevelConversionError?{...error.issue,path:row.path+error.issue.path.slice(1)}
        :{path:row.path,message:error instanceof Error?error.message:String(error)};
      return {issues:[issue]};
    }
  }
  world.map=levelSelectionMap(world.levels);
  validateWorld(world);
  return {world};
}
