import {aiArtifacts,aiBeamColors,aiHeroPresets,aiObjectZ,aiSlots,aiWardrobeEquipment,aiWardrobeRoles,aiWaterDirections,aiPlacementOrder,aiTerrainColorKey,isAiMirror,type AiLevel,type AiLevelIssue,type AiMirrorReflection,type AiMirrorType} from '../ai-level';
import {defaultPrismColors} from '../prism-settings';
import {configureBeam} from '../beam-emitter';
import type {NativeValue,ObjectCatalog,ObjectPreset} from '../catalog-types';
import {nativeQuaternion} from '../editor-math';
import {configureColorSwitch,entityTintValues,switchSource} from '../mechanism-color';
import {colorGate} from '../mechanism-placement';
import {gateDirectionChanges} from '../gate-config';
import type {WaterDirection} from '../water-edit';
import {floorFace,terrainPlacementFaces,type TerrainFacePaint} from '../terrain-paint';
import type {EditorProject,PrefabOp,TerrainOp,Vec3} from '../shared';
import {blankHeroId,createBlank} from './blank';
import {parseEntities} from './entities';
import type {GamePackage} from './package';
import type {PropertyCodec} from './properties';
import {waterGridCellLimit,waterPaintCellLimit} from '../water-edit';

const facingYaw={E:0,N:90,W:180,S:270};
const beamFacingYaw={...facingYaw,NE:45,NW:135,SW:225,SE:315};
// The unrotated mirror exposes its south and west sides. The optional extra turn
// is relative to that native pose, not to the beam emitter's +X yaw.
const mirrorYaw={S:0,E:90,N:180,W:270};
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
  const nativePosition=([col,row]:readonly number[],z=0):Vec3=>[col+1,height-row,z];
  project.operations.push({kind:'delete',id:blankHeroId});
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

  // The single-screen camera and the game's logical power room are separate.
  const settingsTemplate='mirror_1';
  const sourceCamera=pkg.entries.some(entry=>entry.name===`data-common/${settingsTemplate}.entities`)?
    parseEntities(pkg.get(`data-common/${settingsTemplate}.entities`)).records.find(r=>r.type==='Camera_Control'&&codec.parse(r).complete&&
      !codec.get(r,'is_for_map_overview',false)&&!Number(codec.get(r,'minus_one_if_not_primary',0))):undefined;
  if(!sourceCamera) throw new AiLevelConversionError({path:level.version===3?'$.layers':'$.grid',message:'当前游戏安装缺少可用的单屏镜头预设。'});
  const heights=level.version===3?[...level.layers.filter(layer=>[layer.solid,layer.water].some(rows=>rows?.some(row=>/[^.]/.test(row)))).map(layer=>layer.z),...level.objects.map(aiObjectZ)]:[0];
  const minZ=Math.min(...heights),maxZ=Math.max(...heights);
  const fov=45, distance=Math.min(2000,Math.max(width+2,height+2,maxZ-minZ+2)*1.4);
  project.camera={mode:'single',origin:[-2,-2],screenSize:[width+6,height+6],margins:[0,0], controls:[{
    id:sourceCamera.id,target:[(width+1)/2,(height+1)/2,(minZ+maxZ)/2],upDistance:distance,
    southDistance:distance*.23,lookAtSouthDistance:0,fov,
  }]};

  const channels=new Map(Object.keys(level.channels??{}).sort().map((key,i)=>[key,String(i+1)]));
  const usable=catalog.presets.filter(p=>p.parsed&&p.placement==='single');
  const selected=new Map<string,ObjectPreset|undefined>();
  const pick=(key:string,predicate:(p:ObjectPreset)=>boolean)=>{
    if(!selected.has(key))selected.set(key,usable.find(predicate));
    return selected.get(key);
  };
  const simplePresets={
    rock:['Rock','GAME_PROM_Boulder_B'], crystal:['Rock','GAME_SOKO_Crystal_A'],
    gem:['Gem',''], gem_slot:['Gem_Slot','GAME_PROM_Gem_Holder_A'], goblin:['Monster','soko1_goblin'], dragon:['Monster','soko1_dragon'],
  } as const;
  const artifactMeshes={wand:'GAME_PROM_Wand_A',torc:'GAME_PROM_Torc_A',prism:'GAME_PROM_Prism_A'};

  const order=aiPlacementOrder(level.objects);
  const indices=new Map(level.objects.map((object,index)=>[object,index]));
  const groupMembers=new Map<string,number[]>();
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
  for(const object of order) {
    const id=nextId++, position=nativePosition(object.at,aiObjectZ(object));
    const slot=(object.type==='beam'||object.type==='switch')&&object.scale===0.5?object.slot:undefined;
    if(slot){const [dx,dy]=aiSlots[slot];position[0]+=dx;position[1]-=dy;}
    const missing=()=>new AiLevelConversionError({path:`$.objects[${indices.get(object)}]`,message:'当前游戏安装缺少原生预设 {0}。',values:[object.type==='hero'?object.role:object.type]});
    let preset:ObjectPreset|undefined, yaw:number|undefined, values:Record<string,NativeValue>|undefined;
    if(object.type==='exit') {
      const template='heroes1_1', source=pkg.entries.find(e=>e.name===`data-common/${template}.entities`);
      const exit=source&&parseEntities(source.data).records.find(r=>r.type==='Door'&&codec.parse(r).complete&&
        Number(codec.get(r,'enabled_state',0))===0&&!Number(codec.get(r,'special_door_type',0)));
      if(!exit)throw missing();
      project.operations.push({kind:'prefab',id,position,template,sourceId:exit.id,values:{
        open:true,enabled_state:0,target_level:'',switch_to_level_set:'',target_link:'',
      }});
      continue;
    }
    if(object.type==='hero') {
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
      yaw=facingYaw[object.facing??'E'];
    } else if(object.type==='cart') {
      const mirrorable=object.mirrorable??false;
      const mesh=mirrorable?'GAME_PROM_Pusher_Mirrorable_A':'GAME_PROM_Pusher_A';
      preset=pick(`cart:${mirrorable}`,p=>p.type==='Rover'&&p.mesh===mesh&&Boolean(p.signature.mirrorable)===mirrorable);
      yaw=facingYaw[object.facing??'E'];
    } else if(object.type==='artifact') {
      const {kind}=object;
      preset=pick(`artifact:${kind}`,p=>p.type==='Artifact'&&p.mesh===artifactMeshes[kind]&&
        Number(p.signature.kind)===aiArtifacts[kind]&&!p.values.major&&
        (kind!=='prism'||Number(p.signature.p3_wand_flags)===defaultPrismColors));
    } else if(object.type==='gate'||object.type==='switch') {
      const color=level.channels![object.channel],flavor=channels.get(object.channel)!;
      if(object.type==='gate'){
        const direction=object.facing??'DOWN',sideways=direction!=='UP'&&direction!=='DOWN';
        const changes=sideways?gateDirectionChanges(true,false,{E:0,N:1,W:2,S:3}[direction]):{negate_direction:direction==='UP'};
        preset=colorGate(catalog,color,{flavor,autoChannel:false,notted:object.inverted??false,sideways,negate_direction:direction==='UP',yaw:0,...changes},sideways?'side':direction==='UP'?'up':'short');
        yaw=preset?.placementYaw;
      }
      else {
        const source=switchSource(catalog);
        if(source)preset=configureColorSwitch(source,color,flavor);
      }
      values=preset?.placementValues;
    } else if(object.type==='lily') {
      preset=pick('lily',p=>p.type==='Lily'&&p.mesh==='GAME_SKIP_Lilypad_C'&&!p.signature.moving_direction&&!p.signature.movement_group&&!p.signature.nonmoving);
      values={nonmoving:object.fixed??false};
    } else if(object.type==='beam') {
      const source=pick('horizontal-beam',p=>p.type==='Promesst_Light'&&p.mesh==='GAME_PROM_Laser_Base_A'&&
        !p.signature.vertical_up&&!p.signature.vertical_down&&!p.signature.reflected_vertically);
      yaw=beamFacingYaw[object.facing];
      if(source)preset=configureBeam(source,aiBeamColors[object.color],'horizontal',yaw);
      values=preset?.placementValues;
    } else if(object.type==='fence') {
      // The native mesh is already offset half a cell along its local +X.
      preset=pick('fence',p=>p.type==='Fence'&&p.mesh==='GAME_PROM_Bars_Straight_A'&&!p.values.is_floor);
      yaw=facingYaw[object.edge];
      values={blocking:true,is_floor:false};
    } else if(object.type==='floor_fence') {
      // The original grate spans one cell around its origin at the walking height.
      preset=pick('floor_fence',p=>p.type==='Fence'&&p.mesh==='GAME_PROM_Bars_Ground_Straight_A'&&
        Boolean(p.values.is_floor)&&!p.values.blocking&&p.materials.every(material=>!material));
      yaw=facingYaw[object.facing??'E'];
    } else if(isAiMirror(object)) {
      const mode=object.reflection??'horizontal',mesh=mirrorMeshes[object.type][mode];
      preset=pick(object.type+':'+mode,p=>p.type==='Mirror'&&p.mesh===mesh&&
        Boolean(p.signature.is_magic)===(object.type!=='mirror')&&Boolean(p.signature.mirrorable)===(object.type==='mirrorable_mirror')&&
        Boolean(p.signature.is_vertical)===(mode!=='horizontal')&&Boolean(p.signature.is_vertical_downward)===(mode==='down'));
      yaw=(mirrorYaw[object.facing]+(object.rotate45?45:0))%360;
    } else if(object.type in simplePresets) {
      const [type,mesh]=simplePresets[object.type as keyof typeof simplePresets];
      preset=pick(object.type,p=>{
        if(p.type!==type||mesh&&p.mesh!==mesh)return false;
        if(object.type==='rock'||object.type==='crystal')return Number(p.signature.properties)===Number(object.type==='crystal')&&!Number(p.signature.speed_mod);
        if(object.type==='goblin'||object.type==='dragon')return Number(p.signature.constant_flags)===(object.type==='goblin'?1:2);
        return true;
      });
      if(object.type==='goblin'||object.type==='dragon')yaw=facingYaw[object.facing];
      if((object.type==='rock'||object.type==='crystal')&&object.color)values=entityTintValues(object.color);
    }
    if(!preset||!pkg.entries.some(e=>e.name===`data-common/${preset.template}.level_manifest`))throw missing();
    const op:PrefabOp={kind:'prefab',id,position,template:preset.template,sourceId:preset.sourceId,values};
    project.operations.push(op);
    if(yaw!==undefined||slot)project.operations.push({kind:'transform',id,rotation:yaw===undefined?undefined:nativeQuaternion(yaw),scale:slot?[0.5,0.5,0.5]:undefined});
  }
  for(const ids of groupMembers.values()) if(ids.length>1)project.operations.push({kind:'control',id:ids[0],ids,targetId:ids[0]});
  return project;
}
