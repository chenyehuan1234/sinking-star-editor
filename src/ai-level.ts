export const aiLevelFormat = 'sstar-ai-level';
export const aiLevelBatchFormat = 'sstar-ai-levels';
export const aiLevelVersion = 1;
export const aiLevelLimits = {minSide:4, maxSide:64, objects:512, bytes:256 * 1024, levels:20} as const;

// Stable names describe gameplay presets rather than native record IDs or asset paths.
export const aiHeroPresets = {
  warrior:['warrior',1], thief:['thief',4], wizard:['wizard',8], cleric:['cleric',16],
  bard:['bard',64], druid:['druid',32], trader:['trader',2], castaway:['castaway',2], moonman:['moonman',128],
  'queen-warrior':['queen',257], 'queen-trader':['queen',258], 'queen-thief':['queen',260],
} as const;
export const aiBeamColors = {red:0, green:1, yellow:2, orange:3, light_blue:4, purple:5, multicolor:7, white:8, blue:9} as const;
export const aiDirections = ['N','E','S','W'] as const;
type HeroRole = keyof typeof aiHeroPresets;
type BeamColor = keyof typeof aiBeamColors;
type Direction = typeof aiDirections[number];
type Cell = [number,number];

export type AiLevelObject = {at:Cell} & (
  {type:'hero'; role:HeroRole; group?:string} |
  {type:'gate'; channel:string; inverted?:boolean} |
  {type:'switch'; channel:string} |
  {type:'beam'; color:BeamColor; facing:Direction} |
  {type:'mirror'|'magic_mirror'|'goblin'|'dragon'; facing:Direction} |
  {type:'rock'|'crystal'|'exit'|'gem'|'gem_slot'}
);
export type AiObjectType = AiLevelObject['type'];
export const aiObjectFields = {
  hero:['role','group'], rock:[], crystal:[], exit:[], gate:['channel','inverted'], switch:['channel'],
  gem:[], gem_slot:[], beam:['color','facing'], mirror:['facing'], magic_mirror:['facing'], goblin:['facing'], dragon:['facing'],
} as const satisfies Record<AiObjectType,readonly string[]>;

export interface AiLevel {
  format:typeof aiLevelFormat;
  version:typeof aiLevelVersion;
  name:string;
  grid:string[];
  objects:AiLevelObject[];
  channels?:Record<string,string>;
}

export interface AiLevelIssue {path:string; message:string; values?:string[]}
export type AiLevelCheck = {level:AiLevel; warnings:AiLevelIssue[]} | {issues:AiLevelIssue[]};
export type AiLevelDocumentCheck = {levels:{level:AiLevel;path:string}[]; warnings:AiLevelIssue[]} | {issues:AiLevelIssue[]};

const identifier = /^[a-z][a-z0-9_-]{0,23}$/;
const reserved = new Set(['constructor','prototype','__proto__']);
const isRecord = (value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const member = <T extends object>(table:T, key:unknown):key is keyof T & string=>typeof key==='string'&&Object.hasOwn(table,key);
const validId = (value:unknown):value is string=>typeof value==='string'&&identifier.test(value)&&!reserved.has(value);
const validCell = (value:unknown):value is Cell=>Array.isArray(value)&&value.length===2&&value.every(Number.isInteger);
const floorFixtures = new Set<AiObjectType>(['gem_slot','switch']);
const cellNeighbors:Partial<Record<AiObjectType,readonly AiObjectType[]>> = {
  exit:['hero','rock','crystal'],
  gem_slot:['gem','hero','rock','crystal'],
  switch:['hero','rock','crystal','gem','mirror','magic_mirror','beam'],
  gate:['exit','rock','crystal','switch'],
};
const invertedGateNeighbors = new Set<AiObjectType>(['goblin','dragon','beam']);

interface CellOccupant {type:AiObjectType; inverted:boolean}

function canShareAiCell(a:CellOccupant,b:CellOccupant) {
  return cellNeighbors[a.type]?.includes(b.type)||cellNeighbors[b.type]?.includes(a.type)||
    (a.inverted&&invertedGateNeighbors.has(b.type))||(b.inverted&&invertedGateNeighbors.has(a.type));
}

function readAiJson(text:unknown):{value:unknown}|{issues:AiLevelIssue[]} {
  if(typeof text!=='string') return {issues:[{path:'$',message:'请选择 JSON 文件或粘贴关卡文本。'}]};
  if(text.length>aiLevelLimits.bytes||new TextEncoder().encode(text).length>aiLevelLimits.bytes)
    return {issues:[{path:'$',message:'AI 关卡文本上限为 256 KiB。'}]};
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
  let batch:unknown, basePath:string;
  if(Array.isArray(raw)){
    batch=raw;basePath='$';
  }else if(isRecord(raw)&&raw.format===aiLevelBatchFormat){
    const issues:AiLevelIssue[]=[];
    if(raw.version!==aiLevelVersion)issues.push({path:'$.version',message:'目前仅支持格式版本 1。'});
    for(const key of Object.keys(raw).filter(key=>!['format','version','levels'].includes(key)).slice(0,40))
      issues.push({path:'$.'+key,message:'此版本不支持该字段。'});
    if(issues.length)return {issues};
    batch=raw.levels;basePath='$.levels';
  }else{
    const single=checkAiLevel(raw);
    return 'issues' in single?single:{levels:[{level:single.level,path:'$'}],warnings:single.warnings};
  }
  if(!Array.isArray(batch)||!batch.length||batch.length>aiLevelLimits.levels)
    return {issues:[{path:basePath,message:'一批须包含 1–{0} 个关卡。',values:[String(aiLevelLimits.levels)]}]};
  const checked:Extract<AiLevelDocumentCheck,{levels:unknown}>={levels:[],warnings:[]};
  const issues:AiLevelIssue[]=[];
  for(const [index,value] of batch.entries()){
    const path=basePath+'['+index+']', result=checkAiLevel(value,true);
    const withPath=(issue:AiLevelIssue)=>({...issue,path:path+issue.path.slice(1)});
    if('issues' in result){issues.push(...result.issues.map(withPath));continue;}
    checked.levels.push({level:result.level,path});
    checked.warnings.push(...result.warnings.map(withPath));
  }
  return issues.length?{issues:issues.slice(0,40)}:checked;
}

function checkAiLevel(raw:unknown,embedded=false):AiLevelCheck {
  const issues:AiLevelIssue[] = [];
  const warnings:AiLevelIssue[] = [];
  const fail = (path:string,message:string,...values:string[])=>{
    if(issues.length<40) issues.push({path,message,values});
  };
  if(!isRecord(raw)) return {issues:[{path:'$',message:'请输入一个有效的 JSON 对象。'}]};
  function checkFields(value:Record<string,unknown>, keys:readonly string[], path:string) {
    for(const key of Object.keys(value)) if(!keys.includes(key)) fail(`${path}.${key}`,'此版本不支持该字段。');
  }
  checkFields(raw,['format','version','name','grid','objects','channels'],'$');
  if((!embedded||Object.hasOwn(raw,'format'))&&raw.format!==aiLevelFormat) fail('$.format','格式必须为 sstar-ai-level。');
  if((!embedded||Object.hasOwn(raw,'version'))&&raw.version!==aiLevelVersion) fail('$.version','目前仅支持格式版本 1。');
  if(typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>100||/[\u0000-\u001f\u007f]/.test(raw.name))
    fail('$.name','关卡名称须为 1–100 字的单行文本。');

  const {minSide,maxSide,objects:objectLimit}=aiLevelLimits;
  const grid = Array.isArray(raw.grid)?raw.grid:[];
  const width = typeof grid[0]==='string'?grid[0].length:0;
  if(grid.length<minSide||grid.length>maxSide||width<minSide||width>maxSide) fail('$.grid','地图每边须为 4–64 格。');
  for(const [i,row] of grid.slice(0,maxSide).entries()) {
    if(typeof row!=='string'||row.length!==width) fail(`$.grid[${i}]`,'每行须为相同长度的字符串。');
    else {const column=row.search(/[^.#]/);if(column>=0) fail(`$.grid[${i}][${column}]`,'地图只允许使用 . 和 #。');}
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
  const occupied = new Map<string,CellOccupant[]>();
  const count = new Map<AiObjectType,number>();
  const linked = new Map<string,Set<string>>();
  if(!Array.isArray(raw.objects)||raw.objects.length>objectLimit) fail('$.objects','物件须为数组，最多 512 个。');
  else for(const [i,object] of raw.objects.entries()) {
    const path=`$.objects[${i}]`;
    if(!isRecord(object)||!member(aiObjectFields,object.type)) {fail(path+'.type','物件类型不在本版本的列表中。');continue;}
    const {type,at} = object;
    checkFields(object,['type','at',...aiObjectFields[type]],path);
    if(!validCell(at)||at[0]<0||at[0]>=width||at[1]<0||at[1]>=grid.length) fail(path+'.at','坐标须为地图内的 [列, 行] 整数。');
    else if(grid[at[1]]?.[at[0]]!=='.') fail(path+'.at','物件须放在 . 格。');
    else {
      const key=at.join(',');
      const previous=occupied.get(key)??[];
      const current={type,inverted:type==='gate'&&object.inverted===true};
      if(previous.some(other=>!canShareAiCell(current,other))) fail(path+'.at','格 ({0}, {1}) 存在不允许的重叠。',String(at[0]),String(at[1]));
      occupied.set(key,[...previous,current]);
    }
    if(type==='hero') {
      if(!member(aiHeroPresets,object.role)) fail(path+'.role','职业不在本版本的列表中。');
      if(Object.hasOwn(object,'group')&&!validId(object.group)) fail(path+'.group','代号须以小写字母开头，最多 24 个小写字母、数字、下划线或连字符。');
    }
    if(type==='gate'||type==='switch') {
      if(!validId(object.channel)||!channels.has(object.channel)) fail(path+'.channel','请引用 channels 中已定义的频道。');
      else {
        const types=linked.get(object.channel)??new Set();
        types.add(type);linked.set(object.channel,types);
      }
    }
    if(type==='gate'&&Object.hasOwn(object,'inverted')&&typeof object.inverted!=='boolean')
      fail(path+'.inverted','反向响应须为 true 或 false。');
    if(type==='beam'&&!member(aiBeamColors,object.color)) fail(path+'.color','光束颜色不在本版本的列表中。');
    if((aiObjectFields[type] as readonly string[]).includes('facing')&&!aiDirections.some(direction=>direction===object.facing))
      fail(path+'.facing','朝向须为 N、E、S 或 W。');
    count.set(type,(count.get(type)??0)+1);
    objects.push(object as AiLevelObject);
  }
  if(!count.get('hero')) fail('$.objects','至少需要一个角色。');
  if(count.get('exit')!==1) fail('$.objects','需要且只允许一个出口。');
  if(issues.length) return {issues};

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
  const level:AiLevel={format:aiLevelFormat,version:aiLevelVersion,name:(raw.name as string).trim(),grid:grid as string[],objects};
  if(channels.size)level.channels=Object.fromEntries(channels);
  return {level,warnings};
}

export function aiPlacementOrder(objects:AiLevelObject[]) {
  // Insert the supporting fixture before the thing resting on it, while keeping
  // the order of the characters intact for the game's character cycle.
  return [...objects.filter(o=>floorFixtures.has(o.type)),...objects.filter(o=>!floorFixtures.has(o.type))];
}
