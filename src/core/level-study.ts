import {characterControlId} from '../character-control';
import {levelStudyFormat} from '../export-types';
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
  const runs=terrainRuns(level.terrain??[]);
  const objectCounts:Record<string,number>={};
  for(const {type} of objects)objectCounts[type]=(objectCounts[type]??0)+1;
  const terrainLayers=[...new Set(runs.map(([z])=>z))];
  return {
    id,title,template:level.name,
    summary:{terrainLayers,objectCounts,waterCount:level.waters?.length??0,partialObjectCount:objects.filter(object=>object.partial).length},
    terrainRuns:runs,
    terrainPaint:level.terrain?.flatMap(({x,y,z,colors})=>colors?[{at:[x,y,z],colors}]:[]),
    terrainMaterials:level.terrain?.flatMap(({x,y,z,materials})=>materials?[{at:[x,y,z],materials}]:[]),
    objects,water:level.waters,camera:level.camera,topology:level.topology,settings:level.levelSettings,
  };
}

type StudyLevel=ReturnType<typeof levelStudyData>&{group?:string};
export function encodeLevelStudy(title:string,sourceBuild:string,levels:StudyLevel[]){
  const header={
    format:levelStudyFormat,version:1,title,sourceBuild,levelCount:levels.length,
    coordinates:'Native [x,y,z]: +X east, +Y north, +Z up. Entity positions are origins, not bounding boxes.',
    notes:'Static snapshots for analysis. Gameplay properties use native names and game defaults apply to absent fields. Links may leave the selection. Decoration, resource files, player saves and recorded solutions are excluded. Generate a separate sstar-ai-level version 3 document to import a new design.',
    readingGuide:{
      start:'Pick a level by id/title/group. Use summary to locate Z layers, native object types, water and objects with unavailable property decoding.',
      terrainRuns:'[topZ,y,minX,maxX] expands to all integer X values from minX through maxX inclusive. Each solid cell spans topZ-1 up to topZ. Keep levels and Z layers separate.',
      surfaces:'terrainPaint and terrainMaterials use [x,y,topZ]. Face keys 0–5 mean +X, -X, +Y, -Y, +Z, -Z. The arrays describe editor-visible face overrides, not all original template material slots.',
      objects:'id is local to the level. Match Guy.controlGroup within that level for synchronized controls. Gate/Switch properties.flavor identifies a candidate native mechanism channel. Check notted (inverted response), open (stored state) and switch special_type before inferring behavior. rotation is quaternion [x,y,z,w]. Partial objects have no decoded properties.',
      water:'cells[(y-water.y)*width+x-water.x] is the native byte at [x,y]. Bit 0 indicates water. (byte >>> 2) & 7 gives current: 0 still, 1 east, 2 north, 3 west, 4 south. gridZ is the gameplay grid height when present; z is the rendered surface.',
      cameraAndTopology:'Use camera for framing, screen and floor rules. Use topology for the level boundary and wrapping. Treat settings as configured timings and lighting values.',
      analyze:'Reconstruct each Z layer, list characters and mechanism connections with object IDs and coordinates, and flag unresolved references or partial decoding. Separate observed layout from hypotheses about reachability and solutions. Confirm behavior by playtesting.',
      adapt:'When generating a new v3 level from a native XY rectangle with outer limits minX and maxY, use col=x-minX, row=maxY-y and keep Z. Preserve overlaps as separate objects. Represent water and terrain separately. Map only supported object types and properties using the AI import prompt.',
    },
    levelIndex:levels.map(({id,title,group,summary})=>({id,title,group,...summary})),
  };
  const rows=levels.map(level=>{
    const fields=Object.entries(level).flatMap(([key,value])=>{
      if(value===undefined)return [];
      const field='      '+JSON.stringify(key)+': ';
      // Keep a terrain run or object readable on a single line.
      if(Array.isArray(value)&&value.length)return [field+'[\n'+value.map(row=>'        '+JSON.stringify(row)).join(',\n')+'\n      ]'];
      return [field+JSON.stringify(value)];
    });
    return '    {\n'+fields.join(',\n')+'\n    }';
  });
  return JSON.stringify(header,null,2).slice(0,-2)+',\n  "levels": [\n'+rows.join(',\n')+'\n  ]\n}\n';
}
