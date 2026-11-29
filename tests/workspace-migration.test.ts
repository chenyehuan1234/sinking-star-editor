import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test, {type TestContext} from 'node:test';
import {createBlank} from '../src/core/blank';
import {singleWorld} from '../src/core/share';
import {DesignStore} from '../src/main/design-store';
import {HomeLibrary} from '../src/main/home-library';
import {bindIsolatedSaves} from '../src/main/save-isolation';
import {TestProfiles} from '../src/main/test-profiles';
import {clearWorkspaceMoveMarker,defaultWorkspace,moveWorkspace,planWorkspaceMove,workspacePaths} from '../src/main/workspace-migration';

async function temp(t:TestContext, parent=os.tmpdir()){
  const root=await fs.realpath(await fs.mkdtemp(path.join(parent,'sstar-workspace-test-')));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  return root;
}

test('新用户默认使用安装目录，已有旧工作区仍可打开后迁移',async t=>{
  const root=await temp(t),install=path.join(root,'install'),legacy=path.join(root,'Documents','workspace');
  assert.equal(await defaultWorkspace(install,legacy),path.join(install,'workspace'));
  await fs.mkdir(legacy,{recursive:true});
  assert.equal(await defaultWorkspace(install,legacy),path.join(install,'workspace'));
  await fs.writeFile(path.join(legacy,'existing.txt'),'project');
  assert.equal(await defaultWorkspace(install,legacy),legacy);
});

test('同盘迁移保留最近工程的标识、恢复副本和试玩存档，并移除旧目录',async t=>{
  const root=await temp(t),from=path.join(root,'old'),to=path.join(root,'new'),profile=path.join(root,'profile'),savedGames=path.join(root,'saved');
  await fs.mkdir(path.join(from,'levels'),{recursive:true});await fs.mkdir(to);await fs.mkdir(savedGames);
  const project=createBlank('a'.repeat(64),'test',4,4);
  const file=path.join(from,'levels','小关.sstar.json');
  await fs.writeFile(file,JSON.stringify(project));
  const oldLibrary=new HomeLibrary(profile,()=>from),key=await oldLibrary.remember(file);
  await oldLibrary.addRoot(path.dirname(file));
  const world=singleWorld(project);
  await new DesignStore(from).saveRecovery(world,file,'manual');
  const profiles=new TestProfiles(from),play=await profiles.create({projectId:world.id,scope:{mode:'world',levelIds:[]},sourceHash:project.sourceHash,revision:'test'},'试玩');
  const bound=await bindIsolatedSaves(from,play.id,savedGames);
  await fs.writeFile(path.join(bound.saves,'history.bin'),'progress');
  const context={protectedRoots:[profile,savedGames],commit:async()=>{}};
  const move=(await planWorkspaceMove(from,to,context.protectedRoots))!;
  await assert.rejects(moveWorkspace(move,{...context,commit:async()=>{throw Error('保存配置中断');}}),/中断/);
  await moveWorkspace(move,context);
  await clearWorkspaceMoveMarker(move);
  await assert.rejects(fs.lstat(from),{code:'ENOENT'});
  const locations=workspacePaths(to,[from]),moved=locations.resolve(file);
  const library=new HomeLibrary(profile,()=>to,locations),rows=await library.list(file);
  assert.equal(rows.length,1);assert.equal(rows[0].key,key);assert.equal(rows[0].path,moved);
  const store=new DesignStore(to,locations.identity),recovery=await store.recoveries(world,moved);
  assert.equal(recovery.length,1);assert.deepEqual(await store.restore(world,recovery[0].id,moved),world);
  const isolated=await bindIsolatedSaves(to,play.id,savedGames,false,[from]);
  assert.equal(await fs.realpath(isolated.alias),isolated.saves);
  assert.equal(await fs.readFile(path.join(isolated.saves,'history.bin'),'utf8'),'progress');
});

test('拒绝非空目标、目录重叠和链接，保留原文件',async t=>{
  const root=await temp(t),from=path.join(root,'old'),to=path.join(root,'new'),nested=path.join(from,'nested');
  await fs.mkdir(nested,{recursive:true});await fs.mkdir(to);
  const existing=path.join(to,'existing.json');await fs.writeFile(existing,'destination');
  await assert.rejects(planWorkspaceMove(from,to,[]),/空文件夹/);
  await assert.rejects(planWorkspaceMove(from,nested,[]),/重叠/);
  await assert.rejects(planWorkspaceMove(from,to,[to]),/重叠/);
  assert.equal(await fs.readFile(existing,'utf8'),'destination');
  await fs.unlink(existing);
  await fs.symlink(to,path.join(from,'alias'),'junction');
  const plan=(await planWorkspaceMove(from,to,[]))!;
  await assert.rejects(moveWorkspace(plan,{protectedRoots:[],commit:async()=>assert.fail()}),/链接/);
  assert.ok((await fs.lstat(nested)).isDirectory());
  assert.deepEqual(await fs.readdir(to),[]);
});

const crossVolume=process.env.SSTAR_WORKSPACE_TEST_DESTINATION;
test('跨盘迁移校验副本后清理旧工作区，配置中断可继续', {skip:!crossVolume},async t=>{
  const left=await temp(t),right=await temp(t,crossVolume),from=path.join(left,'old'),to=path.join(right,'new');
  assert.notEqual((await fs.stat(left)).dev,(await fs.stat(right)).dev);
  await fs.mkdir(path.join(from,'playtest-game'),{recursive:true});await fs.mkdir(to);
  const content=Buffer.from('playtest binary');
  await fs.writeFile(path.join(from,'playtest-game','runtime.bin'),content);
  const plan=(await planWorkspaceMove(from,to,[]))!;
  const phases:string[]=[];
  await assert.rejects(moveWorkspace(plan,{protectedRoots:[],progress:phase=>phases.push(phase),commit:async()=>{throw Error('配置中断');}}),/配置中断/);
  assert.deepEqual(phases,['copy','verify']);
  assert.deepEqual(await fs.readFile(path.join(to,'playtest-game','runtime.bin')),content);
  await moveWorkspace(plan,{protectedRoots:[],commit:async()=>{}});
  await clearWorkspaceMoveMarker(plan);
  assert.deepEqual(await fs.readdir(left),[]);
  assert.deepEqual(await fs.readdir(right),['new']);
});
