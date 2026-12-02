import {uiText, uiMessage, useEditorLanguage} from './language';
import React,{useState} from 'react';
import {Icon,Modal} from './studio-ui';
import type {RunRequest,WorldProject} from '../shared';
import type {NativeWorldProject} from '../v08-types';
import type {ExportRequest,ExportResult} from '../export-types';

type Props={
  project:WorldProject|NativeWorldProject;current?:string;levels:{id:string;title:string}[];
  singleLevel?:boolean;
  onClose:()=>void;onDone:(status:string)=>void;onShare?:(single:boolean)=>Promise<void>;onCover?:()=>Promise<void>;onLibraryAdd?:()=>Promise<void>;
};

export function exportStatus(result:ExportResult){
  if(result.levelCount===0)return uiText('本次没有可转换的关卡 · 报告 {0}',result.reportPath??result.path);
  if(result.reportPath)return uiText('已导出 {0} 关 · {1} · 转换报告 {2}',result.levelCount,result.path,result.reportPath);
  return uiText('已导出 {0}',result.path);
}

export function ExportDialog({project,current,levels,singleLevel,onClose,onDone,onShare,onCover,onLibraryAdd}:Props){
 useEditorLanguage();
  const [mode,setMode]=useState<RunRequest['mode']>(current?'single':'world'),[ids,setIds]=useState<string[]>(current?[current]:[]);
  const [format,setFormat]=useState<ExportRequest['format']>('ai-v3'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const checked=new Set(ids);
  async function run(action:()=>Promise<void>){
    setError('');setBusy(true);
    try{await action();}catch(e){setError(String(e).replace(/^Error: Error invoking remote method '[^']+': Error: /,''));}
    finally{setBusy(false);}
  }
  async function exportDesign(){
    if(mode==='subset'&&!ids.length)throw Error('请至少勾选一关');
    const result=await window.editor.exportDesign({project,format,scope:{mode,levelIds:mode==='single'?[current!]:mode==='subset'?ids:[]}});
    if(result){onDone(exportStatus(result));onClose();}
  }
  return <Modal title={uiText("导出与分享")} className="s-export-dialog" onClose={()=>{if(!busy)onClose();}}>
    {!singleLevel&&<label>{uiText("范围")}<select aria-label={uiText("导出范围")} value={mode} disabled={busy} onChange={e=>setMode(e.target.value as typeof mode)}>
      <option value="single" disabled={!current}>{uiText("当前关卡")}</option><option value="subset">{uiText("勾选关卡组")}</option><option value="world">{uiText("整个工程")}</option>
    </select></label>}
    {mode==='subset'&&<div className="s-export-levels">{levels.map(level=><label key={level.id}><input type="checkbox" disabled={busy} checked={checked.has(level.id)} onChange={e=>setIds(old=>e.target.checked?[...old,level.id]:old.filter(id=>id!==level.id))}/>{level.title}</label>)}</div>}
    <label>{uiText("输出类型")}<select aria-label={uiText("导出类型")} disabled={busy} value={format} onChange={e=>setFormat(e.target.value as typeof format)}>
      <option value="ai-v3">{uiText("AI 关卡 JSON（v3）")}</option>
      <option value="project">{singleLevel?uiText("可编辑单关"):uiText("可编辑工程")}</option><option value="runtime">{uiText("原生运行包文件夹")}</option><option value="study">{uiText("关卡资料 JSON（供 AI 阅读）")}</option>
    </select></label>
    <p>{format==='ai-v3'?uiText('关卡集中保存到一份 JSON，可用 AI 导入批量打开。需手工补回的内容会写入转换报告。'):format==='project'?uiText("保存一份可重新打开的设计文件，适合备份、分享或继续编辑。"):format==='study'?uiText("将所选关卡的实际地形、角色、机关和关联写入一份 JSON，供 AI 分析。此格式不能重新导入编辑器。"):uiText("选择目标目录，生成关卡包、必要资源、工程副本和校验清单。")}</p>
    {format==='runtime'&&<p className="s-muted">{uiText("运行包包含完整关卡包，仍需原游戏。想自己测试时可以直接点「试玩」。")}</p>}
    {error&&<p role="alert" className="s-error">{uiMessage(error)}</p>}
    <button className="primary" disabled={busy} onClick={()=>void run(exportDesign)}>{busy?uiText("正在处理…"):uiText("选择位置并导出")}</button>
    {onShare&&<div className="s-menu-grid"><button disabled={busy||!current} onClick={()=>void run(async()=>{await onShare(true);onClose();})}><Icon name="world"/>{uiText("分享当前关")}</button>
      {!singleLevel&&<button disabled={busy} onClick={()=>void run(async()=>{await onShare(false);onClose();})}><Icon name="world"/>{uiText("分享整个工程")}</button>}
      {onLibraryAdd&&<button disabled={busy||!current} onClick={()=>void run(async()=>{await onLibraryAdd();onClose();})}><Icon name="cube"/>{uiText("加入本机关卡库")}</button>}
      {onCover&&<button disabled={busy} onClick={()=>void run(async()=>{await onCover();onClose();})}><Icon name="eye"/>{uiText("用当前画面设置首页封面")}</button>}</div>}
  </Modal>;
}
