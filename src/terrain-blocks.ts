import type {EditOp,Vec3,LevelView} from './shared';
import type {EditorMetadata} from './editor-organization';
import type {TerrainFacePaint,TerrainFaceMaterial} from './terrain-paint';

export type BlockAction='move'|'copy'|'delete'|'merge'|'split';
export const pointKey=(p:Vec3)=>p.join(',');
export function regroup(editor:EditorMetadata|undefined,cells:Vec3[],join:boolean){
  const keys=new Set(cells.map(pointKey));
  const blocks=(editor?.terrainBlocks??[]).map(row=>row.filter(key=>!keys.has(key))).filter(row=>row.length>1);
  if(join&&keys.size>1)blocks.push([...keys]);
  return {...editor,groups:editor?.groups??[],terrainBlocks:blocks.length?blocks:undefined};
}
export function selectBlock(editor:EditorMetadata|undefined,terrain:LevelView['terrain'],points:Vec3[],selected:Vec3[],extend:boolean,whole:boolean){
  const keys=new Set(points.map(pointKey));
  if(whole)for(const group of editor?.terrainBlocks??[])if(group.some(k=>keys.has(k)))for(const k of group)keys.add(k);
  if(extend)for(const p of selected)keys.add(pointKey(p));
  const result:Vec3[]=[];
  for(const cell of terrain??[]){
    const p:Vec3=[cell.x,cell.y,cell.z-1];
    if(cell.paintable&&keys.has(pointKey(p)))result.push(p);
  }
  return result;
}
export function paintOps(faces:TerrainFacePaint[],materials:TerrainFaceMaterial[]):EditOp[]{
  const ops:EditOp[]=[];
  for(let i=0;i<Math.max(faces.length,materials.length);i+=4096)
    ops.push({kind:'terrainPaint',id:0,...(i<faces.length?{faces:faces.slice(i,i+4096)}:{}),...(i<materials.length?{materials:materials.slice(i,i+4096)}:{})});
  return ops;
}
export function blockChanges(terrain:LevelView['terrain'],source:Vec3[],delta:Vec3,action:'move'|'copy'|'delete'){
  if(!source.length||source.length>10000||!delta.every(Number.isSafeInteger))throw Error('请选择 1–10000 格，并输入整数偏移');
  const byKey=new Map((terrain??[]).map(c=>[[c.x,c.y,c.z-1].join(','),c]));
  const from=new Set(source.map(pointKey)),remove=action==='copy'?[]:source;
  const target:Vec3[]=[],faces:TerrainFacePaint[]=[],materials:TerrainFaceMaterial[]=[];
  for(const p of source){
    const src=byKey.get(pointKey(p));
    if(!src?.paintable)throw Error('地形已变化，请重新选择');
    if(action==='delete')continue;
    const cell=p.map((n,i)=>n+delta[i]) as Vec3,key=pointKey(cell);
    if(cell.some(v=>Math.abs(v)>=10000))throw Error('目标超出坐标范围');
    if(byKey.has(key)&&(action==='copy'||!from.has(key)))throw Error('目标有其他地形，请调整偏移');
    target.push(cell);
    for(let face=0;face<6;face++){
      const color=src.colors?.[face],material=src.materials?.[face];
      if(color)faces.push({cell,face,color});
      if(material)materials.push({cell,face,material});
    }
  }
  const ops:EditOp[]=[];
  for(const [solid,points] of [[false,remove],[true,target]] as const)if(points.length)
    ops.push({kind:'terrain',id:0,cells:points.map(([x,y,z])=>({x,y,z,solid}))});
  return {remove,target,ops,paint:paintOps(faces,materials)};
}
