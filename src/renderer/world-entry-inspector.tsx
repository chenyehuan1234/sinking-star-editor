import {uiText, useEditorLanguage} from './language';
import React,{useMemo,useState} from 'react';
import {Euler,MathUtils,Quaternion} from 'three';
import {entryUnlockCandidates,otherOpenEntrances,nativeValue,type AssociationTarget,type EntranceSlot} from '../association';
import type {ObjectCatalog,ObjectPreset} from '../catalog-types';
import {entryKey} from '../editor-organization';
import type {EntityView,Vec3,WorldEntry,WorldProject} from '../shared';
import {AssociationPicker} from './association-picker';
import {PointPickButton} from './point-picker';
import {BufferInput,InspectorDirections,InspectorObject,InspectorProfileButton,InspectorProfilePicker,InspectorTransform} from './studio-inspector';
import {Icon} from './studio-ui';
import './world-entry-inspector.css';

const zero:Vec3=[0,0,0],unit:Vec3=[1,1,1],identity:[number,number,number,number]=[0,0,0,1];
const displayNumber=(n:number)=>String(Number(n.toFixed(4)));
function angles(rotation:typeof identity):Vec3{
 const euler=new Euler().setFromQuaternion(new Quaternion(...rotation));
 return [euler.x,euler.y,euler.z].map(MathUtils.radToDeg) as Vec3;
}
function shape(p:ObjectPreset){
 const points=p.mesh.includes('_Hero_')?'十六芒星':p.mesh.includes('GAME_OVER_Entry_')?'八芒星':p.label;
 const state=p.mesh.includes('_Locked_')?'封闭':p.mesh.includes('_Available_')?'展开':'';
 const size=Number(p.values.size??0);
 return [points,state,size>0?displayNumber(size)+' 倍':''].filter(Boolean).join(' · ');
}

export function WorldEntryInspector({world,entry,entity,catalog,levels,targets,locked,onEdit,onTransform,onOpen,onDelete,onFolder,onEditorGroup,onGroups,locate,hover,onUnlock,onPickUnlock,onTestUnlock}:{
 world:WorldProject;entry:WorldEntry;entity?:EntityView;catalog:ObjectCatalog|null;
 levels:AssociationTarget[];targets:AssociationTarget[];locked:boolean;
 onEdit:(change:(entry:WorldEntry)=>void)=>void;onTransform:(changes:Pick<Partial<WorldEntry>,'rotation'|'scale'>&{position?:Vec3})=>void;
 onOpen:()=>void;onDelete:()=>void;onFolder:(id:string)=>void;
 onEditorGroup:(id:string)=>void;onGroups:()=>void;
 locate:(target:AssociationTarget)=>void;hover:(target?:AssociationTarget)=>void;
 onUnlock:(slot:EntranceSlot,key:string)=>void;onPickUnlock:(slot:EntranceSlot)=>void;
 onTestUnlock?:()=>void;
}){
 const en=useEditorLanguage()==='en';
 const [stylesOpen,setStylesOpen]=useState(false);
 const presets=useMemo(()=>catalog?.presets.filter(p=>p.type==='Level_Entry'&&p.parsed&&p.mesh)??[],[catalog]);
 const standard=presets.find(p=>p.mesh==='GAME_OVER_Entry_Locked_A'&&!Number(p.values.size??0))??presets.find(p=>p.mesh==='GAME_OVER_Entry_Locked_A');
 const current=entry.appearance?presets.find(p=>p.mesh===entity?.mesh):entry.prototype?presets.find(p=>p.template===entry.prototype?.template&&p.sourceId===entry.prototype?.sourceId)??presets.find(p=>p.mesh===entity?.mesh):standard;
 const position:Vec3=[entry.x,entry.y,entry.z??0],baseRotation=entity?.rotation??identity,baseScale=entity?.scale??unit;
 const rotation=angles(entry.rotation??baseRotation),scale=entry.scale??baseScale;
 const level=world.levels.find(l=>l.id===entry.levelId);
 const groups=world.map.editor?.groups??[],key=entryKey(entry.id),editorGroup=groups.find(group=>group.members.includes(key));
 const links=entryUnlockCandidates(targets,entry.id);
 const gated=entry.unlocks?.some(Boolean);
 const alternatives=gated?otherOpenEntrances(world.map.entries,entry):[];
 const slots=[0,1,2] as const;
 const next=slots.find(i=>!entry.unlocks?.[i]);
 const nativeGroups=targets.filter(t=>t.type==='Group');
 function applyStyle(p?:ObjectPreset){
  onEdit(e=>{delete e.appearance;e.prototype=p?{template:p.template,sourceId:p.sourceId}:undefined;});
  setStylesOpen(false);
 }
 return <InspectorObject disabled={locked} icon="entry" title={uiText("关卡入口")} detail={level?.title??'未关联关卡'}>
  <label className="s-field">{uiText("名称")}<BufferInput type="text" label={uiText("入口名称")} value={entry.title} onCommit={title=>onEdit(e=>{e.title=title;})}/></label>
  <AssociationPicker label={uiText("入口目标关卡")} items={levels} value={entry.levelId} allowClear={false} onChange={id=>onEdit(e=>{e.levelId=id;})}/>
  <div className="s-managed-entry-actions"><button className="s-text-button" disabled={!level} onClick={onOpen}><Icon name="cube"/>{uiText("编辑目标关卡")}</button></div>
  <InspectorTransform value={(kind,i)=>displayNumber({position,rotation,scale}[kind][i])} integerPosition onCommit={(kind,i,text)=>{
   const value=Number(text);
   if(!Number.isFinite(value))return;
   if(kind==='position'){const next=[...position] as Vec3;next[i]=Math.round(value);onTransform({position:next});}
   else if(kind==='rotation'&&Math.abs(value)<=36000){const next=[...rotation] as Vec3;next[i]=value;onTransform({rotation:new Quaternion().setFromEuler(new Euler(...next.map(MathUtils.degToRad) as Vec3)).toArray()});}
   else if(kind==='scale'&&Math.abs(value)>=.0001&&Math.abs(value)<=10000){const next=[...scale] as Vec3;next[i]=value;onTransform({scale:next});}
  }} point={<PointPickButton label={uiText("入口位置")} value={position} integer disabled={locked} onCommit={position=>onTransform({position})}/>}
   direction={<InspectorDirections disabled={locked} active={angle=>Math.abs((((rotation[2]-angle)%360)+540)%360-180)<.1}
    onChange={angle=>onTransform({rotation:new Quaternion().setFromEuler(new Euler(0,0,MathUtils.degToRad(angle))).toArray()})}/>}/>
  <details open className="s-inspector-section"><summary>{uiText("原版配置")}</summary>
   <InspectorProfileButton preset={current} icon="entry" ariaLabel={uiText("选择入口原生样式")} expanded={stylesOpen}
    title={entry.appearance?uiText("复制的原生样式"):current?shape(current):uiText("默认原生入口")} caption={uiText("点击更换入口外观")} onClick={()=>setStylesOpen(v=>!v)}/>
   <label className="s-field">{uiText("入口大小")}<BufferInput label={uiText("入口大小")} step="0.05" value={displayNumber(entry.size??Number(nativeValue(entity,'size')??current?.values.size??0))} onCommit={text=>{const size=Number(text);if(size>=0&&size<=10000)onEdit(e=>{e.size=size;});}}/></label>
   {entry.size!==undefined&&<button className="s-text-button" onClick={()=>onEdit(e=>{delete e.size;})}>{uiText("沿用样式大小")}</button>}
  </details>
  <details open className="s-inspector-section"><summary>{uiText("分组")}</summary>
   <label className="s-field">{uiText("目标关卡分组")}<select aria-label={uiText("目标关卡分组")} value={level?.folderId??''} disabled={!level} onChange={e=>onFolder(e.target.value)}><option value="">{uiText("未分组")}</option>{world.levelGroups?.map(group=><option key={group.id} value={group.id}>{group.title}</option>)}</select></label>
   <div className="s-field"><span>{uiText("编辑分组")}</span><div className="s-association-row"><select aria-label={uiText("入口编辑分组")} value={editorGroup?.id??''} onChange={e=>onEditorGroup(e.target.value)}><option value="">{uiText("未分组")}</option>{groups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select><button type="button" onClick={onGroups}>{uiText("管理")}</button></div></div>
   <details><summary>{uiText("原生分组")}</summary><p className="s-muted">{uiText("关联后由这个原生分组控制入口的存在状态或变换。")}</p><AssociationPicker label={uiText("入口原生分组")} items={nativeGroups} value={entry.nativeGroupId?'entity:'+entry.nativeGroupId:''} onLocate={locate} onHover={hover} onChange={id=>onEdit(e=>{e.nativeGroupId=id?Number(id.slice(7)):undefined;})}/></details>
  </details>
  <details open className="s-inspector-section"><summary>{uiText("解锁条件")}</summary>
   <label className="s-field">{uiText("满足方式")}<select value={entry.unlockAny?'any':'all'} onChange={event=>{const value=event.target.value==='any';onEdit(e=>{e.unlockAny=value;});}}>
    <option value="all">{uiText("全部满足")}</option><option value="any">{uiText("任一满足")}</option>
   </select></label>
   {slots.filter(i=>entry.unlocks?.[i]||i===next).map(i=><AssociationPicker key={i} label={uiText("入口解锁条件 {0}",i+1)} items={links} value={entry.unlocks?.[i]?entryKey(entry.unlocks[i]!):''}
    onPick={links.length?()=>onPickUnlock(i):undefined} disabled={locked} onChange={key=>onUnlock(i,key)} onLocate={locate} onHover={hover}/>)}
   <small className="s-association-note">{gated
     ?uiText("新存档中此入口初始锁定。继续试玩会沿用通关记录，已满足条件的入口会直接开放。")
     :links.length?en?'Open from the start. Pick another entrance to require its completion.':'开局开放。点准星在画布上选择要先通关的入口。'
     :en?'Open from the start. Add another entrance to set a prerequisite.':'开局开放。请先在大地图放置另一个入口。'}</small>
   {alternatives.length>0&&<div className="s-entry-alternatives">
    <small>{uiText("同一关还有未设条件的入口，点击定位")}</small>
    {alternatives.map(e=>{
     const target=links.find(t=>t.key===entryKey(e.id));
     return <button type="button" key={e.id} disabled={!target} onClick={()=>target&&locate(target)}>
      {e.title} ({e.x}, {e.y}, {e.z??0})
     </button>;
    })}
   </div>}
   {gated&&<button type="button" className="s-text-button" disabled={!onTestUnlock} onClick={onTestUnlock} title={uiText("使用空白试玩存档，保留继续试玩的进度")}>
    <Icon name="play"/>{uiText("从头验证解锁")}
   </button>}
  </details>
  <button className="s-text-button danger" onClick={onDelete}><Icon name="trash"/>{uiText("删除入口")}</button>
  {stylesOpen&&!locked&&<InspectorProfilePicker type="Level_Entry" catalog={catalog} onClose={()=>setStylesOpen(false)} onChoose={applyStyle}>
   <button className="s-text-button" type="button" onClick={()=>applyStyle()}>{uiText("采用默认原生样式")}</button>
  </InspectorProfilePicker>}
 </InspectorObject>;
}
