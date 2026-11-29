import {uiText, useEditorLanguage} from './language';
import type {ReactNode} from 'react';
import {Icon} from './studio-ui';
import {HubTheme} from './hub-theme';
import {LanguageSelector} from './language';

export function HubSidebar({label,children,feedback,onWorkspaceSettings}:{label:string;children:ReactNode;feedback?:(kind:'bug'|'idea')=>void;onWorkspaceSettings?:()=>void}){
 useEditorLanguage();
  const workspaceLabel=uiText('工作区设置');
  return <aside className="hub-nav">
    <div className="hub-brand">
      <span className="hub-brand-mark"><Icon name="cube" size={23}/></span>
      <div><strong>{uiText("沉星之序")}</strong><small>{uiText("关卡工作台")}</small></div>
    </div>
    <nav aria-label={label}>{children}</nav>
    <footer className="hub-nav-footer">
      {feedback&&<nav aria-label={uiText("反馈")}><button type="button" onClick={()=>feedback('bug')}><Icon name="warning"/>{uiText("报告问题")}</button>
        <button type="button" onClick={()=>feedback('idea')}><Icon name="help"/>{uiText("功能建议")}</button></nav>}
      <div className="hub-appearance">
        <HubTheme/>
        {onWorkspaceSettings&&<button type="button" className="hub-icon hub-workspace-settings" title={workspaceLabel} aria-label={workspaceLabel} onClick={onWorkspaceSettings}>
          <Icon name="settings" size={16}/>
        </button>}
        {!feedback&&<LanguageSelector/>}
      </div>
      <small className="hub-nav-note">{uiText("非官方创作工具")}</small>
    </footer>
  </aside>;
}
