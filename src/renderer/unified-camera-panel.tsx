import {uiText, useEditorLanguage} from './language';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {CameraConfig,CameraObjectRequest,LevelView,Vec3} from '../shared';
import type {CameraPlan} from '../editor-organization';
import {CameraInspector} from './camera-inspector';import {CameraRegionsPanel} from './camera-regions-panel';
import {CameraPanelSection} from './camera-panel-section';import {VirtualList} from './virtual-list';
import {BufferInput} from './studio-inspector';import {Icon,IconButton,typeLabel} from './studio-ui';
import {cameraViewGivers} from '../camera-switching';
import {cameraNumber,cameraPanelState,cameraPanelSelection,cameraUsage,filterPanelCameras,type CameraPanelSection as Section,type CameraPanelState} from '../camera-panel-state';

type Props={screenSettings?:React.ReactNode;context:string;editSource?:'camera'|'screen';room?:[number,number];level:LevelView|null;config?:CameraConfig;plan?:CameraPlan;onPlanChange:(p:CameraPlan|undefined)=>void;cameraId:number;onCameraId:(id:number)=>void;editing:boolean;onExit:()=>void;onChange:(c:CameraConfig)=>void;onPreview:(c:CameraConfig|null)=>void;regionsActive:boolean;onRegionsActive:(v:boolean)=>void;selected:number;onSelect:(id:number)=>void;onPatch:(id:number,v:Record<string,number|string|boolean>,preview?:boolean)=>void;onAction:(r:CameraObjectRequest)=>void;onEdit:(id:number)=>void;onInspect:(id:number)=>void;onTool:(tool:string)=>void;probing:boolean;onProbing:(v:boolean)=>void;probe:Vec3|null;busy:boolean;layer:number};
function read(key:string){try{return cameraPanelState(JSON.parse(localStorage.getItem(key)??'null'));}catch{return cameraPanelState();}}
export function UnifiedCameraPanel(p:Props){
 useEditorLanguage();
 const key='sstar-camera-panel:'+p.context,[ui,setUi]=useState(()=>read(key)),[creating,setCreating]=useState(false),[deleting,setDeleting]=useState(false);
 const root=useRef<HTMLDivElement>(null),detail=useRef<HTMLElement>(null),menu=useRef<HTMLSpanElement>(null),restored=useRef(false),scrollRestored=useRef(false),live=useRef(ui),scroll=useRef(ui.scroll),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 live.current=ui;
 function persist(){clearTimeout(timer.current);try{localStorage.setItem(key,JSON.stringify({...live.current,scroll:scroll.current}));}catch{}}
 useEffect(()=>{timer.current=setTimeout(persist,150);return()=>clearTimeout(timer.current);},[ui]);
 useEffect(()=>()=>persist(),[]);
 useEffect(()=>{const reveal=()=>{setUi(u=>({...u,open:{...u.open,regions:true}}));requestAnimationFrame(()=>root.current?.querySelector('[data-camera-section=regions]')?.scrollIntoView({block:'nearest'}));};window.addEventListener('sstar:camera-regions',reveal);return()=>window.removeEventListener('sstar:camera-regions',reveal);},[]);
 const cameras=p.level?.camera?.controls??[],regions=p.level?.camera?.regions??[],region=regions.find(r=>r.id===p.selected);
 const selection=cameraPanelSelection(p.level?.camera,region?{kind:'region',id:region.id}:p.cameraId?{kind:'camera',id:p.cameraId}:null),camera=selection?.kind==='camera'?cameras.find(c=>c.id===selection.id):undefined;
 function change(patch:Partial<CameraPanelState>){setUi(u=>({...u,...patch}));}
 function fold(id:Section,open:boolean){setUi(u=>({...u,open:{...u.open,[id]:open}}));if(id==='regions'&&!open&&(p.regionsActive||p.probing)){p.onRegionsActive(false);p.onProbing(false);}}
 useEffect(()=>{if(!p.level?.camera||restored.current)return;restored.current=true;if(p.editing||p.selected||p.cameraId)return;const chosen=cameraPanelSelection(p.level.camera,ui.selection);if(chosen?.kind==='region')p.onSelect(chosen.id);else if(chosen)p.onCameraId(chosen.id);},[p.level?.camera]);
 useEffect(()=>{if(!restored.current||(!p.cameraId&&!p.selected))return;const next=region?{kind:'region' as const,id:region.id}:selection;if(next?.kind!==live.current.selection?.kind||next?.id!==live.current.selection?.id){setDeleting(false);change({selection:next});}},[selection?.kind,selection?.id,region?.id]);
 useEffect(()=>{if(!p.editing&&!region&&!p.regionsActive)return;setUi(u=>({...u,...p.editing?{search:false}:{},open:{...u.open,[region||p.regionsActive?'regions':'list']:true}}));if(p.editing)requestAnimationFrame(()=>detail.current?.scrollIntoView({block:'nearest'}));},[p.editing,p.cameraId,region?.id,p.editSource,p.regionsActive]);
 useLayoutEffect(()=>{if(scrollRestored.current||!p.level?.camera)return;scrollRestored.current=true;const frame=requestAnimationFrame(()=>{if(root.current)root.current.scrollTop=scroll.current;});return()=>cancelAnimationFrame(frame);},[p.level?.camera]);
 useEffect(()=>{if(!creating)return;const down=(e:PointerEvent)=>{if(!menu.current?.contains(e.target as Node))setCreating(false);},escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopImmediatePropagation();setCreating(false);}};window.addEventListener('pointerdown',down,true);window.addEventListener('keydown',escape,true);return()=>{window.removeEventListener('pointerdown',down,true);window.removeEventListener('keydown',escape,true);};},[creating]);
 const items=filterPanelCameras(cameras,ui.search?ui.query:''),incoming=p.level?.camera?.references?.filter(r=>r.targetId===camera?.id&&r.sourceId!==camera?.id)??[],givers=p.level?cameraViewGivers(p.level).filter(g=>g.cameras.some(c=>c.id===camera?.id)):[];
 const shared=p.editing&&p.editSource==='screen',settings={objectEditing:!shared,room:p.room,level:p.level,config:p.config,selectedId:camera?.id??p.cameraId,onChange:p.onChange,onPreview:p.onPreview,plan:p.plan,onPlanChange:p.onPlanChange};
 function choose(id:number){setDeleting(false);p.onCameraId(id);}
 function patch(values:Record<string,number|string|boolean>){if(camera)p.onPatch(camera.id,values);}
 const actions=<><IconButton icon="search" label="搜索镜头" active={ui.search} onClick={()=>{change({search:!ui.search});fold('list',true);}}/><span ref={menu} className="s-camera-create"><IconButton icon="plus" label="新建镜头" active={creating} disabled={p.busy} onClick={()=>{setCreating(v=>!v);fold('list',true);}}/>{creating&&<div className="s-camera-create-menu" role="group" aria-label={uiText("新建镜头类型")}>{(['main','aux','overview'] as const).map(kind=><button key={kind} aria-label={uiText("新建")+({main:'正常游玩镜头',aux:'额外视角',overview:'地图总览镜头'}[kind])} onClick={()=>{setCreating(false);p.onAction({action:'create',kind:kind==='overview'?'overview':'play',...(kind==='aux'?{role:'aux' as const,sourceId:camera&&!camera.overview?camera.id:cameras.find(c=>c.primary&&!c.overview)?.id}:{}),position:[0,0,p.layer]});}}>{({main:'正常游玩镜头',aux:'额外视角',overview:'地图总览镜头'}[kind])}</button>)}</div>}</span></>;
 return <div ref={root} className="s-inspector-scroll s-camera-panel" aria-label={uiText("镜头设置")} onScroll={e=>{if(!e.currentTarget.clientHeight)return;scroll.current=e.currentTarget.scrollTop;clearTimeout(timer.current);timer.current=setTimeout(persist,200);}}><div className="s-inspector-content s-unified-camera">
 <CameraInspector {...settings} screenSettings={p.screenSettings} section="rules" open={ui.open.rules} onOpen={v=>fold('rules',v)} screenOpen={ui.open.screen} onScreenOpen={v=>fold('screen',v)}/>
 <CameraPanelSection id="list" title={uiText("镜头清单")} count={cameras.length} open={ui.open.list} onOpen={v=>fold('list',v)} actions={actions}>
 {ui.search&&<input className="s-camera-search" aria-label={uiText("搜索镜头名称用途或编号")} placeholder={uiText("搜索名称、用途或编号")} value={ui.query} onChange={e=>change({query:e.target.value})}/>}
 {items.length?<VirtualList label={uiText("镜头清单")} items={items} height={192} rowHeight={46} revealIndex={items.findIndex(c=>c.id===camera?.id)} revealKey={camera?.id} render={item=><div className={'s-camera-list-row '+(item.id===camera?.id?'active':'')} data-camera-row={item.id}><button className="s-camera-list-select" onClick={()=>choose(item.id)} onDoubleClick={()=>{if(!p.busy)p.onEdit(item.id);}} aria-pressed={item.id===camera?.id} title={uiText("{0} · #{1} · 双击进入取景 · 摄影机 Z {2}", item.name, item.id, cameraNumber(item.position[2]))}><Icon name="eye" size={14}/><span><strong>{item.name}</strong><small>{cameraUsage(item)}</small></span></button>{item.id===camera?.id&&<span className="s-camera-row-actions"><IconButton icon="copy" label="复制所选镜头" disabled={p.busy} onClick={()=>p.onAction({action:'clone',id:item.id,offset:[2,0,0]})}/><IconButton icon="trash" label="删除所选镜头" disabled={p.busy} onClick={()=>setDeleting(v=>!v)}/></span>}</div>}/>:<p className="s-muted">{cameras.length?uiText("没有匹配的镜头，缩短搜索词或清除搜索。"):uiText("此关没有可用相机，请点 ＋ 新建镜头。")}</p>}
 </CameraPanelSection>
 {camera&&<section ref={detail} className="s-camera-current" data-selected-camera={camera.id}><header><span><small>{uiText("当前镜头 · ")}{cameraUsage(camera)}</small><strong title={camera.name}>{camera.name}</strong></span><button className="s-camera-edit-primary" disabled={p.busy} onClick={()=>{if(p.editing)p.onExit();else p.onEdit(camera.id);}}>{p.editing?uiText("完成镜头编辑"):uiText("编辑取景")}</button></header>
 {shared&&<p className="s-camera-context" role="status">{uiText("正在编辑分屏 (")}{p.room?.join(', ')??'0, 0'}{uiText(") · 整套分屏共用这套取景")}</p>}
 {deleting&&<div className="s-warning" role="alert">{uiText("关联卷轴 ")}{givers.length}{uiText(" 个，原生引用 ")}{incoming.length}{uiText(" 处。受保护的关联会阻止删除。")}<button onClick={()=>{setDeleting(false);p.onAction({action:'delete',id:camera.id});}}>{uiText("删除并解除相机引用")}</button><button onClick={()=>setDeleting(false)}>{uiText("取消")}</button></div>}
 <CameraInspector {...settings} section="parameters" open={ui.open.parameters} onOpen={v=>fold('parameters',v)}/>
 <CameraInspector {...settings} section="links" open={ui.open.links} onOpen={v=>fold('links',v)}>
 <label className="s-field">{uiText("名称")}<BufferInput type="text" label={uiText("原生相机对象名称")} value={camera.name} onCommit={name=>patch({entity_name:name})}/></label>
 {camera.overview?<p className="s-muted">{uiText("用途：地图总览。是否解锁由卷轴及原版规则决定。")}</p>:<label className="s-field">{uiText("镜头用途")}<select aria-label={uiText("镜头用途")} value={camera.primary?'main':'aux'} onChange={e=>patch({minus_one_if_not_primary:e.target.value==='main'?0:-1})}><option value="main">{uiText("正常游玩")}</option><option value="aux">{uiText("额外视角 · 可由卷轴解锁")}</option></select></label>}
 {(['position_id','look_at_id'] as const).map((field,i)=><label className="s-field" key={field}>{i?uiText("观察目标引用"):uiText("位置锚点引用")}<select aria-label={i?uiText("镜头观察目标"):uiText("镜头位置锚点")} value={(i?camera.lookAtId:camera.positionId)??0} onChange={e=>patch({[field]:Number(e.target.value)})}><option value="0">{uiText("无固定引用")}</option>{p.level?.entities.filter(e=>['Marker','Camera_Control'].includes(e.type)||e.id===(i?camera.lookAtId:camera.positionId)).map(e=><option key={e.id} value={e.id}>{cameras.find(c=>c.id===e.id)?.name??typeLabel(e.type)+' #'+e.id}</option>)}</select></label>)}
 <p className="s-muted">{uiText("关联卷轴：")}{givers.length}</p>{givers.map(g=><button className="s-text-button" key={g.id} onClick={()=>p.onInspect(g.id)}>{uiText("查看视角卷轴 #")}{g.id}</button>)}<details><summary>{uiText("引用此镜头 · ")}{incoming.length}</summary>{incoming.map((r,i)=><p className="s-muted" key={i}>#{r.sourceId} · {r.field}</p>)}</details>
 </CameraInspector></section>}
 {p.level?.camera?.layers?.length?<details className="s-camera-native-layers">
  <summary>{uiText("原版分层 · ")}{p.level.camera.layers.length}{uiText(" 层")}</summary>
  {p.level.camera.layers.map(layer=><p key={layer.kind}>
    <strong>{{ground:'地面',underground:'地下',sky:'天空'}[layer.kind]}</strong>
    {uiText(" · 基准 Z ")}{layer.baseZ??uiText("原版默认")}
    {layer.kind!=='ground'&&uiText(" · 分界 Z ")}{layer.kind!=='ground'&&(layer.boundaryZ??uiText("原版默认"))}
    {' · '}{cameras.find(camera=>camera.id===layer.cameraId)?.name??uiText("镜头归属待确认")}
  </p>)}
 </details>:null}
 <CameraPanelSection id="regions" title={uiText("特殊控制区域")} count={regions.length} open={ui.open.regions} onOpen={v=>fold('regions',v)}>{ui.open.regions&&<CameraRegionsPanel level={p.level} config={p.config} selected={region?.id??0} onSelect={p.onSelect} onPatch={p.onPatch} onAction={p.onAction} onTool={p.onTool} active={p.regionsActive} onActive={p.onRegionsActive} probing={p.probing} onProbing={p.onProbing} probe={p.probe} busy={p.busy} layer={p.layer}/>}</CameraPanelSection>
 <CameraPanelSection id="help" title={uiText("使用说明")} open={ui.open.help} onOpen={v=>fold('help',v)}><p className="s-muted">{uiText("镜头清单选择相机，“编辑取景”使用主画布调整。分屏黄框的入口编辑所选屏，其他屏共用取景；“布局分屏”调整网格范围。")}</p><p className="s-muted">{uiText("额外视角与地图总览都可以由卷轴解锁。用途不代表自动获得；卷轴属性提供对应关联入口。同层放置多台主镜头不会自动形成房间角度切换。")}</p><p className="s-muted">{uiText("特殊控制区域用于观察高度、分屏限制和总览覆盖，不是额外摄影机。进入任意区域自动切到指定角度的机制不在本次新增。")}</p><p className="s-muted">{uiText("六轴编辑、方向立方体、取点及撤销保留；原生规则分屏的运行限制仍需隔离试玩核对。F1 查看完整指南。")}</p></CameraPanelSection>
 </div></div>;
}
