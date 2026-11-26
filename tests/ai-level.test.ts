import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {aiBeamColors,aiHeroPresets,aiLevelBatchFormat,aiLevelLimits,aiLevelVersion,parseAiLevel,parseAiLevelDocument,type AiLevel} from '../src/ai-level';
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
  const over=parseAiLevelDocument(JSON.stringify(Array.from({length:aiLevelLimits.levels+1},examples)));
  assert.ok('issues' in over&&over.issues[0].path==='$');
  const single=parseAiLevelDocument(JSON.stringify(examples()));
  assert.ok('levels' in single&&single.levels[0].path==='$');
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

test('AI 单关定位版本、字段、墙面、越界、非法重叠、频道和素材错误',()=>{
  const base=examples();
  invalid({...base,version:3},'$.version');
  invalid({...base,solution:[]},'$.solution');
  invalid({...base,grid:['....X#',...base.grid.slice(1)]},'$.grid[0][4]');
  invalid({...base,grid:['....',...base.grid.slice(1)]},'$.grid[1]');
  invalid({...base,objects:[...base.objects,{type:'rock',at:[1,3]}]},'$.objects[5].at');
  invalid({...base,objects:[...base.objects,{type:'rock',at:[-1,1]}]},'$.objects[5].at');
  invalid({...base,objects:[...base.objects,{type:'rock',at:[1,1]}]},'$.objects[5].at');
  invalid({...base,objects:[...base.objects,{type:'rock',at:[2,1],z:0}]},'$.objects[5].z');
  invalid({...base,objects:[...base.objects,{type:'gate',at:[3,1],channel:'other'}]},'$.objects[5].channel');
  invalid({...base,objects:[...base.objects,{type:'hero',at:[3,1],role:'fake'}]},'$.objects[5].role');
  invalid({...base,objects:[...base.objects,{type:'beam',at:[3,1],color:6,facing:'Z'}]},'$.objects[5].color');
  invalid({...base,objects:[...base.objects,{type:'dragon',at:[3,1],facing:90}]},'$.objects[5].facing');
  invalid({...base,objects:base.objects.filter(o=>o.type!=='exit')},'$.objects');
  invalid({...base,channels:{amber:'gold'}},'$.channels.amber');
  invalid(JSON.stringify({...base,channels:{amber:'#E5A33B'}}).replace('"amber":"#E5A33B"','"amber":"#E5A33B","__proto__":"#000000"'),'$.channels.__proto__');
  invalid(' '.repeat(aiLevelLimits.bytes+1),'$');
});

test('AI 单关支持合法叠放，单开关频道和供电依赖可提示后继续打开',()=>{
  const base=examples();
  const document={...base,objects:[...base.objects.filter(o=>o.type!=='gate'),
    {type:'crystal',at:[2,1]}, {type:'gem',at:[1,0]}, {type:'gem_slot',at:[1,0]}, {type:'beam',at:[0,0],color:'blue',facing:'E'}]};
  valid(document);
  const result=parseAiLevel(JSON.stringify(document));
  assert.ok('warnings' in result&&result.warnings.some(issue=>issue.path==='$.channels.amber'));
  invalid({...document,objects:[...document.objects,{type:'hero',role:'warrior',at:[2,1]}]},'$.objects[8].at');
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
  invalid({...common,objects:[...base.objects,{...gate,at:[4,1]}]},'$.objects[5].at');
  invalid({...common,objects:[...base.objects,stackedGate,{type:'rock',at:pad.at},{type:'crystal',at:pad.at}]},'$.objects[7].at');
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
  for(const object of occupants)invalid({...base,objects:[...base.objects,{...gate,at,inverted:false},{...object,at}]},'$.objects[6].at');
  invalid({...base,objects:[...base.objects,{...gate,at,inverted:'true'}]},'$.objects[5].inverted');
  invalid({...base,objects:[...base.objects,{...pad,at,inverted:true}]},'$.objects[5].inverted');
  invalid({...base,objects:[...base.objects,{...gate,at},{...gate,at}]},'$.objects[6].at');
});

const layeredFixture={
  format:'sstar-ai-level',version:aiLevelVersion,name:'双层地面',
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
  invalid({...layeredFixture,objects:[...layeredFixture.objects,{type:'fence',at:[1,0],edge:'W'}]},'$.objects[16].edge');
  const colors=layeredFixture.terrainColors;
  invalid({...layeredFixture,terrainColors:{...colors,lowerFloor:'red'}},'$.terrainColors.lowerFloor');
  invalid({...layeredFixture,terrainColors:{cells:[{at:[3,2],surface:'floor',color:'#FFFFFF'}]}},'$.terrainColors.cells[0].at');
  invalid({...layeredFixture,terrainColors:{cells:[{at:[1,0],surface:'wall',color:'#FFFFFF'}]}},'$.terrainColors.cells[0].at');
  invalid({...layeredFixture,terrainColors:{cells:[...colors.cells,colors.cells[0]]}},'$.terrainColors.cells[3].at');
  invalid({...layeredFixture,objects:[...layeredFixture.objects,{type:'rock',at:[0,1],color:'#FFFFFF'}]},'$.objects[16].color');
  invalid({...layeredFixture,objects:[...layeredFixture.objects,{type:'mirrorable_mirror',at:[0,1],facing:'N',reflection:'down'}]},'$.objects[16].reflection');
  invalid({...layeredFixture,objects:[...layeredFixture.objects,{type:'mirror',at:[0,1],facing:'N',rotate45:45}]},'$.objects[16].rotate45');
});
const root=process.env.SINKING_STAR_GAME??'';
const nativeAvailable=fs.existsSync(root+'/sinking_star.exe')&&fs.existsSync(root+'/data/levels.package');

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
      {type:'goblin',facing:'W',at:[7,8]}, {type:'dragon',facing:'N',at:[8,8]}, {type:'exit',at:[9,8]},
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
  assert.equal(codec.get(actors[0],'turn_order_id'),actors[0].id);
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
  assert.deepEqual(view.entities.find(r=>r.type==='Door')?.position,[10,2,0]);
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
  const batch=JSON.stringify([examples(),level]);
  engine.preview=async p=>levelView(pkg,p.template,applyProject(pkg,p,codec),codec);
  engine.objectCatalog=async()=>missing;
  const rejected=await importAiLevel(batch,async()=>engine,library,'native-test');
  assert.ok(rejected.issues?.[0].path.startsWith('$[1].objects['));
  assert.deepEqual(await library.list(),[]);
  engine.objectCatalog=async()=>catalog;
  const accepted=await importAiLevel(batch,async()=>engine,library,'native-test');
  assert.equal(accepted.issues,undefined);
  assert.deepEqual(accepted.items.map(item=>item.name),[examples().name,level.name]);
  const duplicate=await importAiLevel(JSON.stringify(examples()),async()=>engine,library,'native-test');
  assert.equal(duplicate.items[0].key,accepted.items[0].key);
  assert.equal((await library.list()).length,2);
  const layeredImport=await importAiLevel(JSON.stringify(layeredFixture),async()=>engine,library,'native-test');
  assert.equal(layeredImport.issues,undefined);
  assert.deepEqual(layeredImport.items.map(item=>item.name),[layeredFixture.name]);
  assert.equal((await library.list()).length,3);
});
