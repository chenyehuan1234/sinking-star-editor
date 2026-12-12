import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Box3,Ray,Vector3,OrthographicCamera,PerspectiveCamera,Raycaster,Vector2} from 'three';
import {createBlank} from '../src/core/blank';
import {newWorld} from '../src/core/world';
import {withSceneEditor} from '../src/editor-organization';
import type {PreviewRequest} from '../src/preview-delta';
import {PreviewSession} from '../src/renderer/preview-session';
import type {EditOp,LevelView,Vec3} from '../src/shared';
import {VoxelIndex,terrainSurfaceFrame} from '../src/terrain-edit';

const ray=(origin:Vec3,direction:Vec3)=>new Ray(new Vector3(...origin),new Vector3(...direction).normalize());

test('穿过格点时只选进入内部的格子，正反向、三轴和贴边射线一致',()=>{
  const along=ray([0,0,.5],[1,1,0]);
  const missed=[{x:0,y:2,z:1},{x:1,y:0,z:1}];
  assert.equal(new VoxelIndex(missed).hit(along),null);
  const board=new VoxelIndex([...missed,{x:2,y:2,z:1}]);
  assert.deepEqual(board.hit(along)?.cell,[2,2,0]);
  assert.deepEqual(board.hit(ray([0,0,.5],[1,1-1e-7,0]))?.cell,[1,0,0]);
  const diagonal=new VoxelIndex([{x:0,y:0,z:1},{x:1,y:1,z:3},{x:2,y:0,z:1}]);
  assert.deepEqual(diagonal.hit(ray([2,2,2.5],[-1,-1,-1]))?.cell,[0,0,0]);
  assert.equal(diagonal.hit(ray([.5,0,5],[0,0,-1])),null);
  assert.deepEqual(diagonal.hit(ray([-.5,0,5],[0,0,-1]))?.cell,[0,0,0]);
  assert.equal(diagonal.hit(ray([0,0,0],[0,0,0])),null);
});

test('跨过两万格以上仍能选到远端地形，相机在实体内部也能给出放置面',()=>{
  const board=new VoxelIndex([{x:-9998,y:4998,z:1},{x:9998,y:4998,z:1},{x:-9998,y:-9999,z:1}]);
  assert.deepEqual(board.hit(ray([-9998,-9998,.5],[19996,14996,0]))?.cell,[9998,4998,0]);
  const inside=new VoxelIndex([{x:0,y:0,z:1}]);
  const frame=terrainSurfaceFrame(inside,ray([0,.49,.5],[1,0,0]));
  assert.deepEqual(frame,{plane:'YZ',normal:[-1,0,0],start:[-1,0,0],empty:false});
  assert.deepEqual(inside.hit(ray([.5,0,.5],[-1,0,0]))?.normal,[1,0,0]);
  assert.equal(inside.hit(ray([.5,0,.5],[1,0,0])),null);
});

test('透视和正交相机各 600 条射线，与逐格 Three.js 包围盒求交对照',()=>{
  let seed=812;
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32);
  const cells=[];
  for(let x=-3;x<=3;x++)for(let y=-3;y<=3;y++)for(let z=-2;z<=2;z++){
    if(random()<.24)cells.push({x,y,z});
  }
  const index=new VoxelIndex(cells),caster=new Raycaster();
  const boxes=cells.map(({x,y,z})=>({cell:[x,y,z-1],box:new Box3(new Vector3(x-.5,y-.5,z-1),new Vector3(x+.5,y+.5,z))}));
  for(const camera of [new PerspectiveCamera(46,1,.1,200),new OrthographicCamera(-5,5,5,-5,.1,200)]){
    let hits=0;
    for(let i=0;i<600;i++){
      camera.position.setFromSphericalCoords(12,random()*Math.PI,random()*Math.PI*2);
      camera.lookAt(0,0,0);
      camera.updateMatrixWorld();
      caster.setFromCamera(new Vector2(random()*2-1,random()*2-1),camera);
      const r=caster.ray;
      let distance=Infinity,expected:number[]|undefined;
      for(const {cell,box} of boxes){
        const point=r.intersectBox(box,new Vector3());
        if(!point)continue;
        const d=point.distanceTo(r.origin);
        if(d<distance){distance=d;expected=cell;}
      }
      const result=index.hit(r);
      assert.deepEqual(result?.cell,expected);
      if(result){
        assert.ok(Math.abs(result.point.distanceTo(r.origin)-distance)<1e-9);
        assert.equal(result.normal.reduce((sum,n)=>sum+Math.abs(n),0),1);
        hits++;
      }
    }
    assert.ok(hits>100);
  }
});

test('编辑分组保留撤销快照、地图与其他关卡，下一次放置只传一个新增操作',async()=>{
  const before=newWorld('a'.repeat(64),'test');
  before.levels=Array.from({length:10},(_,i)=>({
    id:'level'+i,title:'第'+i+'关',project:{...createBlank(before.sourceHash,'test'),editor:{groups:[]},
      operations:Array.from({length:100},(_,index)=>({kind:'delete' as const,id:index+1}))}
  }));
  const requests:PreviewRequest[]=[];
  const session=new PreviewSession({previewUpdate:async request=>{
    requests.push(request);
    return {scene:request.scene,revision:request.revision,full:{entities:[],terrain:[]} as unknown as LevelView,milliseconds:0};
  }});
  const original=before.levels[0].project;
  await session.request('level0',{project:original});
  const grouped=withSceneEditor(before,'level0',{groups:[{id:'g',name:'分组',members:['entity:101']}]});
  assert.deepEqual(original.editor?.groups,[]);
  assert.equal(grouped.levels[0].project.editor?.groups[0].name,'分组');
  assert.equal(grouped.levels[0].project.operations,original.operations);
  assert.equal(grouped.levels[9],before.levels[9]);
  assert.equal(grouped.map,before.map);
  const project=grouped.levels[0].project;
  const op:EditOp={kind:'terrain',id:101,cells:[{x:1,y:2,z:3,solid:true}]};
  await session.request('level0',{project:{...project,operations:[...project.operations,op]}});
  assert.deepEqual(requests[1].append,[op]);
  assert.equal(requests[1].project,undefined);
  const worldChange=withSceneEditor(grouped,'world',{groups:[]});
  assert.notEqual(worldChange.map,grouped.map);
  assert.equal(worldChange.map.tiles,grouped.map.tiles);
  assert.equal(worldChange.levels,grouped.levels);
  assert.equal(withSceneEditor(before,'missing',{groups:[]}),before);
});
