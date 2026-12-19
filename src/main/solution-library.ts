import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {readCampaign} from '../core/campaign';
import {recordNativeSolution,solutionFor,solutionRevision,validateSolution} from '../core/solution';
import type {PropertyCodec} from '../core/properties';
import type {EditorProject,LevelView} from '../shared';
import type {LevelSolution} from '../solution';
import {nativePlaybackSteps} from './native-solution-runtime';

const incomplete='请先通关，已有解法仍然保留。';
const pending='游戏还没有保存本次关卡记录。';
const failed='本次解法暂时无法读取。已保留原始记录和已有解法。';
type Recording={folder:string;level:string;levelKey:string;project:EditorProject;view:LevelView;codec:PropertyCodec};

async function readRecordingFile(folder:string,name:string,limit:number){
  const file=path.join(folder,name),stat=await fs.lstat(file).catch(error=>{if(error.code!=='ENOENT')throw error;return null;});
  if(!stat)return;
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>limit)throw Error('独立试玩记录无效。');
  const bytes=await fs.readFile(file),after=await fs.lstat(file);
  if(stat.mtimeMs!==after.mtimeMs||stat.size!==after.size||stat.ino!==after.ino||bytes.length!==stat.size)return;
  return {bytes,stamp:stat.mtimeMs};
}

export class SolutionLibrary {
  constructor(private readonly root:string){}
  private key(levelKey:string,revision:string){return createHash('sha256').update(JSON.stringify([levelKey,revision])).digest('hex');}
  private file(levelKey:string,revision:string){return path.join(this.root,this.key(levelKey,revision)+'.json');}

  async get(levelKey:string,project:EditorProject){
    const revision=solutionRevision(project);
    const local=await fs.readFile(this.file(levelKey,revision),'utf8').catch(error=>{
      if(error.code!=='ENOENT')throw error;
    });
    if(local){
      const content:unknown=JSON.parse(local);
      validateSolution(content);
      if(content.design===revision)return content;
    }
    return solutionFor(project);
  }

  async save(levelKey:string,solution:LevelSolution){
    validateSolution(solution);
    await this.write(this.file(levelKey,solution.design),JSON.stringify(solution));
  }

  async nativeHistory(levelKey:string,project:EditorProject){
    const key=this.key(levelKey,solutionRevision(project));
    const name=key+'.history',saved=await readRecordingFile(this.root,name,8*1024*1024);
    if(saved)return saved.bytes;
    const metadata=await readRecordingFile(this.root,'last-unreadable.json',4096);
    if(!metadata)return;
    const record=JSON.parse(metadata.bytes.toString('utf8'));
    if(!record||record.key!==key||typeof record.sha256!=='string')return;
    const previous=await readRecordingFile(this.root,'last-unreadable.history',8*1024*1024);
    if(!previous||createHash('sha256').update(previous.bytes).digest('hex')!==record.sha256)return;
    nativePlaybackSteps(previous.bytes);
    await this.write(path.join(this.root,name),previous.bytes,true);
    return previous.bytes;
  }

  private async write(file:string,data:Buffer|string,keepExisting=false){
    await fs.mkdir(this.root,{recursive:true});
    const temporary=file+'.'+randomUUID()+'.tmp';
    try{
      await fs.writeFile(temporary,data,{flag:'wx'});
      if(keepExisting){
        await fs.link(temporary,file).catch(error=>{if(error.code!=='EEXIST')throw error;});
      }else await fs.rename(temporary,file);
    }
    finally{await fs.rm(temporary,{force:true});}
  }

  private async status(folder:string,level:string){
    if(!/^ed_[\w.-]{1,108}$/.test(level))throw Error('录制关卡标识无效。');
    const status=await readRecordingFile(folder,'Status.sokoban_status',1024*1024);
    // The session starts with a fresh campaign. A victory bit always belongs to this playthrough.
    return status&&readCampaign(status.bytes).levels.some(row=>row.name===level&&(row.flags&1)!==0)?status.stamp:undefined;
  }

  private async convert(session:Recording,bytes:Buffer){
    const revision=solutionRevision(session.project);
    const replayable=(()=>{try{return nativePlaybackSteps(bytes)>0;}catch{return false;}})();
    if(replayable)await this.write(path.join(this.root,this.key(session.levelKey,revision)+'.history'),bytes);
    let solution:LevelSolution;
    try{solution=recordNativeSolution(bytes,session.view,session.codec,revision);}
    catch(error){
      const detail=error instanceof Error&&'detail' in error?error.detail:String(error);
      await this.write(path.join(this.root,'last-unreadable.history'),bytes);
      await this.write(path.join(this.root,'last-unreadable.json'),JSON.stringify({level:session.level,key:this.key(session.levelKey,revision),sha256:createHash('sha256').update(bytes).digest('hex'),detail}));
      throw Error(failed,{cause:error});
    }
    await this.save(session.levelKey,solution);
    return solution;
  }

  observe(session:Recording,ready:()=>void){
    let timer:ReturnType<typeof setTimeout>,exited=false,archiveReady=false,victoryAt:number|undefined;
    let solution:LevelSolution|undefined,stable:string|undefined,attempted:string|undefined,lastError:unknown;
    const check=async(final=false)=>{
      victoryAt??=await this.status(session.folder,session.level);
      if(victoryAt===undefined)throw Error(incomplete);
      const history=await readRecordingFile(session.folder,session.level+'.history',8*1024*1024);
      // A previous autosave can survive if the winning write failed. Never
      // promote an old snapshot merely because the game has now exited.
      if(!history||history.stamp+2000<victoryAt)throw Error(pending);
      const signature=createHash('sha256').update(history.bytes).digest('hex');
      if(!final&&stable!==signature){stable=signature;return;}
      if(attempted===signature)throw lastError;
      attempted=signature;
      try{
        solution=await this.convert(session,history.bytes);
      }catch(error){
        lastError=error;
        archiveReady=error instanceof Error&&error.message===failed;
        throw error;
      }finally{
        if(!exited&&(solution||archiveReady))ready();
      }
    };
    let checking=Promise.resolve();
    const schedule=()=>{
      if(exited||solution||archiveReady)return;
      timer=setTimeout(()=>{
        // During gameplay, the native save thread can briefly be between writes.
        checking=check().catch(()=>{}).finally(schedule);
      },300);
    };
    schedule();
    return async(normalExit:boolean)=>{
      exited=true;clearTimeout(timer);
      await checking;
      if(solution)return solution;
      if(!normalExit){
        victoryAt??=await this.status(session.folder,session.level);
        if(victoryAt===undefined)throw Error('游戏未正常退出，已有解法仍然保留。');
      }
      await check(true);
      if(!solution)throw Error(pending);
      return solution;
    };
  }
}
