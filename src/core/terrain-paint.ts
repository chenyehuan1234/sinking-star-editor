import {hiddenTerrain,faceKey,faceNormals,floorFace,paletteColor,plainTerrainMaterial,terrainMaterialOptions,terrainTint,type TerrainFaceColors,type TerrainFaceMaterial,type TerrainFaceMaterials,type TerrainFacePaint,type TerrainPalette} from '../terrain-paint';
import type {Vec3} from '../shared';
import {position,type EntityFile,type EntityRecord} from './entities';
import type {PropertyCodec} from './properties';
import {Quaternion,Vector3} from 'three';

const paintIdNamespace=899;
const invisibleFlag=1n;
export const paintSurfaceTemplate='a_wiz_out_of_water';
export const legacyMapSurface='editor_map_surface';
export const generatedTerrainName=(name:string)=>name.startsWith('editor_voxel_')||name==='editor_blank_ground';

function whiteboxRecord(codec:PropertyCodec,record:EntityRecord){
  if(record.type==='Wall_Set')return Number(codec.get(record,'kind',0))===0;
  return record.type==='Inanimate'&&record.diff.includes('editor_')&&
    codec.get(record,'mesh','')==='Shape_Plane_Square_1'&&
    (codec.get(record,'entity_name','')===legacyMapSurface||Boolean(generatedFace(codec,record)));
}

export function terrainWhiteboxVisible(codec:PropertyCodec,file:EntityFile){
  return file.records.some(record=>whiteboxRecord(codec,record)&&
    (BigInt(codec.get(record,'entity_flags',0) as string|number)&invisibleFlag)===0n);
}

function generatedFace(codec:PropertyCodec,record:EntityRecord) {
  const key=String(codec.get(record,'entity_name',''));
  const match=/^editor_voxel_(-?\d+),(-?\d+),(-?\d+)$/.exec(key);
  const at=match&&position(record);
  if(!at)return undefined;
  const cell=match.slice(1).map(Number) as Vec3;
  const delta=[at[0]-cell[0],at[1]-cell[1],at[2]-cell[2]-.5];
  const face=faceNormals.findIndex(normal=>normal.every((n,i)=>Math.abs(delta[i]-n*.5)<.02));
  return face>=0?{cell,face}:undefined;
}

function forEachSolid(codec:PropertyCodec,record:EntityRecord,visit:(cell:Vec3,index:number)=>void) {
  const raw=new Map(codec.parse(record).fields.map(f=>[f.schema.name,f.value]));
  if(Number(raw.get('kind')??0)!==0)return;
  const dims=['x','y','z'].map(a=>Number(raw.get('wall_data.dimensions.'+a)??0));
  const volume=dims.reduce((a,b)=>a*b,1);
  if(volume<1||volume>1_000_000)return;
  const corner=['x','y','z'].map(a=>Number(raw.get('position.'+a)??0)+Number(raw.get('wall_data.corner.'+a)??0));
  const slots=raw.get('wall_data.bits.slots');
  if(!Array.isArray(slots))return;
  const [sx,sy]=dims;
  slots.forEach((value,i)=>{
    const bits=BigInt(value);
    if(!bits)return;
    for(let b=0;b<64;b++){
      const bit=i*64+b;
      if(bit>=volume)break;
      if(bits&(1n<<BigInt(b)))visit([corner[0]+bit%sx,corner[1]+Math.floor(bit/sx)%sy,corner[2]+Math.floor(bit/(sx*sy))],bit);
    }
  });
}

const neighborKey=(cell:Vec3,normal:Vec3)=>cell.map((n,i)=>n+normal[i]).join(',');

const paintedSurfaceFlags=524800;
// White deliberately ignores entity colors. This native material multiplies
// entity tint by a white texture, so painted surfaces remain untextured.
export const paintSurfaceMaterial='BasicTint_A';

function surfaceFields(cell:Vec3,face:number,offset:number) {
  const normal=faceNormals[face];
  const [x,y,z]=cell.map((n,i)=>n+normal[i]*offset+(i===2?.5:0));
  return {'position.x':x,'position.y':y,'position.z':z,'visual_position.x':x,'visual_position.y':y,'visual_position.z':z};
}

function newTerrainSurface(codec:PropertyCodec,typeIndex:number,id:number,cell:Vec3,face:number,offset:number,material:string) {
  const rotation=new Quaternion().setFromUnitVectors(new Vector3(0,0,1),new Vector3(...faceNormals[face]));
  return codec.patch({id,type:'Inanimate',typeIndex,diff:Buffer.from([0xfd])},{
    entity_name:'editor_voxel_'+cell.join(','),mesh:'Shape_Plane_Square_1',materials:[material],
    'orientation.x':rotation.x,'orientation.y':rotation.y,'orientation.z':rotation.z,'orientation.w':rotation.w,
    ...surfaceFields(cell,face,offset)
  });
}

function terrainSurfaceIds(records:EntityRecord[]) {
  const used=new Set(records.map(r=>r.id));
  let serial=paintIdNamespace*0x100000+1;
  return ()=>{
    while(used.has(serial))serial++;
    if(serial>=(paintIdNamespace+1)*0x100000)throw Error('地形材质超过原生实体编号容量');
    return serial++;
  };
}

// Split only generated collision data. The editor keeps the original wall IDs
// and placement history. A hidden cell remains solid in the game.
function splitHidden(codec:PropertyCodec,records:EntityRecord[],hidden:Set<string>){
  const next=terrainSurfaceIds(records);
  return records.flatMap(record=>{
    if(record.type!=='Wall_Set'||!generatedTerrainName(String(codec.get(record,'entity_name',''))))return [record];
    const slots=(codec.get(record,'wall_data.bits.slots',[]) as string[]).map(BigInt);
    const mask=slots.map(()=>0n);
    let changed=false;
    forEachSolid(codec,record,(cell,index)=>{
      if(hidden.has(cell.join(','))){mask[index>>6]|=1n<<BigInt(index%64);changed=true;}
    });
    if(!changed)return [record];
    const visible=slots.map((v,i)=>v&~mask[i]);
    const flags=BigInt(String(codec.get(record,'entity_flags',0)))|invisibleFlag;
    const invisible=codec.patch(record,{entity_flags:String(flags),'wall_data.bits.slots':mask.map(String)});
    if(!visible.some(Boolean))return [invisible];
    return [codec.patch(record,{'wall_data.bits.slots':visible.map(String)}),{...invisible,id:next()}];
  });
}

export function runtimeTerrainFaces(codec:PropertyCodec,file:EntityFile):EntityRecord[] {
  const {showWhitebox}=file;
  let records=showWhitebox===undefined?file.records:file.records.map(record=>{
    if(!whiteboxRecord(codec,record))return record;
    const flags=BigInt(codec.get(record,'entity_flags',0) as string|number);
    const next=showWhitebox?flags&~invisibleFlag:flags|invisibleFlag;
    return next===flags?record:codec.patch(record,{entity_flags:next.toString()});
  });
  if(showWhitebox===false)return records;
  const hidden=new Set(file.terrainMaterials?.filter(row=>row.material===hiddenTerrain).map(row=>row.cell.join(',')));
  if(hidden.size)records=splitHidden(codec,records,hidden);
  const faces=new Map<EntityRecord,{cell:Vec3;face:number;neighbor:string;nativeSide:boolean}>();
  for(const record of records){
    if(record.type!=='Inanimate'||!record.diff.includes('editor_voxel_'))continue;
    const face=generatedFace(codec,record);
    if(!face||codec.get(record,'mesh','')!=='Shape_Plane_Square_1')continue;
    const nativeSide=face.face<4&&Number(codec.get(record,'entity_flags',0))!==paintedSurfaceFlags;
    faces.set(record,{...face,neighbor:neighborKey(face.cell,faceNormals[face.face]),nativeSide});
  }
  const walls=records.filter(record=>record.type==='Wall_Set');
  const chunks=new Set(walls.filter(record=>record.diff.includes('editor_voxel_chunk')&&codec.get(record,'entity_name','')==='editor_voxel_chunk'));
  if(!faces.size&&!chunks.size)return records;
  const occupied=new Set<string>(),chunkCells:Vec3[]=[],wanted=new Set<string>();
  for(const {cell,neighbor} of faces.values()){
    wanted.add(cell.join(','));
    wanted.add(neighbor);
  }
  for(const chunk of chunks)forEachSolid(codec,chunk,cell=>{
    chunkCells.push(cell);
    wanted.add(neighborKey(cell,faceNormals[floorFace]));
    wanted.add(neighborKey(cell,faceNormals[5]));
  });
  for(const record of walls){
    forEachSolid(codec,record,cell=>{
      const key=cell.join(',');
      if(wanted.delete(key)&&!hidden.has(key))occupied.add(key);
    });
    if(!wanted.size)break;
  }
  const seen=new Set<string>();
  const rendered=records.flatMap(record=>{
    const face=faces.get(record);
    if(!face)return [record];
    // Wall_Set already draws the unpainted sides and their native grid lines.
    const key=faceKey(face.cell,face.face);
    if(hidden.has(face.cell.join(','))||face.nativeSide||!occupied.has(face.cell.join(','))||occupied.has(face.neighbor)||seen.has(key))return [];
    seen.add(key);
    return [record];
  });
  const typeIndex=file.types.indexOf('Inanimate');
  let next:(()=>number)|undefined;
  // A chunk may have omitted a cap before an adjacent voxel was erased.
  // Restore the cap in the runtime copy without changing replay record IDs.
  for(const cell of chunkCells)for(const face of [floorFace,5]){
    const key=faceKey(cell,face);
    if(hidden.has(cell.join(','))||seen.has(key)||occupied.has(neighborKey(cell,faceNormals[face])))continue;
    next??=terrainSurfaceIds(records);
    rendered.push(newTerrainSurface(codec,typeIndex,next(),cell,face,.5,plainTerrainMaterial));
    seen.add(key);
  }
  return rendered;
}

export function terrainMaterialTextures(file:EntityFile):string[] {
  if(!file.terrainMaterials?.length)return [];
  const used=new Set(file.terrainMaterials.map(row=>row.material));
  return terrainMaterialOptions.filter(option=>used.has(option.material)).flatMap(option=>option.textures);
}

export interface TerrainPaintReplay {
  sources:EntityRecord[];
  patched:Map<EntityRecord,EntityRecord>;
  added:EntityRecord[];
  colors:Map<string,TerrainFaceColors>;
  transfers:TerrainFacePaint[];
  materials:Map<string,TerrainFaceMaterials>;
  materialTransfers:TerrainFaceMaterial[];
}

/** Apply colours to the visual mesh after all geometry edits. Collision stays in Wall_Set. */
export function applyTerrainPaint(codec:PropertyCodec,file:EntityFile,palette:TerrainPalette,changes:Map<string,TerrainFacePaint>,materials:Map<string,TerrainFaceMaterial>,previous?:TerrainPaintReplay,retain=false):TerrainPaintReplay|undefined {
  const paintAll=Object.keys(palette).length>0;
  if(!paintAll&&!changes.size&&!materials.size)return;
  const sources=retain||previous?file.records.filter(record=>record.type==='Wall_Set'||record.type==='Inanimate'||(record.id>>>20)===paintIdNamespace):undefined;
  // Walls and the unpainted mesh determine the result. Other records using the
  // paint namespace also matter because they can change the allocation order.
  if(previous&&sources?.length===previous.sources.length&&sources.every((record,index)=>record===previous.sources[index])){
    if(previous.patched.size)file.records=file.records.map(record=>previous.patched.get(record)??record);
    for(const record of previous.added)file.records.push(record);
    file.terrainColors=previous.colors;
    file.terrainPaint=previous.transfers;
    file.terrainFaceMaterials=previous.materials;
    file.terrainMaterials=previous.materialTransfers;
    return previous;
  }
  const patched=retain?new Map<EntityRecord,EntityRecord>():undefined;
  const originalCount=file.records.length;
  const hidden=new Set([...materials.values()].filter(m=>m.material===hiddenTerrain).map(m=>m.cell.join(',')));
  const chosen=new Set([...changes.values(),...materials.values()].map(item=>item.cell.join(',')));
  const occupied=new Set<string>(),editable=new Map<string,Vec3>(),art=new Map<string,number[]>();
  file.records.forEach((record,index)=>{
    if(record.type==='Wall_Set'){
      const generated=generatedTerrainName(String(codec.get(record,'entity_name','')));
      forEachSolid(codec,record,cell=>{
        const key=cell.join(',');
        if(!hidden.has(key))occupied.add(key);
        if(generated&&(paintAll||chosen.has(key)))editable.set(key,cell);
      });
    }else if(record.type==='Inanimate'&&record.diff.includes('editor_voxel_')){
      const parsed=generatedFace(codec,record);
      if(!parsed)return;
      const key=faceKey(parsed.cell,parsed.face),rows=art.get(key)??[];
      rows.push(index);
      art.set(key,rows);
    }
  });
  const next=terrainSurfaceIds(file.records);
  const typeIndex=file.types.indexOf('Inanimate');
  const faces=new Map<string,TerrainFaceColors>();
  const transfers:TerrainFacePaint[]=[];
  const materialTransfers:TerrainFaceMaterial[]=[];
  const faceMaterials=new Map<string,TerrainFaceMaterials>();
  for(const [key,cell] of editable){
    faceNormals.forEach((normal,face)=>{
      const id=faceKey(cell,face);
      const color=changes.get(id)?.color??paletteColor(palette,face);
      const material=materials.get(id)?.material;
      if(!color&&!material)return;
      if(material===hiddenTerrain||occupied.has(neighborKey(cell,normal))){
        if(color){const row=faces.get(key)??{};row[face]=color;faces.set(key,row);transfers.push({cell,face,color});}
        if(material){const row=faceMaterials.get(key)??{};row[face]=material;faceMaterials.set(key,row);materialTransfers.push({cell,face,material});}
        return;
      }
      const [red,green,blue]=color?terrainTint(color):[1,1,1];
      // Place the static visual surface above the voxel's own surface. The
      // visual transform also needs to be saved for Inanimate records.
      const tint={
        entity_flags:paintedSurfaceFlags,materials:[material??paintSurfaceMaterial],
        ...surfaceFields(cell,face,.51),
        'tint_color_a.x':red,'tint_color_a.y':green,'tint_color_a.z':blue,
        'tint_color_b.x':red,'tint_color_b.y':green,'tint_color_b.z':blue,
      };
      const existing=art.get(id);
      if(existing){
        for(const index of existing){
          const original=file.records[index],painted=codec.patch(original,tint);
          file.records[index]=painted;
          patched?.set(original,painted);
        }
      }else file.records.push(codec.patch(newTerrainSurface(codec,typeIndex,next(),cell,face,.51,material??paintSurfaceMaterial),tint));
      if(color){
        let colors=faces.get(key);
        if(!colors){colors={};faces.set(key,colors);}
        colors[face]=color;
        transfers.push({cell,face,color});
      }
      if(material){
        let surfaces=faceMaterials.get(key);
        if(!surfaces){surfaces={};faceMaterials.set(key,surfaces);}
        surfaces[face]=material;
        materialTransfers.push({cell,face,material});
      }
    });
  }
  file.terrainColors=faces;
  file.terrainPaint=transfers;
  file.terrainMaterials=materialTransfers;
  file.terrainFaceMaterials=faceMaterials;
  if(patched&&sources)return {sources,patched,added:file.records.slice(originalCount),colors:faces,transfers,materials:faceMaterials,materialTransfers};
}
