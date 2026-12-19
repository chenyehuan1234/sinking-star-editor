import type {CameraConfig,EntityView,Vec3,LevelView,NativeCameraView,EditOp} from './shared';
import {cameraFloorAnchor,cameraFloorAt} from './camera-layers';
import {cameraViewGivers} from './camera-switching';
export type EditorTool='block'|'tint'|'material'|'water'|'waterTile'|'select'|'translate'|'rotate'|'scale'|'marquee'|'deleteRect'|'stampRect'|'floor'|'wall'|'erase'|'spawn'|'entry'|'copyRegion'|'extrude';
export const cameraDragThreshold=(x:number,y:number,atX:number,atY:number)=>Math.hypot(atX-x,atY-y)>5;
export const isScenery=(e:EntityView)=>['Sun','Point_Light','Inanimate','Decal','Animating','Procedurally_Animating','Outline_Override'].includes(e.type);
export const isAdded=(e:EntityView)=>!e.generatedSurface&&[899,900].includes(e.id>>>20);
export function gameplayObject(e:EntityView){return e.editable&&!['Inanimate','Decal','Animating','Procedurally_Animating','Group','Marker','Wall_Set','Ocean_Map','Level_Entry','Camera_Marker','Trigger','Outline_Override'].includes(e.type);}
export function designVisible(e:EntityView,showBackground=false){return gameplayObject(e)||isAdded(e)||showBackground&&isScenery(e);}
export function selectableObject(e:EntityView,unlockBackground=false){return e.editable&&!e.generatedSurface&&(e.type==='Ocean_Map'||gameplayObject(e)||isAdded(e)||unlockBackground)&&!['Level_Entry','Camera_Control','Camera_Marker'].includes(e.type);}
export function rectangleCells(a:Vec3,b:Vec3,spacing:[number,number]=[1,1],limit=4096):Vec3[]{
  const minX=Math.min(Math.round(a[0]),Math.round(b[0])),maxX=Math.max(Math.round(a[0]),Math.round(b[0])),minY=Math.min(Math.round(a[1]),Math.round(b[1])),maxY=Math.max(Math.round(a[1]),Math.round(b[1]));
  const sx=Math.max(1,Math.round(spacing[0])),sy=Math.max(1,Math.round(spacing[1])),count=(Math.floor((maxX-minX)/sx)+1)*(Math.floor((maxY-minY)/sy)+1);if(count>limit)throw new Error(`一次最多铺设 ${limit} 格，请缩小区域`);
  const result:Vec3[]=[];for(let y=minY;y<=maxY;y+=sy)for(let x=minX;x<=maxX;x+=sx)result.push([x,y,a[2]]);return result;
}
export function nativeQuaternion(yaw:number,rotation:readonly number[]=[0,0,0,1]):[number,number,number,number]{const a=yaw*Math.PI/360,s=Math.sin(a),c=Math.cos(a),[x,y,z,w]=rotation;return[c*x-s*y,s*x+c*y,c*z+s*w,c*w-s*z];}

type RotationObject=Pick<EntityView,'id'|'type'|'position'|'rotation'>;
export type QuickTurnStep=45|90;
export const normalizeYaw=(yaw:number)=>((yaw%360)+360)%360;
export function quickTurn(entities:RotationObject[],direction:1|-1,step:QuickTurnStep,snap=true,pivot?:Vec3):EditOp[]{
  if(step===90)return quarterTurn(entities,direction,snap,pivot);
  if(entities.some(e=>['Wall_Set','Ocean_Map'].includes(e.type)))throw Error('原生地形和水格保持轴对齐，不能直接旋转');
  return entities.map(e=>({kind:'transform',id:e.id,rotation:nativeQuaternion(direction*step,e.rotation)}));
}
export function rotationCenter(entities:RotationObject[],snap=true):Vec3{
  const positions=entities.map(e=>e.position!),center=([0,1,2]as const).map(a=>(Math.min(...positions.map(p=>p[a]))+Math.max(...positions.map(p=>p[a])))/2)as Vec3;
  return snap&&entities.length>1?center.map(v=>Math.round(v))as Vec3:center;
}
export function quarterTurn(entities:RotationObject[],direction:1|-1=1,snap=true,pivot?:Vec3):EditOp[]{
  if(!entities.length)return[];
  if(entities.some(e=>['Wall_Set','Ocean_Map'].includes(e.type)))throw Error('原生地形和水格保持轴对齐，不能直接旋转');
  if(entities.some(e=>!e.position||!e.position.every(Number.isFinite)))throw Error('选中物件缺少有效位置');
  const center=pivot??rotationCenter(entities,snap);
  return entities.map(e=>{const p=e.position!,dx=p[0]-center[0],dy=p[1]-center[1];return{kind:'transform',id:e.id,position:entities.length===1?[...p]:[center[0]-direction*dy,center[1]+direction*dx,p[2]].map(v=>v===0?0:v)as Vec3,rotation:nativeQuaternion(direction*90,e.rotation)};});
}

// Native overview controls are region anchors, not ordinary oriented cameras.
export function overviewCameraForPreview(level:LevelView,camera:NativeCameraView,config?:CameraConfig):NativeCameraView {
 const view=level.camera;
 if(!view?.layered)return camera;
 const explicit=config?.controls?.find(control=>control.id===camera.id)?.overviewFloor;
 if(explicit){
  const z=cameraFloorAnchor(view,explicit);
  if(z!==undefined)return {...camera,position:[camera.position[0],camera.position[1],z]};
 }
 const scrolls=cameraViewGivers(level).filter(giver=>giver.position&&giver.ids.includes(camera.id));
 const naturalFloor=cameraFloorAt(view,camera.position[2]);
 if(!scrolls.length||scrolls.some(giver=>cameraFloorAt(view,giver.position![2])===naturalFloor))return camera;
 return {...camera,position:[camera.position[0],camera.position[1],scrolls[0].position![2]]};
}

export function overviewCoverage(level:LevelView,camera:NativeCameraView){
 const view=level.camera;
 return view?.regions.filter(r=>([2,4].includes(r.kind)||r.kind===1&&r.cameraId===camera.id)&&(!r.cameraId||r.cameraId===camera.id)&&(!view.layered||cameraFloorAt(view,r.position[2])===cameraFloorAt(view,camera.position[2]))).sort((a,b)=>Number(b.cameraId===camera.id)-Number(a.cameraId===camera.id)||Math.abs(a.position[2]-camera.position[2])-Math.abs(b.position[2]-camera.position[2]))[0];
}
export function overviewRegion(level:LevelView,camera:NativeCameraView){
 const region=overviewCoverage(level,camera);
 if(region)return{center:[...region.position]as Vec3,extents:region.extents.map(n=>Math.max(.5,Math.abs(n)))as Vec3};
 const view=level.camera,floor=view?.layered?cameraFloorAt(view,camera.position[2]):undefined;
 const terrain=level.terrain??[],cameraZ=camera.position[2];
 let z=cameraZ,nearest=Infinity;
 for(const p of terrain){
  const distance=Math.abs(p.z-cameraZ);
  if(distance>=nearest||floor&&cameraFloorAt(view!,p.z)!==floor)continue;
  z=p.z;nearest=distance;
 }
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 for(const p of terrain){
  if(Math.abs(p.z-z)>=.51)continue;
  minX=Math.min(minX,p.x-.5);maxX=Math.max(maxX,p.x+.5);
  minY=Math.min(minY,p.y-.5);maxY=Math.max(maxY,p.y+.5);
 }
 if(minX===Infinity)return{center:[camera.position[0],camera.position[1],z]as Vec3,extents:[8,8,2]as Vec3};
 return{center:[(minX+maxX)/2,(minY+maxY)/2,z]as Vec3,extents:[(maxX-minX)/2,(maxY-minY)/2,2]as Vec3};
}
