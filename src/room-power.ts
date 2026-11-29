import {screenAt} from './camera-layout';
import type {CameraView,LevelView} from './shared';
import type {LevelSettingsView} from './level-settings';
import {wrapScreenPoint} from './screen-wrapping';

type Screen=[number,number];
type Layout={origin:Screen;size:Screen};

export function roomBoundaryOpacity(settings?:LevelSettingsView) {
  if(!settings?.spotlight||settings.roomGlow===0)return 0;
  return settings.roomGlow!==undefined&&settings.roomGlow>0?settings.roomGlow:.7;
}

function nativeRoomLayer(camera:CameraView|undefined,z:number) {
  if(!camera?.layered||!camera.layers?.length)return undefined;
  const lower=camera.layers.find(layer=>layer.kind==='underground');
  const upper=camera.layers.find(layer=>layer.kind==='sky');
  if(lower?.boundaryZ!==undefined&&z<lower.boundaryZ)return 'underground';
  if(upper?.boundaryZ!==undefined&&z>upper.boundaryZ)return 'sky';
  if((!lower||lower.boundaryZ!==undefined&&z>lower.boundaryZ)&&
     (!upper||upper.boundaryZ!==undefined&&z<upper.boundaryZ))return 'ground';
}

export function roomPowerPreviewZ(level:LevelView,cameraId:number,editZ:number) {
  if(!level.camera?.layered)return editZ;
  const layer=level.camera.layers?.find(entry=>entry.cameraId===cameraId);
  if(!layer||nativeRoomLayer(level.camera,editZ)===layer.kind)return editZ;
  return layer.baseZ??level.camera.controls.find(camera=>camera.id===cameraId)?.position[2]??editZ;
}

/** This overlay counts only actors available on the displayed height and in the loaded scene. */
export function roomPowerObjects(level:LevelView,layout:Layout,z:number) {
  const topology=level.topology;
  const layer=nativeRoomLayer(level.camera,z);
  return level.entities.flatMap(entity=>{
    if(!entity.position||!['Gem_Slot','Promesst_Light'].includes(entity.type))return [];
    const height=entity.position[2];
    if(layer?nativeRoomLayer(level.camera,height)!==layer:Math.abs(height-z)>.5)return [];
    const at=wrapScreenPoint(entity.position,topology);
    return [{id:entity.id,type:entity.type,room:screenAt(at,layout.origin,layout.size),at}];
  });
}

export function changedPowerRooms(level:LevelView,before:Layout,after:Layout,z:number) {
  const original=roomPowerObjects(level,before,z),byId=new Map(roomPowerObjects(level,after,z).map(entry=>[entry.id,entry]));
  return original.filter(entry=>{
    const next=byId.get(entry.id)!.room;
    return entry.room.some((n,i)=>before.origin[i]+n*before.size[i]!==after.origin[i]+next[i]*after.size[i]||before.size[i]!==after.size[i]);
  }).length;
}
