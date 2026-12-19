import type {Vec3} from './shared';

export const plainTerrainMaterial='White';
export const hiddenTerrain='editor_hidden';
export const terrainMaterialOptions=[
  {material:'Floor_Tile_A',label:'石砖',textures:['Floor_Tile_A-DIFFR','Floor_Tile_A-normal']},
  {material:'Floor_Tile_B',label:'花纹地砖',textures:['Floor_Tile_B-DIFFR','Floor_Tile_B-normal']},
  {material:'Cobblestone_B',label:'鹅卵石',textures:['CobbleStone_A-DIFFR','CobbleStone_A-normal']},
  {material:'Brick_A',label:'砖墙',textures:['Brick_A-DIFFR','Brick_A-normal']},
  {material:'ARCH_THAI_Floor_WoodBoards',label:'木板',textures:['Arch_Thai_WoodFloor_A-DIFFR','Arch_Thai_WoodFloor_A-normal']},
  {material:'Metal_Simple_Iron',label:'铁板',textures:['Metal_Generic_A-diffuse','Metal_Generic_A-normal']},
] as const;
export type TerrainMaterial = typeof hiddenTerrain|typeof terrainMaterialOptions[number]['material'];
export const validTerrainMaterial=(value:unknown):value is TerrainMaterial=>value===hiddenTerrain||terrainMaterialOptions.some(option=>option.material===value);

// Faces are indexed in the same order as Three.js BoxGeometry.
export const faceNormals:readonly Vec3[] = [
  [1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],
];
export const floorFace=4;
export type TerrainPlacementKind = 'floor'|'wall';
export type TerrainColor = string;
export type TerrainPalette = Partial<Record<TerrainPlacementKind,TerrainColor>>;
export type TerrainFaceColors = Partial<Record<number,TerrainColor>>;
export type TerrainFaceMaterials = Partial<Record<number,TerrainMaterial>>;
export interface TerrainAppearance {color?:TerrainColor; material?:TerrainMaterial}
export interface TerrainFacePaint {cell:Vec3; face:number; color:TerrainColor|null}
export interface TerrainFaceMaterial {cell:Vec3; face:number; material:TerrainMaterial|null}

export const faceKey=(cell:Vec3,face:number)=>cell.join(',')+':'+face;
export const faceIndex=(normal:Vec3)=>faceNormals.findIndex(n=>n.every((v,i)=>v===normal[i]));
export const paletteColor=(palette:TerrainPalette,face:number)=>palette[face===floorFace?'floor':'wall'];
export const validTerrainColor=(color:unknown):color is TerrainColor=>typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color);

export function terrainFaceAppearance(cells:readonly {x:number;y:number;z:number;colors?:TerrainFaceColors;materials?:TerrainFaceMaterials}[],cell:Vec3,normal:Vec3,palette:TerrainPalette={}):TerrainAppearance {
  const face=faceIndex(normal);
  const source=cells.find(p=>p.x===cell[0]&&p.y===cell[1]&&p.z===cell[2]+1);
  return {color:source?.colors?.[face]??paletteColor(palette,face),material:source?.materials?.[face]};
}

export function terrainPlacementFaces(cells:Vec3[],kind:TerrainPlacementKind,color:TerrainColor):TerrainFacePaint[] {
  const faces=kind==='floor'?[floorFace]:[0,1,2,3];
  return cells.flatMap(cell=>faces.map(face=>({cell,face,color})));
}

export function terrainPlacementMaterials(cells:Vec3[],kind:TerrainPlacementKind,material:TerrainMaterial):TerrainFaceMaterial[] {
  return cells.flatMap(cell=>(material===hiddenTerrain?[0,1,2,3,4,5]:kind==='floor'?[floorFace]:[0,1,2,3]).map(face=>({cell,face,material})));
}

export function validateTerrainPalette(palette:TerrainPalette) {
  if(!palette||typeof palette!=='object'||Array.isArray(palette)||
    Object.entries(palette).some(([key,color])=>!['floor','wall'].includes(key)||!validTerrainColor(color)))throw Error('地形默认色无效');
}

function validFace(item:{cell:Vec3;face:number}|null) {
  return item&&Array.isArray(item.cell)&&item.cell.length===3&&item.cell.every(n=>Number.isInteger(n)&&Math.abs(n)<10000)&&
    Number.isInteger(item.face)&&item.face>=0&&item.face<faceNormals.length;
}

export function validateTerrainFaces(faces:TerrainFacePaint[],limit:number,allowReset=true) {
  if(!Array.isArray(faces)||faces.length>limit||faces.some(item=>!validFace(item)||
    !(validTerrainColor(item.color)||allowReset&&item.color===null)))throw Error('地形刷色数据无效');
}

export function validateTerrainMaterials(faces:TerrainFaceMaterial[],limit:number,allowReset=true) {
  if(!Array.isArray(faces)||faces.length>limit||faces.some(item=>!validFace(item)||
    !(validTerrainMaterial(item.material)||allowReset&&item.material===null)))throw Error('地形材质数据无效');
}

export function rotateTerrainFace(face:number,yaw:number) {
  if(face>=4)return face;
  const ordered=[0,2,1,3];
  return ordered[(ordered.indexOf(face)+(yaw/90)%4+4)%4];
}

export function terrainTint(color:TerrainColor):Vec3{
  const ch=(index:number)=>{
    const v=parseInt(color.slice(index,index+2),16)/255;
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
  };
  return [ch(1),ch(3),ch(5)];
}
