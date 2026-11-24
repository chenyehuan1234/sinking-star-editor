import {uiText, useEditorLanguage} from './language';
import React,{useLayoutEffect,useRef,type ReactNode} from 'react';
import {Icon} from './studio-ui';

export function HubModal({title,onClose,children,wide=false}:{title:string;onClose:()=>void;children:ReactNode;wide?:boolean}){
 useEditorLanguage();
  const element=useRef<HTMLDialogElement>(null);
  const backdropPointer=useRef<number|null>(null);
  useLayoutEffect(()=>{element.current?.showModal();},[]);
  return <dialog ref={element} className={'hub-modal'+(wide?' hub-modal-wide':'')} aria-label={title}
    onCancel={event=>{event.preventDefault();onClose();}}
    onPointerDown={event=>{backdropPointer.current=event.button===0&&event.target===event.currentTarget?event.pointerId:null;}}
    onPointerCancel={()=>{backdropPointer.current=null;}}
    onPointerUp={event=>{
      const close=backdropPointer.current===event.pointerId&&event.target===event.currentTarget;
      backdropPointer.current=null;
      if(close)onClose();
    }}>
    <div className="hub-modal-body">
      <header><strong>{title}</strong><button type="button" className="hub-icon" aria-label={uiText("关闭")} onClick={onClose}><Icon name="close"/></button></header>
      {children}
    </div>
  </dialog>;
}
