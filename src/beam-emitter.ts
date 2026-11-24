import type {NativeValue, ObjectCatalog, ObjectPreset} from './catalog-types';
import type {EditOp, EntityView, Vec3} from './shared';
import {nativeQuaternion} from './editor-math';

export const beamColors = {
  0: {label:'红色 · 开门', display:0xff3434, tint:[.1,0,0]},
  1: {label:'绿色', display:0x36e34e, tint:[0,.1,0]},
  2: {label:'黄色', display:0xffe532, tint:[.1,.1,0]},
  3: {label:'橙色', display:0xff841d, tint:[.1,.04,0]},
  4: {label:'浅蓝色', display:0x37dffc, tint:[0,.1,.1]},
  5: {label:'紫色', display:0xdd45f5, tint:[.1,0,.1]},
  7: {label:'彩色', display:0xffffff, tint:[.0875,.0625,.0625]},
  8: {label:'白色', display:0xffffff, tint:[.1,.1,.1]},
  9: {label:'蓝色', display:0x436dff, tint:[0,0,.1]},
} as const;
export type BeamColor=keyof typeof beamColors;
export type BeamMount='horizontal'|'up'|'down';
export const beamCardColors=[0,1,2,3,4,5,7,8,9] as const;
const beamMeshes={horizontal:'GAME_PROM_Laser_Base_A',up:'GAME_PROM_Laser_Base_Up',down:'GAME_PROM_Laser_Base_Down'} as const;
const axes=['+X','+Y','−X','−Y','+Z','−Z'] as const;
export const beamDirections:readonly {label:typeof axes[number]; vector:Vec3}[]=[
  {label:'+X',vector:[1,0,0]}, {label:'+Y',vector:[0,1,0]},
  {label:'−X',vector:[-1,0,0]}, {label:'−Y',vector:[0,-1,0]},
  {label:'+Z',vector:[0,0,1]}, {label:'−Z',vector:[0,0,-1]},
];
export function isBeamColor(n:number):n is BeamColor{return Object.hasOwn(beamColors,n);}
export function beamColorValues(color:BeamColor):Record<string,NativeValue>{
  const [x,y,z]=beamColors[color].tint;
  return {color,'tint_color_a.x':x,'tint_color_a.y':y,'tint_color_a.z':z,'tint_color_a.w':1};
}
export function beamMount(values:Record<string,NativeValue>):BeamMount{
  return values.vertical_down?'down':values.vertical_up?'up':'horizontal';
}
export function beamMountValues(mount:BeamMount):Record<string,NativeValue>{
  return {mesh:beamMeshes[mount],vertical_up:mount==='up',vertical_down:mount==='down'};
}
const angle=(yaw:number)=>(Math.round(yaw/90)*90%360+360)%360;
export function beamDirection(mount:BeamMount,yaw:number){
  return beamDirections[mount==='up'?4:mount==='down'?5:angle(yaw)/90];
}
export function beamEntityMount(e:EntityView){
  return beamMount(Object.fromEntries((e.nativeProperties??[]).filter(p=>p.field.name==='vertical_up'||p.field.name==='vertical_down').map(p=>[p.field.name,p.value])));
}
export function beamEntityColor(e:EntityView){return Number(e.nativeProperties?.find(p=>p.field.name==='color')?.value??0);}
export function nextBeamRotation(mount:BeamMount,yaw:number,reverse=false):{mount:BeamMount;yaw:number}{
  if(mount==='horizontal')return {mount,yaw:angle(yaw+(reverse?-90:90))};
  const normalized=angle(yaw),base=normalized%180===0;
  if(((mount==='up')===base)!==reverse)return {mount,yaw:base?normalized+90:normalized-90};
  return {mount:mount==='up'?'down':'up',yaw:normalized};
}
export function beamDirectionEdits(e:EntityView,mount:BeamMount,yaw:number):EditOp[]{
  const ops:EditOp[]=[{kind:'transform',id:e.id,rotation:nativeQuaternion(yaw)}];
  if(beamEntityMount(e)!==mount)ops.unshift({kind:'properties',id:e.id,values:beamMountValues(mount)});
  return ops;
}

type BeamPresetConfig={key:string;color:BeamColor;mount:BeamMount;yaw:number};
export function decodeBeamKey(key:string):BeamPresetConfig|undefined{
  const match=/^beam:([a-f0-9]{24}):(\d):(horizontal|up|down):(0|90|180|270)$/.exec(key);
  if(!match||!isBeamColor(Number(match[2])))return;
  return {key:match[1],color:Number(match[2]) as BeamColor,mount:match[3] as BeamMount,yaw:Number(match[4])};
}
export function configureBeam(p:ObjectPreset,color:BeamColor,mount:BeamMount,yaw=0):ObjectPreset{
  yaw=angle(yaw);
  const base=decodeBeamKey(p.key)?.key??p.key;
  const mesh=beamMeshes[mount],rotation=nativeQuaternion(yaw);
  return {...p,key:`beam:${base}:${color}:${mount}:${yaw}`,label:beamColors[color].label,mesh,
    signature:{...p.signature,color,vertical_up:mount==='up',vertical_down:mount==='down'},
    placementValues:{...beamColorValues(color),...beamMountValues(mount)},placementYaw:yaw,
    values:{...p.values,...Object.fromEntries(rotation.map((v,i)=>['orientation.'+'xyzw'[i],v]))}};
}
export function resolveBeam(catalog:ObjectCatalog,key:string){
  const config=decodeBeamKey(key);
  if(!config)return;
  const source=catalog.presets.find(p=>p.key===config.key&&p.type==='Promesst_Light'&&p.parsed);
  return source?configureBeam(source,config.color,config.mount,config.yaw):undefined;
}
