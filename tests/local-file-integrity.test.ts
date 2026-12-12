import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {test,type TestContext} from 'node:test';
import {createBlank} from '../src/core/blank';
import {encodeShare,parseShare} from '../src/core/share';
import {newWorld} from '../src/core/world';
import {DesignStore} from '../src/main/design-store';
import {DownloadLibrary} from '../src/main/download-library';
import {HomeLibrary} from '../src/main/home-library';
import {projectFileText} from '../src/main/project-file-text';
import {shareExpandedLimit} from '../src/share-types';
import type {RegionBundle} from '../src/shared';

const hash='a'.repeat(64);
async function temporary(t:TestContext){
  const parent=await fs.realpath(os.tmpdir());
  const folder=await fs.mkdtemp(path.join(parent,'sstar-integrity-'));
  t.after(async()=>{
    assert.equal(path.dirname(await fs.realpath(folder)),parent);
    assert.ok(path.basename(folder).startsWith('sstar-integrity-'));
    await fs.rm(folder,{recursive:true,force:true});
  });
  return folder;
}

test('同名组合各自独立，旧编号可改名，预览失败和过期操作不覆盖其他组合',async t=>{
  const root=await temporary(t),store=new DesignStore(root);
  const bundle:RegionBundle={format:'sstar-region',version:1,name:'未命名组合',sourceHash:hash,
    sourceBuild:'test',sources:['intro'],records:[],terrain:[[0,0,0]],warnings:[]};
  const [a,b]=await Promise.all([store.saveAssembly(bundle),store.saveAssembly({...bundle,terrain:[[1,0,0]]})]);
  assert.notEqual(a.id,b.id);
  const id='1234567890abcdef12345678',original={...a,id,name:'旧组合',bundle:{...bundle,name:'旧组合'}};
  const file=path.join(root,'library',id+'.json');
  await fs.writeFile(file,JSON.stringify(original));
  await assert.rejects(store.renameAssembly(id,'失败',async()=>{throw Error('预览失败');}),/预览失败/);
  assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),original);
  await store.renameAssembly(id,a.name,async value=>assert.deepEqual(value,bundle));
  const rows=await store.assemblies();
  assert.equal(rows.length,3);
  assert.deepEqual(rows.find(row=>row.id===id),{...a,id});
  assert.deepEqual(rows.find(row=>row.id===b.id),b);
  await store.removeAssembly(id);
  await assert.rejects(store.renameAssembly(id,'消失',async()=>{}),{code:'ENOENT'});
  await assert.rejects(store.renameAssembly('../'+a.id,'非法',async()=>{}),/编号/);
  assert.equal((await store.assemblies()).length,2);
});

test('索引损坏时拒绝覆盖，默认目录与本次打开的文件仍能浏览，修复后可重试',async t=>{
  const root=await temporary(t),library=new HomeLibrary(root,()=>root),index=path.join(root,'library.json');
  await fs.mkdir(path.join(root,'projects'));
  const world=newWorld(hash,'test'),local=path.join(root,'projects','map.json'),external=path.join(root,'external.json');
  await fs.writeFile(local,JSON.stringify(world));
  await fs.writeFile(external,JSON.stringify(createBlank(hash,'test')));
  await library.remember(local);
  for(const invalid of ['{"recent":','null','{}','{"recent":false}','{"roots":["ok",42]}']){
    await fs.writeFile(index,invalid);
    await assert.rejects(library.remember(external),/library.json/);
    await assert.rejects(library.addRoot(root),/library.json/);
    const key=await library.rememberOpened(external);
    const catalog=await library.directories();
    assert.match(catalog.indexWarning!,/library.json/);
    assert.equal(catalog.projects.length,2);
    assert.ok(catalog.directories[key]);
    await assert.rejects(library.forget(key),/library.json/);
    assert.equal(await fs.readFile(index,'utf8'),invalid);
  }
  await fs.writeFile(index,'{"recent":[],"extra":true}');
  assert.match((await library.directories()).indexWarning!,/本次会话/);
  await library.remember(external);
  assert.equal((await library.directories()).indexWarning,undefined);
  assert.equal(JSON.parse(await fs.readFile(index,'utf8')).extra,true);
});

test('写入失败后重试相同路径会真正落盘，并发记录目录和文件不会丢更新',async t=>{
  const root=await temporary(t),library=new HomeLibrary(root,()=>root),index=path.join(root,'library.json');
  const first=path.join(root,'1.json'),second=path.join(root,'2.json');
  const rename=t.mock.method(fs,'rename',async()=>{throw Error('模拟写入失败');},{times:1});
  await assert.rejects(library.remember(first),/library.json/);
  rename.mock.restore();
  await library.remember(first);
  assert.deepEqual(JSON.parse(await fs.readFile(index,'utf8')).recent,[first]);
  await Promise.all([library.addRoot(root),library.remember(second)]);
  assert.deepEqual(await new HomeLibrary(root,()=>root).settings(),{roots:[root],recent:[second,first]});
});

test('大地图与 AI 可编辑单关改名不膨胀，保留地图、操作和原始分享包',async t=>{
  const root=await temporary(t),library=new HomeLibrary(root,()=>root);
  const world=newWorld(hash,'test'),file=path.join(root,'map.json');
  await fs.writeFile(file,JSON.stringify(world));
  await library.rename(await library.remember(file),'新名字');
  assert.equal(await fs.readFile(file,'utf8'),JSON.stringify({...world,name:'新名字'}));
  const downloads=new DownloadLibrary(root),project=createBlank(hash,'test');
  const pack=encodeShare(project,'level','0.14.15'),item=await downloads.saveLocal(pack.bytes,'AI 单关');
  const edit=await downloads.editableFile(item.key);
  assert.ok(edit);
  await downloads.rename(item.key,'新单关');
  assert.equal(await fs.readFile(edit,'utf8'),JSON.stringify({...project,title:'新单关'}));
  assert.deepEqual(parseShare(await fs.readFile(path.join(root,item.key+'.gz'))).design,project);
});

test('64 MiB 按 UTF-8 字节计算，缩进超限改紧凑格式，改名超限保留磁盘文件',async t=>{
  const root=await temporary(t),library=new HomeLibrary(root,()=>root),file=path.join(root,'map.json');
  const doc={...newWorld(hash,'test'),name:'a',padding:''};
  doc.padding='x'.repeat(shareExpandedLimit-Buffer.byteLength(JSON.stringify(doc)));
  const text=projectFileText(doc,true);
  assert.equal(Buffer.byteLength(text),shareExpandedLimit);
  await fs.writeFile(file,text);
  const key=await library.remember(file);
  await assert.rejects(library.rename(key,'关'),/64 MiB/);
  assert.equal(await fs.readFile(file,'utf8'),text);
});
