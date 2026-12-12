import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import type {RecoveryItem} from '../shared';

// Only snapshots are authoritative. saved.json is a separate commit marker.
const snapshotName=/^([0-9]+-[a-f0-9]{12})\.json$/;
const indexName='summaries-v1.json';
type Row={stamp:string;item:RecoveryItem};
const checksum=(rows:Row[])=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');

function valid(item:RecoveryItem,id:string){
  return item?.id===id&&(item.kind==='manual'||item.kind==='auto')&&
    typeof item.name==='string'&&typeof item.summary==='string'&&typeof item.at==='string'&&
    Date.parse(item.at)===Number(id.split('-')[0]);
}

async function stamp(file:string){
  const stat=await fs.lstat(file,{bigint:true});
  return stat.isFile()?[stat.size,stat.mtimeNs,stat.ctimeNs,stat.ino].join(':'):undefined;
}

async function cached(dir:string):Promise<Map<string,Row>>{
  try{
    const {rows,digest}=JSON.parse(await fs.readFile(path.join(dir,indexName),'utf8'));
    if(Array.isArray(rows)&&checksum(rows)===digest)return new Map(rows.map(row=>[row.item.id,row]));
  }catch{/* Missing or interrupted index writes are repaired from the snapshots. */}
  return new Map();
}

// A scan belongs to one serialized DesignStore operation. Never use cache keys
// as paths or as the list of files to prune.
export async function recoveryIndex(dir:string,worldId:string){
  const names:string[]=await fs.readdir(dir).catch((error:NodeJS.ErrnoException)=>{
    if(error.code==='ENOENT')return [];
    throw error;
  });
  const known=names.includes(indexName)?await cached(dir):new Map<string,Row>();
  const files=await Promise.all(names.filter(name=>snapshotName.test(name)).map(async name=>{
    const file=path.join(dir,name);
    return {file,id:name.slice(0,-5),stamp:await stamp(file).catch(()=>undefined)};
  }));
  let dirty=known.size!==files.length;
  const rows:Row[]=[];
  // Rebuild old/missing entries one at a time, never hold all worlds in memory.
  for(const file of files){
    if(!file.stamp)continue;
    const row=known.get(file.id);
    if(row?.stamp===file.stamp&&valid(row.item,file.id)){
      rows.push(row);
      continue;
    }
    dirty=true;
    try{
      const {item,world}=JSON.parse(await fs.readFile(file.file,'utf8'));
      if(world?.id===worldId&&valid(item,file.id))rows.push({stamp:file.stamp,item});
    }catch{/* One unreadable snapshot must not hide the others. */}
  }
  rows.sort((a,b)=>b.item.at.localeCompare(a.item.at));
  return {
    items:rows.map(row=>row.item),
    async added(item:RecoveryItem){
      const signature=await stamp(path.join(dir,item.id+'.json')).catch(()=>undefined);
      if(signature)rows.unshift({stamp:signature,item});
      dirty=true;
    },
    async prune(kind:RecoveryItem['kind']){
      const limit=kind==='auto'?20:10;
      for(const row of rows.filter(r=>r.item.kind===kind).slice(limit)){
        const file=path.join(dir,row.item.id+'.json');
        if(await stamp(file).catch(()=>undefined)!==row.stamp)continue;
        await fs.rm(file,{force:true});
        rows.splice(rows.indexOf(row),1);
        dirty=true;
      }
    },
    async flush(write:(file:string,data:unknown)=>Promise<void>){
      if(dirty)await write(path.join(dir,indexName),{rows,digest:checksum(rows)}).catch(()=>{});
    },
  };
}
