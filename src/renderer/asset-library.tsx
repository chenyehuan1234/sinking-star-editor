import {uiText, uiLabel, useEditorLanguage} from './language';
import {gateForm,gateForms,gateFormLabel,gatePreferenceKey,gateLibraryGroup,gateLibraryLabel} from '../gate-library';
import {GatePlacementPopover} from './gate-controls';
import {SwitchColorPopover} from './mechanism-color-fields';
import {colorGate,customPressureSwitchStylePreference,legacyGatePlacement} from '../mechanism-placement';
import {colorSwitchSourceKey,configureColorSwitch,defaultMechanismColor,pressureSwitchStyle,pressureSwitchStyles,resolveColorSwitch,switchSource,validMechanismColor} from '../mechanism-color';
import {TerrainPlacementPopover,terrainPlacementNames,type TerrainCardColors} from './terrain-palette-controls';
import type {TerrainPlacementKind} from '../terrain-paint';
import {gateDraft,gateLibraryDraft,gateVisual,configureGate,resolveGate,decodeGateKey,type GateDraft} from '../gate-config';
import {beamColors,beamMount,decodeBeamKey,isBeamColor,resolveBeam} from '../beam-emitter';
import {assetFamilyId} from '../asset-variants';
import {layoutAssets,rememberAssetScroll,restoreAssetScroll,visibleAssetRows} from '../asset-layout';
import{recentPlacement}from'../recent-assets';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';import type{ObjectCatalog,ObjectPreset}from'../catalog-types';
import {scopedAssetFamilies,variantMatches,variantForKey,type AssetFamily,type AssetVariant} from '../asset-variants';
import {catalogPreset,decorationCategories,decorationFamilies,decorationSubgroups,defaultCommonAssets} from '../decoration-assets';
import {Icon,IconButton}from'./studio-ui';import{NativeThumbnail}from'./thumbnails';
export const categories=[['character','角色'],['monster','怪物'],['creature','龙与生物'],['block','方块'],['mechanism','机关'],['terrain','地形'],['world','世界'],['decoration','装饰'],['advanced','组合']];
import{readPref,writePref}from'./local-preferences';
export{readPref,writePref}from'./local-preferences';
import{useLocalMemory}from'./use-local-memory';
import{emptyAssetTab,readAssetBrowser,type AssetTab}from'../ui-memory';
export function recordRecentPlacement(key:string){
 const recent=readPref<string[]>('recent',[]);
 if(recent[0]===key)return;
 writePref('recent',recentPlacement(recent,key));
 window.dispatchEvent(new Event('sstar:recent-assets'));
}
const customGateId='Gate:custom-color',customSwitchId='Switch:custom-color';
type Props={onWaterTile?:()=>void;onTerrain?:(kind:TerrainPlacementKind)=>void;terrainColors?:TerrainCardColors;terrainActive?:string;catalog:ObjectCatalog|null;selected?:string;onChoose:(p:ObjectPreset,drag?:boolean)=>void;onDragEnd?:()=>void;filterType?:string;compact?:boolean;onLibrary?:()=>void};
export function AssetLibrary(props:Props){return <AssetBrowser key={(props.catalog?.sourceHash??'loading')+':'+(props.filterType??'main')+':'+Boolean(props.compact)} {...props}/>;}
function AssetBrowser({onWaterTile,onTerrain,terrainColors,terrainActive,catalog,selected,onChoose,onDragEnd,filterType,compact=false,onLibrary}:Props){
 const language=useEditorLanguage();
 const[terrainPopup,setTerrainPopup]=useState<{kind:TerrainPlacementKind;anchor:HTMLButtonElement}|null>(null);
 const[browse,getBrowse,saveBrowse]=useLocalMemory('assetBrowser:'+(filterType??'main')+':'+compact,v=>readAssetBrowser(v,categories.map(c=>c[0]),Boolean(filterType)));
 const[choices,getChoices,saveChoices]=useLocalMemory('assetVariants0714:'+(catalog?.sourceHash??'loading'),v=>Object.fromEntries(Object.entries(v&&typeof v==='object'?v:{}).filter(([,v])=>typeof v==='string'))as Record<string,string>);
 const[expanded,getExpanded,saveExpanded]=useLocalMemory('assetExpanded0715:'+(catalog?.sourceHash??'loading'),v=>Object.fromEntries(Object.entries(v&&typeof v==='object'?v:{}).filter(([,v])=>v===true))as Record<string,boolean>);
 const gatePrefKey='gatePlacementV2:'+(catalog?.sourceHash??'');
 const[gatePrefs,setGatePrefs]=useState<Record<string,GateDraft>>(()=>readPref(gatePrefKey,{}));
 const[oldGatePrefs]=useState<Record<string,GateDraft>>(()=>readPref('gatePlacementAlpha4:'+(catalog?.sourceHash??''),{}));
 const[gatePopup,setGatePopup]=useState<{preset:ObjectPreset;anchor:DOMRect}|null>(null),[switchColors,setSwitchColors]=useState<DOMRect|null>(null);
 const[color,setColor]=useState(()=>{const saved=readPref('mechanismCustomColor',defaultMechanismColor);return validMechanismColor(saved)?saved:defaultMechanismColor;});
 function changeColor(next:string){setColor(next);writePref('mechanismCustomColor',next);}
 const selectedBeam=decodeBeamKey(selected??'');
 const selectedGate=decodeGateKey(selected??'');
 const selectedBase=selectedGate&&!selectedGate.draft.customColor?selectedGate.key:selected;
 function gateSettings(p:ObjectPreset){if(p.placementValues)return gateDraft(p);const key=gatePreferenceKey(p),oldKey='Gate:'+gateVisual(p)+':'+(gateForm(p)==='up'?'short':gateForm(p));
 const saved=oldGatePrefs[key]??oldGatePrefs[oldKey];return gateLibraryDraft(catalog!,p,gatePrefs[key]??(saved?legacyGatePlacement(p,saved):undefined));}
 function preparedGate(family:AssetFamily,p:ObjectPreset){if(p.type!=='Gate'||!catalog||mode!=='all')return p;try{return configureGate(catalog,p,gateSettings(p));}catch{return p;}}
 function gateChanged(draft:GateDraft){if(!catalog||!gatePopup)return;const p=configureGate(catalog,gatePopup.preset,draft),key=draft.customColor?'custom:'+gateForm(p):gatePreferenceKey(p),next={...gatePrefs,[key]:draft};setGatePrefs(next);writePref(gatePrefKey,next);if(draft.customColor){changeColor(draft.customColor);return;}const active=catalog.presets.find(p=>p.key===selectedBase);if(active?.type==='Gate'&&!decodeGateKey(selected??'')?.draft.customColor&&gateLibraryGroup(active)===gateLibraryGroup(gatePopup.preset))onChoose(p,false);}
 const active=browse.active,category=browse.category,mode=['recent','favorites','common'].includes(active)?active:'all',tab=browse.tabs[active]??emptyAssetTab(),{query}=tab;
 const[size,setSize]=useState(()=>readPref('thumbSize',76)),[favorites,setFavorites]=useState<string[]>(()=>readPref('favorites',[])),[recent,setRecent]=useState<string[]>(()=>readPref('recent',[])),[top,setTop]=useState(0),[extentRevision,resizeRender]=useState(0),[width,setWidth]=useState(600),[height,setHeight]=useState(170);const rememberAfter=useRef(0),restoring=useRef(0),host=useRef<HTMLDivElement>(null),pointer=useRef<{key:string;x:number;y:number;moved:boolean;cancelled:boolean}|null>(null);
 const[storedCommon,getCommon,saveCommon]=useLocalMemory('commonAssets1',v=>Array.isArray(v)?[...new Set(v.filter((key):key is string=>typeof key==='string'))]:null);
 const common=useMemo(()=>storedCommon??(catalog?defaultCommonAssets(catalog):[]),[storedCommon,catalog]);
 useEffect(()=>{if(mode==='common'&&catalog&&storedCommon===null)saveCommon(common);},[mode,catalog,storedCommon,common]);
 const[decoration,setDecoration]=useState(()=>readPref('decorationFilter1',{category:'all',subgroup:''}));
 const browsingDecoration=mode==='all'&&category==='decoration'&&!filterType;
 const subgroups=decoration.category==='architecture'||decoration.category==='landscape'?decorationSubgroups[decoration.category]:[];
 function changeDecoration(category:string,subgroup=''){
  const next={category,subgroup};setDecoration(next);writePref('decorationFilter1',next);
  editTab({scrollTop:0,anchor:undefined,offset:0});
 }
 function toggleCommon(key:string){
  const saved=getCommon()??(catalog?defaultCommonAssets(catalog):[]);
  saveCommon(saved.includes(key)?saved.filter(item=>item!==key):[...saved,key]);
 }
 function changeTab(next:string){const m=getBrowse();saveBrowse({...m,active:next,category:categories.some(c=>c[0]===next)?next:m.category});}
 function editTab(patch:Partial<AssetTab>,render=true){const m=getBrowse();saveBrowse({...m,tabs:{...m.tabs,[m.active]:{...m.tabs[m.active]??emptyAssetTab(),...patch}}},render);}
 function changeQuery(query:string){editTab({query,scrollTop:0,anchor:undefined,offset:0});}
 useEffect(()=>{const move=(e:PointerEvent)=>{const p=pointer.current;if(p&&Math.hypot(e.clientX-p.x,e.clientY-p.y)>5)p.moved=true;},cancel=()=>{if(pointer.current)pointer.current.cancelled=true;},key=(e:KeyboardEvent)=>{if(e.key==='Escape')cancel();};window.addEventListener('pointermove',move);window.addEventListener('blur',cancel);window.addEventListener('keydown',key);return()=>{window.removeEventListener('pointermove',move);window.removeEventListener('blur',cancel);window.removeEventListener('keydown',key);};},[]);
 useEffect(()=>{const el=host.current;if(!el)return;const observer=new ResizeObserver(()=>{if(el.clientWidth&&el.clientHeight){setWidth(el.clientWidth);setHeight(el.clientHeight);resizeRender(n=>n+1);}});observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{const refresh=()=>setRecent(readPref('recent',[]));window.addEventListener('sstar:recent-assets',refresh);return()=>window.removeEventListener('sstar:recent-assets',refresh);},[]);
 const customFamilies=useMemo(()=>{
  if(!catalog||filterType||mode!=='all'||category!=='mechanism')return [];
  const variant=(preset:ObjectPreset,label:string):AssetVariant=>({preset,aliases:[preset],label,details:preset.label,searchText:[preset.label,uiLabel(preset.label),label,uiLabel(label),color,'RGB'].join(' ').toLowerCase()});
  const legacy=gatePrefs.custom;
  const migrated=legacy?{notted:legacy.notted,open:legacy.open,flavor:legacy.flavor,autoChannel:legacy.autoChannel??true}:undefined;
  const gates=gateForms.flatMap(form=>{
   try{const preset=colorGate(catalog,color,gatePrefs['custom:'+form]??migrated,form);return preset?[variant(preset,gateFormLabel(form))]:[];}catch{return [];}
  });
  const switches=pressureSwitchStyles.flatMap(style=>{
   const source=switchSource(catalog,style);return source?[variant(configureColorSwitch(source,color),'样式 '+style)]:[];
  });
  return [{id:customGateId,label:'自选颜色门闸',type:'Gate',category:'mechanism',variants:gates},{id:customSwitchId,label:'自选颜色压力开关',type:'Switch',category:'mechanism',variants:switches}];
 },[catalog,category,color,filterType,gatePrefs,language,mode]);
 const groups=useMemo(()=>{
  const list:(AssetFamily&{preferred?:string})[]=[];
  if(!catalog)return list;
  if(mode==='common')return common.flatMap(key=>{
   let preset:ObjectPreset|undefined;
   try{preset=resolveGate(catalog,key)??resolveColorSwitch(catalog,key)??resolveBeam(catalog,key)??catalogPreset(catalog,key);}catch{return [];}
   if(!preset)return [];
   const details=[preset.label,preset.mesh,preset.template,...preset.tags,...preset.materials].join(' ');
   const variant:AssetVariant={preset,aliases:[preset],label:preset.label,details,searchText:details.toLowerCase()};
   const family={id:'common:'+key,label:preset.label,category:preset.category,type:preset.type,variants:[variant],preferred:key};
   return variantMatches(family,variant,query)?[family]:[];
  });
  if(browsingDecoration)return decorationFamilies(catalog,{...decoration,query,expanded,selected:selectedBase,choices});
  const saved=mode==='recent'?recent:favorites;
  const scope=filterType?'type:'+filterType:mode!=='all'?'non-decoration':'category:'+category;
  const allFamilies=scopedAssetFamilies(catalog,scope,preset=>{
   if(filterType)return preset.type===filterType;
   if(mode!=='all')return preset.category!=='decoration';
   if(category==='creature')return ['Friendly_Dragon','Baby_Dragon','Egg'].includes(preset.type);
   return preset.category===category;
  });
  if(mode!=='all'&&catalog)for(const key of mode==='recent'?recent:favorites){try{const p=resolveGate(catalog,key);if(p){const family=allFamilies.find(f=>f.id===assetFamilyId(p)),variant=family&&(variantForKey(family,decodeGateKey(p.key)?.key)??family.variants[0]);if(family&&variant&&(!filterType||filterType==='Gate')&&variantMatches(family,{...family.variants[0],searchText:family.label+' '+p.values.flavor},query))list.push({...family,label:decodeGateKey(p.key)?.draft.customColor?p.label:family.label,id:family.id+':snapshot:'+key,variants:[{...variant,preset:p,aliases:[p],label:gateFormLabel(gateForm(p))}],preferred:key});}}catch{}}
  if(mode!=='all'&&catalog&&(!filterType||filterType==='Switch'))for(const key of mode==='recent'?recent:favorites){
   try{
    const preset=resolveColorSwitch(catalog,key);
    if(!preset)continue;
    const variant={preset,aliases:[preset],label:preset.label,details:preset.label,searchText:preset.label+' switch RGB'};
    const family={id:key,label:preset.label,type:'Switch',category:'mechanism',variants:[variant],preferred:key};
    if(variantMatches(family,variant,query))list.push(family);
   }catch{}
  }
  if(mode!=='all'&&catalog&&(!filterType||filterType==='Promesst_Light'))for(const key of mode==='recent'?recent:favorites){
   const p=resolveBeam(catalog,key)??catalog.presets.find(p=>p.key===key&&p.type==='Promesst_Light'&&p.parsed);
   if(!p)continue;
   const color=Number(p.signature.color??0),label=isBeamColor(color)?beamColors[color].label:p.label;
   const mount=beamMount(p.signature)==='horizontal'?'水平光束发射器':'竖直光束发射器',details=mount+' · '+label;
   const family={id:assetFamilyId(p)+':snapshot:'+key,label:details,type:p.type,category:p.category,variants:[{preset:p,aliases:[p],label,details,searchText:(details+' '+p.label+' '+p.template).toLowerCase()}],preferred:key};
   if(variantMatches(family,family.variants[0],query))list.push(family);
  }
  for(const family of allFamilies){
   if(family.type==='Promesst_Light'&&mode!=='all')continue;if(filterType&&family.type!==filterType||!filterType&&mode==='all'&&category&&family.category!==category)continue;
   const variants=family.variants.filter(v=>variantMatches(family,v,query));if(!variants.length)continue;
   const order=mode==='recent'?recent:mode==='favorites'?favorites:[],preferred=order.find(key=>variants.some(v=>v.aliases.some(p=>p.key===key)));if(mode!=='all'&&!preferred)continue;
   list.push({...family,variants,preferred});
  }
  if(mode!=='all'&&!filterType){
   for(const family of decorationFamilies(catalog,{include:new Set(saved),expanded,query,choices})){
    const preferred=saved.find(key=>family.variants.some(v=>v.aliases.some(a=>a.key===key)))??family.variants[0].preset.key;
    list.push({...family,preferred});
   }
  }
  for(const family of customFamilies){
   const variants=family.variants.filter(v=>variantMatches(family,v,query));
   if(!variants.length)continue;
   let after=list.length;
   while(after>0&&list[after-1].type!==family.type)after--;
   list.splice(after||list.length,0,{...family,variants});
  }
  if(mode==='recent')list.sort((a,b)=>recent.indexOf(a.preferred!)-recent.indexOf(b.preferred!));return list;
 },[catalog,category,mode,query,favorites,recent,filterType,customFamilies,common,browsingDecoration,decoration,expanded,selectedBase,choices]);
 const columns=Math.max(1,Math.floor((width-12)/(size+12))),rowHeight=Math.max(72,Math.min(size+30,height-2)),variantRowHeight=Math.max(48,Math.min(rowHeight,height-28));
 const layout=useMemo(()=>layoutAssets(groups,columns,rowHeight,expanded,variantRowHeight),[groups,columns,rowHeight,expanded,variantRowHeight]);
 useLayoutEffect(()=>{const el=host.current;if(!el||!catalog||!el.clientWidth||!el.clientHeight||width!==el.clientWidth||height!==el.clientHeight)return;rememberAfter.current=Date.now()+220;const restore=()=>{if(!el.clientHeight||width!==el.clientWidth||height!==el.clientHeight)return;const saved=getBrowse().tabs[active]??emptyAssetTab(),restoreId=++restoring.current;el.scrollTop=restoreAssetScroll(saved,layout.rows,el.scrollHeight-el.clientHeight);setTop(el.scrollTop);requestAnimationFrame(()=>{if(restoring.current===restoreId)restoring.current=0;});};restore();const timer=setTimeout(restore,120);return()=>clearTimeout(timer);},[active,query,catalog,layout,height,width,extentRevision]);
 function toggleFamily(family:AssetFamily){const next=!getExpanded()[family.id],base=layout.rows.find(r=>r.kind==='families'&&r.families.some(f=>f.id===family.id)),nextState={...getExpanded(),[family.id]:next},nextLayout=layoutAssets(groups,columns,rowHeight,nextState,variantRowHeight),target=next?nextLayout.rows.find(r=>family.type==='Gate'&&height<rowHeight+28?r.kind==='variants'&&r.family.id===family.id:r.id==='heading:'+family.id)?.top??base?.top:base?.top;saveExpanded(nextState);if(target!==undefined){editTab(rememberAssetScroll(nextLayout.rows,target),false);requestAnimationFrame(()=>{if(host.current){host.current.scrollTop=target;setTop(host.current.scrollTop);}});}}
 function remember(family:AssetFamily,p:ObjectPreset){saveChoices({...getChoices(),[family.id]:p.key});}
 const lazyCounts=useRef(new WeakMap<AssetFamily,number>());
 const [,refreshCounts]=useState(0);
 function choose(family:AssetFamily,p:ObjectPreset,drag=false){if(family.id===customSwitchId)writePref(customPressureSwitchStylePreference,pressureSwitchStyle(p));remember(family,p);onChoose(p,drag);}
 function renderCard(family:AssetFamily&{preferred?:string},column:number,cardTop:number,cardHeight:number,explicit?:AssetVariant,optionIndex?:number){
  const preferred=mode==='recent'?family.preferred:mode==='favorites'&&!favorites.includes(choices[family.id])?family.preferred:choices[family.id];
  const customSource=family.id===customGateId?(key:string)=>decodeGateKey(key)?.key:family.id===customSwitchId?colorSwitchSourceKey:undefined;
  const variantFor=(key:string|undefined)=>{
   if(!key)return undefined;
   const exact=variantForKey(family,key);
   if(exact||!customSource)return exact;
   const source=customSource(key);
   return source?family.variants.find(variant=>customSource(variant.preset.key)===source):undefined;
  };
  const selectedVariant=variantFor(selectedBase);
  const variant=explicit??selectedVariant??variantFor(preferred)??variantFor(family.preferred)??family.variants[0];
  const original=(family.type==='Gate'||family.type==='Promesst_Light')&&mode==='all'?variant.preset:variant.aliases.find(a=>a.key===selectedBase)??variant.aliases.find(a=>a.key===preferred)??variant.preset;
  const isFavorite=variant.aliases.some(a=>favorites.includes(a.key));
  const isSelected=!family.unavailable&&(explicit?selectedVariant===variant||variant.aliases.some(a=>a.key===selected||selectedBeam&&family.type==='Promesst_Light'&&decodeBeamKey(a.key)?.color===selectedBeam.color&&(beamMount(a.signature)==='horizontal')===(selectedBeam.mount==='horizontal')):selected===original.key||!!selectedVariant);
  const p=preparedGate(family,original),favorite=isFavorite||favorites.includes(p.key);
  const pinned=common.includes(p.key),pinLabel=uiText(pinned?'从常用素材移除':'加入常用素材');
  const count=family.countVariants?lazyCounts.current.get(family):family.variants.length;
  const revealCount=()=>{
   if(explicit||!family.countVariants||lazyCounts.current.has(family))return;
   lazyCounts.current.set(family,family.countVariants());
   refreshCounts(revision=>revision+1);
  };
  return <div onMouseEnter={revealCount} onFocusCapture={revealCount}
   className={'s-asset-card s-family-card '+(explicit?'s-variant-card ':'')+(p.type==='Gate'?'s-gate-card ':'')+(isSelected?'active':'')} style={{position:'absolute',left:6+column*(width-12)/columns,top:cardTop,width:(width-12)/columns-6,height:cardHeight-6}} key={explicit?p.key:family.id} data-family-id={explicit?undefined:family.id} data-parent-family={explicit?family.id:undefined} data-option-index={optionIndex} data-preset-key={p.key}>
   <button disabled={!!family.unavailable} className="s-asset-pick" draggable={false} title={uiLabel(family.unavailable??variant.details)} onClick={()=>{const down=pointer.current;pointer.current=null;if(down&&(down.moved||down.cancelled))return;choose(family,p);}} onPointerDown={e=>{if(e.button===0&&!compact){pointer.current={key:p.key,x:e.clientX,y:e.clientY,moved:false,cancelled:false};choose(family,p,true);}}} onDragStart={e=>{e.dataTransfer.setData('application/x-sstar-preset',p.key);e.dataTransfer.effectAllowed='copy';choose(family,p,true);}} onDragEnd={onDragEnd}><NativeThumbnail preset={p} visible={cardTop+cardHeight>top&&cardTop<top+height}/><span>{explicit&&p.type==='Gate'?variant.label.split(' · ').map((part,i)=><React.Fragment key={i}>{i>0&&<br/>}{uiLabel(part)}</React.Fragment>):explicit?uiLabel(variant.label):p.type==='Gate'&&family.label!=='自选颜色门闸'&&language==='zh-CN'?family.label.replace('普通门闸 · ','').replace('怪物门闸 · ','')+(family.label.startsWith('怪物')?'怪物门':'门闸'):uiLabel(family.label)}</span></button>
   <button className={'s-card-star '+(favorite?'saved':'')} aria-label={favorite?uiText("取消收藏"):uiText("收藏素材")} title={uiText("收藏当前变体")} onClick={()=>{const aliases=new Set(variant.aliases.map(a=>a.key)),next=favorite?favorites.filter(k=>k!==p.key&&!aliases.has(k)):[...favorites,p.key];setFavorites(next);writePref('favorites',next);}}><Icon name="star" size={12}/></button>
   {(p.type==='Gate'||family.id===customSwitchId)&&!family.unavailable&&<button type="button" className="s-gate-config-button" title={uiText("{0} · {1} · 放置参数", uiLabel(family.label), uiLabel(variant.label))} aria-label={uiText("{0} · {1}放置参数", uiLabel(family.label), uiLabel(variant.label))} onPointerDown={e=>{e.stopPropagation();pointer.current=null;}} onClick={e=>{e.stopPropagation();window.dispatchEvent(new Event('sstar:cancel-gesture'));const anchor=e.currentTarget.getBoundingClientRect();if(p.type==='Gate')setGatePopup({preset:original,anchor});else setSwitchColors(anchor);}}><Icon name="settings" size={12}/></button>}
   {!filterType&&!family.unavailable&&<button type="button" className="s-card-pin" aria-pressed={pinned} title={pinLabel} aria-label={pinLabel} onClick={()=>toggleCommon(p.key)}><Icon name={pinned?mode==='common'?'close':'check':'plus'} size={12}/></button>}
   {!explicit&&(family.moreVariants||family.variants.length>1)&&<button type="button" className="s-variant-button" data-variant-count={count} aria-label={(expanded[family.id]?uiText("收起"):uiText("展开"))+uiLabel(family.label)+uiText("变体")} aria-expanded={!!expanded[family.id]} title={`${expanded[family.id]?uiText("收起"):uiText("展开")} ${count===undefined?'':count+uiText(" 种配置 · 当前：")}${uiLabel(variant.label)}`} onPointerDown={e=>{e.stopPropagation();pointer.current=null;}} onClick={e=>{e.stopPropagation();toggleFamily(family);}}><span style={{display:'inline-flex',transform:expanded[family.id]?'rotate(180deg)':undefined}}><Icon name="down" size={13}/></span></button>}
   {!explicit&&<small className="s-family-count" data-unavailable={family.unavailable?true:undefined}>{family.unavailable?uiText("不可用"):count===undefined?null:p.type==='Gate'?uiText("{0} 款",count):uiText("{0} 种",count)}</small>}{p.placement==='assembly'&&<span className="s-assembly" title={uiText("原生关联组合")}><Icon name="link" size={12}/></span>}
  </div>;
 }
 return <div className={'s-assets '+(compact?'compact':'')}><header className="s-assets-header"><span className="s-panel-title">{uiText("素材")}</span><nav>{!filterType&&<button className={mode==='recent'?'active':''} onClick={()=>changeTab('recent')}>{uiText("最近使用")}</button>}{!filterType&&<button className={mode==='common'?'active':''} onClick={()=>changeTab('common')}>{uiText('常用素材')}</button>}{onLibrary&&<button onClick={onLibrary}>{uiText("我的组合")}</button>}{!filterType&&categories.map(([key,label])=><button key={key} className={mode==='all'&&category===key?'active':''} onClick={()=>changeTab(key)}>{uiText(label)}</button>)}</nav><div className="s-search"><Icon name="search"/><input aria-label={uiText("搜索素材")} placeholder={uiText("搜索素材及变体…")} value={query} onChange={e=>changeQuery(e.target.value)}/></div><IconButton icon="star" label="收藏素材" active={mode==='favorites'} onClick={()=>changeTab(mode==='favorites'?(filterType?'filtered':category):'favorites')}/><input className="s-thumb-size" aria-label={uiText("素材缩略图大小")} title={uiText("素材缩略图大小")} type="range" min="56" max="112" step="8" value={size} onChange={e=>{setSize(Number(e.target.value));writePref('thumbSize',Number(e.target.value));}}/><span className="s-count" title={uiText("基础素材数量")}>{groups.length}</span></header>
 {switchColors&&<SwitchColorPopover color={color} anchor={switchColors} onChange={changeColor} onClose={()=>setSwitchColors(null)}/>}
 {browsingDecoration&&<div className="s-decoration-filter">
  <select aria-label={uiText('装饰分类')} value={decoration.category} onChange={e=>changeDecoration(e.currentTarget.value)}>
   {decorationCategories.map(([id,label])=><option key={id} value={id}>{uiText(label)}</option>)}
  </select>
  {subgroups.length>0&&<select aria-label={uiText('装饰细分类')} value={decoration.subgroup} onChange={e=>changeDecoration(decoration.category,e.currentTarget.value)}>
   <option value="">{uiText('全部')}</option>
   {subgroups.map(([id,label])=><option key={id} value={id}>{uiText(label)}</option>)}
  </select>}
 </div>}
 {onTerrain&&!filterType&&((mode==='all'&&category==='terrain')||mode==='recent'||mode==='favorites'||mode==='common')&&<div className="s-terrain-cards">
  {onWaterTile&&(mode==='all'||(mode==='common'?common:mode==='recent'?recent:favorites).includes('terrain:waterTile'))&&(!query||'水格子 单格水 water'.includes(query.toLowerCase()))&&
   <div className="s-terrain-card"><button className="s-terrain-card-pick" aria-pressed={terrainActive==='waterTile'} onClick={()=>{recordRecentPlacement('terrain:waterTile');onWaterTile();}}>
    <span className="s-terrain-card-icon s-water-tile-icon"><Icon name="flow" size={24}/></span><span>{uiText('水格子')}</span>
   </button><div className="s-terrain-card-actions"><button type="button" aria-label={uiText('加入或移出常用素材')} aria-pressed={(storedCommon??common).includes('terrain:waterTile')} onClick={()=>toggleCommon('terrain:waterTile')}><Icon name={mode==='common'?'close':'plus'} size={12}/></button></div></div>}
  {(['floor','wall'] as const).filter(kind=>(mode==='all'||(mode==='common'?common:mode==='recent'?recent:favorites).includes('terrain:'+kind))&&(!query||(kind==='floor'?'地板 地面 水平铺设':'墙体 墙面 竖直砌墙').includes(query))).sort((a,b)=>mode==='recent'?recent.indexOf('terrain:'+a)-recent.indexOf('terrain:'+b):0).map(kind=>{
    const key='terrain:'+kind,name=terrainPlacementNames[kind],custom=terrainColors?.placement[kind],color=custom??terrainColors?.defaults[kind];
    return <div className="s-terrain-card" key={kind}>
      <button className="s-terrain-card-pick" onClick={()=>onTerrain(kind)} aria-pressed={terrainActive===kind} title={uiText("左键拖动添加 · 右击删一格／右拖擦除 · 中键取样")}>
        <span className="s-terrain-card-icon" style={{color}}><Icon name={kind==='floor'?'floor':'cube'} size={24}/></span>
        <span>{name}</span><small>{custom?custom.toUpperCase():uiText("关卡默认色")}</small>
      </button>
      <div className="s-terrain-card-actions">
        {terrainColors&&<button type="button" aria-label={uiText("{0}放置参数", name)} aria-haspopup="dialog" aria-expanded={terrainPopup?.kind===kind} title={uiText("{0}放置参数", name)} onClick={e=>{
          pointer.current=null;
          window.dispatchEvent(new Event('sstar:cancel-gesture'));
          setTerrainPopup({kind,anchor:e.currentTarget});
        }}><Icon name="settings" size={13}/></button>}
        {!filterType&&<button type="button" aria-label={uiText('加入或移出常用素材')} aria-pressed={(storedCommon??common).includes(key)} onClick={()=>toggleCommon(key)}><Icon name={mode==='common'?'close':'plus'} size={12}/></button>}
        <button type="button" aria-label={uiText("收藏{0}", name)} aria-pressed={favorites.includes(key)} title={uiText("收藏{0}", name)} onClick={()=>{
          const next=favorites.includes(key)?favorites.filter(k=>k!==key):[...favorites,key];
          setFavorites(next);
          writePref('favorites',next);
        }}><Icon name="star" size={13}/></button>
      </div>
    </div>;
  })}
 </div>}
 {terrainPopup&&terrainColors&&<TerrainPlacementPopover {...terrainPopup} colors={terrainColors} onClose={()=>setTerrainPopup(null)}/>}
 <div className="s-asset-grid" ref={host} onWheelCapture={()=>{rememberAfter.current=0;}} onPointerDownCapture={()=>{rememberAfter.current=0;}} onKeyDownCapture={()=>{rememberAfter.current=0;}} onScroll={e=>{if((e.nativeEvent.isTrusted&&(restoring.current||Date.now()<rememberAfter.current))||width!==e.currentTarget.clientWidth||height!==e.currentTarget.clientHeight||!e.currentTarget.clientWidth||!e.currentTarget.clientHeight||e.currentTarget.closest('[inert]'))return;const scrollTop=e.currentTarget.scrollTop;setTop(scrollTop);editTab(rememberAssetScroll(layout.rows,scrollTop),false);}}><div style={{height:layout.height,position:'relative'}}>{visibleAssetRows(layout.rows,top-rowHeight,top+height+rowHeight).map(row=>row.kind==='heading'?<div key={row.id} className="s-inline-variant-heading" style={{position:'absolute',top:row.top,left:6,right:6,height:row.height}}><strong>{uiLabel(row.family.label)}</strong><small>{row.family.variants.length}{uiText(" 种配置")}</small><button type="button" onClick={()=>toggleFamily(row.family)}>{uiText("收起")}</button></div>:row.kind==='families'?row.families.map((family,i)=>renderCard(family,i,row.top,row.height)):row.variants.map((variant,i)=>renderCard(row.family,i,row.top,row.height,variant,row.family.variants.indexOf(variant))))}</div>{!groups.length&&<div className="s-empty">{catalog?mode==='recent'&&!recent.length?uiText("成功放置素材后会出现在这里"):uiText("没有匹配的素材或变体"):uiText("正在读取原生素材…")}</div>}</div>{gatePopup&&catalog&&<GatePlacementPopover preset={gatePopup.preset} catalog={catalog} value={gateSettings(gatePopup.preset)} anchor={gatePopup.anchor} onChange={gateChanged} onClose={()=>setGatePopup(null)}/>}</div>;
}
