import * as T from 'three';
import type {EntityView} from '../shared';

const markerStyles={
 dialogue:{label:'剧情区域',color:'#f7be87',glyph:'…'},
 gem:{label:'宝石碗',color:'#9dddcf',glyph:'◆'},
 path:{label:'蜥蜴路径点',color:'#f5cc83',glyph:'↝'},
 area:{label:'地图区域标记',color:'#a9cfef',glyph:'⌖'},
 label:{label:'区域文字位置',color:'#a9cfef',glyph:'Aa'},
 fog:{label:'探索迷雾',color:'#d0b7f7',glyph:'≋'},
 reveal:{label:'探索揭雾区域',color:'#d0b7f7',glyph:'◈'},
 height:{label:'探索迷雾高度',color:'#d0b7f7',glyph:'↕'},
 marker:{label:'逻辑标记',color:'#a9cfef',glyph:'+'},
} as const;
export type LogicMarkerKind=keyof typeof markerStyles;

export function logicMarkerKind(entity:EntityView):LogicMarkerKind|undefined{
 switch(entity.type){
  case 'Area_Pin':return 'area';
  case 'Fog_Of_War':return 'fog';
  case 'Fog_Of_War_Clear':return 'reveal';
  case 'Fog_Of_War_Z':return 'height';
  case 'Marker':{
   if(entity.story?.area!==undefined)return 'dialogue';
   if(entity.areaLabelAnchor||entity.mesh==='GAME_EX_CamControl_Map_Pin_A')return 'label';
   const name=entity.nativeProperties?.find(property=>property.field.name==='entity_name')?.value;
   if(typeof name==='string'){
    if(/^gem_bowl$/i.test(name))return 'gem';
    if(/^(?:(?:eager|wander)\d+|wait_spot)$/i.test(name))return 'path';
   }
   return entity.editable?'marker':undefined;
  }
  default:return undefined;
 }
}
export function logicMarkerLabel(kind:LogicMarkerKind){return markerStyles[kind].label;}

/** Each viewport owns a small palette of shared sprites, independent of native model loading. */
export class LogicMarkerSprites{
 private materials=new Map<LogicMarkerKind,T.SpriteMaterial>();
 create(kind:LogicMarkerKind){
  let material=this.materials.get(kind);
  if(!material){
   const {color,glyph}=markerStyles[kind],canvas=document.createElement('canvas');
   canvas.width=canvas.height=96;
   const ctx=canvas.getContext('2d');
   let map:T.CanvasTexture|undefined;
   if(ctx){
    ctx.beginPath();
    ctx.arc(48,48,40,0,2*Math.PI);
    ctx.fillStyle='#17222e';
    ctx.fill();
    ctx.lineWidth=5;
    ctx.strokeStyle=color;
    ctx.stroke();
    ctx.font='bold 49px system-ui';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillStyle=color;
    ctx.fillText(glyph,48,49);
    map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
   }
   material=new T.SpriteMaterial({map:map??null,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
   this.materials.set(kind,material);
  }
  const sprite=new T.Sprite(material);
  sprite.name='logic-marker';
  sprite.renderOrder=109;
  sprite.userData.native=true; // Sprite geometry is shared by Three.
  return sprite;
 }
 dispose(){
  for(const material of this.materials.values()){material.map?.dispose();material.dispose();}
  this.materials.clear();
 }
}

export function positionLogicMarker(group:T.Group,size=.9){
 const badge=group.getObjectByName('logic-marker');
 if(!badge)return;
 const scale=group.scale.clone();
 for(let i=0;i<3;i++)if(Math.abs(scale.getComponent(i))<1e-5)scale.setComponent(i,1);
 badge.position.set(0,0,.46).applyQuaternion(group.quaternion.clone().invert()).divide(scale);
 const x=size/Math.abs(scale.x),y=size/Math.abs(scale.y),z=1/Math.abs(scale.z);
 if(badge.scale.x===x&&badge.scale.y===y&&badge.scale.z===z)return false;
 badge.scale.set(x,y,z);
 return true;
}
