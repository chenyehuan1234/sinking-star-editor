import type {NativeValue,ObjectCatalog,ObjectPreset} from './catalog-types';
import type {EntityView,Vec3} from './shared';
import {terrainTint} from './terrain-paint';
import {gateColorValues,gateForm,gateStandardForm,type GateForm} from './gate-library';
import {gateForceAppearance,gateForceValues} from './gate-appearance';

export const defaultMechanismColor='#d36ef0';
export const validMechanismColor=(value:unknown): value is string=>typeof value==='string'&&/^#[\da-f]{6}$/i.test(value);
export const mechanismRgb=(hex:string):Vec3=>[1,3,5].map(index=>Number.parseInt(hex.slice(index,index+2),16)) as Vec3;
export const mechanismHex=(rgb:Vec3)=>'#'+rgb.map(value=>Math.round(Math.max(0,Math.min(255,value))).toString(16).padStart(2,'0')).join('');
export const mechanismHexFromTint=(rgb:Vec3)=>mechanismHex(rgb.map(value=>255*(value<=.0031308?12.92*value:1.055*value**(1/2.4)-.055)) as Vec3);
export function mechanismTint(color:string){
  const rgb=terrainTint(color);
  return gateColorValues([...rgb,1,...rgb,1]);
}
export function entityTintValues(color:string){
  const [red,green,blue]=terrainTint(color);
  return {'tint_color_a.x':red,'tint_color_a.y':green,'tint_color_a.z':blue};
}
export function pressureSwitchTint(color:string){
  return {...entityTintValues(color),'tint_color_a.w':1};
}
export function entityMechanismColor(entity:EntityView){
  const native=Object.fromEntries(entity.nativeProperties?.map(p=>[p.field.name,p.value])??[]);
  const force=gateForceAppearance(native);
  return mechanismHexFromTint(entity.type==='Gate'?force.color.slice(0,3) as Vec3:entity.tint??[1,1,1]);
}
export function entityMechanismColorChanges(entity:EntityView,color:string):Record<string,NativeValue>{
  if(entity.type!=='Gate')return pressureSwitchTint(color);
  const force=gateForceAppearance(Object.fromEntries(entity.nativeProperties?.map(p=>[p.field.name,p.value])??[]));
  return {...mechanismTint(color),...gateForceValues({...force,color:[...terrainTint(color),force.color[3]]})};
}

const gateMesh='GAME_SOKO_Gate_Glyph_A', switchMeshPrefix='GAME_SOKO_Gate_Button_';
export const pressureSwitchStyles=['A','B','C','D'] as const;
export const pressureSwitchStyle=(p:ObjectPreset)=>p.mesh.slice(switchMeshPrefix.length);
export function colorGateSource(catalog:ObjectCatalog,form:GateForm){
  return catalog.presets.find(p=>p.type==='Gate'&&p.parsed&&p.mesh.replace(/_(Down_Short|Down|Side)$/,'')===gateMesh&&
    !p.signature.is_monster_gate&&gateForm(p)===form&&gateStandardForm(p));
}
export function switchSource(catalog:ObjectCatalog,style='A'){
  return catalog.presets.find(p=>p.type==='Switch'&&p.parsed&&p.mesh===switchMeshPrefix+style&&!Number(p.signature.special_type??0));
}
const switchPrefix='switch-color:';
export const colorSwitchSourceKey=(key:string)=>key.startsWith(switchPrefix)?key.split(':')[1]:undefined;
export function configureColorSwitch(source:ObjectPreset,color:string,flavor='0'):ObjectPreset{
  if(source.type!=='Switch'||Number(source.signature.special_type??0)||!validMechanismColor(color)||!numericChannel(flavor))throw Error('开关颜色或频道无效');
  const values={...pressureSwitchTint(color),flavor};
  return {...source,key:switchPrefix+source.key+':'+color.slice(1).toLowerCase()+':'+flavor,label:'自选颜色压力开关',
    values:{...source.values,...values},placementValues:values,placementYaw:0};
}

/** Early custom-switch placements replaced the native masked surface with a flat material. */
export function legacyFlatSwitch(mesh:string,values:Record<string,NativeValue>){
  if(!mesh.startsWith(switchMeshPrefix)||values.flavor===undefined||!Array.isArray(values.materials)||
      values.materials.length!==1||values.materials[0]!=='BasicTint_A')return false;
  return ['x','y','z','w'].every(axis=>typeof values['tint_color_a.'+axis]==='number'&&
    values['tint_color_a.'+axis]===values['tint_color_b.'+axis]);
}
export function resolveColorSwitch(catalog:ObjectCatalog,key:string){
  if(!key.startsWith(switchPrefix))return undefined;
  const match=/^([a-f\d]{24}):([a-f\d]{6}):(-?\d{1,20})$/.exec(key.slice(switchPrefix.length));
  const source=match&&catalog.presets.find(p=>p.key===match[1]&&p.parsed);
  if(!match||!source)throw Error('自选颜色开关的原生来源不可用');
  return configureColorSwitch(source,'#'+match[2],match[3]);
}
export function numericChannel(value:string){
  return /^-?\d{1,20}$/.test(value)&&BigInt(value)>=-9223372036854775808n&&BigInt(value)<=9223372036854775807n;
}
export function nextFreeChannel(used:Iterable<string>){
  const taken=new Set(used);
  let channel=1;
  while(taken.has(String(channel)))channel++;
  return String(channel);
}
