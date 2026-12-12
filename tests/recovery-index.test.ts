import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {DesignStore} from '../src/main/design-store';
import {newWorld} from '../src/core/world';

async function fixture(t:TestContext){
  const parent=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(parent,'sstar-index-'));
  t.after(async()=>{
    assert.equal(path.dirname(await fs.realpath(root)),parent);
    assert.ok(path.basename(root).startsWith('sstar-index-'));
    await fs.rm(root,{recursive:true,force:true});
  });
  const store=new DesignStore(root),world=newWorld('a'.repeat(64),'test');
  await store.saveRecovery(world);
  const folder=path.join(root,'recovery');
  const dir=path.join(folder,(await fs.readdir(folder))[0]);
  return {store,world,root,dir,index:path.join(dir,'summaries-v1.json')};
}

test('恢复列表跨进程复用摘要，追加和去重不读取历史正文，恢复只打开选中快照',async t=>{
  const {store,world,root}=await fixture(t);
  for(let i=0;i<6;i++)await store.saveRecovery({...world,name:'记录'+i});
  const reopened=new DesignStore(root);
  const reads=t.mock.method(fs,'readFile');
  const bodies=()=>reads.mock.calls.filter(call=>/\d+-[0-9a-f]{12}\.json$/.test(String(call.arguments[0]))).length;
  const rows=await reopened.recoveries(world);
  assert.equal(rows.length,7);
  assert.equal(rows[0].name,'记录5');
  await reopened.saveRecovery({...world,name:'记录5'});
  await reopened.saveRecovery({...world,name:'记录6'});
  assert.equal((await reopened.recoveries(world)).length,8);
  assert.equal(bodies(),0);
  assert.deepEqual(await reopened.restore(world,rows[0].id),{...world,name:'记录5'});
  assert.equal(bodies(),1);
});

test('旧快照可重建索引，损坏的索引或快照不会隐藏其他项目，外部删除和替换生效',async t=>{
  const {store,world,root,dir,index}=await fixture(t);
  await store.saveRecovery({...world,name:'第二份'});
  const original=await store.recoveries(world);
  await fs.unlink(index);
  assert.deepEqual(await new DesignStore(root).recoveries(world),original);
  await fs.writeFile(index,'{"rows":');
  assert.deepEqual(await store.recoveries(world),original);
  const data=JSON.parse(await fs.readFile(index,'utf8'));
  data.rows[0].item.kind='manual';
  await fs.writeFile(index,JSON.stringify(data));
  assert.deepEqual(await store.recoveries(world),original);
  const file=path.join(dir,original[0].id+'.json'),previous=await fs.readFile(file);
  await fs.writeFile(file,'incomplete');
  assert.deepEqual(await store.recoveries(world),original.slice(1));
  await fs.writeFile(file,previous);
  await fs.unlink(path.join(dir,original[1].id+'.json'));
  assert.deepEqual(await store.recoveries(world),original.slice(0,1));
});

test('摘要不可写不影响快照保存和顺序，排队期间原对象的变化不污染存档',async t=>{
  const {store,world,dir,index}=await fixture(t);
  await fs.unlink(index);
  await fs.mkdir(index);
  const copy=structuredClone(world);
  copy.name='提交时';
  const saving=store.saveRecovery(copy);
  copy.name='提交后';
  copy.map.tiles.fill(0);
  await saving;
  const [row]=await store.recoveries(world);
  assert.deepEqual(await store.restore(world,row.id),{...world,name:'提交时'});
  assert.ok(!(await fs.readdir(dir)).some(name=>name.endsWith('.tmp')));
});
