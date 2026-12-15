import type {PrefabOp,WorldLevel} from './shared';

export const glyphChoices={
  heroes:'英雄',mirrors:'镜子',beams:'光束',stones:'飞石',star:'星形',
  'heroes mirrors':'英雄 + 镜子','heroes beams':'英雄 + 光束','heroes stones':'英雄 + 飞石',
  'mirrors beams':'镜子 + 光束','mirrors stones':'镜子 + 飞石','stones beams':'飞石 + 光束',
  end1:'终章一',end2:'终章二',end3:'终章三',
} as const;
export type Glyph=keyof typeof glyphChoices;
export interface LevelSequence {id:string;title:string;levelIds:string[]}
export interface DialogueClip {id:string;text:string;speakers:string[];audio:boolean}
export const speakers={warrior:'战士',sailor:'水手',wizard:'法师',druid:'德鲁伊',thief:'盗贼',bard:'吟游诗人',trader:'商人',queen:'女王',dragon:'龙',priestess:'女祭司',gemsman:'宝石商人',magistrate:'执政官'};
export interface DialogueLine {speaker:keyof typeof speakers;text:string;seconds:number}
export type Trigger='start'|'win'|'area'|'checkpoint';
export type Dialogue={clip:string;lines?:never}|{lines:DialogueLine[];clip?:never};
export type StoryCue={trigger:Trigger;target:number;delay?:number}&Dialogue;
export interface LevelPresentation {glyph?:Glyph;cues?:StoryCue[]}
export interface NativeStory {start?:string;win?:string;area?:string;checkpoint?:string;delay?:number;size?:[number,number,number]}

// The native Marker stores half-extents. The editor works in full grid cells.
export function dialogueZone(id:number,x:number,y:number,z:number,width:number,height:number):PrefabOp{
  return {kind:'prefab',template:'beam_shatter',sourceId:115343362,id,
    position:[x+(width-1)/2,y+(height-1)/2,z+.5],values:{
      entity_name:'editor_dialogue_zone_'+id,script_name:'',string_parameter:'',is_point_marker:false,
      'props.box_extents.x':width/2,'props.box_extents.y':height/2,'props.box_extents.z':1
    }};
}

export function validateSequences(sequences:LevelSequence[]|undefined,levels:WorldLevel[]){
  if(sequences===undefined)return;
  if(!Array.isArray(sequences))throw Error('连续关卡列表无效');
  const all=new Set(levels.map(l=>l.id)),seen=new Set<string>(),ids=new Set<string>();
  for(const seq of sequences){
    if(!seq||typeof seq.id!=='string'||!/^[\w-]{1,80}$/.test(seq.id)||ids.has(seq.id)||typeof seq.title!=='string'||!seq.title.trim()||seq.title.length>100||!Array.isArray(seq.levelIds))throw Error('连续关卡序列无效');
    ids.add(seq.id);
    for(const id of seq.levelIds){
      if(!all.has(id)||seen.has(id))throw Error('连续关卡中存在重复或已移除的关卡');
      seen.add(id);
    }
  }
}

// Partial exports must never join two levels across a missing middle level.
export function scopedSequences(groups:LevelSequence[]|undefined,selected:Set<string>){
  const reserved=new Set(groups?.map(group=>group.id));
  let serial=0;
  function splitId(){
    let id:string;
    do{id='part_'+serial++;}while(reserved.has(id));
    reserved.add(id);return id;
  }
  return groups?.flatMap(group=>{
    const spans:string[][]=[];
    let part:string[]=[];
    for(const id of group.levelIds){
      if(!selected.has(id)){part=[];continue;}
      if(!part.length)spans.push(part);
      part.push(id);
    }
    return spans.filter(span=>span.length>1).map((levelIds,i)=>({...group,id:i?splitId():group.id,levelIds}));
  });
}

export function validatePresentation(p:LevelPresentation|undefined){
  if(p===undefined)return;
  if(!p||typeof p!=='object'||Array.isArray(p)||p.glyph!==undefined&&(typeof p.glyph!=='string'||!Object.hasOwn(glyphChoices,p.glyph)))throw Error('无效的进场图案');
  if(p.cues===undefined)return;
  if(!Array.isArray(p.cues))throw Error('剧情列表无效');
  const seen=new Set<string>();
  for(const cue of p.cues){
    if(!cue||!['start','win','area','checkpoint'].includes(cue.trigger)||!Number.isInteger(cue.target)||cue.target<=0||cue.target>0xffffffff)throw Error('无效的剧情触发对象');
    const key=cue.trigger+':'+cue.target;
    if(seen.has(key))throw Error('同一触发点只能绑定一段对话');
    seen.add(key);
    if(cue.delay!==undefined&&(!['start','checkpoint'].includes(cue.trigger)||!Number.isFinite(cue.delay)||cue.delay<0||cue.delay>600))throw Error('对话延迟应为 0–600 秒');
    if(cue.clip!==undefined){
      if(typeof cue.clip!=='string'||!/^[a-zA-Z0-9_.-]{0,160}$/.test(cue.clip)||cue.lines!==undefined)throw Error('原版对话编号无效');
    }else{
      if(!Array.isArray(cue.lines)||!cue.lines.length||cue.lines.length>100)throw Error('请填写 1–100 句台词');
      for(const line of cue.lines){
        if(!line||typeof line.speaker!=='string'||!Object.hasOwn(speakers,line.speaker)||!Number.isFinite(line.seconds)||line.seconds<.5||line.seconds>60)throw Error('每句台词需选择说话人，显示时间为 0.5–60 秒');
        if(typeof line.text!=='string'||!line.text.trim()||line.text.length>300||/[\x00-\x1f\u2028\u2029]/.test(line.text)||/^(?:[=+#!@:*\[\]$]|\/\/)/.test(line.text.trim()))throw Error('请填写 1–300 字的单行台词，不能以字幕控制符开头');
      }
    }
  }
}
