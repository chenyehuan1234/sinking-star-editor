import {suggestionLimits,suggestionTypes,type CommunitySuggestion,type SuggestionReply} from '../src/community-suggestions';
import type {Database} from './database';
import {audit,fail,now,pack,pagination,quota,reply,rowId,text,type Identity} from './social-http';

type Authorize=(identity:Identity|null)=>Identity;

export async function listSuggestions(db:Database,url:URL){
  const {offset,page}=pagination(url);
  const threadFields=url.searchParams.get('threaded')==='1'?`,s.account,
    (SELECT COUNT(*) FROM community_suggestion_replies r WHERE r.suggestion=s.id AND r.deleted=0) AS replyCount`:'';
  const items=await db.query<CommunitySuggestion>(`SELECT s.id,s.kind,s.scene,s.pain,s.expected,s.created,s.reply,
    author.username AS author,staff.username AS replyAuthor,s.replied_at AS repliedAt${threadFields}
    FROM community_suggestions s JOIN accounts author ON author.id=s.account
    LEFT JOIN accounts staff ON staff.id=s.reply_account
    WHERE s.deleted=0 ORDER BY s.created DESC,s.id DESC LIMIT 21 OFFSET ?`,[offset]);
  return reply(pack(items,page));
}

export function socialSuggestions(db:Database,need:Authorize,staff:Authorize,isAdmin:(identity:Identity)=>boolean){
  async function listReplies(id:string,url:URL){
    const {offset,page}=pagination(url);
    const thread=url.searchParams.has('thread')?rowId(url.searchParams.get('thread')):null;
    const [suggestion]=await db.query('SELECT id FROM community_suggestions WHERE id=? AND deleted=0',[id]);
    if(!suggestion)return fail(404,'Suggestion unavailable');
    const items=await db.query<SuggestionReply>(`SELECT r.id,r.account,a.username AS author,r.parent,
      pa.username AS parentAuthor,r.body,r.created,r.official,r.deleted,
      CASE WHEN r.parent IS NULL THEN (SELECT COUNT(*) FROM community_suggestion_replies d
        WHERE d.suggestion=r.suggestion AND d.thread_root=r.id AND d.id<>r.id AND d.deleted=0) ELSE 0 END AS replyCount
      FROM community_suggestion_replies r
      LEFT JOIN accounts a ON a.id=r.account
      LEFT JOIN community_suggestion_replies p ON p.id=r.parent AND p.deleted=0
      LEFT JOIN accounts pa ON pa.id=p.account
      JOIN community_suggestions s ON s.id=r.suggestion AND s.deleted=0
      WHERE r.suggestion=? AND (r.deleted=0 OR EXISTS(SELECT 1 FROM community_suggestion_replies d
        WHERE d.suggestion=r.suggestion AND d.id<>r.id AND
        ${thread?'d.parent=r.id':'d.thread_root=r.id AND d.deleted=0'}))
      AND ${thread?'r.thread_root=? AND r.parent IS NOT NULL':'r.parent IS NULL'}
      ORDER BY r.created,r.id LIMIT 21 OFFSET ?`,thread?[id,thread,offset]:[id,offset]);
    return reply(pack(items,page));
  }

  async function addReply(suggestion:string,current:Identity|null,input:Record<string,unknown>){
    const user=need(current),id=rowId(input.id),body=text(input.body,suggestionLimits.reply);
    const parent=input.parent==null?null:rowId(input.parent);
    if(id===suggestion||parent===id)return fail(400,'Invalid reply ID');
    async function sameReply(){
      return (await db.query(`SELECT id FROM community_suggestion_replies
        WHERE id=? AND suggestion=? AND account=? AND body=? AND parent IS ? AND deleted=0`,
        [id,suggestion,user.id,body,parent])).length>0;
    }
    if((await db.query('SELECT id FROM community_suggestion_replies WHERE id=?',[id])).length){
      if(await sameReply())return reply({id});
      return fail(409,'Reply ID already used');
    }
    await quota(db,'suggestion-reply:'+user.id,120);
    const rows=await db.query(`INSERT INTO community_suggestion_replies(id,suggestion,account,parent,thread_root,body,official)
      SELECT ?,s.id,?,?,COALESCE(p.thread_root,?),?,? FROM community_suggestions s
      LEFT JOIN community_suggestion_replies p ON p.id=? AND p.suggestion=s.id AND p.deleted=0
      WHERE s.id=? AND s.deleted=0 AND (? IS NULL OR p.id IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM community_suggestions reserved WHERE reserved.id=?)
      ON CONFLICT(id) DO NOTHING RETURNING id`,
      [id,user.id,parent,id,body,Number(isAdmin(user)),parent,suggestion,parent,id]);
    if(rows.length)return reply({id},201);
    if(await sameReply())return reply({id});
    return fail(409,'Suggestion or reply unavailable');
  }

  async function removeReply(target:string,current:Identity|null){
    const user=need(current),id=rowId(target);
    const [row]=await db.query<{account:string|null;suggestion:string}>('SELECT account,suggestion FROM community_suggestion_replies WHERE id=?',[id]);
    if(!row)return fail(404,'Reply unavailable');
    if(row.account!==user.id)staff(user);
    await db.batch([
      {sql:`INSERT INTO community_audit(actor,action,target,detail) SELECT ?,'suggestion_reply_delete',id,''
        FROM community_suggestion_replies WHERE id=? AND deleted=0`,args:[user.id,id]},
      {sql:"UPDATE community_suggestion_replies SET deleted=1,body='' WHERE id=? AND deleted=0",args:[id]},
      ...(id===row.suggestion?[{sql:"UPDATE community_suggestions SET reply='',reply_account=NULL,replied_at=NULL WHERE id=?",args:[id]}]:[]),
    ]);
    return reply({id});
  }

  async function route(id:string,action:string,method:string,current:Identity|null,input:Record<string,unknown>,url:URL){
    if(id&&action==='replies'){
      const target=rowId(id);
      if(method==='GET')return listReplies(target,url);
      if(method==='POST')return addReply(target,current,input);
    }
    if(id&&!action&&method==='DELETE'){
      const user=need(current),target=rowId(id);
      const [row]=await db.query<{account:string}>('SELECT account FROM community_suggestions WHERE id=?',[target]);
      if(!row)return fail(404,'Suggestion unavailable');
      if(row.account!==user.id)staff(user);
      await db.batch([
        {sql:`INSERT INTO community_audit(actor,action,target,detail) SELECT ?,'suggestion_delete',id,''
          FROM community_suggestions WHERE id=? AND deleted=0`,args:[user.id,target]},
        {sql:"UPDATE community_suggestions SET deleted=1,scene='',pain='',expected='',reply='',reply_account=NULL,replied_at=NULL WHERE id=?",args:[target]},
        {sql:"UPDATE community_suggestion_replies SET deleted=1,body='' WHERE suggestion=? AND deleted=0",args:[target]},
      ]);
      return reply({id:target});
    }
    if(!id&&!action&&method==='POST'){
      const account=need(current),requestId=rowId(input.id);
      const kind=suggestionTypes.find(([value])=>value===input.kind)?.[0]??fail(400,'Invalid suggestion type');
      const scene=text(input.scene,suggestionLimits.scene),pain=text(input.pain,suggestionLimits.pain),expected=text(input.expected,suggestionLimits.expected);
      const [existing]=await db.query<{account:string;kind:string;scene:string;pain:string;expected:string}>(
        'SELECT account,kind,scene,pain,expected FROM community_suggestions WHERE id=?',[requestId]);
      if(existing){
        if(existing.account===account.id&&existing.kind===kind&&existing.scene===scene&&existing.pain===pain&&existing.expected===expected)return reply({id:requestId});
        return fail(409,'Suggestion ID already used');
      }
      await quota(db,'suggestion:'+account.id,12);
      const inserted=await db.query(`INSERT INTO community_suggestions(id,account,kind,scene,pain,expected)
        SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM community_suggestion_replies WHERE id=?)
        ON CONFLICT(id) DO NOTHING RETURNING id`,[requestId,account.id,kind,scene,pain,expected,requestId]);
      if(inserted.length)return reply({id:requestId},201);
      const [same]=await db.query('SELECT id FROM community_suggestions WHERE id=? AND account=? AND kind=? AND scene=? AND pain=? AND expected=? AND deleted=0',
        [requestId,account.id,kind,scene,pain,expected]);
      if(!same)return fail(409,'Suggestion ID already used');
      return reply({id:requestId});
    }
    if(id&&action==='reply'&&method==='PATCH'){
      const account=staff(current),target=rowId(id),body=text(input.reply,suggestionLimits.reply);
      const [existing]=await db.query<{reply:string;reply_account:string|null}>(
        'SELECT reply,reply_account FROM community_suggestions WHERE id=? AND deleted=0',[target]);
      if(!existing)return fail(404,'Suggestion unavailable');
      if(existing.reply!==body||existing.reply_account!==account.id){
        await db.batch([
          {sql:'UPDATE community_suggestions SET reply=?,reply_account=?,replied_at=? WHERE id=? AND deleted=0',args:[body,account.id,now(),target]},
          {sql:`INSERT INTO community_suggestion_replies(id,suggestion,account,thread_root,body,created,official)
            SELECT id,id,reply_account,id,reply,replied_at,1 FROM community_suggestions WHERE id=? AND deleted=0
            ON CONFLICT(id) DO UPDATE SET account=excluded.account,body=excluded.body,created=excluded.created,deleted=0
            WHERE suggestion=excluded.suggestion`,args:[target]},
          audit(account.id,'suggestion_reply',target),
        ]);
      }
      return reply({id:target});
    }
    return fail(404,'Route unavailable');
  }
  return {route,removeReply};
}
