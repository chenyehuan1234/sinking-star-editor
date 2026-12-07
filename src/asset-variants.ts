import {gateForms,gateForm,gateFormLabel,gateStandardForm,gateLibraryGroup,gateLibraryLabel,gateLibraryOrder,gateDisplayName} from './gate-library';
import type {ObjectCatalog,ObjectPreset,NativeValue} from './catalog-types';
import {beamCardColors,beamColors,beamMount,configureBeam} from './beam-emitter';
import {CHARACTER_LABELS,OBJECT_BY_TYPE} from './core/object-definitions';

export interface AssetVariant {preset:ObjectPreset;aliases:ObjectPreset[];label:string;details:string;searchText:string}
export interface AssetFamily {id:string;label:string;type:string;category:string;variants:AssetVariant[];unavailable?:string;moreVariants?:boolean;countVariants?:()=>number}
const cache=new WeakMap<ObjectCatalog,AssetFamily[]>();
const scopedCatalogs=new WeakMap<ObjectCatalog,Map<string,ObjectCatalog>>();
const bool=(v:NativeValue|undefined)=>Boolean(v);
export function vegetationGroup(p:ObjectPreset){
 if(p.type==='Tree'&&p.mesh==='FOL_FORE_Grass_AA')return '玩法草丛';
 if(p.type!=='Inanimate')return;
 const mesh=p.mesh;
 if(/^(?:TER_DET_SeaWeed|FOL_.*(?:Reed|SeaWeed))/i.test(mesh))return '水草';
 if(/^(?:TER_Grass_(?:Flowers|Flower|Narcissus|Wheat|Carrot)|FOL_.*Flower)/i.test(mesh))return '花草与作物';
 if(/^(?:Beach_(?:Bush|Shrub)|FOL_.*(?:Bush|Shrub)|TER_Grass_.*Bush)/i.test(mesh))return '灌木';
 if(/^(?:FOL_TROP_Grass|Beach_Grass)/i.test(mesh))return '热带草';
 if(/^(?:FOL_.*Grass|TER_Grass_Bloop)/i.test(mesh))return '林地草';
 if(/^(?:ISLE_Grassy|TER_(?:BASE_.*Grass|FILL_Grass|Grass(?:_|$)))/i.test(mesh))return '草地与地被';
}
export function normalizedMaterials(materials:string[]){const result=[...materials];while(result.at(-1)==='')result.pop();return result;}
const ignored=(key:string)=>/^(position|orientation)\./.test(key)||['entity_name','group_id','turn_order','turn_order_id','flavor'].includes(key);
/** Browsing identity only. Native presets and their source keys are never rewritten. */
export function variantIdentity(p:ObjectPreset,catalog:ObjectCatalog){
 const fields=catalog.types.find(t=>t.type===p.type)?.fields??[],values={...p.values,...p.signature},normalized:Record<string,unknown>={};
 for(const key of [...new Set([...fields.filter(f=>f.access==='design').map(f=>f.name),...Object.keys(values)])].sort()){
  if(ignored(key)||['mesh','materials'].includes(key))continue;const field=fields.find(f=>f.name===key);if(field?.kind==='reference')continue;
  const fallback=key.startsWith('tint_color_')||key.startsWith('scale.')?1:key==='height'&&p.type==='Gate'?1:field?.kind==='string'||field?.kind==='resource'?'':field?.kind==='array'?[]:0;
  const v=values[key]??fallback;normalized[key]=field?.kind==='boolean'?bool(v):v;
 }
 return JSON.stringify([p.type,p.mesh,normalizedMaterials(p.materials),normalized,p.placement==='assembly'?[p.template,p.sourceId]:null]);
}
export function assetFamilyId(p:ObjectPreset){
 let kind='';if(p.type==='Guy')kind=p.mesh.replace(/_alt$/,'');
 else if(p.type==='Monster')kind=Number(p.signature.constant_flags)&2?'dragon':'goblin';
 else if(p.type==='Gate')kind=gateLibraryGroup(p);
 else if(p.type==='Promesst_Light')kind=beamMount(p.signature)==='horizontal'?'horizontal':'vertical';
 else if(p.type==='Rock')kind=Number(p.signature.properties)&2?'skipping':/Boulder/i.test(p.mesh)?'rolling':'block';
 else if(p.type==='Ocean_Map')kind=String(Number(p.values.kind??0));
 else if(p.type==='Fence')kind=p.mesh==='GAME_PROM_Bars_Straight_C_Short'?'roots':bool(p.signature.is_floor??p.values.is_floor)?'floor':'fence';
 else if(p.type==='Tree'&&p.mesh==='FOL_FORE_Grass_AA')kind='grass';
 else if(p.category==='decoration')kind=vegetationGroup(p)??(p.mesh||String(p.values['attributes.texture_id']??p.label));
 else if(p.type==='Marker')kind=String(p.values.script_name??'');
 return p.type+':'+kind;
}
function familyLabel(p:ObjectPreset){
 if(p.type==='Guy')return CHARACTER_LABELS[p.mesh.replace(/_alt$/,'')]??p.label;
 if(p.type==='Monster')return Number(p.signature.constant_flags)&2?'敌对龙':'哥布林';
 if(p.type==='Gate')return gateLibraryLabel(p);
 if(p.type==='Rock')return Number(p.signature.properties)&2?'飞石':/Boulder/i.test(p.mesh)?'滚石':'方块';
 if(p.type==='Ocean_Map')return Number(p.values.kind??0)===1?'阻挡水域':'普通水域';
 if(p.type==='Fence')return p.mesh==='GAME_PROM_Bars_Straight_C_Short'?'树根栅栏':bool(p.signature.is_floor??p.values.is_floor)?'薄地板':'栅栏';
 if(p.type==='Tree'&&p.mesh==='FOL_FORE_Grass_AA')return '玩法草丛';
 return p.category==='decoration'?vegetationGroup(p)??p.label:OBJECT_BY_TYPE.get(p.type)?.label??p.label;
}
function variantName(p:ObjectPreset,catalog:ObjectCatalog){
 if(vegetationGroup(p))return p.mesh;
 const s=p.signature,v=p.values,result:string[]=[],style=p.mesh.match(/(?:Glyph|Button)_([A-D])(?:_|$)/)?.[1];
 if(p.type==='Guy'){
  result.push(p.mesh.endsWith('_alt')?'替换外观':'标准外观');if(Number(s.skill_flags)&256&&!p.mesh.startsWith('queen'))result.push('女王能力变体');
  if(Number(s.inventory_flags))result.push('装备 '+s.inventory_flags);
 }else if(p.type==='Monster')result.push('配饰 0x'+(Number(s.accessory_mask)>>>0).toString(16));
 else if(p.type==='Gate'){
  if(style)result.push('样式 '+style);result.push(bool(s.notted)?'反向响应':'正常响应');
  result.push(bool(s.sideways)?'横向安装':p.mesh.includes('_Down')?'下置款':'竖向安装');
  if(p.mesh.includes('_Short'))result.push('短款');if(bool(s.negate_direction))result.push('开合方向反转');
  result.push('高度参数 '+(s.height??1));
 }else if(p.type==='Rock'){
  if(style)result.push('样式 '+style);else{const style=p.mesh.match(/_([A-D])$/)?.[1];if(style)result.push('样式 '+style);}
  if(p.mesh.includes('_Taller'))result.push('高款');else if(p.mesh.includes('_Tall'))result.push('中高款');
  const flags=Number(s.properties);result.push(flags&1?'可镜像':'不可镜像');if(flags&4)result.push('原生跳跃状态');if(flags&8)result.push('原生翻转目标');if(flags&256)result.push('无碎片');result.push('速度档 '+(s.speed_mod??0));
 }else if(p.type==='Switch'){
  result.push(({0:'普通压力开关',1:'终局 END1',2:'终局石块判定',3:'终局忽略人物'}as Record<number,string>)[Number(s.special_type)]??'特殊开关 '+s.special_type);if(style)result.push('样式 '+style);
 }else if(p.type==='Mirror'){
  result.push(bool(s.is_magic)?'魔法镜':'普通镜');if(bool(s.is_vertical))result.push(bool(s.is_vertical_downward)?'向下反射':'向上反射');if(bool(s.mirrorable))result.push('可镜像');
 }else{
  for(const [key,value]of Object.entries(s)){const field=catalog.types.find(t=>t.type===p.type)?.fields.find(f=>f.name===key),label=field?.label??key;
   result.push(field?.kind==='boolean'?(bool(value)?label:'非'+label):label+' '+(field?.options?.find(o=>String(o.value)===String(value))?.name??value));
  }
  if(!result.length)result.push(p.category==='decoration'&&p.mesh?p.mesh.replace(/^(GAME_SOKO_|ARCH_Order_)/,''):'标准配置');
 }
 if(p.type==='Ocean_Map')result.push('水面偏移 '+(v.sink??0));
 return result.join(' · ');
}
export function assetFamilies(catalog:ObjectCatalog){
 const cached=cache.get(catalog);if(cached)return cached;const families=new Map<string,AssetFamily>(),identities=new Map<string,Map<string,AssetVariant>>();
 const emitters=catalog.presets.filter(p=>p.type==='Promesst_Light'&&p.parsed);
 const beams:AssetFamily[]=(['horizontal','vertical'] as const).flatMap(kind=>{
  const mount=kind==='horizontal'?'horizontal':'up';
  const sources=emitters.filter(p=>beamMount(p.signature)===mount);
  if(!sources.length)return [];
  const variants=beamCardColors.map(color=>{
   const aliases=emitters.filter(p=>Number(p.signature.color??0)===color&&assetFamilyId(p)==='Promesst_Light:'+kind);
   const source=sources.find(p=>Number(p.signature.color??0)===color&&!p.signature.reflected_vertically)??sources.find(p=>!p.signature.reflected_vertically)??sources[0];
   const preset=configureBeam(source,color,mount);
   return {preset,aliases:[preset,...aliases],label:beamColors[color].label,details:'',searchText:''};
  });
  return [{id:'Promesst_Light:'+kind,label:kind==='horizontal'?'水平光束发射器':'竖直光束发射器',type:'Promesst_Light',category:'mechanism',variants}];
 });
 let insertedBeams=false;
 const gateGroups=new Map<string,ObjectPreset[]>();for(const p of catalog.presets)if(p.type==='Gate'&&p.parsed&&!['internal','excluded'].includes(p.placement)){const id=assetFamilyId(p),list=gateGroups.get(id)??[];list.push(p);gateGroups.set(id,list);}
 const gates=[...gateGroups].map(([id,presets])=>({id,presets,first:presets[0]})).sort((a,b)=>gateLibraryOrder(a.first)-gateLibraryOrder(b.first)||a.id.localeCompare(b.id)).flatMap(({id,presets,first})=>{const variants=gateForms.flatMap(form=>{const aliases=presets.filter(p=>gateForm(p)===form),usable=aliases.filter(gateStandardForm).sort((a,b)=>Number(bool(a.signature.notted))-Number(bool(b.signature.notted))||a.key.localeCompare(b.key));return usable.length?[{preset:{...usable[0],label:gateDisplayName(usable[0])},aliases,label:gateFormLabel(form),details:'',searchText:''}]:[];});return variants.length?[{id,label:gateLibraryLabel(first),type:'Gate',category:first.category,variants} as AssetFamily]:[];});let insertedGates=false;
 for(const p of catalog.presets){if(p.type==='Promesst_Light'){if(!insertedBeams){for(const family of beams)families.set(family.id,family);insertedBeams=true;}continue;}if(p.type==='Gate'){if(!insertedGates){for(const family of gates)families.set(family.id,family);insertedGates=true;}continue;}if(!p.parsed||['internal','excluded'].includes(p.placement)||p.category==='excluded')continue;const id=assetFamilyId(p),vegetation=vegetationGroup(p);let family=families.get(id);
  if(!family){family={id,label:familyLabel(p),type:p.type,category:vegetation?(p.type==='Tree'?'block':'decoration'):['Friendly_Dragon','Baby_Dragon','Egg'].includes(p.type)?'creature':p.category,variants:[]};families.set(id,family);identities.set(id,new Map());}
  const identity=vegetation?JSON.stringify([p.mesh,normalizedMaterials(p.materials),['tint_color_a','tint_color_b','scale'].map(field=>(field==='scale'?['x','y','z']:['x','y','z','w']).map(axis=>p.values[field+'.'+axis]??1))]):variantIdentity(p,catalog),existing=identities.get(id)!.get(identity);if(existing){existing.aliases.push(p);continue;}
  const variant:AssetVariant={preset:p,aliases:[p],label:variantName(p,catalog),details:'',searchText:''};family.variants.push(variant);identities.get(id)!.set(identity,variant);
 }
 for(const family of families.values()){
  const rank=(p:ObjectPreset)=>p.type==='Gate'?Number(bool(p.signature.notted))*10+Number(bool(p.signature.sideways))*4+Number(bool(p.signature.negate_direction))+(p.mesh.includes('_Down')?2:0)+(p.mesh.includes('_Short')?1:0)+(Number(p.signature.height??1)===1?0:.25):p.type==='Guy'?Number(p.mesh.endsWith('_alt'))+Number(p.signature.inventory_flags??0)*2:p.type==='Switch'?Number(p.signature.special_type)*10:p.type==='Monster'?Number(p.signature.accessory_mask)>>>0:0;if(!['Gate','Promesst_Light'].includes(family.type))family.variants.sort((a,b)=>rank(a.preset)-rank(b.preset)||a.preset.mesh.localeCompare(b.preset.mesh)||a.preset.key.localeCompare(b.preset.key));
  const descriptions=new Map<string,AssetVariant[]>();for(const v of family.variants){const list=descriptions.get(v.label)??[];list.push(v);descriptions.set(v.label,list);}
  for(const list of descriptions.values())if(list.length>1)list.forEach((v,i)=>v.label+=' · 配置 '+(i+1));
  for(const v of family.variants){const p=v.preset;v.details=[family.label,v.label,...p.tags,p.type==='Gate'?'外观朝向由模型决定，与开合方向、反向响应分开；频道及响应可在卡片参数中预设。height 为原生参数，跨层阻挡具体用途尚待实机核实':'',p.type==='Switch'&&Number(p.signature.special_type)?'特殊原生行为，需原版场景验证':'',p.placement==='assembly'?'需要原生关联或场景环境':'',p.mesh?'原生模型：'+p.mesh:'',normalizedMaterials(p.materials).some(Boolean)?'原生材质：'+normalizedMaterials(p.materials).join('、'):'',...v.aliases.map(a=>'来源：'+a.template),v.aliases.length>1?'已合并 '+v.aliases.length+' 条相同配置来源':''].filter(Boolean).join('\n');v.searchText=[family.label,v.label,v.details,vegetationGroup(p)?'草与灌木 草丛 grass foliage':'',...v.aliases.flatMap(a=>[a.label,a.type,a.mesh,a.template,...a.materials,...a.tags])].join(' ').toLowerCase();}
 }
 const result=[...families.values()];cache.set(catalog,result);return result;
}
export function variantMatches(family:AssetFamily,variant:AssetVariant,query:string){const terms=query.trim().toLowerCase();return !terms||terms.split(/\s+/).every(term=>variant.searchText.includes(term));}
export function variantForKey(family:AssetFamily,key?:string){return key?family.variants.find(v=>v.aliases.some(p=>p.key===key)):undefined;}

export function scopedAssetFamilies(catalog:ObjectCatalog,scope:string,include:(preset:ObjectPreset)=>boolean){
 let scopes=scopedCatalogs.get(catalog);
 if(!scopes){scopes=new Map();scopedCatalogs.set(catalog,scopes);}
 let selected=scopes.get(scope);
 if(!selected){selected={...catalog,presets:catalog.presets.filter(include)};scopes.set(scope,selected);}
 return assetFamilies(selected);
}
