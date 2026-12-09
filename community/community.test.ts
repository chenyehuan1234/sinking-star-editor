import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync,gzipSync} from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {community,searchFields} from './app';
import {DatabaseSync} from 'node:sqlite';
import {localDatabase} from './sqlite';
import {digest,encodeShare,independentDesign,parseShare,shareLevel} from '../src/core/share';
import {attachSolution,solutionFor,solutionRevision} from '../src/core/solution';
import {newWorld} from '../src/core/world';
import type {EditorProject} from '../src/shared';
import type {SharedWork} from '../src/share-types';
import {matchDirectory} from '../src/level-catalog';
import {DownloadLibrary} from '../src/main/download-library';
import {EditorService} from '../src/main/service';
import {parseEntities} from '../src/core/entities';
import {applyProject} from '../src/core/project';
import {nativeWorkbench} from '../src/native-project';
import {appendImportedLevels,fileImport,shareImport} from '../src/main/level-import';

function design(){
  const world=newWorld('a'.repeat(64),'fixture');
  world.name='机关试验场';
  const p:EditorProject={format:'sinking-star-project',version:3,sourceHash:world.sourceHash,sourceBuild:world.sourceBuild,template:'mirror_1',name:'start',operations:[]};
  world.levels=[
    {id:'start',title:'起点之门',folderId:'blue',project:{...p,operations:[{kind:'properties',id:1,values:{target_level:'ed_'+world.id+'_other'}}]}},
    {id:'other',title:'地下房间',folderId:'red',project:{...p,name:'other'}},
    {id:'solo',title:'独立镜面',project:{...p,name:'solo'}},
  ];
  world.levelGroups=[{id:'blue',title:'蓝色回廊'},{id:'red',title:'红色回廊'}];
  return world;
}
const levels=[{id:'start',title:'起点之门',requires:['other']},{id:'other',title:'地下房间'},{id:'solo',title:'独立镜面'}];

test('share scope keeps required stages, removes unrelated stages and rebinds the world namespace',()=>{
  const world=design(),whole=encodeShare(world,'project','0.11.0-beta.1',levels);
  const closure=shareLevel(world,whole.manifest,'start'),selected=parseShare(closure.bytes);
  assert.equal(selected.manifest.scope,'group');
  assert.equal(selected.manifest.primaryId,'start');
  assert.deepEqual(selected.manifest.levels.map(level=>level.id),['start','other']);
  assert.equal(selected.design.format,'sinking-star-world');
  const dependency=selected.design.levels[0].project.operations[0];
  assert.equal(dependency.kind,'properties');
  assert.equal(dependency.values.target_level,'ed_'+selected.design.id+'_other');
  const imported=independentDesign(selected.design);
  assert.equal(imported.format,'sinking-star-world');
  assert.notEqual(imported.id,selected.design.id);
  const rebound=imported.levels[0].project.operations[0];
  assert.equal(rebound.kind,'properties');
  assert.equal(rebound.values.target_level,'ed_'+imported.id+'_other');
  assert.equal(parseShare(shareLevel(world,whole.manifest,'solo').bytes).manifest.scope,'level');
  assert.equal(world.levels.length,3);
});

test('同名分组保持独立，检索可组合工程、分组和关卡名',()=>{
  const groups=[{id:'a',title:'地表'},{id:'b',title:'地表'}];
  const entries=[{id:'a1',title:'入口',groupId:'a'},{id:'b1',title:'镜面',groupId:'b'},{id:'c1',title:'其它'}];
  const both=matchDirectory(entries,groups,'地表',['原版世界']);
  assert.deepEqual(both.sections.map(group=>group.id),['a','b']);
  assert.deepEqual(matchDirectory(entries,groups,'原版 地表 镜面',['原版世界']).sections.map(group=>group.id),['b']);
  assert.equal(matchDirectory(entries,groups,'未分组').sections[0].levels[0].id,'c1');
});

test('下载库可离线重开，按作品版本复用文件',async()=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'sstar-download-'));
  try{
    const world=design(),entry=shareLevel(world,encodeShare(world,'project','0.11.0-beta.2',levels).manifest,'start');
    const work={id:'a'.repeat(32),author:'测试作者',title:world.name,version:'1',manifest:entry.manifest} as SharedWork;
    const library=new DownloadLibrary(folder),first=await library.save(entry.bytes,work,'https://community.test','start');
    assert.equal((await library.save(entry.bytes,work,'https://community.test','start')).key,first.key);
    const reopened=new DownloadLibrary(folder);
    assert.equal((await reopened.list()).length,1);
    assert.equal(parseShare(await reopened.bytes(first.key)).manifest.primaryId,'start');
    const signature=await library.signature(first.key),thumb={image:'data:image/webp;base64,AAAA',fallback:false};
    await library.thumbnailSave(first.key,thumb,signature);
    assert.deepEqual(await reopened.thumbnail(first.key),thumb);
    const next=await library.save(entry.bytes,{...work,version:'2'},'https://community.test','start');
    assert.notEqual(next.key,first.key);
    assert.equal(await reopened.thumbnail(next.key),null);
  }finally{await fs.rm(folder,{recursive:true,force:true});}
});

test('使用原生出口验证跨工程导入的引用，并能读取旧的单关工程',{skip:!process.env.SINKING_STAR_GAME},async()=>{
  const engine=new EditorService(path.resolve('workspace')),game=await engine.connect(process.env.SINKING_STAR_GAME!);
  const source=newWorld(game.sourceHash,game.build),records=parseEntities(engine.pkg.get('data-common/mirror_1.entities')).records;
  const door=records.find(record=>record.type==='Door')!;
  assert.ok(door);
  const p:EditorProject={format:'sinking-star-project',version:3,sourceHash:game.sourceHash,sourceBuild:game.build,
    template:'mirror_1',name:'origin',operations:[{id:door.id,kind:'properties',values:{target_level:'ed_'+source.id+'_destination'}}]};
  source.levels.push({id:'origin',title:'依赖入口',project:p},{id:'destination',title:'依赖目标',project:{...p,name:'destination',operations:[]}});
  const pack=encodeShare(source,'project','0.11.0-beta.2',[{id:'origin',title:'依赖入口',requires:['destination']},{id:'destination',title:'依赖目标'}]);
  const payload=shareImport(shareLevel(source,pack.manifest,'origin').bytes);
  const standard=newWorld(game.sourceHash,game.build);
  const native=nativeWorkbench({format:'sinking-star-native-world',version:4,id:'0'.repeat(12),base:'overworld',name:'原版样本',sourceHash:game.sourceHash,sourceBuild:game.build,edits:{},levelEdits:{},assignments:[]},await engine.nativeIndex());
  for(const target of [standard,native]){
    const count=target.levels.length,next=await appendImportedLevels(engine,target,payload);
    assert.equal(next.project.levels.length,count+2);
    assert.equal(target.levels.length,count);
    const [origin,destination]=next.project.levels.slice(count);
    assert.equal(next.primary,origin.id);
    const compiled=applyProject(engine.pkg,origin.project,engine.codec);
    assert.equal(engine.codec!.get(compiled.records.find(record=>record.id===door.id)!,'target_level'),
      target.native?destination.id:'ed_'+target.id+'_'+destination.id);
    const repeated=await appendImportedLevels(engine,next.project,payload);
    assert.notEqual(repeated.primary,next.primary);
  }
  const former=newWorld(game.sourceHash,game.build),folder=await fs.mkdtemp(path.join(os.tmpdir(),'sstar-single-'));
  try{
    former.levels=[source.levels[1]];
    const file=path.join(folder,'旧单关.sstar-world.json');await fs.writeFile(file,JSON.stringify(former));
    assert.equal((await fileImport(file)).primary,'destination');
  }finally{await fs.rm(folder,{recursive:true,force:true});}
});

test('malformed gzip, modified checksums and local-only fields are rejected',()=>{
  const world=design(),bundle=encodeShare(world,'project','0.11.0-beta.1',levels);
  assert.throws(()=>parseShare(bundle.bytes.subarray(0,30)),/无法解压/);
  const payload=JSON.parse(gunzipSync(bundle.bytes).toString());
  payload.manifest.sha256='0'.repeat(64);
  assert.throws(()=>parseShare(gzipSync(JSON.stringify(payload))),/校验值/);
  const contaminated={...world,workspacePath:'E:/private'};
  assert.throws(()=>encodeShare(contaminated,'project','0.11.0-beta.1'),/不支持的字段/);
});

test('community serves guest search and downloads and enforces author ownership and recovery',{timeout:10000},async()=>{
  const db=localDatabase(),objects=new Map<string,Buffer>();
  let onWrite:(()=>Promise<void>)|undefined;
  const api=community(db,{
    get:async key=>objects.get(key)??null,
    size:async key=>objects.get(key)?.length??null,
    put:async(key,bytes)=>{objects.set(key,bytes);await onWrite?.();},
    remove:async key=>{objects.delete(key);},
  });
  const call=(route:string,method='GET',input?:unknown,token='',meta?:unknown)=>{
    const headers:Record<string,string>={'x-sstar-desktop':'1'};
    if(token)headers.authorization='Bearer '+token;
    if(meta)headers['x-work-meta']=Buffer.from(JSON.stringify(meta)).toString('base64');
    if(input!==undefined&&!Buffer.isBuffer(input))headers['content-type']='application/json';
    return api(new Request('http://example.test/api/'+route,{method,headers,body:input===undefined?undefined:Buffer.isBuffer(input)?new Uint8Array(input):JSON.stringify(input)}));
  };
  try{
    const identity={username:'谜题作者',password:'local fixture password'},created=await call('account/signup','POST',identity);
    assert.equal(created.status,200);
    const {token,recovery}=await created.json();
    assert.ok(token&&recovery);
    const packed=encodeShare(design(),'project','0.11.0-beta.1',levels);
    const legacy=JSON.parse(gunzipSync(packed.bytes).toString());
    delete legacy.manifest.groups;
    const bundle=gzipSync(JSON.stringify(legacy)),meta={title:'地图 Ａ',description:'三个机关谜题',version:'1.0'};
    assert.equal((await call('works','POST',bundle,'',meta)).status,401);
    assert.equal((await call('works','POST',Buffer.alloc(22),token,meta)).status,400);
    const published=await call('works','POST',bundle,token,meta);
    assert.equal(published.status,201);
    const {id}=await published.json();
    const query=encodeURIComponent('地下房间');
    assert.equal((await (await call('works?q='+query)).json()).works[0].id,id);
    assert.equal((await (await call('works?q='+encodeURIComponent('红色回廊 地下房间'))).json()).works[0].id,id);
    assert.equal((await (await call('works?q='+encodeURIComponent('蓝色回廊 地下房间'))).json()).works.length,0);
    assert.equal((await (await call('works?q='+encodeURIComponent('红色回廊'))).json()).works[0].manifest.groups.length,2);
    assert.equal((await (await call('works?q='+encodeURIComponent('地图 a 红色回廊'))).json()).works[0].id,id);
    assert.equal((await (await call('works?type=level')).json()).works.length,0);
    assert.equal((await call('works?mine=1')).status,401);
    assert.deepEqual((await (await call('works?mine=1','GET',undefined,token)).json()).works.map((work:{id:string})=>work.id),[id]);
    const other=await (await call('account/signup','POST',{...identity,username:'另一位作者'})).json();
    assert.equal((await (await call('works?mine=1','GET',undefined,other.token)).json()).works.length,0);
    const download=await call('works/'+id+'/download?level=start'),bytes=Buffer.from(await download.arrayBuffer());
    assert.equal(download.headers.get('x-design-sha256'),digest(bytes));
    assert.equal(parseShare(bytes).manifest.scope,'group');
    const scene=await call('works/'+id+'/download?level=start&preview=1'),sceneBytes=Buffer.from(await scene.arrayBuffer());
    assert.equal(scene.headers.get('x-sstar-scene-preview'),'1');
    assert.equal(scene.headers.get('x-sstar-work-content'),packed.manifest.sha256);
    assert.equal(scene.headers.get('x-design-sha256'),digest(sceneBytes));
    assert.equal(parseShare(sceneBytes).manifest.scope,'level');
    assert.equal(parseShare(sceneBytes).manifest.levels.length,1);
    assert.deepEqual(Buffer.from(await (await call('works/'+id+'/download')).arrayBuffer()),bundle);
    const info={title:'改名后的地图',description:'更新后的简介',tags:['光学','推箱子','光学']};
    assert.equal((await call('works/'+id,'PATCH',info,other.token)).status,403);
    assert.equal((await call('works/'+id,'PATCH',info,token)).status,200);
    const updated=(await (await call('works?q='+encodeURIComponent(info.title))).json()).works[0];
    assert.equal(updated.description,info.description);
    assert.equal(updated.version,meta.version);
    assert.deepEqual(updated.tags,['光学','推箱子']);
    assert.equal((await (await call('works?tag='+encodeURIComponent('光学'))).json()).works[0].id,id);
    assert.equal((await (await call('works?q='+encodeURIComponent('推箱子'))).json()).works[0].id,id);
    assert.equal((await call('works/'+id,'PATCH',{...info,tags:['三'.repeat(25)]},token)).status,400);
    assert.equal((await call('works','POST',bytes,token,{...meta,version:'group'})).status,400);
    assert.deepEqual(Buffer.from(await (await call('works/'+id+'/download')).arrayBuffer()),bundle);
    const png=Buffer.from('fake');
    assert.equal((await call('works/'+id+'/cover','POST',png,token)).status,400);
    const image=Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64');
    const large=Buffer.from(image);large.writeUInt16LE(1920,26);large.writeUInt16LE(1080,28);
    const length=Buffer.alloc(4);length.writeUInt32BE(image.length);
    const images=Buffer.concat([length,image,large]),cover='works/'+id+'/cover';
    const oversize=Buffer.from(large);oversize.writeUInt16LE(1081,28);
    assert.equal((await call(cover+'?size=full','POST',Buffer.concat([length,image,oversize]),token)).status,400);
    assert.equal((await call(cover+'?size=full','POST',images,other.token)).status,403);
    assert.equal((await call(cover+'?size=full','POST',images,token)).status,200);
    assert.equal((await call(cover+'?version=stale','POST',image,token)).status,409);
    assert.deepEqual(Buffer.from(await (await call(cover)).arrayBuffer()),image);
    assert.deepEqual(Buffer.from(await (await call(cover+'?size=full')).arrayBuffer()),large);
    assert.equal((await call(cover,'POST',image,token)).status,200);
    assert.deepEqual(Buffer.from(await (await call(cover+'?size=full')).arrayBuffer()),image);
    assert.equal((await call('works/'+id+'/report','POST',{reason:'需检查的测试内容'})).status,200);
    assert.equal((await call('works/'+id,'PATCH',bundle,'',meta)).status,403);
    assert.equal((await call('works/'+id,'PATCH',bundle,token,meta)).status,409);
    assert.equal(objects.size,2);
    // Block both uploads at the same point so they try to publish from the same version.
    let writes=0,release!:()=>void;
    const barrier=new Promise<void>(resolve=>{release=resolve;});
    onWrite=async()=>{if(++writes===2)release();await barrier;};
    const competing=await Promise.all(['1.1','1.1'].map(version=>call('works/'+id,'PATCH',bundle,token,{...meta,version})));
    onWrite=undefined;
    assert.deepEqual(competing.map(response=>response.status).sort(),[200,409]);
    assert.equal(objects.size,3);
    assert.equal((await db.query<{value:number}>('SELECT value FROM storage_usage'))[0].value,bundle.length*2+image.length);
    assert.equal((await (await call('works/'+id)).json()).version,'1.1');
    await db.query('UPDATE storage_usage SET value=891289600');
    assert.equal((await call('works','POST',bundle,token,{...meta,version:'2.0'})).status,429);
    assert.equal((await db.query<{count:number}>('SELECT count(*) AS count FROM works'))[0].count,1);
    assert.equal(objects.size,3);
    const reset={...identity,password:'rotated fixture password',recovery};
    const resetResponse=await call('account/recover','POST',reset);
    assert.equal(resetResponse.status,200);
    const next=await resetResponse.json();
    assert.notEqual(next.recovery,recovery);
    assert.equal((await call('account/recover','POST',reset)).status,401);
    assert.equal((await call('works/'+id,'DELETE',undefined,token)).status,403);
    assert.equal((await call('works/'+id,'DELETE',undefined,next.token)).status,200);
    assert.equal((await (await call('works?mine=1','GET',undefined,next.token)).json()).works.length,0);
    assert.equal((await call('works/'+id+'/download')).status,404);
    await db.query('UPDATE storage_usage SET value=0');
    const standalone=design().levels.find(level=>level.id==='solo')!.project;
    const solution={version:1 as const,design:solutionRevision(standalone),steps:[{actor:1,changes:[]}]};
    const solved=encodeShare(attachSolution(standalone,solution),'level','0.13.0');
    const response=await call('works','POST',solved.bytes,next.token,{...meta,title:'含解法的单关'});
    assert.equal(response.status,201);
    const {id:solvedId}=await response.json();
    const publishedLevel=await (await call('works/'+solvedId)).json();
    assert.equal(publishedLevel.hasSolution,true);
    assert.equal('hasSolution' in publishedLevel.manifest,false);
    const fetched=parseShare(Buffer.from(await (await call('works/'+solvedId+'/download')).arrayBuffer())).design;
    assert.ok(fetched.format==='sinking-star-project');
    assert.deepEqual(solutionFor(fetched),solution);
  }finally{await db.close();}
});

test('v2 preserves legacy authors and enforces device, moderation and message permissions',async()=>{
  const db=localDatabase(),objects=new Map<string,Buffer>(),adminId='b'.repeat(32);
  const api=community(db,{
    get:async key=>objects.get(key)??null,size:async key=>objects.get(key)?.length??null,
    put:async(key,bytes)=>{objects.set(key,bytes);},remove:async key=>{objects.delete(key);},
  },{social:true,admins:adminId});
  async function call(route:string,method='GET',body?:unknown,token?:string,expected=200,metadata?:object){
    const headers=new Headers({'x-sstar-desktop':'1'});
    if(token)headers.set('authorization','Bearer '+token);
    if(body&&!Buffer.isBuffer(body))headers.set('content-type','application/json');
    if(metadata)headers.set('x-work-meta',Buffer.from(JSON.stringify(metadata)).toString('base64'));
    const response=await api(new Request('https://community.test/api/'+route,{
      method,headers,body:Buffer.isBuffer(body)?new Uint8Array(body):body===undefined?undefined:JSON.stringify(body),
    }));
    if(response.status!==expected)assert.fail(method+' '+route+' expected '+expected+', got '+response.status+' '+await response.text());
    return route.includes('/download')?response:response.json();
  }
  try{
    const adminkey='e'.repeat(64);
    await db.query("INSERT INTO accounts(id,username,login,password,recovery) VALUES(?,?,?,'device:','device:')",[adminId,'admin','admin']);
    await db.query('INSERT INTO sessions(token,account,expires) VALUES(?,?,?)',[digest(adminkey),adminId,'2099-01-01']);
    assert.equal((await call('v2/account/session','GET',undefined,adminkey)).admin,true);
    const credentials={username:'关卡设计师',password:'never published password'};
    const legacy=await call('account/signup','POST',credentials);
    const original=await call('v2/account/session','GET',undefined,legacy.token);
    assert.ok(original.legacy);
    const alice=await call('v2/account/migrate','POST',{label:'Device A'},legacy.token);
    assert.equal(alice.id,original.id);
    const member=await call('v2/account/start','POST',{username:'求助者',proof:'a'.repeat(64)});
    const outsider=await call('v2/account/start','POST',{username:'旁观者',proof:'c'.repeat(64)});
    const suggestionRoute='v2/suggestions',suggestion={id:'1'.repeat(32),kind:'workflow',scene:'批量调整坐标',pain:'要逐个选择',expected:'一起移动'};
    assert.deepEqual(await call(suggestionRoute),{items:[],next:null});
    await call(suggestionRoute,'POST',suggestion,undefined,401);
    await call(suggestionRoute,'POST',{...suggestion,kind:'unsupported'},member.token,400);
    await call(suggestionRoute,'POST',{...suggestion,pain:'   '},member.token,400);
    await call(suggestionRoute,'POST',suggestion,member.token,201);
    await call(suggestionRoute,'POST',suggestion,member.token);
    await call(suggestionRoute,'POST',suggestion,outsider.token,409);
    const replyRoute=suggestionRoute+'/'+suggestion.id+'/reply';
    await call(replyRoute,'PATCH',{reply:'可以批量处理'},member.token,403);
    await call(replyRoute,'PATCH',{reply:'可以批量处理'},undefined,401);
    await call(replyRoute,'PATCH',{reply:'已收到，正在评估'},adminkey);
    await call(replyRoute,'PATCH',{reply:'已安排批量处理'},adminkey);
    const {items:publicSuggestions,next}=await call(suggestionRoute);
    assert.equal(next,null);
    assert.equal(publicSuggestions.length,1);
    const {created,repliedAt,...visible}=publicSuggestions[0];
    assert.ok(Date.parse(created)>0&&Date.parse(repliedAt)>0);
    assert.deepEqual(visible,{...suggestion,author:member.username,reply:'已安排批量处理',replyAuthor:'admin'});
    const threaded=await call(suggestionRoute+'?threaded=1');
    assert.equal(threaded.items[0].account,member.id);
    assert.equal(threaded.items[0].replyCount,1);
    const replies=suggestionRoute+'/'+suggestion.id+'/replies';
    assert.equal((await call(replies)).items[0].body,'已安排批量处理');
    assert.equal((await call(replies)).items[0].official,1);
    const rootReply={id:'a6'.repeat(16),body:'楼主补充'};
    const nestedReply={id:'b6'.repeat(16),body:'楼中楼',parent:rootReply.id};
    await call(replies,'POST',rootReply,undefined,401);
    await call(replies,'POST',rootReply,member.token,201);
    await call(replies,'POST',rootReply,member.token);
    await call(replies,'POST',nestedReply,outsider.token,201);
    const second={...suggestion,id:'b7'.repeat(16)};
    await call(suggestionRoute,'POST',second,outsider.token,201);
    await call(suggestionRoute+'/'+second.id+'/replies','POST',{...nestedReply,id:'c6'.repeat(16)},outsider.token,409);
    const remove='v2/suggestion-replies/'+rootReply.id;
    await call(remove,'DELETE',undefined,outsider.token,403);
    await call(remove,'DELETE',undefined,member.token);
    const [placeholder]=(await call(replies)).items.filter((row:{id:string})=>row.id===rootReply.id);
    assert.equal(placeholder.deleted,1);
    assert.equal(placeholder.body,'');
    assert.equal(placeholder.replyCount,1);
    const children=await call(replies+'?thread='+rootReply.id);
    assert.equal(children.items[0].body,nestedReply.body);
    await call(suggestionRoute+'/'+suggestion.id,'DELETE',undefined,outsider.token,403);
    await call(suggestionRoute+'/'+suggestion.id,'DELETE',undefined,adminkey);
    await call(replies,'GET',undefined,undefined,404);
    assert.deepEqual((await call(suggestionRoute)).items.map((row:{id:string})=>row.id),[second.id]);
    await call(suggestionRoute+'?page=251','GET',undefined,undefined,400);
    const alias=await call('v2/account/start','POST',{username:credentials.username,proof:'d'.repeat(64)});
    assert.ok(alias.code&&!alias.token);
    const claim={code:alias.code,proof:'d'.repeat(64)};
    assert.equal((await call('v2/account/claim','POST',claim)).pending,true);
    await call('v2/account/approve','POST',{code:alias.code},outsider.token,404);
    await call('v2/account/approve','POST',{code:alias.code},alice.token);
    await call('v2/account/claim','POST',{...claim,proof:'f'.repeat(64)},undefined,404);
    const paired=await call('v2/account/claim','POST',claim);
    assert.equal(paired.id,original.id);
    const devices=await call('v2/account/devices','GET',undefined,alice.token);
    assert.equal(devices.items.length,2);
    await call('v2/account/revoke','POST',{device:devices.items.find((item:{current:boolean})=>!item.current).id},alice.token);
    assert.equal((await call('v2/account/session','GET',undefined,paired.token)).username,null);
    const browser=await api(new Request('https://community.test/api/v2/account/start',{method:'POST',headers:{origin:'https://community.test','content-type':'application/json'},body:JSON.stringify({username:'browser',proof:'3'.repeat(64)})}));
    assert.match(browser.headers.get('set-cookie')??'',/HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
    assert.equal((await browser.json()).token,undefined);
    const external=await api(new Request('https://community.test/api/v2/account/start',{method:'POST',headers:{origin:'https://elsewhere.test'},body:'{}'}));
    assert.equal(external.status,403);

    const packed=encodeShare(design(),'project','0.11.0',levels),meta={title:'机关展示工程',description:'作者测试作品',version:'1.0',tags:['光学']};
    const {id}=await call('works','POST',packed.bytes,legacy.token,201,meta);
    assert.equal((await call('works/'+id)).authorId,original.id);
    for(const term of ['机关展示','房间','地下房间','机关展示 地下房间','红色回廊 地下房间']){
      assert.equal((await call('v2/catalog?q='+encodeURIComponent(term))).items[0].id,id);
    }
    assert.equal((await call('v2/catalog?scope=levels&q='+encodeURIComponent('机关展示'))).items.length,0);
    assert.equal((await call('v2/catalog?scope=levels&q='+encodeURIComponent('红色回廊 地下房间'))).items[0].id,id);
    assert.equal((await call('v2/catalog?q='+encodeURIComponent('蓝色回廊 地下房间'))).items.length,0);
    assert.equal((await call('v2/catalog?q='+encodeURIComponent('起点 房间'))).items.length,0);
    await call('v2/works/'+id+'/like','POST',{active:true},member.token);
    await call('v2/works/'+id+'/like','POST',{active:true},member.token);
    await call('v2/works/'+id+'/feature','POST',{active:true},outsider.token,403);
    await call('v2/works/'+id+'/feature','POST',{active:true},adminkey);
    assert.equal((await call('v2/catalog?sort=likes&filter=featured')).items[0].stats.likes,1);
    await call('v2/works/'+id+'/bookmark','POST',{active:true},member.token);
    assert.equal((await call('v2/catalog?filter=bookmarks','GET',undefined,member.token)).items[0].id,id);
    assert.equal((await call('v2/catalog?filter=bookmarks','GET',undefined,outsider.token)).items.length,0);
    await call('v2/authors/'+original.id+'/follow','POST',{active:true},member.token);
    assert.equal((await call('v2/catalog?filter=following','GET',undefined,member.token)).items[0].id,id);
    await call('v2/works/'+id+'/watch','POST',{active:true},member.token);
    await call('works/'+id,'PATCH',packed.bytes,alice.token,200,{...meta,version:'1.1'});
    const notes=await call('v2/works/'+id+'/notes');
    assert.deepEqual(notes.items.map((note:{version:string})=>note.version),['1.1','1.0']);
    await call('v2/works/'+id+'/notes','POST',{release:notes.items[0].id,changes:'调整镜面',hint:'用反射',solution:'蓝色开关'},alice.token);
    assert.equal((await call('v2/works/'+id+'/notes')).items[0].hint,'用反射');
    const longNote={release:notes.items[0].id,changes:'改'.repeat(3000),hint:'提'.repeat(1500),solution:'解'.repeat(4000)};
    await call('v2/works/'+id+'/notes','POST',longNote,alice.token);
    assert.equal((await call('v2/works/'+id+'/notes')).items[0].solution.length,4000);
    await call('works/'+id+'/download?level=start&preview=1');
    const fullPreview=await call('works/'+id+'/download?version=1.0&purpose=preview');
    assert.deepEqual(Buffer.from(await fullPreview.arrayBuffer()),packed.bytes);
    assert.equal((await call('v2/works/'+id+'/social')).downloads,0);
    const former=await call('works/'+id+'/download?version=1.0');
    assert.equal(former.headers.get('x-design-sha256'),digest(packed.bytes));
    await call('works/'+id+'/download?level=start');
    await call('works/'+id+'/download?level=start');
    assert.equal((await call('v2/works/'+id+'/social')).downloads,1);

    await call('v2/topics','GET',undefined,undefined,404);
    const commentRoute='v2/works/'+id+'/comments';
    const answer=await call(commentRoute,'POST',{body:'镜面解法',spoiler:true},alice.token,201);
    assert.equal((await call(commentRoute)).items[0].spoiler,1);
    await call(commentRoute,'POST',{body:'已通过',parent:answer.id},member.token,201);
    await call('v2/comments/'+answer.id,'PATCH',{body:'越权修改'},outsider.token,404);
    await call('v2/admin/hide','POST',{id:answer.id,kind:'comment',active:true},adminkey);
    assert.equal((await call(commentRoute)).items[0].body,'');
    assert.ok((await call('v2/notices','GET',undefined,alice.token)).unread>=1);

    const dm={peer:alice.id,body:'只允许收件人看到',work:id,requestId:'8'.repeat(32)};
    const conversation=await call('v2/messages','POST',dm,member.token,201);
    assert.equal((await call('v2/messages','POST',dm,member.token,201)).id,conversation.id);
    await call('v2/messages','POST',{...dm,requestId:'9'.repeat(32)},member.token,409);
    await call('v2/messages/'+conversation.id,'GET',undefined,adminkey,404);
    const incoming=await call('v2/messages/'+conversation.id,'GET',undefined,alice.token);
    assert.equal(incoming.peer,member.id);
    await call('v2/messages/'+conversation.id+'/respond','POST',{accept:true},alice.token);
    const target=String(incoming.items[0].id);
    await call('v2/reports','POST',{kind:'message',target,reason:'违规内容'},outsider.token,404);
    await call('v2/reports','POST',{kind:'message',target,reason:'违规内容'},alice.token);
    assert.equal((await call('v2/admin/reports','GET',undefined,adminkey)).items[0].excerpt.split(' · ')[0],dm.body);
    await call('v2/blocks/'+member.id,'POST',{active:true},alice.token);
    await call('v2/messages/'+conversation.id,'GET',undefined,member.token,404);
    await call('v2/admin/hide','POST',{kind:'work',id,active:true},adminkey);
    await call('v2/works/'+id+'/status','POST',{active:true},alice.token,403);
    assert.equal((await call('v2/catalog?filter=mine','GET',undefined,alice.token)).items[0].active,false);
    await call('works/'+id,'GET',undefined,member.token,404);

    const receipt={proof:'6'.repeat(64)};
    const ticket=await call('v2/support/open','POST',{...receipt,username:original.username,body:'恢复测试账号'});
    const ownerReceipt={...receipt,id:ticket.id};
    await call('v2/support/status','POST',{id:ticket.id,proof:'7'.repeat(64)},undefined,404);
    await call('v2/support/review','POST',{id:ticket.id,approve:true,evidence:'预览核验',reply:'已验证'},outsider.token,403);
    await call('v2/support/review','POST',{id:ticket.id,approve:true,evidence:'预览核验',reply:'已验证'},adminkey);
    assert.equal((await call('v2/support/status','POST',ownerReceipt)).state,'approved');
    const recovered=await call('v2/support/recover','POST',ownerReceipt);
    assert.equal(recovered.id,original.id);
    assert.equal((await call('v2/account/session','GET',undefined,alice.token)).id,null);
    await call('v2/support/recover','POST',ownerReceipt,undefined,404);
  }finally{db.close();}
});

test('suggestion migration preserves an existing official reply as the thread root',async()=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'sstar-suggestion-migrate-'));
  const filename=path.join(folder,'community.sqlite');
  const author='a'.repeat(32),staff='b'.repeat(32),suggestion='c'.repeat(32);
  try{
    const before=new DatabaseSync(filename);
    try{
      for(const migration of (await fs.readdir(new URL('./migrations/',import.meta.url))).filter(name=>/^000[1-5]_/.test(name)).sort()){
        before.exec(await fs.readFile(new URL('./migrations/'+migration,import.meta.url),'utf8'));
      }
      before.exec('PRAGMA user_version=5');
      const account=before.prepare('INSERT INTO accounts(id,username,login,password,recovery) VALUES(?,?,?,?,?)');
      account.run(author,'player','player','legacy','legacy');
      account.run(staff,'staff','staff','legacy','legacy');
      before.prepare(`INSERT INTO community_suggestions(id,account,kind,scene,pain,expected,reply,reply_account,replied_at)
        VALUES(?,?,'workflow','scene','pain','expected','既有官方回复',?,'2026-12-01T01:00:00.000Z')`).run(suggestion,author,staff);
    }finally{before.close();}
    const db=localDatabase(filename);
    try{
      const [reply]=await db.query('SELECT id,parent,thread_root,official,body,account,created FROM community_suggestion_replies');
      assert.deepEqual({...reply},{id:suggestion,parent:null,thread_root:suggestion,official:1,body:'既有官方回复',account:staff,created:'2026-12-01T01:00:00.000Z'});
      const [original]=await db.query('SELECT reply,deleted FROM community_suggestions WHERE id=?',[suggestion]);
      assert.deepEqual({...original},{reply:'既有官方回复',deleted:0});
    }finally{db.close();}
  }finally{await fs.rm(folder,{recursive:true,force:true});}
});

test('v2 migration indexes existing catalogs and keeps legacy sessions and release files',async()=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'sstar-community-upgrade-'));
  const filename=path.join(folder,'catalog.sqlite');
  const account='1'.repeat(32),work='2'.repeat(32),first='3'.repeat(32),latest='4'.repeat(32),token='5'.repeat(64);
  const bundle=encodeShare(design(),'project','0.11.0',levels);
  const title='旧版机关工程',author='旧版作者';
  const manifest=JSON.stringify(bundle.manifest),[root,stages]=searchFields(title,'旧版简介',author,bundle.manifest);
  const objects=new Map<string,Buffer>([['design/'+work+'/'+first,bundle.bytes],['design/'+work+'/'+latest,bundle.bytes]]);
  try{
    const legacy=new DatabaseSync(filename);
    try{
      for(const file of ['0001_community.sql','0002_work_tags.sql','0003_full_images.sql']){
        legacy.exec(await fs.readFile(new URL('./migrations/'+file,import.meta.url),'utf8'));
      }
      legacy.exec('PRAGMA user_version=3');
      legacy.prepare('INSERT INTO accounts(id,username,login,password,recovery) VALUES(?,?,?,?,?)').run(account,author,author,'legacy-password-hash','legacy-recovery-hash');
      legacy.prepare('INSERT INTO sessions(token,account,expires) VALUES(?,?,?)').run(digest(token),account,'2099-01-01');
      legacy.prepare('INSERT INTO works(id,account) VALUES(?,?)').run(work,account);
      const insert=legacy.prepare(`INSERT INTO releases(id,work,previous,version,title,description,manifest,search_root,search_levels,scope,bytes)
        VALUES(?,?,?,?,?,?,?,?,?,'project',?)`);
      insert.run(first,work,null,'1.0',title,'旧版简介',manifest,root,stages,bundle.bytes.length);
      insert.run(latest,work,first,'2.0',title,'旧版简介',manifest,root,stages,bundle.bytes.length);
    }finally{legacy.close();}

    const db=localDatabase(filename);
    try{
      const route=community(db,{
        get:async key=>objects.get(key)??null,size:async key=>objects.get(key)?.length??null,
        put:async(key,bytes)=>{objects.set(key,bytes);},remove:async key=>{objects.delete(key);},
      },{social:true});
      const get=(resource:string,authenticated=false)=>route(new Request('https://community.test/api/'+resource,{
        headers:authenticated?{authorization:'Bearer '+token}:{},
      }));
      assert.deepEqual(await (await get('account/session',true)).json(),{username:author});
      assert.equal((await (await get('v2/account/session',true)).json()).legacy,true);
      const original=(await (await get('works/'+work)).json()) as SharedWork;
      assert.equal(original.authorId,account);
      assert.equal(original.version,'2.0');
      assert.deepEqual((await (await get('v2/catalog?q='+encodeURIComponent(title))).json()).items.map((item:SharedWork)=>item.id),[work]);
      assert.deepEqual((await (await get('v2/works/'+work+'/notes')).json()).items.map((item:{version:string})=>item.version),['2.0','1.0']);
      for(const page of ['works/'+work+'/download','works/'+work+'/download?version=1.0']){
        const response=await get(page);
        assert.equal(response.status,200);
        assert.deepEqual(new Uint8Array(await response.arrayBuffer()),new Uint8Array(bundle.bytes));
      }
      assert.equal(objects.size,2);
    }finally{db.close();}
  }finally{await fs.rm(folder,{recursive:true,force:true});}
});
