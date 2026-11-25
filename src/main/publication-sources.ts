import fs from 'node:fs/promises';
import path from 'node:path';
import {digest,type ShareDesign} from '../core/share';
import type {HomeShareSource} from '../home-types';
import {atomicWrite} from './service';

export function publicationIdentity(design:ShareDesign){
  return digest(JSON.stringify(design.format==='sinking-star-project'
    ?[design.format,design.name]:[design.format,design.id]));
}

interface PublicationSource {
  source:HomeShareSource;
  identity:string;
}

export class PublicationSources {
  constructor(private readonly root:string){}

  private file(id:string){
    if(!/^[a-f0-9]{32}$/.test(id))throw Error('作品标识无效');
    return path.join(this.root,id+'.json');
  }

  async read(id:string):Promise<PublicationSource|undefined>{
    const file=this.file(id);
    const result=await fs.readFile(file,'utf8').then(value=>JSON.parse(value)).catch(()=>undefined);
    if(!result||typeof result.identity!=='string'||!/^[a-f0-9]{64}$/.test(result.identity))return;
    const source=result.source;
    if(!source||!['project','library'].includes(source.kind)||typeof source.key!=='string'||!/^[a-f0-9]{64}$/.test(source.key)||
      source.level!==undefined&&typeof source.level!=='string')return;
    return result;
  }

  remember(id:string,source:HomeShareSource,identity:string){
    return atomicWrite(this.file(id),JSON.stringify({source,identity}));
  }
}
