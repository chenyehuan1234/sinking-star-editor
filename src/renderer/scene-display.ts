import {appearancePurpose} from '../render-purpose';
import {logicMarkerKind} from './logic-marker';
import {ordinaryChannelObject} from '../placement-edit';
import {OBJECT_BY_TYPE} from '../core/object-definitions';
import {entityKey,type ObjectKey} from '../editor-organization';
import type{EntityView,LevelView}from'../shared';import{isAdded,isScenery}from'../editor-math';
export const displayCategories=[['terrain','逻辑地形'],['terrainArt','地形外观'],['effects','环境特效'],['character','角色'],['monster','怪物'],['mechanism','机关／方块'],['water','水域'],['logic','逻辑标记'],['decoration','用户装饰'],['background','原版布景'],['helpers','远景／辅助']]as const;
export type DisplayCategory=typeof displayCategories[number][0];export interface SceneDisplay{decorationMode?:true;objects?:Record<string,{hidden?:boolean;locked?:boolean}>;isolate?:ObjectKey[];mode:'all'|'current'|'range';rangeSet?:boolean;min:number;max:number;follow:boolean;upper:'fade'|'hide';cut:boolean;categories:Record<DisplayCategory,{visible:boolean;locked:boolean}>}
export const sceneryCategories=['decoration','background','helpers','terrainArt','effects']as const;
export type SceneryVisibility=Partial<Record<typeof sceneryCategories[number],boolean>>;
export const defaultSceneryVisibility=():SceneryVisibility=>({decoration:false,background:false,helpers:false,terrainArt:true,effects:false});
export const defaultDisplay=():SceneDisplay=>({mode:'all',min:0,max:0,follow:true,upper:'fade',cut:false,categories:Object.fromEntries(displayCategories.map(([key])=>[key,{visible:key==='terrainArt'||!sceneryCategories.some(k=>k===key),locked:['background','terrainArt','effects','helpers'].includes(key)}]))as SceneDisplay['categories']});
export function helperScenery(e:EntityView){return ['effect','helper'].includes(appearancePurpose(e));}
export const decorativeType=(type:string)=>OBJECT_BY_TYPE.get(type)?.category==='decoration';
export function categoryOf(e:EntityView):DisplayCategory{if(e.generatedSurface)return 'terrain';if(logicMarkerKind(e))return 'logic';const purpose=appearancePurpose(e);return purpose==='helper'?'helpers':purpose==='effect'?'effects':purpose==='terrain-art'?'terrainArt':e.type==='Wall_Set'?'terrain':e.type==='Ocean_Map'?'water':e.type==='Guy'?'character':['Monster','Friendly_Dragon','Baby_Dragon','Egg'].includes(e.type)?'monster':isScenery(e)||decorativeType(e.type)?isAdded(e)?'decoration':'background':'mechanism';}
export const decorationCategory=(category:DisplayCategory)=>['decoration','background','terrainArt','effects'].includes(category);
export function decorationDisplay(display:SceneDisplay):SceneDisplay{
 const categories={...display.categories};
 for(const [key] of displayCategories){
  const editable=decorationCategory(key);
  categories[key]={visible:editable||categories[key].visible,locked:!editable};
 }
 return {...display,decorationMode:true,categories};
}
export function visibility(e:EntityView,d:SceneDisplay,layer:number,editLights=false):'visible'|'faded'|'hidden'{const category=categoryOf(e),c=d.categories[category]??defaultDisplay().categories[category];if(d.objects?.[entityKey(e.id)]?.hidden||d.isolate?.length&&!d.isolate.includes(entityKey(e.id))&&!['terrain','water','background','terrainArt'].includes(category))return'hidden';if(!c.visible&&!(editLights&&e.type==='Point_Light'))return'hidden';if(category==='background'&&d.cut)return'visible';return heightVisibility(e.position?.[2]??0,d,layer);}
export function heightVisibility(z:number,d:SceneDisplay,layer:number):'visible'|'faded'|'hidden'{if(d.mode==='all')return'visible';const lo=d.mode==='current'?d.follow?layer:d.min:Math.min(d.min,d.max),hi=d.mode==='current'?lo:Math.max(d.min,d.max);return z<lo-.49?'hidden':z>hi+.49?d.upper==='fade'?'faded':'hidden':'visible';}
export function canModify(e:EntityView,d:SceneDisplay,layer:number,editLights=false){return visibility(e,d,layer,editLights)==='visible'&&!objectLocked(e,d,editLights);}
export function objectLocked(e:EntityView,d:SceneDisplay,editLights=false){return Boolean(d.objects?.[entityKey(e.id)]?.locked)||
  (!(editLights&&!d.decorationMode&&e.type==='Point_Light')&&(d.categories[categoryOf(e)]??defaultDisplay().categories[categoryOf(e)]).locked);}
export function keyLocked(key:ObjectKey,d:SceneDisplay){return Boolean(d.objects?.[key]?.locked)||(key.startsWith('entry:')&&d.categories.mechanism.locked);}
export function keyVisible(key:ObjectKey,d:SceneDisplay){return !d.objects?.[key]?.hidden&&(!d.isolate?.length||d.isolate.includes(key));}
export function channelKey(value:unknown){try{return BigInt(String(value??0)).toString();}catch{return String(value);}}
export function channelHue(key:unknown){let n=0;for(const c of String(key))n=(n*31+c.charCodeAt(0))%360;return n;}
const relationCache=new WeakMap<LevelView,ReturnType<typeof buildRelations>>();
function buildRelations(level:LevelView){const byId=new Map(level.entities.map(e=>[e.id,e])),byChannel=new Map<string,EntityView[]>();for(const e of level.entities)if(ordinaryChannelObject(e)){const id=channelKey(e.nativeProperties?.find(p=>p.field.name==='flavor')?.value??0),members=byChannel.get(id)??[];members.push(e);byChannel.set(id,members);}const channels=[...byChannel].map(([id,members])=>({id,members})),references=level.entities.flatMap(e=>(e.nativeProperties??[]).filter(p=>p.field.kind==='reference'&&!['turn_order_id','transmute_stashed_turn_order_id'].includes(p.field.name)&&Number(p.value)).map(p=>({source:e,field:p.field,target:byId.get(Number(p.value)),external:level.externalTargets?.find(t=>t.id===Number(p.value)),targetId:Number(p.value)})));return{channels,references};}
export function relations(level:LevelView){let graph=relationCache.get(level);if(!graph){graph=buildRelations(level);relationCache.set(level,graph);}return graph;}

export type RelationScope='selected'|'channel'|'all';
export function relationsFor(level:LevelView,selection:number[],scope:RelationScope){
 const graph=relations(level);if(scope==='all')return graph;const chosen=new Set(selection),channels=graph.channels.filter(c=>c.members.some(e=>chosen.has(e.id)));
 if(scope==='channel')for(const channel of channels)for(const member of channel.members)chosen.add(member.id);
 return{channels,references:graph.references.filter(r=>chosen.has(r.source.id)||chosen.has(r.targetId))};
}

const terrainLocks=new WeakMap<LevelView,WeakMap<SceneDisplay,Set<string>>>();
export function terrainTouchesLocked(level:LevelView|null,display:SceneDisplay,positions:{x:number;y:number;z:number}[]){
 if(display.categories.terrain.locked)return positions.length>0;
 if(!level?.terrain?.length||!positions.length)return false;
 let displays=terrainLocks.get(level);
 if(!displays){displays=new WeakMap();terrainLocks.set(level,displays);}
 let locked=displays.get(display);
 if(!locked){
  const ids=new Set(level.entities.filter(e=>objectLocked(e,display)).map(e=>e.id));
  locked=new Set(ids.size?level.terrain.filter(c=>c.id!==undefined&&ids.has(c.id)).map(c=>[c.x,c.y,c.z-1].join(',')):[]);
  displays.set(display,locked);
 }
 return locked.size>0&&positions.some(c=>locked.has([c.x,c.y,c.z].join(',')));
}

/** Appearance is shared across scene tabs; object locks and height filters stay scene-local. */
export function restoreSceneDisplay(saved:SceneDisplay,visible:boolean|SceneryVisibility):SceneDisplay {const categories={...defaultDisplay().categories,...saved.categories};if(typeof visible==='boolean')return {...saved,categories:{...categories,background:{...categories.background,visible}}};return {...saved,categories:{...categories,...Object.fromEntries(sceneryCategories.map(k=>[k,{...categories[k],visible:visible[k]??defaultSceneryVisibility()[k]??false}]))}};}
