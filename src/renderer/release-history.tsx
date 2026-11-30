import React,{useEffect,useRef,useState} from 'react';
import Markdown from 'markdown-to-jsx/react';
import snapshot from '../release-history-snapshot.json';
import {releaseHistoryLink,releasePage,type ReleaseHistoryEntry} from '../release-history';
import {HubModal} from './hub-modal';
import {Icon} from './studio-ui';
import {uiText,useEditorLanguage} from './language';
import {readPref,writePref} from './local-preferences';
import './release-history.css';

const preference='githubReleaseHistory';
function cachedReleases(){
  const cached=readPref<ReleaseHistoryEntry[] | null>(preference,null);
  const releaseByVersion=new Map(snapshot.map(entry=>[entry.version,entry]));
  if(Array.isArray(cached))for(const entry of cached){
    if(entry&&typeof entry.version==='string'&&typeof entry.title==='string'&&typeof entry.notes==='string'&&
      typeof entry.prerelease==='boolean'&&typeof entry.publishedAt==='string'&&Number.isFinite(Date.parse(entry.publishedAt))){
      releaseByVersion.set(entry.version,entry);
    }
  }
  return [...releaseByVersion.values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
}

export function ReleaseHistoryDialog({close}:{close:()=>void}){
  const language=useEditorLanguage();
  const [entries,setEntries]=useState(cachedReleases);
  const [selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[offline,setOffline]=useState(false);
  const [linkError,setLinkError]=useState(false);
  const active=entries.find(item=>item.version===selected)??entries[0];
  const sequence=useRef(0),detail=useRef<HTMLElement>(null);

  async function refresh(force=false){
    const request=++sequence.current;
    setBusy(true);setOffline(false);
    try{
      const list=await window.editor.releaseHistory(force);
      if(request!==sequence.current)return;
      if(list.length){
        writePref(preference,list);
        setEntries(list);
      }
    }catch{if(request===sequence.current)setOffline(true);}
    finally{if(request===sequence.current)setBusy(false);}
  }
  useEffect(()=>{void refresh();return()=>{sequence.current++;};},[]);
  useEffect(()=>{if(detail.current)detail.current.scrollTop=0;setLinkError(false);},[active.version]);

  function releaseLink(value?:string,children?:React.ReactNode){
    const url=releaseHistoryLink(value,releasePage(active.version));
    if(!url)return <>{children}</>;
    return <a href={url} onClick={event=>{
      event.preventDefault();
      setLinkError(false);
      void window.editor.openReleaseLink(url).catch(()=>setLinkError(true));
    }}>{children}</a>;
  }
  const date=(value:string)=>new Intl.DateTimeFormat(language,{dateStyle:'medium'}).format(new Date(value));

  return <HubModal title={uiText('版本更新')} onClose={close} wide>
    <div className="release-history-toolbar">
      <span role="status">{uiText('{0} 个已发布版本',entries.length)}{offline&&' · '+uiText('无法连接 GitHub，正在显示本地版本记录。')}</span>
      <button type="button" className="hub-icon" disabled={busy} aria-label={uiText('刷新版本历史')}
        title={uiText('刷新版本历史')} onClick={()=>void refresh(true)}><Icon name="refresh"/></button>
    </div>
    <div className="release-history">
      <nav aria-label={uiText('版本历史')} className="release-history-list">
        {entries.map(entry=><button type="button" key={entry.version}
          aria-current={entry.version===active.version?'true':undefined} onClick={()=>setSelected(entry.version)}>
          <strong>{entry.version}</strong><small>{date(entry.publishedAt)}{entry.prerelease&&' · '+uiText('预览版')}</small>
        </button>)}
      </nav>
      <article className="release-history-detail" ref={detail} aria-label={active.version}>
        <h2>{active.title}</h2>
        <div className="release-history-meta"><time dateTime={active.publishedAt}>{date(active.publishedAt)}</time>
          {releaseLink(releasePage(active.version),uiText('在 GitHub 上查看'))}</div>
        {linkError&&<p role="alert">{uiText('无法打开 GitHub 链接。')}</p>}
        {active.notes.trim()?<Markdown options={{
          disableParsingRawHTML:true,
          disableFrontmatter:true,
          overrides:{
            a:({href,children}:{href?:string;children?:React.ReactNode})=>releaseLink(href,children),
            img:({src,alt}:{src?:string;alt?:string})=>releaseLink(src,alt||uiText('查看图片')),
          },
        }}>{active.notes}</Markdown>:<p>{uiText('这个版本没有发布说明。')}</p>}
      </article>
    </div>
  </HubModal>;
}
