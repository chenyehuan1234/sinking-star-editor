import {writeEntities, type EntityFile, type EntityRecord} from './entities';
import type {PropertyCodec} from './properties';

export function writeRuntimeEntities(file:EntityFile,c?:PropertyCodec):Buffer {
  if(!c)return writeEntities(file);
  const settings=file.records.find(r=>r.type==='Settings');
  if(!settings||!c.parse(settings).complete||c.get(settings,'per_screen_camera',false))return writeEntities(file);
  const scrolls=file.records.filter(r=>r.type==='View_Giver'&&c.parse(r).complete);
  const overviewFields=['map_overview_id','map_overview_id_2'] as const;
  const linked=scrolls.map(scroll=>({scroll,ids:overviewFields.map(field=>Number(c.get(scroll,field,0)))})).filter(({ids})=>ids.some(Boolean));
  if(!linked.length)return writeEntities(file);

  const cameras=file.records.filter(r=>r.type==='Camera_Control'&&c.parse(r).complete);
  const overviews=new Map(cameras.filter(r=>c.get(r,'is_for_map_overview',false)).map(r=>[r.id,r]));
  const auxiliaryNames=new Set(cameras.filter(r=>!overviews.has(r.id)&&Number(c.get(r,'minus_one_if_not_primary',0))===-1)
    .map(r=>String(c.get(r,'entity_name',''))).filter(Boolean));
  const occupied=new Set([...cameras.map(r=>String(c.get(r,'entity_name',''))),...scrolls.map(r=>String(c.get(r,'viewpoint_name','')))]);
  const replacements=new Map<number,EntityRecord>(),names=new Map<number,string>();
  for(const {scroll,ids} of linked){
    const camera=overviews.get(ids[0])??overviews.get(ids[1]);
    if(!camera)continue;
    // Single-screen scrolls unlock one named view. Split-screen overview IDs
    // select a camera immediately and cannot be toggled off in single mode.
    const authored=String(c.get(scroll,'viewpoint_name',''));
    let name=authored!=='overview'&&auxiliaryNames.has(authored)?authored:names.get(camera.id);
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
  return writeEntities({...file,records:file.records.map(r=>replacements.get(r.id)??r)});
}
