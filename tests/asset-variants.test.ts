import {test} from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {assetFamilies,variantForKey,variantMatches,normalizedMaterials} from '../src/asset-variants';
import {decorationFamilies,defaultCommonAssets} from '../src/decoration-assets';
import type {ObjectCatalog,ObjectPreset} from '../src/catalog-types';
import {GamePackage,sha256} from '../src/core/package';
import {ExeReflection} from '../src/core/reflection';
import {PropertyCodec} from '../src/core/properties';
import {buildObjectCatalog,validateNativeProperties} from '../src/core/object-catalog';
import {pointLightBrightnessMax} from '../src/lighting-settings';
import {applyProject,buildChanges} from '../src/core/project';
import {createBlank} from '../src/core/blank';
import {parseEntities,position} from '../src/core/entities';
import {validateReferences} from '../src/core/mechanisms';
function preset(key:string,type='Guy',mesh='thief',values:Record<string,any>={},signature:Record<string,any>={skill_flags:4,inventory_flags:0},materials:string[]=[]):ObjectPreset{return{key,type,mesh,values:{mesh,...values},signature,materials,label:type==='Guy'?'盗贼':type,category:type==='Guy'?'character':type==='Rock'?'block':'mechanism',template:'level_'+key,sourceId:1,tags:[],parsed:true,placement:'single',verification:'native-data'};}
function catalog(presets:ObjectPreset[]):ObjectCatalog{return{version:1,schemaRevision:2,sourceHash:'test',exeHash:'test',build:'test',generatedAt:'',presets,types:[],totals:{levels:0,entities:0,types:0,meshes:0,textures:0,presets:presets.length}};}
test('空材质尾槽合并，同职业标准/替换外观保留，旧键和原数据不变',()=>{const a=preset('a','Guy','thief',{},undefined,['','']),b=preset('b','Guy','thief',{},undefined,['','','','']),alt=preset('alt','Guy','thief_alt'),c=catalog([a,b,alt]),before=JSON.stringify(c),families=assetFamilies(c);assert.equal(families.length,1);assert.equal(families[0].variants.length,2);assert.equal(variantForKey(families[0],'a'),variantForKey(families[0],'b'));assert.notEqual(variantForKey(families[0],'a'),variantForKey(families[0],'alt'));assert.equal(JSON.stringify(c),before);assert.equal(assetFamilies(c),families);assert.deepEqual(normalizedMaterials(['','metal','','']),['','metal']);});
test('门闸按类型颜色折叠，每色仅四种形态，响应配置不增加图卡',()=>{const gate=(key:string,mesh:string,sig:Record<string,any>={},materials:string[]=[])=>preset(key,'Gate','GAME_SOKO_Gate_Glyph_'+mesh,{},sig,materials),c=catalog([gate('monster','Monster_A_Down_Short',{is_monster_gate:true,height:1}),gate('blue','B_Down_Short',{height:1}),gate('down','A_Down_Short',{height:1,notted:0}),gate('response','A_Down_Short',{height:1,notted:true}),gate('up','A',{height:1}),gate('tall','A_Down',{height:1.5}),gate('side','A_Side',{height:1,sideways:true}),gate('old-tall-up','A',{height:1.5})]),before=JSON.stringify(c),g=assetFamilies(c);assert.deepEqual(g.map(f=>f.label),['普通门闸 · 金色','普通门闸 · 蓝色','怪物门闸 · 黑色']);const ordinary=g[0];assert.deepEqual(ordinary.variants.map(v=>v.label),['1格 · 外观朝下','1格 · 外观朝上','1.5格 · 外观朝下','水平横向门']);assert.equal(variantForKey(ordinary,'response'),variantForKey(ordinary,'down'));assert.equal(variantForKey(ordinary,'old-tall-up'),variantForKey(ordinary,'up'));assert.ok(variantMatches(ordinary,variantForKey(ordinary,'tall')!,'金色 1.5'));assert.ok(g.every(f=>!f.unavailable));assert.equal(JSON.stringify(c),before);});
test('方块滚石飞石颜色及原生能力只形成变体，物件类型不混淆',()=>{const c=catalog([preset('a','Rock','GAME_PROM_Boulder_A',{}, {properties:0,speed_mod:0}),preset('b','Rock','GAME_PROM_Boulder_B',{}, {properties:0,speed_mod:0}),preset('mirror','Rock','GAME_PROM_Boulder_Mirrorable_A',{}, {properties:1,speed_mod:0}),preset('cube','Rock','cube',{}, {properties:0,speed_mod:0}),preset('skip','Rock','GAME_SKIP_Stone_A',{}, {properties:2,speed_mod:0})]),g=assetFamilies(c);assert.equal(g.length,3);assert.equal(g.find(f=>f.label==='滚石')?.variants.length,3);assert.ok(g.some(f=>f.label==='方块'));assert.ok(g.some(f=>f.label==='飞石'));});
test('变体保留能力装备与组合场景依赖，查询命中同一个变体',()=>{const a=preset('a'),b=preset('b','Guy','thief',{}, {skill_flags:260,inventory_flags:1}),assembly={...a,key:'assembly',placement:'assembly' as const};const c=catalog([a,b,assembly]),g=assetFamilies(c)[0];assert.equal(g.variants.length,3);assert.ok(variantForKey(g,'b')?.label.includes('女王'));assert.ok(variantMatches(g,variantForKey(g,'b')!,'THIEF 女王'));assert.equal(variantMatches(g,variantForKey(g,'a')!,'女王'),false);assert.ok(variantForKey(g,'assembly')?.details.includes('场景环境'));});
import {layoutAssets,rememberAssetScroll,restoreAssetScroll} from '../src/asset-layout';
test('装饰按用途和原生来源检索，展开后保留精确材质预设',()=>{
 const decor=(key:string,mesh:string,material=''):ObjectPreset=>({...preset(key,'Inanimate',mesh,{}, {},[material]),category:'decoration'});
 const c=catalog([decor('forest','FOL_FORE_Grass_AA'),decor('wood','ARCH_Wood_Door','wood'),decor('stone','ARCH_Wood_Door','stone'),decor('unknown','XYZ_A')]);
 const door=decorationFamilies(c,{category:'architecture',subgroup:'doors'})[0];
 assert.equal(door.countVariants?.(),2);
 assert.equal(door.variants.length,1);
 assert.equal(door.moreVariants,true);
 assert.deepEqual(decorationFamilies(c,{category:'other'}).map(family=>family.variants[0].preset.key),['unknown']);
 const expanded=decorationFamilies(c,{expanded:{[door.id]:true},query:'门窗 level_stone stone'});
 assert.deepEqual(expanded[0].variants.map(variant=>variant.preset.key),['stone']);
 const all=decorationFamilies(c,{expanded:{[door.id]:true}}).find(family=>family.id===door.id)!;
 assert.equal(all.variants.length,2);
 assert.ok(defaultCommonAssets(c).includes('forest'));
});
test('装饰区分花槽墙、花盆和植物，按模型用途分类动画变体',()=>{
 const models=[
  ['wall','ARCH_Academy_Greenhouse_Planter_Wall_A_Corner_Round_A'],
  ['windowWall','ARCH_Order_Wall_Lg_A_3M_Window_A_Planter_A'],
  ['pot','ARCH_Academy_Greenhouse_Pot_B','Procedurally_Animating'],
  ['lotus','FOL_SWAM_Aquatic_Lotus_Flower_A','Procedurally_Animating'],
  ['kelp','TER_DET_Kelp_Plant_A'],
  ['bush','Beach_UnderBrush_A'],
  ['rock','TER_MTN_Craggy_Column_A','Procedurally_Animating'],
  ['terrain','TER_BASE_drowner_Terrain_A'],
  ['light','VFX_Cloud_A','Animating'],
  ['unknown','ORIG_Planting_A'],
 ];
 const c=catalog(models.map(([key,mesh,type])=>({...preset(key,type??'Inanimate',mesh),category:'decoration'})));
 const ids=(category:string,subgroup?:string)=>decorationFamilies(c,{category,subgroup}).map(family=>family.variants[0].preset.key);
 assert.deepEqual(ids('architecture','walls'),['wall','windowWall']);
 assert.deepEqual(ids('plants'),['lotus','kelp','bush']);
 assert.deepEqual(ids('props'),['pot']);
 assert.deepEqual(ids('landscape','rocks'),['rock']);
 assert.deepEqual(ids('landscape','ground'),['terrain']);
 assert.deepEqual(ids('effects'),['light']);
 assert.deepEqual(ids('other'),['unknown']);
});
test('草素材按中文用途分组，同模型同材质合并并可查找原有键',()=>{
 const grass=(p:ObjectPreset)=>({...p,category:'decoration' as const});
 const mesh='FOL_FORE_Grass_AA';
 const families=assetFamilies(catalog([
  grass(preset('original','Inanimate',mesh)),grass(preset('alias','Inanimate',mesh,{'position.x':2})),
  grass(preset('tinted','Inanimate',mesh,{'tint_color_a.z':.5})),
  preset('gameplay','Tree',mesh),
  grass(preset('water','Inanimate','TER_DET_SeaWeed_A')),preset('root','Fence','GAME_PROM_Bars_Straight_C_Short'),
  {...preset('light','Point_Light','editorUI_point_light'),category:'excluded'},
 ]));
 const forest=families.find(f=>f.label==='林地草')!;
 assert.equal(forest.category,'decoration');
 assert.equal(families.find(f=>f.label==='玩法草丛')?.category,'block');
 assert.equal(forest.variants.length,2);
 assert.equal(variantForKey(forest,'alias'),variantForKey(forest,'original'));
 assert.ok(variantMatches(forest,forest.variants[0],'林地草 grass'));
 assert.ok(families.some(f=>f.label==='水草'&&f.category==='decoration'));
 assert.ok(families.some(f=>f.label==='树根栅栏'));
 assert.ok(families.every(f=>f.type!=='Point_Light'));
});
const game=process.env.SINKING_STAR_GAME;
test('原生草丛根系和光源可保存重开，删除光源后仍保留其他改动',{skip:!game},()=>{
 const pkg=new GamePackage(fs.readFileSync(path.join(game!,'data','levels.package')));
 const c=new PropertyCodec(new ExeReflection(fs.readFileSync(path.join(game!,'sinking_star.exe'))));
 const catalog=buildObjectCatalog(pkg,c,'native-test',fs.readdirSync(path.join(game!,'data-pc')));
 const grass=catalog.presets.find(p=>p.type==='Tree'&&p.mesh==='FOL_FORE_Grass_AA')!;
 const point=catalog.presets.find(p=>p.type==='Point_Light'&&p.parsed)!;
 const roots=catalog.presets.find(p=>p.type==='Fence'&&p.mesh==='GAME_PROM_Bars_Straight_C_Short'&&p.parsed)!;
 assert.ok(grass?.placementValues&&point?.placementValues&&roots);
 const project=createBlank(sha256(pkg.buffer),'native-test',8,8);
 project.name='qa_vegetation_lighting';
 const initial=applyProject(pkg,project,c);
 const sun=initial.records.find(record=>record.type==='Sun')!;
 const grassId=900*0x100000+1,rootId=grassId+1,pointId=rootId+1;
 project.operations.push(
  {kind:'prefab',id:grassId,template:grass.template,sourceId:grass.sourceId,position:[3,3,0],values:grass.placementValues},
  {kind:'prefab',id:rootId,template:roots.template,sourceId:roots.sourceId,position:[3,3,-1],values:{belongs_to_tree:grassId}},
  {kind:'prefab',id:pointId,template:point.template,sourceId:point.sourceId,position:[4,4,1],values:point.placementValues},
  {kind:'transform',id:sun.id,rotation:[0,Math.SQRT1_2,0,Math.SQRT1_2]},
  {kind:'transform',id:pointId,position:[5,4,2]},
  {kind:'properties',id:pointId,values:{brightness:pointLightBrightnessMax,outer_radius:4,casts_omni_shadows:true}},
 );
 const reopened=JSON.parse(JSON.stringify(project)) as typeof project;
 const read=()=>parseEntities(buildChanges(pkg,reopened,c).get('data-common/'+project.name+'.entities')!);
 const produced=read(),find=(id:number)=>produced.records.find(record=>record.id===id)!;
 assert.deepEqual(validateReferences(c,produced),[]);
 assert.equal(c.get(find(grassId),'mesh'),'FOL_FORE_Grass_AA');
 assert.equal(c.get(find(rootId),'belongs_to_tree'),grassId);
 assert.equal(c.get(find(pointId),'brightness_units'),1);
 assert.equal(c.get(find(pointId),'brightness'),pointLightBrightnessMax);
 assert.throws(()=>validateNativeProperties(c,'Point_Light',{brightness:pointLightBrightnessMax+1}),/数值无效/);
 assert.throws(()=>validateNativeProperties(c,'Point_Light',{outer_radius:100001}),/数值无效/);
 assert.equal(c.get(find(pointId),'outer_radius'),4);
 assert.equal(c.get(find(pointId),'casts_omni_shadows'),true);
 assert.deepEqual(position(find(pointId)),[5,4,2]);
 assert.notDeepEqual(find(sun.id).diff,sun.diff);
 reopened.operations.push({kind:'delete',id:pointId});
 assert.ok(!read().records.some(record=>record.id===pointId));
 reopened.operations.pop();
 assert.deepEqual(read().records.find(record=>record.id===pointId)?.diff,find(pointId).diff);
});
test('展开变体按基础行插入，收起移除子行且布局不重叠',()=>{const f=assetFamilies(catalog([preset('a'),preset('alt','Guy','thief_alt'),preset('b','Guy','cleric'),preset('c','Guy','warrior')]));const collapsed=layoutAssets(f,2,80,{}),expanded=layoutAssets(f,2,80,{'Guy:thief':true},55);assert.equal(collapsed.rows.length,2);assert.equal(expanded.rows.length,4);assert.deepEqual(expanded.rows.map(r=>r.kind),['families','heading','variants','families']);assert.ok(expanded.rows.every((r,i)=>!i||r.top===expanded.rows[i-1].top+expanded.rows[i-1].height));const child=expanded.rows.find(r=>r.kind==='variants')!;const saved=rememberAssetScroll(expanded.rows,child.top+8);assert.equal(restoreAssetScroll(saved,expanded.rows,1000),child.top+8);assert.equal(restoreAssetScroll({...saved,anchor:'alt'},expanded.rows,1000),child.top+8);assert.equal(restoreAssetScroll({...saved,anchor:'alt'},collapsed.rows,1000),8);});
