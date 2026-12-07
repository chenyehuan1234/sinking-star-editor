import {test} from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';import {defaultDisplay,defaultSceneryVisibility,restoreSceneDisplay,helperScenery,categoryOf,visibility,canModify,decorationDisplay,objectLocked,keyLocked} from '../src/renderer/scene-display';import {TerrainChunks} from '../src/renderer/terrain-chunks';import {selectableObject} from '../src/editor-math';import {entityLabel} from '../src/renderer/entity-label';import {entityKey} from '../src/editor-organization';import type {EntityView} from '../src/shared';
const entity=(type:string,mesh:string,materials:string[]=[]):EntityView=>({id:1,type,mesh,materials,position:[0,0,0],editable:false} as EntityView);
test('装饰三类默认关闭，升级旧显示设置不恢复误开启，同时保留高度与锁定',()=>{const d=defaultDisplay();for(const key of ['decoration','background','helpers']as const)assert.equal(d.categories[key].visible,false);const old=structuredClone(d);old.mode='range';old.min=-4;old.max=3;old.categories.decoration.visible=old.categories.background.visible=old.categories.helpers.visible=true;const restored=restoreSceneDisplay(old,defaultSceneryVisibility());assert.equal(restored.mode,'range');assert.equal(restored.min,-4);assert.equal(restored.categories.background.locked,true);for(const key of ['decoration','background','helpers']as const)assert.equal(restored.categories[key].visible,false);});
test('原生阴影、无后缀editorUI、cloud2和相机标记属于辅助，不按白色误伤玩法对象',()=>{for(const e of [entity('Translucent_Shadow','editorUI'),entity('Shadow_Decal',''),entity('Inanimate','editorUI'),entity('Inanimate','GamePlay_Objects_Sphere_A',['cloud2~annoying_orange_v3']),entity('Marker','GAME_EX_CamControl_A')]){assert.equal(helperScenery(e),true,e.type+' '+e.mesh);assert.equal(categoryOf(e),e.materials?.some(m=>m.startsWith('cloud'))?'effects':'helpers');}assert.equal(helperScenery(entity('Promesst_Light','GAME_Light_A')),false);assert.equal(categoryOf(entity('Rock','GamePlay_Objects_Sphere_A')),'mechanism');});
test('关闭装饰不隐藏基础地形，原生材质偏好仍保留地面参考',()=>{const root=new T.Group(),chunks=new TerrainChunks(root);chunks.update({name:'x',entities:[],typeCount:1,manifest:'',terrain:[{x:0,y:0,z:0}]},defaultDisplay(),0,false,false);assert.equal(root.children.length,1);assert.equal(root.children[0].visible,true);assert.equal(((root.children[0] as T.Mesh).material as T.MeshStandardMaterial).wireframe,false);chunks.dispose();});

test('原生外观只替换附近的原版体素，生成体素和无模型区域保持完整',()=>{
 const root=new T.Group(),chunks=new TerrainChunks(root);
 const terrain=[{x:0,y:0,z:0},{x:1,y:0,z:0,paintable:true},{x:3,y:0,z:0}];
 const level={name:'mixed',entities:[],typeCount:1,manifest:'',terrain};
 const art=new T.Box3(new T.Vector3(-.5,-.5,-1),new T.Vector3(1.5,.5,0));
 chunks.update(level,defaultDisplay(),0,false,false,[art]);
 const solid=root.children[0] as T.InstancedMesh;
 const matrix=new T.Matrix4();
 assert.equal(solid.count,2);
 assert.deepEqual([0,1].map(i=>{solid.getMatrixAt(i,matrix);return matrix.elements[12];}),[1,3]);
 chunks.update(level,defaultDisplay(),0,false,false,[]);
 assert.equal((root.children[0] as T.InstancedMesh).count,3);
 chunks.dispose();
});

test('材质贴面随体素顶高分层，切走后过期贴图不会恢复',async()=>{
 const root=new T.Group();
 const native=new T.MeshStandardMaterial({map:new T.Texture()});
 let resolveMaterial!:(value:T.MeshStandardMaterial)=>void;
 const request=new Promise<T.MeshStandardMaterial>(resolve=>{resolveMaterial=resolve;});
 const chunks=new TerrainChunks(root,{material:()=>request});
 const terrain=[{x:0,y:0,z:0,paintable:true,materials:{1:'Brick_A' as const}}];
 const level={name:'material',entities:[],typeCount:1,manifest:'',terrain};
 const display={...defaultDisplay(),mode:'current' as const,upper:'hide' as const};
 chunks.update(level,display,0,true,false);
 assert.equal(root.children.length,2);
 const surface=root.children[1] as T.InstancedMesh;
 assert.equal(surface.visible,false);
 chunks.update(level,display,1,true,false);
 resolveMaterial(native);
 await request;
 assert.equal(root.children.length,0);
 assert.equal(surface.visible,false);
 chunks.update(level,display,0,true,false);
 await request;
 const reloaded=root.children[1] as T.InstancedMesh<T.PlaneGeometry,T.MeshStandardMaterial>;
 assert.equal(reloaded.visible,true);
 assert.equal(reloaded.material.map,native.map);
 assert.ok(reloaded.material.userData.terrainGrid);
 chunks.dispose();
 native.map?.dispose();
 native.dispose();
});

test('原生水域即使带编辑图标也按玩法水域分类，无需解锁背景',()=>{const e={...entity('Ocean_Map','editorUI'),editable:true};assert.equal(categoryOf(e),'water');assert.equal(helperScenery(e),false);assert.equal(selectableObject(e,false),true);assert.equal(categoryOf(entity('Wall_Set','editorUI_wall_set')),'terrain');});
test('未命名场景模型显示原生资源身份，用户名称优先且不修改实体',()=>{const e=entity('Inanimate','ISLE_Grassy_Firm_B'),before=JSON.stringify(e);assert.match(entityLabel(e,'装饰'),/^岛屿模型 · Grassy Firm B/);assert.equal(JSON.stringify(e),before);const named={...e,nativeProperties:[{field:{name:'entity_name'}as any,value:'我的岛屿'}]};assert.equal(entityLabel(named,'装饰'),'我的岛屿');assert.equal(entityLabel(entity('Gate','gate'),'门闸'),'门闸');});

test('光照预览可单独选中点光源，仍遵循单件锁定、隐藏和高度筛选',()=>{
 const display=defaultDisplay(),point={...entity('Point_Light','editorUI_point_light'),position:[2,3,4] as [number,number,number]};
 assert.equal(visibility(point,display,0),'hidden');
 assert.equal(canModify(point,display,0),false);
 assert.equal(canModify(point,display,0,true),true);
 assert.equal(visibility(entity('Particle_Source',''),display,0,true),'hidden');
 assert.equal(visibility(entity('Sun',''),display,0,true),'hidden');
 assert.equal(canModify(point,{...display,mode:'current'},0,true),false);
 display.objects={[entityKey(point.id)]:{locked:true}};
 assert.equal(visibility(point,display,0,true),'visible');
 assert.equal(canModify(point,display,0,true),false);
 display.objects[entityKey(point.id)]={hidden:true};
 assert.equal(visibility(point,display,0,true),'hidden');
});

test('装饰模式解锁布景，保留单件锁定及原有类别偏好',()=>{
 const base=defaultDisplay();
 const decor={...entity('Inanimate','ARCH_Wood_Door'),id:900*0x100000+1,editable:true};
 const original={...entity('Statue','STAT_Example'),id:2,editable:true};
 const locked={...entity('Decal','Decor'),id:3,editable:true};
 base.objects={[entityKey(locked.id)]:{locked:true}};
 const mode=decorationDisplay(base);
 assert.equal(canModify(decor,mode,0),true);
 assert.equal(canModify(original,mode,0),true);
 assert.equal(canModify(locked,mode,0),false);
 for(const type of ['Guy','Gate','Rock','Tree','Wall_Set','Ocean_Map','Camera_Control','Point_Light']){
  assert.equal(objectLocked(entity(type,''),mode,true),true,type);
 }
 assert.equal(keyLocked('entry:next',mode),true);
 assert.equal(base.categories.terrain.locked,false);
 assert.equal(base.categories.background.visible,false);
 assert.equal(base.categories.background.locked,true);
});
