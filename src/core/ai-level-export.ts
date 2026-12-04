import {
  aiArtifacts,aiBeamColors,aiExitStates,aiGateHeight,aiHeroPresets,aiLevelFormat,aiLevelVersion,aiScreenCameraLayers,aiSlots,aiSpawnTargets,aiWardrobeEquipment,aiWardrobeRoles,aiWaterDirections,validAiLilyGroup,
  type AiBounds,type AiLayer,type AiLevel,type AiLevelObject,type AiMirrorReflection,type AiSplitScreen,type AiTiming,type AiWrappingBounds,
} from '../ai-level';
import {defaultLayerBase,validateCameraLayers} from '../camera-layers';
import {screenWrappingWarnings} from '../screen-wrapping';
import {characterControlId} from '../character-control';
import {gateEntityDirection} from '../gate-config';
import {levelSettingsFields,timingFields} from '../level-settings';
import {entityMechanismColor,mechanismHexFromTint} from '../mechanism-color';
import {defaultPrismColors} from '../prism-settings';
import type {CameraView,EntityView,LevelView,Vec3} from '../shared';
import {floorFace,type TerrainPalette} from '../terrain-paint';
import {waterDirection,waterGridCellLimit,waterWet} from '../water-edit';
import {aiBeamFacingYaw,aiBoatExitMesh,aiFacingYaw,aiMirrorYaw,aiSkippingSpeeds,rockFlipTargetFlag,rockNoRubbleFlag} from './ai-level';
import {checkpointConditionFields,OBJECT_BY_TYPE} from './object-definitions';
import {validateTopology} from './topology';

type SpatialLevel=Extract<AiLevel,{version:3}>;
type Placement=AiLevelObject extends infer T?T extends AiLevelObject?Omit<T,'at'|'z'>:never:never;
type Direction=keyof typeof aiFacingYaw;
const close=(a:number,b:number)=>Math.abs(a-b)<.001;
const validZ=(z:number)=>Number.isFinite(z)&&Math.abs(z)<9999;
const eastNorth=['E','N','W','S'] as const;
const waterSymbols=Object.fromEntries(Object.entries(aiWaterDirections).map(([key,value])=>[value,key]));
const ignoredTypes=new Set(['Wall_Set','Ocean_Map','Camera_Control','Settings','Group','Wrapping_Mask','Fog_Of_War','Fog_Of_War_Clear','Fog_Of_War_Z','Treasure','Treasure_Display']);
const auxiliaryMarkerScripts=new Set(['camera_z_lock','editor_camera_z','local_area','bark','bark_conditional','enable_other_bark_marker']);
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

function boatExits(view:LevelView,notes:string[]){
  if(view.entities.some(entity=>entity.type==='Door'))return [];
  const boats=view.entities.filter(entity=>entity.type==='Boat'&&entity.mesh===aiBoatExitMesh&&entity.position);
  if(!boats.length)return [];
  const destinations=boats.filter(entity=>Number(nativeProperties(entity).get('identity'))>0);
  const returnPoints=view.entities.filter(entity=>entity.type==='Impeller'&&entity.position);
  // Identity zero is the arrival boat in the voyage levels. A lone return
  // point can host the local exit when the source has no destination boat.
  const anchors=destinations.length?destinations:returnPoints.length===1?returnPoints:
    boats.length===1&&!returnPoints.length?boats:[];
  const solid=new Set(view.terrain?.map(({x,y,z})=>[x,y,z].join(',')));
  const starts=new Set(view.entities.filter(entity=>entity.type==='Guy'&&entity.position).map(entity=>entity.position!.join(',')));
  const exits:AiLevelObject[]=[];
  for(const anchor of anchors){
    const [x,y,z]=anchor.position!;
    const candidates:Vec3[]=[[x,y,z],[x+1,y,z],[x,y+1,z],[x-1,y,z],[x,y-1,z]];
    const at=candidates.find(([a,b,c])=>Number.isInteger(a)&&Number.isInteger(b)&&validZ(c)&&
      solid.has([a,b,c].join(','))&&!solid.has([a,b,c+1].join(','))&&!starts.has([a,b,c].join(',')));
    if(!at)continue;
    const facing=direction(anchor.type==='Boat'?anchor:boats[0],aiFacingYaw)??'E';
    exits.push({type:'exit',at,appearance:'boat',facing});
  }
  if(exits.length)notes.push(destinations.length?
    '已在目的地船或相邻的可站立码头设置船形出口。':
    returnPoints.length?'已在原版返程目标处设置船形出口，起点的船不会提前通关。':'已在船或相邻的可站立地面设置船形出口。');
  if(exits.length<anchors.length)notes.push('部分船形出口附近没有合适的站立格，需手工设置。');
  return exits;
}

function exportSplitScreen(camera:CameraView,minX:number,maxY:number,notes:string[]):AiSplitScreen|undefined {
  const {screenSize:size,margins}=camera;
  const validPair=(pair:[number,number],min:number,max:number)=>pair.every(value=>Number.isInteger(value)&&value>=min&&value<=max);
  if(!validPair(size,1,512)||!validPair(margins,0,100)||!validPair(camera.origin,-10000,10000)){
    notes.unshift('**分屏与宝石供能**　原版每屏尺寸、起点或边距超出 V3 范围，导入时会重建为单屏，宝石供能关系可能变化。');
    return;
  }
  const origin:[number,number]=[camera.origin[0]-minX,maxY-camera.origin[1]-size[1]+1];
  const split:AiSplitScreen={size:[...size],...(origin.some(Boolean)?{origin}:{}),...(margins.some(Boolean)?{margins:[...margins]}:{})};
  const floors:NonNullable<AiSplitScreen['floors']>={};
  const groundZ=camera.layers?.find(layer=>layer.kind==='ground')?.baseZ;
  if(groundZ!==undefined&&(groundZ!==0||camera.layered))floors.groundZ=groundZ;
  for(const kind of ['underground','sky'] as const){
    const layer=camera.layers?.find(value=>value.kind===kind);
    if(layer?.boundaryZ!==undefined)floors[kind]={boundaryZ:layer.boundaryZ,baseZ:layer.baseZ??defaultLayerBase[kind]};
  }
  if(Object.keys(floors).length){
    try{
      const settings=aiScreenCameraLayers({...split,floors})!;
      validateCameraLayers(settings);
      split.floors=floors;
    }catch{
      notes.push('原版楼层分界或基准 Z 超出 V3 范围，已保留水平房间网格。');
    }
  }
  return split;
}

/** Translate native scene data to the playable v3 subset. */
export function exportAiLevel(title:string,view:LevelView,palette:TerrainPalette={}):{level?:SpatialLevel;notes:string[]} {
  const notes:string[]=[];
  const campaignFeatures=new Set<string>();
  const ships=boatExits(view,notes);
  let simplifiedCheckpoints=0,detachedCheckpoints=0;
  const channels=new Map<string,{key:string;color:string;gate:boolean}>();
  const groups=new Map<number,number>();
  const entities=new Map(view.entities.map(entity=>[entity.id,entity]));
  const teleportTargets=new Set(view.entities.filter(entity=>entity.type==='Teleporter').map(entity=>Number(nativeProperties(entity).get('target_id')??0)));
  const spawnTargets=new Set(view.entities.filter(entity=>entity.type==='Spawner').map(entity=>Number(nativeProperties(entity).get('spawned_entity_id')??0)));
  const rootOwners=new Set<number>();
  for(const entity of view.entities)if(entity.type==='Fence'){
    const owner=Number(entity.nativeProperties?.find(({field})=>field.name==='belongs_to_tree')?.value??0);
    if(owner)rootOwners.add(owner);
  }
  const elevatorEnds=new Set<number>();
  const tiltNote='旋转不在 v3 支持的方向内';
  const unlocks=view.entities.filter(entity=>entity.type==='Overworld_Unlock');
  const unlockExit=!ships.length&&unlocks.length===1&&unlocks[0].mesh==='GAME_OVER_Unlock_Sphere'&&
    !view.entities.some(entity=>entity.type==='Door')&&
    view.entities.some(entity=>entity.type==='Artifact'&&entity.nativeProperties?.some(({field,value})=>field.name==='major'&&Boolean(value)))?
    unlocks[0].id:undefined;
  let hasViewScroll=false,convertedUnlock=false;
  function placement(entity:EntityView,props:Map<string,unknown>,note:(reason:string)=>void):Placement|undefined {
    const get=(key:string)=>props.get(key);
    const num=(key:string)=>Number(get(key)??0);
    const flag=(key:string)=>Boolean(num(key));
    const explicit=(key:string)=>entity.nativeProperties?.some(({field,defaulted})=>field.name===key&&!defaulted);
    const cardinal=()=>direction(entity,aiFacingYaw);
    const unavailable=(reason:string)=>{note(reason+'，已跳过');return undefined;};
    switch(entity.type){
      case 'Guy':{
        const mesh=entity.mesh==='castaway_alt'?'castaway':entity.mesh;
        const role=keyOf(aiHeroPresets,([preset,skill])=>mesh===preset&&num('skill_flags')===skill);
        if(!role)return unavailable('职业或模型没有对应预设');
        if(flag('inventory_flags'))note('初始装备需手工恢复');
        return {type:'hero',role};
      }
      case 'Gate':
      case 'Switch':{
        let gate:Extract<Placement,{type:'gate'}>|undefined;
        if(entity.type==='Gate'){
          const [x,y,z]=gateEntityDirection(entity);
          const facing=close(z,1)?'UP' as const:close(z,-1)?'DOWN' as const:
            eastNorth.find((_,i)=>close(x,[1,0,-1,0][i])&&close(y,[0,1,0,-1][i])&&close(z,0));
          if(!facing)return unavailable(tiltNote);
          const height=aiGateHeight(Number(get('height')??1));
          const validHeight=Number.isFinite(height)&&height>=.25&&height<=4;
          if(!validHeight)note('门闸本体高度超出 v3 范围，按一格导出');
          const state={facing,...(flag('notted')?{inverted:true}:{}),...(flag('open')?{initialOpen:true}:{}),
            ...(validHeight&&height!==1?{gateHeight:height}:{})};
          if(flag('is_monster_gate'))return {type:'monster_gate',...state};
          gate={type:'gate',channel:'',...state};
        }else if(flag('special_type'))return unavailable('特殊开关没有对应类型');
        const identity=String(get('flavor')??0);
        const color=entityMechanismColor(entity);
        let channel=channels.get(identity);
        if(!channel){channel={key:'channel_'+(channels.size+1),color,gate:Boolean(gate)};channels.set(identity,channel);}
        else if(gate&&!channel.gate)channel.color=color;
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
        const flags=num('properties'),properties=flags&~rockNoRubbleFlag,type=properties===1?'crystal':'rock';
        const skipping=properties&~rockFlipTargetFlag;
        const color=entity.tint?.some(value=>!close(value,1))?mechanismHexFromTint(entity.tint):undefined;
        const style={...(color?{color}:{}),...(flags&rockNoRubbleFlag?{noRubble:true}:{})};
        if(!Number.isInteger(flags)||flags<0||flags>0xffffffff)return unavailable('特殊方块或飞石状态没有对应预设');
        if(skipping===2||skipping===3){
          const speed=keyOf(aiSkippingSpeeds,value=>value===num('speed_mod'));
          if(!speed)return unavailable('飞石速度没有对应预设');
          return {type:'skipping_stone',...(skipping===3?{mirrorable:true}:{}),...(flags&rockFlipTargetFlag?{flipTarget:true}:{}),
            ...(speed==='normal'?{}:{speed}),...style};
        }
        if(properties>1||properties<0||flag('speed_mod'))return unavailable('特殊方块或飞石状态没有对应预设');
        return {type,...style};
      }
      case 'Lily':{
        const movingDirection=keyOf(aiWaterDirections,value=>value===num('moving_direction'));
        const movementGroup=get('movement_group');
        if(num('moving_direction')&&!movingDirection)note('原版荷叶移动方向需手工恢复');
        if(movementGroup&&!validAiLilyGroup(movementGroup))note('原版荷叶移动组名称需手工恢复');
        return {type:'lily',...(flag('nonmoving')?{fixed:true}:{}),...(movingDirection?{movingDirection}:{}),
          ...(validAiLilyGroup(movementGroup)?{movementGroup}:{})};
      }
      case 'Checkpoint':{
        const kind=num('kind'),main=num('secondary_to');
        if(kind!==0&&kind!==1||Object.keys(checkpointConditionFields).some(key=>Boolean(get(key))))simplifiedCheckpoints++;
        return {type:'checkpoint',id:nativeId(entity.id),...(kind===2||flag('secret')?{hidden:true}:{}),
          ...(kind===1&&main?{secondaryTo:nativeId(main)}:{})};
      }
      case 'Tree':
        return {type:'tree'};
      case 'Fence':{
        const facing=cardinal();
        if(!facing)return unavailable(tiltNote);
        const floor=flag('is_floor'),blocking=flag('blocking');
        const state={...(explicit('blocking')&&(floor||!blocking)?{blocking}:{}),
          ...(explicit('blocks_flat_things_above')?{blocksFlatAbove:flag('blocks_flat_things_above')}:{})};
        if(floor)return {type:'floor_fence',...(facing==='E'?{}:{facing}),...state};
        const owner=num('belongs_to_tree');
        return {type:'fence',edge:facing,...state,...(owner?{rootOf:nativeId(owner)}:{})};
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
        if(flag('major'))campaignFeatures.add('神器取得剧情');
        if(kind==='prism'&&get('p3_wand_flags')!==undefined&&num('p3_wand_flags')!==defaultPrismColors)note('三棱镜的颜色轮换需手工恢复');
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
        if(get('script_name')||flag('script_target_entity_id'))
          return unavailable('传送落点包含原生脚本或脚本目标');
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
      case 'Door':{
        const state=keyOf(aiExitStates,value=>value===num('enabled_state'));
        if(flag('special_door_type'))note('剧情出口按普通终点导出，专用剧情需手工恢复');
        if(get('target_level')||get('switch_to_level_set')||get('target_link'))note('出口会转换为本关终点，跨关链接需手工恢复');
        if(!state)note('未知的出口状态按已启用导出');
        const boat=entity.mesh===aiBoatExitMesh;
        return {type:'exit',...(explicit('open')&&!flag('open')?{initialOpen:false}:{}),
          ...(state&&state!=='enabled'?{state}:{}),...(boat?{appearance:'boat',facing:cardinal()??'E'}:{})};
      }
      case 'Overworld_Unlock':
        if(entity.id===unlockExit&&!get('bark_name')&&!flag('activated')&&!flag('existence_group')&&!flag('group_id')){
          convertedUnlock=true;
          return {type:'exit'};
        }
        campaignFeatures.add('世界进度解锁');
        return undefined;
      default:return unavailable('v3 暂无对应类型');
    }
  }

  const rows:{object:AiLevelObject;order:number;group:number;native:number}[]=[];
  for(const entity of view.entities){
    const category=OBJECT_BY_TYPE.get(entity.type)?.category;
    if(entity.generatedSurface||entity.type==='Stairs'||ignoredTypes.has(entity.type)||category==='decoration'||category==='excluded'||category==='internal')continue;
    if(entity.type==='Baby_Dragon'||entity.type==='Egg'){campaignFeatures.add(entity.type==='Baby_Dragon'?'幼龙':'龙蛋');continue;}
    if(entity.type==='View_Giver'){hasViewScroll=true;continue;}
    if(ships.length&&['Boat','Impeller'].includes(entity.type))continue;
    const note=(reason:string)=>notes.push(`#${entity.id} ${entity.type}：${reason}`);
    if(entity.type==='Marker'&&!teleportTargets.has(entity.id)){
      const script=entity.nativeProperties?.find(({field})=>field.name==='script_name')?.value;
      if(script==='feed_me')campaignFeatures.add('喂食脚本');
      else if(typeof script==='string'&&script&&!auxiliaryMarkerScripts.has(script))note('原生脚本标记需手工恢复：'+script);
      continue;
    }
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
    if(!validZ(z)||!Number.isSafeInteger(col)||!Number.isSafeInteger(row)){
      note('坐标超出 v3 支持的数值范围，已跳过');continue;
    }
    const base=elevator??placement(entity,props,note);
    if(!base)continue;
    if(!slot&&!scale.every(value=>close(value,1)))note('缩放会使用 v3 预设值');
    if(Number(props.get('existence_group')??0))note('存在组关系需手工恢复');
    const group=base.type==='hero'?characterControlId(entity):0;
    if(group)groups.set(group,(groups.get(group)??0)+1);
    const at:Vec3=[col,row,z];
    const named=spawnTargets.has(entity.id)||base.type==='tree'&&rootOwners.has(entity.id)?{...base,id:nativeId(entity.id)}:base;
    const offset:[number,number]=[x-col,row-y];
    const object:AiLevelObject=slot&&(named.type==='switch'||named.type==='beam')?{...named,scale:.5,slot,at}:
      {...named,at,...(offset.some(value=>value!==0)?{offset}:{})};
    rows.push({object,order:Number(props.get('turn_order')??0),group,native:entity.id});
  }
  for(const entity of view.entities)if(entity.type==='Stairs'&&!elevatorEnds.has(entity.id))notes.push(`#${entity.id} Stairs：独立或未配对的电梯端点已跳过。`);
  const named=new Map(rows.flatMap(row=>row.object.id?[[row.object.id,row] as const]:[]));
  const primaryCheckpoints=new Set(rows.flatMap(({object})=>
    object.type==='checkpoint'&&object.id&&!object.secondaryTo?[object.id]:[]));
  const dependents=new Map<string,typeof rows>();
  const rejected=new Map<(typeof rows)[number],string>();
  const spawned=new Set<string>();
  for(const row of rows){
    const {object}=row;
    if(object.type==='checkpoint'&&object.secondaryTo&&!primaryCheckpoints.has(object.secondaryTo)){
      const {secondaryTo,...local}=object;
      row.object=local;
      detachedCheckpoints++;
    }
    const targets=object.type==='teleporter'||object.type==='spawner'?[object.target]:object.type==='activator'?object.spawners:
      object.type==='fence'&&object.rootOf?[object.rootOf]:[];
    for(const target of targets){
      const targetObject=named.get(target)?.object,type=targetObject?.type;
      const eligible=type&&(object.type==='teleporter'?object.id!==target&&['teleporter','teleport_target'].includes(type):
        object.type==='spawner'?aiSpawnTargets.has(type):object.type==='fence'?type==='tree':type==='spawner');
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
  if(simplifiedCheckpoints)notes.push(`${simplifiedCheckpoints} 个原版检查点已转换为普通关内存档点，去掉剧情和附加触发条件。`);
  if(detachedCheckpoints)notes.push(`${detachedCheckpoints} 个找不到主点的附属检查点已转换为独立存档点。`);
  if(campaignFeatures.size)notes.push('原版剧情与进度对象未转换：'+[...campaignFeatures].join('、')+'。');
  if(convertedUnlock)notes.push('原版世界解锁球已按本关出口导出。');
  const heroes=complete.filter(({object})=>object.type==='hero').sort((a,b)=>a.order-b.order);
  if(!heroes.length)return {notes:[...notes,'缺少可转换的角色，v3 无法导入此关。']};
  if(!ships.length&&!complete.some(({object})=>object.type==='exit'))notes.push('没有可转换的出口，导出为草稿。');
  const camera=view.camera;
  if(camera&&!camera.perScreen&&(camera.layers?.length??0)>1)notes.push('原版额外楼层的镜头需手工恢复。');
  if(hasViewScroll||camera&&(camera.regions.length||camera.controls.some(control=>control.overview)))
    notes.push('原版总览、视角卷轴或特殊镜头区域需手工恢复。');
  const timing:AiTiming={};
  for(const key of timingFields){
    const value=view.levelSettings?.[key],{min,max,defaultValue,label}=levelSettingsFields[key];
    if(value===undefined||Math.fround(value)===Math.fround(defaultValue))continue;
    const short=Number(value.toPrecision(7));
    const portable=Math.fround(short)===Math.fround(value)?short:value;
    if(portable>=min&&portable<=max)timing[key]=portable;
    else notes.push(label+'超出 V3 范围，需手工恢复。');
  }
  if(view.levelSettings?.spotlight||(['roomGlow','lowerRoomDimming'] as const).some(key=>{
    const value=view.levelSettings?.[key];
    return value!==undefined&&value!==levelSettingsFields[key].defaultValue;
  }))notes.push('原版房间光照设置需手工恢复。');

  const terrain=(view.terrain??[]).filter(({x,y,z})=>Number.isSafeInteger(x)&&Number.isSafeInteger(y)&&Number.isInteger(z)&&validZ(z));
  if(terrain.length!==(view.terrain?.length??0))notes.push('部分体素坐标无法用 v3 表示，已跳过。');
  const waters:{surface:NonNullable<LevelView['waters']>[number];z:number}[]=[];
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  const bounds=(x:number,y:number)=>{minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);};
  for(const {x,y} of terrain)bounds(x,y);
  for(const {object:{at:[x,y]}} of complete)bounds(x,y);
  for(const {at:[x,y]} of ships)bounds(x,y);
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
  const objects=[...heroes,...complete.filter(({object})=>object.type!=='hero'),...ships.map(object=>({object,group:0}))].map(({object,group}):AiLevelObject=>{
    const [x,y,z]=object.at as Vec3,at:Vec3=[x-minX,maxY-y,z];
    return object.type==='hero'&&(groups.get(group)??0)>1?{...object,at,group:'group_'+group}:{...object,at};
  });
  const zeroChannel=channels.get('0')?.key;
  const splitScreen=camera?.perScreen?exportSplitScreen(camera,minX,maxY,notes):undefined;
  let wrapping:AiWrappingBounds|undefined;
  let logicalBounds:AiBounds|undefined;
  const topology=view.topology;
  if(topology){
    try{
      validateTopology(topology);
      const {corner:[x,y,z],size,wrappingOverride,forceWrappingOverride}=topology;
      const region:AiBounds={origin:[x-minX,maxY-y-size[1]+1,z],size:[...size]};
      if(topology.wrapping){
        wrapping={...region,...(wrappingOverride?{wrappingOverride}:{}),...(forceWrappingOverride?{forceWrappingOverride}:{})};
        if(splitScreen&&camera)notes.push(...screenWrappingWarnings(camera.origin,splitScreen.size,topology));
        if(topology.maskCount)notes.push('原版循环边界遮罩需手工恢复。');
      }else logicalBounds=region;
    }catch{
      notes.push(topology.wrapping?'原版循环边界超出 V3 范围，导入后将使用自动非循环边界。':'原版逻辑边界超出 V3 范围，导入后将自动计算。');
    }
  }
  if(splitScreen&&notes.length)notes.unshift(
    `**分屏与宝石供能**　已保留每屏 ${splitScreen.size.join('×')} 格的房间网格、起点与边距${splitScreen.floors?'及有效楼层设置':''}。`);
  return {notes,level:{format:aiLevelFormat,version:aiLevelVersion,name:title.trim().slice(0,100).replace(/[\uD800-\uDBFF]$/,'')||view.name,
    size:[width,height],...(minX!==1||maxY!==height?{origin:[minX,maxY]}:{}),layers,objects,
    ...(splitScreen?{splitScreen}:{}),
    ...(wrapping?{wrapping}:{}),
    ...(logicalBounds?{bounds:logicalBounds}:{}),
    ...(Object.keys(timing).length?{timing}:{}),
    ...(channels.size?{channels:Object.fromEntries([...channels.values()].map(({key,color})=>[key,color]))}:{}),
    ...(zeroChannel?{zeroChannel}:{}),
    ...(cells.length||Object.keys(palette).length?{terrainColors:{...palette,...(cells.length?{cells}:{})}}:{})}};
}
