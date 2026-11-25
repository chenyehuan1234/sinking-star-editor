import {uiText, uiMessage, useEditorLanguage} from './language';
import React,{useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {LevelView} from '../shared';
import type {SolutionView} from '../solution';
import {HubModal} from './hub-modal';
import {Icon} from './studio-ui';
import {ViewAssets} from './native-assets';
import {buildPreviewScene,configurePreviewRenderer,previewCamera,withDeadline} from './scene-preview';
import {solutionActors,solutionOverlay} from './solution-preview';

export function LiveLevelPreview({load,loadReplay,close,title,fallback}:{load?:()=>Promise<LevelView|null>;loadReplay?:()=>Promise<SolutionView>;close:()=>void;title:string;fallback?:React.ReactNode}){
 useEditorLanguage();
  const container=useRef<HTMLDivElement>(null),reset=useRef<()=>void>(()=>{});
  const loader=useRef(load);loader.current=load;
  const replayLoader=useRef(loadReplay);replayLoader.current=loadReplay;
  const seek=useRef<(step:number)=>void>(()=>{});
  const [progress,setProgress]=useState<{index:number;total:number}|null>(null);
  const [status,setStatus]=useState('正在加载 3D…'),[ready,setReady]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    const host=container.current!;
    let alive=true,release=()=>{};
    setStatus('正在加载 3D…');setReady(false);setProgress(null);
    void (async()=>{
      const replay=replayLoader.current?await withDeadline(replayLoader.current(),22000,'读取场景超时'):null;
      const level=replay?.level??await withDeadline(loader.current?.()??Promise.resolve(null),22000,'读取场景超时');
      if(!alive)return;
      if(!level)throw Error('连接 Steam 游戏后可查看实时 3D');
      const assets=new ViewAssets(()=>{},()=>{});
      release=()=>assets.dispose();
      const view=await buildPreviewScene(level,assets,()=>alive,replay?solutionActors(replay.solution):undefined);
      if(!alive){view.dispose();return;}
      release=()=>{view.dispose();assets.dispose();};
      const device=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});
      release=()=>{view.dispose();assets.dispose();device.dispose();device.forceContextLoss();};
      const overlay=replay?solutionOverlay(view,level,replay.solution):null;
      overlay?.seek(0);
      configurePreviewRenderer(device);
      device.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
      const {camera,target,span}=previewCamera(view.root,null,16/9);
      const controls=new OrbitControls(camera,device.domElement);
      controls.target.copy(target);
      controls.mouseButtons.MIDDLE=T.MOUSE.PAN;
      controls.minDistance=Math.max(.15,span*.04);controls.maxDistance=span*5;
      controls.update();controls.saveState();
      const render=()=>device.render(view.scene,camera);
      let step=0,gamepadFrame=0;
      const total=replay?.solution.steps.length??0;
      const showStep=(index:number)=>{
        step=Math.max(0,Math.min(index,total));overlay?.seek(step);render();setProgress({index:step,total});
      };
      const keydown=(event:KeyboardEvent)=>{
        if(event.ctrlKey||event.altKey||event.metaKey||event.isComposing||!['KeyX','KeyZ'].includes(event.code))return;
        event.preventDefault();event.stopPropagation();
        if(!event.repeat)showStep(step+(event.code==='KeyX'?1:-1));
      };
      let previous=false,next=false;
      function pollGamepad(){
        const pads=Array.from(navigator.getGamepads?.()??[]);
        const back=pads.some(p=>p?.mapping==='standard'&&(p.buttons[4]?.pressed||p.buttons[14]?.pressed));
        const forward=pads.some(p=>p?.mapping==='standard'&&(p.buttons[5]?.pressed||p.buttons[15]?.pressed));
        if(document.hasFocus()){
          if(forward&&!next)showStep(step+1);
          if(back&&!previous)showStep(step-1);
        }
        previous=back;next=forward;gamepadFrame=requestAnimationFrame(pollGamepad);
      }
      if(overlay){
        seek.current=showStep;setProgress({index:0,total});
        window.addEventListener('keydown',keydown,true);gamepadFrame=requestAnimationFrame(pollGamepad);
      }
      const observer=new ResizeObserver(()=>{
        const {clientWidth,clientHeight}=host;
        if(!clientWidth||!clientHeight)return;
        device.setSize(clientWidth,clientHeight,false);
        if(camera instanceof T.PerspectiveCamera){camera.aspect=clientWidth/clientHeight;camera.updateProjectionMatrix();}
        render();
      });
      const lost=(event:Event)=>{event.preventDefault();if(alive){setReady(false);setStatus('3D 暂不可用，可重试');}};
      const preventAutoscroll=(event:MouseEvent)=>{if(event.button===1)event.preventDefault();};
      device.domElement.addEventListener('webglcontextlost',lost);
      device.domElement.addEventListener('mousedown',preventAutoscroll);
      device.domElement.addEventListener('auxclick',preventAutoscroll);
      release=()=>{
        observer.disconnect();controls.dispose();overlay?.dispose();view.dispose();assets.dispose();
        if(overlay){window.removeEventListener('keydown',keydown,true);cancelAnimationFrame(gamepadFrame);seek.current=()=>{};}
        device.domElement.removeEventListener('webglcontextlost',lost);
        device.domElement.removeEventListener('mousedown',preventAutoscroll);
        device.domElement.removeEventListener('auxclick',preventAutoscroll);
        device.dispose();device.forceContextLoss();device.domElement.remove();
      };
      controls.addEventListener('change',render);
      reset.current=()=>controls.reset();
      host.append(device.domElement);observer.observe(host);setReady(true);setStatus('');
    })().catch(error=>{
      if(!alive)return;
      release();release=()=>{};
      setStatus(String(error).replace(/^Error: (Error invoking remote method '[^']+': Error: )?/,''));
    });
    return()=>{alive=false;reset.current=()=>{};release();};
  },[retry]);
  return <HubModal title={title} wide onClose={close}>
    <section className="hub-live" aria-label={uiText("实时 3D {0}", title)}>
      <div className="hub-live-stage" ref={container} aria-label={uiText("左键旋转，中键平移，滚轮缩放")} hidden={!ready}/>
      {!ready&&fallback}
      {status&&<p role="status" className="hub-message">{uiMessage(status)}</p>}
      {ready?<div className="hub-actions">
        <button className="hub-icon" type="button" title={uiText("重置视角")} aria-label={uiText("重置视角")} onClick={()=>reset.current()}><Icon name="refresh"/></button>
        <small>{uiText("左键旋转 · 中键平移 · 滚轮缩放")}</small>
      </div>:status!=='正在加载 3D…'&&<button className="hub-button" type="button" onClick={()=>setRetry(n=>n+1)}>{uiText("重试 3D")}</button>}
      {ready&&progress&&<div className="hub-replay-controls">
        <button className="hub-button" type="button" disabled={progress.index===0} onClick={()=>seek.current(progress.index-1)}>{uiText('上一步 · Z')}</button>
        <label><span aria-live="polite">{uiText('步骤 {0} / {1}',progress.index,progress.total)}</span>
          <input type="range" min={0} max={progress.total} step={1} value={progress.index} onChange={event=>seek.current(Number(event.target.value))}/></label>
        <button className="hub-button" type="button" disabled={progress.index===progress.total} onClick={()=>seek.current(progress.index+1)}>{uiText('下一步 · X')}</button>
        <small>{uiText('手柄用 LB／RB 或十字键左右步进。圆环标记当前角色。')}</small>
      </div>}
    </section>
  </HubModal>;
}
