import {uiText, uiMessage, useEditorLanguage} from './language';
import React,{useEffect,useRef,useState}from'react';
import type{Catalog,GameDiscovery}from'../shared';
import{Icon}from'./studio-ui';
import './setup.css';

const api=window.editor;
const readable=(e:unknown)=>String(e).replace(/^Error: Error invoking remote method '[^']+': Error: /,'').replace(/^Error: /,'');
export function WorkspaceSettings(){
 useEditorLanguage();
 const[data,setData]=useState<GameDiscovery|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{void api.discoverGames().then(setData).catch(e=>setError(readable(e)));},[]);
 async function choose(){setBusy(true);setError('');try{const result=await api.chooseWorkspace();if(result)setData(await api.discoverGames());}catch(e){setError(readable(e));}finally{setBusy(false);}}
 return <section className="setup-workspace">
   <h3>{uiText('编辑器工作区')}</h3>
   <p className="setup-path">{data?.workspace??uiText('正在读取…')}</p>
   <p>{uiText('选择空文件夹。重启编辑器后会迁移工程、备份和试玩副本，校验成功后清理旧工作区。')}</p>
   {data?.pendingWorkspace&&<p role="status">{uiText('保存工程并重启编辑器，迁移到下方目录。')}<br/><span className="setup-path">{data.pendingWorkspace}</span></p>}
   <button disabled={!data||data.workspaceLocked||busy} onClick={()=>void choose()}><Icon name="folder" size={16}/>{uiText('更换位置')}</button>
   {data?.workspaceLocked&&<p>{uiText('工作区由当前启动参数指定。')}</p>}
   {error&&<p className="setup-error" role="alert">{uiMessage(error)}</p>}
 </section>;
}
export function SetupScreen({onConnected,onHelp}:{onConnected:(catalog:Catalog)=>Promise<void>;onHelp:()=>void}){
 useEditorLanguage();
 const[data,setData]=useState<GameDiscovery|null>(null),[phase,setPhase]=useState<'detecting'|'choose'|'reading'|'failed'>('detecting'),[error,setError]=useState('');
 const mounted=useRef(true),connecting=useRef(false);
 useEffect(()=>{mounted.current=true;void detect(true);return()=>{mounted.current=false;};},[]);
 async function connect(location?:string,manual=false){if(connecting.current)return;connecting.current=true;setPhase('reading');setError('');try{const c=manual?await api.chooseGame():await api.connect(location);if(!mounted.current)return;if(!c){setPhase('choose');return;}await onConnected(c);}catch(e){if(mounted.current){setError(readable(e));setPhase('failed');}}finally{connecting.current=false;}}
 async function detect(auto=false){setPhase('detecting');setError('');try{const result=await api.discoverGames();if(!mounted.current)return;setData(result);const valid=result.installations.filter(r=>r.directoryValid),saved=valid.find(r=>r.saved);if(auto&&(saved||valid.length===1))await connect((saved??valid[0]).path);else setPhase('choose');}catch(e){if(mounted.current){setError(readable(e));setPhase('failed');}}}
 const busy=phase==='detecting'||phase==='reading';
 return <main className="setup-page"><header><div className="setup-brand"><Icon name="cube" size={26}/><span>{uiText("沉星之序 ")}<small>{uiText("关卡工作台 · 测试版")}</small></span></div><button onClick={onHelp}><Icon name="help" size={18}/>{uiText("操作指南")}</button></header><div className="setup-content"><section className="setup-intro"><span className="setup-eyebrow">{uiText("从一块地面，开始你的谜题。")}</span><h1>{uiText("连接原游戏")}</h1><p>{uiText("先安装 Steam 版《沉星之序》。工作台直接读取你本机的素材与关卡，保留原安装文件。")}</p></section><div className="setup-columns"><section className="setup-card" aria-busy={busy}><div className="setup-step"><span>01</span><h2>{phase==='detecting'?uiText("正在查找 Steam 游戏库"):phase==='reading'?uiText("正在读取游戏资源"):phase==='failed'?uiText("连接未完成"):uiText("选择原游戏文件夹")}</h2></div><p role="status">{phase==='detecting'?uiText("正在检查已保存的位置与 Steam 游戏库…"):phase==='reading'?uiText("正在检查原生数据。首次素材扫描会在连接后继续进行。"):uiText("选择包含 sinking_star.exe 的文件夹，无需选择 Steam 总目录。")}</p>{data?.installations.map(row=><div className="setup-installation" key={row.path}><strong>{row.directoryValid?uiText("检测到游戏"):row.saved?uiText("上次目录不可用"):uiText("目录不可用")}</strong><span className="setup-path">{row.path}</span><small>{row.directoryValid?uiText("Steam Build {0} · 原生结构将在连接时检查", row.build):uiMessage(row.reason)}</small>{row.directoryValid&&<button disabled={busy} onClick={()=>void connect(row.path)}>{uiText("连接此目录")}</button>}</div>)}{error&&<div className="setup-error" role="alert">{uiMessage(error)}</div>}<div className="setup-actions"><button className="setup-primary" disabled={busy} onClick={()=>void connect(undefined,true)}><Icon name="folder" size={17}/>{uiText("选择游戏文件夹")}</button><button disabled={busy} onClick={()=>void detect()}><Icon name="refresh" size={16}/>{uiText("重新检测")}</button></div><WorkspaceSettings/></section><aside className="setup-aside"><div className="setup-step"><span>02</span><h2>{uiText("连接后可以做什么")}</h2></div><ol><li><strong>{uiText("搭建自己的关卡")}</strong><p>{uiText("从空白场景开始，或载入原版关卡。")}</p></li><li><strong>{uiText("放置与调整机关")}</strong><p>{uiText("图形素材、矩形地形、原生区域相机。")}</p></li><li><strong>{uiText("交给原游戏试玩")}</strong><p>{uiText("使用独立副本和专用测试战役。首次试玩需要额外磁盘空间，准备前会计算。")}</p></li></ol><button onClick={onHelp}>{uiText("先阅读操作指南 →")}</button></aside></div></div><footer>{uiText("非官方玩家工具 · 不附带原游戏资源 · 无需安装 Node.js")}</footer></main>;
}
