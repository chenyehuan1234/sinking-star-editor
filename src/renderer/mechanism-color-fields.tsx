import React,{useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {mechanismHex,mechanismRgb} from '../mechanism-color';
import {uiText,useEditorLanguage} from './language';
import {IconButton} from './studio-ui';

export function MechanismColorFields({color,onChange,disabled=false,paletteLabel="机关调色板"}:{color:string;onChange:(color:string)=>void;disabled?:boolean;paletteLabel?:string}){
  useEditorLanguage();
  const [draft,setDraft]=useState(color);
  const [emptyChannel,setEmptyChannel]=useState<number|null>(null);
  useEffect(()=>setDraft(color),[color]);
  const rgb=mechanismRgb(draft);
  function change(next:string){setDraft(next);onChange(next);}
  return <div className="s-mechanism-rgb">
    <label className="s-mechanism-swatch"><input type="color" aria-label={uiText(paletteLabel)} value={draft} disabled={disabled} onChange={event=>change(event.target.value)}/><code>{draft.toUpperCase()}</code></label>
    {(['R','G','B'] as const).map((axis,index)=><label key={axis}>{axis}<input type="number" aria-label={axis+' 0–255'} min={0} max={255} step={1} value={emptyChannel===index?'':rgb[index]} disabled={disabled} onBlur={()=>setEmptyChannel(null)} onChange={event=>{
      const value=event.target.valueAsNumber;
      setEmptyChannel(Number.isFinite(value)?null:index);
      if(!Number.isFinite(value))return;
      const next=[...rgb] as typeof rgb;
      next[index]=value;
      change(mechanismHex(next));
    }}/></label>)}
  </div>;
}

export function SwitchColorPopover({color,anchor,onChange,onClose}:{color:string;anchor:DOMRect;onChange:(color:string)=>void;onClose:()=>void}){
  useEditorLanguage();
  return createPortal(<div className="s-gate-shade" onPointerDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <div className="s-gate-popover" role="dialog" aria-modal="true" aria-label={uiText("自选颜色压力开关")}
      style={{left:Math.max(8,Math.min(innerWidth-308,anchor.left)),top:Math.max(8,Math.min(innerHeight-158,anchor.top-142))}}
      onKeyDown={event=>{event.stopPropagation();if(event.key==='Escape'&&!event.nativeEvent.isComposing)onClose();}}>
      <header><strong>{uiText("自选颜色压力开关")}</strong><IconButton icon="close" label="完成" autoFocus onClick={onClose}/></header>
      <MechanismColorFields color={color} onChange={onChange}/>
    </div>
  </div>,document.body);
}
