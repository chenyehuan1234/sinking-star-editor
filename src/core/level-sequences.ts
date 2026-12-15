import type {WorldProject} from '../shared';
import {validateSequences,validatePresentation} from '../presentation';

/** A scene must only occur in one native set. An explicit door still owns its destination. */
export function levelSets(w:WorldProject,names:Record<string,string>){
  validateSequences(w.sequences,w.levels);
  const sets=new Map<string,Buffer>(),levels=new Map(w.levels.map(l=>[l.id,l]));
  const assigned=new Set<string>();
  function emit(ids:string[]){
    if(!ids.length)return;
    const rows=['[1]'];
    for(const id of ids){
      const presentation=levels.get(id)!.project.presentation;
      validatePresentation(presentation);
      const glyph=presentation?.glyph;
      if(glyph&&ids.length===1)rows.push('*glyphs '+glyph);
      rows.push(names[id]);
      if(glyph&&ids.length>1)rows.push('*level_glyphs '+glyph);
      assigned.add(id);
    }
    if(ids.length>1)rows.push('*choice');
    sets.set('data/level_sets/'+names[ids[0]]+'.level_set',Buffer.from(rows.join('\n')+'\n'));
  }
  for(const seq of w.sequences??[])emit(seq.levelIds);
  for(const l of w.levels)if(!assigned.has(l.id))emit([l.id]);
  return sets;
}

/** In an existing world only the selected scene's glyph line may change.
 * Preserve comments, ordering, demo markers, line endings and other overrides. */
export function overrideLevelGlyphs(input:Buffer,overrides:ReadonlyMap<string,string>){
  if(!overrides.size)return input;
  const raw=input.toString('utf8'),eol=raw.includes('\r\n')?'\r\n':'\n';
  const lines=raw.split(/\r?\n/),body=(s:string)=>s.split('#')[0].trim();
  let changed=false;
  for(let i=lines.length-1;i>=0;i--){
    const glyph=overrides.get(body(lines[i]));
    if(!glyph)continue;
    validatePresentation({glyph:glyph as import('../presentation').Glyph});
    let j=i+1;
    while(j<lines.length&&!body(lines[j]))j++;
    if(j<lines.length&&/^\*level_glyphs\b/.test(body(lines[j]))){
      lines[j]=lines[j].replace(/\*level_glyphs\s+[^#]*?\S(?=\s*(?:#|$))/,'*level_glyphs '+glyph);
    }else lines.splice(i+1,0,'*level_glyphs '+glyph);
    changed=true;
  }
  return changed?Buffer.from(lines.join(eol)):input;
}
