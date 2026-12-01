import type{EditOp,LevelView}from'./shared';
/** Property previews update overlays (channels/directions) without native compilation. */
export function optimisticPropertyDraft(level:LevelView|null,operations:EditOp[]):LevelView|null{
 const changes=new Map<number,Record<string,import('./catalog-types').NativeValue>>();for(const op of operations)if(op.kind==='properties')changes.set(op.id,{...changes.get(op.id),...op.values});
 if(!level||!changes.size)return level;return{...level,entities:level.entities.map(e=>{const values=changes.get(e.id);return values?{...e,nativeProperties:e.nativeProperties?.map(p=>Object.hasOwn(values,p.field.name)?{...p,value:values[p.field.name],defaulted:false}:p)}:e;})};
}
/** Reflect committed object edits while the native preview is in flight. */
export function optimisticObjectEdits(level:LevelView|null,operations:EditOp[]):LevelView|null{
 if(!level||!operations.length)return level;
 const changes=new Map<number,Extract<EditOp,{kind:'transform'}>>(),removed=new Set<number>();
 for(const op of operations){
   if(op.kind==='transform')changes.set(op.id,{...changes.get(op.id),...op});
   if(op.kind==='delete')removed.add(op.id);
 }
 if(!changes.size&&!removed.size)return level;
 const entities=removed.size?level.entities.filter(e=>!removed.has(e.id)):level.entities;
 return{...level,entities:changes.size?entities.map(e=>{const op=changes.get(e.id);return op?{...e,...(op.position?{position:op.position}:{}),...(op.rotation?{rotation:op.rotation,yaw:2*Math.atan2(op.rotation[2],op.rotation[3])*180/Math.PI}:{}),...(op.scale?{scale:op.scale}:{})}:e;}):entities};
}
/** Show committed single-cell edits until the matching native preview arrives. */
export function optimisticTerrainEdits(level:LevelView|null,operations:EditOp[]):LevelView|null{
 if(!level||level.overview)return level;
 const edits=new Map<string,{x:number;y:number;z:number;solid:boolean}>();
 for(const op of operations)if(op.kind==='terrain')for(const cell of op.cells)
  edits.set([cell.x,cell.y,cell.z+1].join(','),cell);
 if(!edits.size)return level;
 const existing=level.terrain??[],occupied=new Set<string>();
 let removed=false;
 const terrain=existing.filter(cell=>{
  const key=[cell.x,cell.y,cell.z].join(','),edit=edits.get(key);
  if(!edit)return true;
  occupied.add(key);
  if(edit.solid)return true;
  removed=true;
  return false;
 });
 let added=false;
 for(const [key,cell] of edits)if(cell.solid&&!occupied.has(key)){
  added=true;
  terrain.push({x:cell.x,y:cell.y,z:cell.z+1,paintable:true});
 }
 return removed||added?{...level,terrain}:level;
}

/** Native previews are IPC copies: retain unchanged heavy buffers to avoid rebuilding GPU terrain. */
export function retainSceneBuffers(previous:LevelView|null,next:LevelView|null):LevelView|null{
 if(!previous||!next||previous.name!==next.name)return next;
 const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
 return{...next,terrain:equal(previous.terrain,next.terrain)?previous.terrain:next.terrain,waters:equal(previous.waters,next.waters)?previous.waters:next.waters,camera:equal(previous.camera,next.camera)?previous.camera:next.camera};
}
