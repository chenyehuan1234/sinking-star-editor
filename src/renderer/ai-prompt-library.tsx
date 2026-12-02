import React,{useState} from 'react';
import {aiPromptIds,aiPromptLevelLimit,aiPromptMaterial,aiPromptNames,validAiPromptCount,type AiPromptContent,type AiPromptId} from '../ai-level-prompts';
import {uiText,useEditorLanguage} from './language';
import {Icon} from './studio-ui';
import './ai-level.css';

declare global {interface Window {aiPrompts?:{copy(id:AiPromptId,kind:AiPromptContent,count:number,diagonal:boolean):Promise<void>}}}

const countPreference='sstar:aiPromptLevelCount';
const diagonalPreference='sstar:aiPromptDiagonalBeam';

export function AiPromptLibrary(){
  const language=useEditorLanguage();
  const [selected,select]=useState<AiPromptId>('reference');
  const [count,setCount]=useState(()=>{
    try {
      const saved=Number(localStorage.getItem(countPreference));
      if(validAiPromptCount(saved))return saved;
    }catch{}
    return 3;
  });
  const [diagonal,setDiagonal]=useState(()=>{
    try{return localStorage.getItem(diagonalPreference)==='true';}catch{return false;}
  });
  const [message,setMessage]=useState('');
  const [copying,setCopying]=useState(false);
  function changeCount(value:number){
    setCount(value);setMessage('');
    try {localStorage.setItem(countPreference,String(value));}catch{}
  }
  function changeDiagonal(value:boolean){
    setDiagonal(value);setMessage('');
    try{localStorage.setItem(diagonalPreference,String(value));}catch{}
  }
  async function copy(kind:AiPromptContent){
    setCopying(true);setMessage('');
    try {
      if(window.aiPrompts)await window.aiPrompts.copy(selected,kind,count,diagonal);
      else await navigator.clipboard.writeText(aiPromptMaterial(language,selected,kind,count,diagonal));
      setMessage('已复制到剪贴板。');
    } catch {setMessage('复制失败，可展开文本后手动复制。');}
    finally{setCopying(false);}
  }
  return <div className="ai-prompt-library">
    <div className="ai-prompt-settings">
      <label>{uiText('提示词模板')}
        <select value={selected} disabled={copying} onChange={event=>{select(event.target.value as AiPromptId);setMessage('');}}>
          {aiPromptIds.map(id=><option value={id} key={id}>{uiText(aiPromptNames[id])}</option>)}
        </select>
      </label>
      <label>{uiText('生成关卡数')}
        <select value={count} disabled={copying} onChange={event=>changeCount(Number(event.target.value))}>
          {Array.from({length:aiPromptLevelLimit},(_,index)=><option key={index} value={index+1}>{index+1}</option>)}
        </select>
      </label>
      <label className="ai-prompt-option">
        <input type="checkbox" checked={diagonal} disabled={copying} onChange={event=>changeDiagonal(event.target.checked)}/>
        <span>{uiText('允许 45° 斜向光束')}</span>
      </label>
    </div>
    <div className="ai-prompt-actions">
      <button type="button" disabled={copying} onClick={()=>void copy('prompt')}><Icon name="copy" size={15}/>{uiText('复制提示词')}</button>
      <button type="button" disabled={copying} onClick={()=>void copy('example')}><Icon name="copy" size={15}/>{uiText('复制示例 JSON')}</button>
    </div>
    {message&&<span className="ai-prompt-status" role="status">{uiText(message)}</span>}
    <details>
      <summary>{uiText('查看提示词文本')}</summary>
      <pre tabIndex={0}>{aiPromptMaterial(language,selected,'prompt',count,diagonal)}</pre>
    </details>
  </div>;
}
