import {uiText, uiMessage, useEditorLanguage} from './language';
import React from 'react';
import {glyphChoices,type Glyph} from '../presentation';
import {levelSettingsFields,timingFields,type LevelSetting,type LevelSettings,type LevelSettingsView} from '../level-settings';
import {roomBoundaryOpacity} from '../room-power';
import {BufferInput} from './studio-inspector';
import {IconButton} from './studio-ui';

export interface LevelSettingsProps {
  values?:LevelSettingsView;
  overrides:LevelSettings;
  change:(field:keyof LevelSettings,value?:number|boolean)=>void;
  disabled?:boolean;
}

function SettingField({field,values,overrides,change,disabled}:LevelSettingsProps&{field:LevelSetting}) {
 useEditorLanguage();
  const definition=levelSettingsFields[field];
  const value=overrides[field]??values?.[field];
  const custom=overrides[field]!==undefined;
  const [error,setError]=React.useState('');
  if(value===undefined)return null;
  const label=field==='roomGlow'?'亮边强度':definition.label;
  return <div className="s-level-setting" data-custom={custom}>
    <span className="s-level-setting-label" title={custom?uiText("已修改"):value<0?uiText("模板自动"):uiText("沿用模板")}>{uiText(label)}</span>
    {custom&&<IconButton icon="refresh" label={'恢复模板'+label} disabled={disabled} onClick={()=>{setError('');change(field);}}/>}
    <span className="s-level-setting-number">
      <BufferInput label={label} disabled={disabled} step=".01" value={value<0?'':String(Number(value.toFixed(4)))} onCommit={text=>{
        const n=Number(text);
        if(!Number.isFinite(n)||n<definition.min||n>definition.max){
          setError(`请输入 ${definition.min} 到 ${definition.max}`);
          return;
        }
        setError('');
        change(field,n);
      }}/>
      {definition.unit&&<span aria-hidden="true">{uiText(definition.unit)}</span>}
    </span>
    {error&&<small className="s-error" role="alert">{uiMessage(error)}</small>}
  </div>;
}

export function TimingControls(props:LevelSettingsProps) {
 useEditorLanguage();
  if(!props.values)return null;
  return <>
    {props.values.showWhitebox!==undefined&&<div className="s-control-actions">
      <label className="s-field">
        <span>{uiText('游戏内白模')}</span>
        <select aria-label={uiText('游戏内白模')} disabled={props.disabled}
          value={String(props.overrides.showWhitebox??props.values.showWhitebox)}
          onChange={event=>props.change('showWhitebox',event.currentTarget.value==='true')}>
          <option value="true">{uiText('显示地面和墙壁白模')}</option>
          <option value="false">{uiText('隐藏白模，使用场景装饰')}</option>
        </select>
      </label>
      {props.overrides.showWhitebox!==undefined&&<IconButton icon="refresh" label="恢复场景白模设置" disabled={props.disabled}
        onClick={()=>props.change('showWhitebox')}/>}
    </div>}
    {props.values.gemHud!==undefined&&<div className="s-control-actions">
      <label className="s-switch-row"><span>{uiText('显示宝石计数器')}</span>
        <input type="checkbox" checked={props.overrides.gemHud??props.values.gemHud} disabled={props.disabled}
          onChange={e=>props.change('gemHud',e.target.checked)}/>
      </label>
      {props.overrides.gemHud!==undefined&&<IconButton icon="refresh" label="恢复模板宝石计数器" disabled={props.disabled}
        onClick={()=>props.change('gemHud')}/>}
    </div>}
    <details className="s-inspector-section">
    <summary>{uiText("玩法时序")}</summary>
    <div className="s-level-setting-list">{timingFields.map(field=><SettingField key={field} field={field} {...props}/>)}</div>
    </details>
  </>;
}

export function RoomPowerControls({screens,...props}:LevelSettingsProps&{screens:boolean}) {
 useEditorLanguage();
  if(props.values?.roomGlow===undefined)return null;
  if(!screens)return <p className="s-muted s-room-rule-note">{uiText("单场景也可使用宝石槽供电。要配置规则分屏的通电亮边，请先切换运行方式。")}</p>;
  const override=props.overrides.roomGlow;
  const mode=override===undefined?'template':override===0?'off':'on';
  const templateOn=roomBoundaryOpacity(props.values)>0;
  return <div className="s-room-power-settings">
    <label className="s-field">{uiText("游戏内房间亮边")}<select aria-label={uiText("游戏内房间亮边")} disabled={props.disabled} value={mode} onChange={e=>{
        const value=e.target.value;
        props.change('roomGlow',value==='template'?undefined:value==='off'?0:.7);
      }}>
        <option value="template">{uiText("沿用模板")}{mode==='template'?(templateOn?uiText(" · 已启用"):uiText(" · 关闭")):''}</option>
        <option value="off">{uiText("关闭")}</option>
        <option value="on">{uiText("通电时显示")}</option>
      </select>
    </label>
    {mode==='on'&&<><SettingField field="roomGlow" {...props}/><button type="button" className="s-text-button" disabled={props.disabled} onClick={()=>props.change('roomGlow',.7)}>{uiText("采用西 1 强度 · 0.7")}</button></>}
    {mode==='template'&&templateOn&&props.values.roomGlow>0&&<small className="s-muted">{uiText("模板亮边强度 ")}{Number(props.values.roomGlow.toFixed(4))}</small>}
    <p className="s-muted s-room-rule-note">{uiText("规则分屏决定镜头怎样切屏。画布的黄线是编辑用的分屏网格。这里的亮边只控制宝石给房间供电后游戏里出现的蓝边，关闭亮边仍可供电。")}</p>
    <p className="s-muted s-room-rule-note">{uiText("改动每屏格数或网格起点，可能改变宝石槽与发射器的房间归属。可在「布局分屏」选中一屏查看供电预览。")}</p>
    {(mode==='on'||mode==='template'&&templateOn)&&<details className="s-level-setting-advanced"><summary>{uiText("地下高亮")}</summary><SettingField field="lowerRoomDimming" {...props}/></details>}
  </div>;
}

type IntroField='introDistance'|'introFov'|'introTime';
const introLabels={introDistance:'Distance',introFov:'Field of view',introTime:'Duration'};
const introDefaults={introDistance:1,introTime:1,introFov:45};
function IntroFieldControl({field,values,overrides,change,disabled}:LevelSettingsProps&{field:IntroField}){
  const en=useEditorLanguage()==='en',d=levelSettingsFields[field];
  const [draft,setDraft]=React.useState<number>();
  const current=overrides[field]??values?.[field];
  const label=en?introLabels[field]:d.label;
  if(current===undefined)return null;
  const value=draft??(current<0?introDefaults[field]:current);
  function commit(n:number){
    setDraft(undefined);
    if(Number.isFinite(n)&&n>=d.min&&n<=d.max&&n!==current)change(field,n);
  }
  return <div className="s-story-line">
    <label>{label}</label>
    <input aria-label={label} type="range" min={d.min} max={d.max} step={field==='introFov'?1:.1}
      value={value} disabled={disabled} onChange={e=>setDraft(+e.target.value)} onPointerUp={e=>commit(+e.currentTarget.value)}
      onPointerCancel={()=>setDraft(undefined)} onKeyUp={e=>commit(+e.currentTarget.value)} onBlur={()=>{if(draft!==undefined)commit(draft);}}/>
    <BufferInput label={label} step=".1" value={current<0&&draft===undefined?'':String(Number(value.toFixed(2)))} disabled={disabled} onCommit={s=>{if(!s.trim())change(field);else commit(Math.max(d.min,Math.min(d.max,Number(s))));}}/>
    <small>{en&&d.unit==='秒'?'s':d.unit}</small>
    <IconButton label={(en?'Reset ':'恢复')+label} icon="refresh" disabled={disabled||overrides[field]===undefined} onClick={()=>change(field)}/>
  </div>;
}

export function IntroControls(props:LevelSettingsProps&{glyph?:Glyph;setGlyph?:(glyph?:Glyph)=>void}){
  const en=useEditorLanguage()==='en';
  return <details className="s-inspector-section s-story-settings">
    <summary>{en?'Entrance & transition':'进场与转场'}</summary>
    {props.setGlyph&&<label className="s-story-line">{en?'Transition glyph':'转场图案'}
      <select value={props.glyph??''} disabled={props.disabled} onChange={e=>props.setGlyph?.((e.target.value||undefined) as Glyph|undefined)}>
        <option value="">{en?'Default':'保持默认'}</option>
        {Object.entries(glyphChoices).map(([value,label])=><option key={value} value={value}>{en?value.split(' ').join(' + '):label}</option>)}
      </select>
    </label>}
    {(['introDistance','introTime','introFov'] as const).map(field=><IntroFieldControl key={field} {...props} field={field}/>)}
    <small>{en?'Blank fields use the native defaults. Reset restores the original camera settings.':'空白项沿用游戏默认值。点击右侧重置按钮，可恢复模板的进场设置。'}</small>
  </details>;
}
