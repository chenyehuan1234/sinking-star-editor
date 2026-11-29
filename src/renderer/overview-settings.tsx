import {cameraFloorAt,cameraLayerLabels} from '../camera-layers';
import {overviewCameraForPreview,overviewCoverage,overviewRegion} from '../editor-math';
import {cameraNumber} from '../camera-panel-state';
import type {CameraConfig,CameraObjectRequest,LevelView,NativeCameraView,Vec3} from '../shared';
import {uiText} from './language';
import {RectanglePickButton} from './rectangle-picker';

export function OverviewSettings({level,camera,config,busy,onChange,onAction,onBounds}:{
 level:LevelView;camera:NativeCameraView;config?:CameraConfig;busy:boolean;
 onChange:(config:CameraConfig)=>void;onAction:(request:CameraObjectRequest)=>Promise<boolean>;
 onBounds:(id:number,values:Record<string,number|boolean>)=>void;
}) {
 const effective=overviewCameraForPreview(level,camera,config);
 const view=level.camera!;
 const floor=cameraFloorAt(view,effective.position[2]);
 const override=config?.controls?.find(c=>c.id===camera.id);
 const area=overviewCoverage(level,effective),bounds=overviewRegion(level,effective);
 const name=floor?uiText(cameraLayerLabels[floor]):uiText('镜头归属待确认');
 return <section className="s-overview-settings">
  <p className="s-muted">{uiText('游戏按楼层显示俯视总览。画出覆盖范围可调整画面框住的位置。')}</p>
  {view.layered&&<label className="s-field">{uiText('总览所属楼层')}
   <select aria-label={uiText('总览所属楼层')} value={override?.overviewFloor??''} disabled={busy} onChange={event=>{
    const overviewFloor=view.layers?.find(layer=>layer.kind===event.target.value)?.kind;
    const controls=[...(config?.controls??[]).filter(control=>control.id!==camera.id),{...override,id:camera.id,overviewFloor}];
    onChange({...config,mode:config?.mode??'template',controls});
   }}>
    <option value="">{uiText('自动 · {0}',name)}</option>
    {view.layers?.map(layer=><option key={layer.kind} value={layer.kind}>{uiText(cameraLayerLabels[layer.kind])}</option>)}
   </select>
  </label>}
  {!view.layered&&<div className="s-overview-floor"><strong>{uiText('总览所属楼层')}</strong><span>{uiText('地面')}</span></div>}
  <div className="s-overview-bounds">
   <div><strong>{uiText('总览覆盖范围')}</strong><small>{area?uiText('{0} × {1} 格',cameraNumber(area.extents[0]*2),cameraNumber(area.extents[1]*2)):uiText('自动取景')}</small></div>
   <RectanglePickButton label={uiText('绘制覆盖范围')} z={bounds.center[2]} disabled={busy}
    description={uiText('在俯视画布中框选 Tab 总览要显示的区域。')}
    commit={async ({origin,size})=>{
     const position:Vec3=[origin[0]+(size[0]-1)/2,origin[1]+(size[1]-1)/2,bounds.center[2]];
     const extents:Vec3=[size[0]/2,size[1]/2,area?.extents[2]??2];
     if(area?.cameraId===camera.id)onBounds(area.id,{
      'position.x':position[0],'position.y':position[1],'position.z':position[2],
      'props.box_extents.x':extents[0],'props.box_extents.y':extents[1],use_for_overhead:true,
     });
     else if(!await onAction({action:'create',kind:'overview-region',position,overviewBounds:{cameraId:camera.id,extents}}))throw Error(uiText('总览覆盖范围未保存'));
    }}/>
  </div>
 </section>;
}
