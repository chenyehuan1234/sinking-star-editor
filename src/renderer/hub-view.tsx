import React,{useEffect,useRef,useState,type ReactNode} from 'react';
import {uiText,useEditorLanguage} from './language';
import {readPref,writePref} from './local-preferences';
import {Icon} from './studio-ui';

export type HubColumns=0|2|3|4;
export function useHubColumns(context:string){
  const [preferences,setPreferences]=useState(()=>readPref<Record<string,number>>('hubColumns',{}));
  const saved=preferences[context],columns=saved===2||saved===3||saved===4?saved:0;
  return [columns,(next:HubColumns)=>{
    const updated={...preferences,...readPref<Record<string,number>>('hubColumns',{}),[context]:next};
    writePref('hubColumns',updated);setPreferences(updated);
  }] as const;
}

export function HubViewControl({columns,onChange}:{columns:HubColumns;onChange:(value:HubColumns)=>void}){
  useEditorLanguage();
  return <label className="hub-sort hub-view-control">
    <Icon name={columns?'grid':'panel'}/>
    <select aria-label={uiText('浏览布局')} value={columns} onChange={e=>onChange(Number(e.target.value) as HubColumns)}>
      <option value="0">{uiText('列表')}</option>
      {([2,3,4] as const).map(count=><option key={count} value={count}>{uiText('缩略图 · 每行最多 {0} 张',count)}</option>)}
    </select>
  </label>;
}

export function HubGridCard({title,cover,metadata,actions,onOpen,children}:{title:string;cover:ReactNode;metadata?:ReactNode;actions?:ReactNode;onOpen?:()=>void;children?:ReactNode}){
  const [open,setOpen]=useState(false);
  const menu=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    function pointer(event:PointerEvent){if(!menu.current?.contains(event.target as Node))setOpen(false);}
    window.addEventListener('pointerdown',pointer,true);
    return()=>window.removeEventListener('pointerdown',pointer,true);
  },[open]);
  return <article className="hub-grid-card">
    {cover}
    <div className="hub-grid-caption">
      <div className="hub-grid-copy">
        {onOpen?<button type="button" onClick={onOpen} className="hub-grid-title" title={title}>{title}</button>:<strong className="hub-grid-title" title={title}>{title}</strong>}
        {metadata&&<small>{metadata}</small>}
      </div>
      {actions&&<div ref={menu} className="hub-menu hub-grid-menu" onKeyDown={e=>{
        if(e.key==='Escape'&&open){e.stopPropagation();setOpen(false);trigger.current?.focus();}
      }} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}>
        <button type="button" ref={trigger} className="hub-icon" aria-expanded={open} aria-label={uiText('更多操作 · {0}',title)} title={uiText('更多操作')} onClick={()=>setOpen(value=>!value)}><Icon name="more"/></button>
        {open&&<div className="hub-popover" onClick={e=>{
          if(!(e.target as Element).closest('button, a'))return;
          setOpen(false);
          trigger.current?.focus();
        }}>{actions}</div>}
      </div>}
    </div>
    {children}
  </article>;
}
