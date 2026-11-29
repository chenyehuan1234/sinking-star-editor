import type {CameraLayerSettings,CameraView} from './shared';

export const extraCameraLayers=['underground','sky'] as const;
export const cameraLayerKinds=['ground',...extraCameraLayers] as const;
export type CameraLayerKind=typeof cameraLayerKinds[number];
export const cameraLayerLabels={ground:'地面',underground:'地下',sky:'天空'} as const;
// The defaults are serialized alongside overrides in the game's Settings records.
export const defaultLayerBoundary={underground:-5,sky:5} as const;
export const defaultLayerBase={ground:0,underground:-10,sky:10} as const;

export function layerAtHeight(z:number,lower?:number,upper?:number):CameraLayerKind|undefined {
 if(lower!==undefined&&z<=lower)return z===lower?undefined:'underground';
 if(upper!==undefined&&z>=upper)return z===upper?undefined:'sky';
 return 'ground';
}

export function cameraFloorAt(view:Pick<CameraView,'layers'>,z:number) {
 return layerAtHeight(z,...cameraFloorBounds(view));
}

function cameraFloorBounds(view:Pick<CameraView,'layers'>):[number|undefined,number|undefined] {
 return [view.layers?.find(l=>l.kind==='underground')?.boundaryZ,view.layers?.find(l=>l.kind==='sky')?.boundaryZ];
}

export function cameraFloorAnchor(view:Pick<CameraView,'layers'>,kind:CameraLayerKind):number|undefined {
 const layer=view.layers?.find(l=>l.kind===kind);
 if(!layer)return;
 const [lower,upper]=cameraFloorBounds(view);
 const base=layer.baseZ??defaultLayerBase[kind];
 if(layerAtHeight(base,lower,upper)===kind)return base;
 if(kind==='ground')return lower!==undefined&&upper!==undefined?(lower+upper)/2:lower!==undefined?lower+1:upper!==undefined?upper-1:0;
 return kind==='underground'?lower!-1:upper!+1;
}

export function readCameraLayers(view:CameraView):CameraLayerSettings {
 const ground=view.layers?.find(layer=>layer.kind==='ground');
 const settings:CameraLayerSettings={ground:{cameraId:ground?.cameraId,baseZ:ground?.baseZ}};
 for(const kind of extraCameraLayers){
  const layer=view.layers?.find(layer=>layer.kind===kind);
  if(layer)settings[kind]={enabled:true,cameraId:layer.cameraId,baseZ:layer.baseZ,boundaryZ:layer.boundaryZ??defaultLayerBoundary[kind]};
 }
 return settings;
}

export function validateCameraLayers(settings:CameraLayerSettings) {
 const validZ=(z:unknown)=>typeof z==='number'&&Number.isFinite(z)&&Math.abs(z)<=10000;
 if(!settings||typeof settings!=='object'||!settings.ground||typeof settings.ground!=='object')throw Error('镜头分层设置无效');
 for(const kind of extraCameraLayers){
  const layer=settings[kind];
  if(layer!==undefined&&(!layer||typeof layer!=='object'||typeof layer.enabled!=='boolean'||!validZ(layer.boundaryZ)))throw Error('镜头分层设置无效');
 }
 const lower=settings.underground?.enabled?Math.fround(settings.underground.boundaryZ):undefined;
 const upper=settings.sky?.enabled?Math.fround(settings.sky.boundaryZ):undefined;
 if(lower!==undefined&&upper!==undefined&&lower>=upper)throw Error('地下分界 Z 必须低于天空分界 Z');
 const ids=new Set<number>();
 for(const kind of cameraLayerKinds){
  const layer=settings[kind];
  if(!layer)continue;
  if(layer.cameraId!==undefined&&(!Number.isInteger(layer.cameraId)||layer.cameraId<1||layer.cameraId>0xffffffff||ids.has(layer.cameraId)))throw Error('每层需要一台不同的玩法镜头');
  if(layer.cameraId!==undefined)ids.add(layer.cameraId);
  if(layer.baseZ!==undefined&&!validZ(layer.baseZ))throw Error('楼层基准 Z 须在 −10000 至 10000 之间');
  if(layer.baseZ!==undefined&&(kind==='ground'||settings[kind]?.enabled)&&layerAtHeight(Math.fround(layer.baseZ),lower,upper)!==kind)throw Error('楼层基准 Z 必须在该层的分界范围内');
 }
}
