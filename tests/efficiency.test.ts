import {test} from 'node:test';import assert from 'node:assert/strict';
import {removeWorldLevel,reservedEntityIds,operationTargets,entityKey,entryKey,organizeOperations,copyGroups,removeMembers,validateEditor,gameplayWorld,type EditorMetadata} from '../src/editor-organization';
import {diffPreview,mergePreview,missingPreviewProject,terrainChunk,type PreviewRequest} from '../src/preview-delta';
import {PreviewSession} from '../src/renderer/preview-session';
import {optimisticTerrainEdits} from '../src/scene-updates';
import {LatestValidation} from '../src/renderer/latest-validation';
import {LatestPointerFrame} from '../src/renderer/latest-pointer-frame';
import {arrayOperations,arrayOffsets} from '../src/batch-edit';
import {HeldNudge} from '../src/held-nudge';
import {VoxelIndex} from '../src/terrain-edit';
import {rectangularFace,extrudeFace} from '../src/placement-edit';
import {defaultDisplay,visibility,canModify,keyLocked,terrainTouchesLocked,relations,relationsFor} from '../src/renderer/scene-display';
import {validateBindings,defaultBindings} from '../src/input-config';
import {TerrainChunks} from '../src/renderer/terrain-chunks';
import * as T from 'three';
import type {EntityView,LevelView,WorldProject,EditorProject} from '../src/shared';
const entity=(id:number,type='Rock'):EntityView=>({id,type,position:[id,0,0],yaw:0,mesh:'',editable:true,cloneable:true,bytes:0});
const view=():LevelView=>({name:'test',entities:[entity(1),entity(2)],manifest:'',typeCount:1,terrain:[{x:-1,y:0,z:0},{x:20,y:0,z:0}]});
const p:EditorProject={format:'sinking-star-project',version:3,sourceHash:'a'.repeat(64),sourceBuild:'test',template:'mirror_1',name:'test',operations:[]};
test('编辑分组校验单一成员归属、复制重映射、删除可由原快照恢复',()=>{const meta:EditorMetadata={groups:[{id:'a',name:'机关组',members:[entityKey(1),entityKey(2),entryKey('door')]}]};validateEditor(meta);assert.throws(()=>validateEditor({groups:[...meta.groups,{id:'b',name:'重复',members:[entityKey(1)]}]}));const next=organizeOperations(meta,[{kind:'duplicate',id:1,copies:[{id:1,newId:10},{id:2,newId:11}],offset:[1,0,0]},{kind:'delete',id:1}])!;assert.deepEqual(next.groups[1].members,['entity:10','entity:11']);assert.deepEqual(next.groups[0].members,['entity:2','entry:door']);assert.equal(meta.groups[0].members.length,3);assert.deepEqual(copyGroups(meta,new Map([[entryKey('door'),entryKey('copy')]]),'suffix')[0].members,['entry:copy']);assert.equal(removeMembers(meta,new Set([entryKey('door')]))!.groups[0].members.length,2);});
test('编辑元数据不进入游戏数据与构建修订输入',()=>{const w={map:{width:4,editor:{groups:[]}},levels:[{id:'a',project:{...p,editor:{groups:[]}}}]}as unknown as WorldProject;const out=gameplayWorld(w);assert.equal(out.map.editor,undefined);assert.equal(out.levels[0].project.editor,undefined);assert.ok(w.map.editor);});
test('差量只改变涉及实体和地形块，保持未变对象身份',()=>{const old=view(),next=structuredClone(old);next.entities[0].position=[8,0,0];next.terrain!.push({x:21,y:0,z:0});const delta=diffPreview(old,next,{scene:'test',revision:2,baseRevision:1,project:p});assert.equal(delta.entities!.length,1);assert.equal(delta.chunks!.length,1);const merged=mergePreview(old,delta,1);assert.deepEqual(merged,next);assert.equal(merged.entities[1],old.entities[1]);assert.equal(merged.terrain![0],old.terrain![0]);assert.throws(()=>mergePreview(old,delta,0));assert.equal(terrainChunk({x:-1,y:-16,z:-17}),'-1,-1,-2');});
test('预览删除物件、清空地形及移除相机保持正确',()=>{const old=view();old.camera={perScreen:false,screenSize:[16,16],origin:[0,0],margins:[0,0],controls:[],regions:[]};const next={...view(),entities:[],terrain:[],camera:undefined};assert.deepEqual(mergePreview(old,diffPreview(old,next,{scene:'a',revision:2,baseRevision:1,project:p}),1),next);});
test('纯地形或元数据差量保留实体数组，并继续检查修订号',()=>{
  const old=view(),delta={scene:'a',revision:2,baseRevision:1,milliseconds:0};
  const cases=[
    {...delta,fields:{partial:true}},
    {...delta,chunks:[['-1,0,0',[]]]} satisfies import('../src/preview-delta').PreviewDelta,
    {...delta,fields:{overview:true},removed:[],entities:[]},
  ];
  for(const change of cases){
    const merged=mergePreview(old,change,1);
    assert.equal(merged.entities,old.entities);
    assert.notEqual(merged,old);
    assert.throws(()=>mergePreview(old,change,0),/修订/);
  }
  assert.equal(mergePreview(old,delta,1),old);
  assert.equal(mergePreview(null,{...delta,full:old}),old);
});
test('地形缓存命中保留网格，高度、各面颜色、水域遮挡和清理仍正确',()=>{
  const root=new T.Group(),renderer=new TerrainChunks(root),display=defaultDisplay();
  display.mode='current';
  const cell={x:-1,y:-16,z:0,colors:{4:'#ff0000'}},high={...cell,z:2},water={id:30,x:-1,y:-16,z:-.5,width:1,height:1,cells:[1],gridZ:0};
  const level={...view(),terrain:[cell,high],waters:[water]};
  renderer.update(level,display,0,true,false);
  const meshes=root.children.slice() as T.InstancedMesh[];
  assert.equal(meshes.length,2);
  assert.ok(meshes.some(mesh=>mesh.userData.faded));
  assert.ok(meshes.every(mesh=>mesh.geometry.getAttribute('terrainFaceTint4')));
  renderer.update({...level,terrain:[cell,high]},display,0,true,false);
  assert.deepEqual(root.children,meshes);
  const matrix=new T.Matrix4(),point=new T.Vector3();
  meshes[0].getMatrixAt(0,matrix);
  assert.deepEqual(point.setFromMatrixPosition(matrix).toArray(),[-1,-16,-.5]);
  let disposals=0;
  meshes.forEach(mesh=>mesh.geometry.addEventListener('dispose',()=>disposals++));
  renderer.update({...level,terrain:[]},display,0,true,false);
  assert.equal(disposals,2);
  assert.equal(root.children.length,1);
  assert.equal((root.children[0] as T.InstancedMesh).geometry.type,'PlaneGeometry');
  renderer.update({...level,overview:true,waters:[]},display,0,true,false);
  assert.equal((root.children[0] as T.InstancedMesh<T.BoxGeometry>).geometry.parameters.width,4);
  renderer.dispose();
  assert.equal(root.children.length,0);
});
test('预览会话顺序确认、切关重置，不错误套用其他场景差量',async()=>{let calls=0;const session=new PreviewSession({previewUpdate:async r=>{calls++;const v=view();v.name=r.scene;return diffPreview(null,v,r);}});const [a,b]=await Promise.all([session.request('a',{project:p}),session.request('b',{project:p})]);assert.equal(a.name,'a');assert.equal(b.name,'b');assert.equal(calls,2);const bad=new PreviewSession({previewUpdate:async r=>({...diffPreview(null,view(),r),scene:'wrong'})});await assert.rejects(()=>bad.request('a',{project:p}));});
test('连续编辑只发送追加操作，重开、改写历史和后台丢失基线时可重同步',async()=>{
 const add={kind:'clone',id:1,newId:3,position:[3,0,0]} satisfies import('../src/shared').EditOp;
 const placed={...p,operations:[add]},deleted={...placed,operations:[add,{kind:'delete' as const,id:3}]};
 const requests:PreviewRequest[]=[];let missing=false;
 const session=new PreviewSession({previewUpdate:async r=>{
  requests.push(r);
  return missing&&r.append?missingPreviewProject(r):diffPreview(null,view(),r);
 }});
 await session.request('a',{project:p});
 await session.request('a',{project:placed});
 assert.deepEqual(requests[1],{scene:'a',revision:2,baseRevision:1,append:[add]});
 missing=true;
 await session.request('a',{project:deleted});
 assert.deepEqual(requests[2].append,[{kind:'delete',id:3}]);
 assert.equal(requests[3].project,deleted);
 assert.equal(requests[2].revision,requests[3].revision);
 await session.request('a',{project:placed});
 assert.equal(requests[4].project,placed);
 await session.request('b',{project:deleted});
 assert.equal(requests[5].project,deleted);
 assert.equal(requests[5].baseRevision,undefined);
});
test('对象锁定、隔离与高度过滤叠加，地形保留支撑背景',()=>{const d=defaultDisplay(),e=entity(1);d.objects={'entity:1':{locked:true}};assert.equal(canModify(e,d,0),false);assert.equal(visibility(e,d,0),'visible');d.objects['entity:1'].hidden=true;assert.equal(visibility(e,d,0),'hidden');d.objects={};d.isolate=['entity:2'];assert.equal(visibility(e,d,0),'hidden');assert.equal(visibility({...e,type:'Wall_Set'},d,0),'visible');d.objects={'entry:a':{locked:true}};assert.equal(keyLocked(entryKey('a'),d),true);});
test('普通频道保留 64 位精度且排除特殊开关和怪物门',()=>{const a=entity(1,'Switch'),b=entity(2,'Gate'),special=entity(3,'Gate');const prop=(name:string,value:any)=>({field:{name,kind:'integer'}as any,value});a.nativeProperties=[prop('flavor','9007199254740993')];b.nativeProperties=[prop('flavor','9007199254740992')];special.nativeProperties=[prop('flavor','9007199254740993'),prop('is_monster_gate',true)];const graph=relations({...view(),entities:[a,b,special]});assert.equal(graph.channels.length,2);assert.equal(graph.channels[0].members.length,1);assert.notEqual(graph.channels[0].id,graph.channels[1].id);});
test('局部拉伸三种平面、正负法线、孔洞与被遮盖面',()=>{for(const normal of[[0,0,1],[0,0,-1],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0]]as [number,number,number][]){const axis=normal.findIndex(Boolean),axes=[0,1,2].filter(i=>i!==axis);const cells:{x:number;y:number;z:number}[]=[];for(let u=-2;u<=0;u++)for(let v=-2;v<=0;v++){if(u===-1&&v===-1)continue;const at=[0,0,0];at[axes[0]]=u;at[axes[1]]=v;cells.push({x:at[0],y:at[1],z:at[2]+1});}const index=new VoxelIndex(cells),start:[number,number,number]=[0,0,0],end:[number,number,number]=[0,0,0];start[axes[0]]=-2;start[axes[1]]=-2;const face=rectangularFace(index,start,end,normal);assert.equal(face.length,8);assert.equal(extrudeFace(index,face,normal,1).positions.length,8);assert.equal(extrudeFace(index,face,normal,-1).positions.length,8);assert.equal(index.cells.size,8);}});
test('阵列包含原位置计数、负间距、独立副本 ID 及上限',()=>{const spec={counts:[3,2,1]as [number,number,number],spacing:[-2,3,0]as [number,number,number],associations:'independent' as const};assert.equal(arrayOffsets(spec,2).length,5);const ops=arrayOperations([entity(1),entity(2)],[1,2,100],100,spec);assert.equal(new Set(ops.flatMap(o=>o.copies.map(c=>c.newId))).size,10);assert.equal(ops[0].copies[0].newId,101);assert.deepEqual(ops[0].offset,[-2,0,0]);assert.throws(()=>arrayOffsets({...spec,counts:[1002,1,1]},2));assert.throws(()=>arrayOperations([entity(1,'Wall_Set')],[],10,spec));});
test('长按微移合并多个键，方向相反抵消，不重复响应系统 repeat',()=>{const g=new HeldNudge();assert.equal(g.press('ArrowRight','nudgeEast'),true);assert.equal(g.press('ArrowRight','nudgeEast'),false);assert.deepEqual(g.offset,[1,0,0]);g.step();assert.deepEqual(g.offset,[2,0,0]);g.press('ArrowLeft','nudgeWest');g.step();assert.deepEqual(g.offset,[2,0,0]);assert.equal(g.release('ArrowRight'),false);g.step();assert.deepEqual(g.offset,[1,0,0]);assert.equal(g.release('ArrowLeft'),true);});
test('新命令快捷键保留已有自定义冲突配置',()=>{const old:any=defaultBindings();delete old.palette;old.save=['Ctrl+Shift+KeyP'];const b=validateBindings(old);assert.deepEqual(b.save,['Ctrl+Shift+KeyP']);assert.deepEqual(b.palette,[]);});
test('地形仅重建受影响块，锁定与选择不会重建几何',()=>{const root=new T.Group(),chunks=new TerrainChunks(root),v=view(),d=defaultDisplay();chunks.update(v,d,0,true,false);const before=[...root.children];d.objects={'entity:1':{locked:true}};chunks.update(v,d,0,true,false);assert.deepEqual(root.children,before);const changed={...v,terrain:[v.terrain![0],{x:21,y:0,z:0}]};chunks.update(changed,d,0,true,false);assert.ok(root.children.includes(before[0]));assert.ok(!root.children.includes(before[1]));chunks.dispose();assert.equal(root.children.length,0);});

test('微移同时按两个垂直方向不会额外重复第一个方向',()=>{const g=new HeldNudge();g.press('ArrowRight','nudgeEast');g.press('ArrowUp','nudgeNorth');assert.deepEqual(g.offset,[1,1,0]);g.step();assert.deepEqual(g.offset,[2,2,0]);});
test('预览错误阻止保存等待，后续成功修订可恢复',async()=>{let fail=true;const session=new PreviewSession({previewUpdate:async r=>{if(fail)throw Error('原生预览失败');return diffPreview(null,view(),r);}});await assert.rejects(()=>session.request('a',{project:p}));await assert.rejects(()=>session.flush());fail=false;await session.request('a',{project:p});await session.flush();});
test('连续复制分组不会使稳定标识或名称无限增长',()=>{let meta:EditorMetadata={groups:[{id:'long'.repeat(50),name:'长'.repeat(100),members:[entityKey(1)]}]};for(let n=0;n<20;n++){meta={groups:copyGroups(meta,new Map([[entityKey(1),entityKey(1)]]),'new_'+n)};validateEditor(meta);}assert.ok(meta.groups[0].id.length<50);});

test('批量操作的锁定检查包含全部源成员',()=>{assert.deepEqual(operationTargets({kind:'control',id:1,ids:[1,2]}),[1,2]);assert.deepEqual(operationTargets({kind:'duplicate',id:1,copies:[{id:1,newId:3},{id:2,newId:4}],offset:[0,0,0]}),[1,2]);});
test('当前频道扩展到其他成员引用，但控制身份不是失效对象引用',()=>{const a=entity(1,'Switch'),b=entity(2,'Gate'),target=entity(3);a.nativeProperties=[{field:{name:'flavor',kind:'integer'}as any,value:42}];b.nativeProperties=[...a.nativeProperties,{field:{name:'target_id',kind:'reference'}as any,value:3}];const actor=entity(4,'Guy');actor.nativeProperties=[{field:{name:'turn_order_id',kind:'reference'}as any,value:9999}];const level={...view(),entities:[a,b,target,actor]};assert.equal(relationsFor(level,[1],'selected').references.length,0);assert.equal(relationsFor(level,[1],'channel').references.length,1);assert.equal(relations(level).references.length,1);});

test('地形擦除与拉伸也检查物件级锁定，使用脚下体素坐标',()=>{const level={...view(),entities:[entity(1,'Wall_Set')],terrain:[{id:1,x:-2,y:3,z:5}]},d=defaultDisplay();d.objects={'entity:1':{locked:true}};assert.ok(terrainTouchesLocked(level,d,[{x:-2,y:3,z:4}]));assert.equal(terrainTouchesLocked(level,d,[{x:-2,y:3,z:5}]),false);});

test('删除关卡同步清理关联入口分组，原快照完整保留；连续复制保留所有在途 ID',()=>{const w={map:{entries:[{id:'a',levelId:'one'},{id:'b',levelId:'two'}],editor:{groups:[{id:'g',name:'地图入口',members:[entryKey('a'),entryKey('b')]}]}},levels:[{id:'one'},{id:'two'}]}as WorldProject,before=structuredClone(w);assert.equal(removeWorldLevel(w,'one'),1);assert.deepEqual(w.map.editor!.groups[0].members,['entry:b']);assert.equal(before.map.entries.length,2);const reserved=reservedEntityIds([{kind:'duplicate',id:1,copies:[{id:1,newId:10}],offset:[0,0,0]},{kind:'prefab',id:20,template:'mirror_1',sourceId:1,position:[0,0,0],assembly:true}],[3]);assert.ok(reserved.has(10)&&reserved.has(21)&&reserved.has(276)&&reserved.has(3));});

test('自动校验只替换等待项，失败、清理和下一个检查仍可处理',async()=>{
 let release!:()=>void;
 const blocked=new Promise<void>(resolve=>{release=resolve;});
 const calls:string[]=[];
 const q=new LatestValidation<string>();
 const first=q.submit(async()=>{calls.push('first');await blocked;return 'first';});
 const obsolete=q.submit(async()=>{calls.push('obsolete');return 'obsolete';});
 const last=q.submit(async()=>{calls.push('last');return 'last';});
 assert.equal(await obsolete,undefined);
 assert.deepEqual(calls,['first']);
 release();
 assert.deepEqual(await Promise.all([first,last]),['first','last']);
 assert.deepEqual(calls,['first','last']);
 const failure=q.submit(async()=>{throw Error('validation');});
 const removed=q.submit(async()=>{throw Error('cleared');});
 q.clear();
 await assert.rejects(failure,/validation/);
 assert.equal(await removed,undefined);
 assert.equal(await q.submit(async()=>'next'),'next');
});

test('空闲指针每帧只命中最后一个位置，离开后丢弃等待中位置',()=>{
 let id=0;
 const scheduled=new Map<number,FrameRequestCallback>(),hits:number[]=[];
 const hover=new LatestPointerFrame<number>(value=>hits.push(value),cb=>{scheduled.set(id,cb);return id++;},key=>scheduled.delete(key));
 const tick=()=>{const callbacks=[...scheduled.values()];scheduled.clear();callbacks.forEach(cb=>cb(0));};
 hover.push(0);hover.push(1);hover.push(2);
 assert.equal(scheduled.size,1);
 tick();
 hover.push(3);hover.cancel();tick();
 hover.push(4);tick();
 assert.deepEqual(hits,[2,4]);
});

test('视野合并保留在途、编辑以及 flush 的顺序，修订连续',async()=>{
 let release!:()=>void;
 const blocked=new Promise<void>(resolve=>{release=resolve;});
 const calls:{name:string;revision:number;base?:number}[]=[];
 const send=(name:string)=>async(r:PreviewRequest)=>{
   calls.push({name,revision:r.revision,base:r.baseRevision});
   if(name==='running')await blocked;
   return diffPreview(null,{...view(),name},r);
 };
 const session=new PreviewSession({previewUpdate:send('edit')});
 const payload={world:{} as WorldProject};
 const running=session.requestViewport('world',payload,send('running'));
 await Promise.resolve();
 const skipped=session.requestViewport('world',payload,send('obsolete'));
 const beforeEdit=session.requestViewport('world',payload,send('before-edit'));
 const edit=session.request('world',payload);
 const beforeFlush=session.requestViewport('world',payload,send('before-flush'));
 const flush=session.flush();
 const afterFlush=session.requestViewport('world',payload,send('after-flush'));
 release();
 await flush;
 assert.equal((await running)?.name,'running');
 assert.equal(await skipped,undefined);
 assert.equal((await beforeEdit)?.name,'before-edit');
 assert.equal((await edit).name,'edit');
 assert.equal((await beforeFlush)?.name,'before-flush');
 assert.equal((await afterFlush)?.name,'after-flush');
 assert.deepEqual(calls,[
   {name:'running',revision:1,base:undefined},{name:'before-edit',revision:2,base:1},
   {name:'edit',revision:3,base:2},{name:'before-flush',revision:4,base:3},{name:'after-flush',revision:5,base:4},
 ]);
 const previousSnapshot=session.requestViewport('world',payload,send('previous-snapshot'));
 const newSnapshot=session.requestViewport('world',{world:{} as WorldProject},send('new-snapshot'));
 assert.equal((await previousSnapshot)?.name,'previous-snapshot');
 assert.equal((await newSnapshot)?.name,'new-snapshot');
});

test('连续地形视图只提交最新等待快照，保留全部追加操作和显式请求',async()=>{
 let release!:()=>void;
 const blocked=new Promise<void>(resolve=>{release=resolve;});
 const requests:PreviewRequest[]=[];
 const session=new PreviewSession({previewUpdate:async request=>{
   requests.push(request);
   if(request.revision===1)await blocked;
   return diffPreview(null,view(),request);
 }});
 const first=session.request('terrain',{project:p});
 await Promise.resolve();
 const add={kind:'terrain' as const,id:0,cells:[{x:0,y:0,z:-1,solid:true}]};
 const erase={kind:'terrain' as const,id:0,cells:[{x:0,y:0,z:-1,solid:false}]};
 const laid={...p,operations:[add]},cleared={...p,operations:[add,erase]};
 const pending=session.requestLatestProject('terrain',laid);
 const latest=session.requestLatestProject('terrain',cleared);
 const explicit=session.request('terrain',{project:laid});
 const final=session.requestLatestProject('terrain',cleared);
 release();
 await session.flush();
 assert.equal(await pending,undefined);
 assert.ok(await first);
 assert.ok(await latest);
 assert.ok(await explicit);
 assert.ok(await final);
 assert.deepEqual(requests.map(r=>[r.revision,r.baseRevision,r.append??r.project?.operations]),[
   [1,undefined,[]],[2,1,[add,erase]],[3,2,[add]],[4,3,[erase]],
 ]);
});

test('单格地形立即预览按顶部坐标映射，只动触及的格子，保留原生编号和基线',()=>{
 const old=view(),initial=old.terrain!.slice();
 const existing={x:-1,y:0,z:-1};
 const fresh={x:1,y:0,z:2};
 const terrain=(cells:import('../src/shared').TerrainOp['cells'])=>({kind:'terrain' as const,id:0,cells});
 const added=optimisticTerrainEdits(old,[terrain([{...fresh,solid:true}])])!;
 assert.equal(added.entities,old.entities);
 assert.equal(added.terrain![0],initial[0]);
 assert.deepEqual(added.terrain!.at(-1),{x:1,y:0,z:3,paintable:true});
 const removed=optimisticTerrainEdits(old,[terrain([{...existing,solid:false},{...fresh,solid:true}]),terrain([{...fresh,solid:false}])])!;
 assert.deepEqual(removed.terrain,[initial[1]]);
 assert.deepEqual(old.terrain,initial);
 assert.equal(optimisticTerrainEdits(old,[terrain([{...existing,solid:true}])]),old);
});
