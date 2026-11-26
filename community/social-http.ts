import {randomBytes,createHash} from 'node:crypto';
import type {Database} from './database';

export type Identity={id:string;username:string;key:string};
export class SocialError extends Error {constructor(readonly status:number,message:string){super(message);}}
export const fail=(status:number,message:string):never=>{throw new SocialError(status,message);};
export const reply=(value:unknown,status=200,headers:HeadersInit={})=>Response.json(value,{status,headers:{'cache-control':'private, no-store',...headers}});
export const uid=(bytes=16)=>randomBytes(bytes).toString('hex');
export const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export const now=()=>new Date().toISOString();
export const after=(ms:number)=>new Date(Date.now()+ms).toISOString();
export const day=()=>now().slice(0,10);
export const rowId=(value:unknown):string=>typeof value==='string'&&/^[a-f\d]{32}$/.test(value)?value:fail(400,'Invalid ID');
export const proof=(value:unknown):string=>typeof value==='string'&&/^[a-f\d]{64}$/.test(value)?value:fail(400,'Invalid device request');
export function text(value:unknown,max:number,optional=false){
  if(optional&&(value===undefined||value===null))return '';
  if(typeof value!=='string')return fail(400,'Invalid text');
  const result=value.normalize('NFC').trim();
  if((!optional&&!result)||result.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(result))return fail(400,'Invalid text length');
  return result;
}
export async function fields(request:Request,limit=16_384):Promise<Record<string,unknown>>{
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')??''))return fail(415,'Expected JSON');
  if(Number(request.headers.get('content-length'))>limit)return fail(413,'Request too large');
  const reader=request.body?.getReader();if(!reader)return fail(400,'Expected JSON');
  const decoder=new TextDecoder();let output='',bytes=0;
  try{
    while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.length;if(bytes>limit)return fail(413,'Request too large');output+=decoder.decode(part.value,{stream:true});}
    const parsed:unknown=JSON.parse(output+decoder.decode());
    if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')return fail(400,'Expected JSON object');
    return parsed as Record<string,unknown>;
  }catch(error){if(error instanceof SocialError)throw error;return fail(400,'Invalid JSON');}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function pagination(url:URL){
  const page=Number(url.searchParams.get('page')??0);
  if(!Number.isInteger(page)||page<0||page>250)return fail(400,'Invalid page');
  return {offset:page*20,page};
}
export const pack=<T>(items:T[],page:number)=>({items:items.slice(0,20),next:items.length>20?page+1:null});
export async function quota(db:Database,key:string,limit:number){
  const rows=await db.query('INSERT INTO limits(key,value) VALUES(?,1) ON CONFLICT(key) DO UPDATE SET value=value+1 WHERE value<? RETURNING value',['social:'+day()+':'+key,limit]);
  if(!rows.length)fail(429,'Too many requests. Try again later.');
}
export function audit(actor:string,action:string,target:string,detail=''){
  return {sql:'INSERT INTO community_audit(actor,action,target,detail) VALUES(?,?,?,?)',args:[actor,action,target,detail]};
}
