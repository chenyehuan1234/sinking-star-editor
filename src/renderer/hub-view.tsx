import React,{useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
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

export function HubActionMenu({title,children}:{title:string;children:ReactNode}){
  const [open,setOpen]=useState(false);
  const id=useId(),menu=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    if(!open)return;
    const panel=menu.current!,button=trigger.current!;
    panel.showPopover();
    function place(){
      const from=button.getBoundingClientRect(),bounds=panel.getBoundingClientRect();
      const left=Math.max(8,Math.min(from.right-bounds.width,window.innerWidth-bounds.width-8));
      const down=from.bottom+6,up=from.top-bounds.height-6;
      panel.style.left=left+'px';
      panel.style.top=Math.max(8,down+bounds.height<=window.innerHeight-8?down:up)+'px';
    }
    function pointer(event:PointerEvent){
      const target=event.target as Node;
      if(!panel.contains(target)&&!button.contains(target))setOpen(false);
    }
    function scrolled(event:Event){if(event.target!==panel)setOpen(false);}
    place();
    window.addEventListener('pointerdown',pointer,true);
    window.addEventListener('scroll',scrolled,true);
    window.addEventListener('resize',place);
    return()=>{
      window.removeEventListener('pointerdown',pointer,true);
      window.removeEventListener('scroll',scrolled,true);
      window.removeEventListener('resize',place);
    };
  },[open]);
  function close(){setOpen(false);trigger.current?.focus();}
  return <div className="hub-menu hub-grid-menu" onKeyDown={event=>{
    if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close();}
  }} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}>
    <button type="button" ref={trigger} className="hub-icon" aria-expanded={open} aria-controls={open?id:undefined}
      aria-label={uiText('更多操作 · {0}',title)} title={uiText('更多操作')} onClick={()=>setOpen(value=>!value)}><Icon name="more"/></button>
    {open&&<div id={id} ref={menu} className="hub-popover hub-floating-actions" popover="manual" onClick={event=>{
      if((event.target as Element).closest('button:not(:disabled), a'))close();
    }}>{children}</div>}
  </div>;
}

export function HubGridCard({title,cover,metadata,actions,inlineActions,onOpen,children}:{title:string;cover:ReactNode;metadata?:ReactNode;actions?:ReactNode;inlineActions?:ReactNode;onOpen?:()=>void;children?:ReactNode}){
  return <article className="hub-grid-card">
    {cover}
    <div className="hub-grid-caption">
      <div className="hub-grid-copy">
        {onOpen?<button type="button" onClick={onOpen} className="hub-grid-title" title={title}>{title}</button>:<strong className="hub-grid-title" title={title}>{title}</strong>}
        {metadata&&<small>{metadata}</small>}
      </div>
      {inlineActions?<div className="hub-grid-actions">{inlineActions}{actions&&<HubActionMenu title={title}>{actions}</HubActionMenu>}</div>
        :actions&&<HubActionMenu title={title}>{actions}</HubActionMenu>}
    </div>
    {children}
  </article>;
}
