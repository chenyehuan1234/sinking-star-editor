import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {newCampaign,readCampaign} from '../src/core/campaign';
import {attachSolution,recordNativeSolution,solutionFor,solutionRevision,validateSolution} from '../src/core/solution';
import {encodeShare,parseShare} from '../src/core/share';
import type {PropertyCodec} from '../src/core/properties';
import type {EditorProject,EntityView,LevelView} from '../src/shared';
import {SolutionLibrary} from '../src/main/solution-library';
import {DownloadLibrary} from '../src/main/download-library';
import {patchSaveDirectory,solutionRecordingSupported} from '../src/main/save-isolation';
import {nativePlaybackSteps,nativePlaybackSupported,patchNativePlayback} from '../src/main/native-solution-runtime';

const project:EditorProject={format:'sinking-star-project',version:3,name:'fixture',title:'Test',template:'mirror_1',sourceHash:'a'.repeat(64),sourceBuild:'test',operations:[]};
const scene:LevelView={name:'fixture',manifest:'',typeCount:3,entities:[
  {id:1,type:'Guy',position:[0,0,0]}, {id:2,type:'Guy',position:[0,1,0]},
  {id:3,type:'Gate',position:[2,0,0]}, {id:4,type:'Switch',position:[1,0,0]},
].map(item=>({...item as EntityView,yaw:0,editable:true,cloneable:true,bytes:0,mesh:'fixture'}))};
const number=(value:number,width=4)=>{const b=Buffer.alloc(width);b.writeUIntLE(value,0,width);return b;};
const wide=(value:number)=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(value));return b;};
const types=['Guy','Gate','Switch'];
function step(serial:number,actor:number,objects:[number,number,number][]){
  return Buffer.concat([wide(serial),number(1),number(actor),Buffer.alloc(33),number(objects.length),...objects.map(([id,type,value])=>{
    const patch=Buffer.from([25,0,type,0,value,0xfd]);
    return Buffer.concat([Buffer.from([1]),number(id),wide(type),wide(patch.length),patch]);
  })]);
}
function history(cursor=4,count=4){
  return Buffer.concat([number(73),number(0),wide(25),wide(types.length),...types.flatMap(type=>[wide(type.length),Buffer.from(type),wide(1)]),
    number(0),wide(cursor),wide(5),number(0),Buffer.from([8]),Buffer.alloc(14),wide(count),
    step(1,1,[[1,0,1],[3,1,1],[4,2,1]]),step(2,2,[[2,0,1]]),step(3,2,[]),step(4,1,[[1,0,4]])]);
}
const codec={parseTransient:({type,diff}:{type:string;diff:Buffer})=>{
  const name=type==='Guy'?'position.x':type==='Gate'?'open':'pressed';
  return {complete:true,fields:[{schema:{name},value:type==='Guy'?diff[0]:Boolean(diff[0])}]};
}} as unknown as PropertyCodec;

test('原版记录保持逐步边界、角色切换和机关状态，忽略撤销后的支线',()=>{
  const replay=recordNativeSolution(history(),scene,codec,solutionRevision(project));
  assert.deepEqual(replay.steps,[{actor:1,changes:[{id:1,position:[1,0,0]},{id:3,open:true},{id:4,pressed:true}]},
    {actor:2,changes:[{id:2,position:[1,1,0]}]},{actor:2,changes:[]}]);
  assert.throws(()=>recordNativeSolution(history().subarray(0,135),scene,codec,solutionRevision(project)),/无效/);
});

test('游戏内回放的步数来自已完成的原版时间线',()=>{
  assert.equal(nativePlaybackSteps(history(5)),4);
  assert.throws(()=>nativePlaybackSteps(history()),/时间线/);
  assert.throws(()=>nativePlaybackSteps(history(5,5)),/时间线/);
  assert.throws(()=>nativePlaybackSteps(history(5).subarray(0,65)),/时间线/);
});

test('单关分享可附带解法，改名保留而玩法改变时不再附带',()=>{
  const replay=recordNativeSolution(history(),scene,codec,solutionRevision(project));
  const attached=attachSolution(project,replay),renamed={...attached,name:'renamed',title:'New name'};
  const {design}=parseShare(encodeShare(renamed,'level','0.13.0').bytes);
  assert.ok(design.format==='sinking-star-project');
  assert.deepEqual(solutionFor(design),replay);
  const changed={...renamed,operations:[{kind:'delete' as const,id:1}]};
  assert.equal(solutionFor(changed),undefined);
  const stale=parseShare(encodeShare(changed,'level','0.13.0').bytes).design;
  assert.ok(stale.format==='sinking-star-project');assert.equal(stale.editor?.solution,undefined);
  assert.throws(()=>validateSolution({...replay,steps:[{changes:[{id:1,position:[0,0,0],raw:'game save'}]}]}),/无效/);
});

test('仅已通关的录制会覆盖该关的已有解法',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sstar-solution-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const store=new SolutionLibrary(path.join(dir,'library')),name='ed_123456789abc_fixture';
  const levelKey='local fixture';
  const session={folder:dir,level:name,levelKey,project,view:scene,codec};
  const status=path.join(dir,'Status.sokoban_status');
  const raw=history(5);
  await fs.writeFile(path.join(dir,name+'.history'),raw);
  await fs.writeFile(status,newCampaign(name));
  await assert.rejects(store.observe(session,()=>assert.fail('未通关时不能请求退出'))(true),/请先通关/);
  const b=newCampaign(name),delta=Buffer.concat([number(1),number(name.length,2),Buffer.from(name),Buffer.from([1])]);
  const position=119+2+name.length+2+readCampaign(b).menu.length;
  const victory=Buffer.concat([b.subarray(0,position),delta,b.subarray(position+4)]);
  let ready!:()=>void;
  const savedBeforeExit=new Promise<void>(resolve=>{ready=resolve;});
  const finish=store.observe(session,ready);
  t.after(()=>finish(true).catch(()=>{}));
  await fs.writeFile(status,victory);
  await savedBeforeExit;
  const saved=await store.get(levelKey,project);
  assert.ok(saved);
  const replay=await finish(true);
  assert.deepEqual(replay,saved);
  assert.deepEqual(await store.get(levelKey,project),replay);
  assert.equal(await store.get('different library entry',project),undefined);
  assert.deepEqual(await store.nativeHistory(levelKey,project),raw);

  // The autosave writer can leave a pre-victory snapshot on disk during exit.
  const timeline=path.join(dir,name+'.history');
  await fs.writeFile(timeline,history(3));
  const staleTime=new Date((await fs.stat(status)).mtimeMs-10000);
  await fs.utimes(timeline,staleTime,staleTime);
  await assert.rejects(store.observe(session,()=>assert.fail('过期记录不能触发退出'))(true),/还没有保存/);
  assert.deepEqual(await store.get(levelKey,project),replay);
  // A fresh commit after undo must replace the previous timeline, not append to it.
  await fs.writeFile(timeline,history(3));
  const afterUndo=await store.observe({...session,levelKey:'undo'},()=>{})(true);
  assert.deepEqual(afterUndo.steps,replay.steps.slice(0,2));
  assert.deepEqual(await store.get('undo',project),afterUndo);

  const malformed=Buffer.from(history());malformed.writeUInt32LE(74);
  await fs.writeFile(path.join(dir,name+'.history'),malformed);
  const requestExit=new Promise<void>(resolve=>{ready=resolve;});
  const failed=store.observe(session,ready);
  await requestExit;
  await assert.rejects(failed(true),/已保留原始记录/);
  assert.deepEqual(await fs.readFile(path.join(dir,'library','last-unreadable.history')),malformed);
  assert.deepEqual(await store.get(levelKey,project),replay);
  assert.deepEqual(await store.nativeHistory(levelKey,project),raw);

  await fs.writeFile(status,newCampaign(name));
  await assert.rejects(store.observe(session,()=>assert.fail('未通关时不能请求退出'))(true),/请先通关/);
  assert.deepEqual(await store.get(levelKey,project),replay);
});

test('本机关卡使用固定可编辑文件，保存后的名称和内容用于关卡库，社区下载保持副本',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sstar-library-edit-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const store=new DownloadLibrary(dir),pack=encodeShare(project,'level','0.13.0');
  const item=await store.saveLocal(pack.bytes,'AI 导入测试'),before=await store.signature(item.key);
  const [file,second]=await Promise.all([store.editableFile(item.key),store.editableFile(item.key)]);
  assert.ok(file);assert.equal(file,second);assert.equal(file,await store.file(item.key));
  assert.notEqual(await store.signature(item.key),before);
  const edited={...project,title:'更新后的关卡',operations:[{kind:'delete' as const,id:1}]};
  await fs.writeFile(file,JSON.stringify(edited));
  assert.equal(await store.editableFile(item.key),file);
  assert.equal((await store.list())[0].name,edited.title);
  assert.deepEqual(parseShare(await store.bytes(item.key)).design,edited);
  await store.rename(item.key,'再改名');
  assert.equal((await store.item(item.key)).name,'再改名');
  assert.deepEqual(parseShare(await fs.readFile(path.join(dir,item.key+'.gz'))).design,project);
  const remote=await store.save(pack.bytes,{id:'remote',title:'Remote',version:'1',author:'player',manifest:pack.manifest},'community');
  assert.equal(await store.editableFile(remote.key),undefined);
  assert.deepEqual(await store.bytes(remote.key),pack.bytes);
});

test('录制保留通关记录的改动只应用于受支持的独立试玩副本',
  {skip:!process.env.SINKING_STAR_GAME},async()=>{
    const buffer=await fs.readFile(path.join(process.env.SINKING_STAR_GAME!,'sinking_star.exe'));
    const ordinary=patchSaveDirectory(buffer,'123456789abc');
    if(ordinary.sourceHash==='7d7b2fcf7f8001771252d6d928be591018a360fa80374da7046f0504543a613e'){
      assert.equal(solutionRecordingSupported(buffer),true);
      const combined=patchSaveDirectory(buffer,'123456789abc',true,true);
      assert.equal(combined.fastTime,true);
      const fastOnly=patchSaveDirectory(buffer,'123456789abc',true);
      assert.equal(fastOnly.buffer.readUInt32LE(0x8192a4),250);
      const expected=Buffer.from(fastOnly.buffer);
      expected.writeUInt32LE(1,0x8192a4);
      assert.ok(combined.buffer.equals(expected));
      const recording=patchSaveDirectory(buffer,'123456789abc',false,true);
      assert.equal(recording.fastTime,false);
      assert.equal(recording.buffer.readUInt32LE(0x8192a4),1);
      assert.equal(recording.changes.length,ordinary.changes.length+1);
      const changed=Buffer.from(buffer);changed[2]^=1;
      assert.equal(solutionRecordingSupported(changed),false);
      assert.throws(()=>patchSaveDirectory(changed,'123456789abc',true,true),/尚未验证/);
      return;
    }
    if(!solutionRecordingSupported(buffer)){
      assert.throws(()=>patchSaveDirectory(buffer,'123456789abc',false,true),/尚未验证|存档路径/);
      return;
    }
    const recording=patchSaveDirectory(buffer,'123456789abc',false,true);
    assert.equal(recording.changes.length,ordinary.changes.length+1);
    const {offset,length}=recording.changes.at(-1)!;
    assert.equal(ordinary.buffer.subarray(offset,offset+length).toString('hex'),'0f8484000000');
    assert.equal(recording.buffer.subarray(offset,offset+length).toString('hex'),'90e984000000');
    assert.ok(recording.buffer.subarray(0,offset).equals(ordinary.buffer.subarray(0,offset)));
    assert.ok(recording.buffer.subarray(offset+length).equals(ordinary.buffer.subarray(offset+length)));
  });

test('游戏内回放代码位于独立副本的只读执行节',
  {skip:!process.env.SINKING_STAR_GAME},async()=>{
    const source=await fs.readFile(path.join(process.env.SINKING_STAR_GAME!,'sinking_star.exe'));
    if(!nativePlaybackSupported(source)){
      assert.throws(()=>patchNativePlayback(source,source),/暂不支持游戏内解法回放/);
      return;
    }
    const isolated=patchSaveDirectory(source,'123456789abc').buffer;
    const replay=patchNativePlayback(source,isolated);
    const pe=replay.readUInt32LE(0x3c),opt=pe+24,sections=replay.readUInt16LE(pe+6);
    const added=opt+replay.readUInt16LE(pe+20)+(sections-1)*40;
    assert.equal(sections,isolated.readUInt16LE(pe+6)+1);
    assert.equal(replay.toString('ascii',added,added+6),'.sstar');
    assert.equal(replay.readUInt32LE(added+36),0x60000020);
    assert.equal(replay.readUInt32LE(added+20),isolated.length);
    assert.equal(0x409932+replay.readInt32LE(0x408d2e),replay.readUInt32LE(added+12));
    assert.equal(isolated[0x3744f0],0x41);
    assert.equal(replay[0x3744f0],0xc3);
  });
