import {validTerrainColor} from './terrain-paint';
import {levelStudyFormat} from './export-types';

export const aiLevelFormat = 'sstar-ai-level';
export const aiLevelBatchFormat = 'sstar-ai-levels';
export const aiLegacyLevelVersion = 1;
export const aiLayeredLevelVersion = 2;
export const aiLevelVersion = 3;
type AiLevelVersion = 1|2|3;
const isAiLevelVersion = (value:unknown):value is AiLevelVersion=>value===1||value===2||value===3;
const versionIssue = '支持 AI 关卡格式版本 1、2 和 3。';

// Stable names describe gameplay presets rather than native record IDs or asset paths.
export const aiHeroPresets = {
  warrior:['warrior',1], thief:['thief',4], wizard:['wizard',8], cleric:['cleric',16],
  bard:['bard',64], druid:['druid',32], trader:['trader',2], castaway:['castaway',2], moonman:['moonman',128],
  'queen-warrior':['queen',257], 'queen-trader':['queen',258], 'queen-thief':['queen',260],
} as const;
export const aiWardrobeRoles = {warrior:1,thief:4,wizard:8,cleric:16,bard:64,druid:32,sailor:1026} as const;
export const aiWardrobeEquipment = {wand:1024,torc:2048} as const;
export const aiArtifacts = {wand:0,torc:1,prism:2} as const;
export const aiBeamColors = {red:0, green:1, yellow:2, orange:3, light_blue:4, purple:5, multicolor:7, white:8, blue:9} as const;
export const aiDirections = ['N','E','S','W'] as const;
export const aiBeamDirections = [...aiDirections,'NE','NW','SW','SE'] as const;
const aiVerticalBeamDirections=['UP','DOWN'] as const;
const mirrorReflections = ['horizontal','up','down'] as const;
export type AiMirrorReflection = typeof mirrorReflections[number];
export type AiMirrorType = 'mirror'|'magic_mirror'|'mirrorable_mirror';
type HeroRole = keyof typeof aiHeroPresets;
type BeamColor = keyof typeof aiBeamColors;
type Direction = typeof aiDirections[number];
export const aiEdgeOffsets:Record<Direction,[number,number]>={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]};
export type AiBeamDirection = typeof aiBeamDirections[number]|typeof aiVerticalBeamDirections[number];
type Cell = [number,number];
type Position = Cell|[number,number,number];
export const aiGateDirections = [...aiDirections,'UP','DOWN'] as const;
export const aiSlots = {NW:[-.25,-.25],NE:[.25,-.25],SW:[-.25,.25],SE:[.25,.25]} as const;
export const aiWaterDirections = {E:1,N:2,W:3,S:4} as const;
export interface AiLayer {z:number; solid?:string[]; water?:string[]}
type AiHalfSize={scale?:0.5; slot?:keyof typeof aiSlots};
export const aiObjectZ = (object:AiLevelObject)=>object.at[2]??object.z??0;
const terrainSurfaces = ['floor','lowerFloor','wall'] as const;
export type AiTerrainSurface = typeof terrainSurfaces[number];
interface AiTerrainCellColor {at:Position;surface:AiTerrainSurface;color:string}
interface AiTerrainColors extends Partial<Record<AiTerrainSurface,string>> {cells?:AiTerrainCellColor[]}
export const aiTerrainColorKey = (surface:AiTerrainSurface,x:number,y:number)=>[surface,x,y].join(',');

export type AiLevelObject = {at:Position; z?:-1|0; id?:string} & (
  {type:'hero'; role:HeroRole; group?:string} |
  {type:'gate'; channel:string; inverted?:boolean; facing?:typeof aiGateDirections[number]} |
  {type:'monster_gate'; inverted?:boolean; facing?:typeof aiGateDirections[number]; gateHeight?:1|1.5} |
  ({type:'switch'; channel:string} & AiHalfSize) |
  ({type:'beam'; color:BeamColor; facing:AiBeamDirection} & AiHalfSize) |
  {type:'lily'; fixed?:boolean} |
  {type:AiMirrorType; facing:Direction; rotate45?:boolean; reflection?:AiMirrorReflection} |
  {type:'goblin'|'dragon'; facing:Direction} |
  {type:'fence'; edge:Direction} |
  {type:'floor_fence'; facing?:Direction} |
  {type:'cart'; facing?:Direction; mirrorable?:boolean} |
  {type:'wardrobe'; facing?:Direction} & ({role:keyof typeof aiWardrobeRoles;equipment?:never}|{equipment:keyof typeof aiWardrobeEquipment;role?:never}) |
  {type:'artifact'; kind:keyof typeof aiArtifacts} |
  {type:'rock'|'crystal';color?:string} |
  {type:'skipping_stone';color?:string;mirrorable?:boolean;speed?:'normal'|'fast'|'slow'} |
  {type:'elevator';topZ:number;start?:'bottom'|'top';secondsPerSquare?:number;facing?:Direction} |
  {type:'teleporter';id:string;target:string;mode?:'small'|'fast_travel';facing?:Direction;enabled?:number;discovered?:boolean} |
  {type:'teleport_target';id:string} |
  {type:'spawner';id:string;target:string} |
  {type:'activator';spawners:string[];facing?:Direction;discovered?:boolean} |
  {type:'exit'|'gem'|'gem_slot'}
);
export type AiObjectType = AiLevelObject['type'];
export function aiMirrorType(type:AiObjectType):type is AiMirrorType {
  return type==='mirror'||type==='magic_mirror'||type==='mirrorable_mirror';
}
export function isAiMirror(object:AiLevelObject):object is Extract<AiLevelObject,{type:AiMirrorType}> {
  return aiMirrorType(object.type);
}
export const aiObjectFields = {
  hero:['role','group'], rock:['color'], crystal:['color'], exit:[], gate:['channel','inverted','facing'], monster_gate:['inverted','facing','gateHeight'], switch:['channel','scale','slot'], lily:['fixed'],
  gem:[], gem_slot:[], beam:['color','facing','scale','slot'], mirror:['facing','rotate45','reflection'], magic_mirror:['facing','rotate45','reflection'], mirrorable_mirror:['facing','rotate45','reflection'], goblin:['facing'], dragon:['facing'], fence:['edge'], floor_fence:['facing'],
  wardrobe:['role','equipment','facing'], cart:['facing','mirrorable'], artifact:['kind'],
  skipping_stone:['color','mirrorable','speed'], elevator:['topZ','start','secondsPerSquare','facing'],
  teleporter:['target','mode','facing','enabled','discovered'], teleport_target:[], spawner:['target'], activator:['spawners','facing','discovered'],
} as const satisfies Record<AiObjectType,readonly string[]>;
const spatialObjects=new Set<AiObjectType>(['skipping_stone','elevator','teleporter','teleport_target','spawner','activator','monster_gate']);
export const aiSpawnTargets=new Set<AiObjectType>(['rock','crystal','skipping_stone','cart','gem','beam','mirror','magic_mirror','mirrorable_mirror','switch','goblin','dragon','lily','teleporter','gate','monster_gate']);
const requiredObjectIds=new Set<AiObjectType>(['teleporter','teleport_target','spawner']);

interface AiLevelCommon {
  format:typeof aiLevelFormat;
  name:string;
  terrainColors?:AiTerrainColors;
  objects:AiLevelObject[];
  channels?:Record<string,string>;
}

export type AiLevel = AiLevelCommon & (
  {version:1|2; grid:string[]; lowerGrid?:string[]} |
  {version:3; size:Cell; layers:AiLayer[]}
);

export interface AiLevelIssue {path:string; message:string; values?:string[]}
export type AiLevelCheck = {level:AiLevel; warnings:AiLevelIssue[]} | {issues:AiLevelIssue[]};
export type AiLevelDocumentCheck = {levels:{level:AiLevel;path:string}[]; warnings:AiLevelIssue[]} | {issues:AiLevelIssue[]};

const identifier = /^[a-z][a-z0-9_-]{0,23}$/;
const reserved = new Set(['constructor','prototype','__proto__']);
const isRecord = (value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const member = <T extends object>(table:T, key:unknown):key is keyof T & string=>typeof key==='string'&&Object.hasOwn(table,key);
const validId = (value:unknown):value is string=>typeof value==='string'&&identifier.test(value)&&!reserved.has(value);
const validCell = (value:unknown):value is Cell=>Array.isArray(value)&&value.length===2&&value.every(Number.isInteger);
const floorFixtures = new Set<AiObjectType>(['gem_slot','switch','floor_fence']);
const validHeight=(z:unknown):z is number=>typeof z==='number'&&Number.isFinite(z)&&Math.abs(z)<9999;
const validPosition=(at:unknown,spatial:boolean):at is Position=>spatial
  ?Array.isArray(at)&&at.length===3&&validCell(at.slice(0,2))&&validHeight(at[2])
  :validCell(at);

function readAiJson(text:unknown):{value:unknown}|{issues:AiLevelIssue[]} {
  if(typeof text!=='string') return {issues:[{path:'$',message:'请选择 JSON 文件或粘贴关卡文本。'}]};
  const trimmed = text.trim();
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n```[ \t]*$/i.exec(trimmed);
  try {return {value:JSON.parse(fenced?.[1]??trimmed)};}
  catch(error) {
    const position = /(?:position (\d+)|at line (\d+) column (\d+))/.exec(String(error));
    const before=position?.[1]===undefined?null:(fenced?.[1]??trimmed).slice(0,Number(position[1])).split('\n');
    const line=position?.[2]??(before?String(before.length):null);
    const column=position?.[3]??(before?String(before[before.length-1].length+1):null);
    return {issues:[line&&column?{path:'$',message:'JSON 语法错误，第 {0} 行、第 {1} 列。',values:[line,column]}:{path:'$',message:'请输入一个有效的 JSON 对象或数组。'}]};
  }
}

export function parseAiLevel(text:unknown):AiLevelCheck {
  const result=readAiJson(text);
  return 'issues' in result?result:checkAiLevel(result.value);
}

export function parseAiLevelDocument(text:unknown):AiLevelDocumentCheck {
  const result=readAiJson(text);
  if('issues' in result)return result;
  const raw=result.value;
  let batch:unknown, basePath:string, batchVersion:AiLevelVersion|undefined;
  if(Array.isArray(raw)){
    batch=raw;basePath='$';
  }else if(isRecord(raw)&&raw.format===aiLevelBatchFormat){
    const issues:AiLevelIssue[]=[];
    if(!isAiLevelVersion(raw.version))issues.push({path:'$.version',message:versionIssue});
    else batchVersion=raw.version;
    for(const key of Object.keys(raw).filter(key=>!['format','version','levels'].includes(key)).slice(0,40))
      issues.push({path:'$.'+key,message:'此版本不支持该字段。'});
    if(issues.length)return {issues};
    batch=raw.levels;basePath='$.levels';
  }else{
    const single=checkAiLevel(raw);
    return 'issues' in single?single:{levels:[{level:single.level,path:'$'}],warnings:single.warnings};
  }
  if(!Array.isArray(batch)||!batch.length)
    return {issues:[{path:basePath,message:'一批至少需要一个关卡。'}]};
  const checked:Extract<AiLevelDocumentCheck,{levels:unknown}>={levels:[],warnings:[]};
  const issues:AiLevelIssue[]=[];
  for(const [index,value] of batch.entries()){
    const path=basePath+'['+index+']', result=checkAiLevel(value,true,batchVersion);
    const withPath=(issue:AiLevelIssue)=>({...issue,path:path+issue.path.slice(1)});
    if('issues' in result){issues.push(...result.issues.map(withPath));continue;}
    checked.levels.push({level:result.level,path});
    checked.warnings.push(...result.warnings.map(withPath));
  }
  return issues.length?{issues:issues.slice(0,40)}:checked;
}

function checkAiLevel(raw:unknown,embedded=false,batchVersion?:AiLevelVersion):AiLevelCheck {
  const issues:AiLevelIssue[] = [];
  const warnings:AiLevelIssue[] = [];
  const fail = (path:string,message:string,...values:string[])=>{
    if(issues.length<40) issues.push({path,message,values});
  };
  if(!isRecord(raw)) return {issues:[{path:'$',message:'请输入一个有效的 JSON 对象。'}]};
  if(raw.format===levelStudyFormat)return {issues:[{path:'$.format',message:'这是供 AI 分析的关卡资料。请把它和 AI 导入提示词一起交给 AI，生成一份新的 v3 关卡 JSON 再导入。'}]};
  function checkFields(value:Record<string,unknown>, keys:readonly string[], path:string) {
    for(const key of Object.keys(value)) if(!keys.includes(key)) fail(`${path}.${key}`,'此版本不支持该字段。');
  }
  const version=raw.version??batchVersion??(embedded&&Object.hasOwn(raw,'layers')?aiLevelVersion:embedded&&Object.hasOwn(raw,'lowerGrid')?aiLayeredLevelVersion:aiLegacyLevelVersion);
  const spatial=version===aiLevelVersion, layered=version===aiLayeredLevelVersion;
  checkFields(raw,['format','version','name','objects','channels',...(spatial?['size','layers','terrainColors']:layered?['grid','lowerGrid','terrainColors']:['grid'])],'$');
  if((!embedded||Object.hasOwn(raw,'format'))&&raw.format!==aiLevelFormat) fail('$.format','格式必须为 sstar-ai-level。');
  if((!embedded||Object.hasOwn(raw,'version'))&&!isAiLevelVersion(raw.version)) fail('$.version',versionIssue);
  else if(batchVersion!==undefined&&version!==batchVersion) fail('$.version','批量中的关卡须与外层使用相同版本。');
  if(typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>100||/[\u0000-\u001f\u007f]/.test(raw.name))
    fail('$.name','关卡名称须为 1–100 字的单行文本。');

  const grid = Array.isArray(raw.grid)?raw.grid:[];
  const lowerGrid = Array.isArray(raw.lowerGrid)?raw.lowerGrid:[];
  const size=validCell(raw.size)?raw.size:[0,0];
  const width=spatial?size[0]:typeof grid[0]==='string'?grid[0].length:0;
  const height=spatial?size[1]:grid.length;
  const inBounds=([x,y]:Position)=>x>=0&&y>=0&&x<width&&y<height;
  const layers=new Map<number,AiLayer>();
  if(spatial){
    if(size.some(n=>!Number.isSafeInteger(n)||n<1))fail('$.size','地图宽和高须为正整数。');
    if(!Array.isArray(raw.layers))fail('$.layers','地形层须为数组。');
    else for(const [i,layer] of raw.layers.entries()){
      const path='$.layers['+i+']';
      if(!isRecord(layer)){fail(path,'地形层须为对象。');continue;}
      checkFields(layer,['z','solid','water'],path);
      if(!validHeight(layer.z)||!Number.isInteger(layer.z)){fail(path+'.z','地形和水面的 Z 须为有效整数。');continue;}
      if(layers.has(layer.z)){fail(path+'.z','每个 Z 只能定义一次。');continue;}
      if(!Object.hasOwn(layer,'solid')&&!Object.hasOwn(layer,'water'))fail(path,'每层至少定义地形或水面。');
      const normalized:AiLayer={z:layer.z};
      for(const field of ['solid','water'] as const){
        if(!Object.hasOwn(layer,field))continue;
        const rows=layer[field];
        if(!Array.isArray(rows)||rows.length!==height){fail(path+'.'+field,'每层的行列须与 size 一致。');continue;}
        const symbols=field==='solid'?/^[.#]+$/:/^[.~NESW]+$/;
        for(const [row,value] of rows.entries())if(typeof value!=='string'||value.length!==width||!symbols.test(value))
          fail(path+'.'+field+'['+row+']',field==='solid'?'地形行只能使用 . 和 #，且长度须与 size 一致。':'水面行只能使用 .、~、N、E、S、W，且长度须与 size 一致。');
        if(rows.every(row=>typeof row==='string'))normalized[field]=rows;
      }
      layers.set(layer.z,normalized);
    }
  }
  if(!spatial&&(!grid.length||!width))fail('$.grid','地图宽和高须为正整数。');
  if(!spatial)for(const [i,row] of grid.entries()) {
    if(typeof row!=='string'||row.length!==width) fail(`$.grid[${i}]`,'每行须为相同长度的字符串。');
    else {const column=row.search(layered?/[^.#~]/:/[^.#]/);if(column>=0) fail(`$.grid[${i}][${column}]`,layered?'上层只允许 .、# 和 ~。':'地图只允许使用 . 和 #。');}
  }
  if(layered){
    if(lowerGrid.length!==grid.length)fail('$.lowerGrid','下层地图的行数和列数须与上层相同。');
    for(const [i,row] of lowerGrid.entries()){
      if(typeof row!=='string'||row.length!==width)fail('$.lowerGrid['+i+']','下层地图的行数和列数须与上层相同。');
      else if(/[^.~]/.test(row))fail('$.lowerGrid['+i+']','下层只允许 . 和 ~。');
    }
  }

  const terrainColors:AiTerrainColors = {};
  const surfaces=spatial?(['floor','wall'] as const):terrainSurfaces;
  if((layered||spatial)&&raw.terrainColors!==undefined){
    const colors=raw.terrainColors;
    if(!isRecord(colors))fail('$.terrainColors','地形配色须为对象。');
    else {
      checkFields(colors,[...surfaces,'cells'],'$.terrainColors');
      for(const surface of surfaces){
        if(!Object.hasOwn(colors,surface))continue;
        if(!validTerrainColor(colors[surface]))fail('$.terrainColors.'+surface,'颜色须使用 #RRGGBB。');
        else terrainColors[surface]=colors[surface];
      }
      if(Object.hasOwn(colors,'cells')){
        const limit=spatial?Infinity:width*height*2;
        if(!Array.isArray(colors.cells)||colors.cells.length>limit)fail('$.terrainColors.cells','局部配色须为数组，每个地形表面只可指定一次。');
        else {
          const seen=new Set<string>();
          terrainColors.cells=[];
          for(const [i,entry] of colors.cells.entries()){
            const path='$.terrainColors.cells['+i+']';
            if(!isRecord(entry)){fail(path,'局部配色须为对象。');continue;}
            checkFields(entry,['at','surface','color'],path);
            const {at,color}=entry, surface=surfaces.find(value=>value===entry.surface);
            if(!surface)fail(path+'.surface',spatial?'涂色表面须为 floor 或 wall。':'涂色表面须为 floor、lowerFloor 或 wall。');
            if(!validTerrainColor(color))fail(path+'.color','颜色须使用 #RRGGBB。');
            if(!validPosition(at,spatial)||!inBounds(at)||spatial&&!Number.isInteger(at[2])){
              fail(path+'.at',spatial?'坐标须为地图内的 [列, 行, Z]，地形 Z 须为整数。':'坐标须为地图内的 [列, 行] 整数。');continue;
            }
            if(!surface||!validTerrainColor(color))continue;
            const [x,y,z]=at;
            const tile=spatial?layers.get(z!)?.solid?.[y]?.[x]:surface==='lowerFloor'?lowerGrid[y]?.[x]:grid[y]?.[x];
            if(tile!==(spatial||surface==='wall'?'#':'.')){fail(path+'.at','该格没有指定的地形可涂色。');continue;}
            const key=spatial?[surface,...at].join(','):aiTerrainColorKey(surface,x,y);
            if(seen.has(key)){fail(path+'.at','该地形表面已有颜色。');continue;}
            seen.add(key);terrainColors.cells.push({at,surface,color});
          }
        }
      }
    }
  }

  const channels = new Map<string,string>();
  if(raw.channels!==undefined) {
    if(!isRecord(raw.channels)) fail('$.channels','频道须为名称到 #RRGGBB 颜色的对象。');
    else for(const [channel,color] of Object.entries(raw.channels)) {
      if(!validId(channel)) fail(`$.channels.${channel}`,'代号须以小写字母开头，最多 24 个小写字母、数字、下划线或连字符。');
      else if(typeof color!=='string'||!/^#[\da-f]{6}$/i.test(color)) fail(`$.channels.${channel}`,'颜色须使用 #RRGGBB。');
      else channels.set(channel,color);
    }
  }

  const objects:AiLevelObject[] = [];
  const count = new Map<AiObjectType,number>();
  const linked = new Map<string,Set<string>>();
  const objectIds=new Map<string,AiObjectType>();
  if(!Array.isArray(raw.objects)) fail('$.objects','物件须为数组。');
  else for(const [i,object] of raw.objects.entries()) {
    const path=`$.objects[${i}]`;
    if(!isRecord(object)||!member(aiObjectFields,object.type)) {fail(path+'.type','物件类型不在本版本的列表中。');continue;}
    const {type,at} = object;
    if((type==='fence'||type==='mirrorable_mirror')&&!layered&&!spatial){fail(path+'.type','此物件需要 AI 关卡格式版本 2。');continue;}
    if(!spatial&&(type==='lily'||type==='floor_fence')){
      fail(path+'.type',type==='lily'?'荷叶需要 AI 关卡格式版本 3。':'水平栅栏需要 AI 关卡格式版本 3。');
      continue;
    }
    if(!spatial&&spatialObjects.has(type)){fail(path+'.type','此物件需要 AI 关卡格式版本 3。');continue;}
    const fields=aiObjectFields[type].filter(field=>{
      if(field==='scale'||field==='slot'||type==='gate'&&field==='facing'||
        field==='color'&&(type==='rock'||type==='crystal'))return spatial;
      return spatial||layered||(field!=='rotate45'&&field!=='reflection');
    });
    checkFields(object,['type','at','height',...layered?['z']:[],...spatial?['id']:[],...fields],path);
    if(Object.hasOwn(object,'height'))fail(path+'.height','物件不支持 height 字段。若要设置摆放高度，请在版本 3 的 at:[列,行,Z] 中填写 Z。');
    if(spatial&&(requiredObjectIds.has(type)||Object.hasOwn(object,'id'))){
      if(!validId(object.id))fail(path+'.id','代号须以小写字母开头，最多 24 个小写字母、数字、下划线或连字符。');
      else if(objectIds.has(object.id))fail(path+'.id','同一关卡的物件 ID 须唯一。');
      else objectIds.set(object.id,type);
    }
    const z=object.z===-1?-1:0;
    if(layered&&Object.hasOwn(object,'z')&&object.z!==0&&object.z!==-1)fail(path+'.z','物件 Z 须为 0（上层）或 -1（下层）。');
    if(!validPosition(at,spatial)||!inBounds(at)) fail(path+'.at',spatial?'坐标须为地图内的 [列, 行, Z]，Z 可用小数。':'坐标须为地图内的 [列, 行] 整数。');
    else if(!spatial&&(z===-1?grid[at[1]]?.[at[0]]!=='~'||lowerGrid[at[1]]?.[at[0]]!=='.':grid[at[1]]?.[at[0]]!=='.'))
      fail(path+'.at',layered?'物件须放在其高度可站立的地面上。':'物件须放在 . 格。');
    if(spatial&&(type==='beam'||type==='switch')&&(Object.hasOwn(object,'scale')||Object.hasOwn(object,'slot'))){
      if(object.scale!==0.5)fail(path+'.scale','四分格物件的 scale 须为 0.5。');
      if(!member(aiSlots,object.slot))fail(path+'.slot','四分格位置须为 NW、NE、SW 或 SE。');
    }
    if(type==='lily'&&Object.hasOwn(object,'fixed')&&typeof object.fixed!=='boolean')fail(path+'.fixed','荷叶的 fixed 须为 true 或 false。');
    if(type==='hero') {
      if(!member(aiHeroPresets,object.role)) fail(path+'.role','职业不在本版本的列表中。');
      if(Object.hasOwn(object,'group')&&!validId(object.group)) fail(path+'.group','代号须以小写字母开头，最多 24 个小写字母、数字、下划线或连字符。');
    }
    if(type==='wardrobe') {
      const hasRole=Object.hasOwn(object,'role'),hasEquipment=Object.hasOwn(object,'equipment');
      if(hasRole===hasEquipment)fail(path,'衣柜须填写 role 或 equipment 其中一项。');
      if(hasRole&&!member(aiWardrobeRoles,object.role))fail(path+'.role','职业不在原版衣柜预设列表中。');
      if(hasEquipment&&!member(aiWardrobeEquipment,object.equipment))fail(path+'.equipment','装备衣柜须选择 wand 或 torc。');
    }
    if(type==='cart'&&Object.hasOwn(object,'mirrorable')&&typeof object.mirrorable!=='boolean')
      fail(path+'.mirrorable','推车的 mirrorable 须为 true 或 false。');
    if(type==='skipping_stone'){
      if(Object.hasOwn(object,'mirrorable')&&typeof object.mirrorable!=='boolean')fail(path+'.mirrorable','飞石的 mirrorable 须为 true 或 false。');
      if(Object.hasOwn(object,'speed')&&!['normal','fast','slow'].some(value=>object.speed===value))fail(path+'.speed','飞石速度须为 normal、fast 或 slow。');
    }
    if(type==='elevator'){
      if(!validHeight(object.topZ)||!Number.isInteger(object.topZ)||!validPosition(at,true)||!Number.isInteger(at[2])||object.topZ<=at[2]!)
        fail(path+'.topZ','电梯上下端须使用整数 Z，topZ 必须高于 at 的 Z。');
      if(Object.hasOwn(object,'start')&&object.start!=='top'&&object.start!=='bottom')fail(path+'.start','电梯起始位置须为 bottom 或 top。');
      if(Object.hasOwn(object,'secondsPerSquare')&&(typeof object.secondsPerSquare!=='number'||!Number.isFinite(object.secondsPerSquare)||object.secondsPerSquare<=0||object.secondsPerSquare>100000))
        fail(path+'.secondsPerSquare','电梯每格秒数须大于 0 且不超过 100000。');
    }
    if(type==='teleporter'){
      if(Object.hasOwn(object,'mode')&&object.mode!=='small'&&object.mode!=='fast_travel')fail(path+'.mode','传送器模式须为 small 或 fast_travel。');
      if(Object.hasOwn(object,'enabled')&&(typeof object.enabled!=='number'||!Number.isFinite(object.enabled)||object.enabled<0||object.enabled>1))
        fail(path+'.enabled','传送器的启用程度须在 0 至 1 之间。');
    }
    if((type==='teleporter'||type==='activator')&&Object.hasOwn(object,'discovered')&&typeof object.discovered!=='boolean')
      fail(path+'.discovered','discovered 须为 true 或 false。');
    if(type==='artifact'&&!member(aiArtifacts,object.kind))fail(path+'.kind','神器的 kind 须为 wand、torc 或 prism。');
    if(type==='gate'||type==='switch') {
      if(!validId(object.channel)||!channels.has(object.channel)) fail(path+'.channel','请引用 channels 中已定义的频道。');
      else {
        const types=linked.get(object.channel)??new Set();
        types.add(type);linked.set(object.channel,types);
      }
    }
    const gate=type==='gate'||type==='monster_gate';
    if(gate&&Object.hasOwn(object,'inverted')&&typeof object.inverted!=='boolean')
      fail(path+'.inverted','反向响应须为 true 或 false。');
    if(type==='monster_gate'&&Object.hasOwn(object,'gateHeight')&&(object.gateHeight!==1&&object.gateHeight!==1.5||object.gateHeight===1.5&&object.facing!==undefined&&object.facing!=='DOWN'))
      fail(path+'.gateHeight','怪物门闸高度须为 1，向下开合款也可用 1.5。');
    if(type==='fence'&&!member(aiEdgeOffsets,object.edge))fail(path+'.edge','栅栏边须为 N、E、S 或 W。');
    if((layered||spatial)&&aiMirrorType(type)){
      if(Object.hasOwn(object,'rotate45')&&typeof object.rotate45!=='boolean')fail(path+'.rotate45','镜面旋转须为 true 或 false。');
      if(Object.hasOwn(object,'reflection')&&!mirrorReflections.some(mode=>mode===object.reflection))
        fail(path+'.reflection','反射方式须为 horizontal、up 或 down。');
      else if(type==='mirrorable_mirror'&&object.reflection==='down')fail(path+'.reflection','原版可镜像镜支持水平或向上反射。');
    }
    if(spatial&&(type==='rock'||type==='crystal'||type==='skipping_stone')&&Object.hasOwn(object,'color')&&!validTerrainColor(object.color))
      fail(path+'.color','方块与晶体的颜色须为 #RRGGBB。');
    if(type==='beam'&&!member(aiBeamColors,object.color)) fail(path+'.color','光束颜色不在本版本的列表中。');
    if(gate&&Object.hasOwn(object,'facing')&&!aiGateDirections.some(direction=>direction===object.facing))
      fail(path+'.facing','门闸方向须为 N、E、S、W、UP 或 DOWN。');
    const optionalFacing=['floor_fence','cart','wardrobe','teleporter','activator','elevator'].includes(type);
    const directions=type==='beam'?(spatial?[...aiBeamDirections,...aiVerticalBeamDirections]:aiBeamDirections):aiDirections;
    if(!gate&&(!optionalFacing||Object.hasOwn(object,'facing'))&&fields.includes('facing')&&!directions.some(direction=>direction===object.facing))
      fail(path+'.facing',type==='beam'?(spatial?'光束朝向须为 N、E、S、W、NE、NW、SW、SE、UP 或 DOWN。':'光束朝向须为 N、E、S、W、NE、NW、SW 或 SE。'):'朝向须为 N、E、S 或 W。');
    count.set(type,(count.get(type)??0)+1);
    objects.push(object as AiLevelObject);
  }
  if(!count.get('hero')) fail('$.objects','至少需要一个角色。');
  if(issues.length) return {issues};
  const spawned=new Set<string>();
  for(const [i,object] of objects.entries()){
    const path=`$.objects[${i}]`;
    if(object.type==='teleporter'){
      const target=objectIds.get(object.target);
      if(!validId(object.target)||object.id===object.target||target!=='teleporter'&&target!=='teleport_target')
        fail(path+'.target','传送目标须引用本关另一个传送器或传送落点的 ID。');
    }else if(object.type==='spawner'){
      const target=objectIds.get(object.target);
      if(!validId(object.target)||!target||!aiSpawnTargets.has(target))fail(path+'.target','生成器须引用本关支持重置的物件 ID。');
      else if(spawned.has(object.target))fail(path+'.target','同一物件只能绑定一个生成器。');
      else spawned.add(object.target);
    }else if(object.type==='activator'){
      if(!Array.isArray(object.spawners)||!object.spawners.length||object.spawners.length>16)
        fail(path+'.spawners','激活器须关联 1–16 个生成器。');
      else if(new Set(object.spawners).size!==object.spawners.length||!object.spawners.every(id=>validId(id)&&objectIds.get(id)==='spawner'))
        fail(path+'.spawners','激活器须引用本关不同的生成器 ID。');
    }
  }
  if(issues.length)return {issues};

  if(!count.get('exit')) warnings.push({path:'$.objects',message:'本关没有出口，可以导入为草稿，试玩前请添加出口。'});
  for(const channel of channels.keys()) {
    if(warnings.length>=40)break;
    const types=linked.get(channel);
    if(!types) warnings.push({path:`$.channels.${channel}`,message:'此频道没有被任何物件使用。'});
    else if(!types.has('gate')) warnings.push({path:`$.channels.${channel}`,message:'此频道只有开关。请核对是否缺少门闸。'});
    else if(!types.has('switch')&&!objects.some(o=>o.type==='beam'&&o.color==='red'))
      warnings.push({path:`$.channels.${channel}`,message:'此频道没有开关，且关卡没有红色开门光束。'});
  }
  if(count.get('beam')&&!count.get('gem_slot')) warnings.push({path:'$.objects',message:'有发射器，但没有宝石槽。'});
  if(count.get('gem_slot')&&!count.get('gem')) warnings.push({path:'$.objects',message:'有宝石槽，但没有宝石。'});
  const common={format:aiLevelFormat as typeof aiLevelFormat,name:(raw.name as string).trim(),objects};
  const level:AiLevel=spatial?{...common,version:aiLevelVersion,size:size as Cell,layers:[...layers.values()].sort((a,b)=>a.z-b.z)}
    :{...common,version:layered?aiLayeredLevelVersion:aiLegacyLevelVersion,grid:grid as string[],...(layered?{lowerGrid:lowerGrid as string[]}:{})};
  if(Object.keys(terrainColors).length)level.terrainColors=terrainColors;
  if(channels.size)level.channels=Object.fromEntries(channels);
  return {level,warnings};
}

export function aiPlacementOrder(objects:AiLevelObject[]) {
  // Insert the supporting fixture before the thing resting on it, while keeping
  // the order of the characters intact for the game's character cycle.
  return [...objects.filter(o=>floorFixtures.has(o.type)),...objects.filter(o=>!floorFixtures.has(o.type))];
}
