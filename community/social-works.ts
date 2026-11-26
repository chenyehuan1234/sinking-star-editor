import type {Database} from './database';
import type {ShareManifest,SharedWork} from '../src/share-types';
import {searchKey} from '../src/level-catalog';
import {audit,day,fail,hash,pack,pagination,reply,rowId,text,uid,type Identity} from './social-http';

const weights=(alias:string,date:string)=>`max(0,7-cast(julianday(date('now'))-julianday(date(${alias}.${date})) AS INTEGER))`;
const stats=`(SELECT count(*) FROM community_likes WHERE work=w.id) AS likes,
 (SELECT count(*) FROM community_comments WHERE work=w.id AND hidden=0) AS comments,
 (SELECT count(*) FROM community_fetches WHERE work=w.id) AS downloads`;
const heat=`(
 coalesce((SELECT sum(3*${weights('l','created')}) FROM community_likes l WHERE l.work=w.id AND l.created>=date('now','-6 days')),0)
 +coalesce((SELECT sum(2*${weights('c','created')}) FROM community_comments c WHERE c.work=w.id AND c.hidden=0 AND c.created>=date('now','-6 days')),0)
 +coalesce((SELECT sum(${weights('d','day')}) FROM community_fetches d WHERE d.work=w.id AND d.day>=date('now','-6 days')),0)
 ) AS heat`;
const workFields=`w.id,w.account,w.created,w.updated,w.active,r.id AS release,r.title,r.description,r.version,r.manifest,r.bytes,r.cover,r.previews,r.tags,a.username`;
type WorkRow={id:string;account:string;created:string;updated:string;active:number;release:string;title:string;description:string;version:string;manifest:string;bytes:number;cover:string|null;previews:string;tags:string;username:string;likes:number;comments:number;downloads:number};
const workJson=(row:WorkRow):SharedWork=>{
  const {hasSolution,...manifest}=JSON.parse(row.manifest) as ShareManifest&{hasSolution?:boolean};
  return {id:row.id,title:row.title,description:row.description,author:row.username,authorId:row.account,owner:false,created:row.created,updated:row.updated,version:row.version,
    cover:!!row.cover,previews:Object.keys(JSON.parse(row.previews)),tags:JSON.parse(row.tags),manifest,size:row.bytes,hasSolution,scenePreview:true,fullImagePreview:true,
    stats:{likes:row.likes,comments:row.comments,downloads:row.downloads},active:!!row.active};
};

export async function recordDownload(db:Database,work:string,visitor:string,account?:string){
  await db.query('INSERT INTO community_fetches(work,day,visitor) VALUES(?,?,?) ON CONFLICT DO NOTHING',[work,day(),account??hash(day()+':'+visitor)]);
}
export function socialWorks(db:Database,need:(current:Identity|null)=>Identity,staff:(current:Identity|null)=>Identity){
  async function active(id:unknown){
    const [work]=await db.query<{id:string;account:string;latest:string;manifest:string}>(`SELECT w.id,w.account,w.latest,r.manifest FROM works w JOIN releases r ON r.id=w.latest WHERE w.id=? AND w.active=1`,[rowId(id)]);
    return work??fail(404,'Work unavailable');
  }
  async function catalog(url:URL,current:Identity|null){
    const {offset,page}=pagination(url);
    const filter=url.searchParams.get('filter')??'all',sort=url.searchParams.get('sort')??'hot';
    const tags=['tag','difficulty'].map(name=>searchKey(text(url.searchParams.get(name),24,true))).filter(Boolean);
    const author=url.searchParams.get('author');
    const type=url.searchParams.get('type')??'';
    const levelsOnly=url.searchParams.get('scope')==='levels';
    const q=searchKey(text(url.searchParams.get('q'),100,true)),words=q.split(/\s+/).filter(Boolean).slice(0,12);
    const clauses=[filter==='mine'?'w.account=?':'w.active=1'];
    const status=url.searchParams.get('status');
    if(filter==='mine'&&status&&['listed','unlisted'].includes(status))clauses.push(status==='listed'?'w.active=1':'w.active=0');
    const args:(string|number)[]=filter==='mine'?[need(current).id]:[];
    if(filter==='bookmarks'){clauses.push('EXISTS(SELECT 1 FROM community_bookmarks b WHERE b.work=w.id AND b.account=?)');args.push(need(current).id);}
    if(filter==='following'){
      const id=need(current).id;
      clauses.push('(EXISTS(SELECT 1 FROM community_follows f WHERE f.author=w.account AND f.account=?) OR EXISTS(SELECT 1 FROM community_watches f WHERE f.work=w.id AND f.account=?))');args.push(id,id);
    }
    if(filter==='featured')clauses.push('EXISTS(SELECT 1 FROM community_features p WHERE p.work=w.id)');
    if(author){clauses.push('w.account=?');args.push(rowId(author));}
    if(type==='level')clauses.push("r.scope='level'");
    if(type==='project')clauses.push("r.scope<>'level'");
    for(const tag of new Set(tags)){clauses.push('EXISTS(SELECT 1 FROM json_each(r.tags) WHERE lower(value)=?)');args.push(tag);}
    const indexed=words.filter(w=>[...w].length>=3);
    if(indexed.length){clauses.push('w.id IN (SELECT work FROM community_work_search WHERE community_work_search MATCH ?)');args.push(indexed.map(w=>'"'+w.replaceAll('"','""')+'"').join(' AND '));}
    if(words.length){
      const allWords=(field:string)=>`NOT EXISTS(SELECT 1 FROM json_each(?) term WHERE instr(${field},term.value)=0)`;
      const stageFields=levelsOnly?'level.value':"r.search_root||' '||level.value";
      const matchingStage=`EXISTS(SELECT 1 FROM json_each(r.search_levels) level WHERE ${allWords(stageFields)})`;
      const terms=JSON.stringify(words);
      if(levelsOnly){
        clauses.push(matchingStage);args.push(terms);
      }else{
        clauses.push(`(${allWords('r.search_root')} OR ${matchingStage})`);args.push(terms,terms);
      }
    }
    const order=sort==='likes'?'likes DESC,w.created DESC':sort==='updated'?'w.updated DESC':sort==='newest'?'w.created DESC':'heat DESC,w.created DESC';
    const rows=await db.query<WorkRow>(`SELECT ${workFields},${stats}${sort==='hot'?','+heat:''}
      FROM works w JOIN releases r ON r.id=w.latest JOIN accounts a ON a.id=w.account WHERE ${clauses.join(' AND ')}
      ORDER BY ${sort==='hot'||sort==='newest'||sort==='likes'||sort==='updated'?order:'w.created DESC'},w.id DESC LIMIT 21 OFFSET ?`,[...args,offset]);
    return reply(pack(rows.map(row=>({...workJson(row),owner:row.account===current?.id})),page));
  }
  async function work(id:string,action:string,request:Request,current:Identity|null,input:Record<string,unknown>){
    const {method}=request;
    if(action==='status'&&method==='POST'){
      const user=need(current);
      const [row]=await db.query<{active:number}>('SELECT active FROM works WHERE id=? AND account=?',[rowId(id),user.id]);
      if(!row)return fail(404,'Work unavailable');
      const next=input.active===true?1:0;
      const changed=await db.query('UPDATE works SET active=? WHERE id=? AND account=? AND (?=0 OR NOT EXISTS(SELECT 1 FROM community_work_moderation WHERE work=?)) RETURNING id',[next,id,user.id,next,id]);
      if(!changed.length)return fail(403,'This work was hidden by a moderator');
      return reply({ok:true});
    }
    const target=await active(id);
    if(action==='social'&&method==='GET'){
      const [data]=await db.query<{likes:number;comments:number;downloads:number;liked:number;bookmarked:number;watching:number;featured:number}>(`SELECT ${stats},
        EXISTS(SELECT 1 FROM community_likes WHERE work=w.id AND account=?) AS liked,
        EXISTS(SELECT 1 FROM community_bookmarks WHERE work=w.id AND account=?) AS bookmarked,
        EXISTS(SELECT 1 FROM community_watches WHERE work=w.id AND account=?) AS watching,
        EXISTS(SELECT 1 FROM community_features WHERE work=w.id) AS featured FROM works w WHERE w.id=?`,[current?.id??null,current?.id??null,current?.id??null,id]);
      return reply({...data,authorId:target.account,own:target.account===current?.id});
    }
    if(['like','bookmark','watch','feature'].includes(action)&&method==='POST'){
      const user=action==='feature'?staff(current):need(current);
      const table=action==='like'?'community_likes':action==='bookmark'?'community_bookmarks':action==='watch'?'community_watches':'community_features';
      const args=action==='feature'?[id]:[id,user.id];
      const sql=input.active===true?`INSERT INTO ${table}(work${action==='feature'?'':',account'}) VALUES(${args.map(()=>'?').join(',')}) ON CONFLICT DO NOTHING`:
        `DELETE FROM ${table} WHERE work=?${action==='feature'?'':' AND account=?'}`;
      await db.batch([{sql,args},...(action==='feature'?[audit(user.id,'work.feature',id,String(input.active===true))]:[])]);
      return reply({ok:true});
    }
    if(action==='notes'&&method==='GET'){
      const {offset,page}=pagination(new URL(request.url));
      const items=await db.query(`WITH RECURSIVE history(id,depth) AS (SELECT ?,0 UNION ALL SELECT r.previous,h.depth+1 FROM history h JOIN releases r ON r.id=h.id WHERE r.previous IS NOT NULL AND h.depth<500)
        SELECT r.id,r.version,coalesce(n.changes,'') AS changes,coalesce(n.hint,'') AS hint,coalesce(n.solution,'') AS solution FROM history h JOIN releases r ON r.id=h.id LEFT JOIN community_work_notes n ON n.release=r.id ORDER BY h.depth LIMIT 21 OFFSET ?`,[target.latest,offset]);
      return reply(pack(items,page));
    }
    if(action==='notes'&&method==='POST'){
      const user=need(current);
      if(user.id!==target.account)return fail(403,'Only the author can edit release notes');
      const release=rowId(input.release);
      const rows=await db.query(`INSERT INTO community_work_notes(release,changes,hint,solution)
        SELECT releases.id,?,?,? FROM releases WHERE id=? AND work=? ON CONFLICT(release) DO UPDATE SET changes=excluded.changes,hint=excluded.hint,solution=excluded.solution RETURNING release`,
        [text(input.changes,3000,true),text(input.hint,1500,true),text(input.solution,4000,true),release,id]);
      return rows.length?reply({ok:true}):fail(404,'Release unavailable');
    }
    return fail(404,'Work action unavailable');
  }
  async function profile(id:string,action:string,request:Request,current:Identity|null,input:Record<string,unknown>){
    const [person]=await db.query<{id:string;username:string;bio:string}>(`SELECT a.id,a.username,coalesce(p.bio,'') AS bio FROM accounts a LEFT JOIN community_profiles p ON p.account=a.id WHERE a.id=? AND coalesce(p.banned,0)=0`,[rowId(id)]);
    if(!person)return fail(404,'Author unavailable');
    if(action===''&&request.method==='GET'){
      const [state]=await db.query('SELECT EXISTS(SELECT 1 FROM community_follows WHERE account=? AND author=?) AS followed',[current?.id??null,id]);
      return reply({...person,...state,own:current?.id===id});
    }
    if(action===''&&request.method==='POST'){
      if(need(current).id!==id)return fail(403,'Only the author can edit this profile');
      await db.query('INSERT INTO community_profiles(account,bio) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET bio=excluded.bio',[id,text(input.bio,800,true)]);
      return reply({ok:true});
    }
    if(action==='follow'&&request.method==='POST'){
      const user=need(current);
      if(user.id===id)return fail(400,'Choose another author');
      await db.query(input.active===true?'INSERT INTO community_follows(account,author) VALUES(?,?) ON CONFLICT DO NOTHING':'DELETE FROM community_follows WHERE account=? AND author=?',[user.id,id]);
      return reply({ok:true});
    }
    return fail(404,'Profile action unavailable');
  }
  async function drafts(id:string,request:Request,current:Identity|null,input:Record<string,unknown>){
    const user=need(current);
    if(!id&&request.method==='GET')return reply({items:await db.query('SELECT id,title,body,updated FROM community_drafts WHERE account=? ORDER BY updated DESC LIMIT 40',[user.id])});
    if(request.method==='POST'){
      const key=id?rowId(id):uid();
      const rows=await db.query(`INSERT INTO community_drafts(account,id,title,body) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM community_drafts WHERE account=? AND id=?) OR (SELECT count(*) FROM community_drafts WHERE account=?)<40
        ON CONFLICT(account,id) DO UPDATE SET title=excluded.title,body=excluded.body,updated=strftime('%Y-%m-%dT%H:%M:%fZ','now') RETURNING id`,
        [user.id,key,text(input.title,100),text(input.body,1800,true),user.id,key,user.id]);
      return rows.length?reply({id:key}):fail(409,'Draft limit reached');
    }
    if(id&&request.method==='DELETE'){await db.query('DELETE FROM community_drafts WHERE account=? AND id=?',[user.id,rowId(id)]);return reply({ok:true});}
    return fail(404,'Draft action unavailable');
  }
  return {catalog,work,profile,drafts,active};
}
