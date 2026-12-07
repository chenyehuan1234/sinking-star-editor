import React,{useRef,useState} from 'react';
import {suggestionLimits,suggestionsRoute,type CommunitySuggestion,type SuggestionReply} from '../community-suggestions';
import {Status,useRead,useWrite,type CommunityAccount,type CommunityRequest} from './community-social';
import {HubModal} from './hub-modal';
import {HubPagination} from './hub-view';
import {uiText} from './language';
import {Icon} from './studio-ui';

type Props={request:CommunityRequest;account:CommunityAccount|null;signIn:()=>void;item:CommunitySuggestion;changed:()=>void};
type RepliesPage={items:SuggestionReply[];next:number|null};
const emptyPage:RepliesPage={items:[],next:null};

export function DeleteSuggestionContent({request,route,reply,close,changed}:{
  request:CommunityRequest;route:string;reply:boolean;close:()=>void;changed:()=>void;
}){
  const action=useWrite();
  const label=reply?'删除回复':'删除建议';
  return <HubModal title={uiText(label)} onClose={()=>{if(!action.busy)close();}}>
    <p>{uiText(reply?'确定删除这条回复吗？':'确定删除这条建议及其所有回复吗？')}</p>
    <Status error={action.error}/>
    <div className="hub-actions">
      <button className="hub-button" disabled={action.busy} onClick={close}>{uiText('取消')}</button>
      <button className="hub-button hub-remove" disabled={action.busy} onClick={()=>void action.run(async()=>{
        await request(route,'DELETE');changed();close();
      })}>{uiText(label)}</button>
    </div>
  </HubModal>;
}

function ReplyForm({request,route,target,close,changed}:{
  request:CommunityRequest;route:string;target:SuggestionReply|null;close:()=>void;changed:()=>void;
}){
  const action=useWrite(),submission=useRef<{body:string;id:string}>(null);
  return <HubModal title={target?.author?uiText('回复 @{0}',target.author):uiText('回复建议')} onClose={()=>{if(!action.busy)close();}}>
    <form className="hub-manage-form suggestions-form" onSubmit={event=>{
      event.preventDefault();
      const body=String(new FormData(event.currentTarget).get('body')??'').trim();
      if(!body)return;
      if(submission.current?.body!==body)submission.current={body,id:crypto.randomUUID().replaceAll('-','')};
      const id=submission.current.id;
      void action.run(async()=>{await request(route,'POST',{id,body,parent:target?.id});changed();close();});
    }}>
      <label>{uiText('回复内容')}<textarea name="body" autoFocus required maxLength={suggestionLimits.reply}/></label>
      <Status error={action.error}/>
      <div className="hub-actions">
        <button type="button" className="hub-button" disabled={action.busy} onClick={close}>{uiText('取消')}</button>
        <button className="hub-primary" disabled={action.busy}>{uiText('发布回复')}</button>
      </div>
    </form>
  </HubModal>;
}

function ThreadRows({request,account,path,expandable,changed}:{
  request:CommunityRequest;account:CommunityAccount|null;path:string;expandable:boolean;changed:()=>void;
}){
  const [page,setPage]=useState(0),[open,setOpen]=useState<Record<string,boolean>>({});
  const [revision,bump]=useState(0),[target,setTarget]=useState<SuggestionReply|null>(null),[remove,setRemove]=useState<string|null>(null);
  const list=useRead(request,path+(path.includes('?')?'&':'?')+'page='+page,emptyPage);
  function refresh(){list.reload();bump(n=>n+1);changed();}
  return <div className="suggestion-thread">
    <Status error={list.error} pending={list.pending}/>
    {list.data.items.map(row=><div className="suggestions-reply" key={row.id}>
      {row.deleted?<p className="hub-muted">{uiText('该回复已删除')}</p>:<>
        <div className="hub-row">
          <strong>{row.author}</strong>
          {Boolean(row.official)&&<span className="suggestions-kind">{uiText('官方回复')}</span>}
          {row.parent&&<span className="hub-muted">{row.parentAuthor?uiText('回复 @{0}',row.parentAuthor):uiText('回复已删除楼层')}</span>}
          <time dateTime={row.created}>{new Date(row.created).toLocaleDateString()}</time>
        </div>
        <p>{row.body}</p>
        <div className="hub-actions">
          {account?.id&&<button className="hub-button" onClick={()=>setTarget(row)}>{uiText('回复')}</button>}
          {account?.id&&(account.admin||account.id===row.account)&&
            <button className="hub-button" onClick={()=>setRemove(row.id)}>{uiText('删除回复')}</button>}
        </div>
      </>}
      {expandable&&row.replyCount>0&&<>
        <button className="hub-button" aria-expanded={!!open[row.id]} onClick={()=>setOpen(old=>({...old,[row.id]:!old[row.id]}))}>
          {open[row.id]?uiText('收起回复'):uiText('展开 {0} 条回复',row.replyCount)}
        </button>
        {open[row.id]&&<ThreadRows key={row.id+':'+revision} request={request} account={account}
          path={path+'?thread='+row.id} expandable={false} changed={()=>{list.reload();changed();}}/>}
      </>}
    </div>)}
    {(page>0||list.data.next!==null)&&<HubPagination page={page} lastAllowed={250} more={list.data.next!==null} onPage={setPage}/>}
    {target&&<ReplyForm request={request} route={'/api/v2/'+path.split('?')[0]} target={target} close={()=>setTarget(null)}
      changed={()=>{if(expandable)setOpen(old=>({...old,[target.id]:true}));refresh();}}/>}
    {remove&&<DeleteSuggestionContent request={request} route={'/api/v2/suggestion-replies/'+remove} reply
      close={()=>setRemove(null)} changed={refresh}/>}
  </div>;
}

export function SuggestionReplies({request,account,signIn,item,changed}:Props){
  const [open,setOpen]=useState(false),[compose,setCompose]=useState(false),[remove,setRemove]=useState(false),[revision,bump]=useState(0);
  const suffix='/'+item.id+'/replies';
  return <>
    <div className="hub-actions">
      <button type="button" className="hub-button" onClick={()=>account?.id?setCompose(true):signIn()}>
        <Icon name="comment"/>{uiText('回复建议')}
      </button>
      {Boolean(item.replyCount)&&<button type="button" className="hub-button" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>
        {open?uiText('收起回复'):uiText('展开 {0} 条回复',item.replyCount)}
      </button>}
      {account?.id&&(account.admin||account.id===item.account)&&
        <button type="button" className="hub-button" onClick={()=>setRemove(true)}>{uiText('删除建议')}</button>}
    </div>
    {open&&<ThreadRows key={revision} request={request} account={account} path={'suggestions'+suffix} expandable changed={changed}/>}
    {compose&&<ReplyForm request={request} route={suggestionsRoute+suffix} target={null} close={()=>setCompose(false)}
      changed={()=>{setOpen(true);bump(n=>n+1);changed();}}/>}
    {remove&&<DeleteSuggestionContent request={request} route={suggestionsRoute+'/'+item.id} reply={false}
      close={()=>setRemove(false)} changed={changed}/>}
  </>;
}
