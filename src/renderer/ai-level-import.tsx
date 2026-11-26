import React,{useEffect,useId,useMemo,useRef,useState} from 'react';
import {aiEdgeOffsets,aiLevelFormat,aiLevelVersion,aiPlacementOrder,aiTerrainColorKey,isAiMirror,parseAiLevelDocument,type AiLevel,type AiLevelIssue,type AiObjectType} from '../ai-level';
import {aiPromptMaterial} from '../ai-level-prompts';
import type {DownloadedLevel,HomeApi} from '../home-types';
import {AiPromptLibrary} from './ai-prompt-library';
import {HubModal} from './hub-modal';
import {uiText,useEditorLanguage} from './language';
import {Icon} from './studio-ui';

const objects:Record<AiObjectType,[string,string,string]>={
  hero:['R','角色','#175843'], rock:['O','石块','#404c55'], crystal:['C','晶体','#286075'], exit:['X','出口','#5e4322'],
  gate:['G','门闸','#6a4819'], switch:['S','压力开关','#6a4819'], gem:['J','宝石','#573a8b'], gem_slot:['U','宝石槽','#6b57a2'],
  beam:['B','光束发射器','#ab472c'], mirror:['M','普通镜','#245667'], magic_mirror:['M+','魔法镜','#245667'], mirrorable_mirror:['M↔','可镜像镜','#3d637b'],
  goblin:['G!','哥布林','#a2402e'], dragon:['D','敌对龙','#a2402e'], fence:['━','栅栏','#c28643'],
};
const arrows={N:'↑',E:'→',S:'↓',W:'←',NE:'↗',NW:'↖',SW:'↙',SE:'↘'};
const mirrorArrows={N:'↗',E:'↘',S:'↙',W:'↖'};

function AiLevelPreview({level}:{level:AiLevel}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [lowerOnly,setLowerOnly]=useState(false);
  const showLower=lowerOnly&&!!level.lowerGrid;
  const width=level.grid[0].length,height=level.grid.length;
  const used=[...new Set(level.objects.map(o=>o.type))];
  const hasInvertedGate=level.objects.some(o=>o.type==='gate'&&o.inverted);
  useEffect(()=>{
    const ctx=canvas.current?.getContext('2d');if(!ctx)return;
    const cell=32,colors=level.terrainColors;
    const overrides=new Map(colors?.cells?.map(({surface,at:[x,y],color})=>[aiTerrainColorKey(surface,x,y),color]));
    ctx.fillStyle=level.lowerGrid?'#192228':'#303e42';ctx.fillRect(0,0,(width+2)*cell,(height+2)*cell);
    for(const [row,line] of level.grid.entries()) for(let col=0;col<width;col++){
      const lower=level.lowerGrid?.[row][col]==='.';
      const top=showLower?'~':line[col];
      const surface=top==='#'?'wall':top==='.'?'floor':lower?'lowerFloor':null;
      const fallback=surface==='wall'?'#303e42':surface==='floor'?'#d9ddd8':'#8aadaa';
      ctx.fillStyle=surface?overrides.get(aiTerrainColorKey(surface,col,row))??colors?.[surface]??(surface==='lowerFloor'?colors?.floor:undefined)??fallback:'#1d2a31';
      ctx.fillRect((col+1)*cell+1,(row+1)*cell+1,cell-2,cell-2);
    }
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 13px ui-monospace, monospace';
    const groups=new Map<string,number>();
    const counts=new Map<string,number>();
    const visible=showLower?level.objects.filter(object=>object.z===-1):level.objects;
    for(const {at,type} of visible){
      if(type==='fence')continue;
      const key=at.join(',');
      counts.set(key,(counts.get(key)??0)+1);
    }
    let nextGroup=1;
    for(const object of aiPlacementOrder(visible)){
      if(object.type==='fence')continue;
      const x=(object.at[0]+1.5)*cell,y=(object.at[1]+1.5)*cell;
      const stacked=(counts.get(object.at.join(','))??0)>1;
      let [letter,,color]=objects[object.type];
      if(object.type==='hero'){
        const number=(object.group&&groups.get(object.group))||nextGroup++;
        if(object.group)groups.set(object.group,number);
        letter=String(number);
      }
      if(object.type==='gate'&&object.inverted)letter='g';
      if(isAiMirror(object)&&object.reflection&&object.reflection!=='horizontal')letter=object.reflection==='up'?'M↑':'M↓';
      if(object.type==='switch'||object.type==='gem_slot'){
        ctx.strokeStyle=object.type==='switch'?level.channels![object.channel]:color;
        ctx.lineWidth=3;ctx.strokeRect(x-12,y-12,24,24);
        ctx.fillStyle=color;ctx.fillText(letter,x+8,y+8);
      }else if(stacked&&(object.type==='gate'||object.type==='exit')){
        // Give a stacked gate and exit separate corners and leave the center for occupants.
        const left=x+(object.type==='gate'?-14:3);
        ctx.save();
        ctx.fillStyle=color;ctx.fillRect(left,y-14,11,11);
        if(object.type==='gate'){
          ctx.strokeStyle=level.channels![object.channel];ctx.lineWidth=1.5;ctx.strokeRect(left,y-14,11,11);
        }
        ctx.font='bold 10px ui-monospace, monospace';ctx.fillStyle='#fff';ctx.fillText(letter,left+5.5,y-8);
        ctx.restore();
      }else{
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,stacked?8:10,0,2*Math.PI);ctx.fill();
        if(object.type==='gate'){
          ctx.strokeStyle=level.channels![object.channel];ctx.lineWidth=3;ctx.stroke();
        }
        ctx.strokeStyle='#202932';ctx.lineWidth=2;ctx.strokeText(letter,x,y+1);
        ctx.fillStyle='#fff';ctx.fillText(letter,x,y+1);
      }
      if('facing' in object){
        ctx.fillStyle='#26343b';ctx.fillText(isAiMirror(object)&&!object.rotate45?mirrorArrows[object.facing]:arrows[object.facing],x+10,y-11);
      }
    }
    for(const object of visible){
      if(object.type!=='fence')continue;
      const [dx,dy]=aiEdgeOffsets[object.edge];
      const x=(object.at[0]+1.5+dx/2)*cell,y=(object.at[1]+1.5+dy/2)*cell;
      ctx.lineWidth=3;ctx.strokeStyle=objects.fence[2];
      ctx.beginPath();
      ctx.moveTo(x-dy*(cell/2-1),y-dx*(cell/2-1));ctx.lineTo(x+dy*(cell/2-1),y+dx*(cell/2-1));
      ctx.stroke();
    }
  },[level,width,height,showLower]);
  return <section className="ai-board" aria-label={uiText('俯视预览')}>
    <header><strong>{level.name}</strong><small>{uiText('{0} × {1} 格 · {2} 个物件',width,height,level.objects.length)}</small></header>
    {level.lowerGrid&&<div className="ai-board-layers">
      <button type="button" aria-pressed={!showLower} onClick={()=>setLowerOnly(false)}>{uiText('两层合成')}</button>
      <button type="button" aria-pressed={showLower} onClick={()=>setLowerOnly(true)}>{uiText('仅下层')}</button>
    </div>}
    <canvas ref={canvas} width={(width+2)*32} height={(height+2)*32} role="img" aria-label={uiText('俯视预览')}/>
    <div className="ai-board-legend">{used.map(type=><span key={type}><b>{type==='hero'?'1, 2':objects[type][0]}</b>{uiText(type==='hero'?'角色控制组':objects[type][1])}</span>)}{hasInvertedGate&&<span><b>g</b>{uiText('反向响应')}</span>}{level.lowerGrid&&<><span><b className="ai-lower-swatch"/>{uiText('下层地面')}</span><span><b className="ai-hole-swatch"/>{uiText('留空')}</span></>}</div>
  </section>;
}

export function AiLevelImport({api,onClose,onImport}:{api:HomeApi;onClose:()=>void;onImport:(items:DownloadedLevel[],partial:boolean)=>void}){
  const language=useEditorLanguage();
  const [text,setText]=useState(''),[prompts,setPrompts]=useState(false);
  const [attempted,setAttempted]=useState(false);
  const [previewIndex,setPreviewIndex]=useState(0);
  const [pending,setPending]=useState<'file'|'paste'|'open'|null>(null);
  const [failure,setFailure]=useState<AiLevelIssue[]>([]),[readError,setReadError]=useState('');
  const [partialCount,setPartialCount]=useState(0);
  const id=useId();
  const source=useRef<HTMLTextAreaElement>(null);
  const parsed=useMemo(()=>text.trim()||attempted?parseAiLevelDocument(text):null,[text,attempted]);
  const levels=parsed&&'levels' in parsed?parsed.levels:[];
  const level=levels[previewIndex]?.level;
  const issues=attempted&&parsed&&'issues' in parsed?parsed.issues:failure;
  const warnings=parsed&&'warnings' in parsed?parsed.warnings:[];
  function update(value:string){setText(value);setPreviewIndex(0);setFailure([]);setReadError('');setPartialCount(0);}
  async function loadText(mode:'file'|'paste'){
    if(pending)return;
    setPending(mode);setReadError('');
    try{
      const value=mode==='file'?await api.chooseAiLevel():await api.pasteAiLevel();
      if(value!==null){update(value);setAttempted(true);}
      else if(mode==='paste')setReadError('剪贴板没有可粘贴的文本。');
    }catch(error){setReadError(String(error).replace(/^Error: Error invoking remote method '[^']+': Error: /,''));}
    finally{setPending(null);}
  }
  async function importLevel(){
    if(pending)return;
    setAttempted(true);
    if(!level){source.current?.focus();return;}
    setPending('open');setFailure([]);setReadError('');setPartialCount(0);
    try{
      const result=await api.importAiLevel(text);
      const partial=Boolean(result.issues?.length);
      if(result.items.length)onImport(result.items,partial);
      if(partial){setFailure(result.issues!);setPartialCount(result.items.length);}
    }catch(error){setReadError(String(error).replace(/^Error: Error invoking remote method '[^']+': Error: /,''));}
    finally{setPending(null);}
  }
  return <HubModal title={uiText('AI 导入')} wide onClose={()=>{if(!pending)onClose();}}>
    <div className="ai-import-dialog">
      {prompts?<><AiPromptLibrary/><button type="button" className="hub-button" onClick={()=>setPrompts(false)}>{uiText('返回导入')}</button></>:
        <form onSubmit={event=>{event.preventDefault();void importLevel();}} aria-busy={pending!==null}>
          <div className="ai-import-layout">
            <div className="ai-import-editor">
              <label htmlFor={id}>{uiText('粘贴 AI 关卡 JSON')}</label>
              <textarea ref={source} autoFocus id={id} spellCheck={false} value={text} readOnly={pending!==null}
                aria-invalid={issues.length>0} aria-describedby={issues.length||readError?id+'-errors':undefined}
                placeholder={'{ "format": "'+aiLevelFormat+'", "version": '+aiLevelVersion+', … }'} onChange={e=>update(e.target.value)} onPaste={()=>setAttempted(true)}
                onBlur={()=>{if(text.trim())setAttempted(true);}}/>
              <div className="hub-actions">
                <button type="button" className="hub-button" disabled={pending!==null} onClick={()=>void loadText('paste')}><Icon name="copy"/>{uiText('粘贴文本')}</button>
                <button type="button" className="hub-button" disabled={pending!==null} onClick={()=>void loadText('file')}><Icon name="folder"/>{uiText('选择 JSON 文件')}</button>
                <button type="button" className="hub-button" disabled={pending!==null} onClick={()=>{update(aiPromptMaterial(language,'reference','example'));setAttempted(true);}}>{uiText('载入示例')}</button>
              </div>
            </div>
            {level?<div className="ai-preview-stack">
              {levels.length>1&&<label className="ai-batch-selector">{uiText('预览关卡（共 {0} 关）',levels.length)}
                <select value={previewIndex} onChange={event=>setPreviewIndex(Number(event.target.value))}>
                  {levels.map(({level,path},index)=><option key={path} value={index}>{index+1}. {level.name}</option>)}
                </select>
              </label>}
              <AiLevelPreview level={level}/>
            </div>:<div className="ai-board ai-board-empty"><Icon name="grid" size={28}/><span>{uiText('有效的关卡会在此显示俯视预览。')}</span></div>}
          </div>
          {(issues.length>0||readError)&&<div id={id+'-errors'} className="hub-message hub-error ai-level-issues" role="alert">
            {readError&&<span>{uiText(readError)}</span>}
            {partialCount>0&&<div>{uiText('本批已有 {0} 关入库。修正问题后可重试，已收录的关卡会复用。',partialCount)}</div>}
            {issues.map(({path,message,values},index)=><div key={index}><code>{path}</code> {uiText(message,...values??[])}</div>)}
          </div>}
          {warnings.length>0&&<details className="hub-message ai-level-issues"><summary>{uiText('{0} 条布局提醒',warnings.length)}</summary>
            {warnings.map(({path,message},index)=><div key={index}><code>{path}</code> {uiText(message)}</div>)}
          </details>}
          <footer className="hub-actions ai-import-footer">
            <button type="button" className="hub-button" disabled={pending!==null} onClick={()=>setPrompts(true)}><Icon name="help"/>{uiText('提示词库')}</button>
            <button type="button" className="hub-button" disabled={pending!==null} onClick={onClose}>{uiText('取消')}</button>
            <button type="submit" className="hub-primary" disabled={pending!==null}>{pending==='open'?uiText('正在转换 AI 关卡…'):levels.length>1?uiText('导入 {0} 关到本机',levels.length):uiText('导入本机关卡库')}</button>
          </footer>
        </form>}
    </div>
  </HubModal>;
}
