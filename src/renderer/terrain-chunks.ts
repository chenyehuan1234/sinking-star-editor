import {terrainGridMaterial} from './terrain-grid';
import {waterSurfaceMaterial} from './water-surface';
import{waterWet,WaterOcclusion}from'../water-edit';
import * as T from 'three';
import type {LevelView,WaterView} from '../shared';
import {faceNormals,terrainTint,type TerrainMaterial} from '../terrain-paint';
import {chunkTerrain,type TerrainCell} from '../preview-delta';
import {heightVisibility,type SceneDisplay} from './scene-display';
import type {ViewAssets} from './native-assets';
function sameTerrainCell(a:TerrainCell,b:TerrainCell){
 return a.x===b.x&&a.y===b.y&&a.z===b.z&&a.paintable===b.paintable&&
  (a.colors===b.colors||Boolean(a.colors)===Boolean(b.colors)&&faceNormals.every((_,face)=>a.colors?.[face]===b.colors?.[face]));
}
type TexturedFace={cell:TerrainCell;face:number};
export class TerrainChunks {
 private waterCover=new WaterOcclusion();
 private terrain?:TerrainCell[];
 private terrainChunks=new Map<string,TerrainCell[]>();
 private texturedChunks=new Map<string,Map<TerrainMaterial,TexturedFace[]>>();
 private cached=new Map<string,{cells:unknown[];style:string;mesh:T.InstancedMesh}>();
 constructor(readonly root:T.Group,private assets?:Pick<ViewAssets,'material'>,private draw?:()=>void){}
 update(level:LevelView|null,d:SceneDisplay,layer:number,design:boolean,collision:boolean,nativeArt:readonly T.Box3[]=[]){
  if(this.terrain!==level?.terrain){
   this.terrain=level?.terrain;
   this.terrainChunks=chunkTerrain(this.terrain??[]);
   this.texturedChunks.clear();
   if(this.assets)for(const [key,cells] of this.terrainChunks){
    const surfaces=new Map<TerrainMaterial,TexturedFace[]>();
    for(const cell of cells)if(cell.materials)faceNormals.forEach((_,face)=>{
     const material=cell.materials?.[face];
     if(!material||material==='editor_hidden')return;
     const entries=surfaces.get(material)??[];
     entries.push({cell,face});
     surfaces.set(material,entries);
    });
    if(surfaces.size)this.texturedChunks.set(key,surfaces);
   }
  }
  this.waterCover.update(level?.terrain);
  const keep=new Set<string>();
  const style=JSON.stringify([d.mode,d.min,d.max,d.follow,d.upper,layer,level?.overview]);
  const showNativeArt=!design&&d.categories.terrainArt.visible&&nativeArt.length>0&&!level?.overview;
  const put=(key:string,cells:unknown[],waterPositions:T.Vector3[]|undefined,faded:boolean,solid=true)=>{keep.add(key);const water=waterPositions!==undefined,old=this.cached.get(key),signature=style+':'+water+':'+faded+':'+solid+(water?':'+this.waterCover.revision:'');let mesh=old?.mesh;
   if(!old||old.style!==signature||old.cells.length!==cells.length||cells.some((c,i)=>c!==old.cells[i]&&(water||!sameTerrainCell(c as TerrainCell,old.cells[i] as TerrainCell)))){if(old)this.remove(key);const terrainCells=water?[]:cells as TerrainCell[],painted=terrainCells.some(c=>c.colors);const material=water?waterSurfaceMaterial(faded):new T.MeshStandardMaterial({color:painted?0xffffff:0x84978b,roughness:.95,transparent:faded||key.startsWith('hidden:'),opacity:faded?.14:key.startsWith('hidden:')?.32:1,depthWrite:!faded&&!key.startsWith('hidden:'),wireframe:!solid,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});const geometry=water?new T.PlaneGeometry(1,1):new T.BoxGeometry(level?.overview?4:1,level?.overview?4:1,level?.overview?.3:1);
   if(painted)faceNormals.forEach((_,face)=>{
    const colors=new Float32Array(terrainCells.length*3);
    terrainCells.forEach((cell,index)=>colors.set(terrainTint(cell.colors?.[face]??'#84978b'),index*3));
    geometry.setAttribute('terrainFaceTint'+face,new T.InstancedBufferAttribute(colors,3));
   });
   if(water&&(cells[0] as WaterView).kind===1)material.color.setHex(0x627183);
   const positions=waterPositions??terrainCells;
   mesh=new T.InstancedMesh(geometry,material instanceof T.MeshStandardMaterial?terrainGridMaterial(material,painted):material,positions.length);const matrix=new T.Matrix4();for(let i=0;i<positions.length;i++){const p=positions[i];mesh.setMatrixAt(i,matrix.makeTranslation(p.x,p.y,water?p.z:p.z-.5));}mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();this.root.add(mesh);this.cached.set(key,{cells,style:signature,mesh});}
   mesh!.visible=water?d.categories.water.visible:(solid||collision||key.startsWith('hidden:'))&&d.categories.terrain.visible;mesh!.userData.support=!faded&&!(water?d.categories.water.locked:d.categories.terrain.locked);mesh!.userData.faded=faded;
  };
  for(const [key,cells] of this.terrainChunks){
   const nearby=showNativeArt?nativeArt.filter(box=>{
    const [x,y,z]=key.split(',').map(value=>Number(value)*16);
    return box.max.x>=x-.5&&box.min.x<x+16&&box.max.y>=y-.5&&box.min.y<y+16&&box.max.z>=z-1&&box.min.z<z+16;
   }):[];
   for(const faded of [false,true]){
   const height=faded?'faded':'visible';
   const shown=cells.filter(cell=>heightVisibility(cell.z,d,layer)===height);
   const covered=(cell:TerrainCell)=>!cell.paintable&&nearby.some(box=>
    box.min.x<=cell.x-.48&&box.max.x>=cell.x+.48&&box.min.y<=cell.y-.48&&box.max.y>=cell.y+.48&&
    box.min.z<=cell.z+.03&&box.max.z>=cell.z-1.03);
   const hidden=(cell:TerrainCell)=>cell.materials&&Object.values(cell.materials).includes('editor_hidden');
   const invisible=shown.filter(hidden);
   if(invisible.length)put('hidden:'+key+':'+faded,invisible,undefined,faded,false);
   const solid=shown.filter(cell=>!hidden(cell)&&!covered(cell));
   if(solid.length)put(key+':'+faded,solid,undefined,faded);
   if(nearby.length&&collision){
    const wire=shown.filter(covered);
    if(wire.length)put('wire:'+key+':'+faded,wire,undefined,faded,false);
   }
   if(!d.categories.terrain.visible||!d.categories.terrainArt.visible)continue;
   for(const [material,faces] of this.texturedChunks.get(key)??[]){
    const visible=faces.filter(({cell})=>heightVisibility(cell.z,d,layer)===height);
    if(!visible.length)continue;
    const surfaceKey='surface:'+key+':'+material+':'+faded;
    keep.add(surfaceKey);
    this.putTexturedFaces(surfaceKey,visible,material,faded);
   }
   }
  }
  for(const w of level?.waters??[]){if(d.objects?.[`entity:${w.id}`]?.hidden)continue;const vis=heightVisibility(w.gridZ??w.z,d,layer);if(vis==='hidden')continue;const positions=w.cells.flatMap((v,i)=>waterWet(v)&&!this.waterCover.covers(w.x+i%w.width,w.y+Math.floor(i/w.width),w.z)?[new T.Vector3(w.x+i%w.width,w.y+Math.floor(i/w.width),w.z)]:[]);if(positions.length)put('water:'+w.id,[w],positions,vis==='faded');}
  for(const key of this.cached.keys())if(!keep.has(key))this.remove(key);
 }
 private putTexturedFaces(key:string,faces:TexturedFace[],nativeMaterial:TerrainMaterial,faded:boolean){
  const old=this.cached.get(key);
  if(old&&old.cells.length===faces.length&&faces.every((row,i)=>{
   const prior=old.cells[i] as TexturedFace;
   return row.face===prior.face&&sameTerrainCell(row.cell,prior.cell);
  }))return;
  if(old)this.remove(key);
  const material=terrainGridMaterial(new T.MeshStandardMaterial({color:0xffffff,transparent:faded,opacity:faded?.14:1,depthWrite:!faded,side:T.FrontSide}));
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1),material,faces.length);
  const matrix=new T.Matrix4(),direction=new T.Vector3(),rotation=new T.Quaternion(),up=new T.Vector3(0,0,1);
  faces.forEach(({cell,face},i)=>{
   direction.fromArray(faceNormals[face]);
   const at=new T.Vector3(cell.x,cell.y,cell.z-.5).addScaledVector(direction,.501);
   mesh.setMatrixAt(i,matrix.makeRotationFromQuaternion(rotation.setFromUnitVectors(up,direction)).setPosition(at));
   const color=cell.colors?.[face];
   mesh.setColorAt(i,color?new T.Color(...terrainTint(color)):new T.Color(1,1,1));
  });
  mesh.instanceMatrix.needsUpdate=true;
  mesh.computeBoundingSphere();
  mesh.visible=false;
  mesh.userData.faded=faded;
  this.root.add(mesh);
  this.cached.set(key,{cells:faces,style:'texture',mesh});
  void this.assets?.material(nativeMaterial).then(source=>{
   if(this.cached.get(key)?.mesh!==mesh||!source.map)return;
   material.map=source.map;
   material.roughness=source.roughness;
   material.userData.nativeTextureNames=source.userData.nativeTextureNames;
   material.needsUpdate=true;
   mesh.visible=true;
   this.draw?.();
  });
 }
 private remove(key:string){const v=this.cached.get(key);if(!v)return;this.root.remove(v.mesh);v.mesh.dispose();v.mesh.geometry.dispose();(v.mesh.material as T.Material).dispose();this.cached.delete(key);}
 dispose(){for(const key of this.cached.keys())this.remove(key);this.terrain=undefined;this.terrainChunks.clear();this.texturedChunks.clear();this.waterCover.update(undefined);}
}
