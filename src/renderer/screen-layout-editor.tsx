import {uiText, uiMessage, useEditorLanguage} from './language';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import * as T from 'three';
import {TransformControls} from 'three/addons/controls/TransformControls.js';
import type {CameraConfig,LevelView} from '../shared';
import type {CameraPlan} from '../editor-organization';
import {screenLayout,screenAt,screenCenter,plannedScreens,cameraLayer,screenInPlan,moveScreenLayout} from '../camera-layout';
import {preference,setPreference,useCommands} from './commands';
import {selectedScreenCamera} from '../screen-camera';
import {changedPowerRooms,roomBoundaryOpacity,roomPowerObjects} from '../room-power';
import {BufferInput} from './studio-inspector';
import {ScreenBoundaryLines} from './screen-boundary-lines';
type Props={plan?:CameraPlan;level:LevelView;config?:CameraConfig;cameraId:number;viewKey:string;layer:number;boundaryZ?:number;onBoundaryZ?:(z:number)=>void;getScene:()=>any;onCommit:(v:CameraConfig,plan?:CameraPlan)=>void;onEdit:(id:number,room:[number,number])=>void;onClose:()=>void;blocked?:boolean};
export function ScreenLayoutEditor(props:Props){
 useEditorLanguage();
 const id=selectedScreenCamera(props.level.camera,props.config,props.cameraId)?.id??0;
 const planning=useMemo(()=>plannedScreens(props.level,props.config,props.plan),[props.level,props.config,props.plan]),layout=screenLayout(props.level,props.config),height=useMemo(()=>cameraLayer(props.level,id),[props.level,id]),override=props.config?.controls?.find(c=>c.id===id),z=override?.pose?.target[2]??override?.target?.[2]??(height.known?height.z:props.layer);
 const[room,setRoom]=useState<[number,number]>(()=>preference('cameraRoom:'+props.viewKey+':'+id,[0,0])),[notice,setNotice]=useState('用 X/Y 移动布局，用 Z 升降边界虚线'),[offset,setOffset]=useState<[number,number]>([0,0]);
 const [previewPower,setPreviewPower]=useState(false);
 const opacity=roomBoundaryOpacity(props.level.levelSettings);
 const power=useMemo(()=>previewPower?roomPowerObjects(props.level,layout,z).filter(entry=>entry.room[0]===room[0]&&entry.room[1]===room[1]):[],[previewPower,props.level,layout.origin[0],layout.origin[1],layout.size[0],layout.size[1],z,room]);
 const live=useRef({...props,planning,layout,powerZ:z,z:props.boundaryZ??z,previewPower}),roomRef=useRef(room),engine=useRef<{cancel:()=>boolean}|null>(null);live.current={...props,planning,layout,powerZ:z,z:props.boundaryZ??z,previewPower};roomRef.current=room;
 function choose(next:[number,number]){const p=live.current.planning,r=next.map((n,i)=>Math.max(p.start[i],Math.min(p.start[i]+(i?p.rows:p.columns)-1,n)))as[number,number];roomRef.current=r;setRoom(r);setPreference('cameraRoom:'+props.viewKey+':'+id,r);}
 useEffect(()=>{if(!screenInPlan(roomRef.current,planning))choose(roomRef.current);},[planning.start[0],planning.start[1],planning.columns,planning.rows]);
 function changeLayout(config:CameraConfig,plan?:CameraPlan){
  const p=live.current,after=screenLayout(p.level,config),affected=p.layout.enabled?changedPowerRooms(p.level,p.layout,after,p.powerZ):0;
  p.onCommit(config,plan);
  setNotice(affected?affected+' 个宝石槽或发射器的房间边界已变化，请核对供电范围':'已更新分屏布局');
 }
 function shift(){if(props.blocked)return;engine.current?.cancel();try{const result=moveScreenLayout(props.config,planning,layout.origin,offset);if(offset.some(Boolean))changeLayout({...result.config,screenSize:layout.size},result.plan);setOffset([0,0]);}catch(e){setNotice(String(e));}}
 useCommands(command=>{if(live.current.blocked)return false;if(command==='cancel'){if(!engine.current?.cancel())live.current.onClose();return true;}if(command==='select'||command==='cameraLayout'){engine.current?.cancel();live.current.onClose();return true;}if(command==='undo'||command==='redo'){engine.current?.cancel();return false;}return !['save','saveAs','panels','help','helpSearch','palette','settings'].includes(command);},65);
 useEffect(()=>{if(props.blocked)engine.current?.cancel();},[props.blocked]);
 useEffect(()=>{
  const s=props.getScene();if(!s)return;s.cancel();s.restoreFree();s.setLensView(null);const prior=s.transform.object;s.transform.detach();s.transform.enabled=false;
  const root=new T.Group();root.name='camera-screen-layout';s.scene.add(root);
  const material=new T.LineBasicMaterial({color:0xd7b981,transparent:true,opacity:.7,depthTest:false}),selectedMat=new T.LineBasicMaterial({color:0xffda8c,depthTest:false});
  const clearLines=new ScreenBoundaryLines();root.add(clearLines);
  const lines=new T.LineSegments(new T.BufferGeometry(),material),selected=new T.LineLoop(new T.BufferGeometry(),selectedMat);lines.visible=false;lines.renderOrder=105;selected.renderOrder=110;root.add(lines,selected);
  const powerMat=new T.LineBasicMaterial({color:0x79d9fa,transparent:true,depthTest:false});
  const boundary=new T.LineLoop(new T.BufferGeometry(),powerMat);boundary.renderOrder=112;root.add(boundary);
  const powerPoints=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({size:8,sizeAttenuation:false,vertexColors:true,depthTest:false}));
  powerPoints.renderOrder=113;root.add(powerPoints);
  const originMarker=new T.Group();root.add(originMarker);const gizmo=new TransformControls(s.camera,s.renderer.domElement);gizmo.setMode('translate');gizmo.setSpace('world');gizmo.setSize(.7);gizmo.setTranslationSnap(1);gizmo.showZ=!!props.onBoundaryZ;gizmo.attach(originMarker);s.scene.add(gizmo.getHelper());
  let lastLevel:LevelView|undefined;
  let raf=0,last='',alive=true,start:null|{origin:[number,number];marker:T.Vector3;config?:CameraConfig;plan:CameraPlan}=null,click:null|{x:number;y:number;id:number}=null,lastPointer:{clientX:number;clientY:number}|null=null;
  function delta():[number,number,number]{return start?[Math.round(originMarker.position.x-start.marker.x),Math.round(originMarker.position.y-start.marker.y),Math.round(originMarker.position.z-start.marker.z)]:[0,0,0];}
  function refresh(){if(!alive)return;const p=live.current,l=p.layout,plan=start?.plan??p.planning;gizmo.enabled=!p.blocked;gizmo.getHelper().visible=screenInPlan(roomRef.current,plan)&&!p.blocked;if(gizmo.object!==originMarker)gizmo.attach(originMarker);if(gizmo.mode!=='translate')gizmo.setMode('translate');const movement=delta(),origin=start?start.origin.map((n,i)=>n+movement[i])as[number,number]:l.origin;
   const displayZ=start?start.marker.z-.05+movement[2]:p.z;
   const x=origin[0]+plan.start[0]*l.size[0]-.5,y=origin[1]+plan.start[1]*l.size[1]-.5,w=plan.columns*l.size[0],h=plan.rows*l.size[1];if(!start)originMarker.position.set(x+w/2,y+h/2,p.z+.05);
   const key=[...origin,...l.size,...plan.start,plan.columns,plan.rows,displayZ,p.powerZ,p.blocked,p.previewPower,p.level.levelSettings?.roomGlow,s.renderer.domElement.clientWidth,s.renderer.domElement.clientHeight,...roomRef.current].join(',');if(key!==last||lastLevel!==p.level){last=key;lastLevel=p.level;const vertices:T.Vector3[]=[];for(let col=0;col<=plan.columns;col++)vertices.push(new T.Vector3(x+col*l.size[0],y,displayZ+.04),new T.Vector3(x+col*l.size[0],y+h,displayZ+.04));for(let row=0;row<=plan.rows;row++)vertices.push(new T.Vector3(x,y+row*l.size[1],displayZ+.04),new T.Vector3(x+w,y+row*l.size[1],displayZ+.04));lines.geometry.dispose();lines.geometry=new T.BufferGeometry().setFromPoints(vertices);clearLines.update(vertices,s.renderer.getSize(new T.Vector2()));
    selected.visible=screenInPlan(roomRef.current,plan);const c=screenCenter(roomRef.current,origin,l.size,displayZ+.06),a=c[0]-l.size[0]/2,b=c[1]-l.size[1]/2;selected.geometry.dispose();selected.geometry=new T.BufferGeometry().setFromPoints([[a,b],[a+l.size[0],b],[a+l.size[0],b+l.size[1]],[a,b+l.size[1]]].map(([x,y])=>new T.Vector3(x,y,c[2])));
    powerMat.opacity=roomBoundaryOpacity(p.level.levelSettings);
    const showPower=p.previewPower&&selected.visible;
    boundary.visible=showPower&&powerMat.opacity>0;
    boundary.geometry.dispose();boundary.geometry=new T.BufferGeometry().setFromPoints([[a,b],[a+l.size[0],b],[a+l.size[0],b+l.size[1]],[a,b+l.size[1]]].map(([x,y])=>new T.Vector3(x,y,c[2]+.02)));
    if(boundary.visible)selected.visible=false;
    const points=showPower?roomPowerObjects(p.level,{origin,size:l.size},p.powerZ).filter(entry=>entry.room.every((n,i)=>n===roomRef.current[i])):[];
    powerPoints.geometry.dispose();
    powerPoints.geometry=new T.BufferGeometry();
    powerPoints.geometry.setAttribute('position',new T.Float32BufferAttribute(points.flatMap(({at:[x,y,z]})=>[x,y,z+.3]),3));
    powerPoints.geometry.setAttribute('color',new T.Float32BufferAttribute(points.flatMap(entry=>new T.Color(entry.type==='Gem_Slot'?0x79d9fa:0xf8bd60).toArray()),3));
    s.draw();}raf=requestAnimationFrame(refresh);
  }
  function cancel(){if(!start)return false;const prior=start;start=null;gizmo.reset();originMarker.position.copy(prior.marker);gizmo.dragging=false;s.controls.enabled=true;last='';s.draw();return true;}
  const begin=()=>{const p=live.current;start={origin:[...p.layout.origin],marker:originMarker.position.clone(),config:structuredClone(p.config),plan:{start:[...p.planning.start],columns:p.planning.columns,rows:p.planning.rows}};},dragging=(e:any)=>{s.controls.enabled=!e.value;},changed=()=>{last='';const d=delta();setNotice(`整体位移 X ${d[0]} · Y ${d[1]} · 显示高度 ΔZ ${d[2]}`);};
  const end=()=>{if(!start)return;const before=start,[dx,dy,dz]=delta();start=null;last='';if(!lastPointer||!s.inside(lastPointer))return;if(dx||dy)try{const result=moveScreenLayout(before.config,before.plan,before.origin,[dx,dy]);changeLayout({...result.config,screenSize:live.current.layout.size},result.plan);}catch(e){setNotice(String(e));}if(dz)live.current.onBoundaryZ?.(Math.round((before.marker.z-.05+dz)*1e6)/1e6);};
  gizmo.addEventListener('mouseDown',begin);gizmo.addEventListener('mouseUp',end);gizmo.addEventListener('dragging-changed',dragging);gizmo.addEventListener('objectChange',changed);
  function down(e:PointerEvent){if(live.current.blocked||e.target!==s.renderer.domElement||e.button!==0||gizmo.axis||!s.inside(e))return;e.preventDefault();e.stopImmediatePropagation();click={id:e.pointerId,x:e.clientX,y:e.clientY};}
  function up(e:PointerEvent){lastPointer=e;if(!click||click.id!==e.pointerId||e.button!==0)return;const d=click;click=null;e.preventDefault();e.stopImmediatePropagation();if(!s.inside(e)||Math.hypot(e.clientX-d.x,e.clientY-d.y)>=4)return;const p=live.current,at=s.planePoint(e,p.z);if(at){const r=screenAt(at.toArray(),p.layout.origin,p.layout.size);if(screenInPlan(r,p.planning)){choose(r);last='';setNotice('已选中配置范围内的分屏');}else setNotice('这里不在已设置的分屏范围内');}}
  const move=(e:PointerEvent)=>{lastPointer=e;},abort=()=>{cancel();click=null;};engine.current={cancel};s.screenSession={root,originMarker,gizmo,selected,lines,room:()=>roomRef.current};
  window.addEventListener('pointerdown',down,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointermove',move,true);window.addEventListener('pointercancel',abort);window.addEventListener('blur',abort);window.addEventListener('sstar:cancel-gesture',abort);refresh();
  return()=>{alive=false;cancel();cancelAnimationFrame(raf);engine.current=null;delete s.screenSession;window.removeEventListener('pointerdown',down,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('pointercancel',abort);window.removeEventListener('blur',abort);window.removeEventListener('sstar:cancel-gesture',abort);s.scene.remove(root,gizmo.getHelper());gizmo.detach();gizmo.dispose();clearLines.dispose();lines.geometry.dispose();selected.geometry.dispose();boundary.geometry.dispose();powerMat.dispose();powerPoints.geometry.dispose();powerPoints.material.dispose();material.dispose();selectedMat.dispose();s.transform.enabled=true;if(prior?.parent)s.transform.attach(prior);s.controls.enabled=true;s.draw();};
 },[props.viewKey,id]);
 return <><div className="s-lens-bar s-screen-layout-bar" role="region" aria-label={uiText("分屏布局")}><div className="s-lens-heading"><strong>{uiText("布局分屏 · ")}{planning.columns} × {planning.rows}</strong>{[0,1].map(a=><label key={a}>{a?uiText("每屏高"):uiText("每屏宽")}<BufferInput label={uiText("布局每屏")+(a?uiText("高"):uiText("宽"))} value={String(layout.size[a])} step="1" onCommit={v=>{engine.current?.cancel();const size=[...layout.size]as[number,number];size[a]=Number(v);if(!Number.isInteger(size[a])||size[a]<1||size[a]>512){setNotice('每屏格数须为 1～512 的整数');return;}changeLayout({...props.config,mode:'screens',screenSize:size});}}/></label>)}{[0,1].map(a=><label key={'offset'+a}>{uiText("位移 ")}{'XY'[a]}<input aria-label={uiText("布局整体位移 {0}", 'XY'[a])} type="number" step="1" value={offset[a]} onChange={e=>setOffset(offset.map((n,i)=>i===a?Number(e.target.value):n)as[number,number])}/></label>)}<button onClick={shift} disabled={props.blocked||!offset.some(Boolean)}>{uiText("移动布局")}</button><button aria-label={uiText("向左选择分屏")} disabled={room[0]<=planning.start[0]} onClick={()=>choose([room[0]-1,room[1]])}>←</button><button aria-label={uiText("向右选择分屏")} disabled={room[0]>=planning.start[0]+planning.columns-1} onClick={()=>choose([room[0]+1,room[1]])}>→</button><button aria-label={uiText("向上选择分屏")} disabled={room[1]>=planning.start[1]+planning.rows-1} onClick={()=>choose([room[0],room[1]+1])}>↑</button><button aria-label={uiText("向下选择分屏")} disabled={room[1]<=planning.start[1]} onClick={()=>choose([room[0],room[1]-1])}>↓</button><button onClick={props.onClose}>{uiText("完成布局 · Q")}</button></div><p>{uiText("仅显示已设置的 ")}{planning.columns*planning.rows}{uiText(" 屏 · 当前屏 (")}{room.join(', ')})<span>{uiMessage(notice)}</span></p><p>{uiText("网格起点 (")}{layout.origin.join(', ')}{uiText(") · 边界显示 Z ")}{props.boundaryZ??z}{uiText(" · X/Y 移动布局，Z 升降虚线。")}</p></div>{screenInPlan(room,planning)&&<div className="s-screen-selection"><strong>{uiText("分屏 (")}{room.join(', ')})</strong><button type="button" className="s-screen-power-preview" aria-pressed={previewPower} title={uiText("标出该层房间的宝石槽和发射器；启用游戏内房间亮边时，同时预览蓝边")} onClick={()=>setPreviewPower(!previewPower)}>{uiText("预览通电")}</button>{previewPower&&<span>{uiText("本层 · 宝石槽 ")}{power.filter(o=>o.type==='Gem_Slot').length}{uiText(" · 发射器 ")}{power.filter(o=>o.type==='Promesst_Light').length}{uiText(" · 游戏亮边")}{opacity>0?uiText("已启用"):uiText("关闭")}</span>}<span>{props.level.camera?.controls.find(c=>c.id===id)?.name}</span><button aria-label={uiText("编辑所选分屏镜头")} disabled={!id||props.blocked} onClick={()=>{engine.current?.cancel();props.onEdit(id,[...room]);}}>{uiText("编辑镜头")}</button></div>}</>;
}
