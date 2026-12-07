import React,{useRef,useState} from 'react';
import {suggestionLimits,suggestionsRoute,suggestionTypes,type CommunitySuggestion} from '../community-suggestions';
import {Status,useRead,useWrite,type CommunityAccount,type CommunityRequest} from './community-social';
import {HubModal} from './hub-modal';
import {HubPagination} from './hub-view';
import {uiText,useEditorLanguage} from './language';
import {Icon} from './studio-ui';
import {SuggestionReplies} from './suggestion-replies';
import './community-suggestions.css';

const areas=[
  ['操作效率与繁琐度：','在搭建或调试过程中，哪些高频操作的步骤过于繁琐，亟需简化或增加批量处理机制？'],
  ['细节功能缺失：','有哪些行业/同类工具中常见的辅助功能、快捷键或细节设定，是你在操作时会下意识寻找、但编辑器目前尚未支持的？'],
  ['界面布局与指引：','是否有部分功能入口不够直观、参数命名容易产生歧义，或缺乏必要的提示与预览反馈？'],
  ['稳定性与边界体验：','在特定操作顺序、复杂关卡结构或导入导出环节中，是否存在不够流畅或偶发异常的情况？'],
] as const;
const fields=[
  ['scene','使用场景','在执行什么具体操作时遇到该问题'],
  ['pain','当前痛点','目前的设计或流程哪里不够顺手、容易出错'],
  ['expected','期望改进','希望增加什么功能，或调整为怎样的交互逻辑'],
] as const;

function SuggestionForm({request,target,close,saved}:{request:CommunityRequest;target:CommunitySuggestion|null;close:()=>void;saved:()=>void}){
  const action=useWrite();
  const submission=useRef<{id:string;payload:string}>(null);
  return <HubModal title={uiText(target?'官方回复':'提出建议')} onClose={()=>{if(!action.busy)close();}}>
    <form className="hub-manage-form suggestions-form" onSubmit={event=>{
      event.preventDefault();
      const values=Object.fromEntries(new FormData(event.currentTarget));
      void action.run(async()=>{
        if(target)await request(suggestionsRoute+'/'+target.id+'/reply','PATCH',values);
        else{
          const payload=JSON.stringify(values);
          if(submission.current?.payload!==payload)submission.current={id:crypto.randomUUID().replaceAll('-',''),payload};
          await request(suggestionsRoute,'POST',{...values,id:submission.current.id});
        }
        saved();
      });
    }}>
      {target?<label>{uiText('回复内容')}<textarea autoFocus name="reply" required maxLength={suggestionLimits.reply} defaultValue={target.reply}/></label>:<>
        <label>{uiText('建议类型')}<select name="kind" autoFocus required defaultValue="">
          <option value="" disabled>{uiText('选择建议类型')}</option>
          {suggestionTypes.map(([value,label])=><option value={value} key={value}>{uiText(label)}</option>)}
        </select></label>
        {fields.map(([name,label,hint])=><label key={name}>{uiText(label)}
          <textarea name={name} required maxLength={suggestionLimits[name]} placeholder={uiText(hint)}/>
        </label>)}
      </>}
      <Status error={action.error}/>
      <div className="hub-actions"><button type="button" className="hub-button" disabled={action.busy} onClick={close}>{uiText('取消')}</button>
        <button className="hub-primary" disabled={action.busy}>{uiText(target?'发布回复':'提交公开建议')}</button></div>
    </form>
  </HubModal>;
}

export function CommunitySuggestions({request,account,signIn}:{request:CommunityRequest;account:CommunityAccount|null;signIn:()=>void}){
  const language=useEditorLanguage();
  const [page,setPage]=useState(0),[compose,setCompose]=useState<'new'|CommunitySuggestion|null>(null);
  const [notice,setNotice]=useState('');
  const list=useRead(request,'suggestions?threaded=1&page='+page,{items:[] as CommunitySuggestion[],next:null as number|null});
  const loadError=list.error==='Route unavailable'||list.error==='新版社区暂未开放'?uiText('社区建议暂未上线。'):list.error;
  const listHeader=useRef<HTMLElement>(null);
  const formatDate=(value:string)=>new Date(value).toLocaleDateString(language);
  function publish(){
    if(account?.id){setNotice('');setCompose('new');}
    else signIn();
  }
  return <div className="suggestions-page">
    <article className="suggestions-letter">
      <h2>{uiText('关于《沉星之序编辑器》体验优化与细节完善的意见征集')}</h2>
      <p>{uiText('感谢大家一直以来的支持与反馈。目前，《沉星之序编辑器》的主体功能已基本搭建完成，能够满足常规的关卡制作需求。')}</p>
      <p>{uiText('但在近期的维护中，我能感觉到编辑器距离真正意义上的“完善、顺手”仍有提升空间。由于长期处于开发视角，我已习惯了当前的各项操作逻辑，难免会产生思维定式与盲区，较难从纯使用者的角度察觉那些细微的体验瑕疵。')}</p>
      <p>{uiText('因此，现阶段我希望能将重心从“堆叠新功能”转向“打磨现有体验与补齐细节短板”，诚挚邀请大家结合日常使用感受，为编辑器提供改进建议。无论问题大小，只要曾让你感到不便，都欢迎从以下维度提出：')}</p>
      <ol>{areas.map(([title,body])=><li key={title}><strong>{uiText(title)}</strong>{uiText(body)}</li>)}</ol>
      <details className="suggestions-template">
        <summary>{uiText('建议反馈格式')}</summary>
        <dl><dt>【{uiText('建议类型')}】</dt><dd>{suggestionTypes.map(([,label])=>uiText(label)).join(' / ')}</dd>
          {fields.map(([name,label,hint])=><React.Fragment key={name}><dt>【{uiText(label)}】</dt><dd>{uiText(hint)}</dd></React.Fragment>)}
        </dl>
      </details>
    </article>
    <section className="suggestions-list" aria-labelledby="suggestions-list-title">
      <header className="hub-row suggestions-list-header" ref={listHeader}>
        <h2 id="suggestions-list-title">{uiText('公开建议')}</h2>
        <button type="button" className="hub-icon" aria-label={uiText('刷新建议')} title={uiText('刷新建议')} onClick={list.reload}><Icon name="refresh"/></button>
        <button type="button" className="hub-primary" onClick={publish}><Icon name="plus"/>{uiText(account?.id?'提出建议':'登录后提建议')}</button>
      </header>
      {notice&&<p className="hub-message" role="status">{uiText(notice)}</p>}
      <Status error={loadError} pending={list.pending}/>
      {list.data.items.map(item=><article className="suggestions-item" key={item.id}>
        <header className="hub-row">
          <strong>{item.author}</strong>
          <span className="suggestions-kind">{uiText(suggestionTypes.find(([kind])=>kind===item.kind)?.[1]??'其他')}</span>
          <time dateTime={item.created}>{formatDate(item.created)}</time>
        </header>
        <dl>{fields.map(([name,label])=><React.Fragment key={name}><dt>{uiText(label)}</dt><dd>{item[name]}</dd></React.Fragment>)}</dl>
        {item.reply&&item.replyCount===undefined&&<div className="suggestions-reply">
          <div className="hub-row"><strong>{uiText('官方回复')}</strong><span>{item.replyAuthor}</span>
            {item.repliedAt&&<time dateTime={item.repliedAt}>{formatDate(item.repliedAt)}</time>}</div>
          <p>{item.reply}</p>
        </div>}
        {item.replyCount!==undefined&&<SuggestionReplies request={request} account={account} signIn={signIn} item={item} changed={list.reload}/>}
        {account?.admin&&(item.replyCount===undefined||item.reply)&&<button type="button" className="hub-button suggestions-reply-button" onClick={()=>{setNotice('');setCompose(item);}}>
          <Icon name="comment"/>{uiText(item.reply?'编辑官方回复':'回复')}
        </button>}
      </article>)}
      {!list.data.items.length&&!list.pending&&!list.error&&<p className="hub-muted">{uiText(page?'这一页没有建议。':'还没有公开建议。')}</p>}
      {(page>0||list.data.next!==null)&&<HubPagination page={page} lastAllowed={250} more={list.data.next!==null}
        onPage={next=>{setPage(next);listHeader.current?.scrollIntoView({block:'start'});}}/>}
    </section>
    {compose&&<SuggestionForm request={request} target={compose==='new'?null:compose} close={()=>setCompose(null)} saved={()=>{
      if(compose==='new')setPage(0);
      setNotice(compose==='new'?'建议已公开发布。':'回复已公开发布。');
      setCompose(null);
      list.reload();
    }}/>}
  </div>;
}
