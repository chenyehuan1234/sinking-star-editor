import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {aiLevelFormat,aiLevelTopology,aiLevelVersion,aiNativeGridCorner,parseAiLevelDocument,type AiLevel} from '../src/ai-level';
import {buildAiLevel} from '../src/core/ai-level';
import {exportAiLevel} from '../src/core/ai-level-export';
import {applyProject,buildChanges,levelView} from '../src/core/project';
import {validateReferences} from '../src/core/mechanisms';
import {position} from '../src/core/entities';
import {newWorld} from '../src/core/world';
import {nativeQuaternion} from '../src/editor-math';
import {gateEntityDirection} from '../src/gate-config';
import {roomPowerObjects} from '../src/room-power';
import {wrapScreenPoint} from '../src/screen-wrapping';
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
  {type:'skipping_stone',id:'ordinary',at:[1,1,0],speed:'fast',flipTarget:true,noRubble:true},
  {type:'skipping_stone',id:'reflective',at:[1,2,0],mirrorable:true,speed:'slow',color:'#6080a0'},
  {type:'elevator',at:[0,2,0],topZ:3,facing:'W',start:'top',secondsPerSquare:.06},
  {type:'teleporter',id:'north_pad',at:[0,0,0],target:'south_pad',mode:'fast_travel',discovered:true},
  {type:'teleporter',id:'south_pad',at:[0,3,0],target:'north_pad',mode:'fast_travel',discovered:true},
  {type:'teleporter',id:'small_pad',at:[0,1,0],target:'landing',facing:'S'},
  {type:'teleport_target',id:'landing',at:[3,2,0]},
  {type:'spawner',id:'reset_ordinary',at:[1,1,0],target:'ordinary'},
  {type:'spawner',id:'reset_reflective',at:[1,2,0],target:'reflective'},
  {type:'activator',at:[0,1,0],spawners:['reset_ordinary','reset_reflective','reset_tree'],facing:'N',discovered:false},
  {type:'monster_gate',at:[3,1,0],facing:'DOWN',gateHeight:1.5,inverted:true},
  {type:'beam',at:[2,3,1],color:'red',facing:'UP'},
  {type:'beam',at:[3,3,2],color:'green',facing:'DOWN'},
  {type:'tree',id:'oak',at:[1,3,1]},
  {type:'spawner',id:'reset_tree',at:[1,3,1],target:'oak'},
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
  assert.deepEqual(converted.level.origin,[3,-2]);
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

test('v3 保留格边和机关状态，省略栅栏变种、编辑分组和门闸高度转换报告',()=>{
  const converted=exportAiLevel('格边与出口',view([hero,
    {...model('Group',80,[50,50,0],'',{transform_group:true}),position:null},
    model('Fence',81,[-3.25,-2.5,1.5],'GAME_PROM_Bars_Straight_AB',{blocking:false},90),
    model('Fence',82,[-3,-3,1],'GAME_PROM_Bars_Ground_Bent_A',{is_floor:true,blocks_flat_things_above:true},270),
    model('Gate',83,[-3,-2,1],'tall_gate',{height:1.5,open:true,notted:true}),
    model('Gate',84,[-2,-2,1],'tall_monster_gate',{height:1.5,is_monster_gate:true}),
    model('Door',85,[-1,-3.25,1.5],'door',{open:false,enabled_state:2}),
    model('Door',86,[0,-2,0],'door'),
  ]));
  assert.ok(converted.level);
  assert.deepEqual(converted.notes,[]);
  assert.deepEqual(converted.level.origin,[-3,-2]);
  assert.equal(converted.level.zeroChannel,'channel_1');
  assert.deepEqual(converted.level.objects.slice(1),[
    {type:'fence',edge:'N',blocking:false,at:[0,0,1.5],offset:[-.25,.5]},
    {type:'floor_fence',facing:'S',blocksFlatAbove:true,at:[0,1,1]},
    {type:'gate',channel:'channel_1',facing:'DOWN',inverted:true,initialOpen:true,at:[0,0,1]},
    {type:'monster_gate',facing:'DOWN',at:[1,0,1]},
    {type:'exit',initialOpen:false,state:'broken_hard',at:[2,1,1.5],offset:[0,.25]},
    {type:'exit',at:[3,0,0]},
  ]);
  const parsed=parseAiLevelDocument(JSON.stringify(converted.level));
  assert.ok('levels' in parsed);
  const old=structuredClone(converted.level);
  for(const object of old.objects)if(object.type==='gate'||object.type==='monster_gate')object.gateHeight=1.5;
  const oldParsed=parseAiLevelDocument(JSON.stringify(old));
  assert.ok('levels' in oldParsed);
  for(const object of oldParsed.levels[0].level.objects)if(object.type==='gate'||object.type==='monster_gate')assert.equal(object.gateHeight,1);
  const invalid=parseAiLevelDocument(JSON.stringify({...converted.level,origin:[1.25,0],zeroChannel:'missing',
    objects:[...converted.level.objects,{type:'switch',at:[0,0,0],channel:'channel_1',scale:.5,slot:'SE',offset:[.7,0]}]}));
  assert.ok('issues' in invalid);
  assert.deepEqual(new Set(invalid.issues.map(issue=>issue.path)),new Set(['$.origin','$.zeroChannel','$.objects[7].offset']));
});

test('v3 忽略未被引用的空标记，保留真实落点和缺失的玩法脚本提示',()=>{
  const converted=exportAiLevel('落点与标记',view([hero,model('Door',100,[4,-2,0],'door'),
    {...model('Marker',101,[50,50,0],'GAME_EX_CamControl_A'),position:null},
    model('Marker',102,[50,50,0],'GAME_EX_CamControl_A',{script_name:'camera_z_lock'}),
    model('Marker',103,[50,50,0],'GAME_EX_CamControl_A',{script_name:'example_gameplay_trigger'}),
    model('Marker',104,[50,50,0],'GAME_EX_CamControl_A',{script_name:'script_on_landing'}),
    model('Marker',105,[4,-2,0],'GAME_EX_CamControl_A'),
    model('Teleporter',106,[3,-2,0],'teleporter',{target_id:104}),
    model('Teleporter',107,[3,-2,0],'teleporter',{target_id:105}),
  ]));
  assert.ok(converted.level);
  assert.deepEqual(converted.level.size,[2,1]);
  assert.deepEqual(converted.level.objects.filter(object=>object.type==='teleport_target').map(object=>object.id),['object_105']);
  assert.deepEqual(converted.level.objects.filter(object=>object.type==='teleporter').map(object=>object.target),['object_105']);
  assert.deepEqual(converted.notes,[
    '#103 Marker：原生脚本标记需手工恢复：example_gameplay_trigger',
    '#104 Marker：传送落点包含原生脚本或脚本目标，已跳过',
    '#106 teleporter：存在无法转换的机关目标，已跳过。',
  ]);
});

test('v3 同频道使用门闸配色，外观差异不写进转换报告',()=>{
  const converted=exportAiLevel('机关配色',view([hero,model('Door',110,[4,-2,0],'door'),
    {...model('Switch',111,[3,-2,0],'switch',{flavor:'20'}),tint:[0,0,1]},
    model('Gate',112,[4,-2,0],'gate',{flavor:'20','force_field_color.x':1,'force_field_color.y':0,'force_field_color.z':0}),
    model('Gate',113,[4,-2,0],'gate',{flavor:'20','force_field_color.x':0,'force_field_color.y':1,'force_field_color.z':0}),
  ]));
  assert.ok(converted.level);
  assert.deepEqual(converted.level.channels,{channel_1:'#ff0000'});
  assert.deepEqual(converted.notes,[]);
});

test('v3 保留分屏网格、原生房间起点和楼层，校验边距及高度分界',()=>{
  const level=view([hero,model('Door',120,[4,-2,0],'door')]);
  level.camera={perScreen:true,screenSize:[4,3],origin:[2,-6],margins:[1,0],controls:[],regions:[],layered:true,
    layers:[{kind:'ground',baseZ:0},{kind:'underground',boundaryZ:-2,baseZ:-10},{kind:'sky',boundaryZ:3,baseZ:7}]};
  const converted=exportAiLevel('规则分屏',level);
  assert.ok(converted.level?.splitScreen&&converted.level.origin);
  assert.deepEqual(converted.level.splitScreen,{size:[4,3],origin:[-1,2],margins:[1,0],
    floors:{groundZ:0,underground:{boundaryZ:-2,baseZ:-10},sky:{boundaryZ:3,baseZ:7}}});
  assert.deepEqual(aiNativeGridCorner(converted.level.splitScreen,converted.level.origin),level.camera.origin);
  assert.deepEqual(converted.notes,[]);
  assert.ok('levels' in parseAiLevelDocument(JSON.stringify(converted.level)));
  const wrong={...converted.level,splitScreen:{...converted.level.splitScreen,origin:[0,20000],margins:[101,0],
    floors:{groundZ:0,underground:{boundaryZ:2,baseZ:-10},sky:{boundaryZ:1,baseZ:7}}}};
  const validation=parseAiLevelDocument(JSON.stringify(wrong));
  assert.ok('issues' in validation);
  assert.deepEqual(validation.issues.map(issue=>issue.path),['$.splitScreen.origin','$.splitScreen.margins','$.splitScreen.floors']);
  level.camera.regions.push({id:122,kind:-1,category:'height-lock',position:[4,-2,0],extents:[2,2,2],cameraId:0});
  assert.deepEqual(exportAiLevel('观察高度区域',level).notes,[
    '**分屏与宝石供能**　已保留每屏 4×3 格的房间网格、起点与边距及有效楼层设置。',
    '原版总览、视角卷轴或特殊镜头区域需手工恢复。',
  ]);
});

test('V3 保留无碎片方块，将教程的独立解锁球转为出口并合并剧情提示',()=>{
  const unlock=model('Overworld_Unlock',150,[5,-2,0],'GAME_OVER_Unlock_Sphere');
  const level=view([hero,model('Artifact',151,[3,-2,0],'GAME_PROM_Wand_A',{kind:0,major:true}),
    model('Rock',152,[4,-2,0],'rock',{properties:256}),
    model('Rock',153,[4,-3,0],'stone',{properties:259,speed_mod:1}),
    model('Marker',154,[30,30,0],'marker',{script_name:'bark'}),
    model('Marker',155,[30,30,0],'marker',{script_name:'enable_other_bark_marker'}),
    model('Marker',156,[30,30,0],'marker',{script_name:'feed_me'}),
    model('Baby_Dragon',157,[30,30,0],'baby'),model('Egg',158,[30,30,0],'egg'),
    model('Fog_Of_War',159,[30,30,0],'fog'),model('Wrapping_Mask',160,[30,30,0],'mask'),unlock]);
  const {level:converted,notes}=exportAiLevel('原版教程',level);
  assert.ok(converted);
  assert.deepEqual(converted.objects.slice(1),[
    {type:'artifact',kind:'wand',at:[0,0,0]},{type:'rock',noRubble:true,at:[1,0,0]},
    {type:'skipping_stone',mirrorable:true,speed:'fast',noRubble:true,at:[1,1,0]},{type:'exit',at:[2,0,0]},
  ]);
  assert.deepEqual(notes,['原版剧情与进度对象未转换：神器取得剧情、喂食脚本、幼龙、龙蛋。','原版世界解锁球已按本关出口导出。']);
  assert.ok('levels' in parseAiLevelDocument(JSON.stringify(converted)));
  level.entities.push(model('Door',161,[6,-2,0],'door'));
  assert.deepEqual(exportAiLevel('有正式出口',level).level!.objects.filter(o=>o.type==='exit').map(o=>o.at),[[3,0,0]]);
  level.entities.pop();
  unlock.nativeProperties=model('Overworld_Unlock',150,[5,-2,0],'GAME_OVER_Unlock_Sphere',{bark_name:'progress_marker'}).nativeProperties;
  assert.ok(exportAiLevel('有台词的进度点',level).level?.objects.every(o=>o.type!=='exit'));
});

test('V3 地图循环支持开关和精确范围，分屏接缝不齐只提示',()=>{
  const initial:AiLevel={format:aiLevelFormat,version:3,name:'循环测试',size:[12,8],origin:[-2,3],
    splitScreen:{size:[6,4]},layers:[{z:0,solid:['#'.repeat(12),...Array(7).fill('.'.repeat(12))]}],
    objects:[{type:'hero',role:'warrior',at:[0,0,0]},{type:'exit',at:[11,7,0]}],wrapping:true};
  const read=(level:unknown)=>parseAiLevelDocument(JSON.stringify(level));
  const automatic=read(initial);
  assert.ok('levels' in automatic);
  assert.deepEqual(automatic.warnings,[]);
  assert.deepEqual(aiLevelTopology(automatic.levels[0].level),{
    wrapping:true,corner:[-2,-4,-3],size:[12,8,6],wrappingOverride:0,forceWrappingOverride:false,
  });
  const off=read({...initial,wrapping:false});
  assert.ok('levels' in off);
  assert.equal(aiLevelTopology(off.levels[0].level),undefined);
  const misaligned=read({...initial,splitScreen:{size:[5,4]}});
  assert.ok('levels' in misaligned);
  assert.equal(misaligned.warnings[0]?.path,'$.wrapping');
  const invalid=read({...initial,wrapping:{origin:[0,0,-1],size:[12,8,129]}});
  assert.ok('issues' in invalid);
  assert.equal(invalid.issues[0]?.path,'$.wrapping');
  const precise=read({...initial,wrapping:{origin:[-2,-1,-4],size:[18,12,8],wrappingOverride:5,forceWrappingOverride:true}});
  assert.ok('levels' in precise);
  const topology=aiLevelTopology(precise.levels[0].level);
  assert.deepEqual(topology,{wrapping:true,corner:[-4,-7,-4],size:[18,12,8],wrappingOverride:5,forceWrappingOverride:true});
  const source=view([hero,model('Door',170,[4,-2,0],'door')]);
  source.topology={...topology!,perScreen:false,maskCount:1};
  const output=exportAiLevel('精确循环',source);
  assert.ok(output.level?.wrapping);
  assert.deepEqual(aiLevelTopology(output.level),topology);
  assert.deepEqual(output.notes,['原版循环边界遮罩需手工恢复。']);
});

test('v3 保留玩法树木和原生树根引用，拒绝根部关联到其它物件',()=>{
  const converted=exportAiLevel('玩法树木',view([hero,model('Door',130,[4,-2,0],'door'),
    model('Tree',131,[4,-3,1],'FOL_TROP_Impenetrable_E'),
    model('Tree',132,[4,-4,0],'FOL_TROP_Impenetrable_B'),
    model('Fence',133,[4,-3,0],'GAME_PROM_Bars_Straight_C_Short',{belongs_to_tree:131},90),
  ]));
  assert.ok(converted.level);
  assert.deepEqual(converted.notes,[]);
  assert.deepEqual(converted.level.objects.slice(2),[
    {type:'tree',id:'object_131',at:[1,1,1]},
    {type:'tree',at:[1,2,0]},
    {type:'fence',edge:'N',at:[1,1,0],rootOf:'object_131'},
  ]);
  assert.ok('levels' in parseAiLevelDocument(JSON.stringify(converted.level)));
  const invalid=structuredClone(converted.level);
  invalid.objects[0].id='wrong_target';
  const root=invalid.objects[4];
  assert.ok(root.type==='fence');
  root.rootOf='wrong_target';
  const result=parseAiLevelDocument(JSON.stringify(invalid));
  assert.ok('issues' in result);
  assert.equal(result.issues[0].path,'$.objects[4].rootOf');
});

test('V3 保留飞石时序、非循环边界和简化后的存档点关联',()=>{
  const topology={corner:[1,-9,-2] as Vec3,size:[8,11,4] as Vec3,
    wrapping:false,wrappingOverride:0,forceWrappingOverride:false,perScreen:false,maskCount:0};
  const source={
    ...view([
      model('Guy',12,[4,-2,0],'castaway_alt',{skill_flags:2,turn_order:1}),
      model('Guy',11,[3,-2,0],'castaway',{skill_flags:2,turn_order:0}),
      model('Lily',13,[3,-3,-1],'lily',{movement_group:'going_right_duo',moving_direction:1}),
      model('Rock',14,[4,-3,-1],'stone',{properties:10}),
      model('Checkpoint',15,[3,-2,0],'checkpoint'),
      model('Checkpoint',16,[4,-2,0],'checkpoint',{kind:1,secondary_to:15,secret:true}),
      model('Checkpoint',17,[5,-2,0],'checkpoint',{disable_proc:1}),
      model('Checkpoint',18,[5,-2,0],'checkpoint',{kind:1,secondary_to:17}),
      model('Checkpoint',19,[5,-2,0],'checkpoint',{story:'native_only'}),
      {...model('Checkpoint',20,[6,-2,0],'checkpoint'),nativeProperties:undefined},
      model('Checkpoint',21,[5,-2,0],'checkpoint',{kind:1,secondary_to:20}),
      model('Checkpoint',22,[5,-2,0],'checkpoint',{kind:2,require_proc:3}),
    ]),
    topology,levelSettings:{skipInterval:Math.fround(.15),lilyInterval:.25,lilyStart:0,roverInterval:Math.fround(.6)},
  };
  const {level,notes}=exportAiLevel('飞石机关',source);
  assert.ok(level);
  assert.deepEqual(level.timing,{skipInterval:.15,lilyInterval:.25,lilyStart:0});
  assert.deepEqual(aiLevelTopology(level),{corner:topology.corner,size:topology.size,wrapping:false,wrappingOverride:0,forceWrappingOverride:false});
  assert.deepEqual(level.objects,[
    {type:'hero',role:'castaway',at:[0,0,0]},{type:'hero',role:'castaway',at:[1,0,0]},
    {type:'lily',movingDirection:'E',movementGroup:'going_right_duo',at:[0,1,-1]},
    {type:'skipping_stone',flipTarget:true,at:[1,1,-1]},
    {type:'checkpoint',id:'object_15',at:[0,0,0]},
    {type:'checkpoint',id:'object_16',secondaryTo:'object_15',hidden:true,at:[1,0,0]},
    {type:'checkpoint',id:'object_17',at:[2,0,0]},
    {type:'checkpoint',id:'object_18',secondaryTo:'object_17',at:[2,0,0]},
    {type:'checkpoint',id:'object_19',at:[2,0,0]},
    {type:'checkpoint',id:'object_21',at:[2,0,0]},
    {type:'checkpoint',id:'object_22',hidden:true,at:[2,0,0]},
  ]);
  assert.ok(notes.some(note=>note.startsWith('3 个原版检查点已转换')));
  assert.ok(notes.some(note=>note.startsWith('1 个找不到主点')));
  assert.ok(notes.some(note=>note.includes('#20 Checkpoint：缺少可用的原生属性或坐标')));
  assert.ok(notes.some(note=>note.includes('没有可转换的出口')));
  const read=(value:unknown)=>parseAiLevelDocument(JSON.stringify(value));
  assert.ok('levels' in read(level));
  assert.ok('issues' in read({...level,wrapping:level.bounds}));
  const invalid=read({...level,timing:{skipInterval:0,roomGlow:1},objects:[
    ...level.objects,{type:'checkpoint',at:[0,0,0],secondaryTo:'object_16'},
  ]});
  assert.ok('issues' in invalid);
  assert.ok(invalid.issues.some(({path})=>path==='$.timing.skipInterval'));
  assert.ok(invalid.issues.some(({path})=>path==='$.timing.roomGlow'));
  const chained=read({...level,objects:[...level.objects,{type:'checkpoint',at:[0,0,0],secondaryTo:'object_16'}]});
  assert.ok('issues' in chained);
  assert.equal(chained.issues[0].path,`$.objects[${level.objects.length}].secondaryTo`);
});

test('航行关从目的地船或返程目标生成船形出口，排除起点船和宝藏',()=>{
  const arrival=model('Boat',90,[3,-1,0],'GAME_SKIP_Ship_B');
  const destination=model('Boat',91,[6,-1,0],'GAME_SKIP_Ship_B',{identity:1},180);
  const goal=model('Impeller',92,[3,-5,0],'return');
  const treasure=model('Treasure',93,[4,-2,0],'treasure',{treasure_index:1});
  const source={...view([hero,arrival,destination,goal,treasure]),
    terrain:[{x:6,y:-2,z:0},{x:3,y:-5,z:0}]};
  const getExits=(entities:EntityView[])=>exportAiLevel('航行关',{...source,entities}).level!.objects.filter(o=>o.type==='exit');
  assert.deepEqual(getExits(source.entities),[{type:'exit',appearance:'boat',facing:'W',at:[3,0,0]}]);
  assert.deepEqual(getExits([hero,arrival,goal,treasure]),[{type:'exit',appearance:'boat',facing:'E',at:[0,3,0]}]);
  assert.deepEqual(getExits([...source.entities,model('Door',94,[3,-5,0],'GAME_SOKO_Exit_A')]),[{type:'exit',at:[0,3,0]}]);
  const result=exportAiLevel('航行关',source);
  assert.ok('levels' in parseAiLevelDocument(JSON.stringify(result.level)));
  assert.ok(result.notes.every(note=>!(/Treasure|缺少出口|草稿/.test(note))));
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
  const level:AiLevel={format:aiLevelFormat,version:aiLevelVersion,name:'组内自制谜题',size:[4,4],origin:[-5,9],zeroChannel:'blue',
    timing:{skipInterval:.15,lilyInterval:.25,lilyStart:0},
    wrapping:{origin:[-1,-2,-3],size:[6,6,9],wrappingOverride:3,forceWrappingOverride:true},
    splitScreen:{size:[2,3],origin:[-1,1],margins:[1,0],floors:{
      groundZ:0,underground:{boundaryZ:-.5,baseZ:-1},sky:{boundaryZ:1.5,baseZ:2},
    }},
    layers:[{z:0,solid:['####','####','####','####']},{z:-1,water:['....','..E.','....','....']}],
    objects:[{type:'hero',role:'warrior',group:'pair',at:[0,0,0]},{type:'hero',role:'thief',group:'pair',at:[1,0,0]},
      {type:'hero',role:'druid',at:[1,2,0]},
      {type:'lily',at:[2,1,-1],movementGroup:'north_pair',movingDirection:'N'},
      {type:'lily',at:[3,1,-1],movementGroup:'north_pair'},
      {type:'checkpoint',at:[1,2,0],secondaryTo:'start_check',hidden:true},
      {type:'checkpoint',at:[1,1,0],id:'start_check'},
      {type:'gate',channel:'blue',inverted:true,facing:'N',initialOpen:true,at:[2,1,0]},{type:'switch',channel:'blue',at:[2,1,0]},
      {type:'fence',edge:'W',at:[2,1,0],blocking:false},{type:'floor_fence',at:[3,2,1],blocksFlatAbove:true},
      {type:'fence',edge:'S',at:[1,3,0],rootOf:'oak'},
      {type:'gem_slot',at:[2,3,1]},{type:'gem_slot',at:[2,3,2]},{type:'gem_slot',at:[2,1,-1]},
      {type:'rock',at:[2,1,0],offset:[.125,-.25],color:'#44aadd'},{type:'exit',at:[3,3,0],appearance:'boat',facing:'N'},
      {type:'exit',at:[3,2,.5],initialOpen:false,state:'broken_soft'},...linkedObjects],channels:{blue:'#22aacc'}};
  const design=buildAiLevel(level,'ai_source',catalog,service.pkg,service.codec!);
  const fenceOp=design.operations.find(op=>op.kind==='prefab'&&op.values?.is_floor===false)!;
  assert.ok(fenceOp.kind==='prefab');
  const endGate=design.operations.find(op=>op.kind==='prefab'&&op.values?.notted&&op.values?.height===1&&op.values?.open===false)!;
  assert.ok(endGate.kind==='prefab');
  design.operations.push({kind:'properties',id:fenceOp.id,values:{mesh:'GAME_PROM_Bars_Straight_AB'}},
    {kind:'properties',id:endGate.id,values:{height:1.5}});
  const codec=service.codec!,file=applyProject(service.pkg,design,codec);
  assert.deepEqual(validateReferences(codec,file),[]);
  const beforeView=levelView(service.pkg,design.template,file,codec);
  assert.ok(beforeView.camera?.perScreen);
  assert.deepEqual(beforeView.camera.origin,[-6,6]);
  assert.deepEqual(beforeView.camera.screenSize,[2,3]);
  assert.deepEqual(beforeView.camera.margins,[1,0]);
  assert.ok(beforeView.topology?.wrapping);
  assert.deepEqual(beforeView.topology.corner,[-6,6,-3]);
  assert.deepEqual(beforeView.topology.size,[6,6,9]);
  assert.deepEqual(wrapScreenPoint([-7,12,1],beforeView.topology),[-1,6,1]);
  assert.deepEqual(beforeView.camera.layers?.map(({kind,boundaryZ,baseZ})=>[kind,boundaryZ,baseZ]),
    [['underground',-.5,-1],['ground',undefined,0],['sky',1.5,2]]);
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
  assert.deepEqual([1,2,3].map(i=>codec.get(activation,'spawner_'+i)),spawners.map(row=>row.id));
  assert.deepEqual(spawners.slice(0,2).map(row=>{
    const target=file.records.find(record=>record.id===codec.get(row,'spawned_entity_id'))!;
    assert.equal(codec.get(target,'transmute_spawner_source_id'),row.id);
    return [codec.get(target,'properties'),codec.get(target,'speed_mod')];
  }),[[266,1],[3,2]]);
  assert.ok(records('Gate').some(row=>codec.get(row,'is_monster_gate')&&codec.get(row,'height')===1.5));
  assert.deepEqual(records('Promesst_Light').map(row=>[Boolean(codec.get(row,'vertical_up')),Boolean(codec.get(row,'vertical_down'))]),[[true,false],[false,true]]);
  const manifest=buildChanges(service.pkg,design,codec).get('data-common/ai_source.level_manifest')!.toString();
  for(const mesh of ['GAME_SKIP_Stone_A','GAME_SKIP_Stone_Mirrorable_A','GAME_PROM_Elevator_Pad_A','GAME_PROM_Elevator_Frame_Top_A',
    'GAME_PROM_Elevator_Frame_Bottom_A','GAME_OVER_Reset_B','GAME_OVER_Spawner_A','GAME_OVER_Reset_A',
    'GAME_SOKO_Gate_Glyph_Monster_A_Down_Short','GAME_PROM_Laser_Base_Up','GAME_PROM_Laser_Base_Down',
    'FOL_TROP_Impenetrable_E','GAME_PROM_Bars_Straight_C_Short','GAME_SKIP_Ship_B'])assert.ok(manifest.split('\n').includes(mesh),mesh);
  const world=newWorld(catalog.sourceHash,build);
  world.levels=Array.from({length:23},(_,i)=>({
    id:'source_'+i,title:i===0?level.name:'自制关 '+(i+1),project:{...design,name:'ai_source_'+i},
  }));
  const target=path.join(dir,'自制组.ai-levels.json');
  const result=await service.exportDesign({project:world,format:'ai-v3',scope:{mode:'subset',levelIds:world.levels.map(({id})=>id)}},target);
  assert.equal(result.levelCount,23,result.reportPath?await fs.readFile(result.reportPath,'utf8'):undefined);
  if(result.reportPath)assert.doesNotMatch(await fs.readFile(result.reportPath,'utf8'),/门闸.*高度|#\d+ Group/);
  const document=await fs.readFile(target,'utf8');
  const parsed=parseAiLevelDocument(document);
  assert.ok('levels' in parsed);
  const first=parsed.levels[0].level;
  assert.ok(first.version===3);
  assert.deepEqual(first.origin,level.origin);
  assert.deepEqual(first.splitScreen,level.splitScreen);
  assert.deepEqual(first.wrapping,level.wrapping);
  assert.deepEqual(first.timing,level.timing);
  assert.ok(first.objects.some(object=>object.type==='exit'&&object.appearance==='boat'&&object.facing==='N'));
  assert.deepEqual(first.layers.map(({z,solid,water})=>({z,solid,water})),[...level.layers].sort((a,b)=>a.z-b.z).map(({z,solid,water})=>({z,solid,water})));
  assert.deepEqual(first.terrainColors,{floor:'#dedfda',wall:'#bfc6c9'});
  const firstGate=first.objects.find(x=>x.type==='gate');
  assert.ok(firstGate?.facing==='N'&&firstGate.inverted&&firstGate.initialOpen);
  assert.equal(firstGate.channel,first.zeroChannel);
  assert.ok(first.objects.some(x=>x.type==='rock'&&x.color==='#44aadd'));
  for(const type of new Set(linkedObjects.map(object=>object.type))){
    assert.equal(first.objects.filter(object=>object.type===type).length,linkedObjects.filter(object=>object.type===type).length,type);
  }
  assert.ok(first.objects.some(x=>x.type==='beam'&&x.facing==='UP'));
  assert.ok(first.objects.some(x=>x.type==='beam'&&x.facing==='DOWN'));
  const activationAgain=first.objects.find(x=>x.type==='activator');
  assert.ok(activationAgain?.spawners.length===3&&activationAgain.spawners.every(id=>first.objects.some(x=>x.type==='spawner'&&x.id===id)));
  assert.ok(first.objects.some(x=>x.type==='hero'&&x.role==='druid'));
  const exportedTree=first.objects.find(x=>x.type==='tree');
  assert.ok(exportedTree?.id);
  assert.ok(first.objects.some(x=>x.type==='fence'&&x.rootOf===exportedTree.id));
  assert.ok(first.objects.some(x=>x.type==='spawner'&&x.target===exportedTree.id));
  const reconstructed=buildAiLevel(first,'ai_reconstructed',catalog,service.pkg,codec);
  const rebuilt=applyProject(service.pkg,reconstructed,codec);
  const entities=levelView(service.pkg,reconstructed.template,rebuilt,codec);
  assert.ok(entities.camera?.perScreen);
  assert.deepEqual(entities.topology,beforeView.topology);
  for(const z of [-1,0,2]){
    const members=(level:LevelView)=>{
      const camera=level.camera!;
      return roomPowerObjects(level,{origin:camera.origin,size:camera.screenSize},z)
        .map(({id,...room})=>JSON.stringify(room)).sort();
    };
    assert.ok(members(beforeView).length);
    assert.deepEqual(members(entities),members(beforeView));
  }
  const rows=(type:string)=>rebuilt.records.filter(row=>row.type===type);
  const [secondary,primary]=rows('Checkpoint');
  assert.equal(codec.get(secondary,'secondary_to'),primary.id);
  assert.equal(codec.get(secondary,'kind'),1);
  assert.equal(codec.get(secondary,'secret'),true);
  assert.equal(codec.get(primary,'kind'),0);
  assert.deepEqual(rows('Lily').map(row=>[codec.get(row,'moving_direction'),codec.get(row,'movement_group')]),
    [[2,'north_pair'],[0,'north_pair']]);
  assert.ok(rows('Rock').some(row=>codec.get(row,'properties')===266));
  assert.deepEqual(rows('Fence').map(row=>[position(row),codec.get(row,'mesh'),codec.get(row,'theta_target'),Boolean(codec.get(row,'blocking')),Boolean(codec.get(row,'blocks_flat_things_above'))]),
    [[[-2,7,1],'GAME_PROM_Bars_Ground_Straight_A',0,false,true],[[-3,8,0],'GAME_PROM_Bars_Straight_A',180,false,false],
      [[-4,6,0],'GAME_PROM_Bars_Straight_C_Short',270,true,false]]);
  const [tree]=rows('Tree'),root=rows('Fence')[2],treeSpawner=rows('Spawner').find(row=>codec.get(row,'spawned_entity_id')===tree.id);
  assert.ok(treeSpawner);
  assert.deepEqual(position(tree),[-4,6,1]);
  assert.equal(codec.get(root,'belongs_to_tree'),tree.id);
  assert.equal(codec.get(root,'transmute_spawner_source_id'),treeSpawner.id);
  assert.equal(codec.get(tree,'transmute_spawner_source_id'),treeSpawner.id);
  assert.equal(codec.get(tree,'mesh'),'FOL_TROP_Impenetrable_E');
  assert.deepEqual(rows('Door').map(row=>[position(row),codec.get(row,'open'),codec.get(row,'enabled_state')]),
    [[[-2,6,0],true,0],[[-2,7,.5],false,1]]);
  assert.deepEqual(rows('Door').map(row=>codec.get(row,'mesh')),['GAME_SKIP_Ship_B','GAME_SOKO_Exit_A']);
  assert.deepEqual(rows('Gate').map(row=>[codec.get(row,'open'),codec.get(row,'height'),Boolean(codec.get(row,'notted'))]),[[true,1,true],[false,1,true]]);
  assert.deepEqual(entities.entities.filter(entity=>entity.type==='Gate').map(entity=>gateEntityDirection(entity).map(n=>Math.round(n)||0)),[[0,1,0],[0,0,-1]]);
  assert.equal(String(codec.get(rows('Gate')[0],'flavor')),'0');
  assert.equal(String(codec.get(rows('Switch')[0],'flavor')),'0');
  assert.ok(entities.entities.some(row=>row.type==='Rock'&&JSON.stringify(row.position)===JSON.stringify([-2.875,8.25,0])));
  assert.ok(entities.terrain?.some(cell=>cell.x===-5&&cell.y===9&&cell.z===0));
  assert.deepEqual(entities.waters?.map(({x,y,gridZ})=>[x,y,gridZ]),[[-3,8,-1]]);
  const library=new DownloadLibrary(dir);
  const imported=await importAiLevel(document,async()=>service,library,'test');
  assert.equal(imported.issues,undefined,JSON.stringify(imported.issues));
  assert.deepEqual(imported.items.map(row=>row.name),world.levels.map(row=>row.title));
});
