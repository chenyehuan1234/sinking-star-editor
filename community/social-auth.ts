import type {Database} from './database';
import {after,audit,fail,hash,now,proof,quota,reply,rowId,text,uid,type Identity} from './social-http';

const deviceAge=90*86400000;
const loc=(request:Request)=>new URL(request.url).protocol==='https:'?'; Secure':'';
const desktop=(request:Request)=>request.headers.get('x-sstar-desktop')==='1'&&!request.headers.has('origin');
const usernameKey=(value:unknown)=>{
  const username=text(value,32).normalize('NFKC');
  if(!/^[\p{L}\p{N}_-]{2,32}$/u.test(username))return fail(400,'Invalid username');
  return {username,login:username.toLowerCase()};
};
const cookie=(request:Request,token:string,age:number)=>'sstar_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+loc(request);

export function socialAuth(db:Database,admins:ReadonlySet<string>){
  const admin=(current:Identity|null)=>Boolean(current&&admins.has(current.id));
  function need(current:Identity|null){return current??fail(401,'Sign in to continue');}
  function staff(current:Identity|null){const user=need(current);return admin(user)?user:fail(403,'Administrator access required');}
  async function issue(request:Request,account:{id:string;username:string},token:string,label:string){
    const key=hash(token);
    await db.batch([
      {sql:'INSERT INTO sessions(token,account,expires) VALUES(?,?,?)',args:[key,account.id,after(deviceAge)]},
      {sql:'INSERT INTO community_devices(token,account,label,created,last_seen) VALUES(?,?,?,?,?)',args:[key,account.id,label,now(),now()]},
    ]);
    return sessionReply(request,account,token);
  }
  function sessionReply(request:Request,account:{id:string;username:string},token:string){
    return reply({username:account.username,id:account.id,admin:admins.has(account.id),...(desktop(request)?{token}:{})},200,{'set-cookie':cookie(request,token,deviceAge/1000)});
  }
  async function account(action:string,request:Request,current:Identity|null,visitor:string,input:Record<string,unknown>){
    const method=request.method;
    if(action==='session'&&method==='GET'){
      const device=current&&(await db.query('SELECT token FROM community_devices WHERE token=?',[current.key])).length>0;
      return reply({username:current?.username??null,id:current?.id??null,admin:admin(current),legacy:!!current&&!device});
    }
    if(action==='devices'&&method==='GET'){
      const user=need(current);
      const devices=await db.query<{token:string;label:string;created:string;last_seen:string}>(`SELECT d.token,d.label,d.created,d.last_seen FROM community_devices d JOIN sessions s ON s.token=d.token WHERE d.account=? AND s.expires>? ORDER BY d.created DESC LIMIT 50`,[user.id,now()]);
      return reply({items:devices.map(d=>({id:d.token,label:d.label,created:d.created,current:d.token===user.key}))});
    }
    if(action==='revoke'&&method==='POST'){
      const user=need(current);const token=proof(input.device);
      await db.query('DELETE FROM sessions WHERE token=? AND account=? AND EXISTS(SELECT 1 FROM community_devices WHERE token=?)',[token,user.id,token]);
      return reply({ok:true},200,token===user.key?{'set-cookie':cookie(request,'',0)}:{});
    }
    if(action==='logout'&&method==='POST'){
      if(current)await db.query('DELETE FROM sessions WHERE token=?',[current.key]);
      return reply({ok:true},200,{'set-cookie':cookie(request,'',0)});
    }
    if(action==='start'&&method==='POST'){
      const {username,login}=usernameKey(input.username),token=proof(input.proof),label=text(input.label,64,true)||'Device';
      if(current?.username.normalize('NFKC').toLowerCase()===login)return reply({username:current.username,id:current.id,admin:admin(current)});
      await quota(db,'device:'+visitor,40);
      const accountSql=`SELECT a.id,a.username,coalesce(p.banned,0) AS banned,
        EXISTS(SELECT 1 FROM community_devices d JOIN sessions s ON s.token=d.token WHERE d.account=a.id AND d.token=? AND s.expires>?) AS active_device
        FROM accounts a LEFT JOIN community_profiles p ON p.account=a.id WHERE a.login=?`;
      const key=hash(token);
      let [account]=await db.query<{id:string;username:string;banned:number;active_device:number}>(accountSql,[key,now(),login]);
      if(!account){
        const id=uid();
        await db.batch([
          {sql:"INSERT INTO accounts(id,username,login,password,recovery) VALUES(?,?,?,'device:','device:') ON CONFLICT(login) DO NOTHING",args:[id,username,login]},
          {sql:'INSERT INTO sessions(token,account,expires) SELECT ?,id,? FROM accounts WHERE id=?',args:[key,after(deviceAge),id]},
          {sql:'INSERT INTO community_devices(token,account,label,created,last_seen) SELECT ?,id,?,?,? FROM accounts WHERE id=?',args:[key,label,now(),now(),id]},
        ]);
        [account]=await db.query(accountSql,[key,now(),login]);
      }
      if(!account)return fail(503,'Try again shortly');
      if(account.banned)return fail(403,'Account unavailable');
      if(account.active_device)return sessionReply(request,account,token);
      const code=uid(5).toUpperCase();
      await db.query('DELETE FROM community_pairings WHERE expires<=?',[now()]);
      const [pair]=await db.query<{code:string}>(`INSERT INTO community_pairings(code,proof,account,label,expires) VALUES(?,?,?,?,?)
        ON CONFLICT(proof) DO UPDATE SET label=excluded.label WHERE community_pairings.account=excluded.account RETURNING code`,[code,key,account.id,label,after(600000)]);
      if(!pair)return fail(409,'Create a new device request');
      return reply({code:pair.code,username:account.username});
    }
    if(action==='approve'&&method==='POST'){
      const user=need(current);await quota(db,'approve:'+user.id,30);
      const code=text(input.code,10).toUpperCase();
      const rows=await db.query('UPDATE community_pairings SET approved=1 WHERE code=? AND account=? AND expires>? RETURNING code',[code,user.id,now()]);
      if(!rows.length)return fail(404,'Pairing code expired or unavailable');
      return reply({ok:true});
    }
    if(action==='claim'&&method==='POST'){
      await quota(db,'claim:'+visitor,300);
      const token=proof(input.proof),key=hash(token),code=text(input.code,10).toUpperCase();
      const [prior]=await db.query<{id:string;username:string}>(`SELECT a.id,a.username FROM community_devices d JOIN sessions s ON s.token=d.token JOIN accounts a ON a.id=d.account LEFT JOIN community_profiles p ON p.account=a.id WHERE d.token=? AND s.expires>? AND coalesce(p.banned,0)=0`,[key,now()]);
      if(prior)return sessionReply(request,prior,token);
      const [pair]=await db.query<{id:string;username:string;label:string;approved:number}>(`SELECT a.id,a.username,c.label,c.approved FROM community_pairings c JOIN accounts a ON a.id=c.account LEFT JOIN community_profiles p ON p.account=a.id WHERE c.code=? AND c.proof=? AND c.expires>? AND coalesce(p.banned,0)=0`,[code,key,now()]);
      if(!pair)return fail(404,'Pairing code expired or unavailable');
      if(!pair.approved)return reply({pending:true});
      const condition='FROM community_pairings WHERE code=? AND proof=? AND approved=1 AND expires>? AND NOT EXISTS(SELECT 1 FROM community_profiles WHERE account=community_pairings.account AND banned=1)';
      await db.batch([
        {sql:'INSERT INTO sessions(token,account,expires) SELECT ?,account,? '+condition+' ON CONFLICT(token) DO NOTHING',args:[key,after(deviceAge),code,key,now()]},
        {sql:'INSERT INTO community_devices(token,account,label,created,last_seen) SELECT ?,account,label,?,? '+condition+' ON CONFLICT(token) DO NOTHING',args:[key,now(),now(),code,key,now()]},
        {sql:'DELETE FROM community_pairings WHERE code=? AND proof=? AND EXISTS(SELECT 1 FROM community_devices WHERE token=?)',args:[code,key,key]},
      ]);
      const [active]=await db.query('SELECT token FROM community_devices WHERE token=?',[key]);
      return active?sessionReply(request,pair,token):fail(409,'Create a new device request');
    }
    if(action==='migrate'&&method==='POST'){
      const user=need(current);await quota(db,'migrate:'+user.id,12);
      return issue(request,user,uid(32),text(input.label,64,true)||'Device');
    }
    return fail(404,'Account action unavailable');
  }
  async function support(action:string,request:Request,current:Identity|null,visitor:string,input:Record<string,unknown>){
    if(action==='open'&&request.method==='POST'){
      await quota(db,'support:'+visitor,5);
      const {username,login}=usernameKey(input.username),body=text(input.body,1500),token=proof(input.proof),id=uid();
      const [previous]=await db.query<{id:string}>('SELECT id FROM community_tickets WHERE proof=?',[hash(token)]);
      if(previous)return reply(previous);
      await db.query(`INSERT INTO community_tickets(id,proof,account,username,body,created,expires) VALUES(?,?,(SELECT id FROM accounts WHERE login=?),?,?,?,?)`,[id,hash(token),login,username,body,now(),after(14*86400000)]);
      return reply({id});
    }
    if(action==='status'&&request.method==='POST'){
      await quota(db,'ticket-status:'+visitor,100);
      const [ticket]=await db.query<{id:string;reply:string;state:string}>('SELECT id,reply,state FROM community_tickets WHERE id=? AND proof=? AND expires>?',[rowId(input.id),hash(proof(input.proof)),now()]);
      return ticket?reply(ticket):fail(404,'Ticket unavailable');
    }
    if(action==='recover'&&request.method==='POST'){
      await quota(db,'ticket-claim:'+visitor,30);
      const id=rowId(input.id),key=hash(proof(input.proof)),token=uid(32),device=hash(token);
      const [ticket]=await db.query<{id:string;username:string}>(`SELECT a.id,a.username FROM community_tickets t JOIN accounts a ON a.id=t.account LEFT JOIN community_profiles p ON p.account=a.id WHERE t.id=? AND t.proof=? AND t.state='approved' AND t.expires>? AND coalesce(p.banned,0)=0`,[id,key,now()]);
      if(!ticket)return fail(404,'Transfer unavailable');
      const predicate="id=? AND proof=? AND state='approved' AND expires>?";
      const params=[id,key,now()];
      await db.batch([
        {sql:"UPDATE accounts SET password='device:',recovery='device:' WHERE id IN (SELECT account FROM community_tickets WHERE "+predicate+')',args:params},
        {sql:'INSERT INTO sessions(token,account,expires) SELECT ?,account,? FROM community_tickets WHERE '+predicate,args:[device,after(deviceAge),...params]},
        {sql:'INSERT INTO community_devices(token,account,label,created,last_seen) SELECT ?,account,?,?,? FROM community_tickets WHERE '+predicate,args:[device,text(input.label,64,true)||'Device',now(),now(),...params]},
        {sql:"UPDATE community_tickets SET state='used' WHERE "+predicate+" AND EXISTS(SELECT 1 FROM sessions WHERE token=?)",args:[...params,device]},
        audit(ticket.id,'device.recover',id),
      ]);
      if(!(await db.query('SELECT token FROM sessions WHERE token=?',[device])).length)return fail(409,'Transfer unavailable');
      return sessionReply(request,ticket,token);
    }
    const user=staff(current);
    if(action==='queue'&&request.method==='GET')return reply({items:await db.query("SELECT id,username,body,reply,state,created FROM community_tickets WHERE expires>? AND state IN ('pending','approved') ORDER BY created DESC LIMIT 50",[now()])});
    if(action==='review'&&request.method==='POST'){
      const id=rowId(input.id),message=text(input.reply,1500),state=input.approve===true?'approved':'closed';
      const evidence=text(input.evidence,500,input.approve!==true);
      const [ticket]=await db.query<{account:string|null}>("SELECT account FROM community_tickets WHERE id=? AND state='pending' AND expires>?",[id,now()]);
      if(!ticket||state==='approved'&&!ticket.account)return fail(409,'Ticket unavailable');
      await db.batch([
        {sql:"UPDATE community_tickets SET state=?,reply=?,expires=? WHERE id=? AND state='pending'",args:[state,message,after((state==='approved'?1:72)*3600000),id]},
        audit(user.id,'support.'+state,id,evidence),
      ]);
      return reply({ok:true});
    }
    return fail(404,'Support action unavailable');
  }
  return {need,staff,account,support,admin};
}
