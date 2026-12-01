import {performanceCapture as perf} from './performance-capture';
import type {EditorApi,EditorProject,LevelView,WorldProject} from '../shared';
import {mergePreview,type PreviewRequest} from '../preview-delta';

function appendedOperations(previous:EditorProject|undefined,project:EditorProject){
 if(!previous||previous.operations.length>=project.operations.length)return undefined;
 // Committed edits retain their prefix by reference. A reloaded or rewritten
 // project can always be sent in full.
 const keys=new Set([...Object.keys(previous),...Object.keys(project)] as (keyof EditorProject)[]);
 keys.delete('operations');keys.delete('editor');
 if([...keys].some(key=>previous[key]!==project[key]))return undefined;
 for(let i=0;i<previous.operations.length;i++)if(previous.operations[i]!==project.operations[i])return undefined;
 return project.operations.slice(previous.operations.length);
}

/** Serialize acknowledgement, never apply a response against a different scene revision. */
export class PreviewSession {
 private failure:unknown;private revision=0;private tail:Promise<unknown>=Promise.resolve();private scene='';private view:LevelView|null=null;private acknowledged:number|undefined;
 private project?:EditorProject;
 private pendingViewport?:{scene:string;world:WorldProject;superseded:boolean};
 private pendingProject?:{scene:string;superseded:boolean};
 constructor(readonly api:Pick<EditorApi,'previewUpdate'>){}
 async flush(){this.pendingViewport=undefined;this.pendingProject=undefined;await this.tail;if(this.failure)throw this.failure;}
 request(scene:string,value:{project:EditorProject}|{world:WorldProject}):Promise<LevelView>{
  // An edit seals the viewport segment before it.
  this.pendingViewport=undefined;
  this.pendingProject=undefined;
  const waiting=perf.begin();
  return this.enqueue(()=>this.update(scene,value,request=>this.api.previewUpdate(request),waiting));
 }

 requestViewport(scene:string,value:{world:WorldProject},send:EditorApi['previewUpdate']):Promise<LevelView|undefined>{
  this.pendingProject=undefined;
  if(this.pendingViewport?.scene===scene&&this.pendingViewport.world===value.world)this.pendingViewport.superseded=true;
  const pending={scene,world:value.world,superseded:false};
  this.pendingViewport=pending;
  const waiting=perf.begin();
  return this.enqueue(()=>{
   if(pending.superseded)return;
   if(this.pendingViewport===pending)this.pendingViewport=undefined;
   return this.update(scene,value,send,waiting);
  });
 }

 // Auto-refresh snapshots already contain all committed edits and only the
 // newest result is shown. Explicit parameter edits still use request().
 requestLatestProject(scene:string,project:EditorProject):Promise<LevelView|undefined>{
  this.pendingViewport=undefined;
  if(this.pendingProject?.scene===scene)this.pendingProject.superseded=true;
  const pending={scene,superseded:false};
  this.pendingProject=pending;
  const waiting=perf.begin();
  return this.enqueue(()=>{
   if(pending.superseded)return;
   if(this.pendingProject===pending)this.pendingProject=undefined;
   return this.update(scene,{project},request=>this.api.previewUpdate(request),waiting);
  });
 }

 private enqueue<T>(run:()=>T|Promise<T>):Promise<T>{
  const job=this.tail.then(run);
  this.tail=job.catch(error=>{this.failure=error;});
  return job;
 }

 private async update(scene:string,value:{project:EditorProject}|{world:WorldProject},send:EditorApi['previewUpdate'],waiting:ReturnType<typeof perf.begin>){
   const category='world' in value?'world':'normal';
   perf.end(waiting,'preview.wait',{category});
   if(this.scene!==scene){this.scene=scene;this.view=null;this.acknowledged=undefined;this.project=undefined;}
   const request:PreviewRequest={scene,revision:++this.revision,baseRevision:this.acknowledged,...value};
   const next='project' in value?value.project:undefined;
   const append=next&&appendedOperations(this.project,next),roundtrip=perf.begin();
   let delta=await send(append?{scene,revision:request.revision,baseRevision:request.baseRevision,append}:request);
   if(append&&delta.needsProject)delta=await send(request);
   perf.end(roundtrip,'preview.roundtrip',{category});
   perf.end(roundtrip,'preview.backend',{category},delta.milliseconds);
   if(roundtrip)perf.count(delta.full?'preview.full':'preview.delta',1,category);
   if(delta.scene!==scene||delta.revision!==request.revision)throw Error('预览返回了错误的场景修订');const applying=perf.begin();this.view=mergePreview(this.view,delta,this.acknowledged);perf.end(applying,'preview.apply',{category,parent:roundtrip?.id});this.acknowledged=delta.revision;this.project=next;this.failure=undefined;return this.view;
 }
}
