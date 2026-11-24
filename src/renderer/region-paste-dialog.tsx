import {uiText, uiMessage, useEditorLanguage} from './language';
import React,{useState} from 'react';
import type {RegionBundle,RegionPasteOptions,Vec3} from '../shared';
import {Modal} from './studio-ui';
import {regionPoint} from '../region-placement';
import {AssociationPicker} from './association-picker';
import {cellKey} from '../world-space';

interface PasteDialogProps {
  bundle:RegionBundle;
  initial:Vec3;
  yaw:number;
  world:boolean;
  expanding:(at:Vec3,yaw:number)=>string;
  targets:{id:string;title:string;position:Vec3}[];
  targetChannels:string[];
  busy:boolean;
  error:string;
  onClose:()=>void;
  onPaste:(at:Vec3,yaw:number,options:RegionPasteOptions)=>void;
}

export function RegionPasteDialog({bundle,initial,yaw,world,expanding,targets,targetChannels,busy,error,onClose,onPaste}:PasteDialogProps){
 useEditorLanguage();
  const [coordinates,setCoordinates]=useState(initial.map(String));
  const [angle,setAngle]=useState((yaw%360+360)%360);
  const [options,setOptions]=useState<RegionPasteOptions>({expand:false,skipConflicts:false,includeDependencies:false,unlocks:{}});
  const transfer=bundle.transfer!;
  const sharedChannels=transfer.channels?.filter(channel=>targetChannels.includes(channel))??[];
  const at=coordinates.map(Number) as Vec3;
  const valid=coordinates.every((value,i)=>value.trim()&&Number.isInteger(at[i]));
  const occupied=new Set(targets.map(target=>cellKey(target.position.map(Math.round) as Vec3)));
  const collisions=(world&&valid?transfer.entries:[]).filter(e=>{
    const key=cellKey(regionPoint(e.position,at,angle).map(Math.round) as Vec3);
    if(occupied.has(key))return true;
    occupied.add(key);
    return false;
  });
  const conflicts=new Set(collisions.map(e=>e.id));
  const entries=world?transfer.entries.filter(e=>!options.skipConflicts||!conflicts.has(e.id)):[];
  const ids=new Set(entries.map(e=>e.id)),enteredLevels=new Set(entries.map(e=>e.levelId));
  const dependencies=transfer.levels.filter(level=>!enteredLevels.has(level.id));
  const outside=[
    ...entries.flatMap(e=>e.unlocks.flatMap((id,slot)=>id&&!ids.has(id)?[{id,key:e.id+':'+slot,title:e.title}]:[])),
    ...(world?transfer.conditionLinks??[]:[]).filter(link=>!ids.has(link.targetId)).map(link=>({id:link.targetId,key:'freezer:'+link.sourceId+':'+link.field,title:'冰封屏障 #'+link.sourceId+(link.title?' → '+link.title:'')}))
  ];
  const candidates=[{key:'action:clear',title:'解除此条件'},...targets.map(t=>({key:t.id,title:t.title,detail:t.position.join(', ')}))];
  const expansion=valid?expanding(at,angle):'';
  const ready=valid&&!busy&&(!expansion||options.expand)&&(!collisions.length||options.skipConflicts)&&outside.every(r=>options.unlocks[r.key]!==undefined);
  return <Modal title={uiText("粘贴区域")} onClose={onClose}>
    <div className="s-workshop s-inspector-scroll">
      <p>{transfer.size.join(' × ')}{uiText(" 格 · ")}{bundle.terrain.length}{uiText(" 地形格 · ")}{bundle.records.length}{uiText(" 个物件 · ")}{entries.length}{uiText(" 个入口")}</p>
      {!world&&transfer.entries.length>0&&<p>{uiText("小关将跳过 ")}{transfer.entries.length}{uiText(" 个大世界入口。")}</p>}
      <div className="s-map-size">
        {['X','Y','Z'].map((axis,i)=><label key={axis} className="s-field">{axis}<input type="number" aria-label={uiText("粘贴坐标 {0}", axis)} value={coordinates[i]} onChange={e=>setCoordinates(c=>c.map((v,j)=>j===i?e.target.value:v))}/></label>)}
      </div>
      <label className="s-field">{uiText("旋转")}<select value={angle} onChange={e=>setAngle(Number(e.target.value))}>{[0,90,180,270].map(n=><option key={n} value={n}>{n}°</option>)}</select></label>
      {expansion&&<label><input type="checkbox" checked={options.expand} onChange={e=>setOptions({...options,expand:e.target.checked})}/> {expansion}</label>}
      {sharedChannels.length>0&&<p>{uiText("当前视野已有同频道机关 · ")}{sharedChannels.slice(0,12).join('、')}{sharedChannels.length>12?'…':''}</p>}
      {collisions.length>0&&<p className="s-error">{uiText("入口重合 · ")}{collisions.map(e=>e.title).join('、')}</p>}
      {entries.length>0&&<div>
        <p>{uiText("将复制 ")}{enteredLevels.size}{uiText(" 个入口小关。")}</p>
        {dependencies.length>0&&<details><summary>{uiText("另外 ")}{dependencies.length}{uiText(" 个依赖关卡")}</summary>
          <ul>{dependencies.map(l=><li key={l.id}>{l.title}</li>)}</ul>
          <label><input type="checkbox" checked={options.includeDependencies} onChange={e=>setOptions({...options,includeDependencies:e.target.checked})}/>{uiText(" 一起复制依赖关卡")}</label>
        </details>}
        {transfer.links.filter(link=>!link.targetId).map(link=><p key={link.levelId+':'+link.doorId+':'+link.field}>{uiText("待核对的出口／序列目标 · ")}{link.target}</p>)}
      </div>}
      {outside.map(r=><AssociationPicker key={r.key} label={uiText("{0} · 框外解锁入口 #{1}", r.title, r.id)} items={candidates} allowClear={false} disabled={busy} empty={uiText("请选择处理方式")} value={options.unlocks[r.key]||(options.unlocks[r.key]!==undefined?'action:clear':'')} onChange={key=>setOptions({...options,unlocks:{...options.unlocks,[r.key]:key==='action:clear'?'':key}})}/>)}
      <label><input type="checkbox" checked={options.skipConflicts} onChange={e=>setOptions({...options,skipConflicts:e.target.checked})}/>{uiText(" 跳过重合入口及冲突水格")}</label>
      {error&&<p role="alert" className="s-error">{uiMessage(error)}</p>}
      <div className="s-perf-actions"><button type="button" disabled={!ready} onClick={()=>onPaste(at,angle,options)}>{uiText("确认粘贴")}</button><button type="button" onClick={onClose}>{uiText("返回画布")}</button></div>
    </div>
  </Modal>;
}
