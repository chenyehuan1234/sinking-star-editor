import {uiText, uiMessage, useEditorLanguage} from './language';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {CommunityRead,HomeApi,HomeProject} from '../home-types';
import {shareExpandedLimit,shareExtension,shareLimit,tagLength,tagLimit,type CommunitySort,type CommunityImage,type ShareDraft,type ShareManifest,type SharedWork} from '../share-types';
import {Icon} from './studio-ui';
import {HubActionMenu,HubGridCard,HubPagination,HubSelect,HubViewControl,useHubColumns} from './hub-view';
import {GroupedLevels,type LevelSection} from './grouped-levels';
import {HubSidebar} from './hub-sidebar';
import {HubModal} from './hub-modal';
import {CommunitySuggestions} from './community-suggestions';
import {SocialAccount,SocialPageContent,WorkCommunity,useCommunityUnread,type CommunityAccount,type SocialTarget} from './community-social';
import {matchDirectory} from '../level-catalog';
import {asDataUrl,communityImage,imageUploadBody} from './community-images';
import {ImageViewer} from './image-viewer';
import type {LevelView} from '../shared';
import {CommunityConnectionError,communityDeadline,communityTimeout} from '../community-network';
import {readPref,writePref} from './local-preferences';

type Bridge=Pick<HomeApi,'request'|'browse'|'image'|'download'|'publish'|'shareSave'|'authorSignIn'|'authorRecovery'|'shareImage'|'replaceImage'|'publishedPreview'|'thumbnailSource'|'publishedThumbnail'>;
type CommunityList={works:SharedWork[];more:boolean};
type CommunityNotice={text:string;target?:'projects'|'library'|{id:string}};
const recentPages=new Map<string,CommunityRead>();
let pagesRevision=0;
function rememberPage(key:string,result:CommunityRead){
  recentPages.delete(key);
  recentPages.set(key,result);
  if(recentPages.size>24)recentPages.delete(recentPages.keys().next().value!);
}
function clearPages(){recentPages.clear();pagesRevision++;}
const directories=[['projects','folder','工程'],['library','cube','单关']] as const;
type Directory=(typeof directories)[number][0];
function catalogRoute(type:Directory,query='',sort:CommunitySort='newest',page=0,mine=false,tag=''){
  const params=new URLSearchParams({q:query.trim(),type,sort,page:String(page)});
  if(mine)params.set('mine','1');
  if(tag)params.set('tag',tag);
  return '/api/works?'+params;
}
const communityPageKey=(username:string,route:string)=>JSON.stringify([username,route]);
const sortPreference=(mine:boolean)=>mine?'communityPublishedSort':'communityCatalogSort';
function initialSort(mine:boolean):CommunitySort{
  const sort=readPref<unknown>(sortPreference(mine),null);
  switch(sort){
    case 'hot':case 'newest':case 'updated':case 'likes':case 'oldest':return sort;
    default:return mine?'newest':'hot';
  }
}
function modernCatalogRoute(params:Partial<Record<string,string>>={}){
  return '/api/v2/catalog?'+new URLSearchParams({filter:'all',type:'',sort:'hot',q:'',tag:'',difficulty:'',page:'0',...params});
}
function listRead(value:CommunityRead,route:string):CommunityRead{
  if(!route.startsWith('/api/v2/catalog'))return value;
  const data=value.data as {items:SharedWork[];next:number|null};
  return {...value,data:{works:data.items,more:data.next!=null}};
}
export function warmCommunityCatalog(bridge:Pick<Bridge,'browse'>){
  const revision=pagesRevision;
  const preferred=initialSort(false),route=modernCatalogRoute({sort:preferred==='oldest'?'newest':preferred}),key=communityPageKey('',route);
  if(recentPages.has(key))return;
  void bridge.browse(route,false,true).then(value=>{
    if(value&&revision===pagesRevision&&!recentPages.has(key))rememberPage(key,listRead(value,route));
  }).catch(()=>{});
}
const date=(n:string,language:string)=>new Date(n).toLocaleDateString(language);
const size=(n:number)=>n>=1024*1024?`${(n/1024/1024).toFixed(1)} MB`:`${Math.max(1,Math.round(n/1024))} KB`;
const label=(scope:ShareManifest['scope'])=>uiText(scope==='level'?'单关':scope==='group'?'关卡组':'完整工程');
const errorText=(e:unknown)=>String(e).replace(/^(Error: )?(Error invoking remote method '[^']+': )?(Error: )?/,'');
const meta=(value:unknown)=>btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))));
const workUrl=(id:string)=>'/api/works/'+id;
function parseTags(value:string){
  const tags=value.split(/[,，、\n]/).map(tag=>tag.trim()).filter(Boolean);
  if(tags.length>tagLimit||tags.some(tag=>tag.length>tagLength))throw Error(`最多 ${tagLimit} 个标签，每个不超过 ${tagLength} 字。`);
  return tags;
}
const vpnHint=(error:string)=>/无法连接关卡社区|连接关卡社区超时|fetch failed|failed to fetch|networkerror|load failed/i.test(error);
const primaryLevel=(work:SharedWork)=>work.manifest.primaryId??work.manifest.levels[0]?.id??'';
function workCover(item:SharedWork){
  if(item.cover)return workUrl(item.id)+'/cover';
  const primary=item.manifest.primaryId??item.manifest.levels[0]?.id;
  const level=primary&&item.previews.includes(primary)?primary:item.previews[0];
  return level?workUrl(item.id)+'/previews/'+encodeURIComponent(level):'';
}
const difficultyTags=['入门','普通','困难','专家'];
const mechanismTags=['推箱子','光学','机关','探索'];
const suggestedTags=[...difficultyTags,...mechanismTags];
function TagEditor({value,onChange}:{value:string;onChange:(value:string)=>void}){
 useEditorLanguage();
  const tags=value.split(/[,，、]/).map(tag=>tag.trim()).filter(Boolean);
  function toggle(tag:string){
    const next=tags.includes(tag)?tags.filter(item=>item!==tag):[...new Set([...tags,tag])];
    onChange(next.join('，'));
  }
  return <div className="hub-tag-editor">
    <div className="hub-tags" aria-label={uiText("可选标签")}>
      {suggestedTags.map(tag=><button type="button" key={tag} aria-pressed={tags.includes(tag)} disabled={tags.length>=tagLimit&&!tags.includes(tag)} onClick={()=>toggle(tag)}>{uiText(tag)}</button>)}
    </div>
    <input name="tags" aria-label={uiText("作品标签")} value={value} onChange={e=>onChange(e.target.value)} maxLength={(tagLength+1)*tagLimit} placeholder={uiText("自定义标签，用逗号分隔")}/>
  </div>;
}
export function Cover({src,alt='',className='',onError,zoomable=false,loadFull}:{src:string;alt?:string;className?:string;onError?:()=>void;zoomable?:boolean;loadFull?:()=>Promise<string|null>}){
 useEditorLanguage();
  const [large,setLarge]=useState(false),image=src&&<img src={src} alt={alt} loading="lazy" onError={onError}/>;
  return <><span className={'hub-cover '+className}>{image?zoomable?
    <button type="button" className="hub-cover-open" aria-label={alt?uiText("放大预览 {0}", alt):uiText("放大缩略图")} title={uiText("放大缩略图")} onClick={()=>setLarge(true)}>{image}</button>:image
    :<span className="hub-cover-grid" aria-hidden="true"><Icon name="cube" size={26}/></span>}</span>
    {large&&src&&<ImageViewer src={src} loadFull={loadFull} title={alt||uiText("关卡预览")} close={()=>setLarge(false)}/>}
  </>;
}
function RemoteCover({bridge,route,alt,className,version,imageRevision,fullPreview,fallbackKey,generate}:{bridge?:Bridge;route:string;alt?:string;className?:string;version?:string;imageRevision:number;fullPreview?:boolean;fallbackKey?:string;generate?:(active:()=>boolean)=>Promise<string|null>}){
 useEditorLanguage();
  const [visible,setVisible]=useState(false),[attempt,retry]=useState(0);
  const [result,setResult]=useState<{key:string;src:string;failed:boolean}>();
  const generateRef=useRef(generate);generateRef.current=generate;
  const holder=React.useRef<HTMLSpanElement>(null);
  const assetKey=JSON.stringify([route,version,imageRevision,fallbackKey,attempt]);
  const current=result?.key===assetKey?result:undefined;
  useEffect(()=>{
    if(!bridge||!holder.current)return;
    const observer=new IntersectionObserver(rows=>setVisible(rows.some(row=>row.isIntersecting)),{rootMargin:fallbackKey?'0px':'100px'});
    observer.observe(holder.current);
    return()=>observer.disconnect();
  },[bridge,fallbackKey]);
  useEffect(()=>{
    if(!bridge||!visible||current||(!route&&!fallbackKey))return;
    let live=true;
    void (async()=>{
      const src=(route?await bridge.image(route,version,attempt>0||imageRevision>0).catch(()=>null):null)
        ??(live?await generateRef.current?.(()=>live):null);
      if(live)setResult({key:assetKey,src:src??'',failed:!src});
    })().catch(()=>{if(live)setResult({key:assetKey,src:'',failed:true});});
    return()=>{live=false;};
  },[bridge,route,visible,attempt,version,imageRevision,assetKey,current,fallbackKey]);
  async function loadFull(){
    const fullRoute=route+'?size=full';
    if(bridge)return bridge.image(fullRoute,version);
    return communityDeadline(communityTimeout,async signal=>{
      const response=await fetch(fullRoute,{signal});
      return response.ok&&response.headers.get('content-type')==='image/webp'?asDataUrl(await response.blob()):null;
    });
  }
  return <span ref={holder} className="hub-cover-holder hub-remote-preview">
    <Cover src={current?.failed?'':bridge?current?.src??'':route&&route+(attempt?'?retry='+attempt:'')} alt={alt} className={className} zoomable
      loadFull={route&&fullPreview?loadFull:undefined}
      onError={()=>setResult({key:assetKey,src:'',failed:true})}/>
    {current?.failed&&<button type="button" className="hub-thumb-state" onClick={()=>retry(n=>n+1)}>{uiText("加载失败 · 重试")}</button>}
  </span>;
}
async function readPreview(file:File){
  if(file.size>shareLimit||!file.name.toLowerCase().endsWith(shareExtension))throw Error('选择 5 MiB 以内的社区分享包');
  const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks:Uint8Array[]=[];let total=0;
  try{while(true){const part=await reader.read();if(part.done)break;total+=part.value.length;if(total>shareExpandedLimit)throw Error('解压大小超过 64 MiB');chunks.push(part.value);}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  const decoded=new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer()),{manifest}=JSON.parse(decoded);
  if(manifest?.format!=='sstar-share'||manifest.version!==1||!Array.isArray(manifest.levels))throw Error('无法识别分享包');
  return manifest as ShareManifest;
}
function webJson(route:string,init:RequestInit){
  return communityDeadline(communityTimeout,async signal=>{
    let response:Response,body:string;
    try{
      response=await fetch(route,{...init,signal});
      body=await response.text();
    }catch(error){
      signal.throwIfAborted();
      throw new CommunityConnectionError('无法连接关卡社区，请检查网络后重试。',{cause:error});
    }
    let result;
    try{result=JSON.parse(body);}catch(error){if(response.ok)throw error;}
    if(!response.ok)throw Error(result?.error??'社区暂时不可用',{cause:response.status});
    return result;
  });
}
function webRequest(route:string,method='GET',input?:unknown){
  return webJson(route,{method,headers:input===undefined?undefined:{'content-type':'application/json'},body:input===undefined?undefined:JSON.stringify(input)});
}
export function CommunityPanel({bridge,mine=false,visible=true,suggestions=false,onLeaveSuggestions,draft,generatePreview,onDraftClear,onImported,onDownloaded,onProjects,onDownloads,onChooseSource,onPublishBusy,connectionOffline,onConnectionChange,renderLive,onTemporaryPlay,onWatchSolution,playBusy,playback,renderGroupThumbnail}:{bridge?:Bridge;mine?:boolean;visible?:boolean;suggestions?:boolean;onLeaveSuggestions?:()=>void;draft?:ShareDraft|null;generatePreview?:(id:string,compact:boolean,draftId:string)=>Promise<string|CommunityImage>;onDraftClear?:(id:string)=>void;onImported?:(item:HomeProject)=>void;onDownloaded?:()=>void;onProjects?:()=>void;onDownloads?:()=>void;onChooseSource?:(update?:SharedWork)=>void|Promise<void>;onPublishBusy?:(busy:boolean)=>void;connectionOffline?:boolean;onConnectionChange?:(online:boolean)=>void;onTemporaryPlay?:(id:string,level?:string)=>void;onWatchSolution?:(item:SharedWork,level?:string)=>void;playBusy?:boolean;playback?:React.ReactNode;renderGroupThumbnail?:(level:LevelView)=>string;renderLive?:(props:{id:string;title:string;load:()=>Promise<LevelView|null>;close:()=>void;fallback:React.ReactNode})=>React.ReactNode}){
  const language=useEditorLanguage();
  const request=bridge?.request??webRequest;
  const [columns,setColumns]=useHubColumns(mine?'published':'community');
  const [query,setQuery]=useState(''),[type,setType]=useState<Directory>('projects'),[page,setPage]=useState(0),[generation,refresh]=useState(0);
  const [account,setAccount]=useState<CommunityAccount|null>(null),[accountOpen,setAccountOpen]=useState(false),[legacyAvailable,setLegacyAvailable]=useState(false);
  const modern=!legacyAvailable;
  const [social,setSocial]=useState<SocialTarget>({page:'catalog'}),[choice,setChoice]=useState('all'),[shelf,setShelf]=useState(''),[noticeRevision,updateNotices]=useState(0),[accountRevision,updateAccount]=useState(0),[stageSearch,setStageSearch]=useState(false);
  const suggestionBoard=suggestions||social.page==='suggestions';
  const [savedDraft,setSavedDraft]=useState<{id:string;title:string;body:string}|null>(null);
  const [featured,setFeatured]=useState<SharedWork[]>([]);
  const catalogToolbar=useRef<HTMLDivElement>(null);
  const [showFilters,setShowFilters]=useState(false);
  const [releaseNotes,setReleaseNotes]=useState(''),[listing,setListing]=useState('');
  const [difficulty,setDifficulty]=useState('');
  const [tag,setTag]=useState(''),[editingInfo,setEditingInfo]=useState(false);
  const [discoverySort,setDiscoverySort]=useState(()=>initialSort(false)),[publishedSort,setPublishedSort]=useState(()=>initialSort(true));
  const [tagInput,setTagInput]=useState(''),[editingTags,setEditingTags]=useState(''),[previewProgress,setPreviewProgress]=useState('');
  const getHash=()=>!bridge?/^#work\/([a-f0-9]{32})$/.exec(location.hash)?.[1]??'':'';
  const [fullDirectory,setFullDirectory]=useState(false);
  const [three,setThree]=useState<{item:SharedWork;level:string;route:string}|null>(null);
  const [workId,setWorkId]=useState(getHash),[expanded,setExpanded]=useState<Record<string,boolean>>({});
  const [openGroups,setOpenGroups]=useState<Record<string,string[]>>({});
  const [thumbnailStatus,setThumbnailStatus]=useState<Record<string,string>>({});
  const thumbnailJobs=useRef(new Map<string,{cancelled:boolean;work:string}>());
  const thumbnailQueue=useRef(Promise.resolve());
  const visibleThumbnailQueue=useRef<Promise<unknown>>(Promise.resolve());
  const [username,setUsername]=useState(''),[auth,setAuth]=useState<''|'login'|'signup'|'recover'|'device'|'device-recover'|'legacy'|'account'>(''),[recovery,setRecovery]=useState('');
  const [tasks,setTasks]=useState<ReadonlySet<string>>(()=>new Set()),[error,setError]=useState(''),[notice,setNotice]=useState<CommunityNotice|null>(null);
  useEffect(()=>{
    if(!notice)return;
    const timer=window.setTimeout(()=>setNotice(current=>current===notice?null:current),7000);
    return ()=>window.clearTimeout(timer);
  },[notice]);
  const running=useRef(new Set<string>());
  const busy=tasks.has('action'),draftBusy=tasks.has('draft'),preparingSource=tasks.has('source');
  const downloadCount=[...tasks].filter(key=>key.startsWith('download:')).length;
  const [readError,setReadError]=useState<{key:string;text:string}|null>(null);
  const [readResult,setReadResult]=useState<{key:string;revision:number;value:CommunityRead}|null>(null);
  const [checking,setChecking]=useState(false),[reviewPublication,setReviewPublication]=useState(false);
  const [imageRevision,changeImages]=useState(0);
  const [publishing,setPublishing]=useState(false),[update,setUpdate]=useState<SharedWork|null>(null),[file,setFile]=useState<File|null>(null),[metadata,setMetadata]=useState<ShareManifest|null>(null);
  const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[version,setVersion]=useState('1.0'),[images,setImages]=useState(false);
  const [report,setReport]=useState(false),[imagePreview,setImagePreview]=useState('');
  const [previewLevel,setPreviewLevel]=useState('world'),[generated,setGenerated]=useState<Record<string,string>>({});
  const [selectedImages,setSelectedImages]=useState<string[]>([]),[replacement,setReplacement]=useState('world');
  const uploadFileEpoch=React.useRef(0);
  const forceRoute=React.useRef('');
  const currentManifest=draft?.manifest??metadata;
  const creator=(mine||(!bridge&&shelf==='creator'))&&social.page!=='bookmarks'&&social.page!=='following';
  const privateList=creator||social.page==='bookmarks'||social.page==='following';
  const catalogPage=['catalog','bookmarks','following'].includes(social.page);
  const preferredSort=creator?publishedSort:discoverySort;
  const sort=modern?shelf==='featured'?'updated':preferredSort==='oldest'?'newest':preferredSort:
    preferredSort==='hot'||preferredSort==='likes'?'newest':preferredSort;
  function rememberSort(next:CommunitySort){
    (creator?setPublishedSort:setDiscoverySort)(next);
    writePref(sortPreference(creator),next);
  }
  const route=workId?workUrl(workId):modern?modernCatalogRoute({
    filter:creator?'mine':social.page==='bookmarks'?'bookmarks':social.page==='following'?'following':shelf==='featured'?'featured':'all',
    type:choice==='all'?'':choice,sort,q:query,tag,difficulty,page:String(page),...(stageSearch?{scope:'levels'}:{}),...(creator&&listing?{status:listing}:{})
  }):catalogRoute(type,query,sort,page,mine,tag);
  const currentView=useRef({visible,route,draftId:draft?.id});
  useLayoutEffect(()=>{currentView.current={visible,route,draftId:draft?.id};},[visible,route,draft?.id]);
  const ownList=creator&&!workId&&social.page==='catalog';
  const discovery=modern&&!suggestionBoard&&!creator&&social.page==='catalog';
  const authenticatedAccount=account?.username===username?account:null;
  const unread=useCommunityUnread(request,visible&&modern,authenticatedAccount?.id??null,noticeRevision);

  useEffect(()=>{
    setThree(null);
    return()=>{for(const job of thumbnailJobs.current.values())job.cancelled=true;thumbnailJobs.current.clear();};
  },[route,visible,mine]);
  const readKey=communityPageKey(bridge&&!privateList?'':username,route);
  const read=readResult?.key===readKey&&readResult.revision===pagesRevision?readResult.value:recentPages.get(readKey);
  const catalog=!workId?read?.data as CommunityList|undefined:undefined;
  const works=catalog?.works??[],more=Boolean(catalog?.more),loaded=Boolean(catalog);
  const pageLimit=modern?250:500;
  function changeCatalogPage(next:number){
    setPage(next);setExpanded({});
    catalogToolbar.current?.scrollIntoView({block:'start'});
  }
  const detail=workId?read?.data as SharedWork|undefined:undefined;
  const work=detail?{...detail,owner:Boolean(!detail.localSample&&(modern?authenticatedAccount?.id&&detail.authorId===authenticatedAccount.id:bridge?username&&detail.author===username:detail.owner))}:undefined;
  const connectionError=readError?.key===readKey?readError.text:'';

  useEffect(()=>{
    if(!bridge)return;
    setWorkId('');setPage(0);setQuery('');setTag('');setDifficulty('');setExpanded({});setReadError(null);setEditingInfo(false);setSocial({page:'catalog'});setShelf('');setShowFilters(false);
  },[bridge,mine]);
  useEffect(()=>{if(bridge)return;const changed=()=>setWorkId(getHash());window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);},[bridge]);
  useEffect(()=>{
    if(!visible)return;
    let live=true;
    void request('/api/v2/account/session').then(result=>{
      if(!live)return;
      const next=result as CommunityAccount;
      if(!next||typeof next.admin!=='boolean'){
        if(next&&Object.hasOwn(next,'username')){setLegacyAvailable(true);setUsername(next.username??'');return;}
        throw Error('Unsupported account response');
      }
      setAccount(next);setLegacyAvailable(false);setUsername(next.username??'');
    }).catch(error=>{
      // A temporary outage should keep the modern UI and its cached catalog.
      const missing=error instanceof Error&&error.cause===404||/Community HTTP 404|社区接口不存在[（(]404[）)]/i.test(errorText(error));
      if(!live||!missing)return;
      void request('/api/account/session').then(result=>{
        if(live&&result&&Object.hasOwn(result,'username')){setLegacyAvailable(true);setUsername((result as {username?:string}).username??'');}
      }).catch(()=>{});
    });
    return()=>{live=false;};
  },[request,accountRevision,visible]);
  useEffect(()=>{
    if(legacyAvailable&&!modern&&accountOpen){setAccountOpen(false);setAuth(bridge?'device':'login');}
  },[legacyAvailable,modern,accountOpen,bridge]);
  useEffect(()=>{
    if(!visible||!discovery||workId)return;
    let live=true;
    const route='/api/v2/catalog?filter=featured&sort=updated';
    void (bridge?bridge.browse(route).then(result=>result?.data):request(route)).then(result=>{
      if(live)setFeatured((result as {items?:SharedWork[]}|undefined)?.items?.slice(0,3)??[]);
    }).catch(()=>{});
    return()=>{live=false;};
  },[visible,discovery,workId,bridge,request,generation]);
  useEffect(()=>{
    if(!visible||suggestionBoard||!workId&&!catalogPage||privateList&&!username&&!workId){setChecking(false);return;}
    let live=true;
    const revision=pagesRevision;
    setChecking(forceRoute.current===route);
    setReadError(null);
    const apply=(value:CommunityRead)=>{
      if(!live||revision!==pagesRevision)return;
      value=listRead(value,route);
      if(value.stale)onConnectionChange?.(false);
      else if(value.checked){
        onConnectionChange?.(true);
        setError(previous=>vpnHint(previous)?'':previous);
      }
      const result=ownList?{...value,data:{...value.data as CommunityList,works:(value.data as CommunityList).works.filter(item=>item.owner)}}:value;
      rememberPage(readKey,result);
      setReadResult({key:readKey,revision,value:result});
    };
    const timer=setTimeout(async()=>{
      const force=forceRoute.current===route;
      if(force)forceRoute.current='';
      try{
        if(bridge&&!(modern&&privateList)&&!recentPages.has(readKey)){
          const local=await bridge.browse(route,false,true).catch(()=>null);
          if(local)apply(local);
          if(!live)return;
        }
        const result=bridge&&!(modern&&privateList)?await bridge.browse(route,force):{data:await request(route),stale:false,checked:true as const};
        if(result)apply(result);
      }catch(error){
        if(!live||revision!==pagesRevision)return;
        const message=errorText(error);
        if(workId&&/作品已下架或不存在|Work unavailable/i.test(message)){
          recentPages.delete(readKey);
          setReadResult(null);
          show('');
          setNotice({text:uiMessage(message)});
          return;
        }
        const cached=recentPages.get(readKey);
        if(vpnHint(message)){
          onConnectionChange?.(false);
          if(cached&&!privateList){
            setReadResult({key:readKey,revision,value:{...cached,stale:true,checked:undefined}});
            return;
          }
        }
        if(!cached)setReadResult(null);
        setReadError({key:readKey,text:message});
      }finally{if(live)setChecking(false);}
    },!workId&&query.trim()&&!recentPages.has(readKey)&&forceRoute.current!==route?180:0);
    return()=>{live=false;clearTimeout(timer);};
  },[bridge,route,readKey,generation,workId,ownList,modern,privateList,catalogPage,request,onConnectionChange,visible,suggestionBoard]);
  useEffect(()=>{setReplacement('world');setFullDirectory(false);},[workId]);
  useEffect(()=>{if(draft){
    const {manifest}=draft;
    const existing=update&&update.id===draft.updateId?update:null;
    if(!draft.updateId){setUpdate(null);setDescription(savedDraft?.body??'');setTagInput('');setVersion('1.0');}
    setPublishing(true);setTitle(savedDraft?.title??existing?.title??(manifest.scope==='project'?manifest.title:manifest.levels.find(level=>level.id===manifest.primaryId)?.title??manifest.levels[0]?.title??manifest.title));
    setReviewPublication(false);setPreviewLevel('world');setGenerated({});setImages(true);setSelectedImages(['world',...Object.keys(draft.previews)]);
  }},[draft]);
  useEffect(()=>()=>{if(imagePreview)URL.revokeObjectURL(imagePreview);},[imagePreview]);

  async function run(fn:()=>Promise<void>,key='action'){
    if(running.current.has(key))return;
    running.current.add(key);setTasks(new Set(running.current));setError('');
    if(key==='draft'||key==='source')onPublishBusy?.(true);
    try{await fn();}catch(e){
      const message=errorText(e);
      if(vpnHint(message))onConnectionChange?.(false);
      if(key==='draft'&&message.includes('重新发布前'))setReviewPublication(true);
      setError(message);
    }
    finally{
      running.current.delete(key);setTasks(new Set(running.current));
      if(key==='draft')setPreviewProgress('');
      if(key==='draft'||key==='source')onPublishBusy?.(false);
    }
  }
  function show(id:string){setWorkId(id);setError('');setReport(false);setEditingInfo(false);if(!bridge)location.hash=id?'work/'+id:'';}
  function refreshPage(){forceRoute.current=route;updateAccount(n=>n+1);refresh(n=>n+1);}
  function refreshAfterChange(removed=false){if(removed)clearPages();else pagesRevision++;refresh(n=>n+1);}
  function signIn(){if(modern||!legacyAvailable)setAccountOpen(true);else{setAuth(bridge?'device':'login');setRecovery('');}}
  function navigate(next:SocialTarget){if(suggestions&&next.page!=='suggestions')onLeaveSuggestions?.();if(workId)show('');setSocial(next);setPage(0);setQuery('');setTag('');setDifficulty('');setStageSearch(false);setExpanded({});}
  function switchSearch(value:string){
    if(workId)show('');
    setSocial({page:value==='authors'?'authors':'catalog'});setStageSearch(value==='levels');setPage(0);
  }
  function selectDirectory(next:Directory){
    if(workId)show('');
    if(modern){setChoice(next==='projects'?'project':'level');if(!catalogPage)setSocial({page:'catalog'});}
    if(next===type&&!modern)return;
    setType(next);setPage(0);setExpanded({});
  }
  function filterTag(next:string,directory:Directory){
    show('');setType(directory);if(modern){setChoice(directory==='projects'?'project':'level');if(!catalogPage)setSocial({page:'catalog'});}
    if(modern&&difficultyTags.includes(next))setDifficulty(next);else setTag(next);setQuery('');setPage(0);setExpanded({});
  }
  function startPublish(existing?:SharedWork,from?:{id:string;title:string;body:string}){
    if(draft||running.current.has('source')||running.current.has('draft'))return;
    setSavedDraft(from??null);setReleaseNotes('');setUpdate(existing??null);setTitle(from?.title??existing?.title??'');setDescription(from?.body??existing?.description??'');setTagInput(existing?.tags?.join('，')??'');setVersion(existing?'':'1.0');setError('');setNotice(null);
    if(bridge){void run(async()=>{await onChooseSource?.(existing);},'source');return;}
    setPublishing(true);
  }
  function logout(){void run(async()=>{await request('/api/account/logout','POST');clearPages();setUsername('');setAuth('');setRecovery('');if(mine)show('');refresh(n=>n+1);setNotice({text:'已退出登录。'});});}
  function closePublish(){setSavedDraft(null);setReleaseNotes('');setPublishing(false);setUpdate(null);setMetadata(null);setFile(null);setImagePreview('');setImages(false);setSelectedImages([]);setTagInput('');setReviewPublication(false);if(draft)onDraftClear?.(draft.id);}
  async function upload(image:File,id:string,level='world',version?:string,fullPreview=false){
    if(bridge){
      await bridge.replaceImage(id,level,await communityImage(image),version,fullPreview);return;
    }
    const bytes=await imageUploadBody(image,fullPreview);
    const suffix=level==='world'?'cover':'previews/'+level;
    await webJson(workUrl(id)+'/'+suffix+(fullPreview?'?size=full':''),{method:'POST',headers:{'content-type':bytes.type},body:bytes});
  }
  function selectImage(id:string,checked:boolean){
    setSelectedImages(old=>{
      if(!checked)return old.filter(value=>value!==id);
      return [...new Set([...old,id])];
    });
  }
  async function generateImage(){
    if(!bridge||!generatePreview||!draft)return;
    const id=previewLevel,image=await generatePreview(id,false,draft.id);
    await bridge.shareImage(id,image,draft.id);
    setGenerated(old=>({...old,[id]:typeof image==='string'?image:image.thumbnail}));
    selectImage(id,true);
  }
  function download(id:string,level?:string){
    if(!bridge)return;
    void run(async()=>{
      const result=await bridge.download(id,level);
      onConnectionChange?.(true);
      if(result.kind==='project'){
        onImported?.(result.project);
        setNotice({text:'「'+result.project.name+'」已下载到我的工程。',target:'projects'});
      }else if(result.kind==='archive'){
        setNotice({text:uiText("已保存校验通过的工程分享包 {0}",result.path)});
        setError(uiText("工程暂时无法导入。{0}",uiMessage(result.warning)));
      }else{
        onDownloaded?.();
        setNotice({text:'「'+result.item.name+'」已存入本机关卡库，可从其他工程导入。',target:'library'});
      }
    },'download:'+id+':'+(level??''));
  }
  function downloadAction(item:SharedWork,level?:string){
    if(item.localSample)return null;
    const target=level?item.manifest.levels.find(l=>l.id===level):undefined;
    const text=uiText(target?.requires?.length?'下载所需关卡组':target?'下载此关':item.manifest.scope==='level'?'下载关卡':item.manifest.scope==='group'?'下载关卡组':'下载完整工程');
    const route=workUrl(item.id)+'/download'+(level?'?level='+encodeURIComponent(level):'');
    return bridge?<button className="hub-icon" title={text} aria-label={text} disabled={tasks.has('download:'+item.id+':'+(level??''))} onClick={()=>download(item.id,level)}><Icon name="import"/></button>:<a className="hub-icon" href={route} title={text} aria-label={text} download><Icon name="import"/></a>;
  }
  function tagsFor(item:SharedWork){
    return Boolean(item.tags?.length)&&<div className="hub-tags hub-work-tags" aria-label={uiText("作品标签")}>{item.tags!.map(value=><button type="button" key={value} onClick={()=>filterTag(value,item.manifest.scope==='level'?'library':'projects')}>{value}</button>)}</div>;
  }
  function thumbnail(item:SharedWork,level?:string,className?:string){
    const route=level?item.previews.includes(level)?workUrl(item.id)+'/previews/'+encodeURIComponent(level):'':workCover(item);
    const canGenerate=Boolean(bridge&&renderGroupThumbnail&&visible&&level&&!item.localSample);
    return <RemoteCover bridge={bridge} route={route} alt={level?item.manifest.levels.find(row=>row.id===level)?.title:item.title}
      version={item.version} className={className} imageRevision={imageRevision} fullPreview={item.fullImagePreview}
      fallbackKey={canGenerate?JSON.stringify([item.id,item.manifest.sha256,level]):undefined}
      generate={canGenerate?active=>localThumbnail(item,level!,active):undefined}/>;
  }
  function localThumbnail(item:SharedWork,level:string,active:()=>boolean){
    const get=visibleThumbnailQueue.current.then(async()=>{
      if(!active()||!bridge||!renderGroupThumbnail)return null;
      const {id,version,manifest:{sha256}}=item;
      const cached=await bridge.publishedThumbnail(id,sha256,level);
      if(cached||!active())return cached;
      const scene=await bridge.thumbnailSource(id,version,sha256,level);
      if(!active())return null;
      const image=renderGroupThumbnail(scene);
      await bridge.publishedThumbnail(id,sha256,level,image);
      return image;
    });
    visibleThumbnailQueue.current=get.catch(()=>null);
    return get;
  }
  function playAction(item:SharedWork,level?:string){
    if(!onTemporaryPlay||item.localSample)return null;
    const name=item.manifest.levels.find(stage=>stage.id===level)?.title??item.title;
    return <button className="hub-icon" type="button" title={uiText("临时试玩")} aria-label={uiText("临时试玩 {0}", name)} disabled={playBusy} onClick={()=>onTemporaryPlay(item.id,level)}><Icon name="play"/></button>;
  }
  function solutionAction(item:SharedWork){
    if(!onWatchSolution||item.localSample||item.manifest.scope!=='level'||item.hasSolution===false)return null;
    const label=uiText('观看解法');
    return <button className="hub-icon" type="button" title={label} aria-label={label} aria-haspopup="dialog" onClick={()=>onWatchSolution(item,primaryLevel(item))}><Icon name="solution"/></button>;
  }
  function updateAction(item:SharedWork){
    if(!item.owner||item.localSample)return null;
    const label=uiText(bridge?'更新作品':'发布新版本');
    return <button className="hub-icon" type="button" title={label} aria-label={label} disabled={preparingSource||draftBusy||Boolean(draft)} onClick={()=>startPublish(item)}><Icon name={bridge?'refresh':'export'}/></button>;
  }
  const groupKey=(item:SharedWork,group:LevelSection)=>JSON.stringify([item.id,item.version,group.id]);
  function toggleGroupThumbnails(item:SharedWork,group:LevelSection,open:boolean){
    if(!bridge||!renderGroupThumbnail||!(item.owner||username===item.author)||!visible||item.localSample)return;
    const key=groupKey(item,group);
    const existing=thumbnailJobs.current.get(key);
    if(!open){
      if(existing)existing.cancelled=true;
      thumbnailJobs.current.delete(key);
      return;
    }
    if(existing||group.levels.every(level=>item.previews.includes(level.id)))return;
    const job={cancelled:false,work:item.id};
    thumbnailJobs.current.set(key,job);
    const status=(message:string)=>{if(!job.cancelled)setThumbnailStatus(old=>({...old,[key]:message}));};
    status('等待补图…');
    thumbnailQueue.current=thumbnailQueue.current.then(async()=>{
      if(job.cancelled)return;
      let uploaded=0,skipped=0;
      try{
        const current=await bridge.request(workUrl(item.id)) as SharedWork;
        if(!current.owner||current.version!==item.version||current.manifest.sha256!==item.manifest.sha256)throw Error('作品已更新，请刷新后重试');
        const uploadedIds=new Set(current.previews);
        const missing=group.levels.filter(level=>!uploadedIds.has(level.id));
        for(const level of missing){
          if(job.cancelled)return;
          status(`正在补图 ${uploaded+skipped+1} / ${missing.length}`);
          let image:string;
          try{
            const cached=await localThumbnail(item,level.id,()=>!job.cancelled);
            if(job.cancelled)return;
            if(!cached){skipped++;continue;}
            image=cached;
          }catch(error){
            if(/Steam|社区|网络|超时/.test(errorText(error)))throw error;
            skipped++;
            continue;
          }
          await bridge.replaceImage(item.id,level.id,image,item.version);
          uploaded++;
          const update=(row:SharedWork)=>row.id===item.id&&row.version===item.version&&!row.previews.includes(level.id)
            ?{...row,previews:[...row.previews,level.id]}:row;
          setReadResult(previous=>{
            if(previous?.key!==readKey)return previous;
            const data=!workId
              ?{...previous.value.data as CommunityList,works:(previous.value.data as CommunityList).works.map(update)}
              :update(previous.value.data as SharedWork);
            return {...previous,value:{...previous.value,data}};
          });
        }
        status(skipped?`已补传 ${uploaded} 张，${skipped} 张生成失败。重新展开此组可重试。`:'');
      }catch(error){status(errorText(error)+'。重新展开此组可重试。');}
      finally{
        if(thumbnailJobs.current.get(key)===job)thumbnailJobs.current.delete(key);
        if(uploaded&&currentView.current.visible&&currentView.current.route===route)refreshAfterChange();
      }
    }).catch(()=>{});
  }
  function previewAction(item:SharedWork,level=primaryLevel(item)){
    if(!renderLive||!bridge||item.localSample||!level)return null;
    const title=item.manifest.levels.find(stage=>stage.id===level)?.title??item.title;
    return <button type="button" className="hub-icon" title={uiText("3D 预览")} aria-label={uiText("3D 预览 {0}", title)} aria-haspopup="dialog" onClick={()=>setThree({item,level,route})}><Icon name="cube"/></button>;
  }
  function activePreview(){
    if(!visible||!bridge||!renderLive||!three||three.route!==route)return null;
    const {item,level}=three,stage=item.manifest.levels.find(stage=>stage.id===level);
    const source=item.scenePreview?'scene':item.manifest.scope==='level'?'standalone':stage&&!stage.requires?.length?'stage':'local';
    return renderLive({id:`${item.id}:${level}:${item.manifest.sha256}`,title:stage?.title??item.title,
      load:()=>bridge.publishedPreview(item.id,item.version,level,item.manifest.sha256,source),fallback:thumbnail(item,item.previews.includes(level)?level:undefined),close:()=>setThree(null)});
  }
  const draftImages:Record<string,string>=draft?{...draft.previews,...draft.cover?{world:draft.cover}:{},...generated}:{};
  const matchingLevels=(item:SharedWork,term=query)=>matchDirectory(item.manifest.levels,item.manifest.groups,term,
    modern&&stageSearch?[]:[item.title,item.manifest.title,item.author,item.description,...item.tags??[]]);
  const workMatch=modern&&work&&query.trim()?matchingLevels(work):undefined;
  const canFilterDirectory=Boolean(workMatch&&!workMatch.rootMatch&&workMatch.count&&workMatch.count!==work?.manifest.levels.length);
  const directory=(item:SharedWork,inSearch=false)=>{
    const match=matchingLevels(item,inSearch?query:'');
    return <GroupedLevels key={item.id+':'+item.manifest.sha256} columns={columns} sections={match.sections} query={inSearch?query:''} reveal={inSearch&&!match.rootMatch}
      openKeys={openGroups[item.id]??[]} onOpenKeys={keys=>setOpenGroups(old=>({...old,[item.id]:keys}))}
      onSectionToggle={bridge&&renderGroupThumbnail&&visible&&(item.owner||username===item.author)&&!item.localSample?(group,open)=>toggleGroupThumbnails(item,group,open):undefined}
      sectionStatus={group=>thumbnailStatus[groupKey(item,group)]&&<small role="status">{thumbnailStatus[groupKey(item,group)]}</small>}
      renderLevel={level=>columns?<HubGridCard title={level.title} cover={thumbnail(item,level.id)}
        metadata={level.requires?.length?uiText('还需 {0} 关',level.requires.length):undefined}
        actions={<>{previewAction(item,level.id)}{downloadAction(item,level.id)}{playAction(item,level.id)}</>}/>:<div className="hub-level-row">
      {thumbnail(item,level.id)}
      <div><strong>{level.title}</strong>{level.requires?.length?<small>{uiText("还需 ")}{level.requires.map(id=>item.manifest.levels.find(l=>l.id===id)?.title??id).join('、')}</small>:null}</div><div className="hub-actions">{previewAction(item,level.id)}{downloadAction(item,level.id)}{(modern||inSearch)&&playAction(item,level.id)}</div>
    </div>}/>;
  };
  const sortLabels={hot:'本周热门',newest:'最新发布',updated:'最近更新',likes:'点赞最多',oldest:'最早发布',featured:'编辑精选'};
  const sortKeys:(keyof typeof sortLabels)[]=modern?['hot','newest','updated','likes']:['newest','updated','oldest'];
  if(discovery&&(featured.length>0||shelf==='featured'))sortKeys.push('featured');
  const activeDirectory=workId&&work?.id===workId?(work.manifest.scope==='level'?'library':'projects'):type;
  const publishOpen=publishing&&(!bridge||Boolean(draft));
  const publishedId=typeof notice?.target==='object'?notice.target.id:undefined;
  const actionError=error&&<p className="hub-message hub-error" role="alert">{uiMessage(error)}{vpnHint(error)&&uiText(" 如果当前网络无法访问社区，请连接 VPN 后重试。")}</p>;
  const directoryTabs=(bridge||modern)&&<div className="hub-segment hub-tabline" aria-label={mine?uiText("已发布类型"):uiText("社区浏览类型")}>
    {modern&&<button type="button" aria-pressed={choice==='all'&&!workId} onClick={()=>{show('');if(!catalogPage)setSocial({page:'catalog'});setChoice('all');setPage(0);}}>{uiText('全部')}</button>}
    {directories.map(([id,,title])=><button key={id} type="button" aria-pressed={modern&&!workId?choice===(id==='projects'?'project':'level'):activeDirectory===id} onClick={()=>selectDirectory(id)}>{uiText(title)}</button>)}
  </div>;

  return <>
    {!bridge&&<HubSidebar label={uiText("社区导航")}>
      {modern?<><button type="button" aria-current={!creator&&social.page==='catalog'?'page':undefined} onClick={()=>{setShelf('');navigate({page:'catalog'});}}><Icon name="world"/>{uiText('发现作品')}</button>
      <button type="button" aria-current={creator&&!suggestionBoard?'page':undefined} onClick={()=>username?(navigate({page:'catalog'}),setShelf('creator')):signIn()}><Icon name="export"/>{uiText('我的发布')}</button>
      <button type="button" aria-current={suggestionBoard?'page':undefined} onClick={()=>navigate({page:'suggestions'})}><Icon name="comment"/>{uiText('社区建议')}</button></>:directories.map(([id,icon,title])=><button key={id} type="button" aria-current={id===activeDirectory?'page':undefined} onClick={()=>{if(suggestionBoard)navigate({page:'catalog'});selectDirectory(id);}}><Icon name={icon}/>{uiText("社区")}{uiText(title)}</button>)}
    </HubSidebar>}
    <section className={"hub-main"+(modern?" hub-community-v2":"")} hidden={!visible} aria-labelledby="community-title">
    <header className="hub-header"><div><h1 id="community-title">{uiText(suggestionBoard?'社区建议':creator?'我的发布':'关卡社区')}</h1></div><div className="hub-actions">
      {!suggestionBoard&&(!ownList||username)&&<button className="hub-icon" title={uiText("刷新社区")} aria-label={uiText("刷新社区")} disabled={checking} onClick={refreshPage}><Icon name="refresh"/></button>}
      {modern&&<><button type="button" className="hub-button social-notice-button" onClick={signIn} aria-haspopup="dialog"><Icon name="user"/>{username||uiText('登录')}{username&&unread>0&&<span className="social-badge">{Math.min(unread,99)}</span>}</button></>}
      {!modern&&(username?<button className="hub-button" onClick={bridge?()=>{setAuth('account');setRecovery('');}:logout}><Icon name="user"/>{username}{!bridge&&uiText(" · 退出")}</button>:<button className="hub-button" onClick={signIn}><Icon name="user"/>{uiText("登录")}</button>)}
      {!suggestionBoard&&<button className="hub-primary" disabled={preparingSource||draftBusy||Boolean(draft)} onClick={()=>startPublish()}><Icon name="export"/>{uiText("发布作品")}</button>}
    </div></header>
    {modern&&!suggestionBoard&&<><div className="social-navigation hub-tabline" aria-label={uiText('社区导航')}>
      {(creator?([['catalog','已发布作品'],['drafts','发布草稿']] as const):([['catalog','发现作品'],['following','关注动态']] as const)).map(([page,label])=><button key={page} type="button" aria-current={social.page===page&&!workId?'page':undefined} onClick={()=>(page==='catalog'||username)?navigate({page}):signIn()}>{uiText(label)}</button>)}
    </div>
    <div className="social-search-bar hub-catalog-search"><label className="hub-search"><Icon name="search"/><input aria-label={uiText("搜索社区")} placeholder={uiText("搜索作品、小关或作者")} maxLength={100} value={query} onChange={e=>{if(workId)show('');if(!['catalog','following','bookmarks','authors'].includes(social.page))setSocial({page:'catalog'});setQuery(e.target.value);setPage(0);setExpanded({});}}/></label>
    <HubSelect className="hub-search-scope" label={uiText('搜索范围')} value={social.page==='authors'?'authors':stageSearch?'levels':'works'}
      options={[{value:'works',label:uiText('作品')},{value:'levels',label:uiText('小关')},{value:'authors',label:uiText('作者')}]} onChange={switchSearch}/></div>
    {visible&&!workId&&!catalogPage&&<SocialPageContent request={request} account={authenticatedAccount} query={query} target={social} signIn={signIn} go={navigate} openWork={show} changed={()=>updateNotices(n=>n+1)} resume={draft=>startPublish(undefined,draft)}/>}
    </>}
    {modern&&accountOpen&&visible&&<SocialAccount request={request} account={authenticatedAccount} desktop={!!bridge} go={navigate} unread={unread} close={()=>setAccountOpen(false)} onChange={()=>{clearPages();updateAccount(n=>n+1);refresh(n=>n+1);}} onLegacy={()=>{setAccountOpen(false);setAuth(bridge?'legacy':'login');}}/>}
    {suggestionBoard&&visible&&<CommunitySuggestions request={request} account={authenticatedAccount} signIn={signIn}/>}
    {!suggestionBoard&&<>
    {checking&&<p className="hub-message" role="status">{uiText("正在重新连接社区…")}</p>}
    {connectionError&&<div className="hub-message hub-error hub-row" role="alert"><span>{connectionError}{vpnHint(connectionError)&&uiText(" 如果当前网络无法访问社区，请连接 VPN 后重试。")}</span><button className="hub-button" disabled={checking} onClick={refreshPage}>{uiText("重试")}</button></div>}
    {read?.stale&&<p className="hub-message" role="status">{uiText("社区暂时无法刷新，正在显示本地缓存。如果当前网络无法访问社区，可以连接 VPN 后刷新。")}</p>}
    {connectionOffline&&!connectionError&&!read?.stale&&!vpnHint(error)&&<p className="hub-message" role="status">{uiText("上次连接社区失败，可以连接 VPN 后刷新。")}</p>}
    {!publishOpen&&actionError}
    {downloadCount>0&&<p className="hub-message" role="status">{downloadCount===1?uiText("正在下载作品…"):uiText("正在下载 {0} 项作品…", downloadCount)}</p>}
    {notice&&<div className="hub-message hub-row" role="status"><span>{notice.text}</span>
      {notice.target==='library'&&onDownloads&&<button type="button" className="hub-button" onClick={()=>{setNotice(null);onDownloads();}}>{uiText("查看本机关卡库")}</button>}
      {notice.target==='projects'&&onProjects&&<button type="button" className="hub-button" onClick={()=>{setNotice(null);onProjects();}}>{uiText("查看我的工程")}</button>}
      {publishedId&&publishedId!==workId&&<button type="button" className="hub-button" onClick={()=>{setNotice(null);show(publishedId);}}>{uiText("查看作品")}</button>}
    </div>}
    </>}
    {visible&&bridge&&auth&&<HubModal title={auth==='account'?uiText("作者账号"):auth==='device-recover'?uiText("恢复作者账号"):uiText("作者登录")} onClose={()=>{setAuth('');setRecovery('');}}>
      {auth==='account'?<div className="hub-manage-form">
        <p>{username}</p>
        {recovery&&<label>{uiText("一次性恢复码")}<input readOnly value={recovery} onFocus={e=>e.currentTarget.select()}/><small>{uiText("请妥善保存，用于在新设备恢复作品管理权。")}</small></label>}
        {error&&<p className="hub-message hub-error" role="alert">{uiMessage(error)}</p>}
        <div className="hub-actions"><button className="hub-button" disabled={busy} onClick={()=>void run(async()=>{const code=await bridge.authorRecovery();if(!code)throw Error('本机未保存恢复码。');setRecovery(code);})}>{uiText("查看恢复码")}</button><button className="hub-button" disabled={busy} onClick={logout}>{uiText("退出登录")}</button></div>
      </div>:<form className="hub-manage-form" onSubmit={e=>{
        e.preventDefault();
        const values=new FormData(e.currentTarget),name=String(values.get('username')??'');
        const input=auth==='device-recover'?{mode:'recover' as const,username:name,recovery:String(values.get('recovery')??'')}:auth==='legacy'?{mode:'legacy' as const,username:name,password:String(values.get('password')??'')}:{mode:'device' as const,username:name};
        void run(async()=>{setUsername((await bridge.authorSignIn(input)).username);setAuth('');updateAccount(n=>n+1);});
      }}>
        <label>{uiText("用户名")}<input name="username" autoFocus required minLength={2} maxLength={32} autoComplete="username"/></label>
        {auth==='device-recover'&&<label>{uiText("恢复码")}<input name="recovery" required maxLength={24} autoComplete="off"/></label>}
        {auth==='legacy'&&<label>{uiText("原账号密码")}<input name="password" type="password" required minLength={10} maxLength={128} autoComplete="current-password"/></label>}
        {error&&<p className="hub-message hub-error" role="alert">{uiMessage(error)}</p>}
        <div className="hub-actions">
          {auth==='device'?<><button type="button" className="hub-button" onClick={()=>{setError('');setAuth('legacy');}}>{uiText("使用旧密码")}</button><button type="button" className="hub-button" onClick={()=>{setError('');setAuth('device-recover');}}>{uiText("使用恢复码")}</button></>:<button type="button" className="hub-button" onClick={()=>{setError('');setAuth('device');}}>{uiText("返回")}</button>}
          <button className="hub-primary" disabled={busy}>{auth==='device-recover'?uiText("恢复并登录"):uiText("登录")}</button>
        </div>
      </form>}
    </HubModal>}
    {!bridge&&(recovery||auth)&&<section className="hub-card hub-dialog" aria-label={uiText("作者账号")}>
      <div className="hub-row"><h2>{recovery?uiText("保存恢复码"):auth==='signup'?uiText("注册作者账号"):auth==='recover'?uiText("恢复账号"):uiText("作者登录")}</h2><button className="hub-icon" aria-label={uiText("关闭账号面板")} onClick={()=>{setAuth('');setRecovery('');}}><Icon name="close"/></button></div>
      {recovery?<><p>{uiText("请复制并妥善保存。恢复密码后会生成新的恢复码。")}</p><input readOnly value={recovery} aria-label={uiText("一次性恢复码")} onFocus={e=>e.currentTarget.select()}/></>:<form className="hub-form" onSubmit={e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));const endpoint=auth;void run(async()=>{const result=await request('/api/account/'+endpoint,'POST',fields) as {username:string;recovery?:string};setUsername(result.username);setRecovery(result.recovery??'');setAuth('');updateAccount(n=>n+1);});}}>
        <label>{uiText("用户名")}<input name="username" required minLength={2} maxLength={32} autoComplete="username"/></label>
        {auth==='recover'&&<label>{uiText("恢复码")}<input name="recovery" required maxLength={24} autoComplete="off"/></label>}
        <label>{auth==='recover'?uiText("新密码"):uiText("密码")}<input name="password" type="password" minLength={10} maxLength={128} autoComplete={auth==='login'?'current-password':'new-password'} required/></label>
        <div className="hub-actions"><button className="hub-primary" disabled={busy}>{auth==='signup'?uiText("注册"):auth==='recover'?uiText("重设密码"):uiText("登录")}</button><button className="hub-button" type="button" onClick={()=>setAuth(auth==='login'?'signup':'login')}>{auth==='login'?uiText("注册"):uiText("返回登录")}</button>{auth==='login'&&<button className="hub-button" type="button" onClick={()=>setAuth('recover')}>{uiText("恢复账号")}</button>}</div>
      </form>}
    </section>}
    {!suggestionBoard&&<>{publishOpen&&<section className="hub-card hub-dialog" aria-label={uiText("发布作品")}><div className="hub-row"><h2>{update?uiText("发布新版本"):uiText("发布作品")}</h2><button className="hub-icon" aria-label={uiText("关闭发布面板")} disabled={draftBusy} onClick={closePublish}><Icon name="close"/></button></div>
      <form className="hub-form" onSubmit={e=>{e.preventDefault();const cover=new FormData(e.currentTarget).get('cover');void run(async()=>{
        if(!username){signIn();return;}
        const tags=parseTags(tagInput);
        let result:{id:string;warning?:string;fullImagePreview?:boolean};
        if(bridge&&draft){
          const customCover=cover instanceof File&&cover.size>0;
          const attachCover=customCover||images&&selectedImages.includes('world');
          let noThumbnail=false;
          if(customCover)await bridge.shareImage('world',await communityImage(cover),draft.id);
          else if(attachCover&&!draft?.fullImages?.world&&!generated.world){
            try{
              const primary=currentManifest?.primaryId??currentManifest?.levels[0]?.id;
              const thumbnail=await generatePreview?.('world',false,draft.id)??draftImages.world??(primary?draftImages[primary]:undefined);
              if(!thumbnail)throw Error('没有可用的缩略图');
              await bridge.shareImage('world',thumbnail,draft.id);
            }catch{noThumbnail=true;}
          }
          const previews=new Set(images?selectedImages.filter(id=>id!=='world'):[]);
          const missing=draft.manifest.levels.slice(0,12).filter(level=>!draftImages[level.id]);
          if(images&&generatePreview){
            for(const [index,level] of missing.entries()){
              setPreviewProgress(`正在生成关卡缩略图 ${index+1} / ${missing.length}`);
              try{
                if(currentView.current.draftId!==draft.id)throw Error('发布草稿已切换，请重新确认。');
                await bridge.shareImage(level.id,await generatePreview(level.id,true,draft.id),draft.id);
                previews.add(level.id);
              }catch{noThumbnail=true;}
            }
          }
          setPreviewProgress('正在发布作品和关卡缩略图…');
          setReviewPublication(false);
          result=await bridge.publish({title,description,version,tags,id:draft.updateId,draftId:draft.id,images:images||customCover,cover:attachCover,previews:[...previews]});
          if(noThumbnail&&!result.warning)result.warning='作品已上架，部分缩略图生成失败，可在作品详情补传。';
        }
        else{
          if(!file||!metadata)throw Error('请先选择社区分享包');
          result=await webJson(update?workUrl(update.id):'/api/works',{method:update?'PATCH':'POST',headers:{'content-type':'application/gzip','x-work-meta':meta({title,description,version,tags})},body:file});
          if(cover instanceof File&&cover.size)try{await upload(cover,result.id,'world',undefined,result.fullImagePreview===true);}catch{result.warning='作品已上架，封面上传失败，可在详情中补传。';}
        }
        if(modern&&(savedDraft||releaseNotes.trim())){
          try {
            if(releaseNotes.trim()){
              const data=await request('/api/v2/works/'+result.id+'/notes') as {items:{id:string}[]};
              if(!data.items[0])throw Error('Release unavailable');
              await request('/api/v2/works/'+result.id+'/notes','POST',{release:data.items[0].id,changes:releaseNotes});
            }
            if(savedDraft)await request('/api/v2/drafts/'+savedDraft.id,'DELETE');
          }catch{result.warning=uiText('作品已上架，但更新日志或草稿未同步。');}
        }
        onConnectionChange?.(!result.warning?.includes('VPN'));
        setNotice({text:result.warning??'作品已上架。',target:{id:result.id}});
        const sameDraft=currentView.current.draftId===draft?.id;
        if(sameDraft){
          closePublish();
          if(currentView.current.visible&&currentView.current.route===route){setType(currentManifest?.scope==='project'?'projects':'library');setPage(0);show(result.id);}
        }
        refreshAfterChange();
      },'draft');}}>
        {!bridge&&<label>{uiText("社区分享包")}<input type="file" required accept=".gz" onChange={e=>{const next=e.target.files?.[0],ticket=++uploadFileEpoch.current;setFile(null);setMetadata(null);if(next)void readPreview(next).then(v=>{if(ticket!==uploadFileEpoch.current)return;setFile(next);setMetadata(v);if(!title)setTitle(v.levels.length===1?v.levels[0]?.title??v.title:v.title);}).catch(err=>{if(ticket===uploadFileEpoch.current)setError(errorText(err));});}}/></label>}
        {currentManifest&&<div className="hub-preview-note"><b>{label(currentManifest.scope)} · {currentManifest.levels.length}{uiText(" 关")}</b><span>Build {currentManifest.sourceBuild} · {size(draft?.size??file?.size??0)}</span><span>{currentManifest.levels.slice(0,8).map(l=>l.title).join('、')}{currentManifest.levels.length>8?' …':''}</span></div>}
        <label>{uiText("作品名称")}<input required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>{uiText("简介")}<textarea maxLength={800} value={description} onChange={e=>setDescription(e.target.value)}/></label>
        <TagEditor value={tagInput} onChange={setTagInput}/>
        {modern&&<label>{uiText('更新日志（可选）')}<textarea maxLength={3000} value={releaseNotes} onChange={e=>setReleaseNotes(e.target.value)}/></label>}
        <label>{uiText("作品版本")}<input required maxLength={40} value={version} onChange={e=>setVersion(e.target.value)}/></label>
        {draft?.hasSolution&&<p className="hub-muted">{uiText('发布时会附带当前关卡的解法。')}</p>}
        {draft&&<fieldset className="hub-image-choice"><legend>{uiText("生成并选择预览")}</legend>
          <div className="hub-actions"><select aria-label={uiText("要生成的预览")} value={previewLevel} onChange={e=>setPreviewLevel(e.target.value)}><option value="world">{uiText("作品封面")}</option>{draft.manifest.levels.map(level=><option key={level.id} value={level.id}>{level.title}</option>)}</select><button type="button" className="hub-button" disabled={draftBusy} onClick={()=>void run(generateImage,'draft')}>{uiText("生成预览")}</button></div>
          <label className="hub-image-enabled"><input type="checkbox" checked={images} onChange={e=>setImages(e.target.checked)}/>{uiText("公开选中的图片")}</label>
          {Object.keys(draftImages).length>0&&<div className="hub-image-tray">{Object.entries(draftImages).map(([id,src])=><label key={id} className="hub-preview-choice">
            <Cover src={src}/>
            <span className="hub-preview-toggle"><input type="checkbox" aria-label={id==='world'?uiText("选择作品封面"):uiText("选择 {0}", draft.manifest.levels.find(l=>l.id===id)?.title)} checked={selectedImages.includes(id)} disabled={!images||draftBusy} onChange={e=>selectImage(id,e.target.checked)}/><span>{id==='world'?uiText("作品封面"):draft.manifest.levels.find(l=>l.id===id)?.title}</span></span>
          </label>)}</div>}
        </fieldset>}
        <label>{bridge?uiText("自定义封面（可选，默认使用场景缩略图）"):uiText("封面（可选）")}<input name="cover" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setImagePreview(e.target.files?.[0]?URL.createObjectURL(e.target.files[0]):'')}/>{imagePreview&&<Cover src={imagePreview} alt="即将公开的封面"/>}</label>
        {previewProgress&&<p className="hub-message" role="status">{previewProgress}</p>}
        {actionError}
        {reviewPublication&&!vpnHint(error)&&<p className="hub-message" role="status">{uiText("重新发布前，请先查看「我的发布」确认作品状态。")}</p>}
        <div className="hub-actions"><button className="hub-primary" disabled={draftBusy||!currentManifest}>{bridge&&!username?uiText("登录后发布"):uiText("确认发布")}</button>{bridge&&draft&&<button type="button" className="hub-button" disabled={draftBusy} onClick={()=>void run(async()=>{if(await bridge.shareSave(draft.id))setNotice({text:'分享包已保存。'});},'draft')}>{uiText("保存分享包")}</button>}</div>
      </form>
    </section>}
    {playback}
    {preparingSource&&update&&<p className="hub-message" role="status">{uiText('正在读取原关卡的已保存版本…')}</p>}
    {activePreview()}
    {workId&&<><div className="hub-actions"><button className="hub-button" onClick={()=>modern||mine?show(''):selectDirectory(activeDirectory)}>{creator?uiText("‹ 返回我的发布"):uiText("‹ 返回作品列表")}</button>{!modern&&<>{directoryTabs}<HubViewControl columns={columns} onChange={setColumns}/></>}</div>{work?.id===workId?<article className="hub-work hub-card">
      <div className="hub-detail-intro">{thumbnail(work,undefined,'hub-detail-cover')}
      <div className="hub-detail-copy"><h2>{work.title}</h2><p className="hub-muted">{work.localSample?uiText("本机样本 · Steam 原版目录"):uiText("{0} · {1} 发布 · 版本 {2}", work.author, date(work.created,language), work.version)}</p>
      <p className="hub-description">{work.description||uiText("作者未填写简介。")}</p>
      {tagsFor(work)}
      <p className="hub-muted">{label(work.manifest.scope)} · {work.manifest.levels.length}{uiText(" 关 · 游戏 Build ")}{work.manifest.sourceBuild}{!work.localSample&&(uiText(" · 编辑器 {0} · {1}", work.manifest.editorVersion, size(work.size)))}</p>
      {!work.localSample&&<div className="hub-actions">{previewAction(work)}{downloadAction(work)}{playAction(work)}{solutionAction(work)}{work.owner&&<>{(bridge||modern)&&<button className="hub-icon" title={uiText("修改作品信息")} aria-label={uiText("修改作品信息")} onClick={()=>{setError('');setEditingTags(work.tags?.join('，')??'');setEditingInfo(true);}}><Icon name="rename"/></button>}{updateAction(work)}<button className="hub-icon hub-remove" title={uiText("下架")} aria-label={uiText("下架")} disabled={busy} onClick={()=>{if(confirm(uiText("下架此作品？")))void run(async()=>{await request(workUrl(work.id),'DELETE');if(currentView.current.visible&&currentView.current.route===route)show('');setNotice({text:'作品已下架。'});refreshAfterChange(true);});}}><Icon name="trash"/></button></>}{!modern&&!work.owner&&<button className="hub-icon" title={uiText("举报")} aria-label={uiText("举报")} onClick={()=>setReport(v=>!v)}><Icon name="warning"/></button>}</div>}</div></div>
      {visible&&work.owner&&editingInfo&&<HubModal title={uiText("修改作品信息")} onClose={()=>setEditingInfo(false)}>
        <form className="hub-manage-form" onSubmit={event=>{
          event.preventDefault();const data=Object.fromEntries(new FormData(event.currentTarget));
          void run(async()=>{await request(workUrl(work.id),'PATCH',{title:data.title,description:data.description,tags:parseTags(String(data.tags??''))});if(currentView.current.route===route)setEditingInfo(false);setNotice({text:'作品信息已更新。'});refreshAfterChange();});
        }}>
          <label>{uiText("作品名称")}<input name="title" autoFocus required maxLength={100} defaultValue={work.title}/></label>
          <label>{uiText("简介")}<textarea name="description" maxLength={800} defaultValue={work.description}/></label>
          <TagEditor value={editingTags} onChange={setEditingTags}/>
          {error&&<p className="hub-message hub-error" role="alert">{uiMessage(error)}</p>}
          <div className="hub-actions"><button type="button" className="hub-button" onClick={()=>setEditingInfo(false)}>{uiText("关闭")}</button><button className="hub-primary" disabled={busy}>{uiText("保存修改")}</button></div>
        </form>
      </HubModal>}
      {bridge&&work.owner&&work.manifest.scope==='project'&&work.manifest.levels.length>work.previews.length&&<small className="hub-muted">{uiText("展开关卡组后补传这一组缺少的缩略图。")}</small>}
      {work.owner&&<form className="hub-form" onSubmit={e=>{e.preventDefault();const image=new FormData(e.currentTarget).get('image');if(image instanceof File&&image.size)void run(async()=>{await upload(image,work.id,replacement,work.version,work.fullImagePreview===true);changeImages(n=>n+1);refreshAfterChange();setNotice({text:'预览图已更新。'});});}}>
        <label>{uiText("补传或更换预览")}<select value={replacement} onChange={e=>setReplacement(e.target.value)}><option value="world">{uiText("作品封面")}</option>{work.manifest.levels.map(level=><option key={level.id} value={level.id}>{level.title}</option>)}</select></label>
        <label>{uiText("图片文件")}<input name="image" type="file" accept="image/png,image/jpeg,image/webp" required/></label><button className="hub-button" disabled={busy}>{uiText("上传预览")}</button></form>}
      {report&&<form className="hub-form" onSubmit={e=>{e.preventDefault();const reason=new FormData(e.currentTarget).get('reason');void run(async()=>{await request(workUrl(work.id)+'/report','POST',{reason});if(currentView.current.route===route)setReport(false);setNotice({text:'举报已提交。'});});}}><label>{uiText("举报理由")}<textarea name="reason" required maxLength={500}/></label><button className="hub-button" disabled={busy}>{uiText("提交举报")}</button></form>}
      {work.manifest.scope!=='level'&&<section><div className="hub-row hub-work-level-heading"><h3>{uiText("分组和关卡")}</h3>
        {canFilterDirectory&&<button type="button" className="hub-button" onClick={()=>setFullDirectory(open=>!open)}>{fullDirectory?uiText('只看匹配关卡'):uiText('查看全部关卡')}</button>}
      </div>{directory(work,canFilterDirectory&&!fullDirectory)}</section>}
      {modern&&visible&&!work.localSample&&<WorkCommunity key={work.id+':'+(authenticatedAccount?.id??'')} item={work} request={request} account={authenticatedAccount} signIn={signIn} go={navigate} openWork={show} changed={()=>{refreshAfterChange();}}/>}
    </article>:!connectionError&&<p className="hub-message">{uiText("正在加载作品…")}</p>}</>}
    {!workId&&catalogPage&&<>
      {discovery&&!page&&!query.trim()&&!tag&&!difficulty&&choice==='all'&&shelf!=='featured'&&featured.length>0&&<section className="social-featured"><div className="hub-row"><h2>{uiText('编辑精选')}</h2><button className="hub-button" onClick={()=>{setShelf('featured');setPage(0);}}>{uiText('查看全部')}</button></div><div className="social-featured-grid">
        {featured.map(item=><article className="social-featured-card" key={item.id}>{thumbnail(item)}<button className="social-link" onClick={()=>show(item.id)}><strong>{item.title}</strong></button><small>{item.author} · {label(item.manifest.scope)}</small></article>)}
      </div></section>}
      <div className="hub-catalog-controls" ref={catalogToolbar}>
      <div className="hub-catalog-rail">
        {directoryTabs}
        {!modern&&<label className="hub-search"><Icon name="search"/><input aria-label={uiText("搜索社区作品")} placeholder={mine?uiText("搜索自己的作品"):type==='projects'?uiText("搜索工程、关卡、作者或标签"):uiText("搜索关卡、作者或标签")} value={query} onChange={e=>{setQuery(e.target.value);setPage(0);setExpanded({});}}/></label>}
        <div className="hub-rail-tools">
          <HubSelect label={uiText('作品排序')} icon="sort" value={shelf==='featured'?'featured':sort}
            options={sortKeys.map(value=>({value,label:uiText(sortLabels[value])}))} onChange={option=>{
              if(!creator)setShelf(option==='featured'?'featured':'');
              if(option!=='featured')rememberSort(option);
              setPage(0);setExpanded({});
            }}/>
          <HubViewControl columns={columns} onChange={setColumns}/>
          {(modern||tag)&&<button type="button" className="hub-rail-button" aria-expanded={showFilters}
            aria-label={uiText('筛选作品')} title={uiText('筛选作品')} onClick={()=>setShowFilters(open=>!open)}>
            <Icon name="filter" size={17}/><span>{uiText('筛选作品')}</span>
            {(difficulty||tag||creator&&listing)&&<span className="hub-filter-count">{Number(Boolean(difficulty))+Number(Boolean(tag))+Number(Boolean(creator&&listing))}</span>}
          </button>}
        </div>
      </div>
      {showFilters&&(modern||tag)&&<div className="hub-refinements">
        {modern&&creator&&<div className="hub-refinement-control"><span>{uiText('上架状态')}</span>
          <HubSelect label={uiText('上架状态')} value={listing} onChange={value=>{setListing(value);setPage(0);}}
            options={[{value:'',label:uiText('全部状态')},{value:'listed',label:uiText('已上架')},{value:'unlisted',label:uiText('已下架')}]}/></div>}
        {modern&&<div className="hub-refinement-control"><span>{uiText('难度筛选')}</span>
          <HubSelect label={uiText('难度筛选')} value={difficulty} onChange={value=>{setDifficulty(value);setPage(0);}}
            options={[{value:'',label:uiText('全部难度')},...difficultyTags.map(value=>({value,label:uiText(value)}))]}/></div>}
        {modern&&<div className="hub-refinement-control"><span>{uiText('标签筛选')}</span>
          <HubSelect label={uiText('标签筛选')} value={tag} onChange={value=>{setTag(value);setPage(0);}}
            options={[{value:'',label:uiText('全部标签')},...[...new Set([...mechanismTags,...(tag?[tag]:[])])].map(value=>({value,label:uiText(value)}))]}/></div>}
        {tag&&!modern&&<span>{tag}</span>}
        {(difficulty||tag||creator&&listing)&&<button className="hub-rail-button" type="button" onClick={()=>{setDifficulty('');setTag('');setListing('');setPage(0);setExpanded({});}}><Icon name="close" size={14}/>{uiText('清除筛选')}</button>}
      </div>}
      </div>
      <div className={columns?'hub-grid hub-cols-'+columns:'hub-projects'}>{works.map(item=>{
        const match=matchingLevels(item);
        const grouped=item.manifest.scope!=='level';
        const hasStageMatches=grouped&&Boolean(query.trim()&&!match.rootMatch&&match.count);
        const open=grouped&&(expanded[item.id]??hasStageMatches);
        const matchedTitles=hasStageMatches?match.sections.flatMap(section=>section.levels).slice(0,3).map(level=>level.title).join(' · '):'';
        const workStatus=creator&&modern&&item.active===false;
        const metrics=item.stats&&<small>{uiText('{0} 赞 · {1} 评论 · {2} 下载',item.stats.likes,item.stats.comments,item.stats.downloads)}</small>;
        const restore=workStatus&&<button className="hub-button" onClick={()=>void run(async()=>{await request('/api/v2/works/'+item.id+'/status','POST',{active:true});refreshAfterChange(true);})}>{uiText('重新上架')}</button>;
        if(columns)return <HubGridCard key={item.id} title={item.title} cover={thumbnail(item)} onOpen={workStatus?undefined:()=>show(item.id)}
          metadata={<>{workStatus?uiText('已下架'):item.author} · {label(item.manifest.scope)}{grouped&&uiText(" · {0} 关",item.manifest.levels.length)} · {date(sort==='updated'?item.updated:item.created,language)}</>}
          inlineActions={workStatus?restore:modern&&!item.localSample?<>{previewAction(item)}{downloadAction(item)}{playAction(item)}</>:creator&&item.owner&&!item.localSample?<>{solutionAction(item)}{updateAction(item)}</>:solutionAction(item)}
          actions={!workStatus&&!item.localSample&&(modern?(item.hasSolution||creator&&item.owner?<>{solutionAction(item)}{creator&&updateAction(item)}</>:undefined):<>{previewAction(item)}{downloadAction(item)}{playAction(item)}</>)}>{matchedTitles&&<p className="hub-stage-matches" title={matchedTitles}><strong>{uiText('{0} 个匹配关卡',match.count)}</strong><span>{matchedTitles}</span></p>}{tagsFor(item)}{metrics}</HubGridCard>;
        return <article className="hub-project" key={item.id}><div className="hub-project-row hub-project-with-cover">
          {thumbnail(item)}
          <div className="hub-work-summary">
            <button type="button" className="hub-row-toggle" aria-expanded={grouped?open:undefined} onClick={()=>{
              if(workStatus)return;
              if(!grouped){show(item.id);return;}
              if(open){
                for(const [key,job] of thumbnailJobs.current)if(job.work===item.id){job.cancelled=true;thumbnailJobs.current.delete(key);}
                setOpenGroups(old=>({...old,[item.id]:[]}));
              }
              setExpanded(old=>({...old,[item.id]:!open}));
            }}><span className="hub-project-text"><strong>{item.title}</strong><small>{workStatus?uiText('已下架'):item.author} · {label(item.manifest.scope)}{grouped&&uiText(" · {0} 关", item.manifest.levels.length)} · {date(sort==='updated'?item.updated:item.created,language)}{query&&!match.rootMatch&&uiText(" · {0} 个匹配", match.count)}</small></span>{grouped&&<Icon name={open?'down':'chevron'} size={16}/>}</button>
            {tagsFor(item)}{metrics}
          </div>
          <div className="hub-actions hub-community-row-actions">
            {workStatus?restore:<>{(!grouped||modern)&&previewAction(item)}{(!grouped||modern)&&downloadAction(item)}{playAction(item)}
            {modern&&!item.localSample?(Boolean(item.hasSolution&&onWatchSolution||creator&&item.owner)&&<HubActionMenu title={item.title}>{solutionAction(item)}{creator&&updateAction(item)}</HubActionMenu>):<>{solutionAction(item)}{creator&&updateAction(item)}</>}
            <button className="hub-icon" title={mine?uiText("管理作品"):uiText("查看详情")} aria-label={mine?uiText("管理作品"):uiText("查看详情")} onClick={()=>show(item.id)}><Icon name={creator?'settings':'chevron'}/></button></>}
          </div></div>
          {open&&<div className="hub-levels">{directory(item,true)}</div>}
        </article>;
      })}</div>
      {loaded&&!works.length&&(!privateList||username)&&<div className="hub-empty"><Icon name={(modern?choice==='level':type==='library')?'cube':'world'} size={28}/><h2>{uiText(page>0?'这一页没有作品':query||tag||difficulty?'找不到匹配的作品':social.page==='bookmarks'?'还没有收藏作品':social.page==='following'?'还没有关注动态':creator?'没有符合条件的发布':shelf==='featured'?'暂无精选作品':modern&&choice==='all'?'暂无社区作品':(modern?choice==='level':type==='library')?'暂无单关':'暂无社区工程')}</h2>{page>0?<button className="hub-button" type="button" onClick={()=>changeCatalogPage(0)}>{uiText('返回第一页')}</button>:(query||tag||difficulty)&&<button className="hub-button" onClick={()=>{setQuery('');setTag('');setDifficulty('');setPage(0);setExpanded({});}}>{uiText("清除筛选")}</button>}</div>}
      {privateList&&!username?<div className="hub-message hub-row"><span>{uiText(creator?'登录后即可查看和管理自己发布的作品。':'登录后查看自己的收藏及关注动态。')}</span><button type="button" className="hub-button" onClick={signIn}>{uiText('登录')}</button></div>:!loaded&&!connectionError&&<p className="hub-message" role="status">{uiText("正在读取作品…")}</p>}
      {(page>0||more)&&<HubPagination page={page} lastAllowed={pageLimit} more={more} onPage={changeCatalogPage}/>}
    </>}
    </>}
    </section>
  </>;
}
