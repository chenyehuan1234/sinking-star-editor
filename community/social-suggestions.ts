import {suggestionLimits,suggestionTypes,type CommunitySuggestion} from '../src/community-suggestions';
import type {Database} from './database';
import {audit,fail,now,pack,pagination,quota,reply,rowId,text,type Identity} from './social-http';

type Authorize=(identity:Identity|null)=>Identity;

export async function listSuggestions(db:Database,url:URL){
  const {offset,page}=pagination(url);
  const items=await db.query<CommunitySuggestion>(`SELECT s.id,s.kind,s.scene,s.pain,s.expected,s.created,s.reply,
    author.username AS author, staff.username AS replyAuthor,s.replied_at AS repliedAt
    FROM community_suggestions s JOIN accounts author ON author.id=s.account
    LEFT JOIN accounts staff ON staff.id=s.reply_account
    ORDER BY s.created DESC,s.id DESC LIMIT 21 OFFSET ?`,[offset]);
  return reply(pack(items,page));
}

export function socialSuggestions(db:Database,need:Authorize,staff:Authorize){
  return async (id:string,action:string,method:string,current:Identity|null,input:Record<string,unknown>)=>{
    if(!id&&!action&&method==='POST'){
      const account=need(current),requestId=rowId(input.id);
      const kind=suggestionTypes.find(([value])=>value===input.kind)?.[0]??fail(400,'Invalid suggestion type');
      const scene=text(input.scene,suggestionLimits.scene),pain=text(input.pain,suggestionLimits.pain),expected=text(input.expected,suggestionLimits.expected);
      const [existing]=await db.query<{account:string;kind:string;scene:string;pain:string;expected:string}>(
        'SELECT account,kind,scene,pain,expected FROM community_suggestions WHERE id=?',[requestId]);
      if(existing){
        if(existing.account!==account.id||existing.kind!==kind||existing.scene!==scene||existing.pain!==pain||existing.expected!==expected){
          return fail(409,'Suggestion ID already used');
        }
        return reply({id:requestId});
      }
      await quota(db,'suggestion:'+account.id,12);
      const inserted=await db.query('INSERT INTO community_suggestions(id,account,kind,scene,pain,expected) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id',
        [requestId,account.id,kind,scene,pain,expected]);
      if(inserted.length)return reply({id:requestId},201);
      const [same]=await db.query('SELECT id FROM community_suggestions WHERE id=? AND account=? AND kind=? AND scene=? AND pain=? AND expected=?',
        [requestId,account.id,kind,scene,pain,expected]);
      if(!same)return fail(409,'Suggestion ID already used');
      return reply({id:requestId});
    }
    if(id&&action==='reply'&&method==='PATCH'){
      const account=staff(current),target=rowId(id),body=text(input.reply,suggestionLimits.reply);
      const [existing]=await db.query<{reply:string;reply_account:string|null}>('SELECT reply,reply_account FROM community_suggestions WHERE id=?',[target]);
      if(!existing)return fail(404,'Suggestion unavailable');
      if(existing.reply!==body||existing.reply_account!==account.id){
        await db.batch([
          {sql:'UPDATE community_suggestions SET reply=?,reply_account=?,replied_at=? WHERE id=?',args:[body,account.id,now(),target]},
          audit(account.id,'suggestion_reply',target),
        ]);
      }
      return reply({id:target});
    }
    return fail(404,'Route unavailable');
  };
}
