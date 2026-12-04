import {aiArtifacts,aiBeamColors,aiExitStates,aiGateHeight,aiHeroPresets,aiLevelTopology,aiNativeGridCorner,aiObjectOffset,aiObjectZ,aiScreenCameraLayers,aiWardrobeEquipment,aiWardrobeRoles,aiWaterDirections,aiPlacementOrder,aiTerrainColorKey,isAiMirror,type AiLevel,type AiLevelIssue,type AiMirrorReflection,type AiMirrorType} from '../ai-level';
import {defaultPrismColors} from '../prism-settings';
import {configureBeam} from '../beam-emitter';
import type {NativeValue,ObjectCatalog,ObjectPreset} from '../catalog-types';
import {nativeQuaternion} from '../editor-math';
import {configureColorSwitch,entityTintValues,switchSource} from '../mechanism-color';
import {colorGate} from '../mechanism-placement';
import {gateDirectionChanges} from '../gate-config';
import {gateForm,gateStandardForm} from '../gate-library';
import type {WaterDirection} from '../water-edit';
import {floorFace,terrainPlacementFaces,type TerrainFacePaint} from '../terrain-paint';
import type {EditorProject,PrefabOp,TerrainOp,Vec3} from '../shared';
import {blankHeroId,createBlank} from './blank';
import {configureCameraLayers} from './camera';
import {parseEntities,type EntityRecord} from './entities';
import {checkpointConditionFields} from './object-definitions';
import type {GamePackage} from './package';
import type {PropertyCodec} from './properties';
import {waterGridCellLimit,waterPaintCellLimit} from '../water-edit';

export const aiFacingYaw={E:0,N:90,W:180,S:270};
export const aiBeamFacingYaw={...aiFacingYaw,NE:45,NW:135,SW:225,SE:315};
// The unrotated mirror exposes its south and west sides. The optional extra turn
// is relative to that native pose, not to the beam emitter's +X yaw.
export const aiMirrorYaw={S:0,E:90,N:180,W:270};
export const aiSkippingSpeeds={normal:0,fast:1,slow:2} as const;
export const aiBoatExitMesh='GAME_SKIP_Ship_B';
export const rockNoRubbleFlag=256;
export const rockFlipTargetFlag=8;
const mirrorMeshes:Record<AiMirrorType,Partial<Record<AiMirrorReflection,string>>>={
  mirror:{horizontal:'GAME_MIRR_Mirror_Plain_A',up:'GAME_MIRR_Mirror_Angled_Plain_A',down:'GAME_MIRR_Mirror_Angled_Plain_B'},
  magic_mirror:{horizontal:'GAME_MIRR_Mirror_Magic_A',up:'GAME_MIRR_Mirror_Angled_Magic_A',down:'GAME_MIRR_Mirror_Angled_Magic_B'},
  mirrorable_mirror:{horizontal:'GAME_MIRR_Mirror_Mirrorable_A',up:'GAME_MIRR_Mirror_Angled_Mirrorable_A'},
};
const wallColor='#bfc6c9', floorColor='#dedfda';

export class AiLevelConversionError extends Error {
  constructor(readonly issue:AiLevelIssue) {super(issue.message);}
}

/** The caller validates the interchange document before translating it to regular edit operations. */
export function buildAiLevel(level:AiLevel,name:string,catalog:ObjectCatalog,pkg:GamePackage,codec:PropertyCodec):EditorProject {
  const [width,height]=level.version===3?level.size:[level.grid[0].length,level.grid.length];
  const useLegacyBase=level.version===1&&[width,height].every(side=>side>=2&&side<=126);
  const project=createBlank(catalog.sourceHash,catalog.build,useLegacyBase?width+2:4,useLegacyBase?height+2:4);
  Object.assign(project,{version:3,name,title:level.name});
  const topology=aiLevelTopology(level);
  if(topology)project.topology=topology;
  const [originX,originY]=(level.version===3?level.origin:undefined)??[1,height];
  const nativePosition=([col,row]:readonly number[],z=0):Vec3=>[originX+col,originY-row,z];
  project.operations.push({kind:'delete',id:blankHeroId});
  if(level.version===3&&level.timing)project.operations.push({kind:'levelSettings',id:0,values:level.timing});
  const terrainColors=level.terrainColors;
  const faces:TerrainFacePaint[]=[];
  if(!useLegacyBase){
    // Remove the small blank template floor before adding the authored cells.
    const cells:TerrainOp['cells']=Array.from({length:16},(_,i)=>({x:i%4,y:Math.floor(i/4),z:-1,solid:false}));
    project.operations.push({kind:'terrain',id:0,cells});
    const terrain:Vec3[]=[];
    if(level.version===3){
      for(const {z,solid} of level.layers)solid?.forEach((line,y)=>{
        for(let x=0;x<line.length;x++)if(line[x]==='#')terrain.push(nativePosition([x,y],z-1));
      });
      for(const {at,surface,color} of terrainColors?.cells??[])faces.push(...terrainPlacementFaces([nativePosition(at,at[2]!-1)],surface==='floor'?'floor':'wall',color));
    }else if(level.version===2){
      const colors=new Map(terrainColors?.cells?.map(({surface,at:[x,y],color})=>[aiTerrainColorKey(surface,x,y),color]));
      for(let row=0;row<height;row++) for(let col=0;col<width;col++){
        const upper=level.grid[row][col];
        if(level.lowerGrid![row][col]==='.'){
          const cell=nativePosition([col,row],-2);
          terrain.push(cell);
          const color=colors.get(aiTerrainColorKey('lowerFloor',col,row))??terrainColors?.lowerFloor;
          if(color)faces.push({cell,face:floorFace,color});
        }
        if(upper!=='~'){
          const cell=nativePosition([col,row],-1);
          terrain.push(cell);
          const color=colors.get(aiTerrainColorKey('floor',col,row));
          if(color)faces.push({cell,face:floorFace,color});
        }
        if(upper==='#'){
          const cell=nativePosition([col,row],0);
          terrain.push(cell);
          const override=colors.get(aiTerrainColorKey('wall',col,row));
          const color=override??terrainColors?.wall;
          if(color)faces.push({cell,face:floorFace,color});
          if(override)faces.push(...terrainPlacementFaces([cell],'wall',override));
        }
      }
    }else if(level.version===1){
      for(let y=0;y<height+2;y++)for(let x=0;x<width+2;x++){
        terrain.push([x,y,-1]);
        if(x===0||x===width+1||y===0||y===height+1||level.grid[height-y][x-1]==='#')terrain.push([x,y,0]);
      }
    }
    if(terrain.length)project.operations.push({kind:'stamp',id:0,position:[0,0,0],yaw:0,bundle:{
      format:'sstar-region',version:2,sourceHash:project.sourceHash,sourceBuild:project.sourceBuild,
      name:level.name,sources:['3d_intro_heroes'],records:[],terrain,warnings:[],
    }});
  }else{
    const walls:TerrainOp['cells']=[];
    for(let y=0;y<height+2;y++) for(let x=0;x<width+2;x++){
      const border=x===0||x===width+1||y===0||y===height+1;
      if(border||level.grid[height-y][x-1]==='#')walls.push({x,y,z:0,solid:true});
    }
    for(let i=0;i<walls.length;i+=10000)project.operations.push({kind:'terrain',id:0,cells:walls.slice(i,i+10000)});
  }
  project.operations.push({kind:'terrainPaint',id:0,defaults:{floor:terrainColors?.floor??floorColor,wall:terrainColors?.wall??wallColor}});
  for(let i=0;i<faces.length;i+=4096)project.operations.push({kind:'terrainPaint',id:0,faces:faces.slice(i,i+4096)});

  const settingsTemplate='mirror_1';
  const cameraTemplate=pkg.entries.some(entry=>entry.name===`data-common/${settingsTemplate}.entities`)?
    parseEntities(pkg.get(`data-common/${settingsTemplate}.entities`)):undefined;
  const sourceCamera=cameraTemplate?.records.find(r=>r.type==='Camera_Control'&&codec.parse(r).complete&&
    !codec.get(r,'is_for_map_overview',false)&&!Number(codec.get(r,'minus_one_if_not_primary',0)));
  const split=level.version===3?level.splitScreen:undefined;
  if(!cameraTemplate||!sourceCamera) throw new AiLevelConversionError({
    path:split?'$.splitScreen':level.version===3?'$.layers':'$.grid',message:'当前游戏安装缺少可用的玩法镜头预设。',
  });
  let minZ=0,maxZ=0;
  if(level.version===3){
    minZ=Infinity;maxZ=-Infinity;
    const include=(z:number)=>{minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);};
    for(const layer of level.layers)if([layer.solid,layer.water].some(rows=>rows?.some(row=>/[^.]/.test(row))))include(layer.z);
    for(const object of level.objects){include(aiObjectZ(object));if(object.type==='elevator')include(object.topZ);}
  }
  const fov=45, distance=Math.min(2000,Math.max(width+2,height+2,maxZ-minZ+2)*1.4);
  const roomDistance=split?Math.max(8,(Math.max(...split.size)+2)*1.4):distance;
  const roomLens={upDistance:roomDistance,southDistance:roomDistance*.23,lookAtSouthDistance:0,fov};
  project.camera=split?{
    mode:'screens',origin:aiNativeGridCorner(split,[originX,originY]),screenSize:split.size,margins:split.margins??[0,0],
    screenCameraId:sourceCamera.id,controls:[{id:sourceCamera.id,...roomLens}],
  }:{mode:'single',origin:[originX-3,originY-height-2],screenSize:[width+6,height+6],margins:[0,0],controls:[{
    id:sourceCamera.id,target:nativePosition([(width-1)/2,(height-1)/2],(minZ+maxZ)/2),upDistance:distance,
    southDistance:distance*.23,lookAtSouthDistance:0,fov,
  }]};

  const zeroChannel=level.version===3?level.zeroChannel:undefined;
  const channels=new Map(Object.keys(level.channels??{}).filter(key=>key!==zeroChannel).sort().map((key,i)=>[key,String(i+1)]));
  if(zeroChannel)channels.set(zeroChannel,'0');
  const parsed=catalog.presets.filter(p=>p.parsed),usable=parsed.filter(p=>p.placement==='single');
  const selected=new Map<string,ObjectPreset|undefined>();
  const pick=(key:string,predicate:(p:ObjectPreset)=>boolean,allowAssembly=false)=>{
    if(!selected.has(key))selected.set(key,(allowAssembly?parsed:usable).find(predicate));
    return selected.get(key);
  };
  const simplePresets={
    rock:['Rock','GAME_PROM_Boulder_B'], crystal:['Rock','GAME_SOKO_Crystal_A'], tree:['Tree','FOL_TROP_Impenetrable_E'],
    gem:['Gem',''], gem_slot:['Gem_Slot','GAME_PROM_Gem_Holder_A'], goblin:['Monster','soko1_goblin'], dragon:['Monster','soko1_dragon'],
  } as const;
  const artifactMeshes={wand:'GAME_PROM_Wand_A',torc:'GAME_PROM_Torc_A',prism:'GAME_PROM_Prism_A'};

  const order=aiPlacementOrder(level.objects);
  const indices=new Map(level.objects.map((object,index)=>[object,index]));
  const groupMembers=new Map<string,number[]>();
  let exitSource:EntityRecord|undefined;
  let checkpointSource:EntityRecord|undefined;
  let heroOrder=0;
  let nextId=900*0x100000+1;
  if(level.version===3)for(const {z,water} of level.layers){
    if(!water)continue;
    let minCol=width,maxCol=-1,minRow=height,maxRow=-1;
    for(const [row,line] of water.entries())for(let col=0;col<line.length;col++){
      if(line[col]==='.')continue;
      minCol=Math.min(minCol,col);maxCol=Math.max(maxCol,col);
      minRow=Math.min(minRow,row);maxRow=Math.max(maxRow,row);
    }
    if(maxCol<0)continue;
    const waterWidth=maxCol-minCol+1,waterHeight=maxRow-minRow+1;
    if(waterWidth*waterHeight>waterGridCellLimit)throw new AiLevelConversionError({path:'$.layers',message:'原生水域范围无效或过大'});
    const id=nextId++;
    project.operations.push({kind:'waterCreate',id,position:nativePosition([minCol,maxRow],z),width:waterWidth,height:waterHeight});
    const cells=new Map<string,[number,number][]>();
    for(let row=minRow;row<=maxRow;row++)for(let col=minCol;col<=maxCol;col++){
      const symbol=water[row][col];
      if(symbol==='~')continue;
      const positions=cells.get(symbol)??[];
      const [x,y]=nativePosition([col,row]);
      positions.push([x,y]);cells.set(symbol,positions);
    }
    for(const [symbol,direction] of [['.',0],...Object.entries(aiWaterDirections)] as [string,WaterDirection][]){
      const positions=cells.get(symbol)??[];
      for(let i=0;i<positions.length;i+=waterPaintCellLimit)project.operations.push({kind:'water',id,mode:direction?'flow':'hole',direction,cells:positions.slice(i,i+waterPaintCellLimit)});
    }
  }
  const objectIds=new Map(order.map(object=>{
    const id=nextId;nextId+=object.type==='elevator'?3:1;return [object,id] as const;
  }));
  const namedIds=new Map(order.flatMap(object=>object.id?[[object.id,objectIds.get(object)!] as const]:[]));
  const spawnerIds=new Map(order.flatMap(object=>object.type==='spawner'?[[object.target,objectIds.get(object)!] as const]:[]));
  for(const object of order) {
    const id=objectIds.get(object)!, position=nativePosition(object.at,aiObjectZ(object));
    const halfSize=(object.type==='beam'||object.type==='switch')&&object.scale===0.5;
    const [dx,dy]=aiObjectOffset(object);
    position[0]+=dx;
    position[1]-=dy;
    const missing=()=>new AiLevelConversionError({path:`$.objects[${indices.get(object)}]`,message:'当前游戏安装缺少原生预设 {0}。',values:[object.type==='hero'?object.role:object.type]});
    let preset:ObjectPreset|undefined, yaw:number|undefined, values:Record<string,NativeValue>|undefined;
    if(object.type==='exit') {
      const template='heroes1_1';
      if(!exitSource){
        const source=pkg.entries.find(e=>e.name===`data-common/${template}.entities`);
        exitSource=source&&parseEntities(source.data).records.find(r=>r.type==='Door'&&codec.parse(r).complete&&
          Number(codec.get(r,'enabled_state',0))===0&&!Number(codec.get(r,'special_door_type',0)));
      }
      if(!exitSource)throw missing();
      const boat=object.appearance==='boat';
      project.operations.push({kind:'prefab',id,position,template,sourceId:exitSource.id,values:{
        open:object.initialOpen??true,enabled_state:aiExitStates[object.state??'enabled'],
        target_level:'',switch_to_level_set:'',target_link:'',
        ...(boat?{mesh:aiBoatExitMesh,materials:Array<string>(6).fill('')}:{}),
      }});
      if(boat)project.operations.push({kind:'transform',id,rotation:nativeQuaternion(aiFacingYaw[object.facing??'E'])});
      continue;
    }
    if(object.type==='checkpoint'){
      // The timing tutorial has a condition-free native checkpoint without external dependencies.
      const template='time_tutorial';
      if(!checkpointSource){
        const source=pkg.entries.find(e=>e.name===`data-common/${template}.entities`);
        checkpointSource=source&&parseEntities(source.data).records.find(r=>r.type==='Checkpoint'&&codec.parse(r).complete&&
          !codec.get(r,'kind',0)&&!codec.get(r,'secondary_to',0)&&Object.keys(checkpointConditionFields).every(key=>!codec.get(r,key,0)));
      }
      if(!checkpointSource)throw missing();
      project.operations.push({kind:'prefab',id,position,template,sourceId:checkpointSource.id,values:{
        kind:object.secondaryTo?1:0,secondary_to:object.secondaryTo?namedIds.get(object.secondaryTo)!:0,secret:object.hidden??false,
      }});
      continue;
    }
    if(object.type==='elevator'){
      const bottom=pick('elevator-bottom',p=>p.type==='Stairs'&&p.mesh==='GAME_PROM_Elevator_Frame_Bottom_A',true);
      const top=pick('elevator-top',p=>p.type==='Stairs'&&p.mesh==='GAME_PROM_Elevator_Frame_Top_A',true);
      const platform=pick('elevator-platform',p=>p.type==='Elevator_Platform'&&p.mesh==='GAME_PROM_Elevator_Pad_A',true);
      if(!bottom||!top||!platform)throw missing();
      const high:Vec3=[position[0],position[1],object.topZ],angle=aiFacingYaw[object.facing??'E'];
      project.operations.push(
        {kind:'prefab',id,template:platform.template,sourceId:platform.sourceId,position:object.start==='top'?high:position,
          values:{bottom_owner:id+1,top_owner:id+2,...(object.secondsPerSquare===undefined?{}:{seconds_per_square:object.secondsPerSquare})}},
        {kind:'prefab',id:id+1,template:bottom.template,sourceId:bottom.sourceId,position,values:{other_end_id:id+2,platform_id:id}},
        {kind:'prefab',id:id+2,template:top.template,sourceId:top.sourceId,position:high,values:{other_end_id:id+1,platform_id:id}},
        {kind:'transform',id:id+1,yaw:angle},{kind:'transform',id:id+2,yaw:angle},
      );
      continue;
    }
    if(object.type==='teleporter'){
      const fast=object.mode==='fast_travel';
      preset=pick('teleporter:'+fast,p=>p.type==='Teleporter'&&p.mesh==='GAME_OVER_Reset_B'&&Number(p.signature.teleporter_type)===Number(fast));
      values={target_id:namedIds.get(object.target)!,discovered:object.discovered??true,enabled_t_target:object.enabled??1};
      yaw=aiFacingYaw[object.facing??'E'];
    }else if(object.type==='teleport_target'){
      preset=pick('teleport-target',p=>p.type==='Marker'&&p.mesh==='GAME_EX_CamControl_A'&&!p.values.script_name&&!p.values.group_id&&!p.values.is_point_marker,true);
      values={script_name:'',script_target_entity_id:0,is_point_marker:false};
    }else if(object.type==='spawner'){
      preset=pick('spawner',p=>p.type==='Spawner'&&p.mesh==='GAME_OVER_Spawner_A'&&!p.values.group_id&&
        !p.values.gate_resetter&&!p.values.ocean_resetter&&!p.values.hardcoded_entity_id&&!p.values.ignore_switches&&!p.values.skill_flags,true);
      values={spawned_entity_id:namedIds.get(object.target)!};
    }else if(object.type==='activator'){
      preset=pick('activator',p=>p.type==='Activator'&&p.mesh==='GAME_OVER_Reset_A'&&!p.values.group_id,true);
      values={discovered:object.discovered??true,...Object.fromEntries(object.spawners.map((name,i)=>['spawner_'+(i+1),namedIds.get(name)!]))};
      yaw=aiFacingYaw[object.facing??'E'];
    }else if(object.type==='hero') {
      const [mesh,skill]=aiHeroPresets[object.role];
      preset=pick(object.role,p=>p.type==='Guy'&&p.mesh===mesh&&Number(p.signature.skill_flags)===skill&&!Number(p.signature.inventory_flags));
      values={turn_order:heroOrder++,turn_order_id:0};
      if(object.group) {
        const members=groupMembers.get(object.group)??[];
        members.push(id);groupMembers.set(object.group,members);
      }
    } else if(object.type==='wardrobe') {
      const skill=object.role===undefined?0:aiWardrobeRoles[object.role];
      const equipment=object.equipment===undefined?0:aiWardrobeEquipment[object.equipment];
      preset=pick(`wardrobe:${skill}:${equipment}`,p=>p.type==='Wardrobe'&&
        Number(p.signature.skill_flags)===skill&&Number(p.signature.inventory_flags)===equipment);
      yaw=aiFacingYaw[object.facing??'E'];
    } else if(object.type==='cart') {
      const mirrorable=object.mirrorable??false;
      const mesh=mirrorable?'GAME_PROM_Pusher_Mirrorable_A':'GAME_PROM_Pusher_A';
      preset=pick(`cart:${mirrorable}`,p=>p.type==='Rover'&&p.mesh===mesh&&Boolean(p.signature.mirrorable)===mirrorable);
      yaw=aiFacingYaw[object.facing??'E'];
    } else if(object.type==='artifact') {
      const {kind}=object;
      preset=pick(`artifact:${kind}`,p=>p.type==='Artifact'&&p.mesh===artifactMeshes[kind]&&
        Number(p.signature.kind)===aiArtifacts[kind]&&!p.values.major&&
        (kind!=='prism'||Number(p.signature.p3_wand_flags)===defaultPrismColors));
    } else if(object.type==='gate'||object.type==='monster_gate'||object.type==='switch') {
      if(object.type!=='switch'){
        const direction=object.facing??'DOWN',sideways=direction!=='UP'&&direction!=='DOWN';
        const angle=sideways?gateDirectionChanges(true,false,{E:0,N:1,W:2,S:3}[direction]).yaw??0:0;
        const height=aiGateHeight(object.gateHeight),open=object.initialOpen??false;
        const appearance=direction==='UP'?'up':'down';
        const form=sideways?'side':appearance==='up'?'up':height>1?'tall':'short';
        if(object.type==='monster_gate'){
          preset=pick('monster-gate:'+form,p=>p.type==='Gate'&&Boolean(p.signature.is_monster_gate)&&gateForm(p)===form&&gateStandardForm(p));
          values={open,notted:object.inverted??false,sideways,negate_direction:direction==='UP',height};
          yaw=angle;
        }else{
          preset=colorGate(catalog,level.channels![object.channel],{flavor:channels.get(object.channel)!,autoChannel:false,
            notted:object.inverted??false,open,height,appearance,sideways,negate_direction:direction==='UP',yaw:angle},form);
          yaw=preset?.placementYaw;
        }
      }
      else {
        const source=switchSource(catalog);
        if(source)preset=configureColorSwitch(source,level.channels![object.channel],channels.get(object.channel)!);
      }
      values??=preset?.placementValues;
    } else if(object.type==='lily') {
      preset=pick('lily',p=>p.type==='Lily'&&p.mesh==='GAME_SKIP_Lilypad_C'&&!p.signature.nonmoving);
      values={nonmoving:object.fixed??false,moving_direction:object.movingDirection?aiWaterDirections[object.movingDirection]:0,movement_group:object.movementGroup??''};
    } else if(object.type==='beam') {
      const source=pick('horizontal-beam',p=>p.type==='Promesst_Light'&&p.mesh==='GAME_PROM_Laser_Base_A'&&
        !p.signature.vertical_up&&!p.signature.vertical_down&&!p.signature.reflected_vertically);
      const mount=object.facing==='UP'?'up':object.facing==='DOWN'?'down':'horizontal';
      yaw=object.facing==='UP'||object.facing==='DOWN'?0:aiBeamFacingYaw[object.facing];
      if(source)preset=configureBeam(source,aiBeamColors[object.color],mount,yaw);
      values=preset?.placementValues;
    } else if(object.type==='skipping_stone'){
      const flags=object.mirrorable?3:2;
      preset=pick('skipping-stone:'+flags,p=>p.type==='Rock'&&p.mesh===(object.mirrorable?'GAME_SKIP_Stone_Mirrorable_A':'GAME_SKIP_Stone_A')&&
        Number(p.signature.properties)===flags&&!Number(p.signature.speed_mod));
      values={properties:flags|(object.noRubble?rockNoRubbleFlag:0)|(object.flipTarget?rockFlipTargetFlag:0),
        speed_mod:aiSkippingSpeeds[object.speed??'normal'],...(object.color?entityTintValues(object.color):{})};
    } else if(object.type==='fence'||object.type==='floor_fence') {
      const floor=object.type==='floor_fence';
      const root=object.type==='fence'?object.rootOf:undefined;
      const mesh=floor?'GAME_PROM_Bars_Ground_Straight_A':root?'GAME_PROM_Bars_Straight_C_Short':'GAME_PROM_Bars_Straight_A';
      preset=pick(mesh,p=>p.type==='Fence'&&p.mesh===mesh&&Boolean(p.values.is_floor)===floor&&
        (!floor||!p.values.blocking&&p.materials.every(material=>!material)));
      // Upright native bars already sit half a cell along their local +X.
      yaw=aiFacingYaw[object.type==='fence'?object.edge:object.facing??'E'];
      values={is_floor:floor,...(!floor||object.blocking!==undefined?{blocking:object.blocking??true}:{}),
        ...(object.blocksFlatAbove===undefined?{}:{blocks_flat_things_above:object.blocksFlatAbove})};
      if(root){
        values.belongs_to_tree=namedIds.get(root)!;
        const rootSpawner=spawnerIds.get(root);
        if(rootSpawner!==undefined)values.transmute_spawner_source_id=rootSpawner;
      }
    } else if(isAiMirror(object)) {
      const mode=object.reflection??'horizontal',mesh=mirrorMeshes[object.type][mode];
      preset=pick(object.type+':'+mode,p=>p.type==='Mirror'&&p.mesh===mesh&&
        Boolean(p.signature.is_magic)===(object.type!=='mirror')&&Boolean(p.signature.mirrorable)===(object.type==='mirrorable_mirror')&&
        Boolean(p.signature.is_vertical)===(mode!=='horizontal')&&Boolean(p.signature.is_vertical_downward)===(mode==='down'));
      yaw=(aiMirrorYaw[object.facing]+(object.rotate45?45:0))%360;
    } else if(object.type in simplePresets) {
      const [type,mesh]=simplePresets[object.type as keyof typeof simplePresets];
      preset=pick(object.type,p=>{
        if(p.type!==type||mesh&&p.mesh!==mesh)return false;
        if(object.type==='rock'||object.type==='crystal')return Number(p.signature.properties)===Number(object.type==='crystal')&&!Number(p.signature.speed_mod);
        if(object.type==='goblin'||object.type==='dragon')return Number(p.signature.constant_flags)===(object.type==='goblin'?1:2);
        return true;
      });
      if(object.type==='goblin'||object.type==='dragon')yaw=aiFacingYaw[object.facing];
      if((object.type==='rock'||object.type==='crystal')&&(object.color||object.noRubble))
        values={...(object.color?entityTintValues(object.color):{}),...(object.noRubble?{properties:rockNoRubbleFlag|Number(object.type==='crystal')}:{})};
    }
    if(!preset||!pkg.entries.some(e=>e.name===`data-common/${preset.template}.level_manifest`))throw missing();
    const spawnerId=object.id?spawnerIds.get(object.id):undefined;
    if(spawnerId&&['Rock','Rover','Tree'].includes(preset.type)&&codec.schema(preset.type).some(field=>field.name==='transmute_spawner_source_id'))
      values={...values,transmute_spawner_source_id:spawnerId};
    const op:PrefabOp={kind:'prefab',id,position,template:preset.template,sourceId:preset.sourceId,values};
    project.operations.push(op);
    if(object.type==='activator'&&yaw!==undefined)project.operations.push({kind:'transform',id,yaw});
    else if(yaw!==undefined||halfSize)project.operations.push({kind:'transform',id,rotation:yaw===undefined?undefined:nativeQuaternion(yaw),scale:halfSize?[0.5,0.5,0.5]:undefined});
  }
  for(const ids of groupMembers.values()) if(ids.length>1)project.operations.push({kind:'control',id:ids[0],ids,targetId:ids[0]});
  const bindings=split&&aiScreenCameraLayers(split);
  if(bindings){
    bindings.ground.cameraId=sourceCamera.id;
    const cameraFile={...cameraTemplate,records:cameraTemplate.records.filter(record=>['Settings','Camera_Control'].includes(record.type))};
    try{
      const config=configureCameraLayers(codec,pkg,cameraFile,project.camera,bindings,project.operations.map(operation=>operation.id));
      const floors=config.layerSettings!;
      config.controls=[floors.ground,floors.underground,floors.sky].flatMap(floor=>floor?.cameraId?[{id:floor.cameraId,...roomLens}]:[]);
      project.camera=config;
    }catch(error){
      throw new AiLevelConversionError({path:'$.splitScreen.floors',message:error instanceof Error?error.message:String(error)});
    }
  }
  return project;
}
