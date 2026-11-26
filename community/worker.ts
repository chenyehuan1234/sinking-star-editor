import type {D1Database, R2Bucket} from '@cloudflare/workers-types';
import {community} from './app';
import type {Database, Parameter} from './database';

interface Env {
  CATALOG: D1Database;
  COMMUNITY_SOCIAL?:string;
  COMMUNITY_ADMINS?:string;
  COMMUNITY_MEASURE?:string;
  DESIGNS: R2Bucket;
  ASSETS: {fetch(request: Request): Promise<Response>};
}

function d1(binding: D1Database, meter:{read:number;written:number}): Database {
  const prepare = (sql: string, args: Parameter[] = []) => binding.prepare(sql).bind(...args);
  function measure(meta:{rows_read?:number;rows_written?:number}){
    meter.read+=meta.rows_read??0;meter.written+=meta.rows_written??0;
  }
  return {
    async query<Row extends object>(sql: string, args?: Parameter[]) {
      const result=await prepare(sql,args).all<Row>();
      measure(result.meta);return result.results;
    },
    async batch(statements) {
      const results=await binding.batch(statements.map(({sql,args})=>prepare(sql,args)));
      for(const result of results)measure(result.meta);
    },
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!new URL(request.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const meter={read:0,written:0};
    const app = community(d1(env.CATALOG,meter), {
      async get(key) {
        const object = await env.DESIGNS.get(key);
        return object ? Buffer.from(await object.arrayBuffer()) : null;
      },
      async size(key) {
        return (await env.DESIGNS.head(key))?.size ?? null;
      },
      async put(key, bytes) {
        await env.DESIGNS.put(key, new Uint8Array(bytes));
      },
      async remove(key) {
        await env.DESIGNS.delete(key);
      },
    },{social:env.COMMUNITY_SOCIAL==='1',admins:env.COMMUNITY_ADMINS});
    const result=await app(request,request.headers.get('cf-connecting-ip')??'local');
    if(env.COMMUNITY_MEASURE==='1')result.headers.set('server-timing','d1-read;desc="'+meter.read+'", d1-write;desc="'+meter.written+'"');
    return result;
  },
};
