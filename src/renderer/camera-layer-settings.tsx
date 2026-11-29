import {useState,type FormEvent} from 'react';
import {cameraLayerKinds,cameraLayerLabels,defaultLayerBoundary,extraCameraLayers,readCameraLayers,validateCameraLayers,type CameraLayerKind} from '../camera-layers';
import {cameraDisplayName,cameraNumber} from '../camera-panel-state';
import {selectedScreenCamera} from '../screen-camera';
import type {CameraConfig,CameraLayerSettings,CameraView} from '../shared';
import {uiMessage,uiText,useEditorLanguage} from './language';
import {Icon} from './studio-ui';

type LayerDraft=Record<CameraLayerKind,{enabled:boolean;boundary:string;base:string;cameraId?:number}>;

function editDraft(settings:CameraLayerSettings,layered:boolean):LayerDraft {
 const ground=settings.ground.baseZ??0;
 const extra=(kind:typeof extraCameraLayers[number])=>{
  const layer=settings[kind],lower=kind==='underground',boundary=layer?.boundaryZ??(lower?Math.min(-2,ground-2):Math.max(defaultLayerBoundary.sky,ground+2));
  return {enabled:layer?.enabled??(lower&&!layered),boundary:String(boundary),base:layer?.baseZ===undefined?(layer?.enabled?'':String(lower?Math.floor(boundary)-3:Math.ceil(boundary)+3)):String(layer.baseZ),cameraId:layer?.cameraId};
 };
 return {ground:{enabled:true,boundary:'',base:settings.ground.baseZ===undefined&&layered?'':String(ground),cameraId:settings.ground.cameraId},underground:extra('underground'),sky:extra('sky')};
}

export function CameraLayerSettingsPanel({view,config,screens,cameraId,editable,busy,onConfigure,onEditScreen}:{
 view:CameraView;config?:CameraConfig;screens:boolean;cameraId?:number;editable:boolean;busy:boolean;
 onConfigure:(settings:CameraLayerSettings)=>Promise<boolean>;onEditScreen:(id:number)=>void;
}) {
 const language=useEditorLanguage();
 const [draft,setDraft]=useState<LayerDraft|null>(null),[error,setError]=useState('');
 const settings=config?.mode==='screens'&&config.layerSettings?config.layerSettings:readCameraLayers(view);
 const ground=selectedScreenCamera(view,config)?.id;
 const activeKinds=cameraLayerKinds.filter(kind=>kind==='ground'||settings[kind]?.enabled);
 function update(kind:CameraLayerKind,patch:Partial<LayerDraft[CameraLayerKind]>) {
  setDraft(value=>value?{...value,[kind]:{...value[kind],...patch}}:value);
  setError('');
 }
 async function apply(e:FormEvent<HTMLFormElement>) {
  e.preventDefault();
  if(!draft||busy)return;
  const binding=(row:LayerDraft[CameraLayerKind])=>({cameraId:row.cameraId,baseZ:row.base===''?undefined:Number(row.base)});
  const next:CameraLayerSettings={ground:binding(draft.ground)};
  try{
   for(const kind of extraCameraLayers){
    const row=draft[kind];
    if(!row.enabled&&!settings[kind])continue;
    if(row.enabled&&!row.boundary.trim())throw Error('请输入分界 Z');
    next[kind]={...binding(row),enabled:row.enabled,boundaryZ:row.boundary===''?settings[kind]?.boundaryZ??defaultLayerBoundary[kind]:Number(row.boundary)};
   }
   validateCameraLayers(next);
   if(await onConfigure(next))setDraft(null);
  }catch(error){setError(error instanceof Error?error.message:String(error));}
 }
 const boundIds=new Set(cameraLayerKinds.map(kind=>settings[kind]?.cameraId));
 const choices=view.controls.filter(camera=>!camera.overview&&(camera.primary||boundIds.has(camera.id)));
 return <section className="s-camera-layer-panel" aria-label={uiText('楼层与取景')}>
  <header className="s-camera-layer-header">
   <div><strong>{uiText('楼层与取景')}</strong><small>{uiText(screens?'各层共用分屏网格':'当前为单场景取景')}</small></div>
   {editable&&!draft&&<button type="button" disabled={busy} onClick={()=>{setError('');setDraft(editDraft(settings,!!view.layered));}}>
    <Icon name={activeKinds.length===1?'plus':'settings'} size={14}/>{uiText(activeKinds.length===1?'添加楼层':'设置分层')}
   </button>}
  </header>
  <div className="s-camera-layer-rows">
   {activeKinds.map(kind=>{
    const binding=settings[kind],id=binding?.cameraId??(kind==='ground'&&!view.layered?ground:undefined);
    const camera=view.controls.find(value=>value.id===id&&value.primary&&!value.overview);
    const boundary=kind==='ground'?undefined:settings[kind]?.boundaryZ;
    return <div key={kind} className="s-camera-layer-row" data-active={screens&&camera?.id===cameraId&&!!camera}>
     <div className="s-camera-layer-name"><strong>{uiText(cameraLayerLabels[kind])}</strong>
      {boundary!==undefined&&<span>{kind==='underground'?'Z < ':'Z > '}{cameraNumber(boundary)}</span>}
     </div>
     <small title={camera?cameraDisplayName(camera,language):undefined}>{camera?cameraDisplayName(camera,language):uiText('镜头归属待确认')}</small>
     {screens&&camera&&<button type="button" aria-label={uiText('编辑{0}分屏取景',uiText(cameraLayerLabels[kind]))} disabled={busy} onClick={()=>onEditScreen(camera.id)}>
      <Icon name="camera" size={14}/>{uiText('编辑分屏取景')}
     </button>}
    </div>;
   })}
  </div>
  {editable&&draft&&<form className="s-camera-layer-form" onSubmit={e=>void apply(e)}>
   <p className="s-muted">{uiText('角色跨过分界 Z 时换取景。楼层基准 Z 是该层分屏的取景参考。')}</p>
   {!screens&&<p className="s-muted">{uiText('应用分层会启用规则分屏。')}</p>}
   {cameraLayerKinds.map(kind=>{
    const row=draft[kind],title=uiText(cameraLayerLabels[kind]);
    return <fieldset key={kind}>
     <legend>{kind==='ground'?title:<label><input type="checkbox" checked={row.enabled} onChange={e=>update(kind,{enabled:e.target.checked})}/>{title}</label>}</legend>
     {row.enabled&&<div className="s-camera-layer-fields">
      {kind!=='ground'&&<label className="s-field">{uiText('分界 Z')}<input type="number" aria-label={uiText('{0}分界 Z',title)} step="any" required value={row.boundary} onChange={e=>update(kind,{boundary:e.target.value})}/></label>}
      <label className="s-field">{uiText('楼层基准 Z')}<input type="number" aria-label={uiText('{0}楼层基准 Z',title)} step="any" placeholder={uiText('沿用原版值')} value={row.base} onChange={e=>update(kind,{base:e.target.value})}/></label>
      <label className="s-field s-camera-layer-binding">{uiText('玩法镜头')}<select aria-label={uiText('{0}玩法镜头',title)} value={row.cameraId??''} onChange={e=>update(kind,{cameraId:e.target.value?Number(e.target.value):undefined})}>
       <option value="">{uiText(kind==='ground'?'自动选择':'自动新建')}</option>
       {choices.map(c=><option key={c.id} value={c.id} disabled={cameraLayerKinds.some(other=>other!==kind&&draft[other].cameraId===c.id)}>{cameraDisplayName(c,language)}</option>)}
      </select></label>
     </div>}
    </fieldset>;
   })}
   {error&&<p className="s-error" role="alert">{uiMessage(error)}</p>}
   <footer><button type="button" disabled={busy} onClick={()=>setDraft(null)}>{uiText('取消')}</button><button type="submit" className="s-camera-edit-primary" disabled={busy}>{uiText('应用分层')}</button></footer>
  </form>}
 </section>;
}
