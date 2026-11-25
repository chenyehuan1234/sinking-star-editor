import {aiBeamColors,aiHeroPresets,aiPlacementOrder,type AiLevel,type AiLevelIssue,type AiLevelObject} from '../ai-level';
import {configureBeam} from '../beam-emitter';
import type {NativeValue,ObjectCatalog,ObjectPreset} from '../catalog-types';
import {nativeQuaternion} from '../editor-math';
import {configureColorSwitch,switchSource} from '../mechanism-color';
import {colorGate} from '../mechanism-placement';
import type {EditorProject,PrefabOp,TerrainOp,Vec3} from '../shared';
import {blankHeroId,createBlank} from './blank';
import {parseEntities} from './entities';
import type {GamePackage} from './package';
import type {PropertyCodec} from './properties';

const facingYaw={E:0,N:90,W:180,S:270};
// The default flat mirror exposes its south and west sides. Keep native
// right-angle steps so its reflecting edges remain aligned to grid moves.
const mirrorYaw={S:0,E:90,N:180,W:270};
const wallColor='#bfc6c9', floorColor='#dedfda';

export class AiLevelConversionError extends Error {
  constructor(readonly issue:AiLevelIssue) {super(issue.message);}
}

/** The caller validates the interchange document before translating it to regular edit operations. */
export function buildAiLevel(level:AiLevel,name:string,catalog:ObjectCatalog,pkg:GamePackage,codec:PropertyCodec):EditorProject {
  const height=level.grid.length, width=level.grid[0].length;
  const project=createBlank(catalog.sourceHash,catalog.build,width+2,height+2);
  Object.assign(project,{version:3,name,title:level.name});
  const nativePosition=([col,row]:[number,number]):Vec3=>[col+1,height-row,0];
  const walls:TerrainOp['cells']=[];
  for(let y=0;y<height+2;y++) for(let x=0;x<width+2;x++) {
    const border=x===0||x===width+1||y===0||y===height+1;
    if(border||level.grid[height-y][x-1]==='#') walls.push({x,y,z:0,solid:true});
  }
  project.operations.push({kind:'delete',id:blankHeroId},{kind:'terrain',id:0,cells:walls},
    {kind:'terrainPaint',id:0,defaults:{floor:floorColor,wall:wallColor}});

  // The single-screen camera and the game's logical power room are separate.
  const settingsTemplate='mirror_1';
  const sourceCamera=pkg.entries.some(entry=>entry.name===`data-common/${settingsTemplate}.entities`)?
    parseEntities(pkg.get(`data-common/${settingsTemplate}.entities`)).records.find(r=>r.type==='Camera_Control'&&codec.parse(r).complete&&
      !codec.get(r,'is_for_map_overview',false)&&!Number(codec.get(r,'minus_one_if_not_primary',0))):undefined;
  if(!sourceCamera) throw new AiLevelConversionError({path:'$.grid',message:'当前游戏安装缺少可用的单屏镜头预设。'});
  const fov=45, distance=Math.max(width+2,height+2)*1.4;
  project.camera={mode:'single',origin:[-2,-2],screenSize:[width+6,height+6],margins:[0,0], controls:[{
    id:sourceCamera.id,target:[(width+1)/2,(height+1)/2,0],upDistance:distance,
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
    rock:['Rock','GAME_PROM_Boulder_A'], crystal:['Rock','GAME_SOKO_Crystal_A'],
    gem:['Gem',''], gem_slot:['Gem_Slot',''], mirror:['Mirror','GAME_MIRR_Mirror_Plain_A'],
    magic_mirror:['Mirror','GAME_MIRR_Mirror_Magic_A'], goblin:['Monster','soko1_goblin'], dragon:['Monster','soko1_dragon'],
  } as const;

  const order=aiPlacementOrder(level.objects);
  const indices=new Map(level.objects.map((object,index)=>[object,index]));
  const groupMembers=new Map<string,number[]>();
  let heroOrder=0;
  for(const [i,object] of order.entries()) {
    const id=900*0x100000+1+i, position=nativePosition(object.at);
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
    } else if(object.type==='gate'||object.type==='switch') {
      const color=level.channels![object.channel],flavor=channels.get(object.channel)!;
      if(object.type==='gate') preset=colorGate(catalog,color,{flavor,autoChannel:false,notted:object.inverted??false},'short');
      else {
        const source=switchSource(catalog);
        if(source)preset=configureColorSwitch(source,color,flavor);
      }
      values=preset?.placementValues;
    } else if(object.type==='beam') {
      const source=pick('horizontal-beam',p=>p.type==='Promesst_Light'&&p.mesh==='GAME_PROM_Laser_Base_A'&&
        !p.signature.vertical_up&&!p.signature.vertical_down&&!p.signature.reflected_vertically);
      yaw=facingYaw[object.facing];
      if(source)preset=configureBeam(source,aiBeamColors[object.color],'horizontal',yaw);
      values=preset?.placementValues;
    } else if(object.type in simplePresets) {
      const [type,mesh]=simplePresets[object.type as keyof typeof simplePresets];
      preset=pick(object.type,p=>{
        if(p.type!==type||mesh&&p.mesh!==mesh)return false;
        if(object.type==='rock'||object.type==='crystal')return Number(p.signature.properties)===Number(object.type==='crystal')&&!Number(p.signature.speed_mod);
        if(object.type==='goblin'||object.type==='dragon')return Number(p.signature.constant_flags)===(object.type==='goblin'?1:2);
        return type!=='Mirror'||!p.signature.is_vertical&&Boolean(p.signature.is_magic)===(object.type==='magic_mirror')&&!p.signature.mirrorable;
      });
      if('facing' in object)yaw=type==='Mirror'?mirrorYaw[object.facing]:facingYaw[object.facing];
    }
    if(!preset||!pkg.entries.some(e=>e.name===`data-common/${preset.template}.level_manifest`))throw missing();
    const op:PrefabOp={kind:'prefab',id,position,template:preset.template,sourceId:preset.sourceId,values};
    project.operations.push(op);
    if(yaw!==undefined)project.operations.push({kind:'transform',id,rotation:nativeQuaternion(yaw)});
  }
  for(const ids of groupMembers.values()) if(ids.length>1)project.operations.push({kind:'control',id:ids[0],ids,targetId:ids[0]});
  return project;
}
