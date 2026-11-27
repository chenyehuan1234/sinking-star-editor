import {characterControlId} from '../character-control';
import type {LevelView} from '../shared';
import {OBJECT_BY_TYPE} from './object-definitions';

type TerrainRun=[z:number,y:number,minX:number,maxX:number];
const gameplayDefaults:Record<string,ReadonlySet<string>>={
  Guy:new Set(['turn_order','skill_flags','inventory_flags']),
  Gate:new Set(['flavor','notted','open','height','sideways','negate_direction','is_monster_gate']),
  Switch:new Set(['flavor','special_type']),
  Mirror:new Set(['is_magic','mirrorable','is_vertical','is_vertical_downward']),
  Promesst_Light:new Set(['color','vertical_up','vertical_down','reflected_vertically']),
  Fence:new Set(['blocking','is_floor']),
};

function terrainRuns(cells:NonNullable<LevelView['terrain']>):TerrainRun[]{
  const runs:TerrainRun[]=[];
  for(const {x,y,z} of [...cells].sort((a,b)=>a.z-b.z||a.y-b.y||a.x-b.x)){
    const last=runs.at(-1);
    if(last&&last[0]===z&&last[1]===y&&x<=last[3]+1)last[3]=Math.max(last[3],x);
    else runs.push([z,y,x,x]);
  }
  return runs;
}

export function levelStudyData(id:string,title:string,level:LevelView){
  const objects=level.entities.flatMap(entity=>{
    const definition=OBJECT_BY_TYPE.get(entity.type);
    if(entity.generatedSurface||!definition||['decoration','excluded','internal'].includes(definition.category))return [];
    if(entity.type==='Wall_Set'||entity.type==='Ocean_Map')return [];
    const properties=Object.fromEntries((entity.nativeProperties??[]).filter(({field,defaulted})=>!defaulted||gameplayDefaults[entity.type]?.has(field.name)).map(({field,value})=>[field.name,value]));
    return [{
      id:entity.id,type:entity.type,label:definition.label,position:entity.position,rotation:entity.rotation,
      model:entity.mesh||undefined,scale:entity.scale,properties,
      controlGroup:entity.type==='Guy'?characterControlId(entity):undefined,
      partial:entity.nativeProperties?undefined:true,
    }];
  });
  return {
    id,title,template:level.name,
    terrainRuns:terrainRuns(level.terrain??[]),
    terrainPaint:level.terrain?.flatMap(({x,y,z,colors})=>colors?[{at:[x,y,z],colors}]:[]),
    objects,water:level.waters,camera:level.camera,topology:level.topology,settings:level.levelSettings,
  };
}
