import type {Database} from './database';
import {audit,fail,pack,pagination,quota,reply,rowId,text,uid,type Identity} from './social-http';

const visible=`NOT EXISTS(SELECT 1 FROM community_blocks m WHERE (m.account=t.a AND m.target=t.b) OR (m.account=t.b AND m.target=t.a))`;
export function socialInbox(db:Database,need:(current:Identity|null)=>Identity,staff:(current:Identity|null)=>Identity){
  async function inbox(id:string,action:string,request:Request,current:Identity|null,input:Record<string,unknown>){
    const user=need(current),url=new URL(request.url),{method}=request;
    if(!id&&method==='GET'){
      const {offset,page}=pagination(url);
      const rows=await db.query(`SELECT t.id,t.sender,t.state,a.username,a.id AS peer,
        (SELECT count(*) FROM community_messages m WHERE m.thread=t.id AND m.sender<>? AND m.id>coalesce((SELECT cursor FROM community_reads WHERE thread=t.id AND account=?),0)) AS unread
        FROM community_threads t JOIN accounts a ON a.id=CASE WHEN t.a=? THEN t.b ELSE t.a END
        WHERE (t.a=? OR t.b=?) AND t.updated>0 AND ${visible}
        ORDER BY t.updated DESC LIMIT 21 OFFSET ?`,[user.id,user.id,user.id,user.id,user.id,offset]);
      return reply(pack(rows,page));
    }
    if(!id&&method==='POST'){
      const peer=rowId(input.peer),body=text(input.body,1800),work=input.work?rowId(input.work):null,requestId=rowId(input.requestId);
      if(peer===user.id)return fail(400,'Choose another member');
      if(work&&!(await db.query('SELECT id FROM works WHERE id=? AND active=1',[work])).length)return fail(404,'Work unavailable');
      await quota(db,'message:'+user.id,80);
      const [a,b]=[user.id,peer].sort(),id=uid();
      const [recipient]=await db.query(`SELECT id FROM accounts WHERE id=? AND NOT EXISTS(SELECT 1 FROM community_profiles WHERE account=? AND banned=1)`,[peer,peer]);
      if(!recipient)return fail(404,'Member unavailable');
      await db.batch([
        {sql:`INSERT INTO community_threads(id,a,b,sender) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM community_blocks WHERE (account=? AND target=?) OR (account=? AND target=?)) ON CONFLICT(a,b) DO NOTHING`,args:[id,a,b,user.id,a,b,b,a]},
        {sql:`INSERT INTO community_messages(thread,sender,request_id,body,work) SELECT t.id,?,?,?,? FROM community_threads t WHERE t.a=? AND t.b=? AND ${visible}
             AND (t.state='accepted' OR (t.state='pending' AND t.sender=? AND t.updated=0)) ON CONFLICT(thread,sender,request_id) DO NOTHING`,
          args:[user.id,requestId,body,work,a,b,user.id]},
      ]);
      const [sent]=await db.query<{id:string}>(`SELECT t.id FROM community_threads t JOIN community_messages m ON m.thread=t.id WHERE t.a=? AND t.b=? AND m.sender=? AND m.request_id=? AND ${visible}`,[a,b,user.id,requestId]);
      return sent?reply(sent,201):fail(409,'Wait for the other person to accept your request');
    }
    const [thread]=await db.query<{id:string;a:string;b:string;sender:string;state:string;updated:number}>(`SELECT t.* FROM community_threads t WHERE t.id=? AND (t.a=? OR t.b=?) AND ${visible}`,[rowId(id),user.id,user.id]);
    if(!thread)return fail(404,'Conversation unavailable');
    if(!action&&method==='GET'){
      const peer=thread.a===user.id?thread.b:thread.a;
      const [person]=await db.query<{username:string}>('SELECT username FROM accounts WHERE id=?',[peer]);
      const before=Number(url.searchParams.get('before')??Number.MAX_SAFE_INTEGER),afterId=Number(url.searchParams.get('after')??0);
      if(!Number.isSafeInteger(before)||!Number.isSafeInteger(afterId)||before<=0||afterId<0)return fail(400,'Invalid message cursor');
      const order=afterId?'ASC':'DESC';
      return reply({state:thread.state,incoming:thread.sender!==user.id,peer,username:person?.username,items:await db.query(`SELECT id,sender,body,work,created FROM community_messages WHERE thread=? AND id<? AND id>? ORDER BY id ${order} LIMIT 40`,[id,before,afterId])});
    }
    if(action==='respond'&&method==='POST'){
      const rows=await db.query(`UPDATE community_threads SET state=? WHERE id=? AND sender<>? AND state='pending' RETURNING id`,[input.accept===true?'accepted':'declined',id,user.id]);
      return rows.length?reply({ok:true}):fail(409,'Request already handled');
    }
    if(action==='read'&&method==='POST'){
      const cursor=Number(input.cursor??thread.updated);
      if(!Number.isSafeInteger(cursor)||cursor<0)return fail(400,'Invalid message cursor');
      await db.batch([
        {sql:'INSERT INTO community_reads(thread,account,cursor) VALUES(?,?,?) ON CONFLICT(thread,account) DO UPDATE SET cursor=max(cursor,excluded.cursor)',args:[id,user.id,Math.min(cursor,thread.updated)]},
        {sql:"UPDATE community_notices SET seen=1 WHERE account=? AND subject=? AND kind IN ('message','chat') AND seen=0 AND EXISTS(SELECT 1 FROM community_threads WHERE id=? AND updated<=?)",args:[user.id,id,id,cursor]},
      ]);
      return reply({ok:true});
    }
    return fail(404,'Conversation action unavailable');
  }
  async function block(id:string,request:Request,current:Identity|null,input:Record<string,unknown>){
    const user=need(current);
    if(!id&&request.method==='GET')return reply({items:await db.query('SELECT a.id,a.username FROM community_blocks b JOIN accounts a ON a.id=b.target WHERE b.account=? ORDER BY a.login LIMIT 100',[user.id])});
    if(!id||request.method!=='POST'||rowId(id)===user.id)return fail(400,'Invalid block action');
    await db.query(input.active===true?'INSERT INTO community_blocks(account,target) SELECT ?,id FROM accounts WHERE id=? ON CONFLICT DO NOTHING':'DELETE FROM community_blocks WHERE account=? AND target=?',[user.id,id]);
    return reply({ok:true});
  }
  async function report(request:Request,current:Identity|null,input:Record<string,unknown>){
    const user=need(current);if(request.method!=='POST')return fail(405,'Report action unavailable');
    const kind=text(input.kind,12),raw=text(input.target,40),target=kind==='message'&&/^\d{1,15}$/.test(raw)?raw:rowId(raw);
    const reason=text(input.reason,500);
    let excerpt='';
    if(kind==='message'){
      const [item]=await db.query<{body:string;work:string|null}>(`SELECT m.body,m.work FROM community_messages m JOIN community_threads t ON t.id=m.thread WHERE m.id=? AND (t.a=? OR t.b=?)`,[Number(target),user.id,user.id]);
      if(!item)return fail(404,'Message unavailable');
      excerpt=item.body+(item.work?' · '+item.work:'');
    }else{
      const table=kind==='work'?'works':kind==='comment'?'community_comments':null;
      if(!table)return fail(400,'Invalid report kind');
      const [item]=await db.query(`SELECT id FROM ${table} WHERE id=?`,[target]);if(!item)return fail(404,'Content unavailable');
    }
    await quota(db,'report:'+user.id,12);
    await db.query(`INSERT INTO community_reports(id,reporter,kind,target,reason,excerpt) VALUES(?,?,?,?,?,?)
      ON CONFLICT(reporter,kind,target) DO NOTHING`,[uid(),user.id,kind,target,reason,excerpt]);
    return reply({ok:true});
  }
  async function moderation(action:string,request:Request,current:Identity|null,input:Record<string,unknown>){
    const user=staff(current);
    if(action==='reports'&&request.method==='GET'){
      const {offset,page}=pagination(new URL(request.url));
      return reply(pack(await db.query("SELECT id,kind,target,reason,excerpt,created FROM community_reports WHERE state='open' AND kind<>'topic' ORDER BY created DESC LIMIT 21 OFFSET ?",[offset]),page));
    }
    if(request.method!=='POST')return fail(404,'Moderation action unavailable');
    const id=rowId(input.id);
    if(action==='resolve'){
      await db.batch([{sql:"UPDATE community_reports SET state='closed' WHERE id=?",args:[id]},
        {sql:`INSERT INTO community_notices(account,kind,subject) SELECT reporter,'report',id FROM community_reports WHERE id=?`,args:[id]},
        audit(user.id,'report.resolve',id)]);
    }else if(action==='ban'){
      if(id===user.id)return fail(400,'Cannot ban current administrator');
      await db.batch([{sql:'INSERT INTO community_profiles(account,banned) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET banned=excluded.banned',args:[id,input.active===true?1:0]},
        ...(input.active===true?[{sql:'DELETE FROM sessions WHERE account=?',args:[id]}]:[]),audit(user.id,'account.ban',id,String(input.active===true))]);
    }else{
      const kind=text(input.kind,10),table=kind==='comment'?'community_comments':kind==='work'?'works':null;
      if(!table||action!=='hide')return fail(400,'Invalid moderation action');
      const field=kind==='work'?'active':'hidden';
      const value=kind==='work'?!input.active:input.active===true;
      await db.batch([
        ...(kind==='work'?[{sql:input.active===true?'INSERT INTO community_work_moderation(work) SELECT id FROM works WHERE id=? ON CONFLICT DO NOTHING':'DELETE FROM community_work_moderation WHERE work=?',args:[id]}]:[]),
        {sql:`UPDATE ${table} SET ${field}=? WHERE id=?`,args:[value?1:0,id]},
        audit(user.id,kind+'.'+action,id,String(input.active===true)),
      ]);
    }
    return reply({ok:true});
  }
  return {inbox,block,report,moderation};
}
