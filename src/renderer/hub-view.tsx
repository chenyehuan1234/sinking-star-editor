import React,{useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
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

type HubChoice<T>={value:T;label:string};

export function HubSelect<T extends string|number>({value,options,onChange,label,icon,className=''}:{
  value:T;options:ReadonlyArray<HubChoice<T>>;onChange:(value:T)=>void;label:string;icon?:string;className?:string
}){
  const id=useId();
  const trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false),[active,setActive]=useState(0);
  const current=Math.max(0,options.findIndex(option=>option.value===value));
  const optionId=(index:number)=>id+'-'+index;
  function show(){setActive(current);setOpen(true);}
  function choose(index:number){
    const option=options[index];
    if(!option)return;
    setOpen(false);
    onChange(option.value);
  }
  useLayoutEffect(()=>{
    if(!open)return;
    const panel=menu.current!,button=trigger.current!;
    if(!panel.matches(':popover-open'))panel.showPopover();
    function place(){
      const anchor=button.getBoundingClientRect();
      panel.style.minWidth=Math.min(anchor.width,window.innerWidth-16)+'px';
      const below=window.innerHeight-anchor.bottom-14,above=anchor.top-14;
      const down=below>=Math.min(284,panel.scrollHeight+2)||below>=above;
      panel.style.maxHeight=Math.max(44,Math.min(284,down?below:above))+'px';
      const bounds=panel.getBoundingClientRect();
      panel.style.left=Math.max(8,Math.min(anchor.left,window.innerWidth-bounds.width-8))+'px';
      panel.style.top=Math.max(8,down?anchor.bottom+6:anchor.top-bounds.height-6)+'px';
    }
    function outside(event:PointerEvent){
      if(event.target instanceof Node&&!panel.contains(event.target)&&!button.contains(event.target))setOpen(false);
    }
    function scrolled(event:Event){if(event.target!==panel)setOpen(false);}
    place();
    window.addEventListener('pointerdown',outside,true);
    window.addEventListener('resize',place);
    window.addEventListener('scroll',scrolled,true);
    return()=>{
      window.removeEventListener('pointerdown',outside,true);
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',scrolled,true);
    };
  },[open,options.length]);
  useLayoutEffect(()=>{
    if(!open)return;
    const panel=menu.current!,option=panel.children[active] as HTMLElement|undefined;
    if(!option)return;
    const bottom=option.offsetTop+option.offsetHeight;
    if(option.offsetTop<panel.scrollTop)panel.scrollTop=option.offsetTop;
    else if(bottom>panel.scrollTop+panel.clientHeight)panel.scrollTop=bottom-panel.clientHeight;
  },[open,active]);
  return <div className={'hub-select '+className}>
    <button type="button" role="combobox" className="hub-control-select" ref={trigger}
      aria-label={label} aria-describedby={id+'-value'} title={label} aria-haspopup="listbox" aria-expanded={open}
      aria-controls={open?id:undefined} aria-activedescendant={open?optionId(active):undefined}
      onBlur={()=>setOpen(false)} onClick={()=>open?setOpen(false):show()}
      onKeyDown={event=>{
        if(event.nativeEvent.isComposing)return;
        if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();setOpen(false);return;}
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault();
          if(!open)show();
          else setActive(index=>Math.max(0,Math.min(options.length-1,index+(event.key==='ArrowDown'?1:-1))));
        }else if(open&&(event.key==='Home'||event.key==='End')){
          event.preventDefault();setActive(event.key==='Home'?0:options.length-1);
        }else if(open&&(event.key==='Enter'||event.key===' ')){
          event.preventDefault();choose(active);
        }
      }}>
      {icon&&<Icon name={icon} size={16}/>}<span id={id+'-value'}>{options[current]?.label}</span><Icon name="down" size={13}/>
    </button>
    {open&&<div id={id} className="hub-select-list" ref={menu} role="listbox" aria-label={label} popover="manual"
      onMouseDown={event=>event.preventDefault()}>
      {options.map((option,index)=><button type="button" role="option" key={option.value} id={optionId(index)}
        tabIndex={-1} aria-selected={option.value===value} data-active={index===active}
        onPointerMove={event=>{if(event.pointerType==='mouse')setActive(index);}} onClick={()=>choose(index)}>
        <span>{option.label}</span>{option.value===value&&<Icon name="check" size={15}/>}
      </button>)}
    </div>}
  </div>;
}

export function HubViewControl({columns,onChange}:{columns:HubColumns;onChange:(value:HubColumns)=>void}){
  useEditorLanguage();
  const options:HubChoice<HubColumns>[]=[{value:0,label:uiText('列表')},
    ...([2,3,4] as const).map(count=>({value:count,label:uiText('{0} 列',count)}))];
  return <HubSelect value={columns} options={options} label={uiText('浏览布局')} icon={columns?'grid':'panel'} onChange={onChange}/>;
}

export function HubPagination({page,lastAllowed,more,onPage}:{page:number;lastAllowed:number;more:boolean;onPage:(page:number)=>void}){
  const [entry,setEntry]=useState(String(page+1));
  useEffect(()=>setEntry(String(page+1)),[page]);
  function jump(){
    if(/^\d+$/.test(entry)){
      const next=Math.min(lastAllowed,Math.max(0,Number(entry)-1));
      if(next!==page){onPage(next);return;}
    }
    setEntry(String(page+1));
  }
  return <nav className="hub-pagination" aria-label={uiText('分页导航')}>
    <button type="button" className="hub-page-arrow" aria-label={uiText('上一页')} title={uiText('上一页')}
      disabled={page===0} onClick={()=>onPage(page-1)}><Icon name="chevron" size={16}/></button>
    <input type="text" inputMode="numeric" autoComplete="off" aria-label={uiText('输入页码并按 Enter')}
      title={uiText('输入页码并按 Enter')} maxLength={String(lastAllowed+1).length} value={entry}
      onChange={event=>setEntry(event.target.value.replace(/\D/g,''))} onBlur={()=>setEntry(String(page+1))}
      onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();jump();}}}
      onFocus={event=>event.currentTarget.select()}/>
    <button type="button" className="hub-page-arrow" aria-label={uiText('下一页')} title={uiText('下一页')}
      disabled={!more||page>=lastAllowed} onClick={()=>onPage(page+1)}><Icon name="chevron" size={16}/></button>
  </nav>;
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
