import fs from 'node:fs/promises';
import path from 'node:path';
import type {EditorProject} from '../shared';
import {dialogueId} from '../core/story';
import {validatePresentation,type DialogueClip,type StoryCue} from '../presentation';

const languages=['en','s-cn','t-cn','de','fr','es','it','ja','ko','pt-br','ru'];
const subtitlePath=(lang:string)=>'data/strings/subtitles/'+lang+'.subtitles';
export const isSubtitlePath=(name:string)=>languages.some(lang=>name===subtitlePath(lang));

export function parseSubtitles(text:string,voices:Set<string>){
  const clips:DialogueClip[]=[];
  for(const section of text.split(/^:{1,3}[ \t]+/m).slice(1)){
    const [name,...lines]=section.split(/\r?\n/),id=name.trim();
    if(!/^[\w.-]+$/.test(id))continue;
    const speakers=new Set<string>(),dialogue:string[]=[];
    let voice=false;
    for(const row of lines){
      const line=row.trim();
      if(!line||line.startsWith('++')||line.startsWith('#'))continue;
      if(line.startsWith('=')){
        const speaker=line.slice(1).trim().split(/\s/)[0];
        if(speaker&&speaker!=='_')speakers.add(speaker);
        const alias=line.match(/\s!\s+([\w.-]+)/)?.[1];
        if(alias&&voices.has(alias))voice=true;
      }else dialogue.push(line);
    }
    clips.push({id,speakers:[...speakers],audio:voice||voices.has(id),text:dialogue.join('\n')});
  }
  return clips;
}

export async function dialogueLibrary(root:string,language:'zh-CN'|'en'='zh-CN'){
  const audio=new Set<string>();
  for(const language of ['Chinese','English']){
    const dir=path.join(root,'data/sound/GeneratedSoundBanks/Windows/ExternalSources',language);
    for(const name of await fs.readdir(dir).catch(()=>[] as string[])){
      if(!name.endsWith('.wem'))continue;
      audio.add(name.slice(0,-4));audio.add(name.replace(/_\d+__.*\.wem$/,''));
    }
  }
  const load=(lang:string)=>fs.readFile(path.join(root,subtitlePath(lang)),'utf8');
  return parseSubtitles(await load(language==='en'?'en':'s-cn').catch(()=>load(language==='en'?'s-cn':'en')),audio).filter(clip=>clip.id!=='actor_credits');
}

// Only generated section names and validated single-line text enter a subtitle file.
// Neither a filename nor native subtitle directives can come from a shared design.
export async function storyAssets(root:string,projects:EditorProject[]){
  const custom=new Map<string,StoryCue>(),native=new Set<string>();
  const generated=new Map<string,Buffer>();
  for(const project of projects){
    validatePresentation(project.presentation);
    for(const cue of project.presentation?.cues??[]){
      if(cue.lines)custom.set(dialogueId(cue),cue);
      else if(cue.clip)native.add(cue.clip);
    }
  }
  if(native.size){
    for(const item of await dialogueLibrary(root))native.delete(item.id);
    if(native.size)throw Error('游戏中找不到原版对话 '+[...native].join('、'));
  }
  if(!custom.size)return generated;
  const extra=['',''];
  for(const [id,cue] of custom){
    extra.push('::: '+id);
    // Each speaker turn starts a new clock. Continuation lines use offsets
    // relative to that turn, whose first line carries the total duration.
    const lines=cue.lines!;
    for(let i=0;i<lines.length;){
      const first=i;
      let total=0;
      while(i<lines.length&&lines[i].speaker===lines[first].speaker)total+=lines[i++].seconds;
      let offset=0;
      for(let j=first;j<i;j++){
        const line=lines[j];
        extra.push('= '+line.speaker+' '+(j===first?'+0.0   '+total.toFixed(3):'+'+offset.toFixed(3)),line.text.trim(),'');
        offset+=line.seconds;
      }
    }
    extra.push('= _ +0.0','','');
  }
  const body=Buffer.from(extra.join('\r\n'));
  for(const lang of languages){
    const rel=subtitlePath(lang);
    const source=await fs.readFile(path.join(root,rel)).catch(error=>{
      if(error.code==='ENOENT')return undefined;
      throw error;
    });
    if(source)generated.set(rel,Buffer.concat([source,body]));
  }
  if(!generated.size)throw Error('原版字幕文件缺失，不能生成自定义对话');
  return generated;
}
