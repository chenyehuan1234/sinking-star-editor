import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBlank} from '../src/core/blank';
import {newWorld} from '../src/core/world';
import {sceneProject,withLinkedCamera,withSceneCamera,withSceneParameters,withScenePlan} from '../src/scene-project';
import type {CameraConfig,EditOp,EditorProject,WorldProject} from '../src/shared';
import type {CameraPlan} from '../src/editor-organization';
import {ValidationSnapshots} from '../src/main/validation-snapshots';
import {ValidationSession} from '../src/renderer/validation-session';
import {applyValidationChanges,validationRequest,type ValidationRequest} from '../src/validation-delta';

const camera:CameraConfig={mode:'screens',screenSize:[8,6],origin:[-3,1]};
const plan:CameraPlan={columns:4,rows:2,start:[-2,0]};
const op:EditOp={kind:'properties',id:1,values:{flavor:3}};
function fixture(){
  const w=newWorld('a'.repeat(64),'test');
  w.levels=['a','b','c'].map(id=>({id,title:id,project:createBlank(w.sourceHash,w.sourceBuild)}));
  w.map.voxels=[[1,2,3]];
  return w;
}

test('小关属性、分屏和镜头编辑只替换目标路径，保留分组与撤销历史',()=>{
  const w=fixture();
  w.levels[1].project.editor={groups:[{id:'g',name:'test',members:['entity:1']}]};
  const saved=structuredClone(w);
  const a=withSceneParameters(w,'b',[op]),b=withSceneCamera(a,'b',camera,plan);
  const c=withScenePlan(b,'b',undefined);
  for(const next of [a,b,c]){
    assert.equal(next.map,w.map);
    assert.equal(next.levels[0],w.levels[0]);
    assert.equal(next.levels[2],w.levels[2]);
    assert.equal(next.levels[1].project.operations,a.levels[1].project.operations);
    assert.deepEqual(next.levels[1].project.operations,[...saved.levels[1].project.operations,op]);
  }
  assert.deepEqual(w,saved);
  assert.equal(a.levels[1].project.camera,w.levels[1].project.camera);
  assert.equal(b.levels[1].project.editor?.cameraPlan,plan);
  assert.deepEqual(c.levels[1].project.editor,saved.levels[1].project.editor);
  assert.equal(c.levels[1].project.camera,camera);
  assert.equal(withSceneParameters(c,'gone',[op]),c);
  assert.equal(withSceneCamera(c,'gone',camera),c);
  assert.equal(withScenePlan(c,'gone',plan),c);
});

test('普通和原版大地图沿用各自的相机位置，卷轴操作和镜头可整体撤销',()=>{
  for(const native of [false,true]){
    const w=fixture();
    if(native)w.native={base:'overworld',sourceVersion:5,assignments:[]};
    const saved=structuredClone(w);
    const a=withSceneParameters(w,'world',[op]);
    const b=withSceneCamera(a,'world',camera,plan);
    const linked:EditorProject={...sceneProject(b,'world')!,camera:{mode:'single'},operations:[op,op]};
    const c=withLinkedCamera(b,'world',linked);
    assert.equal(b.map.editor?.cameraPlan,plan);
    assert.equal(b.map.camera,native?undefined:camera);
    assert.equal(b.native?.camera,native?camera:undefined);
    assert.equal(c.map.editor,b.map.editor);
    assert.equal(c.levels,w.levels);
    assert.equal(c.map.tiles,w.map.tiles);
    assert.equal(sceneProject(c,'world')?.camera,linked.camera);
    assert.deepEqual(c.map.objects,[op,op]);
    assert.deepEqual(b.map.objects,[op]);
    assert.deepEqual(w,saved);
  }
});

test('增量传输逐帧等价于全量，包含多关累计修改、标题、地形、镜头、撤销和目录重排',()=>{
  const w=fixture();
  const a=withSceneParameters(w,'a',[op]);
  const b=withSceneParameters(withSceneCamera(withSceneParameters(a,'a',[op,op]),'b',camera,plan),'c',[op]);
  const c=withSceneParameters({...b,name:'renamed'},'world',[op]);
  const d=withScenePlan(c,'world',plan);
  const appended=withSceneParameters(d,'world',[op,op]);
  const e={...appended,map:{...appended.map,voxels:[],tiles:d.map.tiles.slice().reverse()}};
  let previous=w;
  for(const next of [a,b,c,d,appended,e,w,e,structuredClone(e)]){
    const req=structuredClone(validationRequest(previous,next,'ok',false));
    assert.ok(!('world' in req));
    if(previous===a){
      assert.equal(req.levels.length,3);
      assert.equal(req.levels[0].prefix,a.levels[0].project.operations.length);
      assert.equal(req.levels[0].level.project.operations.length,2);
    }
    if(next===c)assert.equal(req.map?.reuseTerrain,true);
    if(next===d||next===appended){
      assert.equal(req.map?.prefix,1);
      assert.equal(req.map?.map.objects?.length,next===d?0:2);
    }
    const baseline=structuredClone(previous);
    assert.deepEqual(applyValidationChanges(baseline,req),next);
    assert.deepEqual(baseline,previous);
    previous=next;
  }
  for(const next of [{...w,levels:[...w.levels].reverse()},{...w,levels:[]},{...w,sourceBuild:'changed'},fixture()]){
    assert.ok('world' in validationRequest(w,next,'ok',false));
  }
});

test('后台校验按标签页和作用域隔离，基线丢失时重传，错误清空基线',async()=>{
  const slots=new ValidationSnapshots(),frames:string[]=[];
  const w=fixture(),edited=withSceneParameters(w,'b',[op]);
  let expected=w,fail=false;
  const validate=async (world:WorldProject)=>{
    assert.deepEqual(world,expected);
    if(fail)throw Error('invalid');
    return [];
  };
  const unexpected=async()=>{throw Error('unexpected fallback');};
  const session=new ValidationSession({runValidate:unexpected,worldValidate:unexpected,
    validationUpdate:async request=>{
      frames.push('world' in request?'full':'delta');
      return slots.check('A',structuredClone(request),validate);
    }});
  await session.check(w,false);
  expected=edited;
  await session.check(edited,false);
  for(const owner of ['B','C'])await slots.check(owner,{world:edited,single:false},validate);
  await session.check(edited,false);
  await session.check(edited,true);
  fail=true;
  await assert.rejects(session.check(edited,true),/invalid/);
  fail=false;
  await session.check(edited,true);
  assert.deepEqual(frames,['full','delta','delta','full','full','delta','full']);
  const full=await slots.check('B',{world:w,single:false},async()=>[]);
  assert.ok('token' in full&&full.token);
  const delta=validationRequest(w,edited,full.token,false);
  assert.ok(!('world' in delta));
  for(const [owner,request] of [['A',delta],['B',{...delta,single:true}],
    ['B',{...delta,levels:[{...delta.levels[0],prefix:999}]}]] as [string,ValidationRequest][]){
    assert.deepEqual(await slots.check(owner,request,unexpected),{needsWorld:true});
  }
  slots.drop('B');
  assert.deepEqual(await slots.check('B',delta,unexpected),{needsWorld:true});
});
