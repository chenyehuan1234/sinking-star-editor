import * as T from 'three';
import type {LevelView} from '../shared';
import {relationsFor,visibility,channelHue,type SceneDisplay,type RelationScope} from './scene-display';

export type {RelationScope} from './scene-display';

type Edge = {start:T.Vector3;end:T.Vector3;color:T.Color;ids:number[]};

export function relationHit(hit:T.Intersection|undefined):number[]|undefined{
 if(!hit)return;
 const index=hit.instanceId??(hit.index===undefined?undefined:Math.floor(hit.index/2));
 return index===undefined?undefined:hit.object.userData.edgeIds?.[index];
}

function drawEdges(root:T.Group,edges:Edge[]){
 if(!edges.length)return;
 const positions=new Float32Array(edges.length*6),colors=new Float32Array(edges.length*6);
 const cones=new T.ConeGeometry(.5,1,5,1).translate(0,-.5,0);
 const arrowheads=new T.InstancedMesh(cones,new T.MeshBasicMaterial({transparent:true,depthTest:false,toneMapped:false}),edges.length);
 const up=new T.Vector3(0,1,0),direction=new T.Vector3(),rotation=new T.Quaternion(),matrix=new T.Matrix4();
 const coneScale=new T.Vector3(.12,.25,.12),lineEnd=new T.Vector3();
 for(const [index,edge] of edges.entries()){
  direction.subVectors(edge.end,edge.start);
  const length=direction.length();
  direction.divideScalar(length);
  lineEnd.copy(edge.start).addScaledVector(direction,Math.max(.0001,length-coneScale.y));
  edge.start.toArray(positions,index*6);
  lineEnd.toArray(positions,index*6+3);
  edge.color.toArray(colors,index*6);
  edge.color.toArray(colors,index*6+3);
  rotation.setFromUnitVectors(up,direction);
  arrowheads.setMatrixAt(index,matrix.compose(edge.end,rotation,coneScale));
  arrowheads.setColorAt(index,edge.color);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(positions,3));
 geometry.setAttribute('color',new T.BufferAttribute(colors,3));
 const lines=new T.LineSegments(geometry,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthTest:false,toneMapped:false}));
 const edgeIds=edges.map(edge=>edge.ids);
 lines.userData.edgeIds=edgeIds;
 arrowheads.userData.edgeIds=edgeIds;
 lines.renderOrder=arrowheads.renderOrder=120;
 arrowheads.instanceMatrix.needsUpdate=true;
 if(arrowheads.instanceColor)arrowheads.instanceColor.needsUpdate=true;
 root.add(lines,arrowheads);
}

export function drawRelations(root:T.Group,level:LevelView,selection:number[],scope:RelationScope,display:SceneDisplay,layer:number){
 const graph=relationsFor(level,selection,scope),edges:Edge[]=[];
 const visible=(e:LevelView['entities'][number])=>Boolean(e.position)&&visibility(e,display,layer)!=='hidden';
 function label(text:string,at:T.Vector3,color:string){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=64;
  const ctx=canvas.getContext('2d')!;ctx.fillStyle='#172027ee';ctx.fillRect(0,0,512,64);
  ctx.fillStyle=color;ctx.font='26px Microsoft YaHei';ctx.textAlign='center';ctx.fillText(text.slice(0,32),256,42);
  const texture=new T.CanvasTexture(canvas),material=new T.SpriteMaterial({map:texture,transparent:true,depthTest:false});
  material.userData.ownedTexture=texture;
  const sprite=new T.Sprite(material);sprite.position.copy(at);sprite.scale.set(3.2,.4,1);sprite.renderOrder=121;root.add(sprite);
 }
 function edge(start:T.Vector3,end:T.Vector3,color:T.Color,ids:number[]){
  if(start.distanceToSquared(end)>=.000001)edges.push({start,end,color,ids});
 }
 for(const channel of graph.channels){
  const members=channel.members.filter(visible);
  if(!members.length)continue;
  const center=new T.Vector3();
  for(const entity of members){center.x+=entity.position![0];center.y+=entity.position![1];center.z+=entity.position![2];}
  center.divideScalar(members.length);center.z+=.8;
  const color=new T.Color().setHSL(channelHue(channel.id)/360,.55,.65);
  label('频道 '+channel.id+' · '+channel.members.length+' 项'+(members.length<channel.members.length?'（部分隐藏）':''),center.clone().add(new T.Vector3(0,0,.45)),'#eed3a4');
  const memberIds=channel.members.map(member=>member.id);
  for(const entity of members){
   const at=new T.Vector3(...entity.position!);at.z+=.2;
   if(entity.type==='Switch')edge(at,center,color,memberIds);else edge(center,at,color,memberIds);
  }
 }
 for(const ref of graph.references){
  if(!visible(ref.source))continue;
  const from=new T.Vector3(...ref.source.position!);from.z+=.3;
  if(ref.target&&visible(ref.target)){
   const to=new T.Vector3(...ref.target.position!);to.z+=.3;
   edge(from,to,new T.Color('#97c8dc'),[ref.source.id,ref.target.id]);
   label(ref.field.label,from.clone().lerp(to,.5).add(new T.Vector3(0,0,.3)),'#bfe6f7');
  }else label(ref.target?ref.field.label+' · 目标被隐藏':ref.field.label+' · 目标缺失 #'+ref.targetId,from.clone().add(new T.Vector3(0,0,.6)),ref.target?'#eed3a4':'#ff9b8a');
 }
 drawEdges(root,edges);
}
