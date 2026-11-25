import {gateForceAppearance,gateForceValues,type GateForceAppearance} from './gate-appearance';
import {mechanismTint,validMechanismColor} from './mechanism-color';
import {terrainTint} from './terrain-paint';
import {Quaternion,Vector3} from 'three';
import {gateForm,gateFormLabel,gateLibraryGroup,gateDisplayName,gateColors,gateColorValues,gateLibraryColors,gateLibraryForce,type GateForm} from './gate-library';
import type {ObjectPreset,ObjectCatalog,NativeValue} from './catalog-types';import type {EntityView,EditOp} from './shared';
export type GateShape=GateForm;
export interface GateDraft {customColor?:string;autoChannel?:boolean;forceField?:GateForceAppearance;colors?:number[];appearance?:'up'|'down';height:number;sideways:boolean;negate_direction:boolean;notted:boolean;open:boolean;flavor:string;yaw:number}
export const gateShape=gateForm;
export const gateShapeLabel=gateFormLabel;
export function gateVisual(p:ObjectPreset){return JSON.stringify([Boolean(p.signature.is_monster_gate??p.values.is_monster_gate),p.mesh.replace(/_(Down_Short|Down|Side)$/,''),p.materials.map(m=>m.replace(/~[^~]+$/,'~level')).filter((m,i,a)=>m||a.slice(i).some(Boolean)),...['tint_color_a','tint_color_b'].flatMap(k=>['x','y','z','w'].map(a=>p.values[k+'.'+a]??1))]);}
export function gateDraft(p:ObjectPreset):GateDraft {const configured=decodeGateKey(p.key);if(configured)return configured.draft;const v={...p.values,...p.signature};return{forceField:gateForceAppearance(p.values),colors:gateColors(p),appearance:gateForm(p)==='up'?'up':'down',height:Number(v.height??1),sideways:Boolean(v.sideways),negate_direction:Boolean(v.negate_direction),notted:Boolean(v.notted),open:Boolean(v.open),flavor:String(v.flavor??0),yaw:(Math.round(Math.atan2(2*(Number(v['orientation.w']??1)*Number(v['orientation.z']??0)),1-2*Number(v['orientation.z']??0)**2)*180/Math.PI/90)*90+360)%360};}
export function gateDirection(q:readonly number[],sideways:boolean,reverse:boolean){return new Vector3(...(sideways?[-1,0,0]:[0,0,-1])as[number,number,number]).multiplyScalar(reverse?-1:1).applyQuaternion(new Quaternion(...q as[number,number,number,number])).normalize().toArray()as[number,number,number];}
export function gateEntityDirection(e:EntityView){const get=(key:string)=>e.nativeProperties?.find(p=>p.field.name===key)?.value;return gateDirection(e.rotation??[0,0,0,1],Boolean(get('sideways')),Boolean(get('negate_direction')));}
export function gateDirectionChanges(sideways:boolean,reverse:boolean,direction:number){if(!sideways)return{negate_direction:direction===0};const angle=[0,90,180,270][direction];return{yaw:(angle+(reverse?0:180))%360};}
export function gateDirectionOps(entities:EntityView[],direction:number):EditOp[]{return entities.flatMap<EditOp>(e=>{const get=(k:string)=>Boolean(e.nativeProperties?.find(p=>p.field.name===k)?.value),change=gateDirectionChanges(get('sideways'),get('negate_direction'),direction);return 'yaw'in change?[{kind:'transform' as const,id:e.id,yaw:change.yaw}]:[{kind:'properties' as const,id:e.id,values:{negate_direction:change.negate_direction}}];});}
const prefix='gate-config:';
export function decodeGateKey(key:string):{key:string;draft:GateDraft}|null {if(!key.startsWith(prefix))return null;try{const r=JSON.parse(decodeURIComponent(key.slice(prefix.length)));validateGateDraft(r.draft);if(typeof r.key!=='string'||!/^[a-f0-9]{24}$/.test(r.key))throw Error();return r;}catch{throw Error('门闸放置配置无效');}}
export function validateGateDraft(v:GateDraft){if(!v||v.customColor!==undefined&&!validMechanismColor(v.customColor)||v.autoChannel!==undefined&&typeof v.autoChannel!=='boolean'||v.forceField!==undefined&&(!v.forceField||!Array.isArray(v.forceField.color)||v.forceField.color.length!==4||v.forceField.color.some(n=>!Number.isFinite(n)||n<0||n>16)||!Number.isFinite(v.forceField.brightness)||v.forceField.brightness<0||v.forceField.brightness>100)||v.colors!==undefined&&(!Array.isArray(v.colors)||v.colors.length!==8||v.colors.some(n=>!Number.isFinite(n)||n<0||n>16))||v.appearance!==undefined&&!['up','down'].includes(v.appearance)||!Number.isFinite(v.height)||v.height<.25||v.height>4||!['sideways','negate_direction','notted','open'].every(k=>typeof v[k as keyof GateDraft]==='boolean')||typeof v.flavor!=='string'||!/^-?\d{1,20}$/.test(v.flavor)||BigInt(v.flavor)>9223372036854775807n||BigInt(v.flavor)<-9223372036854775808n||!Number.isFinite(v.yaw)||v.yaw%90)throw Error('门闸高度为0.25–4，频道为原生有符号64位整数，旋转为90度倍数');}
export function gateValues(v:GateDraft):Record<string,NativeValue>{validateGateDraft(v);const custom=v.customColor,force=custom?{color:[...terrainTint(custom),v.forceField?.color[3]??.7],brightness:v.forceField?.brightness??2}:v.forceField;return{...(custom?mechanismTint(custom):v.colors?gateColorValues(v.colors):{}),...(force?gateForceValues(force):{}),height:v.height,sideways:v.sideways,negate_direction:v.negate_direction,notted:v.notted,open:v.open,flavor:v.flavor};}
export function configureGate(catalog:ObjectCatalog,p:ObjectPreset,draft:GateDraft):ObjectPreset {
 validateGateDraft(draft);draft={...draft,flavor:BigInt(draft.flavor).toString(),yaw:((draft.yaw%360)+360)%360};const visual=gateLibraryGroup(p),candidates=catalog.presets.filter(v=>v.type==='Gate'&&v.parsed&&gateLibraryGroup(v)===visual),appearance=draft.appearance??(gateForm(p)==='up'?'up':'down'),shape=draft.sideways?'side':appearance==='up'?'up':draft.height<=1?'short':'tall';
 const source=candidates.find(v=>v.template===p.template&&v.sourceId===p.sourceId&&gateForm(v)===shape)??candidates.filter(v=>gateForm(v)===shape).sort((a,b)=>Number(Boolean(a.signature.notted))-Number(Boolean(b.signature.notted))||a.key.localeCompare(b.key))[0];
 if(!source)throw Error('此原版外观没有已验证的对应结构');
 const key=prefix+encodeURIComponent(JSON.stringify({key:source.key,draft})),values=gateValues(draft);return{...source,key,label:draft.customColor?'自选颜色门闸':gateDisplayName({...source,signature:{...source.signature,height:draft.height,sideways:draft.sideways}}),values:{...source.values,...values,'orientation.x':0,'orientation.y':0,'orientation.z':Math.sin(draft.yaw*Math.PI/360),'orientation.w':Math.cos(draft.yaw*Math.PI/360)},signature:{...source.signature,...values},placementValues:values,placementYaw:draft.yaw};
}
export function resolveGate(catalog:ObjectCatalog,key:string){const decoded=decodeGateKey(key);if(!decoded)return null;const source=catalog.presets.find(p=>p.key===decoded.key&&p.type==='Gate');if(!source)throw Error('原生门闸来源不存在');return configureGate(catalog,source,decoded.draft);}

export function gateLibraryDraft(catalog:ObjectCatalog,p:ObjectPreset,saved?:Partial<GateDraft>):GateDraft{
 const draft=gateDraft(p);
 if(!Boolean(p.signature.is_monster_gate??p.values.is_monster_gate)){
  draft.autoChannel=true;
  draft.notted=false;
  draft.open=false;
 }
 return {...draft,...saved,colors:gateLibraryColors(catalog,p),forceField:gateLibraryForce(catalog,p)};
}
