import{test}from'node:test';import assert from'node:assert/strict';import{waterWet,waterDirection,waterValue,rotatedWaterValue,waterLine,waterRectangle,waterEditCells,waterTilePlan,WaterOcclusion}from'../src/water-edit';import{validateWaterOp}from'../src/core/water';import type{Vec3,WaterView,WaterPaintOp}from'../src/shared';
import {InstancedMesh,Matrix4,Vector3} from 'three';
import {buildPreviewScene} from '../src/renderer/scene-preview';
import type {ViewAssets} from '../src/renderer/native-assets';
test('native water values encode four directions without altering unrelated native bits',()=>{for(let d=0;d<=4;d++){const value=1+d*4;assert.equal(waterDirection(value),d);assert.equal(waterWet(value),true);assert.equal(waterValue(1,'flow',d as 0|1|2|3|4),value);}assert.equal(waterValue(0,'flow',2),0);assert.equal(waterValue(0b11100011,'flow',2),0b11101011);assert.equal(waterValue(0b11101011,'still',1),0b11100011);assert.equal(waterValue(17,'water',1),17);assert.equal(waterValue(0,'water',1),1);assert.equal(waterValue(17,'hole',1),0);});
test('rotating water rotates every cardinal flow and preserves vertical or unknown directions',()=>{assert.deepEqual([5,9,13,17].map(v=>rotatedWaterValue(v,90)),[9,13,17,5]);assert.equal(rotatedWaterValue(7,-90),19);assert.equal(rotatedWaterValue(0,90),0);assert.equal(rotatedWaterValue(1,180),1);assert.equal(rotatedWaterValue(21,90),21);assert.equal(rotatedWaterValue(255,90),255);});
test('water strokes and reverse rectangles cover negative coordinates and enforce the gesture cap',()=>{const points=waterLine([-4,3],[8,-2]);assert.deepEqual(points[0],[-4,3]);assert.deepEqual(points.at(-1),[8,-2]);for(let i=1;i<points.length;i++)assert.ok(Math.max(...points[i].map((n,a)=>Math.abs(n-points[i-1][a])))<=1);assert.equal(waterRectangle([3,2],[-2,-3]).length,36);assert.equal(waterRectangle([0,0],[63,63]).length,4096);assert.throws(()=>waterRectangle([0,0],[64,64]),/4096/);assert.throws(()=>waterLine([0,0],[5000,0]),/4096/);});
test('water preview filtering is the same change set used for commit, without filling holes accidentally',()=>{const w:WaterView={id:1,x:-2,y:3,z:0,width:2,height:2,cells:[1,0,5,1]};assert.deepEqual(waterEditCells(w,[[-2,3],[-2,3],[-1,3],[-2,4],[9,9]],'flow',1),[[-2,3]]);assert.deepEqual(waterEditCells(w,[[-1,3]],'water',1),[[-1,3]]);assert.deepEqual(waterEditCells(w,[[-2,4],[-2,3]],'still',1),[[-2,4]]);});
test('water operation validation refuses bad direction, IDs, coordinates and oversized edits',()=>{const op:WaterPaintOp={kind:'water',id:12,mode:'flow',direction:1,cells:[[0,0]]};validateWaterOp(op);validateWaterOp({kind:'waterCreate',id:12,position:[0,0,0],width:65,height:65});for(const value of [{...op,id:0},{...op,direction:5},{...op,direction:0},{...op,cells:[[.5,0]]},{...op,cells:Array.from({length:4097},()=>[0,0])},{kind:'waterResize',id:12,position:[0,0,0],width:65,height:65},{kind:'waterCreate',id:12,position:[0,0,0],width:1001,height:1000}])assert.throws(()=>validateWaterOp(value as WaterPaintOp));});

test('terrain covers water visually without treating an elevated bridge as a hole',()=>{const cover=new WaterOcclusion(),terrain=[{x:0,y:0,z:0},{x:1,y:0,z:3},{x:2,y:0,z:-2}];assert.equal(cover.update(terrain),true);assert.equal(cover.update(terrain),false);assert.equal(cover.covers(0,0,-.1),true);assert.equal(cover.covers(0,0,0),true);assert.equal(cover.covers(0,0,.9),false);assert.equal(cover.covers(1,0,-.1),false);assert.equal(cover.covers(2,0,-2.1),true);assert.equal(cover.update([]),true);assert.equal(cover.covers(0,0,-.1),false);});

test('water tile placement fills only editable dry cells and keeps existing currents and other floors',()=>{
 const water:WaterView={id:1,x:0,y:0,z:-.1,gridZ:0,width:2,height:2,cells:[13,0,0,1]};
 const locked:WaterView={...water,id:2,x:2,width:1,cells:[0,0]};
 const lower:WaterView={...water,id:3,gridZ:-1,z:-1.1,x:3,width:1,cells:[1,1]};
 const positions=waterRectangle([3,1],[0,0]).map(([x,y]):Vec3=>[x,y,0]);
 assert.deepEqual(waterTilePlan(positions,[water,locked,lower],id=>id!==2),{
   operations:[{kind:'water',id:1,mode:'water',direction:0,cells:[[1,0],[0,1]]}],
   regions:[{kind:'waterCreate',position:[3,0,0],width:1,height:2}],
 });
 assert.deepEqual(water.cells,[13,0,0,1]);
});

test('3D previews keep water holes and terrain occlusion, with an arrow facing each current',async()=>{
 const preview=await buildPreviewScene({
  name:'water',entities:[],typeCount:0,manifest:'',
  terrain:[{x:5,y:0,z:0},{x:0,y:0,z:3}],
  waters:[{id:1,x:0,y:0,z:-.1,width:6,height:1,cells:[5,0,9,13,17,1]}],
 },{} as ViewAssets,()=>true);
 try{
  const surface=preview.root.children.find((child):child is InstancedMesh=>child instanceof InstancedMesh&&child.geometry.type==='PlaneGeometry');
  const arrows=preview.root.children.find((child):child is InstancedMesh=>child instanceof InstancedMesh&&child.renderOrder===6);
  assert.equal(surface?.count,4);
  assert.equal(arrows?.count,4);
  const matrix=new Matrix4();
  const values=Array.from({length:4},(_,i)=>{
   surface!.getMatrixAt(i,matrix);
   const x=new Vector3().setFromMatrixPosition(matrix).x;
   arrows!.getMatrixAt(i,matrix);
   const direction=new Vector3(0,1,0).transformDirection(matrix);
   return [x,Math.round(direction.x)||0,Math.round(direction.y)||0];
  });
  assert.deepEqual(values,[[0,1,0],[2,0,1],[3,-1,0],[4,0,-1]]);
 }finally{preview.dispose();}
});
