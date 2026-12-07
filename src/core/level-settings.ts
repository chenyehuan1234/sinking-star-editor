import {levelSettingsFields,validateLevelSettings,type LevelSetting,type LevelSettings,type LevelSettingsView} from '../level-settings';
import type {EntityFile} from './entities';
import type {PropertyCodec} from './properties';
import {terrainWhiteboxVisible} from './terrain-paint';

export function levelSettingsView(codec:PropertyCodec,file:EntityFile):LevelSettingsView|undefined {
  const record=file.records.find(r=>r.type==='Settings');
  if(!record)return undefined;
  const schema=new Set(codec.schema('Settings').map(f=>f.name));
  const values=new Map(codec.parse(record).fields.map(f=>[f.schema.name,f.value]));
  const settings:LevelSettingsView=Object.fromEntries(Object.entries(levelSettingsFields)
    .filter(([,field])=>schema.has(field.native))
    .map(([key,field])=>[key,Number(values.get(field.native)??field.defaultValue)]));
  if(schema.has('do_spotlight'))settings.spotlight=values.get('do_spotlight')===true;
  if(schema.has('draw_gems_hud'))settings.gemHud=values.get('draw_gems_hud')===true;
  settings.showWhitebox=file.showWhitebox??terrainWhiteboxVisible(codec,file);
  return settings;
}

export function applyLevelSettings(codec:PropertyCodec,file:EntityFile,values:LevelSettings) {
  validateLevelSettings(values);
  const {showWhitebox,...native}=values;
  if(showWhitebox!==undefined)file.showWhitebox=showWhitebox;
  if(!Object.keys(native).length)return;
  const at=file.records.findIndex(r=>r.type==='Settings');
  if(at<0)throw Error('关卡缺少原生 Settings');
  const patch:Record<string,number|boolean>=Object.fromEntries(Object.entries(native).map(([key,value])=>[
    key==='gemHud'?'draw_gems_hud':levelSettingsFields[key as LevelSetting].native,value,
  ]));
  if((values.roomGlow??0)>0)patch.do_spotlight=true;
  file.records[at]=codec.patch(file.records[at],patch);
}
