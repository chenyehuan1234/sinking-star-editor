import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {crc32,deflateRawSync} from 'node:zlib';
import {aiArtifacts,aiBeamColors,aiHeroPresets,aiGateDirections,aiLayeredLevelVersion,aiLevelBatchFormat,aiLevelVersion,aiWardrobeEquipment,aiWardrobeRoles,parseAiLevel,parseAiLevelDocument,type AiLevel} from '../src/ai-level';
import {aiPromptExamples,aiPromptIds,aiPromptMaterial} from '../src/ai-level-prompts';
import {AiLevelConversionError,buildAiLevel} from '../src/core/ai-level';
import {buildObjectCatalog} from '../src/core/object-catalog';
import {parseEntities,writeEntities} from '../src/core/entities';
import {GamePackage} from '../src/core/package';
import {PropertyCodec} from '../src/core/properties';
import {ExeReflection} from '../src/core/reflection';
import {applyProject,levelView} from '../src/core/project';
import {WorldCompiler} from '../src/core/world';
import {terrainTint} from '../src/terrain-paint';
import {encodeShare,parseShare,singleWorld} from '../src/core/share';
import {appendImportedLevels,shareImport} from '../src/main/level-import';
import {EditorService} from '../src/main/service';
import {DownloadLibrary} from '../src/main/download-library';
import {importAiLevel} from '../src/main/ai-level-import';
import {buildAiZipWorld,loadAiZip,readAiZip} from '../src/main/ai-zip';
import {gateEntityDirection} from '../src/gate-config';
import {waterDirection,waterIndex,waterWet} from '../src/water-edit';

const examples=()=>structuredClone(aiPromptExamples.basics);
function valid(input:unknown):AiLevel {
  const result=parseAiLevel(typeof input==='string'?input:JSON.stringify(input));
  assert.ok('level' in result,JSON.stringify(result));
  return result.level;
}
function invalid(input:unknown,path:string) {
  const result=parseAiLevel(typeof input==='string'?input:JSON.stringify(input));
  assert.ok('issues' in result);
  assert.ok(result.issues.some(issue=>issue.path===path),JSON.stringify(result));
}

test('AI 单关支持中文文件名、UTF-8 BOM 和单个 JSON 代码块，双语提示词的示例均可导入',()=>{
  assert.deepEqual(valid('\uFEFF```json\r\n'+JSON.stringify(examples())+'\r\n```  '),examples());
  for(const language of ['en','zh-CN'] as const)for(const id of aiPromptIds){
    const example=aiPromptMaterial(language,id,'example'),prompt=aiPromptMaterial(language,id,'prompt');
    assert.match(prompt,language==='en'?/^Generate 1 level\./:/^生成 1 关。/);
    assert.ok(prompt.endsWith(example));
    valid(example);
    assert.doesNotMatch(prompt,/\bsolution\b|答案|解法/);
  }
});

test('AI 多关识别批次和数组，按输出顺序保留关卡并定位每关的问题',()=>{
  const second=structuredClone(aiPromptExamples.optics);
  const batch={format:aiLevelBatchFormat,version:1,levels:[examples(),second]};
  for(const value of [batch,batch.levels]){
    const parsed=parseAiLevelDocument('```json\n'+JSON.stringify(value)+'\n```');
    assert.ok('levels' in parsed);
    assert.deepEqual(parsed.levels.map(entry=>entry.level.name),[examples().name,second.name]);
  }
  const malformed=parseAiLevelDocument(JSON.stringify({...batch,levels:[examples(),{...second,objects:[...second.objects,{type:'rock',at:[-1,0]}]}]}));
  assert.ok('issues' in malformed&&malformed.issues.some(issue=>issue.path==='$.levels[1].objects[7].at'));
  assert.ok('issues' in parseAiLevelDocument('[]'));
  const many=Array.from({length:23},examples);
  const largeBatch=parseAiLevelDocument(JSON.stringify({...batch,levels:many}));
  assert.ok('levels' in largeBatch);
  assert.equal(largeBatch.levels.length,23);
  const lateError=parseAiLevelDocument(JSON.stringify([...many,{...second,objects:[]}]));
  assert.ok('issues' in lateError&&lateError.issues.some(issue=>issue.path==='$[23].objects'));
  const single=parseAiLevelDocument(JSON.stringify(examples()));
  assert.ok('levels' in single&&single.levels[0].path==='$');
});

test('误将关卡资料送入 AI 导入时，明确提示如何生成可导入的关卡',()=>{
  const study={format:'sstar-level-study',version:1,levels:[]};
  const parsed=parseAiLevelDocument(JSON.stringify(study));
  assert.ok('issues' in parsed);
  assert.equal(parsed.issues.length,1);
  assert.equal(parsed.issues[0].path,'$.format');
  assert.match(parsed.issues[0].message,/AI 导入提示词.*v3/);
});

test('四套提示词均可指定批量数量，并提供中英文可导入的多关结构示例',()=>{
  for(const language of ['en','zh-CN'] as const)for(const id of aiPromptIds){
    const example=aiPromptMaterial(language,id,'example',5),prompt=aiPromptMaterial(language,id,'prompt',5);
    assert.ok(prompt.endsWith(example));
    assert.match(prompt,language==='en'?/^Generate exactly 5 levels\..*all 5 levels in the levels array/:/^必须正好生成 5 关。.*levels 数组，数组长度必须为 5/);
    assert.doesNotMatch(prompt,/\bsolution\b|答案|解法/);
    const parsed=parseAiLevelDocument(example);
    assert.ok('levels' in parsed);
    assert.equal(parsed.levels.length,2);
    assert.deepEqual(parsed.levels.map(entry=>entry.path),['$.levels[0]','$.levels[1]']);
  }
});

test('斜向发射器示例可直接导入，镜子和怪物仍限于四个正向',()=>{
  for(const language of ['en','zh-CN'] as const)for(const id of aiPromptIds)for(const count of [1,4]){
    const directions=/\bNE\b.*\bNW\b.*\bSW\b.*\bSE\b/;
    assert.doesNotMatch(aiPromptMaterial(language,id,'prompt',count),directions);
    assert.match(aiPromptMaterial(language,id,'prompt',count,true),directions);
    const parsed=parseAiLevelDocument(aiPromptMaterial(language,id,'example',count,true));
    assert.ok('levels' in parsed);
    assert.ok(parsed.levels[0].level.objects.some(o=>o.type==='beam'&&o.facing==='SE'));
  }
  for(const type of ['mirror','magic_mirror','goblin','dragon'])
    invalid({...examples(),objects:[...examples().objects,{type,at:[0,0],facing:'NE'}]},'$.objects[5].facing');
});

test('AI 单关定位版本、字段、墙面、越界、频道和素材错误',()=>{
  const base=examples();
  invalid({...base,version:4},'$.version');
  invalid({...base,solution:[]},'$.solution');
  invalid({...base,grid:['....X#',...base.grid.slice(1)]},'$.grid[0][4]');
  invalid({...base,grid:['....',...base.grid.slice(1)]},'$.grid[1]');
  invalid({...base,objects:[...base.objects,{type:'rock',at:[1,3]}]},'$.objects[5].at');
  invalid({...base,objects:[...base.objects,{type:'rock',at:[-1,1]}]},'$.objects[5].at');
  valid({...base,objects:[...base.objects,{type:'rock',at:[1,1]}]});
  invalid({...base,objects:[...base.objects,{type:'rock',at:[2,1],z:0}]},'$.objects[5].z');
  invalid({...base,objects:[...base.objects,{type:'gate',at:[3,1],channel:'other'}]},'$.objects[5].channel');
  invalid({...base,objects:[...base.objects,{type:'hero',at:[3,1],role:'fake'}]},'$.objects[5].role');
  invalid({...base,objects:[...base.objects,{type:'beam',at:[3,1],color:6,facing:'Z'}]},'$.objects[5].color');
  invalid({...base,objects:[...base.objects,{type:'dragon',at:[3,1],facing:90}]},'$.objects[5].facing');
  invalid({...base,channels:{amber:'gold'}},'$.channels.amber');
  invalid(JSON.stringify({...base,channels:{amber:'#E5A33B'}}).replace('"amber":"#E5A33B"','"amber":"#E5A33B","__proto__":"#000000"'),'$.channels.__proto__');
  invalid({...base,objects:null},'$.objects');
});

test('AI 导入接受超过 512 个物件和 256 KiB 的有效 JSON',()=>{
  const base=examples(),objects=[...base.objects,...Array.from({length:3500},()=>({type:'rock',at:[1,1]}))];
  const text=JSON.stringify({...base,objects},null,2);
  assert.ok(Buffer.byteLength(text,'utf8')>256*1024);
  assert.equal(valid(text).objects.length,objects.length);
  const batch=parseAiLevelDocument(JSON.stringify([JSON.parse(text)],null,2));
  assert.ok('levels' in batch);
  assert.equal(batch.levels[0].level.objects.length,objects.length);
});

test('AI 地图不限于 4–64 格，并继续校验超出旧上限的行和物件高度',()=>{
  const legacy={...examples(),grid:['.'.repeat(140)],objects:[{type:'hero',role:'warrior',at:[139,0]}]};
  assert.deepEqual(valid(legacy).objects[0].at,[139,0]);
  const tall=Array<string>(70).fill('..');
  invalid({...legacy,grid:[...tall,'...']},'$.grid[70]');
  invalid({...legacy,version:2,grid:tall,lowerGrid:[...tall.slice(1),'...']},'$.lowerGrid[69]');
  const level={format:'sstar-ai-level',version:3,name:'宽地图',size:[140,1],layers:[{z:0,solid:['#'.repeat(140)]}],objects:[{type:'hero',role:'warrior',at:[139,0,0.5]}]};
  assert.deepEqual(valid(level).objects[0].at,[139,0,0.5]);
  invalid({...level,size:[140,0]},'$.size');
  const result=parseAiLevel(JSON.stringify({...level,objects:[{...level.objects[0],height:1}]}));
  assert.ok('issues' in result);
  assert.equal(result.issues[0].path,'$.objects[0].height');
  assert.match(result.issues[0].message,/at:\[列,行,Z\]/);
});

test('AI 单关允许多个出口；无出口可作为草稿导入',()=>{
  for(const base of [examples(),valid(aiPromptMaterial('zh-CN','reference','example'))]){
    const extra={type:'exit',at:base.version===3?[0,0,0]:[0,0]};
    const withExits=valid({...base,objects:[...base.objects,extra]});
    assert.equal(withExits.objects.filter(object=>object.type==='exit').length,2);
    const draft={...base,objects:base.objects.filter(object=>object.type!=='exit')};
    const result=parseAiLevel(JSON.stringify(draft));
    assert.ok('level' in result);
    assert.ok(result.warnings.some(issue=>issue.path==='$.objects'&&issue.message.includes('草稿')));
  }
});

test('AI 单关支持合法叠放，单开关频道和供电依赖可提示后继续打开',()=>{
  const base=examples();
  const document={...base,objects:[...base.objects.filter(o=>o.type!=='gate'),
    {type:'crystal',at:[2,1]}, {type:'gem',at:[1,0]}, {type:'gem_slot',at:[1,0]}, {type:'beam',at:[0,0],color:'blue',facing:'E'}]};
  valid(document);
  const result=parseAiLevel(JSON.stringify(document));
  assert.ok('warnings' in result&&result.warnings.some(issue=>issue.path==='$.channels.amber'));
  valid({...document,objects:[...document.objects,{type:'hero',role:'warrior',at:[2,1]}]});
});

test('AI 门闸允许与出口、石块、晶体或不同频道的压力板共格',()=>{
  const base=examples(),gate={type:'gate',channel:'amber',at:[2,1]};
  const common={...base,channels:{...base.channels,jade:'#45B9A3'}};
  for(const at of [[1,1],[5,1]])valid({...common,objects:[...base.objects,{...gate,at}]});
  const pad={type:'switch',channel:'jade',at:[3,1]},stackedGate={...gate,at:pad.at};
  for(const type of ['rock','crystal']){
    const stack=[stackedGate,pad,{type,at:pad.at}];
    valid({...common,objects:[...base.objects,...stack]});
    valid({...common,objects:[...base.objects,...stack.reverse()]});
  }
  valid({...common,objects:[gate,...base.objects]});
  valid({...common,objects:[...base.objects,{...gate,at:[4,1]}]});
  valid({...common,objects:[...base.objects,stackedGate,{type:'rock',at:pad.at},{type:'crystal',at:pad.at}]});
});

test('AI 扩展压力板、宝石槽及出口叠放，并只允许布尔值开启门闸反向响应',()=>{
  const base=examples(),at=[3,1];
  const hero={type:'hero',role:'warrior'},rock={type:'rock'},crystal={type:'crystal'},gem={type:'gem'};
  const beam={type:'beam',color:'red',facing:'E'};
  const pad={type:'switch',channel:'amber'};
  const gate={type:'gate',channel:'amber',inverted:true};
  const occupants=[{type:'goblin',facing:'N'},{type:'dragon',facing:'W'},beam];
  const stacks=[
    ...[hero,rock,crystal].map(o=>[o,{type:'gem_slot'}]),
    ...[gem,beam,{type:'mirror',facing:'N'},{type:'magic_mirror',facing:'N'}].map(o=>[o,pad]),
    ...occupants.map(o=>[o,gate]),[beam,pad,gate],
  ];
  for(const stack of stacks){
    const objects=[...base.objects,...stack.map(o=>({...o,at}))];
    valid({...base,objects});
    valid({...base,objects:[...objects].reverse()});
  }
  for(const object of [hero,rock,crystal])valid({...base,objects:[...base.objects,{...object,at:[5,1]}]});
  for(const object of occupants)valid({...base,objects:[...base.objects,{...gate,at,inverted:false},{...object,at}]});
  invalid({...base,objects:[...base.objects,{...gate,at,inverted:'true'}]},'$.objects[5].inverted');
  invalid({...base,objects:[...base.objects,{...pad,at,inverted:true}]},'$.objects[5].inverted');
  valid({...base,objects:[...base.objects,{...gate,at},{...gate,at}]});
});

const layeredFixture={
  format:'sstar-ai-level',version:aiLayeredLevelVersion,name:'双层地面',
  grid:['.......','..~#...','..~~~~.','......~','~~~~~~~'],
  lowerGrid:['~~~~~~~','~~.~~~~','~~.~~~~','~~~~~~~','~~~~~~~'],
  terrainColors:{floor:'#658AA8',lowerFloor:'#7D9566',wall:'#9C6575',cells:[
    {at:[1,0],surface:'floor',color:'#4287CE'},
    {at:[2,1],surface:'lowerFloor',color:'#EEC83B'},
    {at:[3,1],surface:'wall',color:'#BC7A48'},
  ]},
  objects:[{type:'hero',role:'warrior',at:[0,0]},{type:'exit',at:[2,2],z:-1},
    {type:'rock',at:[1,0]},{type:'crystal',at:[2,1],z:-1},
    ...['E','N','W','S'].map(edge=>({type:'fence',at:[0,0],edge})),
    {type:'mirror',at:[2,0],facing:'N',rotate45:true},
    {type:'mirror',at:[3,0],facing:'E',reflection:'up',rotate45:true},
    {type:'mirror',at:[4,0],facing:'W',reflection:'down',rotate45:true},
    {type:'magic_mirror',at:[5,0],facing:'S',rotate45:true},
    {type:'magic_mirror',at:[6,0],facing:'N',reflection:'up',rotate45:true},
    {type:'magic_mirror',at:[4,1],facing:'E',reflection:'down',rotate45:true},
    {type:'mirrorable_mirror',at:[5,1],facing:'W',rotate45:true},
    {type:'mirrorable_mirror',at:[6,1],facing:'S',reflection:'up',rotate45:true},
  ],
};

test('双层关卡严格校验地面、格边、地面和墙壁配色及三类镜面',()=>{
  const level=valid(layeredFixture);
  assert.equal(level.version,2);
  assert.deepEqual(level.terrainColors,layeredFixture.terrainColors);
  const {format,version,...design}=layeredFixture;
  const batch=parseAiLevelDocument(JSON.stringify({format:aiLevelBatchFormat,version,levels:[design,design]}));
  assert.ok('levels' in batch&&batch.levels.every(entry=>entry.level.version===2));
  invalid({...layeredFixture,lowerGrid:['..']},'$.lowerGrid');
  invalid({...layeredFixture,objects:[...layeredFixture.objects,{type:'rock',at:[3,2],z:-1}]},'$.objects[16].at');
  valid({...layeredFixture,objects:[...layeredFixture.objects,{type:'fence',at:[1,0],edge:'W'}]});
  const colors=layeredFixture.terrainColors;
  invalid({...layeredFixture,terrainColors:{...colors,lowerFloor:'red'}},'$.terrainColors.lowerFloor');
  invalid({...layeredFixture,terrainColors:{cells:[{at:[3,2],surface:'floor',color:'#FFFFFF'}]}},'$.terrainColors.cells[0].at');
  invalid({...layeredFixture,terrainColors:{cells:[{at:[1,0],surface:'wall',color:'#FFFFFF'}]}},'$.terrainColors.cells[0].at');
  invalid({...layeredFixture,terrainColors:{cells:[...colors.cells,colors.cells[0]]}},'$.terrainColors.cells[3].at');
  invalid({...layeredFixture,objects:[...layeredFixture.objects,{type:'rock',at:[0,1],color:'#FFFFFF'}]},'$.objects[16].color');
  invalid({...layeredFixture,objects:[...layeredFixture.objects,{type:'mirrorable_mirror',at:[0,1],facing:'N',reflection:'down'}]},'$.objects[16].reflection');
  invalid({...layeredFixture,objects:[...layeredFixture.objects,{type:'mirror',at:[0,1],facing:'N',rotate45:45}]},'$.objects[16].rotate45');
});
const spatialFixture={
  format:'sstar-ai-level',version:aiLevelVersion,name:'立体关卡',
  size:[4,4],
  layers:[
    {z:3,solid:['....','.#..','....','....']},
    {z:0,solid:['####','####','####','####']},
    {z:-2,water:['~E.W','NS..','....','...~']},
  ],
  channels:{amber:'#E5A33B'},
  terrainColors:{cells:[{at:[1,1,3],surface:'floor',color:'#AAFF33'}]},
  objects:[
    {type:'hero',role:'warrior',at:[0,0,0]}, {type:'exit',at:[3,3,3.5]},
    ...aiGateDirections.map(facing=>({type:'gate',at:[2,2,0],channel:'amber',facing,inverted:facing==='N'})),
    ...['NW','NE','SW','SE'].map((slot,i)=>({at:[1,1,0],scale:.5,slot,
      ...(i<2?{type:'switch',channel:'amber'}:{type:'beam',color:'red',facing:'NE'})})),
    {type:'rock',at:[2,2,0]},{type:'lily',at:[0,0,-2]},{type:'lily',at:[1,0,-2],fixed:true},
  ],
};

test('立体 AI 支持多层、分数高度、重叠、四分格、水流和六向门闸',()=>{
  const level=valid(spatialFixture);
  assert.ok(level.version===3);
  assert.deepEqual(level.layers.map(layer=>layer.z),[-2,0,3]);
  assert.deepEqual(level.objects,spatialFixture.objects);
  valid({...spatialFixture,layers:[],terrainColors:{}});
  const at=[0,0,-12.5], extra=(object:Record<string,unknown>)=>({...spatialFixture,objects:[...spatialFixture.objects,{at,...object}]});
  invalid(extra({type:'rock',scale:.5,slot:'NE'}),'$.objects[15].scale');
  invalid(extra({type:'beam',color:'red',facing:'E',scale:.5}),'$.objects[15].slot');
  invalid(extra({type:'switch',channel:'amber',slot:'SW'}),'$.objects[15].scale');
  invalid(extra({type:'gate',channel:'amber',facing:'NE'}),'$.objects[15].facing');
  invalid(extra({type:'lily',fixed:1}),'$.objects[15].fixed');
  invalid(extra({type:'rock',at:[0,0,10000]}),'$.objects[15].at');
  invalid({...spatialFixture,layers:[...spatialFixture.layers,{z:3,water:['....','....','....','....']}]},'$.layers[3].z');
  invalid({...spatialFixture,layers:[{z:0,water:['~Q..','....','....','....']}]},'$.layers[0].water[0]');
});

test('水平栅栏位于格心，可悬空并与竖直栅栏和物件共格',()=>{
  const at=[0,0,5],enabled={...spatialFixture,objects:[
    ...spatialFixture.objects,{type:'fence',at,edge:'N'},{type:'rock',at},{type:'floor_fence',at},
    {type:'floor_fence',at:[1,0,5],facing:'N'},
  ]};
  const parsed=valid(enabled);
  assert.deepEqual(parsed.objects.slice(-4),enabled.objects.slice(-4));
  const extra=(object:Record<string,unknown>)=>({...spatialFixture,objects:[...spatialFixture.objects,{type:'floor_fence',at,...object}]});
  invalid(extra({edge:'N'}),'$.objects[15].edge');
  invalid(extra({facing:'UP'}),'$.objects[15].facing');
  invalid({...layeredFixture,objects:[...layeredFixture.objects,{type:'floor_fence',at:[0,1]}]},'$.objects[16].type');
  for(const lang of ['zh-CN','en']as const){
    const sample=valid(aiPromptMaterial(lang,'reference','example'));
    assert.ok(sample.objects.some(object=>object.type==='floor_fence'));
    assert.match(aiPromptMaterial(lang,'reference','prompt'),/floor_fence/);
  }
});

test('AI 方块与晶体使用可选十六进制外观颜色',()=>{
  const paint=[{type:'rock',at:[0,0,0],color:'#44aAdd'},{type:'crystal',at:[0,0,0],color:'#000000'}];
  const doc={...spatialFixture,objects:[...spatialFixture.objects,...paint]};
  assert.deepEqual(valid(doc).objects.slice(-2),paint);
  invalid({...doc,objects:[...spatialFixture.objects,{...paint[0],color:[68,170,221]}]},'$.objects[15].color');
  invalid({...doc,objects:[...spatialFixture.objects,{...paint[1],color:'#abcd'}]},'$.objects[15].color');
});

test('AI 校验衣柜、推车和神器的原版预设，允许宝石和插槽同格',()=>{
  const at=[0,0,2.5], base={...spatialFixture,objects:[spatialFixture.objects[0]]};
  const extra=(...objects:Record<string,unknown>[])=>({...base,objects:[...base.objects,...objects.map(object=>({at,...object}))]});
  const validObjects=[{type:'wardrobe',role:'sailor'},{type:'wardrobe',equipment:'torc',facing:'S'},
    {type:'cart',mirrorable:true},{type:'artifact',kind:'prism'},{type:'gem_slot'},{type:'gem'}];
  assert.deepEqual(valid(extra(...validObjects)).objects.slice(1),validObjects.map(object=>({at,...object})));
  invalid(extra({type:'wardrobe'}),'$.objects[1]');
  invalid(extra({type:'wardrobe',role:'thief',equipment:'wand'}),'$.objects[1]');
  invalid(extra({type:'wardrobe',role:'moonman'}),'$.objects[1].role');
  invalid(extra({type:'wardrobe',equipment:'prism'}),'$.objects[1].equipment');
  invalid(extra({type:'cart',facing:'NE'}),'$.objects[1].facing');
  invalid(extra({type:'cart',mirrorable:'true'}),'$.objects[1].mirrorable');
  invalid(extra({type:'artifact',kind:'speed'}),'$.objects[1].kind');
  for(const language of ['en','zh-CN'] as const){
    const sample=valid(aiPromptMaterial(language,'reference','example'));
    for(const type of ['wardrobe','cart','gem_slot','artifact'])assert.ok(sample.objects.some(object=>object.type===type));
  }
});

function aiZip(entries:[string,unknown][]){
  const body:Buffer[]=[],directory:Buffer[]=[];
  let offset=0;
  for(const [file,value] of entries){
    const name=Buffer.from(file),payload=Buffer.from(JSON.stringify(value)),compressed=deflateRawSync(payload);
    const checksum=crc32(payload),local=Buffer.alloc(30),central=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(8,8);
    local.writeUInt32LE(checksum,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(payload.length,22);local.writeUInt16LE(name.length,26);
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,6);central.writeUInt16LE(0x800,8);central.writeUInt16LE(8,10);
    central.writeUInt32LE(checksum,16);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(payload.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(offset,42);
    directory.push(central,name);body.push(local,name,compressed);offset+=local.length+name.length+compressed.length;
  }
  const central=Buffer.concat(directory),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...body,central,end]);
}

test('读取 AI ZIP 按数字顺序保留目录，整包校验并定位坏条目',async t=>{
  const temp=await fs.promises.mkdtemp(path.join(os.tmpdir(),'sstar-ai-zip-'));
  t.after(()=>fs.promises.rm(temp,{recursive:true,force:true}));
  const zip=path.join(temp,'测试.zip');
  await fs.promises.writeFile(zip,aiZip([
    ['课题/10.json',spatialFixture],['课题/2.json',examples()],['根.json',[spatialFixture,spatialFixture]],['notes.txt',{}],
  ]));
  const parsed=await loadAiZip(zip);
  assert.ok('levels' in parsed);
  assert.deepEqual(parsed.levels.filter(row=>row.folder==='课题').map(row=>row.path),['课题/2.json · $','课题/10.json · $']);
  assert.equal(parsed.levels.filter(row=>!row.folder).length,2);
  const largeBatch=Array.from({length:10},()=>({...examples(),objects:[...examples().objects,...Array.from({length:1100},()=>({type:'rock',at:[1,1]}))]}));
  assert.ok(Buffer.byteLength(JSON.stringify(largeBatch),'utf8')>256*1024);
  const largeZip=await readAiZip(aiZip([['课题/大批次.json',largeBatch]]));
  assert.ok('levels' in largeZip);
  assert.equal(largeZip.levels.length,largeBatch.length);
  assert.equal(largeZip.levels[0].level.objects.length,largeBatch[0].objects.length);
  const invalidFile=await readAiZip(aiZip([['1.json',examples()],['组/第二关.json',{...spatialFixture,objects:[]}]]));
  assert.ok('issues' in invalidFile&&invalidFile.issues.some(issue=>issue.path==='组/第二关.json · $.objects'));
  const unsafeFile=await readAiZip(aiZip([['../逃逸.json',spatialFixture]]));
  assert.ok('issues' in unsafeFile&&unsafeFile.issues[0].path==='../逃逸.json');
  await assert.rejects(readAiZip(Buffer.from('this is not a ZIP')),/ZIP/);
});

const root=process.env.SINKING_STAR_GAME??'';
const nativeAvailable=fs.existsSync(root+'/sinking_star.exe')&&fs.existsSync(root+'/data/levels.package');

test('AI 衣柜、推车、宝石插槽和神器使用原版模型与玩法字段', {skip:!nativeAvailable},()=>{
  const pkg=new GamePackage(fs.readFileSync(root+'/data/levels.package'));
  const codec=new PropertyCodec(new ExeReflection(fs.readFileSync(root+'/sinking_star.exe')));
  const catalog=buildObjectCatalog(pkg,codec,'native-test',[]);
  const at=[0,0,3],level=valid({...spatialFixture,objects:[spatialFixture.objects[0],
    ...Object.keys(aiWardrobeRoles).map(role=>({type:'wardrobe',role,at,facing:'W'})),
    ...Object.keys(aiWardrobeEquipment).map(equipment=>({type:'wardrobe',equipment,at})),
    {type:'cart',at},{type:'cart',at,facing:'S',mirrorable:true},
    ...Object.keys(aiArtifacts).map(kind=>({type:'artifact',kind,at})),{type:'gem_slot',at},{type:'gem',at},
  ]});
  const design=buildAiLevel(level,'native_ai_props',catalog,pkg,codec);
  const records=parseEntities(writeEntities(applyProject(pkg,design,codec))).records;
  const wardrobe=records.filter(r=>r.type==='Wardrobe');
  assert.deepEqual(wardrobe.map(r=>[codec.get(r,'skill_flags'),codec.get(r,'inventory_flags')]),[
    ...Object.values(aiWardrobeRoles).map(skill=>[skill,0]),...Object.values(aiWardrobeEquipment).map(gear=>[0,gear]),
  ]);
  assert.ok(wardrobe.every(r=>String(codec.get(r,'mesh')).startsWith('GAME_OVER_Wardrobe_')&&!codec.get(r,'group_id')));
  assert.equal(Math.round(Number(codec.get(wardrobe[0],'theta_target'))),180);
  const carts=records.filter(r=>r.type==='Rover');
  assert.deepEqual(carts.map(r=>[codec.get(r,'mesh'),Boolean(codec.get(r,'mirrorable')),Math.round(Number(codec.get(r,'theta_target')))]),[
    ['GAME_PROM_Pusher_A',false,0],['GAME_PROM_Pusher_Mirrorable_A',true,270],
  ]);
  const artifacts=records.filter(r=>r.type==='Artifact');
  assert.deepEqual(artifacts.map(r=>[codec.get(r,'mesh'),codec.get(r,'kind'),codec.get(r,'p3_wand_flags'),Boolean(codec.get(r,'major'))]),[
    ['GAME_PROM_Wand_A',0,0,false],['GAME_PROM_Torc_A',1,0,false],['GAME_PROM_Prism_A',2,15,false],
  ]);
  const [socket,gem]=records.filter(r=>r.type==='Gem_Slot'||r.type==='Gem');
  assert.equal(codec.get(socket,'mesh'),'GAME_PROM_Gem_Holder_A');
  assert.equal(gem.type,'Gem');
  for(const r of [socket,gem,...wardrobe,...carts,...artifacts])
    assert.deepEqual([... 'xyz'].map(axis=>codec.get(r,'position.'+axis)),[1,4,3]);
});

test('扩大尺寸的 AI 地图可以转换、重新打开并保留连贯水域', {skip:!nativeAvailable},()=>{
  const pkg=new GamePackage(fs.readFileSync(root+'/data/levels.package'));
  const codec=new PropertyCodec(new ExeReflection(fs.readFileSync(root+'/sinking_star.exe')));
  const catalog=buildObjectCatalog(pkg,codec,'native-test',[]);
  const legacy=buildAiLevel(valid({...examples(),grid:['.'.repeat(140)],objects:[{type:'hero',role:'warrior',at:[139,0]}]}),'legacy_wide',catalog,pkg,codec);
  const legacyView=levelView(pkg,legacy.template,applyProject(pkg,legacy,codec),codec);
  assert.equal(legacyView.terrain?.filter(t=>t.z===0).length,142*3);
  assert.ok(legacyView.terrain?.some(t=>t.x===141&&t.y===1&&t.z===1));

  const width=520,height=9;
  const wide=buildAiLevel(valid({format:'sstar-ai-level',version:3,name:'宽水域',size:[width,height],
    layers:[{z:0,water:[...Array<string>(height-1).fill('E'.repeat(width)),'.'+'E'.repeat(width-1)]}],
    objects:[{type:'hero',role:'warrior',at:[0,0,0]},{type:'exit',at:[width-1,height-1,0]}],
  }),'wide_water',catalog,pkg,codec);
  const reopened=parseShare(encodeShare(wide,'level','native-test').bytes).design;
  assert.equal(reopened.format,'sinking-star-project');
  const view=levelView(pkg,wide.template,applyProject(pkg,reopened,codec),codec);
  assert.deepEqual(view.camera?.screenSize,[width+6,height+6]);
  assert.equal(view.waters?.length,1);
  const water=view.waters![0];
  assert.deepEqual([water.width,water.height],[width,height]);
  assert.equal(water.cells[waterIndex(water,1,1)],0);
  assert.equal(water.cells.filter(cell=>waterWet(cell)&&waterDirection(cell)===1).length,width*height-1);
});

test('AI 导入可构建原生关卡、独立分享并批量入库',{skip:!nativeAvailable},async t=>{
  const pkg=new GamePackage(fs.readFileSync(root+'/data/levels.package'));
  const codec=new PropertyCodec(new ExeReflection(fs.readFileSync(root+'/sinking_star.exe')));
  const catalog=buildObjectCatalog(pkg,codec,'native-test',[]);
  const layered=buildAiLevel(valid(layeredFixture),'level_ai_layered',catalog,pkg,codec);
  const layeredFile=applyProject(pkg,layered,codec);
  const layeredView=levelView(pkg,layered.template,layeredFile,codec);
  const terrain=new Set(layeredView.terrain!.map(cell=>[cell.x,cell.y,cell.z].join(',')));
  assert.deepEqual([...terrain].sort(),layeredFixture.grid.flatMap((row,y)=>[...row].flatMap((tile,x)=>{
    const at=(z:number)=>[x+1,layeredFixture.grid.length-y,z].join(',');
    return [...tile==='~'?[]:[at(0)],...tile==='#'?[at(1)]:[],...layeredFixture.lowerGrid[y][x]==='.'?[at(-1)]:[]];
  })).sort());
  const recorded=parseEntities(writeEntities(layeredFile)).records;
  const fence=recorded.filter(r=>r.type==='Fence');
  assert.deepEqual(fence.map(r=>Math.round(Number(codec.get(r,'theta_target')))),[0,90,180,270]);
  assert.ok(fence.every(r=>codec.get(r,'blocking')&&codec.get(r,'mesh')==='GAME_PROM_Bars_Straight_A'));
  assert.deepEqual(layeredView.entities.filter(r=>r.type==='Fence').map(r=>r.position),Array.from({length:4},()=>[1,5,0]));
  const terrainAt=(x:number,y:number,z:number)=>layeredView.terrain?.find(cell=>cell.x===x&&cell.y===y&&cell.z===z);
  assert.equal(terrainAt(1,5,0)?.colors?.[4],'#658AA8');
  assert.equal(terrainAt(2,5,0)?.colors?.[4],'#4287CE');
  assert.equal(terrainAt(3,3,-1)?.colors?.[4],'#7D9566');
  assert.equal(terrainAt(3,4,-1)?.colors?.[4],'#EEC83B');
  assert.equal(terrainAt(4,4,1)?.colors?.[4],'#BC7A48');
  assert.equal(terrainAt(4,4,1)?.colors?.[0],'#BC7A48');
  for(const [name,top,color] of [['2,5,-1',0,'#4287CE'],['3,4,-2',-1,'#EEC83B'],['4,4,0',1,'#BC7A48']] as const){
    const record=recorded.find(r=>r.type==='Inanimate'&&codec.get(r,'entity_name')==='editor_voxel_'+name&&Math.abs(Number(codec.get(r,'position.z'))-top)<.02);
    assert.ok(record);
    for(const [i,axis] of [...'xyz'].entries())assert.ok(Math.abs(Number(codec.get(record,'tint_color_a.'+axis))-terrainTint(color)[i])<1e-6);
  }
  assert.deepEqual(layeredView.entities.find(e=>e.mesh==='GAME_SOKO_Crystal_A')?.position,[3,4,-1]);
  const mirrors=recorded.filter(r=>r.type==='Mirror');
  assert.deepEqual(mirrors.map(r=>codec.get(r,'mesh')),[
    'GAME_MIRR_Mirror_Plain_A','GAME_MIRR_Mirror_Angled_Plain_A','GAME_MIRR_Mirror_Angled_Plain_B',
    'GAME_MIRR_Mirror_Magic_A','GAME_MIRR_Mirror_Angled_Magic_A','GAME_MIRR_Mirror_Angled_Magic_B',
    'GAME_MIRR_Mirror_Mirrorable_A','GAME_MIRR_Mirror_Angled_Mirrorable_A',
  ]);
  assert.deepEqual(mirrors.map(r=>Math.round(Number(codec.get(r,'theta_target')))),[225,135,315,45,225,135,315,45]);
  assert.equal(parseShare(encodeShare(layered,'level','0.13.2').bytes).design.format,'sinking-star-project');
  const roles=Object.keys(aiHeroPresets) as (keyof typeof aiHeroPresets)[];
  const colors=Object.keys(aiBeamColors) as (keyof typeof aiBeamColors)[];
  const level=valid({...aiPromptExamples.optics,grid:Array.from({length:10},()=>'.'.repeat(34)),
    channels:{...aiPromptExamples.optics.channels,amber:'#E5A33B'},
    objects:[
      ...roles.map((role,i)=>({type:'hero',role,at:[i,0],...(i<2?{group:'team'}:{})})),
      {type:'hero',role:'warrior',at:[0,1]},
      ...colors.map((color,i)=>({type:'beam',color,facing:['E','N','W','S','NE','NW','SW','SE'][i%8],at:[25+i,8]})),
      {type:'gem_slot',at:[0,8]}, {type:'gem',at:[0,8]},
      {type:'switch',channel:'jade',at:[1,8]}, {type:'gate',channel:'jade',at:[2,8]},
      {type:'mirror',facing:'S',at:[3,8]}, {type:'magic_mirror',facing:'N',at:[4,8]},
      {type:'rock',at:[5,8]}, {type:'crystal',at:[6,8]},
      {type:'goblin',facing:'W',at:[7,8]}, {type:'dragon',facing:'N',at:[8,8]}, {type:'exit',at:[9,8]}, {type:'exit',at:[10,8]},
      {type:'gate',channel:'amber',at:[9,8]}, {type:'gate',channel:'amber',at:[5,8],inverted:true},
      {type:'switch',channel:'jade',at:[5,8]}, {type:'gate',channel:'amber',at:[6,8]},
      {type:'gem_slot',at:[0,1]}, {type:'gem',at:[1,8]}, {type:'switch',channel:'jade',at:[3,8]},
      {type:'rock',at:[9,8]}, {type:'gate',channel:'jade',at:[25,8],inverted:true}, {type:'switch',channel:'amber',at:[25,8]},
    ]});
  const project=buildAiLevel(level,'level_ai_fixture',catalog,pkg,codec);
  const json=JSON.stringify(project), file=applyProject(pkg,JSON.parse(json),codec), view=levelView(pkg,project.template,file,codec);
  assert.doesNotMatch(json,/sstar-ai-level|"solution"/);
  // The editor reports the Z of the top surface; Wall_Set stores the bottom.
  assert.equal(view.terrain!.filter(t=>t.z===0).length,36*12);
  assert.equal(view.terrain!.filter(t=>t.z===1).length,2*36+2*10);
  assert.equal(codec.get(file.records.find(r=>r.type==='Wall_Set')!,'position.z'),-1);
  assert.equal(view.topology?.wrapping,false);
  assert.equal(view.camera?.perScreen,false);
  assert.deepEqual(view.camera?.origin,[-2,-2]);
  assert.deepEqual(view.camera?.screenSize,[40,16]);
  const actors=file.records.filter(r=>r.type==='Guy');
  assert.equal(actors.length,roles.length+1);
  assert.deepEqual(actors.map(r=>codec.get(r,'skill_flags')),roles.map(role=>aiHeroPresets[role][1]).concat(1));
  assert.deepEqual(actors.map(r=>codec.get(r,'turn_order')),actors.map((_,i)=>i));
  assert.equal(codec.get(actors[0],'turn_order_id'),0);
  assert.equal(codec.get(actors[1],'turn_order_id'),actors[0].id);
  assert.ok(actors.slice(2).every(r=>!codec.get(r,'turn_order_id')));
  const beams=file.records.filter(r=>r.type==='Promesst_Light');
  assert.deepEqual(beams.map(r=>codec.get(r,'color')),Object.values(aiBeamColors));
  assert.ok(beams.every(r=>!codec.get(r,'vertical_up')&&!codec.get(r,'vertical_down')));
  assert.deepEqual(view.entities.filter(r=>r.type==='Promesst_Light').map(r=>Math.round(r.yaw)%360),[0,90,180,270,45,135,225,315,0]);
  assert.deepEqual(beams.map(r=>Math.round(Number(codec.get(r,'theta_target')))),[0,90,180,270,45,135,225,315,0]);
  const gate=file.records.find(r=>r.type==='Gate')!,pad=file.records.find(r=>r.type==='Switch')!;
  assert.equal(codec.get(gate,'height'),1);
  assert.equal(codec.get(gate,'open'),false);
  assert.equal(codec.get(gate,'notted',false),false);
  assert.equal(codec.get(gate,'flavor'),codec.get(pad,'flavor'));
  for(const axis of ['x','y','z'])assert.equal(codec.get(gate,'force_field_color.'+axis),codec.get(pad,'tint_color_a.'+axis));
  assert.deepEqual(view.entities.filter(r=>r.type==='Door').map(r=>r.position),[[10,2,0],[11,2,0]]);
  const at=(x:number)=>file.records.filter(r=>Number(codec.get(r,'position.x'))===x&&Number(codec.get(r,'position.y'))===2&&Number(codec.get(r,'position.z'))===0);
  assert.deepEqual(at(2).map(r=>r.type).sort(),['Gem','Switch']);
  assert.deepEqual(at(4).map(r=>r.type).sort(),['Mirror','Switch']);
  assert.deepEqual(at(10).map(r=>r.type).sort(),['Door','Gate','Rock']);
  assert.deepEqual(at(6).map(r=>r.type).sort(),['Gate','Rock','Switch']);
  assert.deepEqual(at(7).map(r=>r.type).sort(),['Gate','Rock']);
  assert.deepEqual(at(26).map(r=>r.type).sort(),['Gate','Promesst_Light','Switch']);
  const inverted=at(6).find(r=>r.type==='Gate')!;
  assert.equal(codec.get(inverted,'notted'),true);
  assert.equal(codec.get(inverted,'open',false),false);
  assert.notEqual(codec.get(inverted,'flavor'),codec.get(at(6).find(r=>r.type==='Switch')!,'flavor'));
  assert.ok(view.entities.filter(r=>r.type==='Mirror').length===2&&view.entities.filter(r=>r.type==='Monster').length===2);
  assert.deepEqual(writeEntities(parseEntities(writeEntities(file))),writeEntities(file));
  const encoded=encodeShare(project,'level','native-test').bytes;
  const shared=parseShare(encoded);
  assert.deepEqual(shared.design,JSON.parse(json));
  const target=singleWorld(project);
  const engine=new EditorService('workspace');
  Object.assign(engine,{pkg,codec,sourceHash:catalog.sourceHash,build:catalog.build,unchanged:async()=>{}});
  const imported=await appendImportedLevels(engine,target,shareImport(encoded));
  assert.equal(imported.count,1);
  assert.equal(new WorldCompiler(pkg,codec).build(imported.project).changes.size,10);
  const missing={...catalog,presets:catalog.presets.filter(p=>p.mesh!=='soko1_goblin')};
  assert.throws(()=>buildAiLevel(level,'level_missing',missing,pkg,codec),error=>error instanceof AiLevelConversionError&&error.issue.values?.[0]==='goblin');
  const temporary=await fs.promises.mkdtemp(path.join(os.tmpdir(),'sstar-ai-batch-'));
  t.after(()=>fs.promises.rm(temporary,{recursive:true,force:true}));
  const library=new DownloadLibrary(temporary);
  const draft={...examples(),name:'无出口草稿',objects:examples().objects.filter(object=>object.type!=='exit')};
  const batch=JSON.stringify([examples(),level,draft]);
  engine.preview=async p=>levelView(pkg,p.template,applyProject(pkg,p,codec),codec);
  engine.objectCatalog=async()=>missing;
  const rejected=await importAiLevel(batch,async()=>engine,library,'native-test');
  assert.ok(rejected.issues?.[0].path.startsWith('$[1].objects['));
  assert.deepEqual(await library.list(),[]);
  engine.objectCatalog=async()=>catalog;
  const preview=engine.preview;
  engine.preview=async p=>{
    const view=await preview(p);
    return p.title===level.name?{...view,replayIssues:['原生机关无法构建']}:view;
  };
  const incomplete=await importAiLevel(batch,async()=>engine,library,'native-test');
  assert.equal(incomplete.issues?.[0].path,'$[1]');
  assert.match(incomplete.issues?.[0].values?.[1]??'',/原生机关无法构建/);
  assert.deepEqual(await library.list(),[]);
  engine.preview=preview;
  const accepted=await importAiLevel(batch,async()=>engine,library,'native-test');
  assert.equal(accepted.issues,undefined);
  assert.deepEqual(accepted.items.map(item=>item.name),[examples().name,level.name,draft.name]);
  const savedDraft=parseShare(await library.bytes(accepted.items[2].key)).design;
  assert.equal(savedDraft.format,'sinking-star-project');
  if(savedDraft.format==='sinking-star-project')assert.throws(()=>new WorldCompiler(pkg,codec).build(singleWorld(savedDraft)),/缺少出口/);
  const duplicate=await importAiLevel(JSON.stringify(examples()),async()=>engine,library,'native-test');
  assert.equal(duplicate.items[0].key,accepted.items[0].key);
  assert.equal((await library.list()).length,3);
  const layeredImport=await importAiLevel(JSON.stringify(layeredFixture),async()=>engine,library,'native-test');
  assert.equal(layeredImport.issues,undefined);
  assert.deepEqual(layeredImport.items.map(item=>item.name),[layeredFixture.name]);
  assert.equal((await library.list()).length,4);

  const largeLevel={...examples(),name:'大量物件',objects:[...examples().objects,...Array.from({length:3500},()=>({type:'rock',at:[1,1]}))]};
  const largeJson=JSON.stringify(largeLevel,null,2);
  assert.ok(Buffer.byteLength(largeJson,'utf8')>256*1024);
  const largeImport=await importAiLevel(largeJson,async()=>engine,library,'native-test');
  assert.equal(largeImport.issues,undefined);
  const largeDesign=parseShare(await library.bytes(largeImport.items[0].key)).design;
  assert.equal(largeDesign.format,'sinking-star-project');
  if(largeDesign.format==='sinking-star-project')
    assert.equal(applyProject(pkg,largeDesign,codec).records.filter(record=>record.type==='Rock').length,
      largeLevel.objects.filter(object=>object.type==='rock').length);

  const grateAt=[0,0,3],geometry=buildAiLevel(valid({...spatialFixture,objects:[
    ...spatialFixture.objects,{type:'floor_fence',at:grateAt,facing:'N'},{type:'floor_fence',at:[1,0,3]},
    {type:'fence',at:grateAt,edge:'W'},{type:'rock',at:grateAt,color:'#3388FF'},
    {type:'crystal',at:[1,0,3],color:'#E1569A'},
  ]}),'level_ai_3d',catalog,pkg,codec);
  const original=applyProject(pkg,geometry,codec);
  const roundTrip=parseEntities(writeEntities(original));
  const geometryView=levelView(pkg,geometry.template,roundTrip,codec);
  assert.deepEqual(geometryView.entities.filter(entity=>entity.type==='Gate').map(entity=>gateEntityDirection(entity).map(n=>Math.round(n)||0)),
    aiGateDirections.map(direction=>({E:[1,0,0],N:[0,1,0],W:[-1,0,0],S:[0,-1,0],UP:[0,0,1],DOWN:[0,0,-1]})[direction]));
  const [north,east,edge]=roundTrip.records.filter(record=>record.type==='Fence');
  assert.deepEqual([north,east].map(r=>codec.get(r,'mesh')),Array(2).fill('GAME_PROM_Bars_Ground_Straight_A'));
  assert.ok([north,east].every(r=>codec.get(r,'is_floor')&&!codec.get(r,'blocking')));
  assert.ok(!codec.get(edge,'is_floor')&&codec.get(edge,'blocking'));
  const gratePosition=[1,4,3];
  assert.deepEqual(geometryView.entities.filter(r=>r.type==='Fence').map(r=>r.position),[gratePosition,[2,4,3],gratePosition]);
  assert.deepEqual([north,east,edge].map(r=>Math.round(Number(codec.get(r,'theta_target')))),[90,0,180]);
  assert.ok(geometryView.entities.some(r=>r.type==='Rock'&&JSON.stringify(r.position)===JSON.stringify(gratePosition)));
  for(const [x,mesh,color,mirrorable] of [[1,'GAME_PROM_Boulder_B','#3388FF',false],[2,'GAME_SOKO_Crystal_A','#E1569A',true]] as const){
    const r=roundTrip.records.find(r=>r.type==='Rock'&&Number(codec.get(r,'position.x'))===x&&Number(codec.get(r,'position.z'))===3);
    assert.ok(r);
    assert.equal(codec.get(r,'mesh'),mesh);
    assert.equal(Boolean(Number(codec.get(r,'properties'))&1),mirrorable);
    for(const [axis,channel] of [...'xyz'].entries())assert.ok(Math.abs(Number(codec.get(r,'tint_color_a.'+channel))-terrainTint(color)[axis])<1e-6);
    assert.deepEqual(geometryView.entities.find(entity=>entity.id===r.id)?.tint,terrainTint(color).map(Math.fround));
  }
  assert.ok(!geometryView.terrain?.some(cell=>cell.x===1&&cell.y===4&&cell.z===3));
  const gates=roundTrip.records.filter(record=>record.type==='Gate');
  assert.deepEqual(gates.map(record=>Boolean(codec.get(record,'notted'))),aiGateDirections.map(direction=>direction==='N'));
  assert.ok(gates.every(record=>!codec.get(record,'open')&&String(codec.get(record,'flavor'))==='1'));
  assert.deepEqual(geometryView.entities.filter(entity=>entity.type==='Switch'||entity.type==='Promesst_Light').map(entity=>entity.position),
    [[1.75,3.25,0],[2.25,3.25,0],[1.75,2.75,0],[2.25,2.75,0]]);
  assert.ok(geometryView.entities.filter(entity=>entity.type==='Switch'||entity.type==='Promesst_Light').every(entity=>entity.scale?.every(n=>n===.5)));
  assert.equal(geometryView.entities.find(entity=>entity.type==='Rock')?.mesh,'GAME_PROM_Boulder_B');
  assert.deepEqual(roundTrip.records.filter(record=>record.type==='Lily').map(record=>Boolean(codec.get(record,'nonmoving'))),[false,true]);
  assert.equal(geometryView.entities.find(entity=>entity.type==='Door')?.position?.[2],3.5);
  assert.ok(geometryView.terrain?.some(cell=>cell.x===2&&cell.y===3&&cell.z===3));
  assert.equal(levelView(pkg,geometry.template,original,codec).terrain?.find(cell=>cell.x===2&&cell.y===3&&cell.z===3)?.colors?.[4],'#AAFF33');
  const colored=roundTrip.records.find(r=>r.type==='Inanimate'&&codec.get(r,'entity_name')==='editor_voxel_2,3,2'&&Math.abs(Number(codec.get(r,'position.z'))-3)<.02);
  assert.ok(colored);
  for(const [i,axis] of [...'xyz'].entries())assert.ok(Math.abs(Number(codec.get(colored,'tint_color_a.'+axis))-terrainTint('#AAFF33')[i])<1e-6);
  const [water]=geometryView.waters!;
  assert.equal(water.gridZ,-2);
  for(const [x,y,direction] of [[1,4,0],[2,4,1],[4,4,3],[1,3,2],[2,3,4]]){
    const cell=water.cells[waterIndex(water,x,y)];
    assert.equal(waterWet(cell),true);assert.equal(waterDirection(cell),direction);
  }
  assert.equal(waterWet(water.cells[waterIndex(water,3,4)]),false);

  const grateExample=JSON.parse(aiPromptMaterial('zh-CN','reference','example'));
  const zip=await readAiZip(aiZip([['01.json',examples()],['分组/01.json',spatialFixture],['分组/02.json',grateExample]]));
  assert.ok('levels' in zip);
  const packed=await buildAiZipWorld('立体合集.zip',zip.levels,engine);
  assert.ok(packed.world);
  assert.equal(packed.world.name,'立体合集');
  assert.deepEqual(packed.world.levelGroups?.map(group=>group.title),['分组']);
  assert.equal(new Set(packed.world.levels.map(stage=>stage.id)).size,3);
  assert.equal(packed.world.map.entries.length,3);
  const compiled=new WorldCompiler(pkg,codec).build(packed.world);
  const scene=compiled.changes.get('data-common/'+compiled.levelNames['level_3']+'.entities')!;
  const grate=parseEntities(scene).records.find(r=>r.type==='Fence'&&codec.get(r,'is_floor'));
  assert.ok(grate);
  assert.equal(codec.get(grate,'mesh'),'GAME_PROM_Bars_Ground_Straight_A');

  const deleted=accepted.items[0].key;
  await library.editableFile(deleted);
  const files=await library.removalPaths(deleted);
  assert.equal(files.length,3);
  let moves=0;
  await assert.rejects(library.remove(deleted,async file=>{
    if(++moves===2)throw Error('simulated error');
    await fs.promises.rename(file,file+'.test-bin');
  }),/重试/);
  assert.equal((await library.removalPaths(deleted)).length,2);
  await library.remove(deleted,file=>fs.promises.rename(file,file+'.test-bin'));
  assert.equal((await library.list()).some(row=>row.key===deleted),false);
});
