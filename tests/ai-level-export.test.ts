import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {aiLevelFormat,aiLevelVersion,parseAiLevelDocument,type AiLevel} from '../src/ai-level';
import {buildAiLevel} from '../src/core/ai-level';
import {exportAiLevel} from '../src/core/ai-level-export';
import {applyProject,buildChanges} from '../src/core/project';
import {validateReferences} from '../src/core/mechanisms';
import {position} from '../src/core/entities';
import {newWorld} from '../src/core/world';
import {nativeQuaternion} from '../src/editor-math';
import {writeAiLevelExport,type AiExportRow} from '../src/main/ai-level-export';
import {importAiLevel} from '../src/main/ai-level-import';
import {DownloadLibrary} from '../src/main/download-library';
import {EditorService} from '../src/main/service';
import type {EntityView,LevelView,Vec3} from '../src/shared';
import type {NativeValue,ObjectField} from '../src/catalog-types';

const model=(type:string,id:number,position:Vec3,mesh:string,values:Record<string,NativeValue>={},yaw=0,scale:Vec3=[1,1,1]):EntityView=>({
  id,type,position,mesh,editable:true,cloneable:true,bytes:0,yaw,rotation:nativeQuaternion(yaw),scale,
  nativeProperties:Object.entries(values).map(([name,value])=>({field:{name} as ObjectField,value})),
});
const view=(entities:EntityView[]):LevelView=>({name:'fixture',manifest:'',typeCount:0,entities});
const hero=model('Guy',1,[3,-2,0],'warrior',{skill_flags:1,turn_order:1,turn_order_id:1});
const linkedObjects:AiLevel['objects']=[
  {type:'skipping_stone',id:'ordinary',at:[1,1,0],speed:'fast'},
  {type:'skipping_stone',id:'reflective',at:[1,2,0],mirrorable:true,speed:'slow',color:'#6080a0'},
  {type:'elevator',at:[0,2,0],topZ:3,facing:'W',start:'top',secondsPerSquare:.06},
  {type:'teleporter',id:'north_pad',at:[0,0,0],target:'south_pad',mode:'fast_travel',discovered:true},
  {type:'teleporter',id:'south_pad',at:[0,3,0],target:'north_pad',mode:'fast_travel',discovered:true},
  {type:'teleporter',id:'small_pad',at:[0,1,0],target:'landing',facing:'S'},
  {type:'teleport_target',id:'landing',at:[3,2,0]},
  {type:'spawner',id:'reset_ordinary',at:[1,1,0],target:'ordinary'},
  {type:'spawner',id:'reset_reflective',at:[1,2,0],target:'reflective'},
  {type:'activator',at:[0,1,0],spawners:['reset_ordinary','reset_reflective'],facing:'N',discovered:false},
  {type:'monster_gate',at:[3,1,0],facing:'DOWN',gateHeight:1.5,inverted:true},
  {type:'beam',at:[2,3,1],color:'red',facing:'UP'},
  {type:'beam',at:[3,3,2],color:'green',facing:'DOWN'},
];

test('v3 校验新增机关的坐标、ID 和多目标引用',()=>{
  const objects:AiLevel['objects']=[{type:'hero',role:'warrior',at:[0,0,0]},...linkedObjects];
  const document={format:aiLevelFormat,version:3,name:'机关索引',size:[4,4],layers:[],objects};
  assert.ok('levels' in parseAiLevelDocument(JSON.stringify(document)));
  const wrong=structuredClone(document);
  Object.assign(wrong.objects[3],{topZ:0});
  Object.assign(wrong.objects[4],{target:'north_pad'});
  Object.assign(wrong.objects[8],{target:'north_pad_missing'});
  Object.assign(wrong.objects[10],{spawners:['reset_ordinary','reset_ordinary']});
  const result=parseAiLevelDocument(JSON.stringify(wrong));
  assert.ok('issues' in result);
  assert.deepEqual(result.issues.map(issue=>issue.path),
    ['$.objects[3].topZ']);
  Object.assign(wrong.objects[3],{topZ:3});
  const references=parseAiLevelDocument(JSON.stringify(wrong));
  assert.ok('issues' in references);
  assert.deepEqual(references.issues.map(issue=>issue.path),['$.objects[4].target','$.objects[8].target','$.objects[10].spawners']);
});

test('AI v3 导出保留坐标轴、重叠、分组、反向门闸、斜向和四分格',()=>{
  const converted=exportAiLevel('立体测试',{
    ...view([hero,
      model('Guy',2,[4,-2,0],'thief',{skill_flags:4,turn_order:0,turn_order_id:1}),
      model('Gate',3,[4,-2,0],'gate',{flavor:'15',notted:true,sideways:true,height:1},180),
      model('Switch',4,[4.25,-2.25,0],'switch',{flavor:'15'},0,[.5,.5,.5]),
      model('Promesst_Light',5,[3,-2,1],'beam',{color:0},45),
      model('Mirror',6,[3,-2,0],'mirror',{is_magic:true,is_vertical:true},135),
      model('Door',7,[4,-3,0],'door'),
      model('Teleporter',8,[999,999,0],'teleporter'),
    ]),
    terrain:[{x:3,y:-3,z:0,colors:{4:'#aabbcc'},materials:{4:'Brick_A'}},{x:4,y:-3,z:1}],
    waters:[{id:9,x:3,y:-3,z:-2.1,gridZ:-2,width:2,height:1,cells:[9,0]}],
  });
  assert.ok(converted.level);
  assert.deepEqual(converted.level.size,[2,2]);
  assert.deepEqual(converted.level.layers,[{z:-2,water:['..','N.']},{z:0,solid:['..','#.']},{z:1,solid:['..','.#']}]);
  assert.deepEqual(converted.level.objects,[
    {type:'hero',role:'thief',at:[1,0,0],group:'group_1'},{type:'hero',role:'warrior',at:[0,0,0],group:'group_1'},
    {type:'gate',channel:'channel_1',inverted:true,facing:'E',at:[1,0,0]},{type:'switch',channel:'channel_1',at:[1,0,0],scale:.5,slot:'SE'},
    {type:'beam',color:'red',facing:'NE',at:[0,0,1]},{type:'magic_mirror',facing:'E',reflection:'up',rotate45:true,at:[0,0,0]},
    {type:'exit',at:[1,1,0]},
  ]);
  assert.deepEqual(converted.level.terrainColors?.cells,[{at:[0,1,0],surface:'floor',color:'#aabbcc'}]);
  assert.ok(converted.notes.some(note=>note.includes('Teleporter')));
  assert.ok(converted.notes.some(note=>note.includes('地形材质')));
  assert.ok('levels' in parseAiLevelDocument(JSON.stringify(converted.level)));
  assert.equal(exportAiLevel('没有主角',view([])).level,undefined);
});

test('超过 20 关仍导出一份可导入的 JSON，输出报告并保留同名报告',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sstar-ai-export-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'组.ai-levels.json'),other=path.join(dir,'组.conversion.md');
  await fs.writeFile(other,'此前的报告');
  const sample=exportAiLevel('试例',view([hero])).level!;
  const rows:AiExportRow[]=Array.from({length:23},(_,i)=>({id:'a'+i,title:'关'+i,level:{...sample,name:'关'+i},notes:[]}));
  rows.push({id:'skipped',title:'空场景',notes:['缺少角色']});
  const result=await writeAiLevelExport(file,rows,async(name,text)=>{await fs.writeFile(name,text);});
  assert.equal(result.levelCount,23);
  assert.equal(result.files,2);
  assert.equal(await fs.readFile(other,'utf8'),'此前的报告');
  assert.deepEqual((await fs.readdir(dir)).filter(name=>name.endsWith('.json')),['组.ai-levels.json']);
  const parsed=parseAiLevelDocument(await fs.readFile(file,'utf8'));
  assert.ok('levels' in parsed);
  assert.deepEqual(parsed.levels.map(row=>row.level.name),rows.slice(0,23).map(row=>row.title));
  assert.match(await fs.readFile(result.reportPath!,'utf8'),/空场景.*\n\n跳过此关/);
  const none=await writeAiLevelExport(path.join(dir,'none.json'),[rows.at(-1)!],async()=>assert.fail('不能写入空关卡文件'));
  assert.equal(none.levelCount,0);
  assert.equal(none.path,none.reportPath);
});

const game=process.env.SINKING_STAR_GAME;
test('自制 23 关经真实导出入口生成一份 v3 并重新导入关卡库',{skip:!game},async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sstar-ai-export-native-'));
  const service=new EditorService(dir);
  t.after(async()=>{await service.assets?.dispose();await fs.rm(dir,{recursive:true,force:true});});
  const {build}=await service.connect(game!);
  const catalog=await service.objectCatalog();
  const level:AiLevel={format:aiLevelFormat,version:aiLevelVersion,name:'组内自制谜题',size:[4,4],
    layers:[{z:0,solid:['####','####','####','####']},{z:-1,water:['....','..E.','....','....']}],
    objects:[{type:'hero',role:'warrior',group:'pair',at:[0,0,0]},{type:'hero',role:'thief',group:'pair',at:[1,0,0]},
      {type:'gate',channel:'blue',inverted:true,facing:'N',at:[2,1,0]},{type:'switch',channel:'blue',at:[2,1,0]},
      {type:'rock',at:[2,1,0],color:'#44aadd'},{type:'exit',at:[3,3,0]},...linkedObjects],channels:{blue:'#22aacc'}};
  const design=buildAiLevel(level,'ai_source',catalog,service.pkg,service.codec!);
  const codec=service.codec!,file=applyProject(service.pkg,design,codec);
  assert.deepEqual(validateReferences(codec,file),[]);
  const records=(type:string)=>file.records.filter(row=>row.type===type);
  const lift=records('Elevator_Platform')[0],stairs=records('Stairs');
  assert.deepEqual([codec.get(lift,'bottom_owner'),codec.get(lift,'top_owner')],stairs.map(row=>row.id));
  assert.deepEqual(stairs.map(row=>[codec.get(row,'platform_id'),codec.get(row,'other_end_id')]),
    [[lift.id,stairs[1].id],[lift.id,stairs[0].id]]);
  assert.deepEqual([position(stairs[0])?.[2],position(stairs[1])?.[2],position(lift)?.[2]],[0,3,3]);
  const pads=records('Teleporter'),landing=records('Marker').find(row=>row.id===codec.get(pads[2],'target_id'));
  assert.ok(landing);
  assert.deepEqual(pads.slice(0,2).map(row=>codec.get(row,'target_id')),[pads[1].id,pads[0].id]);
  const spawners=records('Spawner'),activation=records('Activator')[0];
  assert.deepEqual([codec.get(activation,'spawner_1'),codec.get(activation,'spawner_2')],spawners.map(row=>row.id));
  assert.deepEqual(spawners.map(row=>{
    const target=file.records.find(record=>record.id===codec.get(row,'spawned_entity_id'))!;
    assert.equal(codec.get(target,'transmute_spawner_source_id'),row.id);
    return [codec.get(target,'properties'),codec.get(target,'speed_mod')];
  }),[[2,1],[3,2]]);
  assert.ok(records('Gate').some(row=>codec.get(row,'is_monster_gate')&&codec.get(row,'height')===1.5));
  assert.deepEqual(records('Promesst_Light').map(row=>[Boolean(codec.get(row,'vertical_up')),Boolean(codec.get(row,'vertical_down'))]),[[true,false],[false,true]]);
  const manifest=buildChanges(service.pkg,design,codec).get('data-common/ai_source.level_manifest')!.toString();
  for(const mesh of ['GAME_SKIP_Stone_A','GAME_SKIP_Stone_Mirrorable_A','GAME_PROM_Elevator_Pad_A','GAME_PROM_Elevator_Frame_Top_A',
    'GAME_PROM_Elevator_Frame_Bottom_A','GAME_OVER_Reset_B','GAME_OVER_Spawner_A','GAME_OVER_Reset_A',
    'GAME_SOKO_Gate_Glyph_Monster_A_Down','GAME_PROM_Laser_Base_Up','GAME_PROM_Laser_Base_Down'])assert.ok(manifest.split('\n').includes(mesh),mesh);
  const world=newWorld(catalog.sourceHash,build);
  world.levels=Array.from({length:23},(_,i)=>({
    id:'source_'+i,title:i===0?level.name:'自制关 '+(i+1),project:{...design,name:'ai_source_'+i},
  }));
  const target=path.join(dir,'自制组.ai-levels.json');
  const result=await service.exportDesign({project:world,format:'ai-v3',scope:{mode:'subset',levelIds:world.levels.map(({id})=>id)}},target);
  assert.equal(result.levelCount,23,result.reportPath?await fs.readFile(result.reportPath,'utf8'):undefined);
  const document=await fs.readFile(target,'utf8');
  const parsed=parseAiLevelDocument(document);
  assert.ok('levels' in parsed);
  const first=parsed.levels[0].level;
  assert.ok(first.version===3);
  assert.deepEqual(first.layers.map(({z,solid,water})=>({z,solid,water})),[...level.layers].sort((a,b)=>a.z-b.z).map(({z,solid,water})=>({z,solid,water})));
  assert.deepEqual(first.terrainColors,{floor:'#dedfda',wall:'#bfc6c9'});
  assert.ok(first.objects.some(x=>x.type==='gate'&&x.facing==='N'&&x.inverted));
  assert.ok(first.objects.some(x=>x.type==='rock'&&x.color==='#44aadd'));
  for(const type of new Set(linkedObjects.map(object=>object.type))){
    assert.equal(first.objects.filter(object=>object.type===type).length,linkedObjects.filter(object=>object.type===type).length,type);
  }
  assert.ok(first.objects.some(x=>x.type==='beam'&&x.facing==='UP'));
  assert.ok(first.objects.some(x=>x.type==='beam'&&x.facing==='DOWN'));
  const activationAgain=first.objects.find(x=>x.type==='activator');
  assert.ok(activationAgain?.spawners.length===2&&activationAgain.spawners.every(id=>first.objects.some(x=>x.type==='spawner'&&x.id===id)));
  const library=new DownloadLibrary(dir);
  const imported=await importAiLevel(document,async()=>service,library,'test');
  assert.equal(imported.issues,undefined,JSON.stringify(imported.issues));
  assert.deepEqual(imported.items.map(row=>row.name),world.levels.map(row=>row.title));
});
