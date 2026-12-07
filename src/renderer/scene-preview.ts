import * as T from 'three';
import type {HomeCamera,SceneThumbnail} from '../home-types';
import type {LevelView} from '../shared';
import {gameplayObject} from '../editor-math';
import {fullImageSize} from '../share-types';
import {ViewAssets} from './native-assets';
import {waterSurfaceMaterial} from './water-surface';
import {waterArrowGeometry} from './water-overlay';
import {waterDirection,waterDirections,waterWet,WaterOcclusion} from '../water-edit';

let renderer:T.WebGLRenderer|undefined,assets:ViewAssets|undefined,draws=0;
type WetCell={x:number;y:number;z:number;kind:number;direction:number};

function visibleWater(level:LevelView):WetCell[]{
  const cover=new WaterOcclusion();
  cover.update(level.terrain);
  const result:WetCell[]=[];
  for(const water of level.waters??[]){
    for(let i=0;i<water.cells.length;i++){
      const value=water.cells[i],x=water.x+i%water.width,y=water.y+Math.floor(i/water.width);
      if(waterWet(value)&&!cover.covers(x,y,water.z)){
        result.push({x,y,z:water.z,kind:water.kind??0,direction:water.kind===1?0:waterDirection(value)});
      }
    }
  }
  return result;
}
export function withDeadline<T>(task:Promise<T>,ms:number,message:string):Promise<T>{
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error(message)),ms);
    void task.then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
  });
}

function terrainPreview(level:LevelView,compact=false,large=false):SceneThumbnail{
  const canvas=document.createElement('canvas');canvas.width=large?fullImageSize.width:compact?192:384;canvas.height=large?fullImageSize.height:compact?108:216;
  const ctx=canvas.getContext('2d')!;
  const {width,height}=canvas;
  ctx.fillStyle='#26333a';ctx.fillRect(0,0,width,height);
  const terrain=level.terrain??[],water=visibleWater(level);
  const objects=level.entities.filter(entity=>entity.position&&(gameplayObject(entity)||entity.type==='Level_Entry')).map(entity=>entity.position!);
  const stride=water.length?1:Math.max(1,Math.ceil(terrain.length/10000));
  const cells=stride===1?terrain:terrain.filter((_,index)=>index%stride===0);
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  function expand(x:number,y:number){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
  terrain.forEach(cell=>expand(cell.x,cell.y));
  water.forEach(cell=>expand(cell.x,cell.y));
  objects.forEach(([x,y])=>expand(x,y));
  if(!Number.isFinite(x0)){
    if(!compact)throw Error('找不到可绘制的地形或物件');
    return {image:canvas.toDataURL('image/webp',.82),fallback:true};
  }
  const scale=Math.min(width*.91/(x1-x0+2),height*.81/(y1-y0+2)),xy=(x:number,y:number)=>[width*.5+(x-(x0+x1)/2)*scale,height*.5-(y-(y0+y1)/2)*scale];
  for(const cell of [...cells,...water].sort((a,b)=>a.z-b.z)){
    const [x,y]=xy(cell.x,cell.y);
    ctx.fillStyle='direction' in cell?(cell.kind===1?'#627183':'#4c8598'):Object.values(cell.colors??{}).find(value=>typeof value==='string')??'#92aaa2';
    ctx.fillRect(x-scale/2,y-scale/2,Math.max(1,scale-.45),Math.max(1,scale-.45));
    if('direction' in cell&&cell.direction&&waterDirections[cell.direction]&&scale>=3){
      const {dx,dy}=waterDirections[cell.direction];
      ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(-dy,dx));ctx.strokeStyle='#b4f0ff';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(-scale*.25,0);ctx.lineTo(scale*.28,0);
      ctx.moveTo(scale*.08,-scale*.17);ctx.lineTo(scale*.28,0);ctx.lineTo(scale*.08,scale*.17);ctx.stroke();ctx.restore();
    }
  }
  for(const [x,y] of objects){const [px,py]=xy(x,y);ctx.fillStyle='#fad08d';ctx.beginPath();ctx.arc(px,py,Math.max(1.2,Math.min(4,scale*.2)),0,Math.PI*2);ctx.fill();}
  return {image:large?canvas.toDataURL('image/png'):canvas.toDataURL('image/webp',compact?.82:.78),fallback:true};
}

export function renderCompactThumbnail(level:LevelView){return terrainPreview(level,true).image;}

let queue=Promise.resolve();
export function renderScenePreview(level:LevelView,saved:HomeCamera|null=null,live=()=>true,large=false):Promise<SceneThumbnail>{
  const task=queue.then(async()=>{
    if(!live())throw Error('预览已取消');
    try{return {image:await render(level,saved,live,large)};}
    catch(error){if(!live())throw error;return terrainPreview(level,false,large);}
  });
  queue=task.then(()=>{},()=>{});
  return task;
}

export function configurePreviewRenderer(device:T.WebGLRenderer){
  device.outputColorSpace=T.SRGBColorSpace;
  device.toneMapping=T.ACESFilmicToneMapping;
  device.toneMappingExposure=1.3;
}

async function render(level:LevelView,saved:HomeCamera|null,live:()=>boolean,large:boolean){
  renderer??=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
  renderer.setSize(large?fullImageSize.width:384,large?fullImageSize.height:216,false);
  configurePreviewRenderer(renderer);
  if(draws++%24===0){assets?.dispose();assets=undefined;}
  assets??=new ViewAssets(()=>{});
  const view=await buildPreviewScene(level,assets,live);
  try{
    const {camera}=previewCamera(view.root,saved,16/9);
    renderer.render(view.scene,camera);
    return large?renderer.domElement.toDataURL('image/png'):renderer.domElement.toDataURL('image/webp',.78);
  }finally{view.dispose();}
}

export async function buildPreviewScene(level:LevelView,assets:ViewAssets,live:()=>boolean,priority?:ReadonlySet<number>){
  const scene=new T.Scene(),root=new T.Group();scene.add(root);scene.background=new T.Color('#283239');
  const models=new Map<number,T.Object3D>();
  const light=new T.DirectionalLight(0xffedcf,3);light.position.set(-3,-5,10);scene.add(light,new T.HemisphereLight(0xd4efff,0x69736a,2));
  const geo=new T.BoxGeometry(1,1,1),mat=new T.MeshStandardMaterial({color:0x87978b});
  const dispose=()=>{
    for(const object of root.children){
      if(!(object instanceof T.Mesh))continue;
      if(object instanceof T.InstancedMesh)object.dispose();
      if(object.userData.ownedGeometry)object.geometry.dispose();
      if(object.userData.ownedMaterial)for(const material of Array.isArray(object.material)?object.material:[object.material])material.dispose();
    }
    root.clear();geo.dispose();mat.dispose();
  };
  try{
    const terrain=level.terrain??[],water=visibleWater(level);
    const stride=water.length?1:Math.max(1,Math.ceil(terrain.length/9000)),count=Math.ceil(terrain.length/stride);
    if(count){
      const mesh=new T.InstancedMesh(geo,mat,count),position=new T.Vector3(),matrix=new T.Matrix4();
      for(let i=0;i<count;i++){
        const cell=terrain[i*stride];position.set(cell.x,cell.y,cell.z-.5);matrix.setPosition(position);mesh.setMatrixAt(i,matrix);
        const color=Object.values(cell.colors??{}).find(v=>typeof v==='string');if(typeof color==='string')mesh.setColorAt(i,new T.Color(color));
      }
      root.add(mesh);
    }
    for(const blocked of [false,true]){
      const cells=water.filter(cell=>(cell.kind===1)===blocked);
      if(!cells.length)continue;
      const material=waterSurfaceMaterial(),matrix=new T.Matrix4();
      if(blocked)material.color.setHex(0x627183);
      const surface=new T.InstancedMesh(new T.PlaneGeometry(1,1),material,cells.length);
      cells.forEach(({x,y,z},i)=>surface.setMatrixAt(i,matrix.makeTranslation(x,y,z)));
      surface.userData.ownedGeometry=surface.userData.ownedMaterial=true;
      root.add(surface);
    }
    const currents=water.filter(cell=>cell.direction>0&&cell.direction<waterDirections.length);
    if(currents.length){
      const arrows=new T.InstancedMesh(waterArrowGeometry(),new T.MeshBasicMaterial({
        color:0xb4f0ff,transparent:true,opacity:.9,depthWrite:false,side:T.DoubleSide,
      }),currents.length),matrix=new T.Matrix4();
      currents.forEach(({x,y,z,direction},i)=>{
        const {dx,dy}=waterDirections[direction];
        arrows.setMatrixAt(i,matrix.makeRotationZ(Math.atan2(dy,dx)-Math.PI/2).setPosition(x,y,z+.025));
      });
      arrows.userData.ownedGeometry=arrows.userData.ownedMaterial=true;arrows.renderOrder=6;
      root.add(arrows);
    }
    const entities=level.entities.filter(e=>e.position&&e.mesh&&(gameplayObject(e)||e.type==='Level_Entry'));
    if(priority)entities.sort((a,b)=>Number(priority.has(b.id))-Number(priority.has(a.id)));
    const deadline=performance.now()+4500;
    let loaded=0;
    for(const entity of entities.slice(0,100)){
      if(!live())throw Error('预览已取消');
      const remaining=deadline-performance.now();if(remaining<25)break;
      const model=await withDeadline(assets.entity(entity),Math.min(remaining,900),'模型读取超时').catch(()=>undefined);
      if(!model)continue;
      if(!live()){
        root.add(model);
        throw Error('预览已取消');
      }
      model.position.fromArray(entity.position!);if(entity.rotation)model.quaternion.fromArray(entity.rotation);if(entity.scale)model.scale.fromArray(entity.scale);root.add(model);models.set(entity.id,model);loaded++;
    }
    if(!priority&&entities.length&&!loaded&&!root.children.length)throw Error('场景模型暂时不可用');
    if(!live()||!root.children.length&&!priority?.size)throw Error('该场景暂无可渲染模型');
    return {scene,root,models,dispose};
  }catch(error){dispose();throw error;}
}

export function previewCamera(root:T.Group,saved:HomeCamera|null,aspect:number){
    const box=new T.Box3().setFromObject(root),target=box.getCenter(new T.Vector3()),span=Math.max(3,box.getSize(new T.Vector3()).length());
    const half=(saved?.span??0)/(2*(saved?.zoom??1));
    const camera=saved?.orthographic&&half>0?new T.OrthographicCamera(-half*aspect,half*aspect,half,-half,.01,20000):new T.PerspectiveCamera(saved?.fov??42,aspect,.03,Math.max(span*12,20000));
    camera.up.fromArray(saved?.up??[0,0,1]);
    if(saved?.position?.length===3&&saved.target?.length===3){camera.position.fromArray(saved.position);target.fromArray(saved.target);}
    else camera.position.copy(target).addScaledVector(new T.Vector3(1,-1.5,1.65).normalize(),span*1.22);
    camera.lookAt(target);return {camera,target,span};
}
