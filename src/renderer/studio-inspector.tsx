import {uiText, uiMessage, uiLabel, useEditorLanguage} from './language';
import {AssociationPicker} from './association-picker';
import {ReferenceField,FreezerReferences,type ReferenceControls} from './reference-controls';
import {isFreezerCondition} from '../association';
import {nextInputGroup,inputCommit,validNumericInput} from '../live-input';
import {PointPickButton} from './point-picker';
import {ViewGiverInspector} from './view-giver-inspector';
import type {LevelView,ViewGiverLinkRequest} from '../shared';
import {configureGate,gateDraft,gateLibraryDraft} from '../gate-config';
import {gateDisplayName} from '../gate-library';
import {beamColors,beamColorValues,beamDirection,beamDirectionEdits,beamDirections,beamEntityColor,beamEntityMount,isBeamColor,type BeamColor} from '../beam-emitter';
import {GateDirectionControl} from './gate-controls';
import {MechanismColorFields} from './mechanism-color-fields';
import {entityMechanismColor,entityMechanismColorChanges,entityTintValues,mechanismHexFromTint} from '../mechanism-color';
import {ordinaryChannelObject} from '../placement-edit';
import {scopedAssetFamilies} from '../asset-variants';
import {categoryOf,channelHue} from './scene-display';
import{CharacterControlInspector}from'./character-control';
import React,{useEffect,useMemo,useRef,useState}from'react';import * as T from'three';import type{EditOp,EntityView,Vec3}from'../shared';import type{ObjectCatalog,ObjectField,NativeValue,ObjectPreset}from'../catalog-types';
import {PrismInspector} from './prism-inspector';
import{PROFILE_FIELDS,lockedProfileField as profileField}from'../profile-metadata';
import{Icon,IconButton,Modal,typeLabel}from'./studio-ui';import{NativeThumbnail}from'./thumbnails';import{AssetLibrary}from'./asset-library';
// Keep the renderer independent of the binary codec: profile metadata only.
export function BufferInput({value,onCommit,onPreview,label,type='number',step='any',disabled=false,integer=false,stepButtons=false}:{value:string;onCommit:(s:string)=>void;onPreview?:(s:string)=>void;label:string;type?:string;step?:string;disabled?:boolean;integer?:boolean;stepButtons?:boolean}){
 useEditorLanguage();
 const element=useRef<HTMLInputElement>(null),draftText=useRef(value),lastSent=useRef(value),active=useRef(false),cancelled=useRef(false),group=useRef(''),composing=useRef(false),stepper=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),live=useRef({onCommit,onPreview,value,disabled});live.current={onCommit,onPreview,value,disabled};
 const[draft,setDraft]=useState(value),[editing,setEditing]=useState(false);const numeric=type==='number',showSteps=numeric&&(integer||stepButtons),translatedLabel=uiText(label);
 const clear=()=>{clearTimeout(timer.current);timer.current=undefined;};
 function begin(){if(active.current)return;active.current=true;group.current=nextInputGroup();lastSent.current=live.current.value;cancelled.current=false;setEditing(true);}
 function submit(text:string){clear();if(live.current.disabled||cancelled.current||composing.current||numeric&&!validNumericInput(text,integer)||text===lastSent.current)return;lastSent.current=text;if(numeric)inputCommit(group.current,()=>live.current.onCommit(text));else live.current.onCommit(text);}
 function change(text:string){begin();draftText.current=text;setDraft(text);clear();if(composing.current)return;if(!numeric||validNumericInput(text,integer))live.current.onPreview?.(text);if(numeric&&validNumericInput(text,integer))timer.current=setTimeout(()=>submit(text),stepper.current?60:200);}
 useEffect(()=>{if(!editing){setDraft(value);draftText.current=value;}},[value,editing]);useEffect(()=>{if(disabled)clear();},[disabled]);useEffect(()=>{const cancel=()=>{clear();cancelled.current=true;active.current=false;setEditing(false);setDraft(live.current.value);draftText.current=live.current.value;};window.addEventListener("sstar:cancel-number-edit",cancel);return()=>{clear();window.removeEventListener("sstar:cancel-number-edit",cancel);};},[]);
 function increment(sign:number){
   if(disabled||composing.current)return;
   begin();
   const text=validNumericInput(draftText.current,integer)?draftText.current:validNumericInput(lastSent.current,integer)?lastSent.current:'0';
   const stride=Number(step)>0?Number(step):1;
   const next=integer?String(BigInt(text)+BigInt(sign)):String(Number((Number(text)+sign*stride).toFixed(9)));
   stepper.current=true;change(next);element.current?.focus();stepper.current=false;
 }
 const input=<input ref={element} inputMode={numeric?'decimal':undefined} disabled={disabled} aria-label={translatedLabel} type={showSteps?'text':type} step={integer?'1':step} value={draft} placeholder="—" onFocus={begin} onPointerDown={e=>{const r=e.currentTarget.getBoundingClientRect();stepper.current=numeric&&!showSteps&&e.clientX>r.right-18;}} onPointerUp={()=>{stepper.current=false;}} onCompositionStart={()=>{composing.current=true;clear();}} onCompositionEnd={e=>{composing.current=false;change(e.currentTarget.value);}} onChange={e=>change(e.target.value)} onBlur={e=>{clear();if(!cancelled.current)submit(e.currentTarget.value);active.current=false;setEditing(false);setDraft(live.current.value);cancelled.current=false;}} onKeyDown={e=>{if(showSteps&&!e.nativeEvent.isComposing&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();e.stopPropagation();increment(e.key==='ArrowUp'?1:-1);return;}stepper.current=['ArrowUp','ArrowDown'].includes(e.key);if(e.key==='Enter'&&!e.nativeEvent.isComposing){submit(e.currentTarget.value);e.currentTarget.blur();}if(e.key==='Escape'&&!e.nativeEvent.isComposing){clear();cancelled.current=true;setDraft(lastSent.current);live.current.onPreview?.(lastSent.current);e.currentTarget.blur();e.stopPropagation();}}}/>;
 return showSteps?<span className="s-integer-input"><span className="s-integer-steps"><button type="button" tabIndex={-1} disabled={disabled} aria-label={uiText("增大 {0}", translatedLabel)} onPointerDown={e=>e.preventDefault()} onClick={()=>increment(1)}>▴</button><button type="button" tabIndex={-1} disabled={disabled} aria-label={uiText("减小 {0}", translatedLabel)} onPointerDown={e=>e.preventDefault()} onClick={()=>increment(-1)}>▾</button></span>{input}</span>:input;
}
const transformRows=[['position','位置'],['rotation','旋转'],['scale','缩放']] as const;
type TransformKind=typeof transformRows[number][0];
type InspectorIcon=Parameters<typeof Icon>[0]['name'];

export function InspectorObject({title,detail,icon,disabled,children}:{title:string;detail:string;icon:InspectorIcon;disabled?:boolean;children:React.ReactNode}){
 useEditorLanguage();
 return <div className="s-inspector-content"><fieldset className="s-inspector-fields" disabled={disabled}>
  <div className="s-object-header"><span className="s-object-icon"><Icon name={icon} size={22}/></span><div><strong>{title}</strong><small>{uiMessage(detail)}</small></div></div>
  {children}
 </fieldset></div>;
}

export function InspectorTransform({value,onCommit,onPreview,disabled,integerPosition,point,direction}:{value:(kind:TransformKind,axis:number)=>string;onCommit:(kind:TransformKind,axis:number,value:string)=>void;onPreview?:(kind:TransformKind,axis:number,value:string)=>void;disabled?:(kind:TransformKind)=>boolean;integerPosition?:boolean;point:React.ReactNode;direction:React.ReactNode}){
 useEditorLanguage();
 return <details className="s-inspector-section" open><summary>{uiText("变换")}</summary>
  {transformRows.map(([kind,label])=><div className="s-vector-field" key={kind}>
   <span>{uiText(label)}</span><div>{['X','Y','Z'].map((axis,index)=><label key={axis} className={'axis-'+axis.toLowerCase()}><span>{axis}</span>
    <BufferInput label={uiText(label)+' '+axis} value={value(kind,index)} stepButtons={kind==='position'} integer={kind==='position'&&integerPosition} disabled={disabled?.(kind)}
     onPreview={onPreview?s=>onPreview(kind,index,s):undefined} onCommit={s=>onCommit(kind,index,s)}/>
   </label>)}</div>{kind==='position'&&point}
  </div>)}
  {direction}
 </details>;
}

export function InspectorDirections({active,onChange,disabled}:{active:(angle:number)=>boolean;onChange:(angle:number)=>void;disabled?:boolean}){
 useEditorLanguage();
 return <div className="s-direction-row"><span>{uiText("朝向")}</span>{['+X','+Y','−X','−Y'].map((axis,index)=>{
  const angle=index*90,pressed=active(angle);
  return <button type="button" key={axis} className={pressed?'active':''} aria-pressed={pressed} disabled={disabled} aria-label={uiText("朝向 {0} 度", angle)} title={uiText("世界 {0} · {1}°", axis, angle)} onClick={()=>onChange(angle)}>{axis}</button>;
 })}</div>;
}

export function InspectorProfileButton({preset,icon='cube',title,caption,ariaLabel,expanded,onClick}:{preset?:ObjectPreset;icon?:InspectorIcon;title:string;caption:string;ariaLabel?:string;expanded?:boolean;onClick:()=>void}){
 return <button type="button" className="s-current-profile" aria-label={ariaLabel} aria-expanded={expanded} onClick={onClick}>
  {preset?<NativeThumbnail preset={preset}/>:<span className="s-thumb placeholder"><Icon name={icon}/></span>}
  <span><strong>{title}</strong><small>{caption}</small></span><Icon name="chevron"/>
 </button>;
}

export function InspectorProfilePicker({type,catalog,onChoose,onClose,children}:{type:string;catalog:ObjectCatalog|null;onChoose:(preset:ObjectPreset)=>void;onClose:()=>void;children?:React.ReactNode}){
 useEditorLanguage();
 return <Modal title={uiText("选择{0}原版配置", typeLabel(type))} onClose={onClose} className="s-profile-modal">
  <AssetLibrary catalog={catalog} filterType={type} compact onChoose={onChoose}/>{children}
 </Modal>;
}

function common(entities:EntityView[],get:(e:EntityView)=>unknown){const values=entities.map(get);return values.every(v=>JSON.stringify(v)===JSON.stringify(values[0]))?(typeof values[0]==='number'&&!Number.isInteger(values[0])?String(Number(values[0].toFixed(3))):String(values[0]??'')):'';}
const profileCache=new WeakMap<ObjectCatalog,Map<string,ObjectPreset[]>>();
export function StudioInspector({level,references,onLinkView,onEditLinkedCamera,entities,all,catalog,onApply,onDraft,onPick,picking,busy,onSelectGroup,onCloneControl,onEditWater}:{level?:LevelView|null;references?:ReferenceControls;onLinkView?:(r:ViewGiverLinkRequest)=>void;onEditLinkedCamera?:(id:number)=>void;entities:EntityView[];all:EntityView[];catalog:ObjectCatalog|null;onApply:(ops:EditOp[])=>void;onDraft:(ops:EditOp[])=>void;onPick:(field:string,ids:number[])=>void;picking:string|null;busy:boolean;onSelectGroup?:(ids:number[])=>void;onCloneControl?:()=>void;onEditWater?:()=>void}){
 const english=useEditorLanguage()==='en';
  const live=useRef(entities);useEffect(()=>{live.current=entities;},[entities]);const[profileOpen,setProfileOpen]=useState(false),[referenceOptions,setReferenceOptions]=useState(false),[showProfiles,setShowProfiles]=useState(false);const entity=entities[0],sameType=entities.every(e=>e.type===entity?.type),key=entities.map(e=>e.id).join(',');
  useEffect(()=>{setProfileOpen(false);setReferenceOptions(false);setShowProfiles(false);},[key]);
  const presets=useMemo(()=>{if(!catalog||!sameType||!entity)return[];let byType=profileCache.get(catalog);if(!byType)profileCache.set(catalog,byType=new Map());const cached=byType.get(entity.type);if(cached)return cached;const result=scopedAssetFamilies(catalog,'type:'+entity.type,preset=>preset.type===entity.type).flatMap(f=>f.variants.map(v=>v.preset));byType.set(entity.type,result);return result;},[catalog,entity?.type,sameType]);
  if(!entity)return <div className="s-empty"><Icon name="select" size={30}/><strong>{uiText("选择物件")}</strong><span>{uiText("拖入素材开始设计，或点击场景中的角色与机关。")}</span></div>;
  function values(name:string){return common(entities,e=>e.nativeProperties?.find(p=>p.field.name===name)?.value??'');}
  function property(name:string,value:NativeValue,preview=false){const ops:EditOp[]=entities.map(e=>({kind:'properties',id:e.id,values:{[name]:value}}));if(preview)onDraft(ops);else onApply(ops);}
  function vector(kind:'position'|'rotation'|'scale',axis:number,value:string,preview=false){if(value===''||!Number.isFinite(Number(value)))return;const ops:EditOp[]=entities.map(original=>{const e=live.current.find(e=>e.id===original.id)??original;if(kind==='rotation'){const angles=new T.Euler().setFromQuaternion(new T.Quaternion(...(e.rotation??[0,0,0,1])),'XYZ');const v=[angles.x,angles.y,angles.z];v[axis]=Number(value)*Math.PI/180;return{kind:'transform',id:e.id,rotation:new T.Quaternion().setFromEuler(new T.Euler(...v as Vec3,'XYZ')).toArray()as[number,number,number,number]};}const v=[...(kind==='position'?e.position??[0,0,0]:e.scale??[1,1,1])]as Vec3;v[axis]=Number(value);return{kind:'transform',id:e.id,[kind]:v};});live.current=live.current.map(e=>{const op=ops.find(o=>o.id===e.id);return op?.kind==='transform'?{...e,...(op.position?{position:op.position}:{}),...(op.rotation?{rotation:op.rotation}:{}),...(op.scale?{scale:op.scale}:{})}:e;});if(preview)onDraft(ops);else onApply(ops);}
  const fields=entity.nativeProperties?.map(p=>p.field).filter(f=>!(entity.story?.area!==undefined&&['script_name','string_parameter','is_point_marker'].includes(f.name))&&entities.every(e=>e.nativeProperties?.some(p=>p.field.name===f.name&&p.field.kind===f.kind)))??[];
  function renderField(f:ObjectField){const current=values(f.name),label=uiLabel(f.name==='group_id'?'原生分组':f.label);if(profileField(entity.type,f.name)&&!(entity.type==='Gate'&&f.name==='notted'))return null;
    if(f.name.startsWith('props.box_extents.')){
      const axis='xyz'.indexOf(f.name.slice(-1));
      const sizeLabel=(english?'Zone size ':'触发范围 ')+'XYZ'[axis];
      return <label key={f.name} className="s-field">{sizeLabel}<BufferInput type="number" label={sizeLabel}
        value={common(entities,e=>e.story?.size?.[axis])} step="1"
        onCommit={v=>{if(Number(v)>0)property(f.name,Number(v)/2);}}/></label>;
    }
    if(f.kind==='reference'&&references)return <ReferenceField key={f.name} label={label} field={f} entities={entities} level={level} controls={references} busy={busy}/>;
    if(entity.type==='Door'&&f.name==='target_level'&&references)return <AssociationPicker key={f.name} label={uiText("目标关卡")} items={references.levels} value={current||''} onChange={key=>property(f.name,key)} disabled={busy}/>;
    if(f.kind==='array'||f.kind==='resource')return <div className="s-resource" key={f.name}><span>{label}</span><code title={current}>{current||uiText("原生默认")}</code></div>;
    if(f.kind==='reference')return <div className="s-field" key={f.name}><label>{label}</label><div className="s-reference"><select onFocus={()=>setReferenceOptions(true)} aria-label={label} value={current} onChange={e=>property(f.name,Number(e.target.value))}>{current===''&&<option value="">{uiText("不同值")}</option>}<option value="0">{uiText("无关联")}</option>{all.filter(e=>(referenceOptions||e.id===Number(current))&&!entities.some(s=>s.id===e.id)&&(!f.targets||f.targets.includes(e.type))).map(e=><option key={e.id} value={e.id}>{typeLabel(e.type)} #{e.id}</option>)}{current!==''&&Number(current)!==0&&!all.some(e=>e.id===Number(current))&&<option value={current}>{uiText("失效目标 #")}{current}</option>}</select><IconButton icon="target" label="在场景中点选关联目标" active={picking===f.name} onClick={()=>onPick(f.name,entities.map(e=>e.id))}/></div></div>;
    if(f.kind==='boolean')return <label className="s-switch-row" key={f.name}><span title={entity.type==='Gate'?uiText(({notted:'普通门闸：开启后，未踩开关时打开，踩下后关闭。',open:'只有未连接同频道开关时，才使用此初始状态。'}as Record<string,string>)[f.name]??label):undefined}>{label}</span><input aria-label={label} type="checkbox" checked={current==='true'} ref={el=>{if(el)el.indeterminate=current==='';}} onChange={e=>property(f.name,e.target.checked)}/></label>;
    if(f.options?.length&&f.kind!=='flags')return <label className="s-field" key={f.name}>{label}<select value={current} aria-label={label} onChange={e=>property(f.name,f.size===8?e.target.value:Number(e.target.value))}>{!f.options.some(o=>o.value===current)&&<option value={current}>{current===''?uiText("不同值"):uiText("{0} · 原生默认", current)}</option>}{f.options.map(o=><option key={o.value} value={o.value}>{o.name}</option>)}</select></label>;
    if(f.kind==='flags')return <details className="s-flags" key={f.name}><summary>{label}</summary>{f.options?.filter(o=>!/(XXX|DEPRECATED|HACK)/i.test(o.name)).map(o=><label className="s-switch-row" key={o.value}><span>{o.name}</span><input type="checkbox" checked={current!==''&&(BigInt(current||0)&BigInt(o.value))!==0n} onChange={e=>{const bit=BigInt(o.value);onApply(entities.map(entity=>{const value=BigInt(String(entity.nativeProperties?.find(p=>p.field.name===f.name)?.value??0));return{kind:'properties',id:entity.id,values:{[f.name]:(e.target.checked?value|bit:value&~bit).toString()}};}));}}/></label>)}</details>;
    return <label className={'s-field '+(f.name==='flavor'?'channel':'')} key={f.name}>{f.name==='flavor'&&<i style={{background:`hsl(${channelHue(current)} 55% 65%)`}}/>}{label}{entity.type==='Gate'&&f.name==='height'&&<small>{entities.every(e=>e.nativeProperties?.find(p=>p.field.name==='height')?.defaulted)?uiText("原生默认 1"):uiText("显式设置")}</small>}<BufferInput label={label} value={current} type={f.kind==='string'?'text':'number'} integer={f.kind!=='string'&&f.kind!=='number'} onPreview={f.kind==='string'?undefined:v=>property(f.name,f.size===8?v:Number(v),true)} onCommit={v=>property(f.name,f.kind==='string'?v:f.size===8?v:Number(v))}/></label>;
  }
  function profile(p:ObjectPreset){if(p.type==='Gate'&&catalog&&!p.placementValues)p=configureGate(catalog,p,gateLibraryDraft(catalog,p));const placementValues=p.placementValues?Object.fromEntries(Object.entries(p.placementValues).filter(([key])=>p.type!=='Gate'||!['flavor','notted','open'].includes(key))):undefined;onApply(entities.flatMap<EditOp>(e=>[{kind:'profile',id:e.id,template:p.template,sourceId:p.sourceId,...(e.type==='Gate'?{preserveGateResponse:true as const}:{})},...(placementValues?[{kind:'properties' as const,id:e.id,values:placementValues},{kind:'transform' as const,id:e.id,yaw:p.placementYaw??0}]:[])]));setProfileOpen(false);}
  const blockColor=entities.every(e=>e.editable&&e.type==='Rock'&&
    !(Number(e.nativeProperties?.find(p=>p.field.name==='properties')?.value)&2));
  const beam=sameType&&entity.type==='Promesst_Light';
  const beamColor=beam?common(entities,beamEntityColor):'';
  const freezer=sameType&&entity.type==='Freezer'&&!!references;
  const freezerFields=new Set(['unlock_is_or_gate','fast_unfreeze','disappear_to_nothing','hide_requirements','partial_solve_count','judge_unlock_level']);
  const ref=fields.filter(f=>f.kind==='reference'&&f.name!=='group_id'&&(!freezer||!isFreezerCondition(f.name))&&!(entity.type==='Guy'&&f.name==='turn_order_id')&&!(entity.type==='View_Giver'&&['group_id','map_overview_id','map_overview_id_2'].includes(f.name))),normal=fields.filter(f=>(!f.name.startsWith('props.box_extents.')||entities.every(e=>e.story?.area!==undefined))&&f.kind!=='reference'&&!['entity_name','mesh','materials'].includes(f.name)&&(!profileField(entity.type,f.name)||entity.type==='Gate'&&f.name==='notted')&&(!freezer||!freezerFields.has(f.name))&&!['string','resource','array'].includes(f.kind)),advanced=fields.filter(f=>f.kind!=='reference'&&['string','resource','array'].includes(f.kind)&&f.name!=='entity_name'&&!(entity.type==='Door'&&f.name==='target_level'&&references)&&!(entity.type==='Level_Entry'&&f.name==='level_name'&&references)&&!profileField(entity.type,f.name));
  const currentPreset=presets.find(p=>p.mesh===entity.mesh&&(PROFILE_FIELDS[entity.type]??[]).every(k=>String(entity.nativeProperties?.find(f=>f.field.name===k)?.field.kind==='boolean'?Boolean(p.signature[k]??p.values[k]??0):p.signature[k]??p.values[k]??0)===String(entity.nativeProperties?.find(f=>f.field.name===k)?.value??0)));
  let shownPreset=currentPreset;if(currentPreset?.type==='Gate'&&catalog&&entity.tint){try{const d=gateDraft(currentPreset);shownPreset=configureGate(catalog,currentPreset,{...d,colors:[...entity.tint,d.colors![3],...d.colors!.slice(4)]});}catch{}}
  if(entities.some(e=>e.id===level?.managedSpawnId))return <InspectorObject key={key} icon="user" title={uiText("大地图主角")} detail="出生位置">
   <InspectorTransform value={(kind,axis)=>kind==='position'?common(entities,e=>e.position?.[axis]??0):''}
    onCommit={vector} onPreview={(kind,axis,value)=>vector(kind,axis,value,true)}
    disabled={kind=>kind!=='position'} integerPosition
    point={<PointPickButton label={uiText("物件位置")} value={entity.position??[0,0,0]} integer disabled={entities.length!==1||busy} onCommit={position=>onApply([{kind:'transform',id:entity.id,position}])}/>}
    direction={null}/>
  </InspectorObject>;
  return <InspectorObject key={key} icon={entity.type==='Guy'?'user':'cube'} title={entities.length>1?uiText("{0} 个物件", entities.length):typeLabel(entity.type)} detail={entities.length===1?'#'+entity.id:sameType?typeLabel(entity.type):'多种类型'}>
  {entity.type==='Sign'&&entities.length===1&&<div className="s-story-tools">
    {['unlock_freezers_with_rank','tower_id','gold_room_connection_unlocker'].some(key=>values(key)==='true'||Boolean(Number(values(key))))?
      <><span>{english?'Conditional sign · requires the original rank or link':'原生条件标牌 · 需要满足等级或关联条件'}</span>
        <button type="button" disabled={busy} onClick={()=>onApply([{kind:'properties',id:entity.id,values:{unlock_freezers_with_rank:0,tower_id:0,gold_room_connection_unlocker:false}}])}>{english?'Remove conditions':'改为普通展示'}</button></>:
      <span>{english?'Standard sign':'普通展示标牌'}</span>}
  </div>}
  {entities.length===1&&fields.some(f=>f.name==='entity_name')&&!(entity.story?.area!==undefined&&values('entity_name').startsWith('editor_dialogue_zone_'))&&<label className="s-field">{uiText("名称")}<BufferInput type="text" label={uiText("物件名称")} value={values('entity_name')} onCommit={v=>property('entity_name',v)}/></label>}
  <InspectorTransform value={(kind,axis)=>common(entities,e=>{
   if(kind==='rotation'){
    const rotation=new T.Euler().setFromQuaternion(new T.Quaternion(...(e.rotation??[0,0,0,1])),'XYZ');
    return Math.round([rotation.x,rotation.y,rotation.z][axis]*180/Math.PI*100)/100;
   }
   return (kind==='position'?e.position:e.scale)?.[axis]??(kind==='position'?0:1);
  })} onCommit={vector} onPreview={(kind,axis,value)=>vector(kind,axis,value,true)}
   disabled={kind=>kind!=='position'&&entities.some(e=>['Wall_Set','Ocean_Map'].includes(e.type))}
   point={<PointPickButton label={uiText("物件位置")} value={entity.position??[0,0,0]} integer={!['Inanimate','Decal'].includes(entity.type)} disabled={entities.length!==1||busy} reason={entities.length!==1?'请选择单个物件取点':''} onCommit={position=>onApply([{kind:'transform',id:entity.id,position}])}/>}
   direction={entities.every(e=>e.type==='Gate')?<GateDirectionControl catalog={catalog} entities={entities} onApply={onApply} disabled={busy}/>
    :beam?<div className="s-field"><span>{uiText("发射方向")}</span><div className="s-direction-row s-beam-directions" role="group" aria-label={uiText("发射方向")}>{beamDirections.map(({label,mount,yaw})=><button type="button" key={label} disabled={busy}
      aria-pressed={entities.every(e=>beamDirection(beamEntityMount(e),e.yaw).label===label)}
      onClick={()=>onApply(entities.flatMap(e=>beamDirectionEdits(e,mount,yaw??e.yaw)))}>{label}</button>)}</div></div>
    :<InspectorDirections active={angle=>entities.every(e=>Math.abs((((e.yaw-angle)%360)+540)%360-180)<.1)} disabled={entities.some(e=>['Wall_Set','Ocean_Map'].includes(e.type))} onChange={yaw=>onApply(entities.map(e=>({kind:'transform',id:e.id,yaw})))}/>}/>
  {beam&&<label className="s-field">{uiText("光束颜色")}<select value={beamColor} disabled={busy}
    onChange={event=>{const color=Number(event.target.value);if(isBeamColor(color))onApply(entities.map(e=>({kind:'properties',id:e.id,values:beamColorValues(color)})));}}>
    {(beamColor===''||!isBeamColor(Number(beamColor)))&&<option value={beamColor} disabled>{beamColor===''?uiText("不同值"):uiText("原生编号 {0}",beamColor)}</option>}
    {(Object.keys(beamColors).map(Number) as BeamColor[]).map(color=><option value={color} key={color}>{uiText("{0}（{1}）",uiText(beamColors[color].label),color)}</option>)}
  </select></label>}
  {sameType&&!beam&&presets.length>0&&<details className="s-inspector-section" open><summary>{uiText("原版配置 ")}<small>{uiText("外观与能力绑定")}</small></summary><InspectorProfileButton preset={shownPreset} title={currentPreset?uiLabel(currentPreset.type==='Gate'?gateDisplayName(currentPreset):currentPreset.label):uiText("当前原版配置")} caption={uiText("点击更换完整配置")} onClick={()=>setProfileOpen(true)}/><button className="s-text-button" aria-expanded={showProfiles} onClick={()=>setShowProfiles(v=>!v)}>{showProfiles?uiText("收起常用配置"):uiText("展开常用配置")}</button>{showProfiles&&<div className="s-profile-strip">{presets.slice(0,6).map(p=><button key={p.key} title={uiLabel(p.label)} className={p.key===currentPreset?.key?'active':''} disabled={busy} onClick={()=>profile(p)}><NativeThumbnail preset={p.type==='Gate'&&catalog?configureGate(catalog,p,gateLibraryDraft(catalog,p)):p}/></button>)}</div>}</details>}
  {freezer&&references&&<FreezerReferences key={key} entities={entities} level={level} controls={references} fields={fields} busy={busy} onRule={value=>property('unlock_is_or_gate',value)} renderField={renderField}/>}
  {sameType&&entity.type==='Door'&&references&&fields.filter(f=>f.name==='target_level').map(renderField)}
  {sameType&&entity.type==='Guy'&&<CharacterControlInspector entities={entities} all={all} busy={busy} onApply={onApply} onSelect={onSelectGroup} onPick={()=>onPick('turn_order_id',entities.map(e=>e.id))} onClone={onCloneControl}/>}
  {sameType&&entity.type==='Ocean_Map'&&onEditWater&&<button className="s-text-button" onClick={onEditWater}><Icon name="flow"/>{uiText("编辑水域与水流")}</button>}
  {sameType&&entity.type==='View_Giver'&&level&&onLinkView&&<ViewGiverInspector entities={entities} level={level} busy={busy} onLink={onLinkView} onEdit={onEditLinkedCamera}/>}
  {entities.length===1&&ordinaryChannelObject(entity)&&<details className="s-inspector-section" open>
    <summary>{uiText(entity.type==='Gate'?'门闸配色':'开关配色')} <small>RGB 0–255</small></summary>
    <MechanismColorFields key={entity.id} color={entityMechanismColor(entity)} disabled={busy}
      onChange={color=>onApply([{kind:'properties',id:entity.id,values:entityMechanismColorChanges(entity,color)}])}/>
  </details>}
  {blockColor&&<details className="s-inspector-section" open>
    <summary>{uiText("方块与晶体配色")} <small>RGB 0–255</small></summary>
    <MechanismColorFields key={key} color={mechanismHexFromTint(entity.tint??[1,1,1])} disabled={busy} paletteLabel="方块调色板"
      onChange={color=>onApply(entities.map(e=>({kind:'properties',id:e.id,values:entityTintValues(color)})))}/>
  </details>}
  {entities.every(e=>e.editable&&['Inanimate','Decal'].includes(e.type)&&categoryOf(e)==='terrainArt')&&<section className="s-terrain-palette">
    <label><span>{uiText("地形模型染色")}</span><input type="color" aria-label={uiText("地形模型染色")} disabled={busy} value={'#'+new T.Color().setRGB(...(entity.tint??[1,1,1])).getHexString()} onChange={e=>{
      onApply(entities.map(entity=>({kind:'properties',id:entity.id,values:entityTintValues(e.target.value)})));
    }}/></label>
    <small className="s-muted">{uiText("适用于支持染色的原生材质。")}</small>
  </section>}
  {entities.every(e=>e.prismPreset!==undefined)&&<PrismInspector entities={entities} busy={busy} onApply={onApply}/>}
  {!!normal.length&&<details className="s-inspector-section" open><summary>{uiText("玩法参数")}</summary>{normal.map(renderField)}</details>}{!!ref.length&&<details className="s-inspector-section" open><summary>{uiText("关联")}</summary>{ref.map(renderField)}{entity.type==="Fence"&&entity.mesh==="GAME_PROM_Bars_Straight_C_Short"&&<p className="s-muted">{uiText("选中树根栅栏，在「关联」里选择玩法草丛或树木。")}</p>}</details>}<details className="s-inspector-section"><summary>{uiText("高级")}</summary><div className="s-resource"><span>{uiText("原生类型")}</span><code>{entity.type}</code></div><div className="s-resource"><span>{uiText("原生模型")}</span><code>{entity.mesh}</code></div>{advanced.map(renderField)}{fields.some(f=>f.name==='group_id')&&<>{fields.filter(f=>f.name==='group_id').map(renderField)}<p className="s-muted">{uiText("原生分组可控制游戏中出现或消失、整体变换。整理场景请用「编辑分组」。")}</p></>}</details>
  {sameType&&Boolean(catalog?.types.find(t=>t.type===entity.type)?.dependencies.length)&&<p className="s-muted">{uiText("原生依赖：")}{catalog?.types.find(t=>t.type===entity.type)?.dependencies.join('、')}{uiText("。请结合原生场景检查。")}</p>}{profileOpen&&<InspectorProfilePicker type={entity.type} catalog={catalog} onClose={()=>setProfileOpen(false)} onChoose={profile}/>}</InspectorObject>;
}
