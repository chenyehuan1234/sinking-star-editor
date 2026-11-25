import {resolveBeam} from './beam-emitter';
import type {ObjectCatalog,ObjectPreset} from './catalog-types';
import type {RegionBundle,Vec3} from './shared';
import {configureGate,gateDraft,gateLibraryDraft,resolveGate,type GateDraft} from './gate-config';
import {colorGateSource,configureColorSwitch,mechanismHexFromTint,numericChannel,resolveColorSwitch,switchSource} from './mechanism-color';
import {gateStem,type GateForm} from './gate-library';

export function placementPreset(catalog:ObjectCatalog,key:string){
  return resolveBeam(catalog,key)??resolveGate(catalog,key)??resolveColorSwitch(catalog,key)??catalog.presets.find(p=>p.key===key);
}

export function colorGate(catalog:ObjectCatalog,color:string,saved?:Partial<GateDraft>,form:GateForm='short'){
  const source=colorGateSource(catalog,form);
  return source?configureGate(catalog,source,{...gateLibraryDraft(catalog,source,saved),customColor:color}):undefined;
}

/** Old palette saves captured the source's response even when only a channel or angle changed. */
export function legacyGatePlacement(p:ObjectPreset,draft:Partial<GateDraft>):Partial<GateDraft>{
  if(p.signature.is_monster_gate??p.values.is_monster_gate)return draft;
  const {notted,open,...settings}=draft;
  return {...settings,...(settings.flavor!==undefined&&placementChannel(settings.flavor)!==placementChannel(gateDraft(p).flavor)?{autoChannel:false}:{})};
}

export const customPressureSwitchStylePreference='customPressureSwitchStyle';
export function matchingPressureSwitch(catalog:ObjectCatalog,gate:ObjectPreset,customStyle?:string){
  if(gate.type!=='Gate'||Boolean(gate.signature.is_monster_gate??gate.values.is_monster_gate))return;
  const draft=gateDraft(gate),style=gateStem(gate).match(/Glyph_([A-D])$/)?.[1];
  if(draft.customColor){
    const source=switchSource(catalog,customStyle)??switchSource(catalog);
    return source?configureColorSwitch(source,draft.customColor):undefined;
  }
  const source=style?switchSource(catalog,style==='C'?'D':style==='D'?'C':style):undefined;
  if(source)return source;
  const fallback=source??switchSource(catalog);
  if(!fallback)return;
  const rgb=(draft.forceField?.color??[1,1,1]).slice(0,3) as Vec3;
  return configureColorSwitch(fallback,mechanismHexFromTint(rgb));
}

export function placementChannel(value:unknown){
  const text=String(value??0);
  return numericChannel(text)?BigInt(text).toString():undefined;
}

export interface GatePair {
  gateKey:string;
  switchKey:string;
  gateBundle?:RegionBundle;
  switchBundle?:RegionBundle;
  channel:string;
  auto:boolean;
  side:'gate'|'switch';
  gateYaw:number;
  switchYaw?:number;
  placedGate:boolean;
  placedSwitch:boolean;
}

export function toggleGatePair(pair:GatePair,yaw:number,allocate:()=>string):GatePair{
  if(pair.side==='gate')return {...pair,side:'switch',gateYaw:yaw};
  const nextGroup=pair.auto&&pair.placedGate&&pair.placedSwitch;
  return {...pair,side:'gate',switchYaw:yaw,...(nextGroup?{channel:allocate(),placedGate:false,placedSwitch:false}:{})};
}
