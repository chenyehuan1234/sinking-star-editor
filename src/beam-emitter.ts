import type {NativeValue, ObjectCatalog, ObjectPreset} from './catalog-types';
import type {EditOp, EntityView, Vec3} from './shared';
import {nativeQuaternion,normalizeYaw,type QuickTurnStep} from './editor-math';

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
export const beamDirections:readonly {label:string;mount:BeamMount;yaw?:number}[]=[
  {label:'+X',mount:'horizontal',yaw:0},{label:'+Y',mount:'horizontal',yaw:90},
  {label:'−X',mount:'horizontal',yaw:180},{label:'−Y',mount:'horizontal',yaw:270},
  {label:'+X +Y',mount:'horizontal',yaw:45},{label:'−X +Y',mount:'horizontal',yaw:135},
  {label:'−X −Y',mount:'horizontal',yaw:225},{label:'+X −Y',mount:'horizontal',yaw:315},
  {label:'+Z',mount:'up'},{label:'−Z',mount:'down'},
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
export function beamDirection(mount:BeamMount,yaw:number):{label:string;vector:Vec3}{
  const option=beamDirections.find(option=>option.mount===mount&&(option.yaw===undefined||Math.abs(normalizeYaw(yaw-option.yaw+180)-180)<.1));
  const angle=yaw*Math.PI/180;
  const vector:Vec3=mount==='up'?[0,0,1]:mount==='down'?[0,0,-1]:
    [Math.cos(angle),Math.sin(angle),0].map(n=>Math.abs(n)<1e-12?0:n) as Vec3;
  return {label:option?.label??(Math.round(normalizeYaw(yaw)*10)/10)+'°',vector};
}
export function beamEntityMount(e:EntityView){
  return beamMount(Object.fromEntries((e.nativeProperties??[]).filter(p=>p.field.name==='vertical_up'||p.field.name==='vertical_down').map(p=>[p.field.name,p.value])));
}
export function beamEntityColor(e:EntityView){return Number(e.nativeProperties?.find(p=>p.field.name==='color')?.value??0);}
export function nextBeamRotation(mount:BeamMount,yaw:number,reverse=false,step:QuickTurnStep=90):{mount:BeamMount;yaw:number}{
  const normalized=normalizeYaw(yaw);
  if(mount==='horizontal'||step===45)return {mount,yaw:normalizeYaw(normalized+(reverse?-step:step))};
  const base=Math.round(normalized/90)%2===0;
  if(((mount==='up')===base)!==reverse)return {mount,yaw:normalizeYaw(normalized+(base?90:-90))};
  return {mount:mount==='up'?'down':'up',yaw:normalized};
}
export function beamDirectionEdits(e:EntityView,mount:BeamMount,yaw:number):EditOp[]{
  const ops:EditOp[]=[{kind:'transform',id:e.id,rotation:nativeQuaternion(yaw)}];
  if(beamEntityMount(e)!==mount)ops.unshift({kind:'properties',id:e.id,values:beamMountValues(mount)});
  return ops;
}

type BeamPresetConfig={key:string;color:BeamColor;mount:BeamMount;yaw:number};
export function decodeBeamKey(key:string):BeamPresetConfig|undefined{
  const match=/^beam:([a-f0-9]{24}):(\d):(horizontal|up|down):([0-9]+(?:\.[0-9]+)?)$/.exec(key);
  if(!match||!isBeamColor(Number(match[2]))||Number(match[4])>=360)return;
  return {key:match[1],color:Number(match[2]) as BeamColor,mount:match[3] as BeamMount,yaw:Number(match[4])};
}
export function configureBeam(p:ObjectPreset,color:BeamColor,mount:BeamMount,yaw=0):ObjectPreset{
  yaw=normalizeYaw(Math.round(yaw*10000)/10000);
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
