import test from 'node:test';
import assert from 'node:assert/strict';
import {ReleaseHistory} from '../src/main/release-history';
import snapshot from '../src/release-history-snapshot.json';
import {releaseHistoryLink,releasePage} from '../src/release-history';

test('版本历史遍历发布分页并缓存正文，手动刷新重新读取',async()=>{
  const requests:number[]=[];
  const old={tag_name:'v0.7.6-beta.1',name:'预览',body:'## 更新\n\n- 修复',draft:false,prerelease:true,published_at:'2025-01-01T12:00:00Z'};
  const latest={...old,tag_name:'v0.14.6',name:'稳定版',body:'完整说明',prerelease:false,published_at:'2026-01-01T12:00:00Z'};
  const feed=new ReleaseHistory(async input=>{
    const page=Number(new URL(input).searchParams.get('page'));
    requests.push(page);
    return Response.json(page===1?[old,...Array(99).fill({...old,draft:true})]:[latest,old]);
  });
  const first=feed.list();
  assert.equal(feed.list(),first);
  const entries=await first;
  assert.deepEqual(entries.map(entry=>[entry.version,entry.notes,entry.prerelease]),[
    ['v0.14.6','完整说明',false],['v0.7.6-beta.1','## 更新\n\n- 修复',true],
  ]);
  assert.equal(await feed.list(),entries);
  assert.deepEqual(requests,[1,2]);
  await feed.list(true);
  assert.deepEqual(requests,[1,2,1,2]);
});

test('版本历史提供离线记录，正文链接仅允许指定 GitHub 域名',()=>{
  assert.ok(snapshot.length>50);
  assert.ok(snapshot.some(entry=>entry.version==='v0.7.6-beta.1'&&entry.notes));
  assert.equal(new Set(snapshot.map(entry=>entry.version)).size,snapshot.length);
  const release=releasePage('v0.14.6');
  assert.equal(releaseHistoryLink('../latest',release),release.replace('/tag/v0.14.6','/latest'));
  assert.equal(releaseHistoryLink('javascript:alert(1)'),undefined);
  assert.equal(releaseHistoryLink('https://github.com@another.site/'),undefined);
});
