import {ArrowHelper,Color,DirectionalLight,Group,LineLoop,LineBasicMaterial,BufferGeometry,PointLight,Scene,Vector3,type Object3D} from 'three';
import type {EntityView} from '../shared';
import {lightColor,lightRay,lightValue} from './level-lighting';

const maxPreviewLights=12;

export function mountLightPreview(scene:Scene,defaultSun:DirectionalLight,lights:EntityView[],marker:(id:number)=>Object3D|undefined){
  const preview=new Group(),disposables:{dispose:()=>void}[]=[];
  const positions:{id:number; light:PointLight; outline:LineLoop}[]=[];
  const sunDirections=new Map<number,(rotation?:EntityView['rotation'])=>void>();
  const suns=lights.filter(light=>light.type==='Sun').slice(0,maxPreviewLights);
  const points=lights.filter(light=>light.type==='Point_Light'&&light.position)
    .sort((a,b)=>b.id-a.id).slice(0,maxPreviewLights);
  const originalVisible=defaultSun.visible;
  if(suns.length)defaultSun.visible=false;
  for(const entity of suns){
    const color=new Color(lightColor(entity)),direction=lightRay(entity);
    const light=new DirectionalLight(color,Math.min(4,lightValue(entity,'sun_brightness',260)/100));
    light.position.copy(direction).multiplyScalar(-25);
    preview.add(light);
    const origin=new Vector3(...entity.position??[0,0,0]);
    const arrow=new ArrowHelper(direction,origin.clone().addScaledVector(direction,-4),4,color,.6,.35);
    preview.add(arrow);
    disposables.push(arrow);
    sunDirections.set(entity.id,rotation=>{
      const next=rotation?lightRay({...entity,rotation}):direction;
      light.position.copy(next).multiplyScalar(-25);
      arrow.position.copy(origin).addScaledVector(next,-4);
      arrow.setDirection(next);
    });
  }
  for(const entity of points){
    const color=new Color(lightColor(entity)),radius=lightValue(entity,'outer_radius',0)||8;
    const brightness=Math.max(0,lightValue(entity,'brightness',100));
    // Compress the wide native brightness range while keeping brighter values distinguishable.
    const reference=lightValue(entity,'brightness_units',0)===1?30_000:7_000;
    const light=new PointLight(color,30*Math.sqrt(brightness/reference),radius);
    light.position.fromArray(entity.position!);
    const outline=new LineLoop(
      new BufferGeometry().setFromPoints(Array.from({length:48},(_,i)=>{
        const angle=i*Math.PI/24;
        return new Vector3(Math.cos(angle)*radius,Math.sin(angle)*radius,0);
      })),
      new LineBasicMaterial({color,transparent:true,opacity:.45,depthWrite:false}),
    );
    outline.position.copy(light.position);
    preview.add(light,outline);
    positions.push({id:entity.id,light,outline});
    disposables.push(outline.geometry,outline.material);
  }
  scene.add(preview);
  return {
    setDirection(id:number,rotation?:EntityView['rotation']){
      const update=sunDirections.get(id);
      if(!update)return false;
      update(rotation);
      return true;
    },
    sync(){
      for(const {id,light,outline} of positions){
        const point=marker(id);
        outline.visible=Boolean(point?.visible);
        if(point){
          light.position.copy(point.position);
          outline.position.copy(point.position);
        }
      }
    },
    dispose(){
      preview.removeFromParent();
      defaultSun.visible=originalVisible;
      disposables.forEach(resource=>resource.dispose());
    },
  };
}
