import type {EditOp,WorldIssue,WorldLevel,WorldMap,WorldProject} from './shared';

type Header=Omit<WorldProject,'map'|'levels'>;
type LevelChange={index:number;level:WorldLevel;prefix?:number};
type MapChange={map:WorldMap;reuseTerrain:boolean;prefix?:number};
export type ValidationRequest={single:boolean}&(
  | {world:WorldProject}
  | {base:string;id:string;levels:LevelChange[];map?:MapChange;header?:Header}
);
export type ValidationResponse={issues:WorldIssue[];token?:string}|{needsWorld:true};

function operationPrefix(previous:EditOp[],operations:EditOp[]){
  if(previous.length&&previous.length<=operations.length&&
    (previous===operations||previous.every((op,i)=>op===operations[i])))return previous.length;
}

function levelChange(previous:WorldLevel,level:WorldLevel,index:number):LevelChange{
  const {project}=level,prefix=operationPrefix(previous.project.operations,project.operations);
  if(!prefix)return {index,level};
  return {index,prefix,level:{...level,project:{...project,operations:project.operations.slice(prefix)}}};
}

function mapChange(previous:WorldMap,map:WorldMap):MapChange{
  const reuseTerrain=map.tiles===previous.tiles&&map.voxels===previous.voxels&&
    ('voxels' in map)===('voxels' in previous);
  const prefix=previous.objects&&map.objects&&operationPrefix(previous.objects,map.objects);
  const changed={...map};
  if(reuseTerrain){
    changed.tiles=[];
    delete changed.voxels;
  }
  if(prefix)changed.objects=map.objects!.slice(prefix);
  return {map:changed,reuseTerrain,prefix};
}

// Only immutable references from the last acknowledged edit may be reused.
// Replacing or reordering the level directory starts a new complete snapshot.
export function validationRequest(before:WorldProject,world:WorldProject,base:string,single:boolean):ValidationRequest{
  if(before.id!==world.id||before.sourceHash!==world.sourceHash||before.sourceBuild!==world.sourceBuild||
     before.version!==world.version||!!before.native!==!!world.native||before.levels.length!==world.levels.length)
    return {world,single};
  const levels:LevelChange[]=[];
  for(let i=0;i<world.levels.length;i++){
    const old=before.levels[i],level=world.levels[i];
    if(old.id!==level.id)return {world,single};
    if(old!==level)levels.push(levelChange(old,level,i));
  }
  const {map:previous,levels:oldLevels,...oldHeader}=before;
  const {map,levels:currentLevels,...header}=world;
  const changedHeader=Object.keys(header).length!==Object.keys(oldHeader).length||
    (Object.keys(header) as (keyof Header)[]).some(key=>!(key in oldHeader)||header[key]!==oldHeader[key]);
  const change=map===previous?undefined:mapChange(previous,map);
  return {base,single,id:world.id,levels,map:change,header:changedHeader?header:undefined};
}

export function applyValidationChanges(before:WorldProject,request:Exclude<ValidationRequest,{world:WorldProject}>){
  if(before.id!==request.id||!Array.isArray(request.levels)||request.levels.length>before.levels.length)return;
  const levels=request.levels.length?before.levels.slice():before.levels;
  let last=-1;
  for(const {index,level,prefix} of request.levels){
    if(!Number.isInteger(index)||index<=last||index>=levels.length||levels[index].id!==level.id)return;
    last=index;
    if(prefix===undefined){levels[index]=level;continue;}
    const previous=levels[index].project.operations,extra=level.project.operations;
    if(previous.length!==prefix||!Array.isArray(extra))return;
    levels[index]={...level,project:{...level.project,operations:extra.length?[...previous,...extra]:previous}};
  }
  let map=request.map?.map??before.map;
  if(request.map?.reuseTerrain){
    map={...map,tiles:before.map.tiles};
    if('voxels' in before.map)map.voxels=before.map.voxels;
  }
  if(request.map?.prefix!==undefined){
    const previous=before.map.objects,extra=map.objects;
    if(!previous||previous.length!==request.map.prefix||!Array.isArray(extra))return;
    map={...map,objects:extra.length?[...previous,...extra]:previous};
  }
  const next={...(request.header??before),map,levels};
  if(next.id!==before.id||next.sourceHash!==before.sourceHash||next.sourceBuild!==before.sourceBuild||
     next.version!==before.version||!!next.native!==!!before.native)return;
  return next;
}
