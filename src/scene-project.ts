import type {CameraConfig,EditOp,EditorProject,WorldProject} from './shared';
import type {CameraPlan,EditorMetadata} from './editor-organization';

export function mapProject(world:WorldProject):EditorProject{
 return {
  format:'sinking-star-project',version:3,sourceHash:world.sourceHash,sourceBuild:world.sourceBuild,sourceEvidence:world.sourceEvidence,
  template:world.native?'overworld':'mirror_1',name:'overworld',operations:world.map.objects??[],
  camera:world.native?world.native.camera:world.map.camera,topology:world.native?.topology
 };
}

export function sceneProject(world:WorldProject,scene:string){
 return scene==='world'?mapProject(world):world.levels.find(level=>level.id===scene)?.project;
}

// A queued edit can outlive the target level. Never redirect it to a different scene.
function updateLevel(world:WorldProject,scene:string,change:(project:EditorProject)=>EditorProject){
 const index=world.levels.findIndex(level=>level.id===scene);
 if(index<0)return world;
 const levels=world.levels.slice(),level=levels[index];
 levels[index]={...level,project:change(level.project)};
 return {...world,levels};
}

export function withSceneParameters(world:WorldProject,scene:string,ops:EditOp[]){
 if(scene==='world')return {...world,map:{...world.map,objects:[...(world.map.objects??[]),...ops]}};
 return updateLevel(world,scene,p=>({...p,operations:[...p.operations,...ops]}));
}

function planned(editor:EditorMetadata|undefined,plan:CameraPlan|undefined){
 const next:EditorMetadata={groups:[],...editor};
 if(plan)next.cameraPlan=plan;
 else delete next.cameraPlan;
 return next;
}

export function withScenePlan(world:WorldProject,scene:string,plan:CameraPlan|undefined){
 if(scene==='world')return {...world,map:{...world.map,editor:planned(world.map.editor,plan)}};
 return updateLevel(world,scene,p=>({...p,editor:planned(p.editor,plan)}));
}

export function withSceneCamera(world:WorldProject,scene:string,camera:CameraConfig,plan?:CameraPlan){
 if(scene!=='world')return updateLevel(world,scene,p=>plan
   ?{...p,camera,editor:planned(p.editor,plan)}
   :{...p,camera});
 const map=plan?{...world.map,editor:planned(world.map.editor,plan)}:world.map;
 // Native cameras live in the native document, while the layout is editor metadata.
 return world.native?{...world,map,native:{...world.native,camera}}:{...world,map:{...map,camera}};
}

export function withLinkedCamera(world:WorldProject,scene:string,project:EditorProject){
 if(scene!=='world')return updateLevel(world,scene,()=>project);
 const map={...world.map,objects:project.operations};
 return world.native?{...world,map,native:{...world.native,camera:project.camera}}:{...world,map:{...map,camera:project.camera}};
}
