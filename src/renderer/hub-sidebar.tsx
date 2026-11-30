import {uiText, useEditorLanguage} from './language';
import type {ReactNode} from 'react';
import {Icon} from './studio-ui';
import {HubTheme} from './hub-theme';
import {LanguageSelector} from './language';

export function HubSidebar({label,children,onReportIssue,onReleaseHistory,onWorkspaceSettings}:{label:string;children:ReactNode;onReportIssue?:()=>void;onReleaseHistory?:()=>void;onWorkspaceSettings?:()=>void}){
 useEditorLanguage();
  const workspaceLabel=uiText('工作区设置');
  return <aside className="hub-nav">
    <div className="hub-brand">
      <span className="hub-brand-mark"><Icon name="cube" size={23}/></span>
      <div><strong>{uiText("沉星之序")}</strong><small>{uiText("关卡工作台")}</small></div>
    </div>
    <nav aria-label={label}>{children}</nav>
    <footer className="hub-nav-footer">
      {(onReportIssue||onReleaseHistory)&&<nav aria-label={uiText('其他工具')}>
        {onReportIssue&&<button type="button" onClick={onReportIssue}><Icon name="warning"/>{uiText("报告问题")}</button>}
        {onReleaseHistory&&<button type="button" onClick={onReleaseHistory}><Icon name="clock"/>{uiText('版本更新')}</button>}
      </nav>}
      <div className="hub-appearance">
        <HubTheme/>
        {onWorkspaceSettings&&<button type="button" className="hub-icon hub-workspace-settings" title={workspaceLabel} aria-label={workspaceLabel} onClick={onWorkspaceSettings}>
          <Icon name="settings" size={16}/>
        </button>}
        {!onWorkspaceSettings&&<LanguageSelector/>}
      </div>
      <small className="hub-nav-note">{uiText("非官方创作工具")}</small>
    </footer>
  </aside>;
}
