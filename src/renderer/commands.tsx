import {uiText, uiMessage, useEditorLanguage} from './language';
import React,{useEffect,useMemo,useRef,useState}from'react';import{commandDefinitions,helpBindingConflicts,defaultBindings,defaultMouse,viewPanDirection,commandScopes,bindingsOverlap,keyChord,prettyChord,validateBindings,validateMouse,migrateNumpadNudge,type Bindings,type CommandId,type MousePreferences,type CommandScope}from'../input-config';
import type {QuickTurnStep} from '../editor-math';
export{commandDefinitions,prettyChord};export type{CommandId};
const read=<T,>(key:string,fallback:T):T=>{try{return JSON.parse(localStorage.getItem('sstar07:'+key)??'null')??fallback;}catch{return fallback;}};
export function preference<T>(key:string,fallback:T){return read(key,fallback);}
let bindingCache:Bindings|undefined,mouseCache:MousePreferences|undefined;
export function setPreference(key:string,value:unknown){if(key==='bindings')bindingCache=undefined;if(key==='mouse')mouseCache=undefined;localStorage.setItem('sstar07:'+key,JSON.stringify(value));window.dispatchEvent(new Event('sstar07:preferences'));}
export function getBindings(){
 if(bindingCache)return bindingCache;
 try{
  const bindings=validateBindings(read('bindings',defaultBindings()));
  if(read('bindingsNumpadV1',false))return bindingCache=bindings;
  bindingCache=migrateNumpadNudge(bindings);
  localStorage.setItem('sstar07:bindings',JSON.stringify(bindingCache));
  localStorage.setItem('sstar07:bindingsNumpadV1','true');
  return bindingCache;
 }catch{return bindingCache=defaultBindings();}
}
export function getMouse(){if(mouseCache)return mouseCache;try{return mouseCache=validateMouse(read('mouse',defaultMouse()));}catch{return mouseCache=defaultMouse();}}
window.addEventListener('storage',e=>{if(e.key==='sstar07:bindings'||e.key==='sstar07:mouse'||e.key==='sstar07:quickTurnStep'||e.key===null){bindingCache=undefined;mouseCache=undefined;window.dispatchEvent(new Event('sstar07:preferences'));}});
let listening=false;const handlers=new Set<{priority:number;scope?:()=>CommandScope;run:(id:CommandId,e:KeyboardEvent)=>boolean}>();
function ensureListener(){
 if(listening)return;
 listening=true;
 const heldPan=new Map<string,{scope:CommandScope;id:CommandId}>();
 const clear=()=>heldPan.clear();
 window.addEventListener('keyup',e=>heldPan.delete(e.code));
 for(const event of ['blur','focusin','pointerdown','sstar:cancel-gesture'])window.addEventListener(event,clear,true);
 window.addEventListener('keydown',e=>{
  if(e.isComposing||e.defaultPrevented||e.repeat&&!heldPan.has(e.code))return;
  const ordered=[...handlers].sort((a,b)=>b.priority-a.priority);
  const scope=ordered.find(h=>h.scope)?.scope?.()??'idle',chord=keyChord(e),bindings=getBindings();
  const target=e.target instanceof HTMLElement?e.target:null;
  for(const [id] of commandDefinitions){
   if(!bindings[id].includes(chord)||!commandScopes(id).includes(scope))continue;
   if(id==='panels'&&chord==='Tab'&&scope!=='placing'&&target?.closest('.s-assets'))continue;
   const held=heldPan.get(e.code);
   if(e.repeat&&(!held||held.scope!==scope||held.id!==id))continue;
   if((target?.matches('input,select,textarea')||target?.isContentEditable)&&!['save','saveAs','cancel','help','helpSearch','palette'].includes(id))continue;
   if(viewPanDirection(id)&&target?.closest('[role="dialog"],[role="listbox"],[role="menu"],[role="tablist"],[role="separator"]'))continue;
   for(const h of ordered)if(h.run(id,e)){
    if(viewPanDirection(id)&&!e.repeat)heldPan.set(e.code,{scope,id});
    e.preventDefault();return;
   }
  }
 });
}
export function useCommands(run:(id:CommandId,e:KeyboardEvent)=>boolean,priority=0,scope?:()=>CommandScope){const scopeRef=useRef(scope);scopeRef.current=scope;const ref=useRef(run);ref.current=run;useEffect(()=>{ensureListener();const h={priority,...(scope?{scope:()=>scopeRef.current!()} :{}),run:(id:CommandId,e:KeyboardEvent)=>ref.current(id,e)};handlers.add(h);return()=>{handlers.delete(h);};},[priority]);}
export function useInputPreferences(){const[revision,redraw]=useState(0);useEffect(()=>{const change=()=>redraw(n=>n+1);window.addEventListener('sstar07:preferences',change);return()=>window.removeEventListener('sstar07:preferences',change);},[]);return useMemo(()=>({bindings:getBindings(),mouse:getMouse(),quickTurnStep:(preference<QuickTurnStep>('quickTurnStep',90)===45?45:90) as QuickTurnStep}),[revision]);}
export const shortcut=(id:CommandId)=>getBindings()[id].map(prettyChord).join(' / ')||'未设置';
export const SettingsPanel=React.memo(function SettingsPanel(){
 useEditorLanguage();const{bindings,mouse}=useInputPreferences(),[query,setQuery]=useState(''),[tab,setTab]=useState('keys'),[record,setRecord]=useState<{id:CommandId;slot:number}|null>(null),[error,setError]=useState(''),[pending,setPending]=useState<{id:CommandId;slot:number;key:string;conflict:CommandId}|null>(null);
 function assign(id:CommandId,slot:number,key:string,replace=false){const next=structuredClone(bindings),other=commandDefinitions.find(([other])=>other!==id&&bindingsOverlap(id,other)&&next[other].includes(key));if(other&&!replace){setPending({id,slot,key,conflict:other[0]});return;}if(other)next[other[0]]=next[other[0]].filter(k=>k!==key);const keys=[...next[id]];keys[slot]=key;next[id]=keys.filter(Boolean);try{setPreference('bindings',validateBindings(next));setError('');setPending(null);}catch(e){setError(String(e));}}
 useEffect(()=>{if(!record)return;const onKey=(e:KeyboardEvent)=>{if(e.isComposing){setError('输入法正在组字，请结束组字后再录制快捷键');return;}e.preventDefault();e.stopImmediatePropagation();if(e.code==='Escape'||e.key==='Escape'){setRecord(null);return;}const key=keyChord(e);if(!key){if(!['Control','Shift','Alt','Meta'].includes(e.key))setError('无法识别该按键，请尝试其他按键');return;}if(!key||!/^((Ctrl|Shift|Alt)\+)*[^+]+$/.test(key))return;assign(record.id,record.slot,key);setRecord(null);};window.addEventListener('keydown',onKey,true);const blur=()=>setRecord(null);window.addEventListener('blur',blur);window.addEventListener('sstar:cancel-gesture',blur);return()=>{window.removeEventListener('keydown',onKey,true);window.removeEventListener('blur',blur);window.removeEventListener('sstar:cancel-gesture',blur);};},[record,bindings]);
 function mouseChange(patch:Partial<MousePreferences>){try{setPreference('mouse',validateMouse({...mouse,...patch}));setError('');}catch(e){setError(String(e));}}
 return <div className="s-settings07">{helpBindingConflicts(read('bindings',bindings)).length>0&&<p className="s-warning">{uiText("旧自定义键位已保留，部分新增命令的默认键被占用。请在下方搜索对应命令并重新绑定。")}</p>}<nav><button onClick={()=>setTab('keys')} aria-pressed={tab==='keys'}>{uiText("快捷键")}</button><button onClick={()=>setTab('mouse')} aria-pressed={tab==='mouse'}>{uiText("鼠标与导航")}</button></nav>{error&&<p role="alert" className="s-error">{uiMessage(error)}</p>}{tab==='keys'?<><label className="s-field">{uiText("搜索命令")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={uiText("名称、分类或按键")}/></label><div className="s-settings-actions"><button onClick={()=>setPreference('bindings',defaultBindings())}>{uiText("恢复全部默认")}</button><button onClick={()=>{const blob=new Blob([JSON.stringify({format:'sstar-input',version:1,bindings,mouse},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=uiText("沉星之序-操作设置.json");a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>{uiText("导出配置")}</button><label className="s-file-button">{uiText("导入配置")}<input type="file" accept=".json" onChange={async e=>{try{const file=e.target.files?.[0];if(!file)return;if(file.size>100000)throw Error('配置文件过大');const v=JSON.parse(await file.text());if(v.format!=='sstar-input'||v.version!==1)throw Error('配置格式无效');const b=validateBindings(v.bindings),m=validateMouse(v.mouse);setPreference('bindings',b);setPreference('mouse',m);setError('');}catch(err){setError(String(err));}e.target.value='';}}/></label></div>{pending&&<div className="s-warning" role="alert">{prettyChord(pending.key)}{uiText(" 已用于“")}{commandDefinitions.find(c=>c[0]===pending.conflict)?.[1]}”。<button onClick={()=>assign(pending.id,pending.slot,pending.key,true)}>{uiText("替换绑定")}</button><button onClick={()=>setPending(null)}>{uiText("取消")}</button></div>}{record&&<p role="status">{uiText("请按新的快捷键，Esc 取消录制。")}</p>}<div className="s-binding-list">{commandDefinitions.filter(([id,label,group])=>[label,group,uiText(label),uiText(group),bindings[id].map(prettyChord).join(' ')].join(' ').toLowerCase().includes(query.toLowerCase())).map(([id,label,group])=><div className="s-binding-row" key={id}><span><small>{uiText(group)}</small>{uiText(label)}</span>{[0,1].map(slot=><button key={slot} disabled={id==='cancel'} onClick={()=>setRecord({id,slot})}>{record?.id===id&&record.slot===slot?uiText("按键录制…"):bindings[id][slot]?prettyChord(bindings[id][slot]):uiText("＋绑定")}</button>)}<button disabled={id==='cancel'} aria-label={uiText("清除{0}快捷键", uiText(label))} onClick={()=>setPreference('bindings',{...bindings,[id]:[]})}>{uiText("清除")}</button><button onClick={()=>{const next={...bindings,[id]:defaultBindings()[id]};try{setPreference('bindings',validateBindings(next));setError('');}catch(e){setError('默认键已被占用，请先调整冲突项');}}}>{uiText("重置")}</button></div>)}</div></>:<><div className="s-settings-actions"><button onClick={()=>setPreference('mouse',defaultMouse())}>{uiText("当前习惯")}</button><button onClick={()=>setPreference('mouse',{...defaultMouse(),rightClick:'menu'})}>{uiText("右键菜单方案")}</button></div>{(['rotate','pan','copy']as const).map((key,i)=><label className="s-field" key={key}>{uiText(['旋转镜头拖动','平移镜头拖动','复制物件拖动'][i])}<select value={mouse[key]} onChange={e=>mouseChange({[key]:e.target.value})}>{(key==='copy'?['Alt+left','Ctrl+left']:['right','middle','Alt+left','Ctrl+left']).map(v=><option key={v} value={v}>{uiText(({'right':'右键','middle':'中键','Alt+left':'Alt＋左键','Ctrl+left':'Ctrl＋左键'}as Record<string,string>)[v])}</option>)}</select></label>)}<label className="s-field">{uiText("右键单击")}<select value={mouse.rightClick} onChange={e=>mouseChange({rightClick:e.target.value as 'delete'|'menu'})}><option value="delete">{uiText("删除物件")}</option><option value="menu">{uiText("物件菜单")}</option></select></label>{(['threshold','rotateSpeed','panSpeed','zoomSpeed']as const).map((key,i)=><label className="s-field" key={key}>{uiText(['拖动阈值（逻辑像素）','旋转速度','平移速度','缩放速度'][i])}<input type="number" min={key==='threshold'?3:.1} max={key==='threshold'?12:5} step={key==='threshold'?1:.1} value={mouse[key]} onChange={e=>mouseChange({[key]:Number(e.target.value)})}/></label>)}<label><input type="checkbox" checked={mouse.middleClickSample} onChange={e=>mouseChange({middleClickSample:e.target.checked})}/>{uiText("中键单击取样（拖动仍使用导航设置）")}</label><label><input type="checkbox" checked={mouse.invertWheel} onChange={e=>mouseChange({invertWheel:e.target.checked})}/>{uiText("反向滚轮")}</label><p>{uiText("左键选择／放置、Shift 多选保留；普通素材放置时右击取消，地形上右击删一格、右拖矩形擦除，空白处右拖旋转。")}</p></>}</div>;
});

export function executeCommand(id:CommandId){const e=new KeyboardEvent('keydown',{cancelable:true});for(const h of [...handlers].sort((a,b)=>b.priority-a.priority))if(h.run(id,e))return true;return false;}
