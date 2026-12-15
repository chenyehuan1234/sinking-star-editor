import {sha256} from './package';
import type {EntityFile} from './entities';
import type {PropertyCodec} from './properties';
import type {NativeStory,StoryCue} from '../presentation';

export function dialogueId(cue:StoryCue){
  if(cue.lines===undefined)return cue.clip;
  const canonical=cue.lines.map(({speaker,text,seconds})=>[speaker,text,seconds]);
  return 'sstar_dialogue_'+sha256(JSON.stringify(canonical)).slice(0,24);
}

export function nativeStory(type:string,raw:Record<string,unknown>):NativeStory|undefined{
  if(type==='Guy')return {start:String(raw.initial_bark??''),win:String(raw.win_bark??''),delay:Number(raw.initial_bark_delay??0)};
  if(type==='Checkpoint')return {checkpoint:String(raw.story??''),delay:Number(raw.story_delay??0)};
  if(type==='Marker'&&(raw.script_name==='bark'||String(raw.entity_name??'').startsWith('editor_dialogue_zone_')))
    return {area:String(raw.string_parameter??''),size:['x','y','z'].map(a=>2*Number(raw['props.box_extents.'+a]??1)) as [number,number,number]};
}

export function applyStory(codec:PropertyCodec,file:EntityFile,cues:StoryCue[]){
  const indices=new Map(file.records.map((r,i)=>[r.id,i]));
  for(const cue of cues){
    const index=indices.get(cue.target);
    if(index===undefined)throw Error('剧情触发对象已删除 #'+cue.target);
    const r=file.records[index],id=dialogueId(cue);
    const expected=cue.trigger==='area'?'Marker':cue.trigger==='checkpoint'?'Checkpoint':'Guy';
    if(r.type!==expected)throw Error('剧情触发对象类型不匹配 #'+r.id);
    const script=cue.trigger==='area'?codec.get(r,'script_name',''):'';
    if(cue.trigger==='area'&&script!=='bark'&&(script!==''||!String(codec.get(r,'entity_name','')).startsWith('editor_dialogue_zone_')))
      throw Error('不能覆盖其他逻辑标记的脚本');
    const delay=cue.delay??0;
    file.records[index]=codec.patch(r,cue.trigger==='start'?{initial_bark:id,initial_bark_delay:delay}:
      cue.trigger==='win'?{win_bark:id}:cue.trigger==='checkpoint'?{story:id,story_delay:delay}:
      {script_name:id?'bark':'',string_parameter:id});
  }
}
