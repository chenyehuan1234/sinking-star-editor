import {assetFamilies,assetFamilyId,vegetationGroup,type AssetFamily,type AssetVariant} from './asset-variants';
import type {ObjectCatalog,ObjectPreset} from './catalog-types';

export const decorationCategories=[
 ['all','全部装饰'],['plants','植物'],['architecture','建筑'],['landscape','地貌'],['props','道具'],
 ['statues','人物与雕像'],['decals','贴花'],['effects','动画与特效'],['other','其他装饰'],
] as const;
export const decorationSubgroups={
 architecture:[['doors','门窗'],['walls','墙与围栏'],['bridges','桥与台阶'],['frames','柱梁与拱'],['roofs','屋顶'],['buildings','建筑构件']],
 landscape:[['rocks','岩壁与石块'],['paving','路面与地砖'],['banks','岸边与水景'],['islands','岛屿与平台'],['ground','地表与地形']],
} as const;
type Category=typeof decorationCategories[number][0];
type Entry={id:string;category:Category;subgroup?:string;sources:ObjectPreset[];label:string;tokens:string};
const indexes=new WeakMap<ObjectCatalog,ReturnType<typeof createIndex>>();

const architectureParts = [
 ['walls',/^(?:walls?|fences?|railings?|barriers?|parapets?)$/],
 ['doors',/^(?:doors?|doorways?|windows?|shutters?)$/],
 ['bridges',/^(?:bridges?|stairs?|staircases?|steps?|ramps?|ladders?|boardwalks?|docks?)$/],
 ['frames',/^(?:columns?|pillars?|arches|arch|archways?|beams?|frames?)$/],
 ['roofs',/^(?:roofs?|roofing|awnings?|canop(?:y|ies))$/],
] as const;
const naturalRock=/^(?:rocks?|rocky|boulders?|cliffs?|cliffside|mtn|mountains?|canyons?|cave|stalactites?|pebbles?|stoneinsert)$/;
const paving=/^(?:tiles?|tileset|floor|flooring|pavement|paving|paths?|roads?|cobblestones?)$/;
const coast=/^(?:shores?|banks?|sandbank|coasts?|water|waterfall|tidepool|reefs?)$/;
const pot=/^(?:planters?|pots?|vases?)$/;
const prop=/^(?:barrels?|buoys?|baskets?|chairs?|crates?|grainsacks?|lanterns?|nets?|ropes?|spools?|cargo|furniture)$/;

function categoryOf(preset:ObjectPreset):[Category,string?]{
 const name=preset.mesh.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase();
 const [namespace,...parts]=name.split('_');
 const tokens=new Set(parts);
 const has=(pattern:RegExp)=>parts.some(part=>pattern.test(part));
 function section(){
  for(const token of parts){
   const kind=architectureParts.find(([,pattern])=>pattern.test(token));
   if(kind)return kind[0];
  }
 }
 if(preset.type==='Decal'||namespace==='dec')return ['decals'];
 if(preset.type==='Statue'||preset.type==='Npc'||['stat','ske'].includes(namespace)||has(/^(?:statues?|sculptures?)$/))return ['statues'];
 if(['light','lightkit','nebula','editor_ui','anim','wind'].includes(namespace)||/^(?:editorui|ambient_?bird)/.test(name)||
    has(/^(?:clouds?|smoke|vfx|particles?)$/)||tokens.has('shadowcaster'))return ['effects'];
 // The library uses architecture names for planters, pot sets, and their retaining walls.
 if(namespace==='arch'){
  if(name.startsWith('arch_greek_cliff_'))return ['landscape','rocks'];
  const part=section();
  return part?['architecture',part]:has(pot)?['props']:['architecture','buildings'];
 }
 if(namespace==='indo'){
  const part=section();
  return part?['architecture',part]:has(prop)?['props']:has(/^(?:stones?|stonework)$/)?['landscape','rocks']:['architecture','buildings'];
 }
 if(vegetationGroup(preset)||namespace==='fol'||
    /^ter_det_(?:kelp_plant_|trop_vine_)|^ter_(?:shrooms|root)_|^snow_flowers_|^beach_under_brush_|^prop_mor_plant_/.test(name))return ['plants'];
 if(['ter','isle','ston','floating','snow','tidepool'].includes(namespace)||
    /^(?:thai_floor_|soko1_tiles_|soko3_terrain_walls_|mirror_objects_rock_|tide_pool_)/.test(name)){
  if(has(paving))return ['landscape','paving'];
  if(namespace==='tidepool'||/^(?:ter_)?tide_pool_/.test(name)||has(coast))return ['landscape','banks'];
  if(namespace==='ston'||name.startsWith('isle_stone_insert_')||has(naturalRock))return ['landscape','rocks'];
  if(['isle','floating'].includes(namespace)||tokens.has('isle')||tokens.has('platform'))return ['landscape','islands'];
  return ['landscape','ground'];
 }
 if(namespace==='prop'&&tokens.has('bridge'))return ['architecture','bridges'];
 if(['prop','pira','beach'].includes(namespace)||has(prop))return ['props'];
 if(['Animating','Procedurally_Animating','Outline_Override'].includes(preset.type))return ['effects'];
 return ['other'];
}

function createIndex(catalog:ObjectCatalog){
 const entries=new Map<string,Entry>(),byKey=new Map<string,ObjectPreset>();
 for(const preset of catalog.presets){
  byKey.set(preset.key,preset);
  if(!preset.parsed||preset.category!=='decoration'||['internal','excluded'].includes(preset.placement))continue;
  const id=assetFamilyId(preset);
  let entry=entries.get(id);
  if(!entry){
   const [category,subgroup]=categoryOf(preset);
   const subgroups=category==='architecture'||category==='landscape'?decorationSubgroups[category]:[];
   const label=vegetationGroup(preset)??preset.label;
   const tokens=[decorationCategories.find(([key])=>key===category)?.[1],subgroups.find(([key])=>key===subgroup)?.[1],label].join(' ').toLowerCase();
   entry={id,category,subgroup,sources:[],label,tokens};entries.set(id,entry);
  }
  entry.sources.push(preset);
 }
 return {
  entries:[...entries.values()],byKey,full:new Map<string,AssetFamily>(),
  sourceText:new WeakMap<ObjectPreset,string>(),
  matches:new Map<string,{entry:Entry;sources:ObjectPreset[]}[]>(),
  defaults:undefined as string[]|undefined,
 };
}

function indexFor(catalog:ObjectCatalog){
 let index=indexes.get(catalog);
 if(!index){index=createIndex(catalog);indexes.set(catalog,index);}
 return index;
}

export function catalogPreset(catalog:ObjectCatalog,key:string){return indexFor(catalog).byKey.get(key);}

export function decorationFamilies(catalog:ObjectCatalog,{category='all',subgroup='',query='',expanded={},selected,choices={},include}:{
 category?:string;subgroup?:string;query?:string;expanded?:Record<string,boolean>;selected?:string;
 choices?:Record<string,string>;include?:ReadonlySet<string>;
}={}){
 const index=indexFor(catalog),normalized=query.toLowerCase().trim().replace(/\s+/g,' ');
 const terms=normalized?normalized.split(' '):[],results:AssetFamily[]=[];
 const searchKey=JSON.stringify([category,subgroup,normalized]);
 function matches(entry:Entry,preset:ObjectPreset){
  let content=index.sourceText.get(preset);
  if(content===undefined){
   content=[entry.tokens,preset.label,preset.mesh,preset.template,preset.values['attributes.texture_id'],...preset.materials,...preset.tags].join(' ').toLowerCase();
   index.sourceText.set(preset,content);
  }
  return terms.every(term=>content!.includes(term));
 }
 let matching=index.matches.get(searchKey);
 if(!matching){
  matching=[];
  for(const entry of index.entries){
   if((category!=='all'&&entry.category!==category)||(subgroup&&entry.subgroup!==subgroup))continue;
   const sources=terms.length?entry.sources.filter(preset=>matches(entry,preset)):entry.sources;
   if(sources.length)matching.push({entry,sources});
  }
  index.matches.set(searchKey,matching);
  if(index.matches.size>32)index.matches.delete(index.matches.keys().next().value!);
 }
 for(const {entry,sources:matchingSources} of matching){
  const sources=include?matchingSources.filter(preset=>include.has(preset.key)):matchingSources;
  if(!sources.length)continue;
  const complete=sources.length===entry.sources.length;
  function fullFamily(){
   let family=complete?index.full.get(entry.id):undefined;
   if(!family){
    family=assetFamilies({...catalog,presets:sources})[0];
    if(complete&&family)index.full.set(entry.id,family);
   }
   return family;
  }
  if(expanded[entry.id]){
   const family=fullFamily();
   if(family)results.push(family);
   continue;
  }
  const representative=sources.find(p=>p.key===selected)??sources.find(p=>p.key===choices[entry.id])??sources[0];
  const variant:AssetVariant={preset:representative,aliases:[representative],label:representative.mesh||representative.label,
   details:[entry.label,representative.mesh,representative.template].join('\n'),searchText:entry.tokens};
  results.push({id:entry.id,label:entry.label,type:representative.type,category:'decoration',variants:[variant],moreVariants:sources.length>1,countVariants:sources.length>1?()=>fullFamily()?.variants.length??1:undefined});
 }
 return results;
}

const starterModels=[
 /FOL_FORE_Grass_AA/,/FOL_.*(?:Tree|Bush)/,/ARCH_.*(?:Window|Door)/,/ARCH_.*Wall/,
 /ISLE_.*Rock/,/TER_.*(?:Tile|Path)/,/PROP_.*(?:Crate|Barrel)/,/PROP_.*(?:Lamp|Lantern)/,
 /^STAT_/,/^vfx_|^nebula_/i,
];

export function defaultCommonAssets(catalog:ObjectCatalog){
 const index=indexFor(catalog);
 if(index.defaults)return index.defaults;
 const keys:string[]=[];
 for(const pattern of starterModels){
  const source=index.entries.find(entry=>entry.sources.some(preset=>preset.placement==='single'&&pattern.test(preset.mesh)))
    ?.sources.find(preset=>preset.placement==='single'&&pattern.test(preset.mesh));
  if(source&&!keys.includes(source.key))keys.push(source.key);
 }
 return index.defaults=keys;
}
