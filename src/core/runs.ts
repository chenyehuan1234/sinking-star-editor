import {scopedSequences} from '../presentation';
import type{WorldProject,WorldLevel,WorldIssue,RunRequest}from'../shared';import{sha256}from'./package';import{newWorld,worldNameLimit}from'./world';
import type {EntityFile} from './entities';
import type {PropertyCodec} from './properties';

export function runExitDependencies(world:WorldProject){
 return new Set(['intro','overworld',...world.levels.flatMap(l=>[l.id,l.project.name,l.project.template,'ed_'+world.id+'_'+l.id])]);
}

export function outOfScopeExits(codec:PropertyCodec,file:EntityFile,level:WorldLevel,allowed:ReadonlySet<string>):WorldIssue[]{
 const issues:WorldIssue[]=[];
 for(const entity of file.records){
  if(entity.type!=='Door')continue;
  for(const field of ['target_level','switch_to_level_set']){
   const name=String(codec.get(entity,field,''));
   if(name&&!allowed.has(name))issues.push({severity:'error',levelId:level.id,entityId:entity.id,message:level.title+'：出口依赖范围外关卡 '+name+'，请加入测试组或修改出口'});
  }
 }
 return issues;
}
export function levelSelectionMap(levels:WorldLevel[]):WorldProject['map']{
 const cols=Math.max(1,Math.ceil(Math.sqrt(levels.length))),rows=Math.ceil(levels.length/cols),width=Math.max(10,cols*3+6),height=Math.max(10,rows*3+6);
 return {width,height,tiles:Array(width*height).fill(1),spawn:[2,2],entries:levels.map((level,i)=>({id:'entry_'+i,title:level.title,levelId:level.id,x:4+i%cols*3,y:4+Math.floor(i/cols)*3}))};
}
export function freshWorldRun(r:RunRequest){
 if(r?.start!==undefined&&(r.mode!=='world'||r.start!=='fresh'))throw Error('从头试玩只适用于整个工程');
 return r?.start==='fresh';
}
export function scopedWorld(w:WorldProject,r:RunRequest):WorldProject{
 freshWorldRun(r);
 if(!r||!['world','single','subset'].includes(r.mode)||!Array.isArray(r.levelIds))throw Error('试玩范围无效');if(r.mode==='world')return structuredClone(w);if(!r.levelIds.length||r.mode==='single'&&r.levelIds.length!==1||new Set(r.levelIds).size!==r.levelIds.length)throw Error('请选择有效的试玩关卡');
 const levels=w.levels.filter(l=>r.levelIds.includes(l.id));if(levels.length!==r.levelIds.length)throw Error('所选关卡已不存在');const result=newWorld(w.sourceHash,w.sourceBuild);result.version=3;result.id=sha256(w.id+':'+r.mode+':'+levels.map(l=>l.id).sort().join(',')).slice(0,12);const suffix=r.mode==='single'?' · 单关测试':' · 临时关卡组';
 result.name=w.name.slice(0,worldNameLimit-suffix.length).replace(/[\uD800-\uDBFF]$/,'')+suffix;
 result.levels=structuredClone(levels);result.levelGroups=w.levelGroups?.filter(g=>levels.some(l=>l.folderId===g.id)).map(g=>({...g}));
 if(r.mode==='subset'&&w.sequences)result.sequences=scopedSequences(w.sequences,new Set(r.levelIds));
 result.map=levelSelectionMap(levels);return result;
}
