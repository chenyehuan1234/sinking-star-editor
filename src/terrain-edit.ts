import type{Vec3}from'./shared';
import{Box3,Ray,Vector3,Plane}from'three';
export type WorkPlane='XY'|'XZ'|'YZ';export type PlaneChoice='auto'|WorkPlane;
const axes:Record<WorkPlane,[number,number,number]>={XY:[0,1,2],XZ:[0,2,1],YZ:[1,2,0]};
export function choosePlane(direction:Vec3,previous:WorkPlane='XY'):WorkPlane{const scores={XY:Math.abs(direction[2]),XZ:Math.abs(direction[1]),YZ:Math.abs(direction[0])},best=(Object.keys(scores)as WorkPlane[]).sort((a,b)=>scores[b]-scores[a])[0];return scores[best]-scores[previous]<.08?previous:best;}
export function planeNormal(plane:WorkPlane){const n=new Vector3();n.setComponent(axes[plane][2],1);return n;}
export function planeRectangle(a:Vec3,b:Vec3,plane:WorkPlane,limit=4096):Vec3[]{const[u,v,n]=axes[plane],loU=Math.min(Math.round(a[u]),Math.round(b[u])),hiU=Math.max(Math.round(a[u]),Math.round(b[u])),loV=Math.min(Math.round(a[v]),Math.round(b[v])),hiV=Math.max(Math.round(a[v]),Math.round(b[v]));if((hiU-loU+1)*(hiV-loV+1)>limit)throw Error(`一次最多编辑 ${limit} 格，请缩小区域`);const result:Vec3[]=[];for(let y=loV;y<=hiV;y++)for(let x=loU;x<=hiU;x++){const p=[...a]as Vec3;p[u]=x;p[v]=y;p[n]=Math.round(a[n]);result.push(p);}return result;}
export class VoxelIndex{readonly cells=new Set<string>();readonly box=new Box3();constructor(cells:{x:number;y:number;z:number}[]){for(const p of cells){this.cells.add(`${p.x},${p.y},${p.z-1}`);this.box.expandByPoint(new Vector3(p.x-.5,p.y-.5,p.z-1));this.box.expandByPoint(new Vector3(p.x+.5,p.y+.5,p.z));}}
 has(p:Vec3){return this.cells.has(p.join(','));}
 // Cells occupy half-open boxes. Touching only an edge/corner does not select it.
 hit(ray:Ray):{cell:Vec3;point:Vector3;normal:Vec3}|null {
  if(this.box.isEmpty())return null;
  const origin=ray.origin.toArray(),dir=ray.direction.toArray();
  if(![...origin,...dir].every(Number.isFinite)||!dir.some(Boolean))return null;
  const lo=this.box.min.toArray(),hi=this.box.max.toArray();
  let entry=-Infinity,exit=Infinity,face=0;
  for(let a=0;a<3;a++){
   if(dir[a]===0){if(origin[a]<lo[a]||origin[a]>=hi[a])return null;continue;}
   const t0=(lo[a]-origin[a])/dir[a],t1=(hi[a]-origin[a])/dir[a];
   const near=Math.min(t0,t1);
   if(near>entry){entry=near;face=a;}
   exit=Math.min(exit,Math.max(t0,t1));
  }
  let t=Math.max(0,entry);
  if(t>=exit)return null;
  // Starting inside a solid has no unique entry face. Use the backwards
  // intersection with that cell, not the nearest face of the entire scene.
  const start=ray.at(t,new Vector3()),cell:Vec3=[0,0,0];
  const step=dir.map(Math.sign),next=[Infinity,Infinity,Infinity];
  const offset=[.5,.5,0];
  const crossing=(a:number)=>(cell[a]-offset[a]+(step[a]>0?1:0)-origin[a])/dir[a];
  let cellEntry=-Infinity;
  for(let a=0;a<3;a++){
   const shifted=start.getComponent(a)+offset[a],nearest=Math.round(shifted);
   // Computing origin + t*dir can lose precision near zero with a distant camera.
   const tolerance=4*Number.EPSILON*Math.max(1,Math.abs(origin[a]),Math.abs(shifted));
   const snap=step[a]!==0&&Math.abs(shifted-nearest)<=tolerance;
   cell[a]=(snap?nearest-(step[a]<0?1:0):Math.floor(shifted))||0;
   if(!step[a])continue;
   next[a]=crossing(a);
   if(entry<0){
    const back=(cell[a]-offset[a]+(step[a]<0?1:0)-origin[a])/dir[a];
    if(back>cellEntry){cellEntry=back;face=a;}
   }
  }
  // A valid ±10000 project crosses at most 60003 grid planes. Keep a
  // finite guard for malformed native bounds as well as degenerate numbers.
  for(let visits=0;t<exit&&visits<65536;visits++){
   if(this.has(cell)){
    const normal:Vec3=[0,0,0];normal[face]=-step[face];
    return {cell:[...cell],point:ray.at(t,new Vector3()),normal};
   }
   const boundary=Math.min(...next);
   if(boundary>=exit||!Number.isFinite(boundary))break;
   const tolerance=4*Number.EPSILON*Math.max(1,Math.abs(boundary));
   let first=true;
   for(let a=0;a<3;a++)if(Math.abs(next[a]-boundary)<=tolerance){
    if(first){face=a;first=false;}
    cell[a]+=step[a];next[a]=crossing(a);
   }
   t=boundary;
  }
  return null;
 }
}
export function adjacentTerrainSide(index:VoxelIndex,ray:Ray,otherSurface?:Vector3):Vec3|undefined{
 const hit=index.hit(ray);
 if(!hit||hit.normal[2]||!hit.normal.some(Boolean))return;
 if(otherSurface&&hit.point.distanceToSquared(ray.origin)>=otherSurface.distanceToSquared(ray.origin))return;
 return [hit.cell[0]+hit.normal[0],hit.cell[1]+hit.normal[1],hit.cell[2]];
}

/** A terrain rectangle owns its workplane and produces at most one commit. */
export class TerrainRectangleGesture{private active=true;private valid=false;private cells:Vec3[]=[];constructor(readonly start:Vec3,readonly plane:WorkPlane,readonly erase=false,readonly exists:(p:Vec3)=>boolean=()=>true,readonly volume?:{normal:Vec3;thickness:number}){}update(end:Vec3){if(!this.active)return[];this.valid=false;this.cells=[];const cells=this.volume?terrainRectCells({start:this.start,end,plane:this.plane,normal:this.volume.normal,thickness:this.volume.thickness,erase:this.erase},this.exists):planeRectangle(this.start,end,this.plane);this.cells=this.volume?cells:this.erase?cells.filter(this.exists):cells;this.valid=true;return this.cells;}finish(commit=true){if(!this.active)return[];this.active=false;return commit&&this.valid?this.cells:[];}cancel(){this.active=false;this.cells=[];this.valid=false;}}

export interface TerrainPreferences {plane:PlaneChoice;brush:boolean;mode:'drag'|'fixed';size:[number,number];thickness:number;directions:[number,number]}
export const defaultTerrainPreferences=():TerrainPreferences=>({plane:'auto',brush:false,mode:'drag',size:[1,1],thickness:1,directions:[1,1]});
export function validateTerrainPreferences(value:TerrainPreferences):TerrainPreferences{if(!value||!['auto','XY','XZ','YZ'].includes(value.plane)||typeof value.brush!=='boolean'||!['drag','fixed'].includes(value.mode)||!Array.isArray(value.size)||value.size.length!==2||!value.size.every(n=>Number.isInteger(n)&&n>=1&&n<=4096)||!Number.isInteger(value.thickness)||value.thickness<1||value.thickness>128||!Array.isArray(value.directions)||value.directions.length!==2||!value.directions.every(n=>n===1||n===-1))throw Error('矩形尺寸须为正整数，厚度为 1–128 层');return structuredClone(value);}
export interface TerrainRectSpec {start:Vec3;end:Vec3;plane:WorkPlane;normal:Vec3;thickness:number;erase:boolean}
export function terrainRectSize(spec:TerrainRectSpec):[number,number,number]{const[u,v]=axes[spec.plane];return[Math.abs(Math.round(spec.end[u])-Math.round(spec.start[u]))+1,Math.abs(Math.round(spec.end[v])-Math.round(spec.start[v]))+1,spec.thickness];}
export function fixedTerrainEnd(start:Vec3,plane:WorkPlane,prefs:TerrainPreferences):Vec3{const[u,v]=axes[plane],end=[...start]as Vec3;end[u]+=(prefs.size[0]-1)*prefs.directions[0];end[v]+=(prefs.size[1]-1)*prefs.directions[1];return end;}
export function terrainRectCells(spec:TerrainRectSpec,exists:(p:Vec3)=>boolean=()=>true):Vec3[]{if(![...spec.start,...spec.end].every(n=>Number.isInteger(n)&&Math.abs(n)<=10000))throw Error('地形坐标须为整数且不能超出 10000 格');const size=terrainRectSize(spec);if(!Number.isInteger(spec.thickness)||spec.thickness<1||spec.thickness>128)throw Error('厚度为 1–128 层');if(size.reduce((a,b)=>a*b,1)>4096)throw Error('一次最多编辑 4096 格，请缩小长宽或厚度');const normal=planeNormal(spec.plane).toArray();if(spec.normal.some((n,i)=>n!==normal[i]&&n!==-normal[i])||Math.abs(spec.normal.reduce((a,b)=>a+b,0))!==1)throw Error('工作面法线无效');const cells:Vec3[]=[];for(const p of planeRectangle(spec.start,spec.end,spec.plane))for(let n=0;n<spec.thickness;n++){const at=p.map((v,i)=>v+spec.normal[i]*n*(spec.erase?-1:1))as Vec3;if(!spec.erase||exists(at))cells.push(at);}return cells;}

export interface TerrainFaceFrame {plane:WorkPlane;normal:Vec3;start:Vec3;empty:boolean}
/** Surface mode follows the picked face. Empty space starts with ground whose top is Z=0. */
export function terrainSurfaceFrame(index:VoxelIndex,ray:Ray,choice:PlaneChoice='auto',erase=false):TerrainFaceFrame|null {
 const hit=index.hit(ray);
 if(!hit){if(erase)return null;const at=ray.intersectPlane(new Plane(new Vector3(0,0,1),0),new Vector3());if(!at)return null;return{plane:'XY',normal:[0,0,1],start:[Math.round(at.x),Math.round(at.y),-1],empty:true};}
 const plane=choice==='auto'?(hit.normal[2]?'XY':hit.normal[1]?'XZ':'YZ'):choice;
 const normal=choice==='auto'?[...hit.normal]as Vec3:planeNormal(plane).multiplyScalar(planeNormal(plane).dot(ray.direction)>0?-1:1).toArray()as Vec3;
 return{plane,normal,start:hit.cell.map((n,i)=>n+(erase?0:normal[i]))as Vec3,empty:false};
}
