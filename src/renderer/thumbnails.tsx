import {colorSwitchSourceKey} from '../mechanism-color';
import {uiText, useEditorLanguage} from './language';
import React,{useEffect,useState} from 'react';import * as T from 'three';
import {ViewAssets} from './native-assets';import type {LevelView,RegionBundle} from '../shared';import type {ObjectPreset} from '../catalog-types';import {Icon} from './studio-ui';
const views=new Map<string,Promise<LevelView>>(),images=new Map<string,Promise<string>>(),subscribers=new Map<string,number>();
export function presetView(key:string){let p=views.get(key);if(!p){p=window.editor.presetPreview(key);views.set(key,p);if(views.size>160)views.delete(views.keys().next().value!);p.catch(()=>views.delete(key));}return p;}
const regionViews=new WeakMap<RegionBundle,Promise<LevelView>>(),regionCache=new Map<string,Promise<LevelView>>();
export function cachedRegionView(bundle:RegionBundle){let view=regionViews.get(bundle);if(!view){const key=JSON.stringify(bundle);view=regionCache.get(key);if(!view){view=window.editor.regionPreview(bundle);regionCache.set(key,view);if(regionCache.size>32)regionCache.delete(regionCache.keys().next().value!);view.catch(()=>regionCache.delete(key));}regionViews.set(bundle,view);view.catch(()=>regionViews.delete(bundle));}return view;}
let renderer:T.WebGLRenderer|undefined,assets:ViewAssets|undefined,chain=Promise.resolve(),rendered=0;
let inputUntil=0;
export function prioritizeViewportInput(){inputUntil=performance.now()+180;}
async function waitForThumbnailIdle(key:string){
  while(subscribers.get(key)){
    const wait=inputUntil-performance.now();
    if(wait>0)await new Promise<void>(resolve=>setTimeout(resolve,wait));
    else{
      await new Promise<void>(resolve=>requestIdleCallback(()=>resolve(),{timeout:250}));
      if(performance.now()>=inputUntil&&subscribers.get(key))return;
    }
  }
  throw Error('缩略图已离开可见区域');
}
import {entryModelSize} from '../association';
function encodeThumbnail(canvas:HTMLCanvasElement){
  return new Promise<string>((resolve,reject)=>canvas.toBlob(blob=>{
    if(!blob){reject(Error('无法生成素材缩略图'));return;}
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result as string);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  },'image/png'));
}
async function thumbnailCacheKey(p:ObjectPreset){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode((p.type==='Promesst_Light'?'thumbnail-beam-color-1:':p.type==='Gate'?'thumbnail-gate-colors-2:':p.type==='Switch'&&colorSwitchSourceKey(p.key)?'thumbnail-switch-texture-2:':['Friendly_Dragon','Baby_Dragon'].includes(p.type)?'thumbnail-dragon-idle-2:':p.type==='View_Giver'?'thumbnail-view-giver-1:':p.type==='Freezer'||p.type==='Level_Entry'?'thumbnail-association-1:':'thumbnail-alpha3-native-4:')+p.key));
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
async function renderThumb(p:ObjectPreset,key:string){
  await waitForThumbnailIdle(p.key);
  if(rendered++%32===0&&assets){assets.dispose();assets=undefined;}assets??=new ViewAssets(()=>{});const level=await presetView(p.key),scene=new T.Scene(),root=new T.Group();scene.add(root);scene.background=new T.Color('#242a30');
  const light=new T.DirectionalLight(0xfff0db,3);light.position.set(-3,-5,8);scene.add(light,new T.HemisphereLight(0xe4f0ff,0x69736a,2));
  for(const e of level.entities){if(!subscribers.get(p.key))throw Error('缩略图已离开可见区域');if(!e.position)continue;const g=new T.Group();g.position.fromArray(e.position);if(e.rotation)g.quaternion.fromArray(e.rotation);if(e.scale)g.scale.fromArray(e.scale);if(e.type==='Level_Entry')g.scale.multiplyScalar(entryModelSize(e));if(e.mesh)g.add(await assets.entity(e));root.add(g);}
  const temporary:T.BufferGeometry[]=[];const mats:T.Material[]=[];
  const box=new T.Box3().setFromObject(root);
  if(box.isEmpty()){
    const geo=new T.BoxGeometry(1,1,1),mat=new T.MeshStandardMaterial({color:0x9ba9a2});
    root.add(new T.Mesh(geo,mat));temporary.push(geo);mats.push(mat);box.setFromObject(root);
  }
  const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()),extent=Math.max(size.x,size.y,size.z,.5);root.position.sub(center);
  const camera=new T.OrthographicCamera(-extent*.72,extent*.72,extent*.72,-extent*.72,.01,extent*20+20);camera.up.set(0,0,1);camera.position.set(extent*2,-extent*3,extent*2.2);camera.lookAt(0,0,0);
  try{
    await waitForThumbnailIdle(p.key);
    if(!renderer){
      renderer=new T.WebGLRenderer({alpha:true,antialias:true});
      renderer.setSize(128,128,false);
      renderer.outputColorSpace=T.SRGBColorSpace;
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.3;
    }
    if(renderer.extensions.has('KHR_parallel_shader_compile')){
      await renderer.compileAsync(scene,camera);
      if(performance.now()<inputUntil||!subscribers.get(p.key))await waitForThumbnailIdle(p.key);
    }
    renderer.render(scene,camera);
    const png=await encodeThumbnail(renderer.domElement);
    void window.editor.thumbnailWrite(key,png).catch(()=>{});
    return png;
  }finally{
    temporary.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());
  }
}
function thumbnail(p:ObjectPreset){
  const cached=images.get(p.key);
  if(cached)return cached;
  const job=thumbnailCacheKey(p).then(async key=>{
    const disk=await window.editor.thumbnailRead(key).catch(()=>undefined);
    if(disk)return disk;
    if(!subscribers.get(p.key))throw Error('缩略图已离开可见区域');
    const draw=chain.then(()=>renderThumb(p,key));
    chain=draw.then(()=>{},()=>{});
    return draw;
  });
  images.set(p.key,job);
  if(images.size>600)images.delete(images.keys().next().value!);
  job.catch(()=>{if(images.get(p.key)===job)images.delete(p.key);});
  return job;
}
function ModelThumbnail({preset,visible=true}:{preset:ObjectPreset;visible?:boolean}){
 useEditorLanguage();
 const [result,setResult]=useState<{key:string;src?:string;error?:string}>();
 useEffect(()=>{
  if(!visible)return;
  let alive=true;
  const key=preset.key;
  subscribers.set(key,(subscribers.get(key)??0)+1);
  void thumbnail(preset).then(src=>{if(alive)setResult({key,src});},error=>{
   if(alive)setResult({key,error:'原生预览失败：'+String(error)});
  });
  return()=>{
   alive=false;
   const count=(subscribers.get(key)??1)-1;
   if(count)subscribers.set(key,count);else subscribers.delete(key);
  };
 },[preset.key,visible]);
 const {src,error}=result?.key===preset.key?result:{};
 return src?<img className="s-thumb" src={src} alt={preset.label} draggable={false}/>:<span className="s-thumb placeholder" title={error||uiText("正在读取原生模型")} aria-label={error||uiText("正在读取原生模型")}><Icon name={preset.type==='Guy'?'user':'cube'} size={28}/></span>;
}

export function RegionThumbnail({bundle}:{bundle:RegionBundle}){const key='region:'+JSON.stringify(bundle);const preset={key,label:bundle.name,type:'Group',category:'advanced',mesh:'',materials:[],signature:{},values:{},tags:[],parsed:true,placement:'assembly',template:'mirror_1',sourceId:0,verification:'native-data'}as ObjectPreset;if(!views.has(key))views.set(key,cachedRegionView(bundle));return <NativeThumbnail preset={preset}/>;}

export function NativeThumbnail(props:Parameters<typeof ModelThumbnail>[0]){
 useEditorLanguage();return props.preset.type==='Ocean_Map'?<span className="s-thumb s-water-thumb" role="img" aria-label={Number(props.preset.values.kind??0)===1?uiText("阻挡水域示意"):uiText("普通水域示意")}><svg viewBox="0 0 96 80" fill="none" aria-hidden="true"><path d="M4 32 48 8 92 32 48 58Z" fill="#277b96" stroke="#94d9e7"/><path d="m4 32 44 26 44-26v14L48 72 4 46Z" fill="#174b60"/><path d="m23 31 10-5 12 4 12-6 16 7m-42 9 10-5 12 4 12-6" stroke="#bcecf1" strokeWidth="3" strokeLinecap="round"/>{Number(props.preset.values.kind??0)===1&&<path d="M38 18h20v16H38zm4 0v-5a6 6 0 0 1 12 0v5" fill="#c8b17b" stroke="#ffe4a5"/>}</svg></span>:<ModelThumbnail {...props}/>;}
