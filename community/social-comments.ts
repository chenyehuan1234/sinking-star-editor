import type {Database} from './database';
import {fail,pack,pagination,quota,reply,rowId,text,uid,type Identity} from './social-http';

const comments=`SELECT c.id,c.account,c.work,c.parent,CASE WHEN c.hidden=1 THEN '' ELSE c.body END AS body,c.spoiler,c.hidden,c.created,a.username FROM community_comments c JOIN accounts a ON a.id=c.account`;
export function socialComments(db:Database,need:(current:Identity|null)=>Identity){
  async function thread(id:string,request:Request,current:Identity|null,input:Record<string,unknown>,owner:string){
    const {method}=request;
    if(method==='GET'){
      const {offset,page}=pagination(new URL(request.url));
      const roots=await db.query<{id:string}>(comments+` WHERE c.work=? AND c.parent IS NULL AND (c.hidden=0 OR EXISTS(SELECT 1 FROM community_comments d WHERE d.parent=c.id AND d.hidden=0)) ORDER BY c.created DESC,c.id DESC LIMIT 21 OFFSET ?`,[id,offset]);
      const visible=roots.slice(0,20).map(row=>row.id);
      const replies=visible.length?await db.query(comments+` WHERE c.parent IN (${visible.map(()=>'?').join(',')}) AND c.hidden=0 ORDER BY c.created,c.id LIMIT 100`,visible):[];
      return reply({...pack(roots,page),replies});
    }
    if(method==='POST'){
      const user=need(current);await quota(db,'comment:'+user.id,120);
      const parent=input.parent?rowId(input.parent):null,newId=uid(),body=text(input.body,2200);
      const condition='EXISTS (SELECT 1 FROM works WHERE id=? AND active=1)';
      await db.batch([
        {sql:`INSERT INTO community_comments(id,account,work,parent,body,spoiler) SELECT ?,?,?,?,?,? WHERE ${condition} AND (? IS NULL OR EXISTS(SELECT 1 FROM community_comments WHERE id=? AND work=? AND parent IS NULL AND hidden=0))`,
          args:[newId,user.id,id,parent,body,input.spoiler===true?1:0,id,parent,parent,id]},
        {sql:`INSERT INTO community_notices(account,kind,subject)
          SELECT account,?,? FROM (SELECT ? AS account UNION SELECT account FROM community_comments WHERE id=?)
          WHERE account<>? AND EXISTS(SELECT 1 FROM community_comments WHERE id=?)`,args:['work',id,owner,parent,user.id,newId]},
      ]);
      if(!(await db.query('SELECT id FROM community_comments WHERE id=?',[newId])).length)return fail(409,'Work or reply unavailable');
      return reply({id:newId},201);
    }
    return fail(405,'Comment action unavailable');
  }
  async function editComment(id:string,request:Request,current:Identity|null,input:Record<string,unknown>){
    const user=need(current);
    if(!['PATCH','DELETE'].includes(request.method))return fail(405,'Comment action unavailable');
    const rows=await db.query(request.method==='DELETE'?"UPDATE community_comments SET hidden=1,body='' WHERE id=? AND account=? AND work IS NOT NULL RETURNING id":
      `UPDATE community_comments SET body=?,spoiler=? WHERE id=? AND account=? AND hidden=0 AND work IS NOT NULL
       RETURNING id`,request.method==='DELETE'?[rowId(id),user.id]:[text(input.body,2200),input.spoiler===true?1:0,rowId(id),user.id]);
    if(!rows.length)return fail(404,'Comment unavailable');
    return reply({ok:true});
  }
  async function profileSearch(url:URL){
    const {offset,page}=pagination(url),query=text(url.searchParams.get('q'),100,true).normalize('NFKC').toLowerCase();
    if(!query)return reply(pack([],page));
    return reply(pack(await db.query(`SELECT a.id,a.username,coalesce(p.bio,'') AS bio FROM accounts a
       LEFT JOIN community_profiles p ON p.account=a.id WHERE instr(a.login,?)>0 AND coalesce(p.banned,0)=0
       ORDER BY (a.login=?) DESC,a.login LIMIT 21 OFFSET ?`,[query,query,offset]),page));
  }
  async function notices(request:Request,current:Identity|null){
    const user=need(current);
    if(request.method==='POST'){await db.query('UPDATE community_notices SET seen=1 WHERE account=? AND seen=0',[user.id]);return reply({ok:true});}
    if(request.method!=='GET')return fail(405,'Notice action unavailable');
    const {offset,page}=pagination(new URL(request.url));
    const [count]=await db.query<{n:number}>('SELECT count(*) AS n FROM community_notices WHERE account=? AND seen=0 AND kind<>?',[user.id,'topic']);
    return reply({...pack(await db.query('SELECT id,kind,subject,seen,created FROM community_notices WHERE account=? AND kind<>? ORDER BY id DESC LIMIT 21 OFFSET ?',[user.id,'topic',offset]),page),unread:count?.n??0});
  }
  return {thread,editComment,profileSearch,notices};
}
