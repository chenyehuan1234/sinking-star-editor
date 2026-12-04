import React,{useEffect,useRef,useState} from 'react';
import {Euler,Quaternion,Vector3,MathUtils} from 'three';
import type {EditOp,EntityView,Vec3} from '../shared';
import {pointLightBrightnessMax} from '../lighting-settings';
import {uiText,useEditorLanguage} from './language';
import {BufferInput} from './studio-inspector';
import {usePointPicker} from './point-picker';

export function lightValue(entity:EntityView,name:string,fallback:number):number {
  const value=entity.nativeProperties?.find(property=>property.field.name===name);
  return value&&!value.defaulted?Number(value.value):fallback;
}

export function isLevelLight(entity:EntityView) {
  return entity.type==='Sun'||entity.type==='Point_Light';
}

export function lightColor(entity:EntityView) {
  const values=entity.type==='Sun'?['x','y','z'].map(axis=>lightValue(entity,'sun_color.'+axis,1)):entity.tint??[1,1,1];
  return '#'+values.map(value=>Math.round(MathUtils.clamp(value,0,1)*255).toString(16).padStart(2,'0')).join('');
}

export function lightRay(entity:EntityView) {
  return new Vector3(0,0,-1).applyQuaternion(new Quaternion(...entity.rotation??[0,0,0,1]));
}

type Angles={bearing:number;height:number};
type PreviewDirection=(id:number,rotation?:EntityView['rotation'])=>void;
const directionFields=[
  {key:'bearing',label:'光照方位角（度）',min:-180,max:180},
  {key:'height',label:'光照俯角（度）',min:-90,max:90},
] as const;

function directionAngles(light:EntityView):Angles {
  const ray=lightRay(light);
  // The ray has no horizontal heading at either pole. Recover its heading from the orientation.
  const heading=Math.hypot(ray.x,ray.y)<1e-8
    ?new Vector3(ray.z<0?1:-1,0,0).applyQuaternion(new Quaternion(...light.rotation??[0,0,0,1]))
    :ray;
  return {bearing:MathUtils.radToDeg(Math.atan2(heading.y,heading.x)),height:-MathUtils.radToDeg(Math.asin(MathUtils.clamp(ray.z,-1,1)))};
}

function directionRotation({bearing,height}:Angles) {
  return new Quaternion().setFromEuler(new Euler(0,MathUtils.degToRad(height-90),MathUtils.degToRad(bearing),'ZYX')).toArray();
}

function LightDirection({light,locked,onApply,onDraft}:{
  light:EntityView;locked:boolean;onApply:(ops:EditOp[])=>Promise<boolean>;onDraft:PreviewDirection;
}) {
  const [draft,setDraft]=useState<Angles|null>(null);
  const pending=useRef<Angles|null>(null),current=useRef<Angles|null>(null);
  const angles=draft??directionAngles(light);

  function show(next:Angles) {
    current.current=next;
    setDraft(next);
    onDraft(light.id,directionRotation(next));
  }
  function clear() {
    pending.current=null;
    current.current=null;
    setDraft(null);
    onDraft(light.id);
  }
  function commit(next=pending.current) {
    if(!next||locked)return;
    pending.current=null;
    if(current.current!==next)show(next);
    const done=()=>{if(current.current===next)clear();};
    void onApply([{kind:'transform',id:light.id,rotation:directionRotation(next)}]).then(done,done);
  }
  useEffect(()=>{
    const cancel=()=>{
      pending.current=null;
      current.current=null;
      setDraft(null);
      onDraft(light.id);
    };
    window.addEventListener('sstar:cancel-number-edit',cancel);
    return ()=>{
      window.removeEventListener('sstar:cancel-number-edit',cancel);
      current.current=null;
      onDraft(light.id);
    };
  },[light.id,onDraft]);

  return <div className="s-light-direction">{directionFields.map(({key,label,min,max})=>
    <div className="s-light-angle" key={key}>
      <span>{uiText(label)}</span>
      <BufferInput label={label} value={String(Number(angles[key].toFixed(3)))} disabled={locked} onCommit={raw=>{
        if(raw.trim()&&Number.isFinite(Number(raw)))commit({...angles,[key]:MathUtils.clamp(Number(raw),min,max)});
      }}/>
      {light.type==='Sun'&&<input type="range" min={min} max={max} step={1} value={Math.round(angles[key])}
        aria-label={uiText('{0}滑条',uiText(label))} aria-valuetext={angles[key].toFixed(0)+'°'} disabled={locked}
        onChange={event=>{const next={...angles,[key]:event.currentTarget.valueAsNumber};pending.current=next;show(next);}}
        onPointerDown={event=>event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerUp={()=>commit()} onPointerCancel={clear} onBlur={()=>commit()} onKeyUp={()=>commit()}
        onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();clear();}}}/>}
    </div>)}</div>;
}

export function LevelLighting({lights,selectedId,onSelect,preview,onPreview,expanded,disabled,canAdd,onAdd,onApply,onDirectionDraft,isLocked}:{
  lights:EntityView[]; selectedId?:number; onSelect:(id:number)=>void;
  preview:boolean; onPreview:(active:boolean)=>void; expanded?:boolean; disabled:boolean; canAdd:boolean;
  onAdd:()=>void; onApply:(ops:EditOp[])=>Promise<boolean>; onDirectionDraft:PreviewDirection; isLocked:(id:number)=>boolean;
}) {
  useEditorLanguage();
  const picker=usePointPicker();
  const light=lights.find(item=>item.id===selectedId)??lights[0];
  const locked=disabled||!light?.editable||isLocked(light.id);
  const sun=light?.type==='Sun',spot=light?.type==='Point_Light'&&lightValue(light,'type',0)===1;
  function shift(position:Vec3){
    return light&&!locked?onApply([{kind:'transform',id:light.id,position}]):Promise.resolve(false);
  }
  function patch(values:Record<string,number|boolean>){
    if(light&&!locked)onApply([{kind:'properties',id:light.id,values}]);
  }
  const number=(label:string,value:number,change:(value:number)=>void,min:number,max:number)=><label className="s-field">{uiText(label)}
    <BufferInput label={label} value={String(Number(value.toFixed(3)))} disabled={locked} step="any" onCommit={raw=>{
      if(raw.trim()&&Number.isFinite(Number(raw)))change(MathUtils.clamp(Number(raw),min,max));
    }}/></label>;
  const brightness=sun?'sun_brightness':'brightness';
  const units=sun?'sun_brightness_units':'brightness_units';
  return <details className="s-inspector-section" open={expanded}>
    <summary>{uiText('关卡光照')} <small>{lights.length}</small></summary>
    <label className="s-switch-row"><span>{uiText('画布光照预览')}</span><input type="checkbox" checked={preview} onChange={event=>onPreview(event.target.checked)}/></label>
    {preview&&<p className="s-muted">{uiText('点击金色标记选中光源，拖动可移动，按 Delete 删除。')}</p>}
    <button type="button" className="s-text-button" disabled={disabled||!canAdd} onClick={onAdd}>{uiText('放置点光源')}</button>
    {light&&<div key={light.id} className="s-level-light-fields">
      <label className="s-field">{uiText('选择光源')}<select aria-label={uiText('选择光源')} value={light.id} onChange={event=>onSelect(Number(event.target.value))}>
        {lights.map(item=><option key={item.id} value={item.id}>{uiText(item.type==='Sun'?'太阳光':lightValue(item,'type',0)===1?'聚光灯':'点光源')} · #{item.id}</option>)}
      </select></label>
      {sun?<p className="s-muted">{uiText('拖动滑条调整日照方向。开启画布光照预览后，箭头会实时跟随。')}</p>:
        <div className="s-control-actions">
          <button type="button" className="s-text-button" disabled={locked||!picker||!light.position} onClick={()=>{
            if(!light.position)return;
            picker?.start({label:uiText('光源位置'),value:[...light.position],commit:async position=>{
              if(!await shift(position))throw new Error(uiText('光源位置未能更新。'));
            }});
          }}>{uiText('在画布移动光源')}</button>
          <button type="button" className="s-text-button" disabled={locked} onClick={()=>void onApply([{kind:'delete',id:light.id}])}>{uiText('删除光源')}</button>
        </div>}
      {(sun||spot)&&<LightDirection light={light} locked={locked} onApply={onApply} onDraft={onDirectionDraft}/>}
      {number('亮度',lightValue(light,brightness,0),value=>patch({[brightness]:value}),0,sun?100000:pointLightBrightnessMax)}
      <label className="s-field">{uiText('亮度单位')}<select disabled={locked} value={lightValue(light,units,0)} onChange={event=>patch({[units]:Number(event.target.value)})}>
        <option value={0}>{uiText('原生单位')}</option><option value={1}>{uiText(sun?'勒克斯':'流明')}</option>
      </select></label>
      {!sun&&<p className="s-muted">{uiText('点光源随距离变弱。流明是灯的总光量，太阳光的勒克斯是表面照度。画布亮度仅供参考。')}</p>}
      <label className="s-field">{uiText('光源颜色')}<input type="color" disabled={locked} value={lightColor(light)} onChange={event=>{
        const hex=event.target.value,prefix=sun?'sun_color':'tint_color_a';
        patch(Object.fromEntries(['x','y','z'].map((axis,i)=>[prefix+'.'+axis,parseInt(hex.slice(1+i*2,3+i*2),16)/255])));
      }}/></label>
      {sun?number('阴影柔和度',lightValue(light,'shadow_softness',0),value=>patch({shadow_softness:value}),0,100):
        <>
          {(['x','y','z'] as const).map((axis,i)=><React.Fragment key={axis}>{number('位置 '+axis.toUpperCase(),light.position?.[i]??0,value=>{
            const position:[number,number,number]=[...light.position??[0,0,0]];position[i]=value;
            void shift(position);
          },-100000,100000)}</React.Fragment>)}
          {number('照明范围',lightValue(light,'outer_radius',0),value=>patch({outer_radius:value}),0,10000)}
          <label className="s-switch-row"><span>{uiText('投射阴影')}</span><input type="checkbox" disabled={locked} checked={Boolean(lightValue(light,'casts_omni_shadows',0))} onChange={event=>patch({casts_omni_shadows:event.target.checked})}/></label>
        </>}
    </div>}
    <p className="s-muted">{uiText('画布预览方向和补光范围。阴影以游戏内试玩为准。')}</p>
    {preview&&lights.filter(item=>item.type==='Point_Light'&&item.position).length>12&&
      <p className="s-muted">{uiText('预览最多显示 12 个点光源。')}</p>}
  </details>;
}
