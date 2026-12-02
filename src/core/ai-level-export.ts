import {
  aiArtifacts,aiBeamColors,aiHeroPresets,aiLevelFormat,aiLevelVersion,aiSlots,aiSpawnTargets,aiWardrobeEquipment,aiWardrobeRoles,aiWaterDirections,
  type AiLayer,type AiLevel,type AiLevelObject,type AiMirrorReflection,
} from '../ai-level';
import {characterControlId} from '../character-control';
import {gateEntityDirection} from '../gate-config';
import {levelSettingsFields,type LevelSetting} from '../level-settings';
import {entityMechanismColor,mechanismHexFromTint} from '../mechanism-color';
import {defaultPrismColors} from '../prism-settings';
import type {EntityView,LevelView,Vec3} from '../shared';
import {floorFace,type TerrainPalette} from '../terrain-paint';
import {waterDirection,waterGridCellLimit,waterWet} from '../water-edit';
import {aiBeamFacingYaw,aiFacingYaw,aiMirrorYaw,aiSkippingSpeeds} from './ai-level';
import {OBJECT_BY_TYPE} from './object-definitions';

type SpatialLevel=Extract<AiLevel,{version:3}>;
type Placement=AiLevelObject extends infer T?T extends AiLevelObject?Omit<T,'at'|'z'>:never:never;
type Direction=keyof typeof aiFacingYaw;
const close=(a:number,b:number)=>Math.abs(a-b)<.001;
const validZ=(z:number)=>Number.isFinite(z)&&Math.abs(z)<9999;
const eastNorth=['E','N','W','S'] as const;
const waterSymbols=Object.fromEntries(Object.entries(aiWaterDirections).map(([key,value])=>[value,key]));
const ignoredTypes=new Set(['Wall_Set','Ocean_Map','Camera_Control','Settings']);
const gridCharacterLimit=32*1024*1024;

function keyOf<T extends string,V>(record:Record<T,V>,matches:(value:V)=>boolean):T|undefined{
  return (Object.keys(record) as T[]).find(key=>matches(record[key]));
}
function yawMatches(yaw:number,angle:number){return Math.abs(((yaw-angle+180)%360+360)%360-180)<.1;}
function direction<T extends string>(entity:EntityView,angles:Record<T,number>,offset=0){
  if(entity.rotation?.slice(0,2).some(value=>!close(value,0)))return undefined;
  return keyOf(angles,angle=>yawMatches(entity.yaw,angle+offset));
}
const nativeId=(id:number)=>'object_'+id;
const nativeProperties=(entity:EntityView)=>new Map(entity.nativeProperties?.map(({field,value})=>[field.name,value]));

/** Translate only features represented by the existing v3 importer. */
export function exportAiLevel(title:string,view:LevelView,palette:TerrainPalette={}):{level?:SpatialLevel;notes:string[]} {
  const notes:string[]=[];
  const channels=new Map<string,{key:string;color:string;gate:boolean}>();
  const groups=new Map<number,number>();
  const entities=new Map(view.entities.map(entity=>[entity.id,entity]));
  const teleportTargets=new Set(view.entities.filter(entity=>entity.type==='Teleporter').map(entity=>Number(nativeProperties(entity).get('target_id')??0)));
  const spawnTargets=new Set(view.entities.filter(entity=>entity.type==='Spawner').map(entity=>Number(nativeProperties(entity).get('spawned_entity_id')??0)));
  const elevatorEnds=new Set<number>();
  const tiltNote='旋转不在 v3 支持的方向内';
  function placement(entity:EntityView,props:Map<string,unknown>,note:(reason:string)=>void):Placement|undefined {
    const get=(key:string)=>props.get(key);
    const num=(key:string)=>Number(get(key)??0);
    const flag=(key:string)=>Boolean(num(key));
    const cardinal=()=>direction(entity,aiFacingYaw);
    const unavailable=(reason:string)=>{note(reason+'，已跳过');return undefined;};
    switch(entity.type){
      case 'Guy':{
        const role=keyOf(aiHeroPresets,([mesh,skill])=>entity.mesh===mesh&&num('skill_flags')===skill);
        if(!role)return unavailable('职业或模型没有对应预设');
        if(flag('inventory_flags'))note('初始装备需手工恢复');
        return {type:'hero',role};
      }
      case 'Gate':
      case 'Switch':{
        let gate:Extract<Placement,{type:'gate'}>|undefined;
        if(entity.type==='Gate'){
          const [x,y,z]=gateEntityDirection(entity);
          const facing=close(z,1)?'UP':close(z,-1)?'DOWN':
            eastNorth.find((_,i)=>close(x,[1,0,-1,0][i])&&close(y,[0,1,0,-1][i])&&close(z,0));
          if(!facing)return unavailable(tiltNote);
          if(flag('is_monster_gate')){
            const height=Number(get('height')??1);
            if(!(close(height,1)||close(height,1.5)&&facing==='DOWN'))return unavailable('怪物门闸高度没有对应预设');
            if(flag('open'))note('怪物门闸会使用 v3 的初始状态');
            return {type:'monster_gate',facing,...(close(height,1.5)?{gateHeight:1.5}:{}),...(flag('notted')?{inverted:true}:{})};
          }
          gate={type:'gate',channel:'',facing,...(flag('notted')?{inverted:true}:{})};
          if(flag('open')||get('height')!==undefined&&!close(num('height'),1))note('门闸会使用 v3 的一格高度和初始状态，请核对');
        }else if(flag('special_type'))return unavailable('特殊开关没有对应类型');
        const identity=String(get('flavor')??0);
        if(identity==='0')note('原生 0 号频道会重新编号，请核对未连接机关');
        const color=entityMechanismColor(entity);
        let channel=channels.get(identity);
        if(!channel){channel={key:'channel_'+(channels.size+1),color,gate:Boolean(gate)};channels.set(identity,channel);}
        else if(channel.color!==color){
          note('同频道的不同外观会统一为门闸颜色');
          if(gate&&!channel.gate)channel.color=color;
        }
        if(gate)channel.gate=true;
        return gate?{...gate,channel:channel.key}:{type:'switch',channel:channel.key};
      }
      case 'Promesst_Light':{
        if(flag('reflected_vertically'))return unavailable('原生竖向反射发射预设没有对应字段');
        const facing=flag('vertical_up')?'UP':flag('vertical_down')?'DOWN':direction(entity,aiBeamFacingYaw);
        const color=keyOf(aiBeamColors,value=>value===num('color'));
        if(!facing||!color)return unavailable('发射方向或光束颜色没有对应取值');
        return {type:'beam',facing,color};
      }
      case 'Mirror':{
        const base=direction(entity,aiMirrorYaw),facing=base??direction(entity,aiMirrorYaw,45);
        const type=flag('mirrorable')?'mirrorable_mirror':flag('is_magic')?'magic_mirror':'mirror';
        const reflection:AiMirrorReflection=flag('is_vertical')?(flag('is_vertical_downward')?'down':'up'):'horizontal';
        if(!facing||type==='mirrorable_mirror'&&reflection==='down')return unavailable('镜面朝向或反射方式没有对应取值');
        return {type,facing,...(!base?{rotate45:true}:{}),...(reflection==='horizontal'?{}:{reflection})};
      }
      case 'Rock':{
        const properties=num('properties'),type=properties===1?'crystal':'rock';
        const color=entity.tint?.some(value=>!close(value,1))?mechanismHexFromTint(entity.tint):undefined;
        if(properties===2||properties===3){
          const speed=keyOf(aiSkippingSpeeds,value=>value===num('speed_mod'));
          if(!speed)return unavailable('飞石速度没有对应预设');
          return {type:'skipping_stone',...(properties===3?{mirrorable:true}:{}),...(speed==='normal'?{}:{speed}),...(color?{color}:{})};
        }
        if(properties>1||properties<0||flag('speed_mod'))return unavailable('特殊方块或飞石状态没有对应预设');
        return {type,...(color?{color}:{})};
      }
      case 'Lily':
        if(flag('moving_direction')||flag('movement_group'))note('荷叶方向和移动组需手工恢复');
        return {type:'lily',...(flag('nonmoving')?{fixed:true}:{})};
      case 'Fence':{
        const facing=cardinal();
        if(!facing)return unavailable(tiltNote);
        if(flag('is_floor')){
          if(flag('blocking')||flag('blocks_flat_things_above'))note('水平栅栏的阻挡变体需手工恢复');
          if(entity.tint?.some(value=>!close(value,1)))note('水平栅栏颜色需手工恢复');
          return {type:'floor_fence',facing};
        }
        if(!flag('blocking')||entity.mesh!=='GAME_PROM_Bars_Straight_A')return unavailable('栅栏变体没有对应预设');
        return {type:'fence',edge:facing};
      }
      case 'Rover':{
        const facing=cardinal();
        if(!facing)return unavailable(tiltNote);
        return {type:'cart',facing,...(flag('mirrorable')?{mirrorable:true}:{})};
      }
      case 'Wardrobe':{
        const facing=cardinal(),skill=num('skill_flags'),gear=num('inventory_flags');
        const role=keyOf(aiWardrobeRoles,value=>value===skill),equipment=keyOf(aiWardrobeEquipment,value=>value===gear);
        if(!facing||!(role&&!gear||equipment&&!skill))return unavailable('衣柜的朝向或职业装备组合没有对应预设');
        return role?{type:'wardrobe',facing,role}:{type:'wardrobe',facing,equipment:equipment!};
      }
      case 'Artifact':{
        const kind=keyOf(aiArtifacts,value=>value===num('kind'));
        if(!kind)return unavailable('神器变体没有对应预设');
        if(flag('major')||kind==='prism'&&get('p3_wand_flags')!==undefined&&num('p3_wand_flags')!==defaultPrismColors)note('神器的特殊属性需手工恢复');
        return {type:'artifact',kind};
      }
      case 'Monster':{
        const facing=cardinal(),type=entity.mesh==='soko1_goblin'?'goblin':entity.mesh==='soko1_dragon'?'dragon':undefined;
        if(!facing||!type)return unavailable('怪物类型或方向没有对应预设');
        return {type,facing};
      }
      case 'Gem': return {type:'gem'};
      case 'Gem_Slot': return {type:'gem_slot'};
      case 'Teleporter':{
        const facing=cardinal(),mode=num('teleporter_type'),target=num('target_id');
        if(!facing||![0,1].includes(mode)||!target)return unavailable('传送器模式、方向或目标没有对应取值');
        const enabled=Number(get('enabled_t_target')??1);
        if(!Number.isFinite(enabled)||enabled<0||enabled>1)return unavailable('传送器启用程度超出 v3 范围');
        if(['also_discover','also_discover2','also_exist_this_group_id','gold_room_endpoint'].some(flag))note('传送器的额外发现、存在组或金色房间关系需手工恢复');
        return {type:'teleporter',id:nativeId(entity.id),target:nativeId(target),facing,
          ...(mode===1?{mode:'fast_travel'}:{}),...(enabled===1?{}:{enabled}),discovered:flag('discovered')};
      }
      case 'Marker':
        if(!teleportTargets.has(entity.id)||get('script_name')||flag('script_target_entity_id'))
          return unavailable('v3 只支持无脚本的传送落点');
        return {type:'teleport_target',id:nativeId(entity.id)};
      case 'Spawner':
        if(['gate_resetter','ocean_resetter','hardcoded_entity_id','ignore_switches','skill_flags'].some(flag))
          return unavailable('特殊重置器或职业生成器没有对应预设');
        return {type:'spawner',id:nativeId(entity.id),target:nativeId(num('spawned_entity_id'))};
      case 'Activator':{
        const facing=cardinal();
        if(!facing)return unavailable(tiltNote);
        const spawners=[...new Set(Array.from({length:16},(_,i)=>num('spawner_'+(i+1))).filter(Boolean))].map(nativeId);
        if(!spawners.length)return unavailable('激活器没有关联生成器');
        return {type:'activator',spawners,facing,discovered:flag('discovered')};
      }
      case 'Door':
        if(flag('special_door_type')||flag('enabled_state'))return unavailable('特殊或未启用的出口没有对应预设');
        if(get('target_level')||get('switch_to_level_set')||get('target_link'))note('出口会转换为本关终点，跨关链接需手工恢复');
        if(entity.nativeProperties?.some(({field,value,defaulted})=>field.name==='open'&&!defaulted&&!value))note('出口会使用 v3 的初始打开状态');
        return {type:'exit'};
      default:return unavailable('v3 暂无对应类型');
    }
  }

  const rows:{object:AiLevelObject;order:number;group:number;native:number}[]=[];
  for(const entity of view.entities){
    const category=OBJECT_BY_TYPE.get(entity.type)?.category;
    if(entity.generatedSurface||entity.type==='Stairs'||ignoredTypes.has(entity.type)||category==='decoration'||category==='excluded'||category==='internal')continue;
    const note=(reason:string)=>notes.push(`#${entity.id} ${entity.type}：${reason}`);
    if(!entity.nativeProperties||!entity.position){note('缺少可用的原生属性或坐标，已跳过');continue;}
    const props=nativeProperties(entity);
    let position=entity.position,elevator:Placement|undefined;
    if(entity.type==='Elevator_Platform'){
      const bottom=entities.get(Number(props.get('bottom_owner'))),top=entities.get(Number(props.get('top_owner')));
      const a=bottom?.position,b=top?.position;
      const lo=bottom&&nativeProperties(bottom),hi=top&&nativeProperties(top);
      const facing=bottom&&direction(bottom,aiFacingYaw);
      const start=position[2]===a?.[2]?'bottom':position[2]===b?.[2]?'top':undefined;
      if(!a||!b||!facing||!start||bottom?.type!=='Stairs'||top?.type!=='Stairs'||direction(top,aiFacingYaw)!==facing||
        !close(a[0],b[0])||!close(a[1],b[1])||!close(a[0],position[0])||!close(a[1],position[1])||
        !Number.isInteger(a[2])||!Number.isInteger(b[2])||!validZ(b[2])||b[2]<=a[2]||
        Number(lo?.get('other_end_id'))!==top.id||Number(hi?.get('other_end_id'))!==bottom.id||
        Number(lo?.get('platform_id'))!==entity.id||Number(hi?.get('platform_id'))!==entity.id){
        note('电梯上下端、朝向或平台初始位置无法转换，已跳过');continue;
      }
      const secondsPerSquare=Number(props.get('seconds_per_square')??0);
      elevator={type:'elevator',topZ:b[2],start,facing,...(secondsPerSquare>0?{secondsPerSquare}:{})};
      position=a;
      elevatorEnds.add(bottom.id);elevatorEnds.add(top.id);
    }
    const [x,y,z]=position,[col,row]=[Math.round(x),Math.round(y)];
    const scale=entity.scale??[1,1,1],half=scale.every(value=>close(value,.5));
    const slot=half&&(entity.type==='Promesst_Light'||entity.type==='Switch')
      ?keyOf(aiSlots,([dx,dy])=>close(x-col,dx)&&close(y-row,-dy)):undefined;
    if(!validZ(z)||!Number.isSafeInteger(col)||!Number.isSafeInteger(row)||!slot&&(!close(x,col)||!close(y,row))){
      note('坐标无法用 v3 的整数格或四分格表示，已跳过');continue;
    }
    const base=elevator??placement(entity,props,note);
    if(!base)continue;
    if(!slot&&!scale.every(value=>close(value,1)))note('缩放会使用 v3 预设值');
    if(Number(props.get('existence_group')??0))note('存在组关系需手工恢复');
    const group=base.type==='hero'?characterControlId(entity):0;
    if(group)groups.set(group,(groups.get(group)??0)+1);
    const at:Vec3=[col,row,z];
    const named=spawnTargets.has(entity.id)?{...base,id:nativeId(entity.id)}:base;
    const object:AiLevelObject=slot&&(named.type==='switch'||named.type==='beam')?{...named,scale:.5,slot,at}:{...named,at};
    rows.push({object,order:Number(props.get('turn_order')??0),group,native:entity.id});
  }
  for(const entity of view.entities)if(entity.type==='Stairs'&&!elevatorEnds.has(entity.id))notes.push(`#${entity.id} Stairs：独立或未配对的电梯端点已跳过。`);
  const named=new Map(rows.flatMap(row=>row.object.id?[[row.object.id,row] as const]:[]));
  const dependents=new Map<string,typeof rows>();
  const rejected=new Map<(typeof rows)[number],string>();
  const spawned=new Set<string>();
  for(const row of rows){
    const {object}=row;
    const targets=object.type==='teleporter'||object.type==='spawner'?[object.target]:object.type==='activator'?object.spawners:[];
    for(const target of targets){
      const type=named.get(target)?.object.type;
      const eligible=type&&(object.type==='teleporter'?object.id!==target&&['teleporter','teleport_target'].includes(type):
        object.type==='spawner'?aiSpawnTargets.has(type):type==='spawner');
      if(!eligible){rejected.set(row,'存在无法转换的机关目标');continue;}
      const parents=dependents.get(target)??[];parents.push(row);dependents.set(target,parents);
      if(object.type==='spawner'){
        if(spawned.has(target))rejected.set(row,'目标已绑定另一个生成器');
        else spawned.add(target);
      }
    }
  }
  for(const [row,reason] of rejected){
    notes.push(`#${row.native} ${row.object.type}：${reason}，已跳过。`);
    for(const parent of dependents.get(row.object.id??'')??[])if(!rejected.has(parent))rejected.set(parent,'关联的机关未导出');
  }
  const complete=rows.filter(row=>!rejected.has(row));
  const heroes=complete.filter(({object})=>object.type==='hero').sort((a,b)=>a.order-b.order);
  if(!heroes.length)return {notes:[...notes,'缺少可转换的角色，v3 无法导入此关。']};
  if(!complete.some(({object})=>object.type==='exit'))notes.push('没有可转换的出口，导出为草稿。');
  if(view.camera?.perScreen||view.camera?.layers?.length&&view.camera.layers.length>1||view.camera?.regions.length||
    view.camera?.controls.some(control=>control.overview))notes.push('原版分屏、镜头楼层或特殊镜头区域需手工恢复。');
  if(view.topology?.wrapping)notes.push('原版循环边界需手工恢复。');
  if(view.levelSettings&&Object.entries(view.levelSettings).some(([key,value])=>key==='spotlight'?value===true:
    value!==levelSettingsFields[key as LevelSetting]?.defaultValue))notes.push('关卡时序或光照需手工恢复。');

  const terrain=(view.terrain??[]).filter(({x,y,z})=>Number.isSafeInteger(x)&&Number.isSafeInteger(y)&&Number.isInteger(z)&&validZ(z));
  if(terrain.length!==(view.terrain?.length??0))notes.push('部分体素坐标无法用 v3 表示，已跳过。');
  const waters:{surface:NonNullable<LevelView['waters']>[number];z:number}[]=[];
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  const bounds=(x:number,y:number)=>{minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);};
  for(const {x,y} of terrain)bounds(x,y);
  for(const {object:{at:[x,y]}} of complete)bounds(x,y);
  for(const surface of view.waters??[]){
    const z=surface.gridZ??surface.z;
    if(surface.error||!Number.isSafeInteger(surface.x)||!Number.isSafeInteger(surface.y)||!Number.isInteger(z)||!validZ(z)){
      notes.push(`水域 #${surface.id} 无法恢复为整数水面，已跳过。`);continue;
    }
    let used=false;
    for(const [i,cell] of surface.cells.entries())if(waterWet(cell)){
      bounds(surface.x+i%surface.width,surface.y+Math.floor(i/surface.width));used=true;
    }
    if(used){
      waters.push({surface,z});
      if(surface.kind)notes.push(`水域 #${surface.id} 会使用 v3 的基础水域预设。`);
    }
  }
  const width=maxX-minX+1,height=maxY-minY+1;
  const solidHeights=new Set(terrain.map(({z})=>z)),waterHeights=new Set(waters.map(({z})=>z));
  if(width>=10000||height>=10000||width*height*(solidHeights.size+waterHeights.size)>gridCharacterLimit)
    return {notes:[...notes,'当前范围展开后超过 v3 可安全输出的网格大小，请缩小范围或导出原生关卡资料。']};
  const grids=new Map<number,{solid?:Buffer;water?:Buffer}>();
  function grid(z:number,field:'solid'|'water'){
    const layer=grids.get(z)??{};
    grids.set(z,layer);
    return layer[field]??=Buffer.alloc(width*height,46);
  }
  const index=(x:number,y:number)=>(maxY-y)*width+x-minX;
  const cells:NonNullable<NonNullable<SpatialLevel['terrainColors']>['cells']>=[];
  const painted=new Set<string>();
  let materials=false,faceColors=false,waterOverlap=false,unknownWater=false;
  for(const {x,y,z,colors,materials:faces} of terrain){
    grid(z,'solid')[index(x,y)]=35;
    materials||=Boolean(faces&&Object.keys(faces).length);
    if(!colors)continue;
    const at:Vec3=[x-minX,maxY-y,z];
    const {4:top,5:bottom,...sides}=colors,sideColors=new Set(Object.values(sides));
    faceColors||=Boolean(bottom&&bottom!==palette.wall)||sideColors.size>1;
    for(const [surface,color] of [['floor',top],['wall',sideColors.values().next().value]] as const){
      const key=at.join(',')+surface;
      if(color&&color!==palette[surface]&&!painted.has(key)){painted.add(key);cells.push({at,surface,color});}
    }
  }
  if(materials)notes.push('地形材质需手工恢复。');
  if(faceColors)notes.push('每格侧面合并为一种颜色，底面配色需手工恢复。');
  const waterBounds=new Map<number,{minX:number;maxX:number;minY:number;maxY:number}>();
  for(const {surface,z} of waters){
    const data=grid(z,'water');
    const range=waterBounds.get(z)??{minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity};
    waterBounds.set(z,range);
    for(const [i,cell] of surface.cells.entries())if(waterWet(cell)){
      const x=surface.x+i%surface.width,y=surface.y+Math.floor(i/surface.width),at=index(x,y);
      range.minX=Math.min(range.minX,x);range.maxX=Math.max(range.maxX,x);
      range.minY=Math.min(range.minY,y);range.maxY=Math.max(range.maxY,y);
      const direction=waterDirection(cell),symbol=direction?waterSymbols[direction]:'~';
      unknownWater||=symbol===undefined;
      const value=(symbol??'~').charCodeAt(0);
      if(data[at]===46)data[at]=value;
      else waterOverlap||=data[at]!==value;
    }
  }
  if(waterOverlap)notes.push('同格重叠的多个水流采用第一个方向。');
  if(unknownWater)notes.push('未知的原生流水方向按静水导出。');
  if([...waterBounds.values()].some(r=>(r.maxX-r.minX+1)*(r.maxY-r.minY+1)>waterGridCellLimit))
    return {notes:[...notes,'同层水域的外接矩形超过 v3 水域容量。']};
  const layers:AiLayer[]=[...grids.entries()].sort(([a],[b])=>a-b).map(([z,grid])=>{
    const lines=(data:Buffer)=>Array.from({length:height},(_,i)=>data.toString('ascii',i*width,(i+1)*width));
    return {z,...(grid.solid?{solid:lines(grid.solid)}:{}),...(grid.water?{water:lines(grid.water)}:{})};
  });
  const objects=[...heroes,...complete.filter(({object})=>object.type!=='hero')].map(({object,group}):AiLevelObject=>{
    const [x,y,z]=object.at as Vec3,at:Vec3=[x-minX,maxY-y,z];
    return object.type==='hero'&&(groups.get(group)??0)>1?{...object,at,group:'group_'+group}:{...object,at};
  });
  return {notes,level:{format:aiLevelFormat,version:aiLevelVersion,name:title.trim().slice(0,100).replace(/[\uD800-\uDBFF]$/,'')||view.name,
    size:[width,height],layers,objects,...(channels.size?{channels:Object.fromEntries([...channels.values()].map(({key,color})=>[key,color]))}:{}),
    ...(cells.length||Object.keys(palette).length?{terrainColors:{...palette,...(cells.length?{cells}:{})}}:{})}};
}
