import React,{useState} from 'react';
import type {WorldProject} from '../shared';
import {validateSequences,type LevelSequence} from '../presentation';
import {useEditorLanguage} from './language';
import {Modal} from './studio-ui';
import './presentation.css';

export function SequenceDialog({world,onSave,onClose}:{world:WorldProject;onSave:(sequences:LevelSequence[])=>void;onClose:()=>void}){
  const en=useEditorLanguage()==='en',t=(zh:string,eng:string)=>en?eng:zh;
  const [groups,setGroups]=useState(()=>structuredClone(world.sequences??[]));
  const [index,setIndex]=useState(0),[query,setQuery]=useState(''),[error,setError]=useState('');
  const current=groups[index],levels=new Map(world.levels.map(l=>[l.id,l]));
  const used=new Set(groups.flatMap(g=>g.levelIds));
  const names=new Map(world.levelGroups?.map(g=>[g.id,g.title]));
  const available=world.levels.filter(l=>!used.has(l.id)&&[l.title,l.id,names.get(l.folderId??'')??''].some(s=>s.toLowerCase().includes(query.toLowerCase().trim())));
  function change(patch:Partial<LevelSequence>){
    setGroups(groups.map((g,i)=>i===index?{...g,...patch}:g));setError('');
  }
  function move(from:number,to:number){
    const ids=current.levelIds.slice();
    if(from<0||from>=ids.length||to<0||to>=ids.length||from===to)return;
    ids.splice(to,0,...ids.splice(from,1));change({levelIds:ids});
  }
  function add(){
    setGroups([...groups,{id:crypto.randomUUID(),title:t('连续关卡 ','Sequence ')+(groups.length+1),levelIds:[]}]);setIndex(groups.length);setError('');
  }
  function remove(){
    if(current.levelIds.length&&!confirm(t('删除序列？关卡及大地图入口都会保留。','Remove this sequence? Levels and entrances will be kept.')))return;
    setGroups(groups.filter(g=>g!==current));setIndex(Math.max(0,index-1));setError('');
  }
  function save(){
    try{validateSequences(groups,world.levels);onSave(groups);onClose();}
    catch(e){setError((e as Error).message);}
  }
  return <Modal title={t('连续关卡','Level sequences')} onClose={onClose} className="s-story-modal">
    <div className="s-story-body">
      <p>{t('依次过关，最后一关完成后返回大地图。每关只能加入一个序列，现有分组和出口设置保持不变。','Play in order and return to the map after the last level. Each level can join one sequence. Groups and explicit exits stay unchanged.')}</p>
      <div className="s-story-line">
        <select aria-label={t('选择序列','Select sequence')} disabled={!groups.length} value={index} onChange={e=>setIndex(+e.target.value)}>
          {groups.map((g,i)=><option key={g.id} value={i}>{g.title} · {g.levelIds.length}</option>)}
        </select>
        <button onClick={add}>{t('＋ 新建序列','+ New sequence')}</button>
        {current&&<button onClick={remove}>{t('删除序列','Delete sequence')}</button>}
      </div>
      {current?<div className="s-story-columns">
        <section>
          <input aria-label={t('序列名称','Sequence name')} value={current.title} maxLength={100} onChange={e=>change({title:e.target.value})}/>
          <div className="s-story-list">
            {!current.levelIds.length&&<p>{t('从可用关卡中添加，拖动关卡即可排序。','Add available levels, then drag to reorder.')}</p>}
            {current.levelIds.map((id,i)=><div className="s-story-line" key={id} draggable
              onDragStart={e=>{e.dataTransfer.setData('application/x-sstar-sequence',id);e.dataTransfer.effectAllowed='move';}}
              onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(current.levelIds.indexOf(e.dataTransfer.getData('application/x-sstar-sequence')),i);}}>
              <small>⠿ {i+1}</small><span title={id}>{levels.get(id)?.title}</span>
              <button title={t('上移','Move up')} disabled={!i} onClick={()=>move(i,i-1)}>↑</button>
              <button title={t('下移','Move down')} disabled={i===current.levelIds.length-1} onClick={()=>move(i,i+1)}>↓</button>
              <button title={t('移出序列','Remove from sequence')} onClick={()=>change({levelIds:current.levelIds.filter(k=>k!==id)})}>×</button>
            </div>)}
          </div>
          {!!current.levelIds.length&&<small>↳ {t('返回大地图','Return to map')}</small>}
        </section>
        <section>
          <input placeholder={t('搜索可用关卡、分组','Search available levels or groups')} value={query} onChange={e=>setQuery(e.target.value)}/>
          <div className="s-story-list">
            {!available.length&&<p>{t('没有可添加的关卡','No available levels')}</p>}
            {available.map(l=><button key={l.id} title={l.id} onClick={()=>change({levelIds:[...current.levelIds,l.id]})}>＋ {l.title} <small>{names.get(l.folderId??'')}</small></button>)}
          </div>
        </section>
      </div>:<p>{t('尚未创建序列。未加入序列的关卡仍然独立游玩。','No sequences yet. Unassigned levels are played separately.')}</p>}
      {error&&<div role="alert" className="s-error">{error}</div>}
    </div>
    <footer><button onClick={onClose}>{t('取消','Cancel')}</button><button className="s-primary" onClick={save}>{t('应用序列','Apply sequences')}</button></footer>
  </Modal>;
}
