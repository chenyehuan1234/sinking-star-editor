import {uiText, uiMessage, useEditorLanguage} from './language';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {HomeDirectory,HomePlaySource,HomeProject,HomeShareSource,HomeSolutionSource,LibraryAddResult,LibraryItemRef,ThumbnailSource,DownloadedLevel} from '../home-types';
import type {AiLevelIssue} from '../ai-level';
import type {ShareDraft,SharedWork} from '../share-types';
import type {PreparationProgress as PlayProgress} from '../shared';
import {matchDirectory,searchKey} from '../level-catalog';
import {CommunityPanel,warmCommunityCatalog} from './community-panel';
import {GroupedLevels} from './grouped-levels';
import {LibraryGroupDialog,LibraryGroupSection,useLibraryGroups,type LibraryGroupRequest} from './library-groups';
import {HubSidebar} from './hub-sidebar';
import {HubActionMenu,HubGridCard,HubViewControl,useHubColumns} from './hub-view';
import {HubModal} from './hub-modal';
import {ReleaseHistoryDialog} from './release-history';
import {WorkspaceSettings} from './setup';
import {AiLevelImport} from './ai-level-import';
import {PreparationProgress} from './preparation-progress';
import {ProjectCover} from './project-cover';
import {LiveLevelPreview} from './live-level-preview';
import {communityImage} from './community-images';
import {ShareSourcePicker} from './share-source-picker';
import {renderCompactThumbnail,renderScenePreview,withDeadline} from './scene-preview';
import {Icon} from './studio-ui';
import {homeOverview} from '../home-overview';
import {WorkshopIsland} from './workshop-island';
import './workbench-home.css';
import './desktop-home.css';

type CommunityPage='community'|'published'|'suggestions';
type Page='local'|'library'|CommunityPage;
type ManageItem={scope:'project'|'library';key:string;name:string;operation:'rename'|'remove';missing?:boolean};
type NamedLibraryItem=LibraryItemRef&{name:string};
const libraryKey=(item:LibraryItemRef)=>item.kind+':'+item.key;
const libraryItemRef=(item:HomeProject|DownloadedLevel):NamedLibraryItem=>({kind:'manifest' in item?'library':'project',key:item.key,name:item.name});
const pages=[['local','folder','我的工程'],['library','cube','关卡库'],['community','world','关卡社区'],['published','export','我的发布'],['suggestions','comment','社区建议']] as const;

function HomeImportMenu({library=false,disabled,onFile,onAi,onZip}:{library?:boolean;disabled:boolean;onFile:()=>void;onAi:()=>void;onZip?:()=>void}){
  const [open,setOpen]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  function choose(action:()=>void){setOpen(false);trigger.current?.focus();action();}
  return <div className="hub-menu" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}
    onKeyDown={event=>{if(event.key==='Escape'&&open){event.stopPropagation();setOpen(false);trigger.current?.focus();}}}>
    <button type="button" ref={trigger} className={library?'hub-primary':'hub-button'} disabled={disabled}
      aria-expanded={open} onClick={()=>setOpen(value=>!value)}><Icon name="import"/>{uiText('导入')}<Icon name="down" size={13}/></button>
    {open&&<div className="hub-popover">
      <button type="button" onClick={()=>choose(onFile)}><Icon name="folder"/>{uiText(library?'从文件添加':'从文件导入')}</button>
      <button type="button" onClick={()=>choose(onAi)}><Icon name="template"/>{uiText('AI 导入')}</button>
      {onZip&&<button type="button" onClick={()=>choose(onZip)}><Icon name="folder"/>{uiText('AI 压缩包')}</button>}
    </div>}
  </div>;
}

export function ProjectHome({active,onAction}:{active:boolean;onAction:(command:'new'|'new-level'|'open'|'native')=>void}){
 const language=useEditorLanguage();
  const api=window.workbenchHome!;
  const [columns,setColumns]=useHubColumns('local');
  const [libraryColumns,setLibraryColumns]=useHubColumns('library');
  const [{page,communityPage},navigate]=useState<{page:Page;communityPage:CommunityPage|null}>({page:'local',communityPage:null});
  const [entries,setEntries]=useState<HomeProject[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [directories,setDirectories]=useState<Record<string,HomeDirectory>>({}),[downloads,setDownloads]=useState<DownloadedLevel[]>([]);
  const [opened,setOpened]=useState<string[]>([]),[searchOpened,setSearchOpened]=useState<Record<string,boolean>>({});
  const [groups,setGroups]=useState<Record<string,string[]>>({}),[query,setQuery]=useState(''),[downloadQuery,setDownloadQuery]=useState('');
  const [libraryFilter,setLibraryFilter]=useState<'local'|'community'>('local');
  const libraryGroups=useLibraryGroups(libraryFilter);
  const [groupRequest,setGroupRequest]=useState<LibraryGroupRequest|null>(null);
  const [collapsedLibraryGroups,setCollapsedLibraryGroups]=useState<string[]>([]);
  const [preview,setPreview]=useState<{key:string;level:string;title:string;source:ThumbnailSource}|null>(null);
  const [solution,setSolution]=useState<{source:HomeSolutionSource;title:string}|null>(null);
  const [playStatus,setPlayStatus]=useState(''),[playError,setPlayError]=useState(false),[playProgress,setPlayProgress]=useState<PlayProgress|null>(null);
  const [playBusy,setPlayBusy]=useState(false),launching=useRef(false);
  const [picking,setPicking]=useState<{key:string;ids:string[]}|null>(null);
  const [collected,setCollected]=useState<{key:string;result:LibraryAddResult}|null>(null);
  const moreTrigger=useRef<HTMLButtonElement>(null),searchInput=useRef<HTMLInputElement>(null);
  const [menu,setMenu]=useState(false),[draft,setDraft]=useState<ShareDraft|null>(null);
  const [workspaceSettings,setWorkspaceSettings]=useState(false);
  const [indexWarning,setIndexWarning]=useState('');
  const [releaseHistoryOpen,setReleaseHistoryOpen]=useState(false);
  const [aiImport,setAiImport]=useState(false);
  const [zipBusy,setZipBusy]=useState(false),zipWorking=useRef(false),[zipIssues,setZipIssues]=useState<AiLevelIssue[]>([]);
  const [bulk,setBulk]=useState<Map<string,NamedLibraryItem>|null>(null);
  const [confirmRemove,setConfirmRemove]=useState<NamedLibraryItem[]|null>(null);
  const [removeReport,setRemoveReport]=useState<{count:number;failures:(NamedLibraryItem&{reason:string})[]}|null>(null);
  const [choosingShare,setChoosingShare]=useState<{update?:SharedWork}|null>(null);
  const [submittingShare,setSubmittingShare]=useState(false);
  const [communityOnline,setCommunityOnline]=useState<boolean|null>(null);
  const [selected,setSelected]=useState<HomeProject|null>(null),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
  const [manage,setManage]=useState<ManageItem|null>(null),[newName,setNewName]=useState(''),[manageError,setManageError]=useState('');
  const scroller=useRef<HTMLDivElement>(null),previousScroll=useRef<number|null>(null),generation=useRef(0);
  const communityPageOpen=page===communityPage;
  function setPage(next:Page){
    setPreview(null);setSolution(null);
    if(next!=='library'){setBulk(null);setConfirmRemove(null);setRemoveReport(null);setGroupRequest(null);}
    if(next==='suggestions'&&scroller.current)scroller.current.scrollTop=0;
    navigate(old=>({page:next,communityPage:next==='local'||next==='library'?old.communityPage:next}));
  }
  function aiImported(items:DownloadedLevel[],partial:boolean){
    const keys=new Set(items.map(item=>item.key));
    setDownloads(old=>[...items,...old.filter(row=>!keys.has(row.key))]);
    if(partial)return;
    setLibraryFilter('local');setDownloadQuery('');setAiImport(false);setPage('library');
  }
  async function load(){
    const ticket=++generation.current;
    setLoading(true);
    try{
      const result=await api.catalog();
      if(ticket===generation.current){setEntries(result.projects);setDirectories(result.directories);setIndexWarning(result.indexWarning??'');setRevision(n=>n+1);}
    }catch(e){if(ticket===generation.current)setError(String(e));}
    finally{if(ticket===generation.current)setLoading(false);}
  }
  useEffect(()=>{
    if(active&&(page==='local'||page==='library'))void load();
    if(active&&page==='library')void api.downloads().then(setDownloads).catch(e=>setError(String(e)));
  },[active,page]);
  useEffect(()=>warmCommunityCatalog(api),[api]);
  useEffect(()=>{setBulk(null);setConfirmRemove(null);setRemoveReport(null);setGroupRequest(null);},[libraryFilter]);
  useEffect(()=>setCollapsedLibraryGroups([]),[libraryFilter,downloadQuery]);
  useEffect(()=>api.onShareDraft(()=>{void api.shareDraft().then(value=>{setDraft(value);if(value)setPage('community');}).catch(e=>setError(String(e)));}),[api]);
  useEffect(()=>api.onLibraryPlayProgress((message,progress)=>{setPlayStatus(message);setPlayProgress(progress??null);}),[api]);
  useEffect(()=>{
    if(!playStatus||playBusy||playError)return;
    const timer=window.setTimeout(()=>setPlayStatus(''),7000);
    return ()=>window.clearTimeout(timer);
  },[playStatus,playBusy,playError]);
  useLayoutEffect(()=>{
    if(!query.trim()&&page==='local'&&previousScroll.current!==null&&scroller.current){
      scroller.current.scrollTop=previousScroll.current;previousScroll.current=null;
    }
  },[query,page]);
  function changeQuery(value:string){
    if(!query.trim()&&value.trim()&&scroller.current){
      previousScroll.current=scroller.current.scrollTop;
      scroller.current.scrollTop=0;
    }
    setSearchOpened({});setQuery(value);
  }
  async function action(cmd:()=>Promise<void>){
    if(busy)return;setBusy(true);setError('');
    try{await cmd();}catch(e){setError(String(e).replace(/^Error: Error invoking remote method '[^']+': Error: /,''));}finally{setBusy(false);}
  }
  async function importZip(){
    if(zipWorking.current)return;
    zipWorking.current=true;setZipBusy(true);setZipIssues([]);setError('');
    try{
      const result=await api.importAiZip();
      if(!result)return;
      if('issues' in result){setZipIssues(result.issues);return;}
      await load();
      setSelected(result.project);
    }catch(error){setError(String(error).replace(/^Error: Error invoking remote method '[^']+': Error: /,''));}
    finally{zipWorking.current=false;setZipBusy(false);}
  }
  function selectLibraryItems(items:NamedLibraryItem[],checked:boolean){
    setBulk(current=>{
      if(!current)return current;
      const next=new Map(current);
      for(const item of items){const key=libraryKey(item);if(checked)next.set(key,item);else next.delete(key);}
      return next;
    });
  }
  async function deleteLibraryItems(){
    if(!confirmRemove||busy)return;
    const items=confirmRemove;
    await action(async()=>{
      const result=await api.removeLevelItems(items.map(({kind,key})=>({kind,key})));
      selectLibraryItems(result.removed.map(item=>({...item,name:''})),false);
      if(result.removed.length)libraryGroups.forget(result.removed.map(libraryKey));
      setRemoveReport({count:result.removed.length,failures:result.failed.map(item=>({...item,name:items.find(source=>libraryKey(source)===libraryKey(item))?.name??item.key}))});
      setConfirmRemove(null);
      await Promise.all([load(),api.downloads().then(setDownloads)]);
    });
  }
  function expand(entry:HomeProject,value:boolean){
    if(query.trim())setSearchOpened(old=>({...old,[entry.key]:value}));
    else setOpened(old=>value?[...new Set([...old,entry.key])]:old.filter(key=>key!==entry.key));
    if(value&&entry.directoryPending)void api.levels(entry.key).then(levels=>setDirectories(old=>({...old,[entry.key]:{groups:[],levels}}))).catch(e=>setError(String(e)));
  }
  function pickLevel(key:string,id:string,checked:boolean){
    setPicking(old=>old?.key===key?{key,ids:checked?[...old.ids,id]:old.ids.filter(value=>value!==id)}:old);
  }
  async function collectLevels(key:string,ids:string[]){
    await action(async()=>{
      const result=await api.libraryAddLevels(key,ids);
      setCollected({key,result});
      setPicking(result.failed.length?{key,ids:result.failed.map(item=>item.id)}:null);
    });
  }
  async function launchPlay(run:()=>Promise<string>){
    if(launching.current)return;
    launching.current=true;setPlayBusy(true);setPlayError(false);setPlayStatus('正在检查试玩内容…');
    try{setPlayStatus(await run());}
    catch(error){setPlayError(true);setPlayStatus(String(error).replace(/^Error: Error invoking remote method '[^']+': Error: /,''));}
    finally{launching.current=false;setPlayBusy(false);setPlayProgress(null);}
  }
  const playFromLibrary=(key:string)=>void launchPlay(()=>api.libraryPlay(key));
  const temporaryPlay=(source:HomePlaySource)=>void launchPlay(()=>api.temporaryPlay(source));
  const playback=playStatus&&<><p className={'hub-message'+(playError?' hub-error':'')} role={playError?'alert':'status'}>{uiMessage(playStatus)}</p>
    <PreparationProgress progress={playProgress}/></>;
  function projectPlayButton(key:string,title:string,level?:string){
    return <button className="hub-icon" type="button" title={uiText("临时试玩")} aria-label={uiText("临时试玩 {0}", title)} disabled={playBusy}
      onClick={()=>temporaryPlay({kind:'project',key,level})}><Icon name="play"/></button>;
  }
  async function generateSharePreview(id:string,compact:boolean,draftId:string){
    const data=await withDeadline(api.sharePreview(id,draftId),22000,'读取场景超时');
    return compact?renderCompactThumbnail(data):communityImage((await renderScenePreview(data,null,()=>true,true)).image);
  }
  async function prepareShare(source:HomeShareSource,updateId?:string){
    if(submittingShare)throw Error('已有作品正在提交，请稍后再发另一件作品。');
    const value=await api.prepareShareFrom(source,updateId);
    setDraft(value);setChoosingShare(null);
    if(page!=='published')setPage('community');
  }
  async function chooseShare(update?:SharedWork){
    if(!update){setChoosingShare({});return;}
    const value=await api.preparePublishedUpdate(update.id);
    if(value)setDraft(value);
    else setChoosingShare({update});
  }
  function publishButton(source:HomeShareSource,name:string){
    return <button type="button" className="hub-icon hub-publish" title={uiText("发布")} aria-label={uiText("发布 {0}", name)} disabled={busy||submittingShare} onClick={()=>void action(()=>prepareShare(source))}><Icon name="export"/></button>;
  }
  function manageItem(scope:ManageItem['scope'],item:HomeProject|DownloadedLevel,operation:ManageItem['operation']){
    setManage({scope,key:item.key,name:item.name,operation,missing:'missing' in item&&item.missing});
    setNewName(item.name);setManageError('');
  }
  function managementButtons(scope:ManageItem['scope'],item:HomeProject|DownloadedLevel){
    return <>
      {!('missing' in item&&item.missing)&&<button type="button" className="hub-icon" aria-label={uiText("重命名 {0}", item.name)} title={uiText("重命名")} disabled={busy} onClick={()=>manageItem(scope,item,'rename')}><Icon name="rename"/></button>}
      <button type="button" className="hub-icon hub-remove" aria-label={uiText("删除 {0}", item.name)} title={uiText("删除")} disabled={busy} onClick={()=>manageItem(scope,item,'remove')}><Icon name="trash"/></button>
    </>;
  }
  async function submitManagement(){
    if(!manage||busy)return;
    const {scope,key,operation}=manage;
    setBusy(true);setManageError('');setError('');
    try{
      if(scope==='project'){
        if(operation==='rename')await api.renameProject(key,newName);
        else{
          await api.removeProject(key);setSelected(item=>item?.key===key?null:item);
          if(page==='library')libraryGroups.forget([libraryKey({kind:'project',key})]);
        }
        await load();
      }else{
        if(operation==='rename')await api.renameLibraryItem(key,newName);
        else{await api.removeLibraryItem(key);libraryGroups.forget([libraryKey({kind:'library',key})]);}
        setDownloads(await api.downloads());
      }
      setManage(null);
    }catch(error){setManageError(String(error).replace(/^Error: Error invoking remote method '[^']+': Error: /,''));}
    finally{setBusy(false);}
  }
  function previewButton(key:string,level:string,title:string,source:ThumbnailSource){
    const label=level==='world'?'大地图 3D 预览':'3D 预览';
    const accessible=level==='world'?uiText("{0} · {1}",uiText(label),title):uiText("3D 预览 {0}",title);
    return <button className="hub-icon" type="button" title={uiText(label)} aria-label={accessible} aria-haspopup="dialog" onClick={()=>setPreview({key,level,title,source})}><Icon name="cube"/></button>;
  }
  function solutionActions(source:HomeShareSource,title:string,canRecord=true){
    return <>
      {canRecord&&<button type="button" disabled={playBusy} onClick={()=>void launchPlay(()=>api.recordSolution(source))}><Icon name="record"/>{uiText('录制解法')}</button>}
      <button type="button" disabled={playBusy} onClick={()=>void launchPlay(()=>api.launchSolution(source))}><Icon name="solution"/>{uiText('观看解法')}</button>
      <button type="button" aria-haspopup="dialog" onClick={()=>setSolution({source,title})}><Icon name="cube"/>{uiText('在编辑器预览解法')}</button>
    </>;
  }
  const {latest,projects,standalone}=useMemo(()=>homeOverview(entries),[entries]);
  const searching=Boolean(query.trim());
  function clearSearch(){changeQuery('');searchInput.current?.focus();}
  function showMyLevels(){setLibraryFilter('local');setDownloadQuery('');setPage('library');}
  function addDirectory(){void action(async()=>{if(await api.addDirectory())await load();});}
  const filtered=useMemo(()=>entries.filter(entry=>!entry.singleLevel).map(entry=>({entry,match:matchDirectory(directories[entry.key]?.levels??[],directories[entry.key]?.groups,query,[entry.name])})).filter(({match})=>match.rootMatch||match.count),[entries,directories,query]);
  const {folders,membership}=libraryGroups.value;
  const folderNames=new Map(folders.map(folder=>[folder.id,folder.name]));
  const localLevels=libraryFilter==='local'?entries.filter(entry=>entry.singleLevel&&!entry.missing):[];
  const libraryTerm=searchKey(downloadQuery);
  const visibleLibraryItems=[...localLevels,...downloads.filter(item=>(item.origin??'community')===libraryFilter)].filter(item=>{
    if(!libraryTerm)return true;
    const group=folderNames.get(membership[libraryKey(libraryItemRef(item))])??'';
    const metadata='manifest' in item?[item.author,item.version,...item.manifest.levels.map(level=>level.title)]:[];
    return searchKey([item.name,group,...metadata].join(' ')).includes(libraryTerm);
  });
  const itemsByFolder=new Map<string,(HomeProject|DownloadedLevel)[]>();
  for(const item of visibleLibraryItems){
    const group=membership[libraryKey(libraryItemRef(item))],id=folderNames.has(group)?group:'';
    const items=itemsByFolder.get(id)??[];
    items.push(item);itemsByFolder.set(id,items);
  }
  const ungroupedItems=itemsByFolder.get('')??[];
  const libraryLayout=libraryColumns?'hub-grid hub-cols-'+libraryColumns:'hub-group-items';
  function shiftLibraryGroup(id:string,step:number){
    libraryGroups.update(state=>{
      const index=state.folders.findIndex(folder=>folder.id===id),target=index+step;
      if(index<0||target<0||target>=state.folders.length)return state;
      const folders=[...state.folders];
      [folders[index],folders[target]]=[folders[target],folders[index]];
      return {...state,folders};
    });
  }
  function toggleLibraryGroup(id:string){
    setCollapsedLibraryGroups(old=>old.includes(id)?old.filter(key=>key!==id):[...old,id]);
  }
  function revealButton(key:string,source:ThumbnailSource,name:string,path?:string){
    return <button type="button" className="hub-icon" title={path??uiText('在文件夹中显示')} data-action-label={uiText('在文件夹中显示')} aria-label={uiText('在文件夹中显示 {0}',name)} onClick={()=>void action(()=>api.revealItem(key,source))}><Icon name="folder"/></button>;
  }
  function libraryCard(item:HomeProject|DownloadedLevel){
    const downloaded='manifest' in item;
    const kind=downloaded?'library':'project',level=downloaded?'primary':item.cover;
    const source:HomeShareSource={kind,key:item.key};
    const cover=<ProjectCover id={item.key} level={level} revision={(downloaded?Date.parse(item.at):item.modified)+revision} source={kind} alt={item.name}/>;
    const meta=downloaded?<>{item.origin==='local'?'Build '+item.version:uiText('{0} · 版本 {1}',item.author,item.version)} · {item.manifest.levels.length}{uiText(' 关')}</>
      :new Date(item.modified).toLocaleDateString(language);
    if(bulk){
      const ref=libraryItemRef(item),checked=bulk.has(libraryKey(ref));
      return <article key={libraryKey(ref)} className={(libraryColumns?'hub-grid-card':'hub-download-row hub-card')+' hub-bulk-card'} data-checked={checked}>
        {cover}<label className="hub-level-pick"><input type="checkbox" disabled={busy} checked={checked}
          onChange={event=>selectLibraryItems([ref],event.target.checked)}/><span>{item.name} <small>{meta}</small></span></label>
      </article>;
    }
    const edit=()=>void action(()=>downloaded?api.openLibraryItem(item.key):api.open(item.key));
    const editLabel=downloaded&&item.manifest.scope!=='level'?'编辑副本':'编辑单关';
    const editButton=<button type="button" className="hub-icon" title={uiText(editLabel)} aria-label={`${uiText(editLabel)} ${item.name}`} disabled={busy} onClick={edit}><Icon name="template"/></button>;
    const playButton=downloaded?<button type="button" className="hub-icon" title={uiText('试玩')} aria-label={uiText('试玩 {0}',item.name)} disabled={busy||playBusy} onClick={()=>playFromLibrary(item.key)}><Icon name="play"/></button>
      :projectPlayButton(item.key,item.name,item.cover);
    const actions=<>
      {previewButton(item.key,level,item.name,kind)}
      {(!downloaded||item.manifest.scope==='level')&&solutionActions(source,item.name,!downloaded||item.origin==='local')}
      {(!downloaded||item.manifest.scope==='level')&&publishButton(source,item.name)}
      {downloaded&&<button type="button" className="hub-icon" title={uiText('另存分享包')} aria-label={uiText('另存分享包')} disabled={busy} onClick={()=>void action(async()=>{await api.downloadSave(item.key);})}><Icon name="save"/></button>}
      {revealButton(item.key,kind,item.name,downloaded?undefined:item.path)}
      <button type="button" disabled={busy} onClick={()=>setGroupRequest({kind:'move',keys:[libraryKey(libraryItemRef(item))]})}><Icon name="folder"/>{uiText('移至分组')}</button>
      {managementButtons(kind,item)}
    </>;
    const stages=downloaded&&item.manifest.levels.length>1&&<details className="hub-library-levels"><summary>{uiText('展开 ')}{item.manifest.levels.length}{uiText(' 关')}</summary>
      <ul>{item.manifest.levels.map(stage=><li key={stage.id}><span>{stage.title}</span><HubActionMenu title={stage.title}>
        {previewButton(item.key,stage.id,stage.title,kind)}
        {solutionActions({...source,level:stage.id},stage.title,item.origin==='local')}
        {!stage.requires?.length&&publishButton({...source,level:stage.id},stage.title)}
      </HubActionMenu></li>)}</ul></details>;
    return libraryColumns?<HubGridCard key={item.key} title={item.name} cover={cover} metadata={meta} onOpen={edit}
      actions={<>{playButton}{editButton}{actions}</>}>{stages}</HubGridCard>:
      <article key={item.key} className="hub-download-row hub-card">
        <div className="hub-library-intro">{cover}<div><strong>{item.name}</strong><small>{meta}</small></div></div>
        <div className="hub-actions">{playButton}{editButton}<HubActionMenu title={item.name}>{actions}</HubActionMenu></div>
        {stages}
      </article>;
  }
  return <div className="hub-shell hub-desktop" hidden={!active} ref={scroller}>
    <HubSidebar label={uiText("工作台导航")} onReportIssue={()=>void action(()=>api.feedback('bug'))} onReleaseHistory={()=>setReleaseHistoryOpen(true)} onWorkspaceSettings={()=>setWorkspaceSettings(true)}>
      {pages.map(([id,icon,label])=><button key={id} aria-current={page===id?'page':undefined} onClick={()=>{setError('');setPage(id);}}><Icon name={icon}/>{uiText(label)}</button>)}
      {submittingShare&&!communityPageOpen&&<small className="hub-nav-note" role="status">{uiText("社区正在处理发布草稿…")}</small>}
      {communityOnline===false&&!communityPageOpen&&<small className="hub-community-offline" role="status">{uiText("社区连接失败，可以连接 VPN 后刷新。")}</small>}
    </HubSidebar>
    {active&&releaseHistoryOpen&&<ReleaseHistoryDialog close={()=>setReleaseHistoryOpen(false)}/>}
    {active&&workspaceSettings&&<HubModal title={uiText('工作区设置')} onClose={()=>setWorkspaceSettings(false)}><WorkspaceSettings/></HubModal>}
    {active&&!communityPageOpen&&preview&&<LiveLevelPreview title={preview.title}
      load={async()=>(await api.preview(preview.key,preview.level,preview.source))?.level??null}
      close={()=>setPreview(null)}
      fallback={(preview.source==='project'||preview.level==='primary')&&<ProjectCover id={preview.key} level={preview.level} revision={revision} source={preview.source} alt={preview.title} sceneOnly/>}/>}
    {active&&solution&&<LiveLevelPreview title={uiText('观看解法 · {0}',solution.title)} loadReplay={()=>api.watchSolution(solution.source)} close={()=>setSolution(null)}/>}
    {communityPage&&<CommunityPanel bridge={api} visible={active&&communityPageOpen} mine={communityPage==='published'}
      suggestions={communityPage==='suggestions'} onLeaveSuggestions={()=>setPage('community')} draft={draft} generatePreview={generateSharePreview}
      renderLive={({id,...props})=><LiveLevelPreview key={id} {...props}/>} playBusy={playBusy} playback={playback} renderGroupThumbnail={renderCompactThumbnail}
      onTemporaryPlay={(id,level)=>temporaryPlay({kind:'community',id,level})}
      onWatchSolution={(item,level)=>setSolution({source:{kind:'community',id:item.id,level,content:item.manifest.sha256},title:item.manifest.levels.find(row=>row.id===level)?.title??item.title})}
      onChooseSource={chooseShare} onPublishBusy={setSubmittingShare} connectionOffline={communityOnline===false} onConnectionChange={setCommunityOnline}
      onDraftClear={id=>{setDraft(old=>old?.id===id?null:old);void api.shareClear(id);}} onImported={item=>{setSelected(item);if(page==='local')void load();}}
      onDownloaded={()=>void api.downloads().then(setDownloads).catch(e=>setError(String(e)))} onProjects={()=>setPage('local')} onDownloads={()=>{setLibraryFilter('community');setPage('library');}}/>}
    {communityPageOpen?null:page==='library'?<section className="hub-main" aria-labelledby="level-library-title">
      <header className="hub-header"><div><h1 id="level-library-title">{uiText("关卡库")}</h1><p>{uiText("这里保存可反复导入工程的单关和关卡组。")}</p></div><div className="hub-actions">
        <button className="hub-button" onClick={()=>void action(()=>api.openLevelFile())}><Icon name="folder"/>{uiText("打开单关")}</button>
        <HomeImportMenu library disabled={busy} onAi={()=>setAiImport(true)} onFile={()=>void action(async()=>{if(await api.libraryAddFile()){setDownloads(await api.downloads());setLibraryFilter('local');}})}/>
      </div></header>
      {error&&<p className="hub-message hub-error" role="alert">{uiMessage(error)}</p>}
      {indexWarning&&<p className="hub-message hub-error" role="alert">{uiMessage(indexWarning)}</p>}
      {playback}
      <div className="hub-library-toolbar">
        <label className="hub-search"><Icon name="search"/><input value={downloadQuery} onChange={e=>setDownloadQuery(e.target.value)} aria-label={uiText('搜索关卡库')} placeholder={uiText('搜索关卡、分组或作者')}/></label>
        <div className="hub-catalog-rail">
          <div className="hub-segment hub-tabline" aria-label={uiText('关卡来源')}>{([['local','我的关卡'],['community','已下载']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={libraryFilter===id} onClick={()=>setLibraryFilter(id)}>{uiText(label)}</button>)}</div>
          <div className="hub-rail-tools">
            <HubViewControl columns={libraryColumns} onChange={setLibraryColumns}/>
            <button type="button" className="hub-rail-button" aria-pressed={bulk!==null} disabled={busy} onClick={()=>setBulk(current=>current?null:new Map())}><Icon name="select" size={15}/>{uiText(bulk?'退出多选':'多选')}</button>
            <button type="button" className="hub-rail-button" disabled={busy} onClick={()=>setGroupRequest({kind:'create'})}><Icon name="plus" size={16}/>{uiText('新建关卡分组')}</button>
          </div>
        </div>
      </div>
      {bulk&&<div className="hub-filters hub-bulk-tools"><span role="status">{uiText('已选择 {0} 项',bulk.size)}</span><button type="button" className="hub-button" disabled={busy||!visibleLibraryItems.length} onClick={()=>selectLibraryItems(visibleLibraryItems.map(libraryItemRef),true)}>{uiText('全选当前结果')}</button><button type="button" className="hub-button" disabled={busy||!bulk.size} onClick={()=>setBulk(new Map())}>{uiText('清空选择')}</button><button type="button" className="hub-button" disabled={busy||!bulk.size} onClick={()=>setGroupRequest({kind:'move',keys:[...bulk.keys()]})}><Icon name="folder"/>{uiText('移至分组')}</button><button type="button" className="hub-button hub-remove" disabled={busy||!bulk.size} onClick={()=>{setError('');setConfirmRemove([...bulk.values()]);}}><Icon name="trash"/>{uiText('删除选中关卡')}</button></div>}
      {removeReport&&<div className="hub-message" role="status"><span>{uiText('已删除 {0} 项',removeReport.count)}</span>{removeReport.failures.length>0&&<><ul className="hub-bulk-names">{removeReport.failures.map(item=><li key={libraryKey(item)}>{item.name} · {uiMessage(item.reason)}</li>)}</ul><button type="button" className="hub-button" disabled={busy} onClick={()=>{setError('');setConfirmRemove(removeReport.failures);}}>{uiText('重试失败项')}</button></>}</div>}
      {loading&&libraryFilter==='local'&&!localLevels.length&&<p className="hub-message" role="status">{uiText('正在读取关卡目录…')}</p>}
      {folders.length>0?<div className="hub-library-folders">
        {folders.map((folder,index)=>{
          const items=itemsByFolder.get(folder.id)??[];
          return libraryTerm&&!items.length&&!searchKey(folder.name).includes(libraryTerm)?null:
            <LibraryGroupSection key={folder.id} folder={folder} count={items.length}
              open={!collapsedLibraryGroups.includes(folder.id)} onToggle={()=>toggleLibraryGroup(folder.id)} actions={<>
                <button type="button" onClick={()=>setGroupRequest({kind:'rename',folder})}><Icon name="rename"/>{uiText('重命名分组')}</button>
                <button type="button" className="hub-menu-up" disabled={index===0} onClick={()=>shiftLibraryGroup(folder.id,-1)}><Icon name="down"/>{uiText('上移分组')}</button>
                <button type="button" disabled={index===folders.length-1} onClick={()=>shiftLibraryGroup(folder.id,1)}><Icon name="down"/>{uiText('下移分组')}</button>
                <button type="button" onClick={()=>setGroupRequest({kind:'remove',folder})}><Icon name="trash"/>{uiText('移除分组')}</button>
              </>}>
              {items.length?<div className={libraryLayout}>{items.map(libraryCard)}</div>
                :<p className="hub-folder-empty">{uiText('此分组还没有关卡')}</p>}
            </LibraryGroupSection>;
        })}
        {ungroupedItems.length>0&&<LibraryGroupSection count={ungroupedItems.length}
          open={!collapsedLibraryGroups.includes('')} onToggle={()=>toggleLibraryGroup('')}>
          <div className={libraryLayout}>{ungroupedItems.map(libraryCard)}</div>
        </LibraryGroupSection>}
      </div>:<div className={libraryLayout}>{visibleLibraryItems.map(libraryCard)}</div>}
      {!visibleLibraryItems.length&&!(loading&&libraryFilter==='local')&&(!folders.length||Boolean(libraryTerm)&&!folders.some(folder=>searchKey(folder.name).includes(libraryTerm)))&&
        <div className="hub-empty"><Icon name="cube" size={30}/><h2>{downloadQuery?uiText('找不到匹配的关卡'):uiText('这里还没有关卡')}</h2></div>}
    </section>
    :<section className="hub-main hub-local-projects" aria-labelledby="my-projects-title">
      <header className="hub-header"><h1 id="my-projects-title">{uiText("我的工程")}</h1><div className="hub-actions">
        <button className="hub-button" onClick={()=>onAction('open')}><Icon name="folder"/>{uiText("打开")}</button>
        <HomeImportMenu disabled={busy||zipBusy} onAi={()=>setAiImport(true)} onZip={()=>void importZip()} onFile={()=>void action(async()=>{const item=await api.importFile();if(item){await load();if(item.singleLevel){setLibraryFilter('local');setPage('library');}else setSelected(item);}})}/>
        <button className="hub-button" onClick={()=>onAction('new-level')}><Icon name="plus"/>{uiText("新建单关")}</button>
        <button className="hub-primary" onClick={()=>onAction('new')}><Icon name="plus"/>{uiText("新建工程")}</button>
        <div className="hub-menu" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setMenu(false);}}
          onKeyDown={event=>{if(menu&&event.key==='Escape'){event.stopPropagation();setMenu(false);moreTrigger.current?.focus();}}}>
          <button ref={moreTrigger} className="hub-icon" aria-label={uiText("更多工程操作")} title={uiText("更多工程操作")} aria-expanded={menu} onClick={()=>setMenu(v=>!v)}><Icon name="more"/></button>{menu&&<div className="hub-popover">
          <button disabled={busy} onClick={()=>{setMenu(false);addDirectory();}}><Icon name="folder"/>{uiText("添加工程目录")}</button>
          <button onClick={()=>{setMenu(false);onAction('native');}}><Icon name="world"/>{uiText("导入原版世界")}</button>
          <button onClick={()=>{setMenu(false);void load();}}><Icon name="refresh"/>{uiText("刷新工程列表")}</button>
        </div>}</div>
      </div></header>
      {error&&<p className="hub-message hub-error" role="alert">{uiMessage(error)}</p>}
      {indexWarning&&<p className="hub-message hub-error" role="alert">{uiMessage(indexWarning)}</p>}
      {playback}
      {zipBusy&&<p className="hub-message" role="status">{uiText('正在导入 AI 压缩包…')}</p>}
      {selected&&<div className="hub-card hub-row"><strong>{uiText("已导入 ")}{selected.name}</strong><button className="hub-button" onClick={()=>void action(()=>api.openImported(selected.key))}>{uiText("打开工程 ")}<Icon name="chevron"/></button><button className="hub-icon" aria-label={uiText("关闭导入提示")} onClick={()=>setSelected(null)}><Icon name="close"/></button></div>}
      {!searching&&(latest||(!loading&&!error&&!indexWarning&&!entries.length))&&
        <section className="workshop-feature" aria-labelledby="workshop-title">
          <WorkshopIsland/>
          <div className="workshop-copy">
            {latest?<><div className="workshop-kicker"><Icon name="clock"/>{uiText("最近修改")} · {new Date(latest.modified).toLocaleDateString(language)}</div>
              <h2 id="workshop-title" title={latest.name}><span>{latest.name}</span><small>{latest.singleLevel?uiText("单关"):uiText("工程")}</small></h2>
              <div className="hub-actions">
                <button type="button" className="hub-primary" disabled={busy} onClick={()=>void action(()=>api.open(latest.key))}>{uiText("继续编辑")}<Icon name="chevron"/></button>
                {latest.singleLevel&&<button type="button" className="workshop-link" onClick={showMyLevels}>{uiText("查看我的关卡")}</button>}
              </div>
            </>:<>
              <div className="workshop-kicker"><Icon name="cube"/>{uiText("关卡工作台")}</div>
              <h2 id="workshop-title">{uiText("从一个谜题开始")}</h2>
              <p>{uiText("用单关试验机关，或在工程里把关卡连成世界。")}</p>
              <button type="button" className="hub-primary" onClick={()=>onAction('new-level')}>{uiText("创建第一个单关")}<Icon name="chevron"/></button>
            </>}
          </div>
        </section>}
      <div className="hub-catalog-rail hub-local-rail">
        <h2 aria-live="polite">{searching?uiText("搜索结果"):uiText("本地工程")}<span>{searching?filtered.length:projects}</span></h2>
        <label className="hub-search"><Icon name="search"/><input ref={searchInput} aria-label={uiText("搜索工程、分组或关卡")} placeholder={uiText("搜索工程、分组或关卡")}
          value={query} onChange={e=>changeQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'&&!e.nativeEvent.isComposing)clearSearch();}}/></label>
        {query&&<button className="hub-icon" aria-label={uiText("清除搜索")} onClick={clearSearch}><Icon name="close"/></button>}
        <HubViewControl columns={columns} onChange={setColumns}/>
      </div>
      {loading&&!entries.length&&<p className="hub-message" role="status">{uiText("正在读取工程…")}</p>}
      {!loading&&!filtered.length&&(searching||(!error&&!indexWarning))&&<div className="hub-empty">
        <Icon name={searching?'search':'folder'}/>
        <div><h2>{searching?uiText("找不到匹配的工程或关卡"):uiText("这里还没有工程")}</h2>
          {!searching&&<p>{standalone?uiText("独立单关保存在「关卡库 → 我的关卡」。"):uiText("已有工程？添加所在目录即可在这里管理。")}</p>}
        </div>
        {searching?<button className="hub-button" onClick={clearSearch}>{uiText("显示全部工程")}</button>
          :<button className="hub-button" disabled={busy} onClick={addDirectory}><Icon name="plus"/>{uiText("添加工程目录")}</button>}
      </div>}
      <div className="hub-projects">{filtered.map(({entry,match})=>{
        const count=entry.directoryPending?directories[entry.key]?.levels.length||'…':entry.count;
        const modified=new Date(entry.modified).toLocaleDateString(language);
        const open=searching?searchOpened[entry.key]??(!match.rootMatch&&match.count>0):opened.includes(entry.key);
        const picked=picking?.key===entry.key?picking.ids:null;
        const result=collected?.key===entry.key?collected.result:null;
        return <article className="hub-project" key={entry.key} data-missing={entry.missing||undefined}>
          <div className="hub-project-row hub-project-with-cover">
            {entry.missing?<span className="hub-cover-grid hub-cover"><Icon name="warning" size={22}/></span>:<ProjectCover id={entry.key} level={entry.cover} revision={entry.modified+revision} alt={entry.name}/>}
            <button className="hub-row-toggle" aria-expanded={open} disabled={entry.missing} onClick={()=>expand(entry,!open)}>
              <span className="hub-project-text"><strong title={entry.name}>{entry.name}</strong>
                <small>{entry.missing?uiText("工程文件已移动或删除"):count===1?uiText("1 关 · {0}",modified):uiText("{0} 关 · {1}",count,modified)}
                  {searching&&!match.rootMatch&&uiText(" · {0} 个匹配",match.count)}</small>
              </span>
              {!entry.missing&&<Icon name={open?'down':'chevron'} size={16}/>}
            </button>
            <div className="hub-actions hub-project-actions">
              {!entry.missing&&previewButton(entry.key,entry.singleLevel?entry.cover:'world',entry.singleLevel?entry.name:uiText('{0} · 大地图',entry.name),'project')}
              {!entry.missing&&projectPlayButton(entry.key,entry.singleLevel?entry.name:uiText('{0} · 大地图',entry.name))}
              {!entry.missing&&<button className="hub-button workshop-open" title={uiText("打开工程")} aria-label={uiText("打开工程 ")+entry.name} disabled={busy} onClick={()=>void action(()=>api.open(entry.key))}>{uiText("打开")}<Icon name="chevron"/></button>}
              <HubActionMenu title={entry.name}>
                {!entry.missing&&publishButton({kind:'project',key:entry.key},entry.name)}
                {managementButtons('project',entry)}
              </HubActionMenu>
            </div>
          </div>
          {open&&<section className="hub-levels" aria-label={uiText("{0} 的分组和关卡", entry.name)}>
            {(picked||match.sections.length>0)&&<div className="hub-actions hub-collect">
              {picked?<><small>{uiText("已选 ")}{picked.length}{uiText(" 关 · 使用已保存版本")}</small>
                <button className="hub-primary" disabled={busy||!picked.length} onClick={()=>void collectLevels(entry.key,picked)}><Icon name="plus"/>{busy?uiText("正在加入…"):uiText("加入关卡库")}</button>
                <button className="hub-button" disabled={busy} onClick={()=>setPicking(null)}>{uiText("取消选关")}</button></>
                :<button className="hub-button" disabled={busy} onClick={()=>{setCollected(null);setPicking({key:entry.key,ids:[]});}}><Icon name="plus"/>{uiText("选关加入关卡库")}</button>}
            </div>}
            {result&&<div className="hub-message" role="status">
              <div className="hub-actions"><span>{result.saved>0?uiText("已收录 {0} 关", result.saved):uiText("本次没有关卡加入")}</span>
                {result.saved>0&&<button className="hub-button" onClick={showMyLevels}>{uiText("查看我的关卡")}</button>}</div>
              {result.failed.length>0&&<ul>{result.failed.map(item=><li key={item.id}>{item.title}：{uiMessage(item.reason)}</li>)}</ul>}
            </div>}
            {match.sections.length?<GroupedLevels sections={match.sections} query={query} reveal={Boolean(query.trim()&&!match.rootMatch)} openKeys={groups[entry.key]}
              onOpenKeys={ids=>setGroups(old=>({...old,[entry.key]:ids}))} columns={picked?0:columns} renderLevel={level=>columns&&!picked?<HubGridCard title={level.title}
                cover={<ProjectCover id={entry.key} level={level.id} revision={entry.modified+revision} alt={level.title}/>}
                onOpen={()=>void action(()=>api.open(entry.key,level.id))}
                actions={<>{previewButton(entry.key,level.id,level.title,'project')}{projectPlayButton(entry.key,level.title,level.id)}{solutionActions({kind:'project',key:entry.key,level:level.id},level.title)}{publishButton({kind:'project',key:entry.key,level:level.id},level.title)}</>}/>:<div className="hub-level-item">
                <ProjectCover id={entry.key} level={level.id} revision={entry.modified+revision} alt={level.title}/>
                {picked?<label className="hub-level-pick"><input type="checkbox" checked={picked.includes(level.id)} disabled={busy} onChange={e=>pickLevel(entry.key,level.id,e.target.checked)}/><span title={level.title}>{level.title}</span></label>
                  :<button type="button" className="hub-level-open" onClick={()=>void action(()=>api.open(entry.key,level.id))}>{level.title}<Icon name="chevron" size={14}/></button>}
                {!picked&&<div className="hub-actions hub-level-actions">
                  {previewButton(entry.key,level.id,level.title,'project')}
                  {projectPlayButton(entry.key,level.title,level.id)}
                  <HubActionMenu title={level.title}>
                    {solutionActions({kind:'project',key:entry.key,level:level.id},level.title)}
                    {!entry.singleLevel&&publishButton({kind:'project',key:entry.key,level:level.id},level.title)}
                  </HubActionMenu>
                </div>}
              </div>}/>:<p className="hub-muted">{entry.directoryPending?uiText("正在读取原版目录…"):uiText("暂无小关。")}</p>}
          </section>}
        </article>;
      })}</div>
    </section>}
    {active&&page==='local'&&zipIssues.length>0&&<HubModal title={uiText('AI 压缩包导入失败')} onClose={()=>setZipIssues([])}>
      <ul className="hub-bulk-names">{zipIssues.map((issue,index)=><li key={index}><code>{issue.path}</code> {uiText(issue.message,...(issue.values??[]))}</li>)}</ul>
    </HubModal>}
    {active&&page==='library'&&groupRequest&&<LibraryGroupDialog request={groupRequest} organization={libraryGroups.value}
      onChange={libraryGroups.update} onClose={()=>setGroupRequest(null)}/>}
    {active&&page==='library'&&confirmRemove&&<HubModal title={uiText('删除选中的 {0} 项',confirmRemove.length)} onClose={()=>{if(!busy)setConfirmRemove(null);}}>
      <p>{uiText('下列本地条目会移入回收站。')}</p>
      {error&&<p className="hub-message hub-error" role="alert">{uiMessage(error)}</p>}
      <ul className="hub-bulk-names">{confirmRemove.map(item=><li key={libraryKey(item)}>{item.name}</li>)}</ul>
      <div className="hub-actions"><button type="button" className="hub-button" disabled={busy} onClick={()=>setConfirmRemove(null)}>{uiText('取消')}</button><button type="button" className="hub-button hub-remove" disabled={busy} onClick={()=>void deleteLibraryItems()}>{uiText(busy?'正在处理…':'删除')}</button></div>
    </HubModal>}
    {active&&aiImport&&<AiLevelImport api={api} onClose={()=>setAiImport(false)} onImport={aiImported}/>}
    {active&&choosingShare&&<ShareSourcePicker api={api} scope={choosingShare.update?.manifest.scope}
      onClose={()=>setChoosingShare(null)} onPrepare={source=>prepareShare(source,choosingShare.update?.id)}/>}
    {active&&manage&&<HubModal title={manage.operation==='rename'?uiText("重命名"):uiText("删除")} onClose={()=>{if(!busy)setManage(null);}}>
      <form className="hub-manage-form" onSubmit={event=>{event.preventDefault();void submitManagement();}}>
        {manage.operation==='rename'
          ?<label>{uiText("名称")}<input autoFocus required maxLength={100} value={newName} disabled={busy} onChange={event=>setNewName(event.target.value)}/></label>
          :<p>「{manage.name}」{manage.missing?uiText("的记录将从首页移除。"):manage.scope==='project'?uiText("的工程文件将移到回收站。"):uiText("的本地副本将移到回收站。")}</p>}
        {manageError&&<p className="hub-message hub-error" role="alert">{uiMessage(manageError)}</p>}
        <div className="hub-actions">
          <button type="button" className="hub-button" disabled={busy} onClick={()=>setManage(null)}>{uiText("取消")}</button>
          <button className={manage.operation==='rename'?'hub-primary':'hub-button hub-remove'} disabled={busy||manage.operation==='rename'&&!newName.trim()}>{manage.operation==='rename'?uiText("保存名称"):uiText("确认删除")}</button>
        </div>
      </form>
    </HubModal>}
  </div>;
}
