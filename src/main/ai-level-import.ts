import {parseAiLevelDocument} from '../ai-level';
import {AiLevelConversionError,buildAiLevel} from '../core/ai-level';
import {digest,encodeShare} from '../core/share';
import type {AiLevelImportResult,DownloadedLevel} from '../home-types';
import type {DownloadLibrary} from './download-library';
import type {EditorService} from './service';

export async function importAiLevel(text:unknown,connect:()=>Promise<EditorService|null>,library:DownloadLibrary,editorVersion:string):Promise<AiLevelImportResult>{
  const parsed=parseAiLevelDocument(text);
  if('issues' in parsed)return {items:[],issues:parsed.issues};
  const engine=await connect();
  if(!engine)return {items:[],issues:[{path:'$',message:'请先连接 Steam 原游戏，以转换 AI 关卡。'}]};
  const catalog=await engine.objectCatalog();
  const prepared=new Map<string,{bytes:Buffer;title:string;path:string}>();
  // Check every design before writing any library entry. Use the same identity
  // for a level imported by itself or as a member of a batch.
  for(const {level,path} of parsed.levels){
    try{
      const project=buildAiLevel(level,'ai_level',catalog,engine.pkg,engine.codec!);
      const identity=digest(JSON.stringify(project));
      if(prepared.has(identity))continue;
      project.name='level_'+identity.slice(0,12);
      const preview=await engine.preview(project);
      if(preview.replayIssues?.length)throw Error(preview.replayIssues.join('；'));
      const {bytes}=encodeShare(project,'level',editorVersion);
      prepared.set(identity,{bytes,title:level.name,path});
    }catch(error){
      if(error instanceof AiLevelConversionError){
        const issue=error.issue;
        return {items:[],issues:[{...issue,path:path+issue.path.slice(1)}]};
      }
      return {items:[],issues:[{path,message:'无法转换关卡「{0}」。{1}',values:[level.name,error instanceof Error?error.message:String(error)]}]};
    }
  }
  const items:DownloadedLevel[]=[];
  for(const {bytes,title,path} of prepared.values()){
    try{items.push(await library.saveLocal(bytes,title));}
    catch(error){return {items,issues:[{path,message:'无法将「{0}」保存到本机关卡库。{1}',values:[title,error instanceof Error?error.message:String(error)]}]};}
  }
  return {items};
}
