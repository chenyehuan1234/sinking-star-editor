import React,{useEffect,useState,type ReactNode} from 'react';
import {searchKey} from '../level-catalog';
import {HubActionMenu,HubSelect} from './hub-view';
import {HubModal} from './hub-modal';
import {uiText} from './language';
import {readPref,writePref} from './local-preferences';
import {Icon} from './studio-ui';

type Folder={id:string;name:string};
type Organization={folders:Folder[];membership:Record<string,string>};
type Request={kind:'create'}|{kind:'rename'|'remove';folder:Folder}|{kind:'move';keys:string[]};

const empty:Organization={folders:[],membership:{}};
const ungrouped='';

export function useLibraryGroups(scope:'local'|'community'){
  const preference='hubLibraryGroups:'+scope;
  const [state,setState]=useState(()=>({preference,value:readPref(preference,empty)}));
  const value=state.preference===preference?state.value:readPref(preference,empty);
  useEffect(()=>{
    function reload(event:StorageEvent){
      if(event.key===null||event.key==='sstar04:'+preference)setState({preference,value:readPref(preference,empty)});
    }
    window.addEventListener('storage',reload);
    return()=>window.removeEventListener('storage',reload);
  },[preference]);
  function update(change:(organization:Organization)=>Organization){
    const next=change(readPref(preference,empty));
    writePref(preference,next);
    setState({preference,value:next});
  }
  function forget(keys:string[]){
    const removed=new Set(keys);
    update(organization=>({...organization,membership:Object.fromEntries(Object.entries(organization.membership).filter(([key])=>!removed.has(key)))}));
  }
  return {value,update,forget};
}

export function LibraryGroupDialog({request,organization,onChange,onClose}:{request:Request;organization:Organization;onChange:(change:(state:Organization)=>Organization)=>void;onClose:()=>void}){
  const moving=request.kind==='move';
  const [destination,setDestination]=useState(()=>moving?organization.membership[request.keys[0]]??(organization.folders.length?'':'+'):'');
  const [name,setName]=useState(request.kind==='rename'?request.folder.name:'');
  const [error,setError]=useState('');
  const naming=request.kind==='create'||request.kind==='rename'||moving&&destination==='+';
  const title=request.kind==='create'?'新建关卡分组':request.kind==='rename'?'重命名分组':request.kind==='remove'?'移除分组':'移至分组';
  function submit(){
    const normalized=name.trim();
    const renameId=request.kind==='rename'?request.folder.id:undefined;
    if(naming&&!normalized)return;
    if(naming&&organization.folders.some(folder=>folder.id!==renameId&&searchKey(folder.name)===searchKey(normalized))){
      setError('已存在同名分组');
      return;
    }
    const created=request.kind==='create'||moving&&destination==='+'?{id:crypto.randomUUID(),name:normalized}:undefined;
    onChange(state=>{
      let folders=created?[...state.folders,created]:state.folders;
      let membership=state.membership;
      if(request.kind==='rename')folders=folders.map(folder=>folder.id===request.folder.id?{...folder,name:normalized}:folder);
      if(request.kind==='remove'){
        folders=folders.filter(folder=>folder.id!==request.folder.id);
        membership=Object.fromEntries(Object.entries(membership).filter(([,id])=>id!==request.folder.id));
      }
      if(request.kind==='move'){
        const groupId=created?.id??destination;
        membership={...membership};
        for(const key of request.keys){
          if(folders.some(folder=>folder.id===groupId))membership[key]=groupId;
          else delete membership[key];
        }
      }
      return {folders,membership};
    });
    onClose();
  }
  return <HubModal title={uiText(title)} onClose={onClose}>
    <form className="hub-manage-form" onSubmit={event=>{event.preventDefault();submit();}}>
      {moving&&<div className="hub-refinement-control"><span>{uiText('目标分组')}</span>
        <HubSelect label={uiText('目标分组')} value={destination} onChange={value=>{setDestination(value);setError('');}}
          options={[{value:ungrouped,label:uiText('未分组')},...organization.folders.map(folder=>({value:folder.id,label:folder.name})),{value:'+',label:uiText('新建关卡分组')}]}/>
      </div>}
      {naming&&<label>{uiText('分组名称')}<input autoFocus={!moving} maxLength={100} required value={name} onChange={event=>{setName(event.target.value);setError('');}}/></label>}
      {request.kind==='remove'&&<p>{uiText('移除「{0}」后，组内关卡将回到未分组。',request.folder.name)}</p>}
      {error&&<p className="hub-message hub-error" role="alert">{uiText(error)}</p>}
      <div className="hub-actions"><button type="button" className="hub-button" onClick={onClose}>{uiText('取消')}</button>
        <button type="submit" className="hub-primary">{uiText(request.kind==='remove'?'移除分组':moving?'移动':'保存')}</button>
      </div>
    </form>
  </HubModal>;
}

export function LibraryGroupSection({folder,count,open,onToggle,children,actions}:{folder?:Folder;count:number;open:boolean;onToggle:()=>void;children:ReactNode;actions?:ReactNode}){
  const title=folder?.name??uiText('未分组');
  return <section className="hub-library-folder">
    <div className="hub-library-folder-head">
      <button type="button" aria-expanded={open} className="hub-folder-toggle" onClick={onToggle}>
        <Icon name={open?'down':'chevron'} size={12}/><Icon name={folder?'folder':'cube'} size={17}/><strong>{title}</strong><small>{uiText('{0} 关',count)}</small>
      </button>
      {actions&&<HubActionMenu title={title}>{actions}</HubActionMenu>}
    </div>
    {open&&children}
  </section>;
}
export type LibraryGroupRequest=Request;
