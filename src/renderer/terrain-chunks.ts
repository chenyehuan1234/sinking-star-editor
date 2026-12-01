import {terrainGridMaterial} from './terrain-grid';
import {waterSurfaceMaterial} from './water-surface';
import{waterWet,WaterOcclusion}from'../water-edit';
import * as T from 'three';
import type {LevelView,WaterView} from '../shared';
import {faceNormals,terrainTint} from '../terrain-paint';
import {chunkTerrain,type TerrainCell} from '../preview-delta';
import {categoryOf,heightVisibility,type SceneDisplay} from './scene-display';
function sameTerrainCell(a:TerrainCell,b:TerrainCell){
 return a.x===b.x&&a.y===b.y&&a.z===b.z&&
  (a.colors===b.colors||Boolean(a.colors)===Boolean(b.colors)&&faceNormals.every((_,face)=>a.colors?.[face]===b.colors?.[face]));
}
export class TerrainChunks {
 private waterCover=new WaterOcclusion();
 private terrain?:TerrainCell[];
 private terrainChunks=new Map<string,TerrainCell[]>();
 private cached=new Map<string,{cells:unknown[];style:string;mesh:T.InstancedMesh}>();
 constructor(readonly root:T.Group){}
 update(level:LevelView|null,d:SceneDisplay,layer:number,design:boolean,collision:boolean){
  if(this.terrain!==level?.terrain){this.terrain=level?.terrain;this.terrainChunks=chunkTerrain(this.terrain??[]);}
  this.waterCover.update(level?.terrain);const keep=new Set<string>(),designSurface=design||!d.categories.terrainArt?.visible||!level?.entities.some(e=>!!e.mesh&&(categoryOf(e)==="terrainArt"||e.generatedSurface)&&heightVisibility(e.position?.[2]??0,d,layer)!=="hidden"),style=JSON.stringify([d.mode,d.min,d.max,d.follow,d.upper,layer,designSurface,level?.overview]);
  const put=(key:string,cells:unknown[],waterPositions:T.Vector3[]|undefined,faded:boolean)=>{keep.add(key);const water=waterPositions!==undefined,old=this.cached.get(key),signature=style+':'+water+':'+faded+(water?':'+this.waterCover.revision:'');let mesh=old?.mesh;
   if(!old||old.style!==signature||old.cells.length!==cells.length||cells.some((c,i)=>c!==old.cells[i]&&(water||!sameTerrainCell(c as TerrainCell,old.cells[i] as TerrainCell)))){if(old)this.remove(key);const terrainCells=water?[]:cells as TerrainCell[],painted=terrainCells.some(c=>c.colors);const material=water?waterSurfaceMaterial(faded):new T.MeshStandardMaterial({color:painted?0xffffff:0x84978b,roughness:.95,transparent:faded,opacity:faded?.14:1,depthWrite:!faded,wireframe:!designSurface,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});const geometry=water?new T.PlaneGeometry(1,1):new T.BoxGeometry(level?.overview?4:1,level?.overview?4:1,level?.overview?.3:1);
   if(painted)faceNormals.forEach((_,face)=>{
    const colors=new Float32Array(terrainCells.length*3);
    terrainCells.forEach((cell,index)=>colors.set(terrainTint(cell.colors?.[face]??'#84978b'),index*3));
    geometry.setAttribute('terrainFaceTint'+face,new T.InstancedBufferAttribute(colors,3));
   });
   if(water&&(cells[0] as WaterView).kind===1)material.color.setHex(0x627183);
   const positions=waterPositions??terrainCells;
   mesh=new T.InstancedMesh(geometry,material instanceof T.MeshStandardMaterial?terrainGridMaterial(material,painted):material,positions.length);const matrix=new T.Matrix4();for(let i=0;i<positions.length;i++){const p=positions[i];mesh.setMatrixAt(i,matrix.makeTranslation(p.x,p.y,water?p.z:p.z-.5));}mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();this.root.add(mesh);this.cached.set(key,{cells,style:signature,mesh});}
   mesh!.visible=water?d.categories.water.visible:(designSurface||collision)&&d.categories.terrain.visible;mesh!.userData.support=!faded&&!(water?d.categories.water.locked:d.categories.terrain.locked);mesh!.userData.faded=faded;
  };
  for(const[key,cells]of this.terrainChunks)for(const faded of[false,true]){const shown=cells.filter(c=>heightVisibility(c.z,d,layer)===(faded?'faded':'visible'));if(shown.length)put(key+':'+faded,shown,undefined,faded);}
  for(const w of level?.waters??[]){if(d.objects?.[`entity:${w.id}`]?.hidden)continue;const vis=heightVisibility(w.gridZ??w.z,d,layer);if(vis==='hidden')continue;const positions=w.cells.flatMap((v,i)=>waterWet(v)&&!this.waterCover.covers(w.x+i%w.width,w.y+Math.floor(i/w.width),w.z)?[new T.Vector3(w.x+i%w.width,w.y+Math.floor(i/w.width),w.z)]:[]);if(positions.length)put('water:'+w.id,[w],positions,vis==='faded');}
  for(const key of this.cached.keys())if(!keep.has(key))this.remove(key);
 }
 private remove(key:string){const v=this.cached.get(key);if(!v)return;this.root.remove(v.mesh);v.mesh.dispose();v.mesh.geometry.dispose();(v.mesh.material as T.Material).dispose();this.cached.delete(key);}
 dispose(){for(const key of this.cached.keys())this.remove(key);this.terrain=undefined;this.terrainChunks.clear();this.waterCover.update(undefined);}
}
