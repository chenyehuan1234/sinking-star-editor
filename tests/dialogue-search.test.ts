import test from 'node:test';
import assert from 'node:assert/strict';
import {dialogueLibrary} from '../src/main/dialogues';
import {boundDialogue,dialogueExcerpt,dialogueIndex,dialogueKeywords,dialogueMatches,dialogueSearchText} from '../src/renderer/dialogue-search';

const example={id:'wizard_bowl',speakers:['wizard','warrior'],audio:true,text:'走吧。\n箱子旁边有宝石。'};
const clips=new Map([[example.id,example]]);
const search=(query:string)=>dialogueMatches(dialogueIndex(example).search,dialogueKeywords(query));

test('对白搜索支持中文角色、英文编号和多关键字，返回实际命中的台词',()=>{
  assert.ok(search('  法师　WIZARD_BOWL  宝石 '));
  assert.ok(search('战士  箱子'));
  assert.ok(search('ＷＩＺＡＲＤ'));
  assert.ok(search('  '));
  assert.ok(!search('法师 出口'));
  assert.equal(dialogueExcerpt(example.text,dialogueKeywords('法师 宝石')),'箱子旁边有宝石。');
  assert.equal(dialogueExcerpt(example.text,dialogueKeywords('wizard_bowl')),'走吧。');
});

test('本关检索采用当前绑定，覆盖模板和关闭对白都会同步',()=>{
  const origin={trigger:'start',target:1} as const;
  assert.equal(boundDialogue(undefined,example.id,clips),example);
  assert.equal(boundDialogue({...origin,clip:''},example.id,clips),undefined);
  assert.equal(boundDialogue({...origin,clip:'other'},example.id,clips)?.id,'other');
  const clip=boundDialogue({...origin,lines:[{speaker:'queen',text:'去河边',seconds:2}]},example.id,clips)!;
  const text=dialogueSearchText('开局','#1',dialogueIndex(clip).search);
  assert.ok(dialogueMatches(text,dialogueKeywords('开局 女王 #1 河边')));
  assert.ok(!dialogueMatches(text,dialogueKeywords('宝石')));
});

const root=process.env.SINKING_STAR_GAME;
test('原版对白库可按中英文角色和后续台词检索',{skip:!root},async()=>{
  for(const language of ['zh-CN','en'] as const){
    const entries=(await dialogueLibrary(root!,language)).map(dialogueIndex);
    const example=entries.find(({clip})=>clip.audio&&clip.speakers.includes('warrior')&&clip.text.includes('\n'))!;
    const line=example.clip.text.split('\n')[1];
    const terms=dialogueKeywords('战士 WARRIOR '+line);
    assert.ok(entries.filter(row=>dialogueMatches(row.search,terms)).includes(example));
    assert.equal(dialogueExcerpt(example.clip.text,dialogueKeywords(line)),line);
  }
});
