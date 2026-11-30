import React,{useEffect,useRef,useState} from 'react';
import type {SharedWork} from '../share-types';
import {HubModal} from './hub-modal';
import {Icon} from './studio-ui';
import {uiMessage,uiText} from './language';

export type CommunityRequest=(route:string,method?:string,input?:unknown)=>Promise<unknown>;
export type CommunityAccount={id:string|null;username:string|null;admin:boolean;legacy?:boolean};
export type SocialPage='catalog'|'authors'|'profile'|'following'|'bookmarks'|'notices'|'messages'|'admin'|'drafts'|'suggestions';
export type SocialTarget={page:SocialPage;id?:string;work?:string};
type Page<T>={items:T[];next?:number|null;unread?:number};
type Authority=CommunityAccount|null;
const api='/api/v2/';
const key=(size=32)=>Array.from(crypto.getRandomValues(new Uint8Array(size)),n=>n.toString(16).padStart(2,'0')).join('');
const post=(request:CommunityRequest,path:string,input:unknown={})=>request(api+path,'POST',input);
const message=(error:unknown)=>uiMessage(String(error).replace(/^(?:Error: )?(?:Error invoking remote method '[^']+': )?(?:Error: )?/,''));
const showDate=(date:string)=>new Date(date).toLocaleDateString();
const input=(form:HTMLFormElement)=>Object.fromEntries(new FormData(form));

export function useRead<T>(request:CommunityRequest,path:string,initial:T){
  const [state,setState]=useState<{path:string;data:T;error:string}>();
  const [revision,reload]=useState(0);
  useEffect(()=>{
    if(!path)return;
    let live=true;
    void request(api+path).then(data=>{if(live)setState({path,data:data as T,error:''});},error=>{if(live)setState(previous=>({path,data:previous?.path===path?previous.data:initial,error:message(error)}));});
    return()=>{live=false;};
  },[request,path,revision]);
  return {data:state?.path===path?state.data:initial,error:state?.path===path?state.error:'',pending:Boolean(path&&state?.path!==path),reload:()=>reload(value=>value+1)};
}
export function useWrite(){
  const [result,setResult]=useState({busy:false,error:''});
  const pending=useRef(false);
  async function run(action:()=>Promise<unknown>){
    if(pending.current)return;
    pending.current=true;
    setResult({busy:true,error:''});
    try {await action();setResult({busy:false,error:''});}
    catch(error){setResult({busy:false,error:message(error)});}
    finally{pending.current=false;}
  }
  return {...result,run};
}
export function Status({error,pending=false}:{error:string;pending?:boolean}){
  return error?<p className="hub-message hub-error" role="alert">{error}</p>:pending?<p className="hub-muted" role="status">{uiText('正在读取…')}</p>:null;
}
function Pager({page,next,select}:{page:number;next?:number|null;select:(value:number)=>void}){
  if(!page&&next==null)return null;
  return <div className="hub-actions social-pager"><button className="hub-button" disabled={!page} onClick={()=>select(page-1)}>{uiText('上一页')}</button><button className="hub-button" disabled={next==null} onClick={()=>next!=null&&select(next)}>{uiText('下一页')}</button></div>;
}
export function useCommunityUnread(request:CommunityRequest,enabled:boolean,account:string|null,revision:number){
  const [state,setState]=useState<{account:string;count:number}>();
  useEffect(()=>{
    if(!enabled||!account)return;
    let live=true,busy=false;
    async function poll(){
      if(busy||document.hidden||!account)return;
      busy=true;
      try {const data=await request(api+'notices') as {unread:number};if(live)setState({account,count:data.unread});}
      catch {/* The last count remains visible until the next successful poll. */}
      finally{busy=false;}
    }
    void poll();const timer=setInterval(()=>void poll(),40000);
    return()=>{live=false;clearInterval(timer);};
  },[request,enabled,account,revision]);
  return state&&state.account===account?state.count:0;
}
export function SocialAccount({request,account,desktop,close,onChange,onLegacy,go,unread}:{request:CommunityRequest;account:Authority;desktop:boolean;close:()=>void;onChange:()=>void;onLegacy:()=>void;go:ListProps['go'];unread:number}){
  const deviceLabel=desktop?'Desktop editor':'Browser';
  const [mode,setMode]=useState<'login'|'support'|'ticket'>('login'),[pair,setPair]=useState(''),[ticket,setTicket]=useState(''),[status,setStatus]=useState('');
  const secret=useRef(''),recovery=useRef('');
  const devices=useRead(request,account?.id?'account/devices':'',{items:[]} as Page<{id:string;label:string;created:string;current:boolean}>);
  const action=useWrite();
  function complete(){onChange();close();}
  return <HubModal onClose={close} title={uiText(account?.id?'账号与设备':'社区登录')}>
    <div className="social-stack">
      <Status error={action.error||devices.error}/>
      {status&&<p className="hub-message" role="status">{status}</p>}
      {account?.id?<><div className="social-account"><span className="social-avatar">{account.username?.[0]}</span><strong>{account.username}</strong></div>
        <div className="social-account-links">{([['profile','我的主页'],['bookmarks','我的收藏'],['notices','通知'],['messages','私信'],...(account.admin?[['admin','社区管理']]:[])] as const).map(([page,label])=><button type="button" className="hub-button" key={page} onClick={()=>{close();go({page:page as SocialPage,id:page==='profile'?account.id!:undefined});}}>{uiText(label)}{page==='notices'&&unread>0?' '+unread:''}</button>)}</div>
        {account.legacy&&<button className="hub-primary" onClick={()=>void action.run(async()=>{await post(request,'account/migrate',{label:deviceLabel});onChange();devices.reload();})} disabled={action.busy}>{uiText('迁移到设备登录')}</button>}
        <form className="hub-manage-form" onSubmit={e=>{e.preventDefault();const values=input(e.currentTarget);void action.run(async()=>{await post(request,'account/approve',values);setStatus(uiText('已确认，在新设备完成登录。'));});}}>
          <label>{uiText('确认新设备配对码')}<input name="code" required maxLength={10} autoComplete="off"/></label><button className="hub-button" disabled={action.busy}>{uiText('确认配对')}</button>
        </form>
        {devices.data.items.map(device=><div className="hub-row social-item" key={device.id}><span>{device.label} · {showDate(device.created)}{device.current?' · '+uiText('当前设备'):''}</span>{!device.current&&<button className="hub-button" disabled={action.busy} onClick={()=>void action.run(async()=>{await post(request,'account/revoke',{device:device.id});devices.reload();})}>{uiText('撤销设备')}</button>}</div>)}
        <button className="hub-button" disabled={action.busy} onClick={()=>void action.run(async()=>{await post(request,'account/logout');complete();})}>{uiText('退出登录')}</button>
      </>:mode==='login'?<>
        {pair?<><p>{uiText('请在已经登录的设备上确认此配对码，再回到这里完成登录。')}</p><input readOnly value={pair} aria-label={uiText('配对码')} onFocus={e=>e.currentTarget.select()}/>
          <button className="hub-primary" disabled={action.busy} onClick={()=>void action.run(async()=>{const result=await post(request,'account/claim',{code:pair,proof:secret.current}) as {pending?:boolean};if(result.pending)setStatus(uiText('正在等待旧设备确认。'));else complete();})}>{uiText('完成配对')}</button>
        </>:<form className="hub-manage-form" onSubmit={e=>{e.preventDefault();const values=input(e.currentTarget);secret.current||=key();void action.run(async()=>{const result=await post(request,'account/start',{...values,proof:secret.current,label:deviceLabel}) as {code?:string};if(result.code)setPair(result.code);else complete();});}}>
          <label>{uiText('用户名')}<input name="username" autoFocus autoComplete="username" required minLength={2} maxLength={32}/></label><button className="hub-primary" disabled={action.busy}>{uiText('继续')}</button>
        </form>}
        <div className="hub-actions"><button className="hub-button" onClick={()=>setMode('support')}>{uiText('无法使用旧设备')}</button><button className="hub-button" onClick={onLegacy}>{uiText('使用旧账号凭据认领')}</button></div>
      </>:mode==='support'?<form className="hub-manage-form" onSubmit={e=>{e.preventDefault();const values=input(e.currentTarget);recovery.current||=key();void action.run(async()=>{const result=await post(request,'support/open',{...values,proof:recovery.current}) as {id:string};const code=result.id+':'+recovery.current;setTicket(code);setMode('ticket');setStatus(uiText('请保管核验凭证，稍后可回来查看答复。'));});}}>
        <label>{uiText('用户名')}<input name="username" required maxLength={32}/></label><label>{uiText('发给管理员的核验说明')}<textarea name="body" required maxLength={1500}/></label><div className="hub-actions"><button className="hub-primary" disabled={action.busy}>{uiText('申请迁移')}</button><button className="hub-button" type="button" onClick={()=>setMode('ticket')}>{uiText('查询迁移申请')}</button></div>
      </form>:<form className="hub-manage-form" onSubmit={e=>{e.preventDefault();const [id,proof]=ticket.trim().split(':');void action.run(async()=>{const result=await post(request,'support/status',{id,proof}) as {state:string;reply:string};setStatus(result.reply||uiText('正在等待管理员回复。'));if(result.state==='approved'){await post(request,'support/recover',{id,proof,label:deviceLabel});complete();}});}}>
        <label>{uiText('核验凭证')}<input value={ticket} onChange={e=>setTicket(e.target.value)} required maxLength={97} autoComplete="off"/></label><button className="hub-primary" disabled={action.busy}>{uiText('查询并完成迁移')}</button>
      </form>}
      {!account?.id&&(mode!=='login'||pair)&&<button className="hub-button" onClick={()=>{setMode('login');setPair('');setStatus('');secret.current='';}}>{uiText('返回登录')}</button>}
    </div>
  </HubModal>;
}

type ReportTarget={kind:'work'|'comment'|'message';target:string};
function Report({request,target,close}:{request:CommunityRequest;target:ReportTarget;close:()=>void}){
  const action=useWrite();
  return <HubModal title={uiText('举报')} onClose={close}><form className="hub-manage-form" onSubmit={e=>{e.preventDefault();const values=input(e.currentTarget);void action.run(async()=>{await post(request,'reports',{...target,...values});close();});}}>
    <label>{uiText('举报理由')}<textarea name="reason" required maxLength={500}/></label><Status error={action.error}/><button className="hub-primary" disabled={action.busy}>{uiText('提交举报')}</button>
  </form></HubModal>;
}
function Text({body,spoiler=false,label='显示剧透'}:{body:string;spoiler?:boolean;label?:string}){
  return spoiler?<details className="social-spoiler"><summary>{uiText(label)}</summary><p className="social-prose">{body}</p></details>:<p className="social-prose">{body}</p>;
}
type Comment={id:string;account:string;username:string;created:string;body:string;spoiler:number;hidden:number;parent:string|null};
type ListProps={request:CommunityRequest;account:Authority;signIn:()=>void;openWork:(id:string)=>void;go:(target:SocialTarget)=>void};
function Comments({request,account,signIn,go,path}:{request:CommunityRequest;account:Authority;signIn:()=>void;go:ListProps['go'];path:string}){
  const [page,setPage]=useState(0),[parent,setParent]=useState<Comment|null>(null),[edit,setEdit]=useState<Comment|null>(null),[report,setReport]=useState<ReportTarget|null>(null);
  const list=useRead(request,path+'?page='+page,{items:[],replies:[]} as Page<Comment>&{replies:Comment[]});
  const action=useWrite();
  const form=useRef<HTMLFormElement>(null);
  function respond(comment:Comment,editing=false){setParent(editing?null:comment);setEdit(editing?comment:null);requestAnimationFrame(()=>form.current?.querySelector('textarea')?.focus());}
  function card(comment:Comment){
    return <div className="social-comment" key={comment.id}>
      {comment.hidden?<p className="hub-muted">{uiText('这条评论已隐藏。')}</p>:<>
        <header className="hub-row"><button className="social-link" onClick={()=>go({page:'profile',id:comment.account})}>{comment.username}</button><small>{showDate(comment.created)}</small></header>
        <Text body={comment.body} spoiler={!!comment.spoiler}/>
        <div className="hub-actions social-mini">
          {!comment.parent&&<button className="hub-button" onClick={()=>account?.id?respond(comment):signIn()}>{uiText('回复')}</button>}
          {account?.id===comment.account?<><button className="hub-button" onClick={()=>respond(comment,true)}>{uiText('编辑')}</button><button className="hub-button" onClick={()=>{if(confirm(uiText('删除这条评论？')))void action.run(async()=>{await request(api+'comments/'+comment.id,'DELETE');list.reload();});}}>{uiText('删除')}</button></>:<button className="hub-button" onClick={()=>account?.id?setReport({kind:'comment',target:comment.id}):signIn()}>{uiText('举报')}</button>}
          {account?.admin&&<button className="hub-button" onClick={()=>void action.run(async()=>{await post(request,'admin/hide',{kind:'comment',id:comment.id,active:true});list.reload();})}>{uiText('隐藏')}</button>}
        </div>
      </>}
    </div>;
  }
  return <section className="social-section"><h3>{uiText('评论与回复')}</h3><Status error={list.error||action.error} pending={list.pending}/>
    {list.data.items.map(comment=><div className="social-comment-thread" key={comment.id}>{card(comment)}<div className="social-replies">{list.data.replies.filter(row=>row.parent===comment.id).map(card)}</div></div>)}
    {!list.pending&&!list.error&&!list.data.items.length&&<p className="hub-muted">{uiText('还没有评论。')}</p>}
    <Pager page={page} next={list.data.next} select={setPage}/>
    {account?.id?<form ref={form} key={edit?.id??parent?.id??'new'} className="hub-manage-form social-form" onSubmit={e=>{
      e.preventDefault();const element=e.currentTarget,values=input(element);void action.run(async()=>{const payload={body:values.body,spoiler:values.spoiler==='on',parent:parent?.id};
      if(edit)await request(api+'comments/'+edit.id,'PATCH',payload);else await post(request,path,payload);
      element.reset();setEdit(null);setParent(null);setPage(0);list.reload();});}}>
      <label>{edit?uiText('编辑评论'):parent?uiText('正在回复 {0}',parent.username):uiText('发表评论')}<textarea name="body" required maxLength={2200} defaultValue={edit?.body}/></label>
      <div className="hub-actions"><label className="social-checkbox"><input type="checkbox" name="spoiler" defaultChecked={!!edit?.spoiler}/>{uiText('包含剧透')}</label><button className="hub-primary" disabled={action.busy}>{uiText(edit?'保存修改':'发送')}</button>{(edit||parent)&&<button type="button" className="hub-button" onClick={()=>{setEdit(null);setParent(null);}}>{uiText('取消')}</button>}</div>
    </form>:<button className="hub-button" onClick={signIn}>{uiText('登录后发表评论')}</button>}
    {report&&<Report request={request} target={report} close={()=>setReport(null)}/>}
  </section>;
}

type WorkStats={likes:number;comments:number;downloads:number;liked:number;bookmarked:number;watching:number;featured:number;own:boolean;authorId:string};
type Note={id:string;version:string;changes:string;hint:string;solution:string};
export function WorkCommunity(props:ListProps&{item:SharedWork;changed:()=>void}){
  const {request,account,signIn,go,item,changed}=props,id=item.id,base='works/'+id+'/';
  const stats=useRead<WorkStats|null>(request,base+'social',null);
  const [page,setPage]=useState(0);
  const notes=useRead(request,base+'notes?page='+page,{items:[]} as Page<Note>);
  const [edit,setEdit]=useState<Note|null>(null),[report,setReport]=useState(false);
  const action=useWrite(),state=stats.data;
  const toggles=[['like','点赞',state?.liked],['bookmark','收藏',state?.bookmarked],['watch','订阅更新',state?.watching],...(account?.admin?[['feature','编辑精选',state?.featured]]:[])] as const;
  return <div className="social-stack">
    <section className="social-section social-work-bar"><div className="hub-actions social-mini">
      {toggles.map(([route,label,value])=><button key={route} className="hub-button" aria-pressed={!!value} onClick={()=>account?.id?void action.run(async()=>{await post(request,base+route,{active:!value});stats.reload();changed();}):signIn()}>{uiText(String(label))}{route==='like'&&state?' '+state.likes:''}</button>)}
      <button className="hub-button" onClick={()=>account?.id?setReport(true):signIn()}>{uiText('举报')}</button>
      {(item.authorId||state?.authorId)&&<button className="hub-button" onClick={()=>go({page:'profile',id:item.authorId??state?.authorId})}>{uiText('作者主页')}</button>}
    </div>{state&&<small className="hub-muted">{uiText('{0} 次下载 · {1} 条评论',state.downloads,state.comments)}</small>}<Status error={action.error||stats.error}/></section>
    <section className="social-section"><h3>{uiText('版本与解法')}</h3><Status error={notes.error} pending={notes.pending}/>
      {notes.data.items.map((note,index)=><details className="social-note" key={note.id} open={index===0&&page===0?true:undefined}><summary>{uiText('版本 {0}',note.version)}</summary>
        {note.changes&&<Text body={note.changes}/>}
        {note.hint&&<Text body={note.hint} spoiler label="查看轻提示"/>}
        {note.solution&&<Text body={note.solution} spoiler label="查看完整解法"/>}
        {item.owner&&<button className="hub-button" onClick={()=>setEdit(note)}>{uiText('编辑更新日志与解法')}</button>}
        {location.protocol!=='file:'&&note.version!==item.version&&<a className="hub-button" href={'/api/works/'+id+'/download?version='+encodeURIComponent(note.version)} download>{uiText('下载此版本')}</a>}
      </details>)}
      <Pager page={page} next={notes.data.next} select={setPage}/>
    </section>
    <Comments {...props} path={base+'comments'}/>
    {edit&&<HubModal title={uiText('编辑更新日志与解法')} onClose={()=>setEdit(null)}><form className="hub-manage-form" onSubmit={e=>{e.preventDefault();const values=input(e.currentTarget);void action.run(async()=>{await post(request,base+'notes',{...values,release:edit.id});setEdit(null);notes.reload();});}}>
      <label>{uiText('更新日志')}<textarea name="changes" maxLength={3000} defaultValue={edit.changes}/></label><label>{uiText('轻提示')}<textarea name="hint" maxLength={1500} defaultValue={edit.hint}/></label><label>{uiText('完整解法')}<textarea name="solution" maxLength={4000} defaultValue={edit.solution}/></label>
      <Status error={action.error}/><button className="hub-primary" disabled={action.busy}>{uiText('保存修改')}</button>
    </form></HubModal>}
    {report&&<Report request={request} target={{kind:'work',target:id}} close={()=>setReport(false)}/>}
  </div>;
}

type Author={id:string;username:string;bio:string;own?:boolean;followed?:boolean};
function Authors(props:ListProps&{target:SocialTarget;query:string}){
  const {target,query,request,signIn,account,go,openWork}=props,id=target.id??'';
  const [page,setPage]=useState(0),[edit,setEdit]=useState(false);
  const authors=useRead(request,target.page==='authors'?'authors?'+new URLSearchParams({q:query,page:String(page)}):'',{items:[]} as Page<Author>);
  const profile=useRead<Author|null>(request,id?'authors/'+id:'',null);
  const works=useRead(request,id?'catalog?'+new URLSearchParams({author:id,sort:'updated',page:String(page)}):'',{items:[]} as Page<SharedWork>);
  const action=useWrite(),author=profile.data;
  return <section className="social-section">
    <h2>{uiText(id?'作者主页':'搜索作者')}</h2><Status error={action.error||authors.error||profile.error||works.error} pending={authors.pending||profile.pending||works.pending}/>
    {id&&author&&<><div className="hub-row social-profile">
      <div className="social-account"><span className="social-avatar">{author.username[0]}</span><div><strong>{author.username}</strong><Text body={author.bio||uiText('作者未填写个人简介。')}/></div></div>
      <div className="hub-actions social-mini">
        {author.own?<button className="hub-button" onClick={()=>setEdit(value=>!value)}>{uiText('编辑简介')}</button>:<>
          <button className="hub-button" aria-pressed={!!author.followed} disabled={action.busy} onClick={()=>account?.id?void action.run(async()=>{await post(request,'authors/'+id+'/follow',{active:!author.followed});profile.reload();}):signIn()}>{uiText(author.followed?'取消关注':'关注作者')}</button>
          <button className="hub-button" onClick={()=>account?.id?go({page:'messages',work:id}):signIn()}>{uiText('发私信')}</button>
          {account?.admin&&<button className="hub-button" onClick={()=>{if(confirm(uiText('封禁此账号？')))void action.run(async()=>{await post(request,'admin/ban',{id,active:true});go({page:'catalog'});});}}>{uiText('封禁')}</button>}
        </>}
      </div>
    </div>
    {edit&&author.own&&<form className="hub-manage-form" onSubmit={e=>{e.preventDefault();const data=input(e.currentTarget);void action.run(async()=>{await post(request,'authors/'+id,data);setEdit(false);profile.reload();});}}>
      <label>{uiText('个人简介')}<textarea name="bio" maxLength={800} defaultValue={author.bio}/></label><button className="hub-primary" disabled={action.busy}>{uiText('保存修改')}</button>
    </form>}
    <h3>{uiText('作品与更新')}</h3>
    {works.data.items.map(work=><div className="social-item hub-row" key={work.id}><button className="social-link" onClick={()=>openWork(work.id)}>{work.title}</button><small>{uiText('版本 {0}',work.version)} · {showDate(work.updated)}</small></div>)}
    </>}
    {!id&&authors.data.items.map(person=><article className="social-item" key={person.id}><button className="social-link" onClick={()=>go({page:'profile',id:person.id})}>{person.username}</button><p className="social-excerpt">{person.bio}</p></article>)}
    {!id&&!authors.pending&&!authors.data.items.length&&<p className="hub-muted">{uiText(query?'没有匹配的作者。':'输入用户名搜索作者。')}</p>}
    <Pager page={page} select={setPage} next={(id?works:authors).data.next}/>
  </section>;
}

type Notice={id:number;kind:string;subject:string;seen:number;created:string};
const noticeLabels:Record<string,string>={work:'作品收到评论',release:'订阅作品有更新',message:'收到私信请求',report:'举报已处理',chat:'收到私信'};
function Notices({request,openWork,go,changed}:ListProps&{changed:()=>void}){
  const [page,setPage]=useState(0),data=useRead(request,'notices?page='+page,{items:[]} as Page<Notice>),action=useWrite();
  function open(row:Notice){
    if(row.kind==='work'||row.kind==='release')openWork(row.subject);
    if(row.kind==='message'||row.kind==='chat')go({page:'messages',id:row.subject});
  }
  return <section className="social-section"><div className="hub-row social-heading"><h2>{uiText('通知')}</h2><button className="hub-button" disabled={action.busy||!data.data.unread} onClick={()=>void action.run(async()=>{await post(request,'notices');data.reload();changed();})}>{uiText('全部标为已读')}</button></div>
    <Status error={data.error||action.error} pending={data.pending}/>
    {data.data.items.map(row=><div className="hub-row social-item" key={row.id}>{row.kind==='report'?<strong>{uiText('举报已处理')}</strong>:<button className="social-link" onClick={()=>open(row)}>{!row.seen&&<span className="social-dot"/>}{uiText(noticeLabels[row.kind]??'通知')}</button>}<small>{showDate(row.created)}</small></div>)}
    {!data.pending&&!data.data.items.length&&<p className="hub-muted">{uiText('暂无通知。')}</p>}
    <Pager page={page} next={data.data.next} select={setPage}/>
  </section>;
}

type Conversation={id:string;sender:string;state:string;username:string;peer:string;unread:number};
type Message={id:number;sender:string;body:string;work:string|null;created:string};
type ConversationDetail={items:Message[];state:string;incoming:boolean;peer:string;username:string};
function Messages(props:ListProps&{target:SocialTarget;changed:()=>void}){
  const {request,target,account,openWork,changed,go}=props;
  const [page,setPage]=useState(0),[before,setBefore]=useState(''),[older,setOlder]=useState<Message[]>([]),[report,setReport]=useState<number|null>(null),[blocked,setBlocked]=useState(false),[content,setContent]=useState(''),[work,setWork]=useState('');
  const outgoing=useRef<{text:string;work:string;id:string}|null>(null);
  const list=useRead(request,'messages?page='+page,{items:[]} as Page<Conversation>);
  const blocks=useRead(request,blocked?'blocks':'',{items:[]} as Page<Author>);
  const active=useRead<ConversationDetail|null>(request,target.id?'messages/'+target.id:'',null);
  const person=useRead<Author|null>(request,target.work?'authors/'+target.work:'',null);
  const olderPage=useRead<{items:Message[]}>(request,before,{items:[]});
  const action=useWrite();
  const match=list.data.items.find(row=>row.peer===target.work);
  useEffect(()=>{if(match&&!target.id)go({page:'messages',id:match.id});},[match?.id,target.id]);
  const thread=active.data,name=thread?.username??person.data?.username,peer=thread?.peer??target.work;
  const last=thread?.items[0]?.id;
  useEffect(()=>{if(!target.id||!last)return;void post(request,'messages/'+target.id+'/read',{cursor:last}).then(()=>{list.reload();changed();}).catch(()=>{});},[request,target.id,last]);
  useEffect(()=>{
    if(!target.id)return;
    const timer=setInterval(()=>{if(!document.hidden){active.reload();list.reload();}},40000);
    return()=>clearInterval(timer);
  },[target.id]);
  useEffect(()=>{if(before&&olderPage.data.items.length)setOlder(previous=>[...new Map([...previous,...olderPage.data.items].map(item=>[item.id,item])).values()]);},[before,olderPage.data]);
  const all=[...new Map([...older,...thread?.items??[]].map(item=>[item.id,item])).values()].sort((a,b)=>a.id-b.id);
  return <section className="social-section"><div className="hub-row social-heading"><h2>{uiText('私信')}</h2><div className="hub-actions social-mini"><button className="hub-button" onClick={()=>{list.reload();active.reload();}}>{uiText('刷新')}</button><button className="hub-button" aria-pressed={blocked} onClick={()=>setBlocked(value=>!value)}>{uiText('屏蔽名单')}</button></div></div>
    <Status error={action.error||list.error||blocks.error||active.error||person.error||olderPage.error} pending={list.pending||active.pending}/>
    {blocked?<>{blocks.data.items.map(person=><div className="social-item hub-row" key={person.id}><span>{person.username}</span><button className="hub-button" onClick={()=>void action.run(async()=>{await post(request,'blocks/'+person.id,{active:false});blocks.reload();list.reload();})} disabled={action.busy}>{uiText('解除屏蔽')}</button></div>)}
      {!blocks.data.items.length&&<p className="hub-muted">{uiText('暂无屏蔽账号。')}</p>}</>:<div className="social-inbox">
      <div className="social-conversations"><h3>{uiText('会话与请求')}</h3>
        {list.data.items.map(row=><button className="hub-button" key={row.id} aria-pressed={target.id===row.id} onClick={()=>go({page:'messages',id:row.id})}>{row.username}{row.state==='pending'?' · '+uiText('请求'):''}{row.unread?' · '+row.unread:''}</button>)}
        {!list.pending&&!list.data.items.length&&<p className="hub-muted">{uiText('暂无私信。')}</p>}<Pager page={page} next={list.data.next} select={setPage}/>
      </div>
      {(thread||person.data)&&<article className="social-conversation">
        <div className="hub-row"><h3>{name}</h3>{peer&&<button className="hub-button" onClick={()=>{if(confirm(uiText('屏蔽这位用户？')))void action.run(async()=>{await post(request,'blocks/'+peer,{active:true});go({page:'messages'});});}}>{uiText('屏蔽')}</button>}</div>
        {thread?.items.length===40&&all.length>0&&(!before||olderPage.data.items.length===40)&&<button className="hub-button" onClick={()=>setBefore('messages/'+target.id+'?before='+all[0].id)}>{uiText('查看更早的消息')}</button>}
        <div className="social-messages">{all.map(row=><div key={row.id} className={'social-bubble'+(row.sender===account?.id?' social-outgoing':'')}>
          <p className="social-prose">{row.body}</p>{row.work&&<button className="social-link" onClick={()=>openWork(row.work!)}>{uiText('打开作品链接')}</button>}
          <small>{showDate(row.created)}{row.sender!==account?.id&&<> · <button className="social-link" onClick={()=>setReport(row.id)}>{uiText('举报此条')}</button></>}</small>
        </div>)}</div>
        {thread?.state==='pending'&&(thread.incoming?<div className="hub-actions"><button className="hub-primary" disabled={action.busy} onClick={()=>void action.run(async()=>{await post(request,'messages/'+target.id+'/respond',{accept:true});active.reload();list.reload();changed();})}>{uiText('接受私信请求')}</button><button className="hub-button" disabled={action.busy} onClick={()=>void action.run(async()=>{await post(request,'messages/'+target.id+'/respond',{accept:false});active.reload();list.reload();changed();})}>{uiText('拒绝')}</button></div>:<p className="hub-muted">{uiText('等待对方接受私信请求。')}</p>)}
        {thread?.state==='declined'&&<p className="hub-muted">{uiText('私信请求已拒绝。')}</p>}
        {(!thread||thread.state==='accepted')&&peer&&<form className="hub-manage-form" onSubmit={e=>{e.preventDefault();const published=work.trim().match(/(?:^|(?:#work\/|\/works\/))([a-f0-9]{32})$/)?.[1];
          if(!outgoing.current||outgoing.current.text!==content||outgoing.current.work!==work)outgoing.current={text:content,work,id:key(16)};
          const requestId=outgoing.current.id;
          void action.run(async()=>{if(work.trim()&&!published)throw Error(uiText('请输入社区作品链接或作品 ID。'));const result=await post(request,'messages',{peer,body:content,work:published,requestId}) as {id:string};
          setContent('');setWork('');outgoing.current=null;
          if(result.id!==target.id)go({page:'messages',id:result.id});else {active.reload();list.reload();}});
        }}><label>{uiText(thread?'私信内容':'第一条私信请求')}<textarea maxLength={1800} required value={content} onChange={e=>setContent(e.target.value)}/></label>
          <label>{uiText('社区作品链接（可选）')}<input value={work} onChange={e=>setWork(e.target.value)} maxLength={320}/></label><button className="hub-primary" disabled={action.busy}>{uiText('发送')}</button></form>}
      </article>}
    </div>}
    {report!==null&&<Report request={request} target={{kind:'message',target:String(report)}} close={()=>setReport(null)}/>}
  </section>;
}

function Admin({request,openWork,go}:ListProps){
  const [page,setPage]=useState(0);
  const reports=useRead(request,'admin/reports?page='+page,{items:[]} as Page<{id:string;kind:string;target:string;reason:string;excerpt:string;created:string}>);
  const support=useRead(request,'support/queue',{items:[]} as Page<{id:string;username:string;body:string;state:string;created:string}>);
  const action=useWrite();
  return <section className="social-section"><h2>{uiText('社区管理')}</h2><Status error={reports.error||support.error||action.error} pending={reports.pending||support.pending}/>
    <h3>{uiText('待处理举报')}</h3>
    {reports.data.items.map(report=><article className="social-item" key={report.id}><strong>{report.kind} · {showDate(report.created)}</strong><Text body={report.reason}/>{report.excerpt&&<Text body={report.excerpt} spoiler label="查看被举报消息"/>}
      <div className="hub-actions social-mini">{report.kind==='work'&&<button className="hub-button" onClick={()=>openWork(report.target)}>{uiText('查看作品')}</button>}
        {report.kind!=='message'&&<button className="hub-button" disabled={action.busy} onClick={()=>void action.run(async()=>{await post(request,'admin/hide',{id:report.target,kind:report.kind,active:true});await post(request,'admin/resolve',{id:report.id});reports.reload();})}>{uiText('隐藏并处理')}</button>}
        <button className="hub-button" disabled={action.busy} onClick={()=>void action.run(async()=>{await post(request,'admin/resolve',{id:report.id});reports.reload();})}>{uiText('标为已处理')}</button>
      </div>
    </article>)}
    <Pager page={page} next={reports.data.next} select={setPage}/>
    <h3>{uiText('账号迁移申请')}</h3>
    {support.data.items.map(ticket=><article className="social-item" key={ticket.id}><strong>{ticket.username} · {showDate(ticket.created)}</strong><Text body={ticket.body}/>
      {ticket.state==='approved'?<p className="hub-muted">{uiText('已批准，等待用户完成迁移。')}</p>:<form className="hub-manage-form" onSubmit={e=>{
        e.preventDefault();const values=input(e.currentTarget),approve=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='approve';
        void action.run(async()=>{await post(request,'support/review',{...values,id:ticket.id,approve});support.reload();});
      }}><label>{uiText('给用户的答复')}<textarea name="reply" required maxLength={1500}/></label>
        <label>{uiText('核验记录（批准时必填）')}<textarea name="evidence" maxLength={500}/></label><div className="hub-actions"><button className="hub-primary" disabled={action.busy} value="approve">{uiText('批准迁移')}</button><button className="hub-button" disabled={action.busy} value="close">{uiText('关闭申请')}</button></div>
      </form>}
    </article>)}
    <form className="hub-manage-form social-form" onSubmit={e=>{e.preventDefault();const form=e.currentTarget,values=input(form);void action.run(async()=>{await post(request,'admin/ban',{id:values.id,active:values.active==='true'});form.reset();});}}>
      <label>{uiText('管理账号 ID')}<input name="id" required pattern="[a-f0-9]{32}"/></label><label>{uiText('执行操作')}<select name="active"><option value="true">{uiText('封禁')}</option><option value="false">{uiText('解除封禁')}</option></select></label><button className="hub-button" disabled={action.busy}>{uiText('执行管理操作')}</button>
    </form>
  </section>;
}
type Draft={id:string;title:string;body:string;updated:string};
function Drafts({request,resume}:ListProps&{resume:(draft:Draft)=>void}){
  const list=useRead(request,'drafts',{items:[]} as Page<Draft>),action=useWrite();
  const [edit,setEdit]=useState<Draft|null>(null),[newDraft,setNewDraft]=useState(false);
  return <section className="social-section"><div className="hub-row social-heading"><h2>{uiText('发布草稿')}</h2><button className="hub-primary" onClick={()=>setNewDraft(true)}>{uiText('新建草稿')}</button></div>
    <Status error={list.error||action.error} pending={list.pending}/>
    {!list.pending&&!list.data.items.length&&<p className="hub-muted">{uiText('还没有草稿。')}</p>}
    {list.data.items.map(draft=><article key={draft.id} className="social-item"><div className="hub-row"><strong>{draft.title}</strong><small>{showDate(draft.updated)}</small></div><p className="social-excerpt">{draft.body}</p>
      <div className="hub-actions social-mini"><button className="hub-primary" onClick={()=>resume(draft)}>{uiText('从草稿发布')}</button><button className="hub-button" onClick={()=>setEdit(draft)}>{uiText('编辑')}</button><button className="hub-button" onClick={()=>{if(confirm(uiText('删除这份草稿？')))void action.run(async()=>{await request(api+'drafts/'+draft.id,'DELETE');list.reload();});}}>{uiText('删除')}</button></div>
    </article>)}
    {(edit||newDraft)&&<HubModal title={uiText(edit?'编辑草稿':'新建草稿')} onClose={()=>{setEdit(null);setNewDraft(false);}}><form className="hub-manage-form" onSubmit={e=>{e.preventDefault();const values=input(e.currentTarget);void action.run(async()=>{await post(request,'drafts'+(edit?'/'+edit.id:''),values);setEdit(null);setNewDraft(false);list.reload();});}}>
      <label>{uiText('作品名称')}<input name="title" maxLength={100} required defaultValue={edit?.title}/></label><label>{uiText('简介')}<textarea name="body" maxLength={800} defaultValue={edit?.body}/></label>
      <Status error={action.error}/><button className="hub-primary" disabled={action.busy}>{uiText('保存草稿')}</button>
    </form></HubModal>}
  </section>;
}
export function SocialPageContent(props:ListProps&{target:SocialTarget;query:string;changed:()=>void;resume:(draft:Draft)=>void}){
  const {target,account,signIn}=props;
  const id=target.page+':'+(target.id??'')+':'+(target.work??'')+':'+(account?.id??'');
  if(['notices','messages','drafts','admin'].includes(target.page)&&!account?.id)return <button className="hub-button" onClick={signIn}>{uiText('登录')}</button>;
  if(target.page==='authors'||target.page==='profile')return <Authors {...props} key={id}/>;
  if(target.page==='notices')return <Notices {...props} key={id}/>;
  if(target.page==='messages')return <Messages {...props} key={id}/>;
  if(target.page==='admin'&&account?.admin)return <Admin {...props} key={id}/>;
  if(target.page==='drafts')return <Drafts {...props} key={id}/>;
  return null;
}
