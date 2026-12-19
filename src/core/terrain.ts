import {parseEntities,type EntityFile,type EntityRecord}from'./entities';import{PropertyCodec}from'./properties';import{GamePackage}from'./package';import type{TerrainOp}from'../shared';
import type {Vec3} from '../shared';
import {cellKey} from '../world-space';
import {plainTerrainMaterial} from '../terrain-paint';

export function appendVoxelTerrain(c:PropertyCodec,file:EntityFile,cells:Vec3[],proto:EntityRecord,id:()=>number,slab=false){
  const {records,types}=file;
  const move=(r:EntityRecord,p:Vec3)=>c.patch(r,{'position.x':p[0],'position.y':p[1],'position.z':p[2],'visual_position.x':p[0],'visual_position.y':p[1],'visual_position.z':p[2]});
  const surface=()=>({id:id(),type:'Inanimate',typeIndex:types.indexOf('Inanimate'),diff:Buffer.from([0xfd])});
  const occupied=new Set(cells.map(cellKey)),chunks=new Map<string,{corner:Vec3;slots:bigint[]}>();
  const material=[plainTerrainMaterial];
  for(const [x,y,z] of cells){
    const corner:Vec3=[Math.floor(x/16)*16,Math.floor(y/16)*16,z],key=cellKey(corner);
    let chunk=chunks.get(key);
    if(!chunk){chunk={corner,slots:Array<bigint>(4).fill(0n)};chunks.set(key,chunk);}
    const bit=(y-corner[1])*16+x-corner[0];
    chunk.slots[bit>>6]|=1n<<BigInt(bit%64);
    const faces=[
      [0,0,1,0,0,0,1],[0,0,-1,1,0,0,0],
      [1,0,0,0,Math.SQRT1_2,0,Math.SQRT1_2],[-1,0,0,0,-Math.SQRT1_2,0,Math.SQRT1_2],
      [0,1,0,-Math.SQRT1_2,0,0,Math.SQRT1_2],[0,-1,0,Math.SQRT1_2,0,0,Math.SQRT1_2]
    ];
    for(const [dx,dy,dz,qx,qy,qz,qw] of faces){
      // Newly painted slabs use native side faces. Keep their top plane even
      // under a second layer, so removing the upper layer reveals it again.
      if(slab?dz!==1:occupied.has(cellKey([x+dx,y+dy,z+dz])))continue;
      records.push(c.patch(move(surface(),[x+dx/2,y+dy/2,z+.5+dz/2]),{entity_name:`editor_voxel_${x},${y},${z}`,mesh:'Shape_Plane_Square_1',materials:material,'orientation.x':qx,'orientation.y':qy,'orientation.z':qz,'orientation.w':qw}));
    }
  }
  for(const {corner,slots} of chunks.values()){
    const record=c.patch(move(proto,corner),{group_id:0,entity_name:slab?'editor_voxel_slab':'editor_voxel_chunk','wall_data.corner.x':0,'wall_data.corner.y':0,'wall_data.corner.z':0,'wall_data.dimensions.x':16,'wall_data.dimensions.y':16,'wall_data.dimensions.z':1,'wall_data.bits.slots':slots.map(String),'wall_data.bits.count':256});
    records.push({...record,id:id(),typeIndex:types.indexOf('Wall_Set')});
  }
}

export function addRegionTerrain(pkg:GamePackage,c:PropertyCodec,file:EntityFile,points:Vec3[]){
  const pending=new Map(points.map(p=>[cellKey(p),p]));
  for(const r of file.records){
    if(!pending.size)break;
    if(r.type!=='Wall_Set')continue;
    const wall=terrainWall(c,r);
    if(!wall)continue;
    const {size:[width,height],origin,volume,slots}=wall;
    for(let block=0;block<slots.length;block++){
      if(!slots[block])continue;
      for(let bit=0;bit<64;bit++){
        const i=block*64+bit;
        if(i>=volume)break;
        if((slots[block]&(1n<<BigInt(bit)))!==0n)pending.delete(cellKey([origin[0]+i%width,origin[1]+Math.floor(i/width)%height,origin[2]+Math.floor(i/(width*height))]));
      }
    }
  }
  if(!pending.size)return;
  const template=terrainTemplate(pkg,c);
  if(!template)throw Error('缺少原生体素模板');
  const next=terrainIdAllocator(file);
  appendVoxelTerrain(c,file,[...pending.values()],template,()=>{
    const id=next();
    if(id>=900*0x100000)throw Error('区域地形实体数量超过原生编号容量');
    return id;
  });
}

type TerrainWall={size:Vec3;origin:Vec3;slots:bigint[];volume:number;integerBounds:boolean};
const terrainWalls=new WeakMap<PropertyCodec,WeakMap<Buffer,TerrainWall|null>>();
function terrainWall(codec:PropertyCodec,record:EntityRecord){
  let cache=terrainWalls.get(codec);
  if(!cache)terrainWalls.set(codec,cache=new WeakMap());
  const found=cache.get(record.diff);
  if(found!==undefined)return found;
  const {complete,fields}=codec.parse(record);
  const field=(name:string)=>fields.find(f=>f.schema.name===name)?.value;
  const number=(name:string)=>Number(field(name)??0);
  if(!complete||number('kind')!==0){cache.set(record.diff,null);return null;}
  const size=['x','y','z'].map(a=>number('wall_data.dimensions.'+a)) as Vec3;
  const volume=size[0]*size[1]*size[2];
  if(volume>1_000_000)throw new Error('地形体积过大');
  const origin=['x','y','z'].map(a=>number('position.'+a)+number('wall_data.corner.'+a)) as Vec3;
  const slots=((field('wall_data.bits.slots')??[]) as string[]).map(BigInt);
  const integerBounds=size.every(n=>Number.isSafeInteger(n)&&n>0)&&origin.every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=1e9);
  const decoded={size,origin,slots,volume,integerBounds};
  cache.set(record.diff,decoded);
  return decoded;
}

/** Tight bounds of the solid cells, without the empty padding of a terrain chunk. */
export function solidTerrainBounds(codec:PropertyCodec,record:EntityRecord){
  const wall=terrainWall(codec,record);
  if(!wall)return null;
  const {origin,size,slots,volume}=wall;
  if(!wall.integerBounds)return [...origin,...size];
  const [width,height]=size,plane=width*height;
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let start=0;start<volume&&start<slots.length*64;start+=64){
    const slot=slots[start/64];
    if(!slot)continue;
    for(let half=0;half<2;half++){
      let bits=Number((slot>>BigInt(half*32))&0xffffffffn);
      while(bits){
        const index=start+half*32+31-Math.clz32(bits&-bits);
        if(index>=volume)break;
        const x=index%width,y=Math.floor(index/width)%height,z=Math.floor(index/plane);
        min[0]=Math.min(min[0],x); min[1]=Math.min(min[1],y); min[2]=Math.min(min[2],z);
        max[0]=Math.max(max[0],x); max[1]=Math.max(max[1],y); max[2]=Math.max(max[2],z);
        bits=(bits&(bits-1))>>>0;
      }
    }
  }
  return min[0]===Infinity?null:[...origin.map((n,i)=>n+min[i]),...max.map((n,i)=>n-min[i]+1)];
}

const terrainTemplates=new WeakMap<GamePackage,WeakMap<PropertyCodec,EntityRecord>>();
function terrainTemplate(pkg:GamePackage,codec:PropertyCodec){
  let byCodec=terrainTemplates.get(pkg);
  if(!byCodec)terrainTemplates.set(pkg,byCodec=new WeakMap());
  let found=byCodec.get(codec);
  if(!found){
    found=parseEntities(pkg.get('data-common/3d_intro_heroes.entities')).records.find(r=>r.type==='Wall_Set'&&Number(codec.get(r,'wall_data.bits.count'))===1);
    if(found)byCodec.set(codec,found);
  }
  return found!;
}

const firstTerrainId=899*0x100000+1;
const terrainIdCapacity=900*0x100000-firstTerrainId;
const terrainIdScratch=new WeakMap<EntityFile,Uint8Array>();
function terrainIdAllocator(file:EntityFile){
  let occupied=terrainIdScratch.get(file);
  if(!occupied)terrainIdScratch.set(file,occupied=new Uint8Array(terrainIdCapacity));
  else occupied.fill(0);
  const bits=occupied;
  for(const {id} of file.records){
    const index=id-firstTerrainId;
    if(index>=0&&index<bits.length)bits[index]=1;
  }
  let cursor=0,overflow:Set<number>|undefined;
  return ()=>{
    while(bits[cursor])cursor++;
    if(cursor>=bits.length){
      overflow??=new Set(file.records.map(r=>r.id));
      while(overflow.has(firstTerrainId+cursor))cursor++;
    }
    return firstTerrainId+cursor++;
  };
}

const voxelPrefix='editor_voxel_';
const voxelPrefixBytes=Buffer.from(voxelPrefix);
const voxelNames=new WeakMap<PropertyCodec,WeakMap<Buffer,string|null>>();

type TerrainCells=Map<string,TerrainOp['cells'][number]>;

function voxelName(c:PropertyCodec,r:EntityRecord){
  let names=voxelNames.get(c);
  if(!names)voxelNames.set(c,names=new WeakMap());
  let key=names.get(r.diff);
  if(key===undefined){
    const name=r.diff.includes(voxelPrefixBytes)?String(c.get(r,'entity_name','')):'';
    key=name.startsWith(voxelPrefix)?name.slice(voxelPrefix.length):null;
    names.set(r.diff,key);
  }
  return key;
}

function terrainEditBounds(cells:TerrainCells){
  if(!cells.size)return;
  const min:Vec3=[Infinity,Infinity,Infinity],max:Vec3=[-Infinity,-Infinity,-Infinity];
  for(const {x,y,z} of cells.values()){
    if(![x,y,z].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<10000))return;
    min[0]=Math.min(min[0],x);min[1]=Math.min(min[1],y);min[2]=Math.min(min[2],z);
    max[0]=Math.max(max[0],x);max[1]=Math.max(max[1],y);max[2]=Math.max(max[2],z);
  }
  return {min,max};
}

function eraseWallCells(c:PropertyCodec,r:EntityRecord,data:TerrainWall,cells:TerrainCells,bounds:ReturnType<typeof terrainEditBounds>){
  const {size,origin,volume,slots:originalSlots}=data,[sx,sy,sz]=size;
  const bounded=data.integerBounds?bounds:undefined;
  if(bounded&&(origin[0]>bounded.max[0]||origin[0]+sx-1<bounded.min[0]||
    origin[1]>bounded.max[1]||origin[1]+sy-1<bounded.min[1]||origin[2]>bounded.max[2]||origin[2]+sz-1<bounded.min[2]))return r;
  let slots=originalSlots;
  function clear(slot:number,bit:bigint){
    if(slots===originalSlots)slots=slots.slice();
    slots[slot]&=~bit;
  }
  if(bounded&&volume<=256&&volume<cells.size){
    for(let i=0;i<volume;i++){
      const slot=i>>6,bit=1n<<BigInt(i%64);
      if(slots[slot]===undefined||(slots[slot]&bit)===0n)continue;
      const x=origin[0]+i%sx,y=origin[1]+Math.floor(i/sx)%sy,z=origin[2]+Math.floor(i/(sx*sy));
      if(cells.has(`${x},${y},${z}`))clear(slot,bit);
    }
  }else{
    for(const p of cells.values()){
      const ix=p.x-origin[0],iy=p.y-origin[1],iz=p.z-origin[2];
      if(!Number.isInteger(ix)||!Number.isInteger(iy)||!Number.isInteger(iz)||ix<0||iy<0||iz<0||ix>=sx||iy>=sy||iz>=sz)continue;
      const i=ix+iy*sx+iz*sx*sy,slot=i>>6;
      if(slots[slot]===undefined)continue;
      const bit=1n<<BigInt(i%64);
      if((slots[slot]&bit)!==0n)clear(slot,bit);
    }
  }
  return slots===originalSlots?r:c.patch(r,{'wall_data.bits.slots':slots.map(String)});
}

function addTerrainCells(c:PropertyCodec,types:string[],proto:EntityRecord,cells:TerrainCells,next:()=>number,push:(record:EntityRecord)=>void){
  const placed=[...cells.values()].filter(cell=>cell.solid);
  if(placed.length>1&&placed.some(({x,y,z})=>cells.get(cellKey([x-1,y,z]))?.solid||cells.get(cellKey([x,y-1,z]))?.solid)){
    const batch:EntityRecord[]=[];
    appendVoxelTerrain(c,{records:batch,types} as EntityFile,placed.map(p=>[p.x,p.y,p.z]),proto,next,true);
    for(const record of batch)push(record);
    return;
  }
  const bare=(type:string):EntityRecord=>({id:next(),type,typeIndex:types.indexOf(type),diff:Buffer.from([0xfd])});
  for(const p of placed){const name=`editor_voxel_${p.x},${p.y},${p.z}`;
    const wall=c.patch(proto,{entity_name:name,group_id:0,'position.x':p.x,'position.y':p.y,'position.z':p.z,'visual_position.x':p.x,'visual_position.y':p.y,'visual_position.z':p.z,'wall_data.corner.x':0,'wall_data.corner.y':0,'wall_data.corner.z':0,'wall_data.dimensions.x':1,'wall_data.dimensions.y':1,'wall_data.dimensions.z':1,'wall_data.bits.slots':['1'],'wall_data.bits.count':1});push({...wall,id:next(),typeIndex:types.indexOf('Wall_Set')});
    const common={entity_name:name,mesh:'Shape_Plane_Square_1',materials:[plainTerrainMaterial],'tint_color_a.x':.6,'tint_color_a.y':.65,'tint_color_a.z':.58};
    push(c.patch(bare('Inanimate'),{...common,'position.x':p.x,'position.y':p.y,'position.z':p.z+1}));
    for(const[dx,dy,qx,qy]of[[1,0,0,Math.SQRT1_2],[-1,0,0,-Math.SQRT1_2],[0,1,-Math.SQRT1_2,0],[0,-1,Math.SQRT1_2,0]])push(c.patch(bare('Inanimate'),{...common,'position.x':p.x+dx/2,'position.y':p.y+dy/2,'position.z':p.z+.5,'orientation.x':qx,'orientation.y':qy,'orientation.w':Math.SQRT1_2}));
  }
}

export function applyTerrain(pkg:GamePackage,c:PropertyCodec,f:EntityFile,op:TerrainOp){
  const cells=new Map(op.cells.map(p=>[cellKey([p.x,p.y,p.z]),p]));
  const bounds=terrainEditBounds(cells),retained:EntityRecord[]=[];
  for(const r of f.records){
    const wall=r.type==='Wall_Set'?terrainWall(c,r):null;
    const key=voxelName(c,r);
    if(key!==null&&cells.has(key))continue;
    const after=wall?eraseWallCells(c,r,wall,cells,bounds):r;
    if(after!==r&&key==='slab'&&!terrainWall(c,after)?.slots.some(Boolean))continue;
    retained.push(after);
  }
  f.records=retained;
  if(op.cells.some(cell=>cell.solid))addTerrainCells(c,f.types,terrainTemplate(pkg,c),cells,terrainIdAllocator(f),r=>retained.push(r));
}

/** Consecutive terrain commands share record locations and ID occupancy. */
export class TerrainReplay {
  private readonly records:Array<EntityRecord|undefined>=[];
  private readonly walls=new Map<number,TerrainWall>();
  private readonly named=new Map<string,number[]>();
  private readonly ids=new Map<number,number>();
  private cursor=firstTerrainId;
  constructor(private readonly pkg:GamePackage,private readonly codec:PropertyCodec,private readonly file:EntityFile){
    for(const record of file.records)this.add(record);
  }
  private add(record:EntityRecord){
    const index=this.records.length;
    this.records.push(record);
    if(record.id>=firstTerrainId)this.ids.set(record.id,(this.ids.get(record.id)??0)+1);
    const name=voxelName(this.codec,record);
    if(name!==null&&name!=='chunk'&&name!=='slab'){
      const group=this.named.get(name);
      if(group)group.push(index);
      else this.named.set(name,[index]);
    }
    if(record.type==='Wall_Set'){
      const wall=terrainWall(this.codec,record);
      if(wall)this.walls.set(index,wall);
    }
  }
  private remove(name:string){
    const indices=this.named.get(name);
    if(!indices)return;
    this.named.delete(name);
    for(const index of indices){
      this.drop(index);
    }
  }
  private drop(index:number){
      const {id}=this.records[index]!;
      this.records[index]=undefined;
      this.walls.delete(index);
      const remaining=this.ids.get(id);
      if(remaining===1){
        this.ids.delete(id);
        this.cursor=Math.min(this.cursor,id);
      }else if(remaining!==undefined)this.ids.set(id,remaining-1);
  }
  apply(op:TerrainOp){
    const cells=new Map(op.cells.map(p=>[cellKey([p.x,p.y,p.z]),p]));
    const bounds=terrainEditBounds(cells);
    for(const key of cells.keys())this.remove(key);
    for(const [index,wall] of this.walls){
      const before=this.records[index]!;
      const after=eraseWallCells(this.codec,before,wall,cells,bounds);
      if(before!==after){
        if(voxelName(this.codec,before)==='slab'&&!terrainWall(this.codec,after)?.slots.some(Boolean)){this.drop(index);continue;}
        this.records[index]=after;
        this.walls.set(index,terrainWall(this.codec,after)!);
      }
    }
    const next=()=>{
      while(this.ids.has(this.cursor))this.cursor++;
      return this.cursor++;
    };
    if(op.cells.some(cell=>cell.solid))addTerrainCells(this.codec,this.file.types,terrainTemplate(this.pkg,this.codec),cells,next,record=>this.add(record));
  }
  finish(){
    this.file.records=this.records.filter((record):record is EntityRecord=>record!==undefined);
  }
}
