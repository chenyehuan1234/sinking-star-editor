import {writeEntities, type EntityFile, type EntityRecord} from './entities';
import type {PropertyCodec} from './properties';
import {runtimeCharacterAnchors} from './character-control';

export function writeRuntimeEntities(file:EntityFile,c?:PropertyCodec):Buffer {
  if(!c)return writeEntities(file);
  const replacements=runtimeCharacterAnchors(c,file.records);
  const serialize=()=>writeEntities(replacements.size?{...file,records:file.records.map(r=>replacements.get(r.id)??r)}:file);
  const settings=file.records.find(r=>r.type==='Settings');
  if(!settings||!c.parse(settings).complete)return serialize();
  const split=Boolean(c.get(settings,'per_screen_camera',false));
  const scrolls=file.records.filter(r=>r.type==='View_Giver'&&c.parse(r).complete);
  if(!scrolls.length)return serialize();
  const overviewFields=['map_overview_id','map_overview_id_2'] as const;
  const linked=scrolls.map(scroll=>({
    scroll,
    ids:overviewFields.map(field=>Number(c.get(scroll,field,0))),
    name:String(c.get(scroll,'viewpoint_name',''))
  })).filter(({ids,name})=>split?name&&name!=='overview':ids.some(Boolean));
  if(!linked.length)return serialize();

  const cameras=file.records.filter(r=>r.type==='Camera_Control'&&c.parse(r).complete);
  const overviews=new Map(cameras.filter(r=>c.get(r,'is_for_map_overview',false)).map(r=>[r.id,r]));
  const namedViews=new Map<string,EntityRecord|null>();
  for(const r of cameras){
    const name=String(c.get(r,'entity_name',''));
    if(!name)continue;
    const auxiliary=!overviews.has(r.id)&&Number(c.get(r,'minus_one_if_not_primary',0))===-1;
    namedViews.set(name,auxiliary&&!namedViews.has(name)?r:null);
  }
  const occupied=new Set([...cameras.map(r=>String(c.get(r,'entity_name',''))),...scrolls.map(r=>String(c.get(r,'viewpoint_name','')))]);
  const names=new Map<number,string>();
  for(const {scroll,ids,name:authored} of linked){
    const auxiliary=namedViews.get(authored);
    if(split){
      // The split-screen game uses native overview IDs for the Tab view.
      const field=overviewFields[ids.indexOf(0)];
      if(!auxiliary||!field)continue;
      if(!replacements.has(auxiliary.id))replacements.set(auxiliary.id,c.patch(auxiliary,{is_for_map_overview:true}));
      replacements.set(scroll.id,c.patch(scroll,{viewpoint_name:'overview',[field]:auxiliary.id}));
      continue;
    }
    const camera=overviews.get(ids[0])??overviews.get(ids[1]);
    if(!camera)continue;
    // Single-screen scrolls unlock one named view. Split-screen overview IDs
    // select a camera immediately and cannot be toggled off in single mode.
    let name=auxiliary?authored:names.get(camera.id);
    if(!name){
      const base=`editor_overview_${camera.id}`;
      name=base;
      let suffix=2;
      while(occupied.has(name))name=`${base}_${suffix++}`;
      occupied.add(name);
      names.set(camera.id,name);
      replacements.set(camera.id,c.patch(camera,{entity_name:name,is_for_map_overview:false,minus_one_if_not_primary:-1}));
    }
    const values:Record<string,string|number>={viewpoint_name:name};
    overviewFields.forEach((field,index)=>{if(overviews.has(ids[index]))values[field]=0;});
    replacements.set(scroll.id,c.patch(scroll,values));
  }
  return serialize();
}
