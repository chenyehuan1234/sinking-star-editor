import {writeEntities, type EntityFile, type EntityRecord} from './entities';
import type {PropertyCodec} from './properties';
import {runtimeCharacterAnchors} from './character-control';
import {defaultLayerBoundary,layerAtHeight} from '../camera-layers';
import {nextEntityId} from '../editor-organization';
import {runtimeTerrainFaces} from './terrain-paint';

export function writeRuntimeEntities(file:EntityFile,c?:PropertyCodec):Buffer {
  if(!c)return writeEntities(file);
  const replacements=runtimeCharacterAnchors(c,file.records);
  const added:EntityRecord[]=[];
  const serialize=()=>{
    const terrain=runtimeTerrainFaces(c,file.records);
    const records=replacements.size||added.length?[...terrain.map(r=>replacements.get(r.id)??r),...added]:terrain;
    return writeEntities({...file,records});
  };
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
  })).filter(({ids,name})=>ids.some(Boolean)||split&&name&&name!=='overview');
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
  const lower=c.get(settings,'has_lower_layer',false)?Number(c.get(settings,'underground_barrier',defaultLayerBoundary.underground)):undefined;
  const upper=c.get(settings,'has_upper_layer',false)?Number(c.get(settings,'skyground_barrier',defaultLayerBoundary.sky)):undefined;
  const height=(record:EntityRecord)=>Number(c.get(record,'position.z',0));
  const floor=(record:EntityRecord)=>layerAtHeight(height(record),lower,upper);
  const floorCopies=new Map<string,number>();
  let used:Set<number>|undefined;
  function overviewForScroll(camera:EntityRecord,scroll:EntityRecord){
    const layer=floor(scroll);
    if(!layer||layer===floor(camera))return camera.id;
    const key=camera.id+':'+layer,existing=floorCopies.get(key);
    if(existing!==undefined)return existing;
    used??=new Set(file.records.map(record=>record.id));
    const id=nextEntityId(used);
    used.add(id);
    const z=height(scroll);
    const values:Record<string,number>={'position.z':z,'visual_position.z':z};
    for(const field of ['position_id','look_at_id'])if(Number(c!.get(camera,field,0))===camera.id)values[field]=id;
    added.push({...c!.patch(camera,values),id});
    floorCopies.set(key,id);
    return id;
  }
  for(const {scroll,ids,name:authored} of linked){
    const auxiliary=namedViews.get(authored);
    if(split){
      // The pickup unlocks the "overview" action by name; the IDs choose its cameras.
      const targets=ids.map(id=>overviews.get(id));
      const vacant=ids.indexOf(0);
      if(auxiliary&&vacant>=0){
        const overview=replacements.get(auxiliary.id)??c.patch(auxiliary,{is_for_map_overview:true});
        replacements.set(auxiliary.id,overview);
        targets[vacant]=overview;
      }
      if(!targets.some(Boolean))continue;
      const values:Record<string,string|number>={};
      if(authored!=='overview')values.viewpoint_name='overview';
      targets.forEach((target,i)=>{
        if(!target)return;
        const id=overviewForScroll(target,scroll);
        if(id!==ids[i])values[overviewFields[i]]=id;
      });
      if(Object.keys(values).length)replacements.set(scroll.id,c.patch(scroll,values));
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
  if(floorCopies.size)for(const record of file.records){
    if(record.type!=='Camera_Marker'||!c.parse(record).complete)continue;
    const cameraId=Number(c.get(record,'overhead_map_id',0));
    const copyId=floorCopies.get(cameraId+':'+floor(record));
    if(copyId!==undefined)replacements.set(record.id,c.patch(record,{overhead_map_id:copyId}));
  }
  return serialize();
}
