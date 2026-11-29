import {uiText, useEditorLanguage} from './language';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {CameraConfig,CameraObjectRequest,LevelView,Vec3} from '../shared';
import type {CameraPlan} from '../editor-organization';
import {CameraInspector} from './camera-inspector';import {CameraRegionsPanel} from './camera-regions-panel';
import {CameraPanelSection} from './camera-panel-section';import {VirtualList} from './virtual-list';
import {BufferInput} from './studio-inspector';import {Icon,IconButton,typeLabel} from './studio-ui';
import {cameraViewGivers} from '../camera-switching';
import {screenLayout} from '../camera-layout';
import {cameraLayerLabels} from '../camera-layers';
import {CameraLayerSettingsPanel} from './camera-layer-settings';
import {OverviewSettings} from './overview-settings';
import {cameraDisplayName,cameraNumber,cameraPanelState,cameraPanelSelection,cameraUsage,filterPanelCameras,type CameraPanelSection as Section,type CameraPanelState} from '../camera-panel-state';

type Props={screenSettings?:React.ReactNode;context:string;editSource?:'camera'|'screen';room?:[number,number];level:LevelView|null;config?:CameraConfig;plan?:CameraPlan;onPlanChange:(p:CameraPlan|undefined)=>void;cameraId:number;onCameraId:(id:number)=>void;editing:boolean;onExit:()=>void;onChange:(c:CameraConfig)=>void;onPreview:(c:CameraConfig|null)=>void;regionsActive:boolean;onRegionsActive:(v:boolean)=>void;selected:number;onSelect:(id:number)=>void;onPatch:(id:number,v:Record<string,number|string|boolean>,preview?:boolean)=>void;onAction:(r:CameraObjectRequest)=>Promise<boolean>;onEdit:(id:number)=>void;onInspect:(id:number)=>void;onTool:(tool:string)=>void;probing:boolean;onProbing:(v:boolean)=>void;probe:Vec3|null;busy:boolean;layer:number;layerEditing:boolean};
function read(key:string){try{return cameraPanelState(JSON.parse(localStorage.getItem(key)??'null'));}catch{return cameraPanelState();}}
export function UnifiedCameraPanel(p:Props){
 const language=useEditorLanguage();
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
 useEffect(()=>{if(!p.editing&&!region&&!p.regionsActive)return;setUi(u=>({...u,...p.editing?{search:false}:{},open:{...u.open,[region||p.regionsActive?'regions':p.editSource==='screen'?'parameters':'list']:true}}));if(p.editing)requestAnimationFrame(()=>detail.current?.scrollIntoView({block:'nearest'}));},[p.editing,p.cameraId,region?.id,p.editSource,p.regionsActive]);
 useLayoutEffect(()=>{if(scrollRestored.current||!p.level?.camera)return;scrollRestored.current=true;const frame=requestAnimationFrame(()=>{if(root.current)root.current.scrollTop=scroll.current;});return()=>cancelAnimationFrame(frame);},[p.level?.camera]);
 useEffect(()=>{if(!creating)return;const down=(e:PointerEvent)=>{if(!menu.current?.contains(e.target as Node))setCreating(false);},escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopImmediatePropagation();setCreating(false);}};window.addEventListener('pointerdown',down,true);window.addEventListener('keydown',escape,true);return()=>{window.removeEventListener('pointerdown',down,true);window.removeEventListener('keydown',escape,true);};},[creating]);
 const items=filterPanelCameras(cameras,ui.search?ui.query:'',language),incoming=p.level?.camera?.references?.filter(r=>r.targetId===camera?.id&&r.sourceId!==camera?.id)??[],givers=p.level?cameraViewGivers(p.level).filter(g=>g.cameras.some(c=>c.id===camera?.id)):[];
 const shared=p.editing&&p.editSource==='screen',settings={objectEditing:!shared,room:p.room,level:p.level,config:p.config,selectedId:camera?.id??p.cameraId,onChange:p.onChange,onPreview:p.onPreview,plan:p.plan,onPlanChange:p.onPlanChange};
 const screens=!!p.level&&screenLayout(p.level,p.config).enabled;
 const splitOverview=screens&&camera?.overview;
 const currentLayer=p.level?.camera?.layers?.find(layer=>layer.cameraId===camera?.id);
 const managedLayer=p.config?.mode==='screens'&&Object.values(p.config.layerSettings??{}).some(layer=>layer?.cameraId===camera?.id);
 function choose(id:number){setDeleting(false);p.onCameraId(id);}
 function patch(values:Record<string,number|string|boolean>){if(camera)p.onPatch(camera.id,values);}
 const actions=<><IconButton icon="search" label="搜索镜头" active={ui.search} onClick={()=>{change({search:!ui.search});fold('list',true);}}/><span ref={menu} className="s-camera-create"><IconButton icon="plus" label="新建镜头" active={creating} disabled={p.busy} onClick={()=>{setCreating(v=>!v);fold('list',true);}}/>{creating&&<div className="s-camera-create-menu" role="group" aria-label={uiText("新建镜头类型")}>{(['main','aux','overview'] as const).map(kind=><button key={kind} aria-label={uiText("新建{0}",uiText({main:'正常游玩镜头',aux:'额外视角',overview:'地图总览镜头'}[kind]))} onClick={()=>{setCreating(false);p.onAction({action:'create',kind:kind==='overview'?'overview':'play',...(kind==='aux'?{role:'aux' as const,sourceId:camera&&!camera.overview?camera.id:cameras.find(c=>c.primary&&!c.overview)?.id}:{}),position:[0,0,p.layer]});}}>{uiText({main:'正常游玩镜头',aux:'额外视角',overview:'地图总览镜头'}[kind])}</button>)}</div>}</span></>;
 return <div ref={root} className="s-inspector-scroll s-camera-panel" aria-label={uiText("镜头设置")} onScroll={e=>{if(!e.currentTarget.clientHeight)return;scroll.current=e.currentTarget.scrollTop;clearTimeout(timer.current);timer.current=setTimeout(persist,200);}}><div className="s-inspector-content s-unified-camera">
 {p.level?.camera&&(p.layerEditing||screens&&p.level.camera.layered)&&<CameraLayerSettingsPanel
  view={p.level.camera} config={p.config} screens={screens} cameraId={shared?p.cameraId:undefined} editable={p.layerEditing} busy={p.busy}
  onConfigure={settings=>p.onAction({action:'configure-layers',settings})}
  onEditScreen={id=>window.dispatchEvent(new CustomEvent('sstar:edit-screen-camera',{detail:id}))}/>}
 <CameraInspector {...settings} screenSettings={screens&&p.screenSettings?<CameraPanelSection id="power" title={uiText('房间亮边')} open={ui.open.power} onOpen={v=>fold('power',v)}>{p.screenSettings}</CameraPanelSection>:null} section="rules" open={ui.open.rules} onOpen={v=>fold('rules',v)} screenOpen={ui.open.screen} onScreenOpen={v=>fold('screen',v)}/>
 <CameraPanelSection id="list" title={uiText("镜头清单")} count={cameras.length} open={ui.open.list} onOpen={v=>fold('list',v)} actions={actions}>
 {ui.search&&<input className="s-camera-search" aria-label={uiText("搜索镜头名称用途或编号")} placeholder={uiText("搜索名称、用途或编号")} value={ui.query} onChange={e=>change({query:e.target.value})}/>}
 {items.length?<VirtualList label={uiText("镜头清单")} items={items} height={192} rowHeight={46} revealIndex={items.findIndex(c=>c.id===camera?.id)} revealKey={camera?.id} render={item=><div className={'s-camera-list-row '+(item.id===camera?.id?'active':'')} data-camera-row={item.id}><button className="s-camera-list-select" onClick={()=>choose(item.id)} onDoubleClick={()=>{if(!p.busy)p.onEdit(item.id);}} aria-pressed={item.id===camera?.id} title={screens&&item.overview?uiText("双击预览俯视总览"):uiText("{0} · #{1} · 双击进入取景 · 摄影机 Z {2}", cameraDisplayName(item,language), item.id, cameraNumber(item.position[2]))}><Icon name="eye" size={14}/><span><strong>{cameraDisplayName(item,language)}</strong><small>{uiText(cameraUsage(item))}</small></span></button>{item.id===camera?.id&&<span className="s-camera-row-actions"><IconButton icon="copy" label="复制所选镜头" disabled={p.busy} onClick={()=>p.onAction({action:'clone',id:item.id,offset:[2,0,0]})}/><IconButton icon="trash" label="删除所选镜头" disabled={p.busy} onClick={()=>setDeleting(v=>!v)}/></span>}</div>}/>:<p className="s-muted">{cameras.length?uiText("没有匹配的镜头，缩短搜索词或清除搜索。"):uiText("此关没有可用相机，请点 ＋ 新建镜头。")}</p>}
 </CameraPanelSection>
 {camera&&<section ref={detail} className="s-camera-current" data-selected-camera={camera.id}><header><span><small>{uiText("当前镜头 · ")}{uiText(cameraUsage(camera))}</small><strong title={cameraDisplayName(camera,language)}>{cameraDisplayName(camera,language)}</strong></span><button className="s-camera-edit-primary" disabled={p.busy} onClick={()=>{if(p.editing&&!splitOverview)p.onExit();else p.onEdit(camera.id);}}>{splitOverview?uiText("预览俯视总览"):p.editing?uiText("完成镜头编辑"):uiText(screens&&camera.primary&&!camera.overview?"编辑普通取景":"编辑取景")}</button></header>
 {shared&&<p className="s-camera-context" role="status">{currentLayer&&<>{uiText(cameraLayerLabels[currentLayer.kind])} · </>}{uiText('分屏 ({0}) · 本层共用这套取景',p.room?.join(', ')??'0, 0')}</p>}
 {deleting&&<div className="s-warning" role="alert">{uiText("关联卷轴 ")}{givers.length}{uiText(" 个，原生引用 ")}{incoming.length}{uiText(" 处。受保护的关联会阻止删除。")}<button onClick={()=>{setDeleting(false);p.onAction({action:'delete',id:camera.id});}}>{uiText("删除并解除相机引用")}</button><button onClick={()=>setDeleting(false)}>{uiText("取消")}</button></div>}
 {camera.overview&&screens&&p.level?<OverviewSettings level={p.level} camera={camera} config={p.config} busy={p.busy} onChange={p.onChange} onAction={p.onAction} onBounds={p.onPatch}/>:<CameraInspector {...settings} section="parameters" open={ui.open.parameters} onOpen={v=>fold('parameters',v)}/>}
 <CameraInspector {...settings} section="links" open={ui.open.links} onOpen={v=>fold('links',v)}>
 <label className="s-field">{uiText("名称")}<BufferInput type="text" label={uiText("原生相机对象名称")} value={camera.name} onCommit={name=>patch({entity_name:name})}/></label>
 {camera.overview?<><p className="s-muted">{uiText("用途：地图总览。是否解锁由卷轴及原版规则决定。")}</p><button type="button" className="s-text-button" disabled={p.busy||!cameras.some(c=>c.primary&&!c.overview)} onClick={()=>p.onAction({action:'match-exposure',id:camera.id})}>{uiText("匹配主镜头曝光")}</button></>:<label className="s-field">{uiText("镜头用途")}<select aria-label={uiText("镜头用途")} disabled={managedLayer} value={camera.primary?'main':'aux'} onChange={e=>patch({minus_one_if_not_primary:e.target.value==='main'?0:-1})}><option value="main">{uiText("正常游玩")}</option><option value="aux">{uiText("额外视角 · 可由卷轴解锁")}</option></select></label>}
 {!splitOverview&&(['position_id','look_at_id'] as const).map((field,i)=><label className="s-field" key={field}>{i?uiText("观察目标引用"):uiText("位置锚点引用")}<select aria-label={i?uiText("镜头观察目标"):uiText("镜头位置锚点")} value={(i?camera.lookAtId:camera.positionId)??0} onChange={e=>patch({[field]:Number(e.target.value)})}><option value="0">{uiText("无固定引用")}</option>{p.level?.entities.filter(e=>['Marker','Camera_Control'].includes(e.type)||e.id===(i?camera.lookAtId:camera.positionId)).map(e=><option key={e.id} value={e.id}>{cameras.find(c=>c.id===e.id)?.name??typeLabel(e.type)+' #'+e.id}</option>)}</select></label>)}
 <p className="s-muted">{uiText("关联卷轴：")}{givers.length}</p>{givers.map(g=><button className="s-text-button" key={g.id} onClick={()=>p.onInspect(g.id)}>{uiText("查看视角卷轴 #")}{g.id}</button>)}<details><summary>{uiText("引用此镜头 · ")}{incoming.length}</summary>{incoming.map((r,i)=><p className="s-muted" key={i}>#{r.sourceId} · {r.field}</p>)}</details>
 </CameraInspector></section>}
 <CameraPanelSection id="regions" title={uiText("特殊控制区域")} count={regions.length} open={ui.open.regions} onOpen={v=>fold('regions',v)}>{ui.open.regions&&<CameraRegionsPanel level={p.level} config={p.config} selected={region?.id??0} onSelect={p.onSelect} onPatch={p.onPatch} onAction={p.onAction} onTool={p.onTool} active={p.regionsActive} onActive={p.onRegionsActive} probing={p.probing} onProbing={p.onProbing} probe={p.probe} busy={p.busy} layer={p.layer}/>}</CameraPanelSection>
 <CameraPanelSection id="help" title={uiText("使用说明")} open={ui.open.help} onOpen={v=>fold('help',v)}>
 <div className="s-camera-help">
  <h4>{uiText("先选运行方式")}</h4>
  <ul><li>{uiText("单场景适合一台镜头看完整关卡。选中「正常游玩」镜头，点「编辑取景」，用中键移动、右键旋转、滚轮缩放。")}</li><li>{uiText("规则分屏会在角色跨过网格边界时切屏。用「布局分屏」调每屏格数和网格起点。点黄框选一屏，再点「编辑所选分屏镜头」。同一楼层的其他屏会沿用这套取景。")}</li></ul>
  <h4>{uiText("按高度切换楼层镜头")}</h4>
  <p>{uiText("在「楼层与取景」点「添加楼层」，启用地下或天空。分界 Z 是游戏切换楼层的高度，楼层基准 Z 是这一层的取景参考高度。")}</p>
  <p>{uiText("例如，已有地面是 Z=0，上层平台是 Z=8，可把天空分界填 3、天空基准填 8。应用后分别编辑「地面」和「天空」的分屏取景。")}</p>
  <h4>{uiText("设置 Tab 总览和卷轴")}</h4>
  <ol><li>{uiText("在镜头清单点「＋ → 地图总览镜头」。规则分屏下选「总览所属楼层」，点「绘制覆盖范围」，在俯视画布上拖出矩形，按 Enter 确认。范围越大，画面框住的区域越多。")}</li><li>{uiText("点「预览俯视总览」检查构图。覆盖范围留空时使用游戏自动取景，画面未必包含整层。单场景的总览仍可通过「编辑取景」调整高度和角度。")}</li><li>{uiText("把「视角卷轴」放在要解锁总览的楼层，在卷轴属性「镜头关联」中选择对应的「地图总览」。试玩拾取卷轴后按 Tab 查看，再按 Tab 返回游戏。")}</li></ol>
  <h4>{uiText("特殊控制区域")}</h4>
  <p>{uiText("观察高度区域调整镜头观察的 Z。分屏取景限制控制可取景的范围。总览覆盖范围决定俯视画面框住哪里，也可从地图总览镜头直接绘制。")}</p>
  <p>{uiText("卷轴关联「额外视角」可用于单场景的自定义角度。需要核对跨屏、跨层或卷轴切换时，用试玩检查。更多编辑操作可按 F1 查看。")}</p>
 </div>
 </CameraPanelSection>
 </div></div>;
}
