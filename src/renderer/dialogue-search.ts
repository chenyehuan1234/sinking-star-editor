import {speakers,type DialogueClip,type StoryCue} from '../presentation';

const labels=new Map(Object.entries({
  ...speakers,all_heroes:'全体英雄',baby_dragon:'幼龙',boat:'船',director:'导演',
  trader_clone_1:'商人分身 1',trader_clone_2:'商人分身 2',
}));
export function speakerLabel(id:string){
  const base=id.replace(/_alt$/,'');
  return labels.has(base)?labels.get(base)+(id===base?'':'（变体）'):id;
}

const normalize=(value:string)=>value.normalize('NFKC').toLowerCase();
export function dialogueKeywords(query:string){
  return normalize(query).trim().split(/\s+/).filter(Boolean);
}

export function dialogueSearchText(...fields:string[]){
  return normalize(fields.join(' '));
}

export function dialogueIndex(clip:DialogueClip){
  const names=clip.speakers.flatMap(id=>[id,speakerLabel(id)]);
  return {clip,search:dialogueSearchText(clip.id,...names,clip.text)};
}

/** An explicit empty clip overrides the original binding. */
export function boundDialogue(cue:StoryCue|undefined,native:string|undefined,library:Map<string,DialogueClip>){
  if(cue?.lines)return {
    id:'',audio:false,speakers:cue.lines.map(line=>line.speaker),
    text:cue.lines.map(line=>line.text).join('\n'),
  };
  const id=cue?.clip??native;
  return id?library.get(id)??{id,text:'',speakers:[],audio:false}:undefined;
}

export function dialogueMatches(search:string,terms:string[]){
  return terms.every(term=>search.includes(term));
}

// When a match is on the third line, show that line in the result list.
export function dialogueExcerpt(text:string,terms:string[]){
  if(!terms.length)return text.split('\n',1)[0];
  const lines=text.split('\n');
  for(const line of lines){
    const lower=normalize(line);
    const at=terms.reduce((first,term)=>{
      const i=lower.indexOf(term);
      return i<0?first:Math.min(first,i);
    },Infinity);
    if(at!==Infinity)return at>8?'…'+Array.from(line.slice(0,at)).slice(-6).join('')+line.slice(at):line;
  }
  return lines[0];
}
