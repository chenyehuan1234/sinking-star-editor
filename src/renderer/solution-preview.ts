import * as T from 'three';
import type {EntityView,LevelView} from '../shared';
import type {LevelSolution,SolutionChange} from '../solution';
import type {buildPreviewScene} from './scene-preview';

export function solutionActors(solution:LevelSolution){
  const ids=new Set<number>();
  for(const step of solution.steps){if(step.actor)ids.add(step.actor);for(const change of step.changes)ids.add(change.id);}
  return ids;
}

export function solutionOverlay(view:Awaited<ReturnType<typeof buildPreviewScene>>,level:LevelView,solution:LevelSolution){
  const overlay=new T.Group();view.root.add(overlay);
  const nodes=new Map<number,{entity:EntityView;model:T.Object3D;indicator?:T.Mesh}>();
  const markerGeometry=new T.RingGeometry(.34,.43,32),barrierGeometry=new T.BoxGeometry(.86,.12,1);
  const markerMaterial=new T.MeshBasicMaterial({color:'#f9db8c',side:T.DoubleSide,depthTest:false});
  const barrierMaterial=new T.MeshBasicMaterial({color:'#f4b85e',transparent:true,opacity:.5,depthWrite:false});
  const plateMaterial=new T.MeshBasicMaterial({color:'#a4e3be',side:T.DoubleSide,depthTest:false});
  const placeholders=new T.BoxGeometry(.62,.62,.62),placeholderMaterial=new T.MeshStandardMaterial({color:'#8cafb0'});
  const selection=new T.Mesh(markerGeometry,markerMaterial);selection.renderOrder=3;overlay.add(selection);
  const active=solutionActors(solution);
  for(const entity of level.entities){
    if(!entity.position||!active.has(entity.id))continue;
    const model=view.models.get(entity.id)??new T.Mesh(placeholders,placeholderMaterial);
    if(!view.models.has(entity.id))overlay.add(model);
    const indicator=entity.type==='Gate'?new T.Mesh(barrierGeometry,barrierMaterial):entity.type==='Switch'?new T.Mesh(markerGeometry,plateMaterial):undefined;
    if(indicator)overlay.add(indicator);
    nodes.set(entity.id,{entity,model,indicator});
  }
  function property(entity:EntityView,name:string){return entity.nativeProperties?.find(item=>item.field.name===name)?.value;}
  function seek(index:number){
    const states=new Map<number,SolutionChange>();
    let actor=solution.steps[0]?.actor;
    for(let i=0;i<index;i++){
      const step=solution.steps[i];actor=step.actor??actor;
      for(const change of step.changes)states.set(change.id,{...states.get(change.id),...change});
    }
    for(const [id,{entity,model,indicator}] of nodes){
      const change=states.get(id);
      model.position.fromArray(change?.position??entity.position!);
      model.quaternion.fromArray(change?.rotation??entity.rotation??[0,0,0,1]);
      model.scale.fromArray(change?.scale??entity.scale??[1,1,1]);
      model.visible=!change?.hidden;
      if(indicator){
        indicator.position.copy(model.position);indicator.position.z+=entity.type==='Gate'?.5:.035;
        if(entity.type==='Gate'){
          indicator.quaternion.copy(model.quaternion);
          indicator.scale.z=Number(property(entity,'height')??1);
          indicator.visible=model.visible&&!(change?.open??Boolean(property(entity,'open')));
        }else indicator.visible=model.visible&&(change?.pressed??Boolean(property(entity,'pressed')));
      }
    }
    const model=actor?nodes.get(actor)?.model:undefined;
    selection.visible=Boolean(model?.visible);
    if(model){selection.position.copy(model.position);selection.position.z+=.05;}
  }
  function dispose(){
    overlay.removeFromParent();overlay.clear();
    markerGeometry.dispose();barrierGeometry.dispose();placeholders.dispose();
    markerMaterial.dispose();barrierMaterial.dispose();plateMaterial.dispose();placeholderMaterial.dispose();
  }
  return {seek,dispose};
}
