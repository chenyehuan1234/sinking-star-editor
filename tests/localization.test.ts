import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultEditorLanguage,editorLanguages} from '../src/language';

const placeholders=(value:string)=>[...value.matchAll(/\{\d+\}/g)].map(match=>match[0]).sort();

test('界面语言词库使用相同键并保留占位符',()=>{
  const chinese:Readonly<Record<string,string>>=editorLanguages[defaultEditorLanguage].messages;
  const zhKeys=Object.keys(chinese).sort();
  for(const [locale,{messages}] of Object.entries(editorLanguages)){
    const dictionary:Readonly<Record<string,string>>=messages;
    assert.deepEqual(Object.keys(dictionary).sort(),zhKeys,locale);
    for(const key of zhKeys){
      const label=locale+' · '+key;
      assert.equal(typeof dictionary[key],'string',label);
      assert.deepEqual(placeholders(dictionary[key]),placeholders(chinese[key]),label);
    }
  }
});
