import React,{useEffect,useMemo,useRef,useState} from 'react';
import type {EntityView} from '../shared';
import {speakers,validatePresentation,type DialogueClip,type DialogueLine,type StoryCue,type Trigger} from '../presentation';
import {useEditorLanguage} from './language';
import {Icon,Modal} from './studio-ui';
import {boundDialogue,dialogueExcerpt,dialogueIndex,dialogueKeywords,dialogueMatches,dialogueSearchText,speakerLabel} from './dialogue-search';
import './presentation.css';

const labels={start:['开局','Start'],win:['过关','Win'],area:['走进区域','Enter area'],checkpoint:['存档点','Checkpoint']};
const triggers=Object.keys(labels) as Trigger[];
const blankLine=():DialogueLine=>({speaker:'warrior',text:'',seconds:3});
interface Props {
  entities:EntityView[];selected?:number;cues:StoryCue[];
  load:()=>Promise<DialogueClip[]>;onClose:()=>void;onChange:(cues:StoryCue[])=>void;
  locked:(e:EntityView)=>boolean;
}

export function StoryDialog({entities,selected,cues,load,onClose,onChange,locked}:Props){
  const en=useEditorLanguage()==='en',t=(zh:string,eng:string)=>en?eng:zh;
  const assigned=new Map(cues.map(c=>[c.trigger+':'+c.target,c]));
  const targets=entities.filter(e=>e.editable&&(e.story||assigned.has('area:'+e.id)));
  const options=triggers.flatMap(trigger=>targets.filter(e=>e.story?.[trigger]!==undefined||assigned.has(trigger+':'+e.id)).map(entity=>({entity,trigger})));
  const [index,setIndex]=useState(()=>Math.max(0,options.findIndex(o=>o.entity.id===selected)));
  const [clips,setClips]=useState<DialogueClip[]|null>(null),[error,setError]=useState('');
  const [findTarget,setFindTarget]=useState(false),[targetQuery,setTargetQuery]=useState('');
  const library=useMemo(()=>new Map(clips?.map(clip=>[clip.id,clip])),[clips]);
  useEffect(()=>{let live=true;load().then(rows=>{if(live)setClips(rows);}).catch(e=>{if(live)setError(String(e));});return()=>{live=false;};},[]);
  const option=options[index],trigger=option?.trigger,target=option?.entity;
  const match=(cue:StoryCue)=>cue.trigger===trigger&&cue.target===target?.id;
  const cue=cues.find(match);
  const terms=dialogueKeywords(targetQuery);
  const rows=options.map(({entity:e,trigger:k},i)=>{
    const bound=assigned.get(k+':'+e.id);
    const clip=boundDialogue(bound,e.story?.[k],library);
    const coord=e.position?.map(n=>Number(n.toFixed(2))).join(', ');
    const title=labels[k][en?1:0]+' · '+(e.mesh||e.type)+' #'+e.id+' ('+coord+')';
    const search=findTarget?dialogueSearchText(...labels[k],title,e.type,
      String(e.nativeProperties?.find(p=>p.field.name==='entity_name')?.value??''),
      clip?dialogueIndex(clip).search:''):'';
    return {i,title,clip,search};
  });
  const hits=findTarget?rows.filter(row=>dialogueMatches(row.search,terms)):[];
  function chooseTarget(i:number){
    setIndex(i);setFindTarget(false);setTargetQuery('');
  }
  function save(next?:StoryCue){
    const rest=cues.filter(c=>!match(c));
    onChange(next?[...rest,next]:rest);onClose();
  }
  return <Modal title={t('剧情与对话','Story & dialogue')} onClose={onClose} className="s-story-modal">
    <div className="s-story-body">
      <p>{t('开局和通关对话绑定角色。走入触发区或到达存档点时，也可以播放一段对话。','Bind opening and victory lines to a character, or play a conversation at a zone or checkpoint.')}</p>
      {!option?<p>{t('请先放置角色、存档点或绘制剧情区域。','Add a character, checkpoint or dialogue zone first.')}</p>:<>
        <div className="s-story-line">
          <label htmlFor="story-source">{t('触发时机与对象','Trigger and target')}</label>
          <select id="story-source" value={index} onChange={e=>chooseTarget(+e.target.value)}>
            {rows.map(row=><option key={row.i} value={row.i}>{row.title}{row.clip?' ●':''}</option>)}
          </select>
          <button className="s-dialogue-find" aria-expanded={findTarget} onClick={()=>setFindTarget(!findTarget)}>
            <Icon name="search" size={14}/>{t('查找本关对话','Find in level')}
          </button>
        </div>
        {findTarget&&<section className="s-dialogue-targets">
          <div className="s-story-line">
            <input autoFocus type="search" aria-label={t('检索本关','Search this level')} value={targetQuery}
              placeholder={t('搜已绑定的原版或自写台词、触发时机、对象编号','Search assigned lines, triggers or object IDs')}
              onChange={e=>setTargetQuery(e.target.value)} onKeyDown={e=>{
                if(e.nativeEvent.isComposing)return;
                if(e.key==='Enter'&&hits.length){e.preventDefault();chooseTarget(hits[0].i);}
                if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setFindTarget(false);}
              }}/>
            <small aria-live="polite">{hits.length} / {rows.length}</small>
          </div>
          <div className="s-story-list">
            {hits.map(({i,title,clip})=><button key={i} aria-pressed={index===i} onClick={()=>chooseTarget(i)}>
              <small>{title}</small><div>{clip?dialogueExcerpt(clip.text,terms)||clip.id:t('未绑定','Unassigned')}</div>
            </button>)}
            {!hits.length&&<p>{t('本关没有匹配的触发点','No matching triggers in this level')}</p>}
          </div>
        </section>}
        {error&&<div role="alert" className="s-error">{error}</div>}
        {locked(target)?<p>{t('请先解锁该对象，再修改对话。','Unlock the target before editing dialogue.')}</p>:
          <CueEditor key={trigger+target.id} {...{trigger,target,cue,clips,save,onClose}}/>}
      </>}
    </div>
  </Modal>;
}

function CueEditor({target,trigger,cue,clips,save,onClose}:{target:EntityView;trigger:Trigger;cue?:StoryCue;clips:DialogueClip[]|null;save:(cue?:StoryCue)=>void;onClose:()=>void}){
  const en=useEditorLanguage()==='en',t=(zh:string,eng:string)=>en?eng:zh;
  const [custom,setCustom]=useState(!!cue?.lines),[lines,setLines]=useState(cue?.lines??[blankLine()]);
  const [query,setQuery]=useState(''),[id,setId]=useState(cue?.clip??target.story?.[trigger]??'');
  const [delay,setDelay]=useState(String(cue?.delay??target.story?.delay??0)),[error,setError]=useState('');
  const timed=trigger==='start'||trigger==='checkpoint';
  const [speaker,setSpeaker]=useState(''),[voiced,setVoiced]=useState(false);
  const searchField=useRef<HTMLInputElement>(null);
  const list=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(list.current)list.current.scrollTop=0;},[query,speaker,voiced]);
  const current=clips?.find(c=>c.id===id);
  const catalog=useMemo(()=>clips?.map(dialogueIndex),[clips]);
  const actors=useMemo(()=>[...new Set(clips?.flatMap(c=>c.speakers))].sort(),[clips]);
  const terms=dialogueKeywords(query);
  const results=catalog?.filter(({clip,search})=>(!speaker||clip.speakers.includes(speaker))&&
    (!voiced||clip.audio)&&dialogueMatches(search,terms));
  const filtered=!!(query||speaker||voiced);
  function resetSearch(){setQuery('');setSpeaker('');setVoiced(false);searchField.current?.focus();}
  let elapsed=0;
  const starts=lines.map(line=>{const start=elapsed;elapsed+=line.seconds||0;return start;});
  function patch(i:number,values:Partial<DialogueLine>){setLines(lines.map((l,j)=>i===j?{...l,...values}:l));}
  function apply(){
    try{
      if(!custom&&!current)throw Error(t('请选择一段原版对话','Choose an original conversation.'));
      const next:StoryCue={target:target.id,trigger,...timed?{delay:delay===''?NaN:+delay}:{},...custom?{lines}:{clip:id}};
      validatePresentation({cues:[next]});save(next);
    }catch(e){setError((e as Error).message);}
  }
  return <>
    <div className="s-story-line">
      <button aria-pressed={!custom} onClick={()=>setCustom(false)}>{t('原版对白','Original dialogue')}</button>
      <button aria-pressed={custom} onClick={()=>setCustom(true)}>{t('自写字幕 · 实验','Custom subtitles · Experimental')}</button>
      {timed&&<label>{t('延迟（秒）','Delay (s)')} <input type="number" min={0} max={600} step=".1" value={delay} onChange={e=>setDelay(e.target.value)}/></label>}
    </div>
    {custom?<section>
      <p>{t('无配音。每行一句，按顺序播放。需要在游戏中开启字幕，显示和时长仍待实机验证。','No voiceover. One line at a time. Enable in-game subtitles. Timing and display are experimental.')}</p>
      <div className="s-story-list">
        {lines.map((line,i)=><div className="s-story-line" key={i}>
          <small>{+starts[i].toFixed(3)} s</small>
          <select aria-label={t('说话人','Speaker')} value={line.speaker} onChange={e=>patch(i,{speaker:e.target.value as DialogueLine['speaker']})}>
            {Object.entries(speakers).map(([key,title])=><option value={key} key={key}>{en?key:title}</option>)}
          </select>
          <input type="text" maxLength={300} placeholder={t('输入台词','Write a line')} value={line.text} onChange={e=>patch(i,{text:e.target.value})}/>
          <label><input aria-label={t('显示秒数','Duration in seconds')} type="number" min={.5} max={60} step=".5" value={line.seconds||''} onChange={e=>patch(i,{seconds:+e.target.value})}/> {t('秒','s')}</label>
          <button title={t('删除此句','Remove line')} disabled={lines.length===1} onClick={()=>setLines(lines.filter((_,j)=>i!==j))}>×</button>
        </div>)}
      </div>
      <small>{t('预计总时长','Estimated duration')} {+elapsed.toFixed(3)} s</small>
      <button disabled={lines.length>=100} onClick={()=>setLines([...lines,blankLine()])}>{t('＋ 添加台词','+ Add line')}</button>
    </section>:<>
      <div className="s-story-line s-dialogue-search" role="search">
        <Icon name="search" size={16}/>
        <input type="search" ref={searchField} aria-label={t('检索原版对白','Search original dialogue')}
          placeholder={t('搜台词、角色或编号，可用空格组合关键词','Search lines, speakers or IDs with multiple keywords')}
          value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
            if(e.nativeEvent.isComposing)return;
            if(e.key==='Enter'&&results?.length){e.preventDefault();setId(results[0].clip.id);}
            if(e.key==='Escape'&&filtered){e.stopPropagation();e.preventDefault();resetSearch();}
          }}/>
        <select aria-label={t('筛选说话人','Filter by speaker')} value={speaker} onChange={e=>setSpeaker(e.target.value)}>
          <option value="">{t('全部说话人','All speakers')}</option>
          {actors.map(key=><option key={key} value={key}>{en?key:speakerLabel(key)}</option>)}
        </select>
        <label><input type="checkbox" checked={voiced} onChange={e=>setVoiced(e.target.checked)}/>{t('有配音','Voiced')}</label>
        <small aria-live="polite">{results?.length??0} / {clips?.length??0}</small>
        <button disabled={!filtered} onClick={resetSearch}>{t('清空','Clear')}</button>
      </div>
      <div className="s-story-columns">
      <section>
        <div className="s-story-list" ref={list}>
          {results?.map(({clip})=><button key={clip.id} aria-pressed={id===clip.id} onClick={()=>setId(clip.id)}>
            <small>{clip.id}</small><div>{dialogueExcerpt(clip.text,terms)}</div>
          </button>)}
          {!results?.length&&<p>{results?t('没有匹配的对话','No matches'):t('读取原版字幕…','Reading subtitles…')}</p>}
        </div>
      </section>
      <section className="s-story-preview" key={id}>
        {current?<><strong>{current.id}</strong><small>{current.audio?t('已找到原版语音','Original voice file found'):t('未找到语音','No voice file found')} · {current.speakers.map(s=>en?s:speakerLabel(s)).join(' / ')}</small><p>{current.text}</p></>:<p>{t('选择对话，查看完整台词','Choose a conversation to preview it.')}</p>}
      </section>
      </div>
    </>}
    {error&&<div role="alert" className="s-error">{error}</div>}
    <footer>
      {cue&&<button onClick={()=>save()}>{t('恢复模板','Restore template')}</button>}
      {(cue||target.story?.[trigger])&&<button onClick={()=>save({trigger,target:target.id,clip:''})}>{t('关闭对话','Disable dialogue')}</button>}
      <button onClick={onClose}>{t('取消','Cancel')}</button><button className="s-primary" onClick={apply}>{t('应用对话','Apply dialogue')}</button>
    </footer>
  </>;
}
