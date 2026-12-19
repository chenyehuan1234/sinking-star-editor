import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {dialogueZone,validatePresentation,validateSequences,scopedSequences,type StoryCue} from '../src/presentation';
import {levelSets,overrideLevelGlyphs} from '../src/core/level-sequences';
import {newWorld,WorldCompiler,validateWorld} from '../src/core/world';
import {scopedWorld} from '../src/core/runs';
import {createBlank,blankHeroId} from '../src/core/blank';
import {encodeShare,parseShare} from '../src/core/share';
import {applyProject,levelView} from '../src/core/project';
import {GamePackage,sha256} from '../src/core/package';
import {ExeReflection} from '../src/core/reflection';
import {PropertyCodec} from '../src/core/properties';
import {parseEntities} from '../src/core/entities';
import {removeWorldLevel} from '../src/editor-organization';
import {dialogueId} from '../src/core/story';
import {dialogueLibrary,isSubtitlePath,parseSubtitles,storyAssets} from '../src/main/dialogues';
import {validTestState} from '../src/main/playtest-copy';
import {validateLevelSettings} from '../src/level-settings';

function example(hash='a'.repeat(64)){
  const w=newWorld(hash,'test');
  w.levelGroups=[{id:'folder',title:'分组'}];
  for(const id of ['first','second','third']){
    const p=createBlank(w.sourceHash,'test',8,8);p.name=id;
    p.operations.push({kind:'prefab',id:944000001,template:'mirror_1',sourceId:1048615,position:[7,7,0]});
    w.levels.push({id,title:id,project:p,folderId:'folder'});
    w.map.entries.push({id:'entry_'+id,title:id,levelId:id,x:6+w.levels.length,y:5});
  }
  w.sequences=[{id:'seq',title:'章节',levelIds:['second','first']}];
  return w;
}
const custom:StoryCue={trigger:'start',target:blankHeroId,delay:.4,lines:[
  {speaker:'warrior',text:'第一行',seconds:3},{speaker:'wizard',text:'第二行',seconds:2.5}
]};

test('序列独立于目录，使用关卡 ID、顺序和返回节点，保留独立关卡原格式',()=>{
  const w=example();w.levels[0].project.presentation={glyph:'mirrors stones'};
  validateWorld(w);
  const names={first:'aa',second:'bb',third:'cc'},files=levelSets(w,names);
  assert.equal(files.size,2);
  assert.equal(files.get('data/level_sets/bb.level_set')?.toString(),'[1]\nbb\naa\n*level_glyphs mirrors stones\n*choice\n');
  assert.equal(files.get('data/level_sets/cc.level_set')?.toString(),'[1]\ncc\n');
  assert.equal(scopedWorld(w,{mode:'single',levelIds:['first']}).sequences,undefined);
  assert.deepEqual(scopedWorld(w,{mode:'subset',levelIds:['first','second']}).sequences,w.sequences);
  assert.deepEqual(scopedSequences([{id:'s',title:'s',levelIds:['first','second','third']}],new Set(['first','third'])),[]);
  assert.throws(()=>validateSequences([...w.sequences!,{id:'other',title:'2',levelIds:['first']}],w.levels));
  assert.throws(()=>validateSequences([{id:'other',title:'2',levelIds:['missing']}],w.levels));
  removeWorldLevel(w,'second');validateWorld(w);
  assert.deepEqual(w.sequences?.[0].levelIds,['first']);
});
test('原版序列只更改指定图案，保留注释、换行、其他场景和选择节点',()=>{
  const before=Buffer.from('[1]\r\n*glyphs star\r\n# a\r\na\r\n*level_glyphs mirrors stones  # test\r\nb\r\n*choice\r\n');
  const after=overrideLevelGlyphs(before,new Map([['a','heroes'],['b','end2']]));
  assert.equal(after.toString(),'[1]\r\n*glyphs star\r\n# a\r\na\r\n*level_glyphs heroes  # test\r\nb\r\n*level_glyphs end2\r\n*choice\r\n');
  assert.equal(overrideLevelGlyphs(before,new Map([['c','heroes']])),before);
});
test('分享包往返保留对白和序列，拒绝重复触发、非法图案和字幕指令',()=>{
  const w=example();w.levels[0].project.presentation={glyph:'star',cues:[custom]};
  const {design}=parseShare(encodeShare(w,'project','test').bytes);
  assert.equal(design.format,'sinking-star-world');
  if(design.format==='sinking-star-world'){
    assert.deepEqual(design.sequences,w.sequences);
    assert.deepEqual(design.levels[0].project.presentation,w.levels[0].project.presentation);
  }
  assert.throws(()=>validatePresentation({cues:[custom,custom]}));
  assert.throws(()=>validatePresentation({glyph:'star\n*choice' as never}));
  for(const text of ['  ::: overwrite','! external','foo\n= wizard','++ skip','']){
    assert.throws(()=>validatePresentation({cues:[{trigger:'area',target:1,lines:[{text,speaker:'wizard',seconds:3}]}]}));
  }
  assert.throws(()=>validateLevelSettings({introTime:Infinity}));
  assert.throws(()=>validateLevelSettings({introFov:180}));
  assert.throws(()=>validateLevelSettings({introDistance:-50}));
});
test('自写对白仅生成副本数据，原版语音别名及恢复路径白名单有效',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sstar-story-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const name='data/strings/subtitles/s-cn.subtitles',filename=path.join(root,name);
  fs.mkdirSync(path.dirname(filename),{recursive:true});
  const original='[1]\n::: original\n= sailor +0.0 3 ! track\n++ note\n对白\n= _ +0.0\n';
  fs.writeFileSync(filename,original);
  assert.deepEqual(parseSubtitles(original+':: other\n= warrior +0.0   2\n另一段\n: third\n第三段\n',new Set()).map(c=>c.id),['original','other','third']);
  assert.deepEqual(parseSubtitles(original,new Set(['track'])),[{id:'original',audio:true,speakers:['sailor'],text:'对白'}]);
  const p=example().levels[0].project;p.presentation={cues:[custom,{trigger:'win',target:blankHeroId,clip:'original'}]};
  const assets=await storyAssets(root,[p,p]),data=assets.get(name)!.toString();
  assert.equal(fs.readFileSync(filename,'utf8'),original);
  assert.ok(data.startsWith(original));assert.equal(data.split(dialogueId(custom)).length,2);
  assert.equal(parseSubtitles(data,new Set())[1].text,'第一行\n第二行');
  assert.equal(assets.size,1);
  const consecutive:StoryCue={trigger:'start',target:blankHeroId,lines:[
    {speaker:'warrior',seconds:2,text:'一'},{speaker:'warrior',seconds:1.5,text:'二'},{speaker:'wizard',seconds:3,text:'三'}]};
  const timed=(await storyAssets(root,[{...p,presentation:{cues:[consecutive]}}])).get(name)!.toString();
  assert.ok(timed.includes('= warrior +0.0   3.500'));
  assert.ok(timed.includes('= warrior +2.000'));
  assert.ok(timed.includes('= wizard +0.0   3.000'));
  const hash='1'.repeat(64),state={version:1,sourceHash:hash,deployedHash:hash,aux:[name]};
  assert.ok(validTestState(state));
  for(const unsafe of ['data/strings/subtitles/../en.subtitles','data/strings/subtitles/test.subtitles','data/levels.package']){
    assert.ok(!isSubtitlePath(unsafe));assert.ok(!validTestState({...state,aux:[unsafe]}));
  }
  p.presentation.cues=[{trigger:'win',target:blankHeroId,clip:'missing'}];
  await assert.rejects(storyAssets(root,[p]),/missing/);
});

const root=process.env.SINKING_STAR_GAME??'';
test('本机原版数据 · 独立放置女王、玻璃、标牌，三关编译、四种剧情触发和入场参数读回',{skip:!root},async()=>{
  const pkg=new GamePackage(fs.readFileSync(path.join(root,'data/levels.package')));
  const c=new PropertyCodec(new ExeReflection(fs.readFileSync(path.join(root,'sinking_star.exe'))));
  const w=example(sha256(pkg.buffer)),p=w.levels[0].project;
  const variants:[string,number][]=[
    ['all_together_now',94371949],['end3_denoise_pool',112197648],['allocate_heroes_end3',112197696],['end3_pipeline_setup',95420495],['design_corner',59768929],
    ['allocate_heroes_end3',95420426],['elevator_mechanic',94371850],['all_together_now',94371850],['fix_exploit_promesst_overworld',141561090],
    ['overworld',94390330],['all_together_now',94372079],['fix_exploit_promesst_overworld',111149187],
    ['all_together_now',115343362],['allocate_heroes_v2',115343395],['end3_off_topic_alt',135266331],['end3_off_topic_alt',111150536],['end2_heroes_1_2',115343709],
    ['intro',111149186],['intro',115344990],['intro',115344889]
  ];
  const flags=c.reflection.enumValues(c.reflection.flatten('Undoable_Entity_Data').find(f=>f.name==='entity_flags')!.type);
  const mask=flags.filter(f=>/^(PLAYABLE_IN_PRELUDE|IN_EXISTENCE_GROUP|CURRENTLY_EXISTS|EXISTS_FOR_COSMETIC.*)$/.test(f.name)).reduce((m,f)=>m|BigInt(f.value),0n);
  for(const [i,[template,sourceId]] of variants.entries()){
    const original=parseEntities(pkg.get('data-common/'+template+'.entities')).records.find(r=>r.id===sourceId)!;
    const id=944000100+i;
    const project=structuredClone(p);
    project.operations.push({kind:'prefab',template,sourceId,id,position:[1,2,0]});
    const result=applyProject(pkg,project,c).records.find(r=>r.id===id)!;
    assert.equal(Number(c.get(result,'group_id',0)),0);
    assert.equal(BigInt(String(c.get(result,'entity_flags',0))),BigInt(String(c.get(original,'entity_flags',0)))&~mask);
    for(const field of ['skill_flags','is_floor','blocking','is_solid_wall','line1','image','unlock_freezers_with_rank','mesh','materials'])
      assert.deepEqual(c.get(result,field,''),c.get(original,field,''));
  }
  const zone=944000002,checkpoint=944000003;
  p.operations.push(dialogueZone(zone,2,2,0,2,3),
    {kind:'prefab',id:checkpoint,template:'intro',sourceId:115343706,position:[0,0,0]},
    {kind:'levelSettings',id:0,values:{introDistance:1.1,introFov:45,introTime:2}});
  p.presentation={glyph:'heroes',cues:[custom,{trigger:'area',target:zone,clip:'beam_shatter_wish'},
    {trigger:'win',target:blankHeroId,clip:'3d_intro_heights_end'},{trigger:'checkpoint',target:checkpoint,clip:'3d_intro_heights',delay:2}]};
  const f=applyProject(pkg,p,c);
  assert.deepEqual(levelView(pkg,p.template,f,c).entities.find(e=>e.id===zone)?.story?.size,[2,3,2]);
  const out=new WorldCompiler(pkg,c).build(w),file=parseEntities(out.changes.get('data-common/'+out.levelNames.first+'.entities')!);
  const get=(type:string,key:string)=>c.get(file.records.find(r=>r.type===type)!,key);
  assert.equal(get('Guy','initial_bark'),dialogueId(custom));
  assert.equal(get('Guy','win_bark'),'3d_intro_heights_end');
  assert.equal(get('Checkpoint','story'),'3d_intro_heights');
  assert.equal(get('Checkpoint','story_delay'),2);
  assert.equal(get('Marker','script_name'),'bark');
  assert.equal(get('Marker','position.x'),2.5);
  assert.equal(get('Marker','props.box_extents.x'),1);
  assert.equal(get('Marker','props.box_extents.y'),1.5);
  assert.equal(get('Marker','string_parameter'),'beam_shatter_wish');
  assert.equal(get('Settings','intro_time_override'),2);
  assert.ok(Math.abs(Number(get('Settings','intro_distance_override'))-1.1)<.0001);
  assert.equal(get('Settings','intro_fov_override'),45);
  assert.equal([...out.changes.keys()].filter(k=>k.endsWith('.level_set')).length,2);
  for(const language of ['zh-CN','en'] as const){
    const clips=await dialogueLibrary(root,language);
    assert.ok(clips.find(x=>x.id==='beam_shatter_wish')?.audio);
    assert.equal(new Set(clips.map(c=>c.id)).size,clips.length);
  }
  assert.ok((await storyAssets(root,[p])).has('data/strings/subtitles/s-cn.subtitles'));
});
