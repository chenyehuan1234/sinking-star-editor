import {mountLightPreview} from './light-preview';
import {LatestPointerFrame} from './latest-pointer-frame';
import {uiText, uiMessage, useEditorLanguage} from './language';
import {performanceCapture as perf,type Ticket} from './performance-capture';
import {ScreenGridOverlay} from './screen-grid-overlay';
import {ScreenDisplayControl} from './screen-display-control';
import {plannedScreens,screenLayout,screenNavigation} from '../camera-layout';
import {selectedScreenCamera} from '../screen-camera';
import {RectanglePickerSurface,useRectanglePicker} from './rectangle-picker';
import {ScreenLayoutEditor} from './screen-layout-editor';
import {PointPickerSurface,usePointPicker} from './point-picker';
import {beamDirection,beamDirectionEdits,beamEntityColor,beamEntityMount,nextBeamRotation} from '../beam-emitter';
import {gateDirection,gateEntityDirection} from '../gate-config';
import {entryModelSize} from '../association';
import {nativeQuaternion} from '../editor-math';
import {DecorationsControl} from './decorations-control';
import {setTerrainGrid} from './terrain-grid';
import type {DirectionControl} from './view-cube';
import{adjacentTerrainSide,terrainSurfaceFrame,type TerrainFaceFrame}from'../terrain-edit';
import{ViewCube}from'./view-cube';
import{EditorCamera,EditorOrbitControls,keyPanOffset,viewHeight,viewportXY,zoomEditorCamera,axisDirection,stableUp}from'../editor-camera';
import{WaterOverlay,waterArrowGeometry}from'./water-overlay';import{waterEditCells,waterLine,waterRectangle,waterIndex,waterValue,waterWet,WaterOcclusion,type WaterBrush}from'../water-edit';import type{WaterPaintOp,WaterView}from'../shared';
import{adoptionReason,adoptView,selectedPlayCamera,framingRect,gameplayBounds,terrainBounds,fitsFrame,type FrameRatio}from'../camera-framing';import{cameraFrame,cameraViewFrame,type CameraViewTarget,effectiveCamera,fitCameraToBounds}from'../camera-math';
import {TerrainMaterialSelect,TerrainPaletteControls} from './terrain-palette-controls';
import {faceIndex,paletteColor,type TerrainPalette,type TerrainFacePaint,type TerrainFaceMaterial,type TerrainMaterial} from '../terrain-paint';
import{TerrainControls}from'./terrain-controls';import{fixedTerrainEnd,terrainRectSize,terrainRectCells,type TerrainRectSpec}from'../terrain-edit';
import {MiddleClick} from '../pointer-click';
import {cloneNativeMaterial,previewMaterial,setPreviewOpacity} from './preview-materials';
import {SceneModelBatches} from './scene-model-batches';
import {SelectionOutlines} from './selection-outlines';
import {drawRelations,relationHit,type RelationScope} from './relation-visuals';
import {HeldNudge} from '../held-nudge';
import {TerrainChunks} from './terrain-chunks';
import {keyLocked,keyVisible,channelHue} from './scene-display';
import {entityKey,entryKey} from '../editor-organization';
import{faceBrush,facePlacement,exposedFace,extrudeFace,rectangularFace}from'../placement-edit';
import{regionPreview,cameraOwnedIds}from'../camera-regions';
import {LogicMarkerSprites,logicMarkerKind,positionLogicMarker} from './logic-marker';
import{choosePlane,planeNormal,planeRectangle,VoxelIndex,TerrainRectangleGesture,type PlaneChoice,type WorkPlane}from'../terrain-edit';
import{SurfaceIndex}from'../surface-index';
import{useCommands,shortcut,preference,setPreference,type CommandId}from'./commands';import {viewPanDirection,type PlacementPreferences,type MousePreferences}from'../input-config';import{CameraWorkshop,type ScreenCameraEntry}from'./camera-workshop';import type{CameraConfig}from'../shared';
import{relations,visibility,heightVisibility,categoryOf,canModify,terrainTouchesLocked,type SceneDisplay}from'./scene-display';
import React,{useEffect,useMemo,useRef,useState}from'react';import * as T from'three';
import{OrbitControls}from'three/addons/controls/OrbitControls.js';import{TransformControls}from'three/addons/controls/TransformControls.js';
import{ViewAssets}from'./native-assets';import{cachedRegionView,presetView,prioritizeViewportInput}from'./thumbnails';import{IconButton}from'./studio-ui';import{readPref,writePref}from'./asset-library';
import {fullImageSize} from '../share-types';
import {cellKey,worldContains,worldVerticalExtent,worldVolumeLimit,worldZLimit} from '../world-space';
import {regionCorners,regionPoint} from '../region-placement';
import{quickTurn,rotationCenter,cameraDragThreshold,type QuickTurnStep,gameplayObject,designVisible,selectableObject,rectangleCells,type EditorTool}from'../editor-math';import type{EditOp,EntityView,LevelView,Vec3,WorldProject,RegionBundle}from'../shared';
export const designObject=gameplayObject;
const framingTypes=new Set(['Inanimate','Decal','Animating','Procedurally_Animating','Wall_Set','Ocean_Map','Tree','Sky','Sun','Fog','Light_Probe','Point_Light']);
export type Placement={key:string;drag?:boolean;yaw:number;bundle?:RegionBundle;slot?:number;gatePair?:import('../mechanism-placement').GatePair};
type Props={lighting?:EntityView[];quickTurnStep?:QuickTurnStep;terrainPalette:TerrainPalette;terrainPlacement?:TerrainPalette;terrainColorIssue?:string;onTerrainPalette:(palette:TerrainPalette)=>void;terrainControls?:{wholeCell:boolean;setWholeCell:(v:boolean)=>void;wholeBlock:boolean;setWholeBlock:(v:boolean)=>void;cells:Vec3[];pick:(points:Vec3[],extend:boolean)=>void;offset:Vec3;setOffset:(v:Vec3)=>void;apply:(action:import('../terrain-blocks').BlockAction)=>void};terrainPaintColor:string|null;onTerrainPaintColor:(color:string|null)=>void;onTerrainPaint:(faces:TerrainFacePaint[])=>void;materialBrush:{value:TerrainMaterial|null;onChange:(material:TerrainMaterial|null)=>void;onPaint:(faces:TerrainFaceMaterial[])=>void};regionBox?:{min:Vec3;max:Vec3};regionRange?:[number,number];regionEntryPoints?:Vec3[];cameraRoom?:[number,number];cameraEditSource?:'camera'|'screen';onCameraRoom?:(room:[number,number])=>void;onCameraLayoutCommit:(c:CameraConfig,p:import('../editor-organization').CameraPlan)=>void;cameraPlan?:import('../editor-organization').CameraPlan;onEditCamera?:(id:number)=>void;nativeWorld?:boolean;onNativeOverview?:()=>void;onNativeOpen?:(name:string)=>void;onRange?:(range:{min:Vec3;max:Vec3;overview:boolean;includeBackground?:boolean})=>void;onInspect?:(id:number)=>void;onEraseWorld:(positions:Vec3[])=>void;waterBrush?:WaterBrush;waterEditing?:boolean;waterReason?:string;onWaterBrush?:(v:Partial<WaterBrush>)=>void;onWaterCommit?:(op:WaterPaintOp)=>Promise<boolean>;blankScene?:boolean;onAdoptCamera:(v:CameraConfig,id:number)=>void;terrainPreferences:import('../terrain-edit').TerrainPreferences;onTerrainPreferences:(v:import('../terrain-edit').TerrainPreferences)=>void;onProbe?:(state:any)=>void;onFrame?:(ms:number)=>void;relationScope:RelationScope;overlapMode:boolean;onOverlapEnd:()=>void;arrayPreview:Vec3[];pickingIds?:number[];associationCandidates?:ReadonlySet<string>;onAssociationPick?:(key:string)=>void;entryPreviewKey?:string;picking:boolean;onTerrainEdit:(positions:Vec3[],solid:boolean)=>void;cameraRegionsEditing:boolean;cameraRegionId:number;onCameraRegionSelect:(id:number)=>void;onCameraRegionPatch:(id:number,values:Record<string,number|string|boolean>,preview?:boolean)=>void;cameraProbing:boolean;cameraProbe:Vec3|null;onCameraProbe:(p:Vec3)=>void;placementPreferences:PlacementPreferences;onPlacementPreferences:(p:PlacementPreferences)=>void;mousePreferences:MousePreferences;sampling:boolean;onSampleTerrain?:(cell:Vec3,normal:Vec3)=>void;onSample:(id:number)=>void;onDuplicateMove:(ids:number[],offset:Vec3)=>void;workplaneRequest:number;onHeightMode:(mode:'locked'|'surface')=>void;cameraId:number;onCameraId:(id:number)=>void;cameraEditing:boolean;cameraConfig?:CameraConfig;onCameraDraft:(v:CameraConfig|null)=>void;onCameraCommit:(v:CameraConfig)=>void;keyboardBlocked?:boolean;navigationBlocked?:boolean;showRelations:boolean;onRelation:(ids:number[])=>void;display:SceneDisplay;onDisplay:(d:SceneDisplay)=>void;onDecorationMode?:()=>void;extras?:React.ReactNode;onCapture:(a:Vec3,b:Vec3)=>void;level:LevelView|null;selection:number[];selectedEntry?:string|null;selectedEntries?:string[];onSelect:(ids:number[],input?:Ticket)=>void;onCommit:(ops:EditOp[])=>boolean|void;onDelete:(ids:number[])=>void;onDeleteArea:(ids:number[],entries:string[])=>void;placing:Placement|null;onPlace:(position:Vec3,yaw:number,key?:string)=>void;onStamp:(positions:Vec3[])=>void;onPaintRect:(positions:Vec3[],voxel?:boolean)=>void;onPlaceWater?:(positions:Vec3[])=>void;onCancel:()=>void;layer:number;onLayer:(z:number)=>void;heightMode:'locked'|'surface';brush:number;viewKey:string;fitKey:number;world?:WorldProject|null;tool:string;onTool:(tool:EditorTool)=>void;onCell?:(x:number,y:number,first:boolean,z?:number)=>void;onStrokeEnd?:(cancel?:boolean)=>void;onEntry?:(id:string|null)=>void;onOpen?:(id:string)=>void;onEntryDelete?:(id:string)=>void;onHover?:(p:Vec3)=>void;draft?:EditOp[];design:boolean;onDesign:(v:boolean)=>void};
type CameraMemory={orthographic?:boolean;span?:number;zoom?:number;position:number[];target:number[];fov:number;up?:number[];near?:number;far?:number};type Snapshot=Map<number,{p:T.Vector3;q:T.Quaternion;s:T.Vector3}>;
type ObjectSync={engine:object;viewKey:string;design:boolean;editLights:boolean;nativeWorld?:boolean;worldId?:string;display:SceneDisplay;layer:number;
 terrain:LevelView['terrain'];terrainBoxes:Map<number,T.Box3>;waters:LevelView['waters'];camera:LevelView['camera'];spawn:LevelView['managedSpawnId'];entities:Map<number,EntityView>};
type Drag={kind:'tint'|'faceSelect'|'extrude'|'move'|'marquee'|'deleteRect'|'paint'|'rect'|'capture'|'cameraRegion';start:T.Vector3;x:number;y:number;moved:boolean;add:boolean;items:Snapshot;ids:number[];last:string;copy?:boolean;copyModels?:Map<number,T.Object3D>;decorationMove?:boolean;moveAnchor?:T.Vector3;end?:T.Vector3;plane?:WorkPlane;voxel?:boolean;positions?:Vec3[];terrain?:TerrainRectangleGesture;region?:{id:number;position:Vec3};face?:Vec3[];normal?:Vec3;depth?:number;solid?:boolean;surfacePlane?:T.Plane;screenNormal?:[number,number];screenScale?:number;paintCells?:Map<string,Vec3>;fixed?:boolean;rightErase?:boolean;singleCell?:Vec3;spec?:TerrainRectSpec};
const cameraMemory=new Map<string,CameraMemory>(),transformModes=['translate','rotate','scale'],terrainTools=['floor','wall','erase'];
export function StudioViewport(props:Props){
 useEditorLanguage();
 const[showScreenLines,setShowScreenLines]=useState(()=>readPref('screenLinesToolbar',true));
 const boundaryKey='screenBoundaryZ:'+props.viewKey+':'+props.layer;
 const[boundaryHeights,setBoundaryHeights]=useState<Record<string,number|null>>({});
 const storedBoundary=boundaryKey in boundaryHeights?boundaryHeights[boundaryKey]:readPref<number|null>(boundaryKey,null);
 const boundaryHeight=typeof storedBoundary==='number'&&Number.isFinite(storedBoundary)?storedBoundary:null;
 function changeBoundaryHeight(value:number|null){
  if(value!==null&&(!Number.isFinite(value)||Math.abs(value)>100000))return;
  writePref(boundaryKey,value);setBoundaryHeights(current=>({...current,[boundaryKey]:value}));
 }
 const[screenLocked,setScreenLocked]=useState(()=>readPref('screenSelectionLocked',false));
 const[moreTools,setMoreTools]=useState(false);
 const[ruler,setRuler]=useState(false);
 const[measurement,setMeasurement]=useState<{delta:Vec3;distance:number;fixed:boolean}|null>(null);
 const[terrainMeasure,setTerrainMeasure]=useState<{size:Vec3;count?:number;issue?:string}|null>(null);
 const[rotationStep,setRotationStep]=useState(90);
 const[faceMode,setFaceMode]=useState<'local'|'connected'>('local'),[faceCount,setFaceCount]=useState(0),[faceDepth,setFaceDepth]=useState(0),[overlap,setOverlap]=useState<{x:number;y:number;keys:string[]}|null>(null);const faceModeRef=useRef(faceMode);faceModeRef.current=faceMode;
 const[cameraRatio,setCameraRatio]=useState<FrameRatio>(()=>{const r=readPref('cameraRatio0710','16:9');return ['16:9','4:3','21:9','viewport'].includes(r)?r as FrameRatio:'16:9';}),[cameraWarning,setCameraWarning]=useState(false),[adoptionIssue,setAdoptionIssue]=useState('正在读取视角');const ratioRef=useRef(cameraRatio);ratioRef.current=cameraRatio;const boundsMemory=useRef<{key:string;signature:string;box:T.Box3}|null>(null);
 const[screenEntry,setScreenEntry]=useState<ScreenCameraEntry|undefined>();
 function editScreen(id:number,room:[number,number]){setPreference('cameraRoom:'+props.viewKey+':'+id,[...room]);setShowScreenLines(true);props.onCameraRoom?.([...room]);setScreenEntry({id,room:[...room]});setLayoutEditing(false);props.onEditCamera?.(id);}
 const[layoutEditing,setLayoutEditing]=useState(false);const layoutRef=useRef(layoutEditing);layoutRef.current=layoutEditing;
 useEffect(()=>{if(props.cameraEditing&&props.cameraEditSource==='screen'&&screenEntry?.id!==props.cameraId&&props.level?.camera?.controls.some(c=>c.id===props.cameraId&&c.primary&&!c.overview))setScreenEntry({id:props.cameraId,room:[...(props.cameraRoom??[0,0])]});},[props.cameraEditing,props.cameraEditSource,props.cameraId]);
 const rectanglePicker=useRectanglePicker(),pointPicker=usePointPicker(),coordinatePicking=!!pointPicker?.active||!!rectanglePicker?.active,interactionOwned=coordinatePicking||layoutEditing;
 useEffect(()=>{const start=()=>{if(!latest.current.level?.camera||latest.current.keyboardBlocked)return;if(latest.current.world){setMessage('规则分屏用于小关和完整原版世界；二维大地图沿用原有导航');return;}window.dispatchEvent(new Event('sstar:cancel-gesture'));latest.current.onTool('select');setLayoutEditing(true);};window.addEventListener('sstar:camera-layout',start);return()=>window.removeEventListener('sstar:camera-layout',start);},[]);
 useEffect(()=>{
  const open=(event:Event)=>{
   const id=(event as CustomEvent<number>).detail,p=latest.current,level=p.level;
   if(!level||p.keyboardBlocked||p.world||!screenLayout(level,p.cameraConfig).enabled||!level.camera?.controls.some(c=>c.id===id&&c.primary&&!c.overview))return;
   const plan=plannedScreens(level,p.cameraConfig,p.cameraPlan);
   const remembered=preference<[number,number]>('cameraRoom:'+p.viewKey+':'+id,plan.start);
   const room=remembered.map((value,axis)=>Math.max(plan.start[axis],Math.min(value,plan.start[axis]+(axis?plan.rows:plan.columns)-1))) as [number,number];
   window.dispatchEvent(new Event('sstar:cancel-gesture'));
   editScreen(id,room);
  };
  window.addEventListener('sstar:edit-screen-camera',open);
  return()=>window.removeEventListener('sstar:edit-screen-camera',open);
 },[props.viewKey]);
 useEffect(()=>{setLayoutEditing(false);setScreenEntry(undefined);},[props.viewKey]);
 useEffect(()=>{
  const preview=(event:Event)=>{
   const id=(event as CustomEvent<number>).detail,p=latest.current;
   if(!p.level||!screenLayout(p.level,p.cameraConfig).enabled||!p.level.camera?.controls.some(c=>c.id===id&&c.overview))return;
   setLayoutEditing(false);
   state.current?.nativeCamera(id);
  };
  window.addEventListener('sstar:preview-map-overview',preview);
  return()=>window.removeEventListener('sstar:preview-map-overview',preview);
 },[]);
 useEffect(()=>{if(props.cameraEditing&&props.cameraEditSource!=='screen')setScreenEntry(undefined);},[props.cameraEditing,props.cameraEditSource]);
 const selection=useMemo(()=>{
   const entries=[...(props.selectedEntries??[]),...(props.selectedEntry?[props.selectedEntry]:[])].flatMap(key=>{
    const id=props.level?.managedEntryIds?.[key];return id===undefined?[]:[id];
   });
   return entries.length?[...new Set([...props.selection,...entries])]:props.selection;
 },[props.selection,props.selectedEntry,props.selectedEntries,props.level?.managedEntryIds]);
 const lightOverlay=useRef<ReturnType<typeof mountLightPreview>|null>(null);
 const host=useRef<HTMLDivElement>(null),latest=useRef({...props,selection,coordinatePicking:interactionOwned,ruler});latest.current={...props,selection,coordinatePicking:interactionOwned,ruler};
 useEffect(()=>{setRuler(false);setTerrainMeasure(null);},[props.viewKey]);
 useEffect(()=>{if(interactionOwned||props.cameraEditing||props.cameraRegionsEditing||props.placing||props.picking||props.sampling||props.overlapMode||props.tool!=='select')setRuler(false);},[interactionOwned,props.cameraEditing,props.cameraRegionsEditing,props.placing,props.picking,props.sampling,props.overlapMode,props.tool]);
 const directionControl=useRef<DirectionControl|null>(null);const[terrainLines,setTerrainLines]=useState(()=>readPref('terrainLines0714',true));const terrainLinesRef=useRef(terrainLines);terrainLinesRef.current=terrainLines;
 const[gridVisible,setGridVisible]=useState(()=>readPref('fixedGrid075',false));const[loopBounds,setLoopBounds]=useState(()=>readPref('loopBounds077',true));const snap=props.placementPreferences.snap,setSnap=(v:boolean|((old:boolean)=>boolean))=>props.onPlacementPreferences({...props.placementPreferences,snap:typeof v==='function'?v(snap):v});const[collision,setCollision]=useState(false),[message,setMessage]=useState(''),[warning,setWarning]=useState('');
 const[marquee,setMarquee]=useState<{x:number;y:number;w:number;h:number;danger:boolean}|null>(null),[rectangle,setRectangle]=useState(false),[spacing,setSpacing]=useState<[number,number]>([1,1]);
 const terrainBrush=props.terrainPreferences.brush,planeChoice=props.terrainPreferences.plane;const setTerrainBrush=(value:boolean|((v:boolean)=>boolean))=>props.onTerrainPreferences({...props.terrainPreferences,brush:typeof value==='function'?value(terrainBrush):value}),setPlaneChoice=(plane:PlaneChoice)=>props.onTerrainPreferences({...props.terrainPreferences,plane});
 const background=props.display.categories.background.visible,unlock=!props.display.categories.background.locked;const setBackground=(v:boolean|((b:boolean)=>boolean))=>props.onDisplay({...props.display,categories:{...props.display.categories,background:{...props.display.categories.background,visible:typeof v==='function'?v(background):v}}});const setUnlock=(v:boolean|((b:boolean)=>boolean))=>props.onDisplay({...props.display,categories:{...props.display.categories,background:{visible:true,locked:!(typeof v==='function'?v(unlock):v)}}});
 const[objectMenu,setObjectMenu]=useState<{x:number;y:number;id?:number;entry?:string}|null>(null),[axisLock,setAxisLock]=useState<number|null>(null);const axisRef=useRef<number|null>(null);axisRef.current=axisLock;const surfaceIndex=useRef(0);const planeRequest=useRef(props.workplaneRequest);
 const[navigation,setNavigation]=useState('all'),[navigationPage,setNavigationPage]=useState(0),[bookmarks,setBookmarks]=useState<Record<string,CameraMemory>>({});
 const settings=useRef({snap,collision,rectangle,spacing,background,unlock,terrainBrush,planeChoice});settings.current={snap,collision,rectangle,spacing,background,unlock,terrainBrush,planeChoice};const state=useRef<any>(null);
 const objectSync=useRef<ObjectSync|null>(null);
 useCommands((id,e)=>state.current?.command(id,e)??false,30,()=>state.current?.scope()??'idle');
 useEffect(()=>{
  const element=host.current!,renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.localClippingEnabled=true;renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;element.appendChild(renderer.domElement);
  window.addEventListener('sstar:theme',draw);const scene=new T.Scene();scene.background=new T.Color('#20262c');const root=new T.Group(),terrainRoot=new T.Group(),ghost=new T.Group(),ghostModel=new T.Group(),entryRoot=new T.Group(),links=new T.Group(),regions=new T.Group(),topologyBounds=new T.Group(),footprint=new T.Group();const frameBox=new T.BoxGeometry(1,1,1);
  const rulerRoot=new T.Group(), rulerGeometry=new T.SphereGeometry(.09,12,8), rulerMaterial=new T.MeshBasicMaterial({color:0x91e8d4,depthTest:false,depthWrite:false});
  const rulerA=new T.Mesh(rulerGeometry,rulerMaterial),rulerB=new T.Mesh(rulerGeometry,rulerMaterial);
  const rulerLine=new T.Line(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(6),3)),new T.LineBasicMaterial({color:0x91e8d4,depthTest:false,depthWrite:false}));
  rulerRoot.add(rulerLine,rulerA,rulerB);
  rulerRoot.children.forEach(object=>{object.renderOrder=121;object.frustumCulled=false;});
  rulerRoot.visible=false;
  scene.add(rulerRoot);
  let rulerStart:T.Vector3|null=null,rulerEnd:T.Vector3|null=null,rulerFixed=false;
  let rulerPress:{x:number;y:number;id:number;moved:boolean}|null=null;
  function clearRuler(){
   rulerStart=null;rulerEnd=null;rulerFixed=false;rulerPress=null;rulerRoot.visible=false;
   setMeasurement(null);draw();
  }
  function rulerPoint(e:PointerEvent,click=false){
   if(latest.current.keyboardBlocked||!click&&(!rulerStart||rulerFixed))return;
   const p=latest.current,at=coordinatePoint(e,true,p.heightMode==='locked'?p.layer:undefined,p.layer,true);
   if(!at)return;
   const next=new T.Vector3(...at);
   if(click&&(!rulerStart||rulerFixed)){rulerStart=next;rulerEnd=null;rulerFixed=false;}
   else{if(!click&&rulerEnd?.equals(next))return;rulerEnd=next;rulerFixed=click;}
   if(!rulerStart)return;
   rulerA.position.copy(rulerStart);rulerA.position.z+=.05;
   rulerRoot.visible=true;
   rulerLine.visible=rulerB.visible=!!rulerEnd;
   if(rulerEnd){
    rulerB.position.copy(rulerEnd);rulerB.position.z+=.05;
    const positions=rulerLine.geometry.getAttribute('position');
    positions.setXYZ(0,...rulerA.position.toArray());positions.setXYZ(1,...rulerB.position.toArray());positions.needsUpdate=true;
   }
   const delta=(rulerEnd??rulerStart).clone().sub(rulerStart);
   setMeasurement({delta:delta.toArray(),distance:delta.length(),fixed:rulerFixed});
   draw();
  }
  const frameEdges=new T.EdgesGeometry(frameBox);
  frameBox.dispose();
  const regionFrame=new T.LineSegments(frameEdges,new T.LineBasicMaterial({color:0x8ad5d0,depthTest:false,transparent:true,opacity:.9}));
  regionFrame.visible=false;regionFrame.renderOrder=122;
  function showRegion(min:Vec3,max:Vec3,conflict=false){
    regionFrame.visible=true;
    regionFrame.position.set((min[0]+max[0])/2,(min[1]+max[1])/2,(min[2]+max[2])/2-.5);
    regionFrame.scale.set(max[0]-min[0]+1,max[1]-min[1]+1,max[2]-min[2]+1);
    regionFrame.material.color.setHex(conflict?0xef947b:0x8ad5d0);
  }
  function showRegionEnd(start:T.Vector3,end:T.Vector3,minZ:number,maxZ:number){
    const min:Vec3=[Math.round(Math.min(start.x,end.x)),Math.round(Math.min(start.y,end.y)),Math.min(minZ,maxZ)];
    const max:Vec3=[Math.round(Math.max(start.x,end.x)),Math.round(Math.max(start.y,end.y)),Math.max(minZ,maxZ)];
    showRegion(min,max);
    setMessage((max[0]-min[0]+1)+' × '+(max[1]-min[1]+1)+' 格 · Z '+min[2]+' 至 '+max[2]);
  }
  const arrayRoot=new T.Group();const copyRoot=new T.Group();scene.add(regionFrame,arrayRoot,copyRoot,root,terrainRoot,ghost,entryRoot,links,regions,topologyBounds,footprint);ghost.add(ghostModel);
  const models=new SceneModelBatches(root);scene.add(models.root);
  const waterCover=new WaterOcclusion(),waterOverlay=new WaterOverlay();scene.add(waterOverlay.root);
  const waterPreview=new T.InstancedMesh(new T.PlaneGeometry(.92,.92),new T.MeshBasicMaterial({color:0x5ddcf4,transparent:true,opacity:.5,depthWrite:false,side:T.DoubleSide}),4096);waterPreview.count=0;waterPreview.visible=false;waterPreview.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(waterPreview);const waterFlowPreview=new T.InstancedMesh(waterArrowGeometry(),new T.MeshBasicMaterial({color:0xc7f6ff,transparent:true,opacity:.9,depthWrite:false,side:T.DoubleSide}),4096);waterFlowPreview.count=0;waterFlowPreview.visible=false;scene.add(waterFlowPreview);
  let waterGesture:null|{key:string;water:WaterView;brush:WaterBrush;start:[number,number];last:[number,number];cells:Map<string,[number,number]>;points:[number,number][];valid:boolean}=null,waterSubmitting=false,waterEpoch=0,waterPreviewKey='';
  function cancelWaterGesture(){waterEpoch++;waterGesture=null;waterPreview.visible=false;waterFlowPreview.visible=false;waterPreviewKey='';controls.enabled=true;}
  function waterAt(e:{clientX:number;clientY:number},w:WaterView){if(!inside(e))return null;const overlay=document.elementFromPoint(e.clientX,e.clientY)?.closest('.s-dock-floating');if(overlay&&!overlay.contains(renderer.domElement))return null;const at=planePoint(e,w.z);if(!at)return null;const x=Math.round(at.x),y=Math.round(at.y);return Math.abs(x)<=10000&&Math.abs(y)<=10000?[x,y]as[number,number]:null;}
  function waterPoints(w:WaterView,brush:WaterBrush,points:[number,number][]){const changed=waterEditCells(w,points,brush.mode,brush.direction);if(changed.length>4096)throw Error('一笔水域操作最多 4096 格');return changed;}
  function showWater(w:WaterView,brush:WaterBrush,points:[number,number][],valid:boolean){waterCover.update(latest.current.level?.terrain);points=points.filter(([x,y])=>!waterCover.covers(x,y,w.z));const key=waterCover.revision+':' +w.id+':'+brush.mode+':'+brush.direction+':'+valid+':'+points.map(p=>p.join(',')).join(';');if(key===waterPreviewKey)return;waterPreviewKey=key;waterPreview.visible=true;waterPreview.count=points.length;(waterPreview.material as T.MeshBasicMaterial).color.set(valid?(brush.mode==='hole'?0xee8d79:0x59d9f1):0xc7a080);const matrix=new T.Matrix4();points.forEach(([x,y],i)=>waterPreview.setMatrixAt(i,matrix.makeTranslation(x,y,w.z+.015)));waterPreview.instanceMatrix.needsUpdate=true;if(points.length)waterPreview.computeBoundingSphere();waterFlowPreview.visible=valid&&brush.mode==='flow';waterFlowPreview.count=points.length;if(waterFlowPreview.visible){const arrow=new T.Object3D(),angles=[0,-Math.PI/2,0,Math.PI/2,Math.PI];points.forEach(([x,y],i)=>{arrow.position.set(x,y,w.z+.025);arrow.rotation.set(0,0,angles[brush.direction]);arrow.updateMatrix();waterFlowPreview.setMatrixAt(i,arrow.matrix);});waterFlowPreview.instanceMatrix.needsUpdate=true;if(points.length)waterFlowPreview.computeBoundingSphere();}draw();}
  function waterHover(e:{clientX:number;clientY:number}){const p=latest.current,brush=p.waterBrush,w=p.level?.waters?.find(v=>v.id===brush?.id);if(!w||!brush||p.waterReason){waterPreview.visible=false;waterFlowPreview.visible=false;setMessage(p.waterReason??'先选择水域');draw();return;}const at=waterAt(e,w);if(!at){waterPreview.visible=false;waterFlowPreview.visible=false;draw();return;}const points=waterPoints(w,brush,[at]);showWater(w,brush,points.length?points:[at],!!points.length);p.onHover?.([at[0],at[1],w.gridZ??w.z]);setMessage(waterSubmitting?'水流正在提交…':waterIndex(w,...at)<0?'超出选中水域范围':waterCover.covers(...at,w.z)?'此处水面被地形覆盖；底层水格仍保留，不显示流向箭头':points.length?brush.mode==='flow'?'水流方向预览 · R／Shift+R 转向 · 拖动绘制':'拖动绘制 · 松手一步提交':'该格无需修改；孔洞可先用“补水”');}
  function moveWater(e:{clientX:number;clientY:number}){const d=waterGesture;if(!d)return;const at=waterAt(e,d.water);if(!at){waterPreview.visible=false;waterFlowPreview.visible=false;draw();return;}try{let points:[number,number][];if(d.brush.shape==='rectangle'){const end:[number,number]=[Math.max(d.water.x,Math.min(d.water.x+d.water.width-1,at[0])),Math.max(d.water.y,Math.min(d.water.y+d.water.height-1,at[1]))];points=waterRectangle(d.start,end);}else{if(d.last[0]===at[0]&&d.last[1]===at[1]&&d.cells.size)return;for(const cell of waterLine(d.last,at)){if(waterIndex(d.water,...cell)>=0)d.cells.set(cell.join(','),cell);}d.last=at;if(d.cells.size>4096)throw Error('一笔最多 4096 格，请缩小笔画');points=[...d.cells.values()];}d.points=waterPoints(d.water,d.brush,points);d.valid=true;showWater(d.water,d.brush,d.points.length?d.points:[at],!!d.points.length);setMessage('水域笔画 · '+d.points.length+' 格 · 松手提交，Esc 取消');}catch(error){d.valid=false;waterPreview.visible=false;waterFlowPreview.visible=false;setMessage(String(error));draw();}}
  function beginWater(e:PointerEvent){const p=latest.current,brush=p.waterBrush,w=p.level?.waters?.find(v=>v.id===brush?.id);if(waterSubmitting||p.waterReason||!w||!brush){setMessage(waterSubmitting?'水流正在提交…':p.waterReason??'请选择水域');return;}const at=waterAt(e,w);if(!at||waterIndex(w,...at)<0)return;waterGesture={key:p.viewKey,water:w,brush:{...brush},start:at,last:at,cells:new Map(),points:[],valid:true};controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);moveWater(e);}
  function finishWater(e:PointerEvent){const d=waterGesture;if(!d)return;waterGesture=null;controls.enabled=true;if(latest.current.viewKey!==d.key||latest.current.keyboardBlocked||!waterAt(e,d.water)||!d.valid||!d.points.length){cancelWaterGesture();draw();return;}const epoch=++waterEpoch;waterSubmitting=true;const op:WaterPaintOp={kind:'water',id:d.water.id,mode:d.brush.mode,direction:d.brush.direction,cells:d.points};Promise.resolve(latest.current.onWaterCommit?.(op)??false).then(ok=>{waterSubmitting=false;if(!alive||epoch!==waterEpoch)return;waterPreview.visible=false;waterFlowPreview.visible=false;waterPreviewKey='';setMessage(ok?'水流已保存到关卡 · 可一步撤销':'水流未提交，请查看提示');draw();}).catch(error=>{waterSubmitting=false;if(alive){waterPreview.visible=false;waterFlowPreview.visible=false;setMessage(String(error));draw();}});}
  const camera=new EditorCamera(45,1,.05,20000);camera.up.set(0,0,1);camera.position.set(12,-16,18);const controls=new EditorOrbitControls(camera,renderer.domElement);controls.mouseButtons={LEFT:null as any,MIDDLE:T.MOUSE.PAN,RIGHT:T.MOUSE.ROTATE};controls.screenSpacePanning=true;controls.minDistance=.15;
  const sun=new T.DirectionalLight(0xfff2dc,3);sun.position.set(-8,-10,22);scene.add(sun,new T.HemisphereLight(0xe0f0ff,0x53604f,2));
  // Native integers are cell centres, hence half-integer grid boundaries.
  const grid=new T.GridHelper(256,256,0x53636b,0x354149);grid.rotateX(Math.PI/2);grid.position.set(.5,.5,.015);const gridMaterial=grid.material as T.LineBasicMaterial;gridMaterial.transparent=true;gridMaterial.depthWrite=false;gridMaterial.opacity=.75;gridMaterial.onBeforeCompile=shader=>{shader.vertexShader='varying float vEditorGridDistance;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvEditorGridDistance=length(mvPosition.xyz);');shader.fragmentShader='varying float vEditorGridDistance;\n'+shader.fragmentShader.replace('#include <opaque_fragment>','diffuseColor.a *= 1.0-smoothstep(60.0,240.0,vEditorGridDistance);\n#include <opaque_fragment>');};grid.visible=latest.current?readPref('fixedGrid075',false):false;scene.add(grid);
  const transform=new TransformControls(camera,renderer.domElement);transform.setSpace('world');scene.add(transform.getHelper());const pivot=new T.Group();scene.add(pivot);
  const outlines=new SelectionOutlines(cachedBox);scene.add(outlines.mesh);
  const groups=new Map<number,T.Group>(),ray=new T.Raycaster(),pointer=new T.Vector2();let alive=true,queued=false,ghostRequest=0,drag:Drag|null=null,right:null|{x:number;y:number;id?:number;entry?:string;moved:boolean;terrain?:Vec3}=null,nativePreview=false,freeCamera:CameraMemory|null=null;let previewTarget:CameraViewTarget|null=null;
  let lensView:ReturnType<typeof cameraFrame>=null;let lensClipping:T.Plane[]|null=null;let cameraOwnerKey=latest.current.viewKey;let workshopMemory:CameraMemory|null=null;let middle:{pointerId:number;click:MiddleClick;cameraMark:string;pan?:{x:number;y:number;scale:number}}|null=null;let cameraLeft=false;let samplePress=false;let placementOrigin:T.Vector3|null=null;let ghostView:LevelView|null=null,ghostReady=false,ghostValid=false,lastPointer:{clientX:number;clientY:number;shiftKey?:boolean}|null=null;
  const logicSprites=new LogicMarkerSprites(),logicGroups=new Set<T.Group>();
  const displayMaterials=new WeakMap<T.Mesh,T.Material|T.Material[]>();
  function fade(group:T.Group){
    const d=latest.current.display,faded=Boolean(group.userData.faded);
    const clip=group.userData.category==='background'&&d.cut&&d.mode!=='all';
    const lo=d.mode==='current'?(d.follow?latest.current.layer:d.min):Math.min(d.min,d.max),hi=d.mode==='current'?lo:Math.max(d.min,d.max);
    const planes=clip?[new T.Plane(new T.Vector3(0,0,1),-lo+1),new T.Plane(new T.Vector3(0,0,-1),hi+2)]:null;
    group.traverse(o=>{
      const mesh=o as T.Mesh;if(!mesh.material)return;
      const original=displayMaterials.get(mesh);
      if(!faded&&!clip){
        if(original){
          for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])m.dispose();
          mesh.material=original;displayMaterials.delete(mesh);
        }
        return;
      }
      if(!original){
        displayMaterials.set(mesh,mesh.material);
        mesh.material=Array.isArray(mesh.material)?mesh.material.map(cloneNativeMaterial):cloneNativeMaterial(mesh.material);
      }
      const owned=Array.isArray(mesh.material)?mesh.material:[mesh.material],base=original??displayMaterials.get(mesh)!;
      const sources=Array.isArray(base)?base:[base];
      owned.forEach((m,i)=>{
        m.userData.displayOwned=true;
        m.opacity=faded?.14:sources[i].opacity;m.transparent=faded||sources[i].transparent;
        m.depthWrite=!faded&&sources[i].depthWrite;m.clippingPlanes=planes;
      });
    });
  }
  function disposeGhostResources(root:T.Object3D){root.traverse(o=>{const m=o as T.Mesh;if(o.userData.ownedGeometry)m.geometry?.dispose();if(o.userData.ownedMaterial)for(const mat of Array.isArray(m.material)?m.material:[m.material])mat?.dispose();if((o as T.InstancedMesh).isInstancedMesh)(o as T.InstancedMesh).dispose();});}
  let dragFrame:Ticket|undefined;
  let dragInputCount=0,mergedDraws=0;
  const draggingForCapture=()=>Boolean(drag||gizmoStart||middle||right?.moved||cameraLeft||waterGesture);
  function dragCategory(){
    if(drag?.kind==='rect'||drag?.kind==='paint'||drag?.kind==='extrude'||waterGesture)return 'terrain';
    return drag||gizmoStart?'object':'camera';
  }
  let coverRequested:((image:string)=>void)|undefined;
  let coverLarge=false;
  let motionUntil=0,idleQualityTimer:ReturnType<typeof setTimeout>|undefined;
  function motionDraw(){
    prioritizeViewportInput();
    motionUntil=performance.now()+140;
    if(idleQualityTimer)clearTimeout(idleQualityTimer);
    idleQualityTimer=setTimeout(()=>{
      motionUntil=0;idleQualityTimer=undefined;
      if(renderer.getPixelRatio()<Math.min(devicePixelRatio,1.5))draw();
    },140);
    draw();
  }
  function captureCover(large=false){
    if(!alive)return Promise.resolve('');
    return new Promise<string>(resolve=>{
      coverRequested?.('');
      coverRequested=resolve;
      coverLarge=large;
      setTimeout(()=>{if(coverRequested===resolve){coverRequested=undefined;resolve('');}},5000);
      draw();
    });
  }
  const overviewCeiling=new T.Plane(new T.Vector3(0,0,-1)),overviewClipping=[overviewCeiling];
  function draw(){
    if(!alive)return;
    if(queued){
      if(perf.active&&(dragInputCount>0&&draggingForCapture()))mergedDraws++;
      return;
    }
    queued=true;requestAnimationFrame(()=>{queued=false;if(alive){outlines.update();const hidden:T.Object3D[]=[],view:ReturnType<typeof cameraViewFrame>=lensView??(nativePreview&&previewTarget&&latest.current.level?cameraViewFrame(latest.current.level,latest.current.cameraConfig,previewTarget,framingRect(element.clientWidth,element.clientHeight,ratioRef.current).aspect):null);if(view){
   if(lensView)controls.enabled=false;
   if(view.orthographicSpan!==undefined){
    if(!camera.orthographic)camera.setProjection(true,1);
    camera.span=view.orthographicSpan;
    if(view.ceiling===undefined)renderer.clippingPlanes=[];
    else{
     overviewCeiling.constant=view.ceiling;
     renderer.clippingPlanes=overviewClipping;
    }
   }else if(nativePreview&&camera.orthographic){
    camera.setProjection(false,1);
    renderer.clippingPlanes=[];
   }
   camera.position.fromArray(view.position);camera.up.fromArray(view.up);controls.target.fromArray(view.target);camera.fov=view.fov;camera.near=.05;camera.far=20000;camera.lookAt(controls.target);camera.updateProjectionMatrix();camera.updateMatrixWorld();const helpers:T.Object3D[]=[waterOverlay.root,waterPreview,waterFlowPreview,rectangleRoot,grid,transform.getHelper(),links,regions,topologyBounds,ghost,footprint,copyRoot,outlines.mesh];for(const g of root.children)if(!g.userData.framingVisible)helpers.push(g);for(const o of helpers)if(o.visible){hidden.push(o);o.visible=false;}}else if(coverRequested){for(const g of root.children)if(g.visible&&g.userData.logicMarker){hidden.push(g);g.visible=false;}}(scene.background as T.Color).set(document.documentElement.dataset.theme==='light'?'#f2eadc':'#20262c');gridMaterial.opacity=document.documentElement.dataset.theme==='light'?.25:.65;const w=element.clientWidth,h=element.clientHeight;const fullRatio=Math.min(devicePixelRatio,1.5);const rendering=renderer.info.render;const dense=rendering.calls>500||rendering.triangles>450_000;const pixelRatio=!view&&!coverRequested&&dense&&performance.now()<motionUntil?fullRatio*.72:fullRatio;if(renderer.getPixelRatio()!==pixelRatio)renderer.setPixelRatio(pixelRatio);renderer.setScissorTest(false);renderer.setViewport(0,0,w,h);const frame=view?framingRect(w,h,ratioRef.current):{x:0,y:0,width:w,height:h,aspect:w/Math.max(1,h)};camera.aspect=frame.aspect;camera.updateProjectionMatrix();if(view){renderer.setClearColor(document.documentElement.dataset.theme==='light'?'#ded5c5':'#10161b');renderer.clear();renderer.setViewport(frame.x,h-frame.y-frame.height,frame.width,frame.height);renderer.setScissor(frame.x,h-frame.y-frame.height,frame.width,frame.height);renderer.setScissorTest(true);}directionControl.current?.sync(camera.quaternion);const renderSample=perf.begin(),onFrame=latest.current.onFrame,renderStart=onFrame?performance.now():0;
 lightOverlay.current?.sync();
 if(!view&&!coverRequested&&logicGroups.size){
  const forward=camera.getWorldDirection(new T.Vector3()),offset=new T.Vector3();
  for(const group of logicGroups)if(group.visible){
   const depth=offset.copy(group.position).sub(camera.position).dot(forward);
   if(depth<=0)continue;
   const scale=viewHeight(camera,depth)/Math.max(1,frame.height);
   if(positionLogicMarker(group,T.MathUtils.clamp(.9,14*scale,28*scale)))pickBoxes.delete(group);
  }
 }
 models.render(()=>renderer.render(scene,camera));
 if(coverRequested&&latest.current.level){
   const done=coverRequested;coverRequested=undefined;
   const origin=renderer.domElement,output=document.createElement('canvas');
   const scale=Math.min(1,(coverLarge?fullImageSize.width:640)/origin.width,(coverLarge?fullImageSize.height:360)/origin.height);
   output.width=Math.max(1,Math.round(origin.width*scale));output.height=Math.max(1,Math.round(origin.height*scale));
   const context=output.getContext('2d'),width=output.width,height=output.height;
   context?.fillRect(0,0,output.width,output.height);context?.drawImage(origin,(output.width-width)*.5,(output.height-height)*.5,width,height);
   done(coverLarge?output.toDataURL('image/png'):output.toDataURL('image/webp',.76));
 }
 perf.end(renderSample,'frame.render');
 if(onFrame)onFrame(performance.now()-renderStart);
 perf.selectionDrawn(latest.current.selection);
 if(perf.active&&(dragInputCount>0&&draggingForCapture())){
   const now=perf.begin(),category=dragCategory();
   if(dragFrame&&now&&dragFrame.session===now.session)perf.end(dragFrame,'drag.frame',{category},now.at-dragFrame.at);
   dragFrame=now;
   if(dragInputCount)perf.count('drag.input',dragInputCount,category);
   if(mergedDraws)perf.count('drag.paint',mergedDraws,category);
 }else dragFrame=undefined;
 dragInputCount=0;mergedDraws=0;
 renderer.setScissorTest(false);for(const o of hidden)o.visible=true;}});}
  const assets=new ViewAssets(m=>{if(alive)setWarning(m);});const terrainChunks=new TerrainChunks(terrainRoot,assets,draw);
  let terrainCollision=false,terrainRefresh=0;
  function syncTerrain(collision=terrainCollision){
   terrainCollision=collision;
   const p=latest.current,nativeBounds:T.Box3[]=[];
   if(!p.design&&p.display.categories.terrainArt.visible)for(const group of groups.values()){
    const art=group.userData.nativeTerrainMesh as T.Mesh|undefined;
    if(!group.visible||group.userData.category!=='terrainArt'||!art)continue;
    group.updateWorldMatrix(true,false);
    const box=new T.Box3().setFromObject(art);
    if(!box.isEmpty())nativeBounds.push(box);
   }
   terrainChunks.update(p.level,p.display,p.layer,p.design,collision,nativeBounds);
   setTerrainGrid(terrainRoot,terrainLinesRef.current);
   draw();
  }
  function refreshTerrainArt(){
   if(!terrainRefresh)terrainRefresh=requestAnimationFrame(()=>{
    terrainRefresh=0;
    if(alive)syncTerrain();
   });
  }
  function releaseGroup(g:T.Group){logicGroups.delete(g);delete g.userData.nativeTerrainMesh;pickBoxes.delete(g);g.traverse(o=>{const m=o as T.Mesh;if(m.geometry&&(!m.userData.native||m.userData.ownedGeometry))m.geometry.dispose();if(m.material){const original=displayMaterials.get(m);if(original&&m.userData.ownedMaterial)for(const mat of Array.isArray(original)?original:[original])mat.dispose();for(const mat of Array.isArray(m.material)?m.material:[m.material])if(mat.userData.displayOwned||m.userData.ownedMaterial)mat.dispose();}});g.clear();}
  function disposeHelper(target:T.Object3D){target.traverse(o=>{const m=o as T.Mesh;if((o as T.InstancedMesh).isInstancedMesh)(o as T.InstancedMesh).dispose();if(m.geometry)m.geometry.dispose();if(m.material)for(const material of Array.isArray(m.material)?m.material:[m.material]){material.userData.ownedTexture?.dispose();material.dispose();}});target.clear();}
  const bounds=()=>renderer.domElement.getBoundingClientRect();function inside(e:{clientX:number;clientY:number}){const overlay=document.elementFromPoint(e.clientX,e.clientY)?.closest('.s-view-cube,.s-camera-gizmo,.s-screen-selection,.s-lens-bar,.s-placement-popover,.s-object-menu07,.s-terrain-popover,.s-quick-menu');if(overlay)return false;const r=bounds();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;}
  function cast(e:{clientX:number;clientY:number}){const r=bounds();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);}
  function planePoint(e:{clientX:number;clientY:number},z:number){cast(e);return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,0,1),-z),new T.Vector3());}
  function stepSize(){return latest.current.placementPreferences.profile==='decoration'?latest.current.placementPreferences.step:1;}
  let terrainSource:LevelView['terrain'],terrainIndex=new SurfaceIndex([]);
  function point(e:{clientX:number;clientY:number;shiftKey?:boolean},forcedZ?:number,exclude:number[]=[],raw=false){const p=latest.current;let at:T.Vector3|null=null;if(forcedZ!==undefined||p.heightMode==='locked')at=planePoint(e,forcedZ??p.layer);else{cast(e);if(terrainSource!==p.level?.terrain){terrainSource=p.level?.terrain;terrainIndex=new SurfaceIndex(terrainSource??[]);}const excluded=exclude.length>8?new Set(exclude):undefined;const skip=(id:number)=>excluded?excluded.has(id):exclude.includes(id);const hits:T.Vector3[]=p.display.categories.terrain.visible&&(!p.display.categories.terrain.locked||p.display.decorationMode)?terrainIndex.hits(ray.ray,z=>heightVisibility(z,p.display,p.layer)==='visible'):[];for(const w of p.level?.waters??[]){if(skip(w.id)||!p.display.categories.water.visible||p.display.categories.water.locked||p.display.objects?.['entity:'+w.id]?.hidden||p.display.objects?.['entity:'+w.id]?.locked||heightVisibility(w.gridZ??w.z,p.display,p.layer)!=='visible'||ray.ray.direction.z>=-1e-9)continue;const t=(w.z-ray.ray.origin.z)/ray.ray.direction.z;if(t<0)continue;const at=ray.ray.at(t,new T.Vector3()),x=Math.round(at.x)-w.x,y=Math.round(at.y)-w.y;if(x>=0&&y>=0&&x<w.width&&y<w.height&&waterWet(w.cells[y*w.width+x]))hits.push(at);}for(const h of ray.intersectObjects(root.children.filter(g=>g.visible&&g.userData.support&&!skip(g.userData.id)&&ray.ray.intersectsBox(cachedBox(g))),true)){let o:T.Object3D|null=h.object;while(o&&!o.userData.support)o=o.parent;if(!o||o.userData.faded||skip(o.userData.id)||h.face&&h.face.normal.clone().transformDirection(h.object.matrixWorld).z<.35)continue;if(!hits.some(v=>Math.abs(v.z-h.point.z)<.05))hits.push(h.point.clone());}hits.sort((a,b)=>a.distanceToSquared(ray.ray.origin)-b.distanceToSquared(ray.ray.origin));const unique=hits.filter((h,i)=>!hits.slice(0,i).some(v=>Math.abs(v.z-h.z)<.05));at=unique.length?unique[surfaceIndex.current%unique.length]:planePoint(e,0);
    if(p.placing&&p.placementPreferences.profile!=='decoration'&&surfaceIndex.current===0){
      const side=adjacentTerrainSide(voxelIndex(),ray.ray,unique[0]);
      if(side)at=new T.Vector3(...side);
    }
   }
   if(!at||raw)return at;const gameplay=ghostView?.entities.some(e=>!['Inanimate','Decal','Group'].includes(e.type))||!p.placing&&p.placementPreferences.profile!=='decoration',step=gameplay?1:stepSize();if(gameplay||settings.current.snap&&!e.shiftKey){at.x=Math.round(at.x/step)*step;at.y=Math.round(at.y/step)*step;if(gameplay)at.z=Math.round(at.z);}if(p.placing&&axisRef.current!==null){placementOrigin??=at.clone();for(let axis=0;axis<3;axis++)if(axis!==axisRef.current)at.setComponent(axis,placementOrigin.getComponent(axis));}return at;}
  function coordinatePoint(e:{clientX:number;clientY:number},integer=false,forcedZ?:number,workZ?:number,terrainOnly=false):Vec3|null{
   const p=latest.current;cast(e);let hits:T.Vector3[]=[];
   if(forcedZ===undefined&&(workZ!==undefined||p.heightMode!=='locked')){
    if(terrainSource!==p.level?.terrain){terrainSource=p.level?.terrain;terrainIndex=new SurfaceIndex(terrainSource??[]);}
    if(p.display.categories.terrain.visible)hits=terrainIndex.hits(ray.ray,z=>heightVisibility(z,p.display,p.layer)==='visible');
    if(!terrainOnly){
     const candidates=root.children.filter(g=>g.visible&&!['helpers','water','terrain'].includes(g.userData.category)&&ray.ray.intersectsBox(cachedBox(g)));
     for(const h of ray.intersectObjects(candidates,true))if((h.object as T.Mesh).material&&h.face)hits.push(h.point.clone());
     for(const w of p.level?.waters??[]){
      if(!p.display.categories.water.visible||heightVisibility(w.gridZ??w.z,p.display,p.layer)==='hidden')continue;
      const at=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,0,1),-w.z),new T.Vector3());
      if(at&&waterIndex(w,Math.round(at.x),Math.round(at.y))>=0&&waterWet(w.cells[waterIndex(w,Math.round(at.x),Math.round(at.y))]))hits.push(at);
     }
    }
   }
   hits.sort((a,b)=>a.distanceToSquared(ray.ray.origin)-b.distanceToSquared(ray.ray.origin));
   const at=hits[0]??planePoint(e,forcedZ??workZ??(p.heightMode==='locked'?p.layer:0));
   if(!at)return null;
   if(integer)at.round();
   if(forcedZ!==undefined)at.z=forcedZ;
   return at.toArray();
  }
  function navigationAnchor(e:{clientX:number;clientY:number}){
   const p=latest.current,d=p.display,at=coordinatePoint(e,false,undefined,p.layer);
   const distance=camera.position.distanceTo(controls.target);
   const direction=camera.getWorldDirection(new T.Vector3());
   const hit=at&&new T.Vector3(...at);
   const depth=hit?hit.clone().sub(camera.position).dot(direction):0;
   if(hit&&depth>Math.max(.001,camera.near*.25)&&depth<=Math.max(32,distance*5))return hit;
   cast(e);
   return ray.ray.intersectPlane(new T.Plane().setFromNormalAndCoplanarPoint(direction,controls.target),new T.Vector3())??controls.target.clone();
  }
  let wheelAnchor:{point:T.Vector3;x:number;y:number;time:number;view:string}|undefined;
  function navigationLimit(){
   const world=latest.current.level?.topology?.size;
   return Math.min(1_000_000,Math.max(4096,...(world??[]).map(n=>n*8),camera.position.distanceTo(controls.target)*2));
  }
  function wheelView(e:WheelEvent){
   const p=latest.current;
   if(p.cameraEditing||(p.navigationBlocked??p.keyboardBlocked)||p.coordinatePicking||!controls.enabled||drag||gizmoStart||!inside(e))return;
   e.preventDefault();e.stopImmediatePropagation();
   if(nativePreview){nativePreview=false;previewTarget=null;freeCamera=null;renderer.clippingPlanes=[];setNavigation('all');}
   if(!wheelAnchor||wheelAnchor.view!==p.viewKey||e.timeStamp-wheelAnchor.time>220||Math.hypot(e.clientX-wheelAnchor.x,e.clientY-wheelAnchor.y)>3){
    wheelAnchor={point:navigationAnchor(e),x:e.clientX,y:e.clientY,time:e.timeStamp,view:p.viewKey};
   }else wheelAnchor.time=e.timeStamp;
   const limit=navigationLimit(),anchor=wheelAnchor.point;
   const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?bounds().height:1);
   const scale=Math.exp(T.MathUtils.clamp(pixels,-250,250)*.0018*p.mousePreferences.zoomSpeed*(p.mousePreferences.invertWheel?-1:1));
   zoomEditorCamera(camera,controls.target,anchor,scale,limit);
   const depth=camera.position.distanceTo(controls.target);
   camera.near=Math.max(.005,Math.min(depth/1000,2));
   camera.far=Math.max(1000,depth*8,limit);
   camera.updateProjectionMatrix();controls.update();streamRange();remember();motionDraw();
  }
  let indexedEntities:LevelView['entities']|undefined,indexById=new Map<number,EntityView>();
  function shownEntities(){
    const entities=latest.current.level?.entities;
    if(indexedEntities!==entities){indexedEntities=entities;indexById=new Map(entities?.map(e=>[e.id,e]));}
    return indexById;
  }
  const pickBoxes=new WeakMap<T.Object3D,{position:T.Vector3;rotation:T.Quaternion;scale:T.Vector3;children:number;box:T.Box3}>();
  function cachedBox(g:T.Object3D){
    let cached=pickBoxes.get(g);
    if(!cached||cached.children!==g.children.length||!cached.position.equals(g.position)||!cached.rotation.equals(g.quaternion)||!cached.scale.equals(g.scale)){
      g.updateMatrixWorld(true);
      const box=(cached?.box??new T.Box3()).setFromObject(g.userData.logicMarker==='dialogue'?g.getObjectByName('logic-marker')??g:g);
      if(g.userData.logicMarker){
        const badge=g.getObjectByName('logic-marker');
        if(badge){
          const center=badge.getWorldPosition(new T.Vector3());
          const size=badge.getWorldScale(new T.Vector3());
          const radius=Math.hypot(size.x,size.y)*.5;
          box.union(new T.Box3().setFromCenterAndSize(center,new T.Vector3().setScalar(radius*2)));
        }
      }
      if(cached){cached.position.copy(g.position);cached.rotation.copy(g.quaternion);cached.scale.copy(g.scale);cached.children=g.children.length;}
      else{cached={position:g.position.clone(),rotation:g.quaternion.clone(),scale:g.scale.clone(),children:g.children.length,box};pickBoxes.set(g,cached);}
    }
    return cached.box;
  }
  function objectKey(o:T.Object3D){return o.userData.entry===undefined?entityKey(o.userData.id):entryKey(o.userData.entry);}
  function hitCandidates(e:{clientX:number;clientY:number},eligible?:ReadonlySet<string>){const sample=perf.begin();cast(e);const candidates=[...root.children,...entryRoot.children].filter(g=>g.visible&&(eligible?eligible.has(objectKey(g)):g.userData.selectable)&&ray.ray.intersectsBox(cachedBox(g)));const found:T.Object3D[]=[],seen=new Set<T.Object3D>();for(const h of ray.intersectObjects(candidates,true)){let o:T.Object3D|null=h.object;while(o&&o.userData.id===undefined&&o.userData.entry===undefined)o=o.parent;if(o?.userData.category==='water'){const w=latest.current.level?.waters?.find(w=>w.id===o!.userData.id),x=Math.round(h.point.x),y=Math.round(h.point.y);waterCover.update(latest.current.level?.terrain);const i=w?waterIndex(w,x,y):-1;if(!w||i<0||!waterWet(w.cells[i])||waterCover.covers(x,y,w.z))continue;}if(o?.visible&&(eligible?eligible.has(objectKey(o)):o.userData.selectable)&&!seen.has(o)){seen.add(o);found.push(o);}}if(found.length>1&&found.some(group=>group.userData.logicMarker)){
   const center=new T.Vector3();
   const markerDistance=(group:T.Object3D)=>{
    const marker=group.getObjectByName('logic-marker');
    if(!marker)return Infinity;
    marker.getWorldPosition(center).project(camera);
    return ((center.x-pointer.x)*camera.aspect)**2+(center.y-pointer.y)**2;
   };
   found.sort((a,b)=>markerDistance(a)-markerDistance(b));
  }if(sample)perf.end(sample,'select.pick',{count:candidates.length});return found;}
  function hit(e:{clientX:number;clientY:number}){return hitCandidates(e)[0]??null;}
  let alignFace=false,previousView:CameraMemory|null=null;
  function viewAlign(axis?:number,sign=1){if(latest.current.cameraEditing&&!latest.current.coordinatePicking||nativePreview){setMessage('请先退出游戏镜头编辑／原生预览');return;}cancel();previousView=memory();const offset=camera.position.clone().sub(controls.target),index=axis??[0,1,2].sort((a,b)=>Math.abs(offset.getComponent(b))-Math.abs(offset.getComponent(a)))[0],direction=axisDirection(index,axis===undefined?offset.getComponent(index):sign);const distance=Math.max(.3,offset.length());camera.setProjection(true,distance);camera.up.copy(stableUp(direction));camera.position.copy(controls.target).addScaledVector(direction,distance);controls.update();remember();draw();}
  function viewRotate(axis:number,degrees:number){if(latest.current.cameraEditing||nativePreview||!Number.isFinite(degrees))return;cancel();previousView=memory();const q=new T.Quaternion().setFromAxisAngle(axisDirection(axis,1),degrees*Math.PI/180),offset=camera.position.clone().sub(controls.target).applyQuaternion(q);camera.up.applyQuaternion(q);camera.position.copy(controls.target).add(offset);controls.update();remember();draw();}
  function projection(){if(latest.current.cameraEditing&&!latest.current.coordinatePicking||nativePreview)return;previousView=memory();camera.setProjection(!camera.orthographic,camera.position.distanceTo(controls.target));controls.update();remember();draw();}
  const memory=():CameraMemory=>({orthographic:camera.orthographic,span:camera.span,zoom:camera.zoom,position:camera.position.toArray(),target:controls.target.toArray(),fov:camera.fov,up:camera.up.toArray(),near:camera.near,far:camera.far});
  let rememberTimer:ReturnType<typeof setTimeout>|undefined;
  function remember(){if(nativePreview||latest.current.cameraEditing||!latest.current.level)return;const key=cameraOwnerKey,value=memory();cameraMemory.set(key,value);clearTimeout(rememberTimer);rememberTimer=setTimeout(()=>writePref('camera:'+key,value),250);}
  function loadMemory(value:CameraMemory){camera.setProjection(!!value.orthographic,new T.Vector3(...value.position).distanceTo(new T.Vector3(...value.target)));camera.span=value.span??camera.span;camera.zoom=value.zoom??1;camera.up.fromArray(value.up??[0,0,1]);camera.near=value.near??.05;camera.far=value.far??20000;camera.position.fromArray(value.position);controls.target.fromArray(value.target);camera.fov=value.fov??45;camera.updateProjectionMatrix();controls.update();draw();}
  function restoreFree(){if(!nativePreview)return;nativePreview=false;previewTarget=null;renderer.clippingPlanes=[];if(freeCamera)loadMemory(freeCamera);freeCamera=null;setNavigation('all');}
  function fitBox(box:T.Box3){if(box.isEmpty())return;nativePreview=false;previewTarget=null;freeCamera=null;renderer.clippingPlanes=[];camera.up.set(0,0,1);camera.fov=45;const center=box.getCenter(new T.Vector3()),direction=camera.position.clone().sub(controls.target).normalize();if(direction.lengthSq()<.1)direction.set(.45,-1,1).normalize();const side=new T.Vector3().crossVectors(new T.Vector3(0,0,1),direction).normalize(),up=new T.Vector3().crossVectors(direction,side).normalize(),tan=Math.tan(camera.fov*Math.PI/360);let distance=3;
   for(const x of[box.min.x,box.max.x])for(const y of[box.min.y,box.max.y])for(const z of[box.min.z,box.max.z]){const v=new T.Vector3(x,y,z).sub(center);distance=Math.max(distance,Math.abs(v.dot(side))/(tan*camera.aspect)*1.2+v.dot(direction),Math.abs(v.dot(up))/tan*1.2+v.dot(direction));}controls.target.copy(center);camera.position.copy(center).addScaledVector(direction,distance+1);camera.near=Math.max(.02,distance/20000);camera.far=Math.max(1000,distance*30);camera.updateProjectionMatrix();controls.update();remember();draw();}
  function fit(selected=true){const b=new T.Box3(),p=latest.current;if(selected&&p.cameraRegionsEditing&&p.cameraRegionId){const g=regions.children.find(g=>g.userData.cameraRegion===p.cameraRegionId);if(g){fitBox(new T.Box3().setFromObject(g));return;}}if(selected&&p.selectedEntry&&p.world){const entry=p.world.map.entries.find(e=>e.id===p.selectedEntry);if(entry)b.setFromCenterAndSize(new T.Vector3(entry.x,entry.y,(entry.z??0)+.5),new T.Vector3(3,3,1));}else if(selected&&p.selection.length){for(const id of p.selection){const g=groups.get(id);if(g){const box=new T.Box3().setFromObject(g);if(box.isEmpty())b.expandByPoint(g.position);else b.union(box);}}}else{for(const e of p.level?.entities??[])if(e.position&&gameplayObject(e)&&visibility(e,p.display,p.layer)==='visible'){const g=groups.get(e.id);if(g)b.union(new T.Box3().setFromObject(g));else b.expandByPoint(new T.Vector3(...e.position));}for(const c of p.level?.terrain??[])if(p.display.categories.terrain.visible&&heightVisibility(c.z,p.display,p.layer)==='visible'){b.expandByPoint(new T.Vector3(c.x-.5,c.y-.5,c.z-.5));b.expandByPoint(new T.Vector3(c.x+.5,c.y+.5,c.z));}for(const w of p.level?.waters??[])if(p.display.categories.water.visible&&heightVisibility(w.gridZ??w.z,p.display,p.layer)==='visible'){b.expandByPoint(new T.Vector3(w.x-.5,w.y-.5,w.z));b.expandByPoint(new T.Vector3(w.x+w.width-.5,w.y+w.height-.5,w.z));}}if(b.isEmpty())b.setFromPoints([new T.Vector3(-.5,-.5,0),new T.Vector3(15.5,15.5,1)]);b.expandByScalar(.5);fitBox(b);setNavigation('all');}
  let rangeTimer:ReturnType<typeof setTimeout>|undefined;function streamRange(){if(rangeTimer)return;rangeTimer=setTimeout(()=>{rangeTimer=undefined;const p=latest.current;if(!p.nativeWorld||drag||gizmoStart)return;const d=p.display,layer=d.follow?p.layer:d.min;
   const lo=d.mode==='all'?-5000:d.mode==='current'?layer-.5:Math.min(d.min,d.max)-.5;
   const hi=d.mode==='all'?5000:d.mode==='current'?layer+.5:Math.max(d.min,d.max)+.5;
   camera.updateMatrixWorld();
   const visible=viewportXY(camera,controls.target,[T.MathUtils.clamp(controls.target.z,lo,hi),T.MathUtils.clamp(p.layer,lo,hi)]);
   const min:Vec3=[Math.floor(visible.min.x/8)*8-16,Math.floor(visible.min.y/8)*8-16,lo];
   const max:Vec3=[Math.ceil(visible.max.x/8)*8+16,Math.ceil(visible.max.y/8)*8+16,hi];p.onRange?.({min,max,overview:false,includeBackground:p.display.categories.background.visible||!p.design&&p.display.categories.terrainArt?.visible||p.display.categories.effects?.visible||p.display.categories.helpers.visible});},180);}
  controls.addEventListener('change',()=>{if(nativePreview&&!lensView){nativePreview=false;previewTarget=null;freeCamera=null;setNavigation('all');}middle?.click.cancel();streamRange();remember();setAdoptionIssue(adoptReason());motionDraw();});
  const snapshot=(ids:number[]):Snapshot=>new Map(ids.flatMap(id=>{const g=groups.get(id);return g?.visible&&g.userData.selectable?[[id,{p:g.position.clone(),q:g.quaternion.clone(),s:g.scale.clone()}]as const]:[];}));
  function restore(items:Snapshot){for(const[id,b]of items){const g=groups.get(id);if(g){g.position.copy(b.p);g.quaternion.copy(b.q);g.scale.copy(b.s);}}}
  function roundOffset(offset:T.Vector3,step:number){
   return offset.set(...offset.toArray().map(value=>Math.sign(value)*Math.round(Math.abs(value)/step)*step)as Vec3);
  }
  function ops(items:Snapshot):EditOp[]{
   const changes:EditOp[]=[];
   for(const [id,initial] of items){
    const g=groups.get(id);
    if(!g)continue;
    const op:Extract<EditOp,{kind:'transform'}>={kind:'transform',id};
    if(!g.position.equals(initial.p))op.position=g.position.toArray()as Vec3;
    if(!g.quaternion.equals(initial.q))op.rotation=g.quaternion.toArray()as [number,number,number,number];
    if(!g.scale.equals(initial.s)){
     g.scale.toArray().forEach((value,axis)=>{if(Math.abs(value)<.1)g.scale.setComponent(axis,value<0?-.1:.1);});
     if(!g.scale.equals(initial.s))op.scale=g.scale.toArray()as Vec3;
    }
    if(op.position||op.rotation||op.scale)changes.push(op);
   }
   return changes;
  }
  let regionGizmo:{id:number;p:T.Vector3;s:T.Vector3}|null=null;
  let gizmoStart:Snapshot|null=null,gizmoMatrix=new T.Matrix4(),gizmoStep=0;
  const gizmoOrigin=new T.Vector3(),gizmoOffset=new T.Vector3();
  transform.addEventListener('mouseDown',()=>{const p=latest.current;if(p.cameraRegionsEditing){const g=regions.children.find(g=>g.userData.cameraRegion===p.cameraRegionId);if(g)regionGizmo={id:p.cameraRegionId,p:g.position.clone(),s:g.scale.clone()};controls.enabled=false;return;}gizmoStart=snapshot(p.selection);const entities=shownEntities();const decoration=p.selection.every(id=>['Inanimate','Decal'].includes(entities.get(id)?.type??''));gizmoStep=decoration?(settings.current.snap?stepSize():0):1;if(transform.object)gizmoOrigin.copy(transform.object.position);pivot.updateMatrix();gizmoMatrix.copy(pivot.matrix);controls.enabled=false;});
  transform.addEventListener('objectChange',()=>{
   if(gizmoStart&&transform.object){
    if(transform.mode==='translate'){
     gizmoOffset.copy(transform.object.position).sub(gizmoOrigin);
     if(gizmoStep)roundOffset(gizmoOffset,gizmoStep);
     transform.object.position.copy(gizmoOrigin).add(gizmoOffset);
     if(transform.object===pivot)for(const [id,initial] of gizmoStart)groups.get(id)?.position.copy(initial.p).add(gizmoOffset);
    }else if(transform.object===pivot){
     pivot.updateMatrix();const delta=pivot.matrix.clone().multiply(gizmoMatrix.clone().invert());
     for(const [id,initial] of gizmoStart){
      const g=groups.get(id);
      if(g)new T.Matrix4().compose(initial.p,initial.q,initial.s).premultiply(delta).decompose(g.position,g.quaternion,g.scale);
     }
    }
   }
   draw();
  });
  transform.addEventListener('mouseUp',()=>{if(regionGizmo){const start=regionGizmo;regionGizmo=null;const g=regions.children.find(g=>g.userData.cameraRegion===start.id);controls.enabled=true;if(g){if(lastPointer&&!inside(lastPointer)){g.position.copy(start.p);g.scale.copy(start.s);}else if(!g.position.equals(start.p)||!g.scale.equals(start.s)){const values:Record<string,number>={};['x','y','z'].forEach((a,i)=>{values['position.'+a]=g.position.getComponent(i);values['props.box_extents.'+a]=Math.max(.05,Math.abs(g.scale.getComponent(i))/2);});latest.current.onCameraRegionPatch(start.id,values);}}draw();return;}if(!gizmoStart)return;const start=gizmoStart;gizmoStart=null;controls.enabled=true;if(lastPointer&&!inside(lastPointer)||!commitDrag(ops(start))){restore(start);if(transform.object===pivot)gizmoMatrix.decompose(pivot.position,pivot.quaternion,pivot.scale);}draw();});
  function clearCopies(){copyRoot.traverse(o=>{const mesh=o as T.Mesh;if(mesh.material)for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material])if(mat.userData.copyPreview)mat.dispose();});copyRoot.clear();}
  const extrudeArrow=new T.ArrowHelper(new T.Vector3(0,0,1),new T.Vector3(),2,0xe9bd73,.5,.25);extrudeArrow.visible=false;scene.add(extrudeArrow);let selectedFace:{face:Vec3[];normal:Vec3}|null=null;
  function selectFace(face:Vec3[],normal:Vec3){selectedFace={face,normal};setFaceCount(face.length);setFaceDepth(0);showRectangle(face,true);const center=new T.Vector3();for(const p of face)center.add(new T.Vector3(...p));center.divideScalar(face.length).add(new T.Vector3(0,0,.5));extrudeArrow.position.copy(center);extrudeArrow.setDirection(new T.Vector3(...normal));extrudeArrow.visible=true;setMessage('拖动法线箭头，或输入正负层数 · Esc 取消');draw();}
  function previewDepth(depth:number){if(!selectedFace)return;try{const result=extrudeFace(voxelIndex(),selectedFace.face,selectedFace.normal,depth);showRectangle(result.positions,true,!result.solid);ghostValid=true;setMessage((result.solid?'添加':'削减')+' '+Math.abs(depth)+' 层 · '+result.positions.length+' 格');}catch(error){ghostValid=false;rectangleRoot.visible=false;setMessage(String(error));}draw();}
  function commitDepth(depth:number){if(!selectedFace)return;try{const result=extrudeFace(voxelIndex(),selectedFace.face,selectedFace.normal,depth);if(result.positions.length)latest.current.onTerrainEdit(result.positions,result.solid);selectedFace=null;setFaceCount(0);setFaceDepth(0);extrudeArrow.visible=false;rectangleRoot.visible=false;draw();}catch(error){setMessage(String(error));}}
  let nudge:HeldNudge|null=null,nudgeItems:Snapshot=new Map(),nudgeTimer:ReturnType<typeof setTimeout>|undefined;
  function renderNudge(){if(!nudge)return;for(const[id,b]of nudgeItems)groups.get(id)?.position.copy(b.p).add(new T.Vector3(...nudge.offset));draw();}
  function repeatNudge(){if(!nudge)return;nudge.step();renderNudge();nudgeTimer=setTimeout(repeatNudge,80);}
  function startNudge(id:string,e:KeyboardEvent){const p=latest.current;if(p.placing||p.picking||p.cameraEditing||p.cameraRegionsEditing||drag||gizmoStart||selectedFace)return true;if(!p.selection.length||p.selection.some(id=>!groups.get(id)?.visible||!groups.get(id)?.userData.selectable)){setMessage('先选择可编辑物件');return true;}if(!nudge){nudge=new HeldNudge();nudgeItems=snapshot(p.selection);nudgeTimer=setTimeout(repeatNudge,300);}nudge.press(e.code||id,id);renderNudge();if(!e.code)finishNudge(true);return true;}
  function finishNudge(commit:boolean){if(!nudge)return;clearTimeout(nudgeTimer);const changed=nudge.changed;nudge=null;if(!commit||!changed||!commitDrag(ops(nudgeItems)))restore(nudgeItems);nudgeItems=new Map();draw();}
  function keyUp(e:KeyboardEvent){if(nudge?.keys.has(e.code)&&nudge.release(e.code))finishNudge(true);}
  const pickPreview=new T.Group(),associationMarkers=new T.Group();scene.add(pickPreview,associationMarkers);let hoverTarget:string|undefined,associationPress:{pointer:number;x:number;y:number;moved:boolean}|undefined,lastAssociationClick=-Infinity;
  function highlightCandidate(id?:number|string){disposeHelper(pickPreview);if(id!==undefined){const g=typeof id==='string'&&id.startsWith('entry:')?entryRoot.children.find(o=>o.userData.entry===id.slice(6)):groups.get(typeof id==='string'?Number(id.slice(7)):id);if(g)pickPreview.add(new T.BoxHelper(g,0x8edaca));}draw();}
  function clearAssociationMarkers(){
    for(const o of associationMarkers.children)(o as T.InstancedMesh).dispose();
    disposeHelper(associationMarkers);
  }
  function markAssociationCandidates(eligible?:ReadonlySet<string>){
    clearAssociationMarkers();
    if(!eligible?.size){draw();return;}
    const candidates=[...root.children,...entryRoot.children].filter(g=>g.visible&&eligible.has(objectKey(g)));
    if(!candidates.length){draw();return;}
    const geometry=new T.OctahedronGeometry(.12),material=new T.MeshBasicMaterial({color:0x8edaca,depthWrite:false});
    const markers=new T.InstancedMesh(geometry,material,candidates.length),translation=new T.Matrix4();
    candidates.forEach((g,i)=>markers.setMatrixAt(i,translation.makeTranslation(g.position.x,g.position.y,g.position.z+.7)));
    markers.instanceMatrix.needsUpdate=true;associationMarkers.add(markers);draw();
  }
  function cancel(){passiveHover.cancel();rulerPress=null;setTerrainMeasure(null);wheelAnchor=undefined;associationPress=undefined;hoverTarget=undefined;dragFrame=undefined;dragInputCount=0;mergedDraws=0;alignFace=false;cancelWaterGesture();finishNudge(false);selectedFace=null;setFaceCount(0);setFaceDepth(0);setOverlap(null);extrudeArrow.visible=false;disposeHelper(pickPreview);clearAssociationMarkers();drag?.terrain?.cancel();if(regionGizmo){const g=regions.children.find(g=>g.userData.cameraRegion===regionGizmo!.id);if(g){g.position.copy(regionGizmo.p);g.scale.copy(regionGizmo.s);}regionGizmo=null;}if(drag?.region){const r=drag.region;regions.children.find(g=>g.userData.cameraRegion===r.id)?.position.fromArray(r.position);}rectangleRoot.visible=false;setObjectMenu(null);clearCopies();regionFrame.visible=false;placementOrigin=null;setAxisLock(null);if(drag){restore(drag.items);drag=null;}if(gizmoStart){restore(gizmoStart);gizmoStart=null;transform.reset();}right=null;middle=null;cameraLeft=false;ghostModel.visible=true;for(const child of [...ghost.children])if(child!==ghostModel)ghost.remove(child);controls.enabled=true;setMarquee(null);latest.current.onStrokeEnd?.(true);ghost.visible=false;disposeHelper(footprint);draw();}
  function sampleAt(e:{clientX:number;clientY:number}){const p=latest.current;if(p.picking||p.cameraRegionsEditing||p.cameraEditing)return;const object=hit(e);if(object?.userData.id!==undefined&&object.userData.category!=='terrain'){p.onSample(object.userData.id);return;}cast(e);const h=voxelIndex().hit(ray.ray);if(h)p.onSampleTerrain?.(h.cell,h.normal);else setMessage('此处没有可取样的物件或地形');}
  function useTool(tool:EditorTool){if(latest.current.cameraRegionsEditing&&tool==='rotate'){setMessage('原生区域使用轴对齐范围，请使用移动或缩放');return;}if(['rotate','scale'].includes(tool)&&latest.current.selection.some(id=>['Wall_Set','Ocean_Map'].includes(latest.current.level?.entities.find(e=>e.id===id)?.type??''))){setMessage('原生体素、水格保持轴对齐；请使用地形工具编辑范围');return;}cancel();latest.current.onCancel();latest.current.onTool(tool);if(transformModes.includes(tool)&&!latest.current.selection.length)setMessage('先选择物件，再拖动对应的操纵柄');}
  function paint(e:PointerEvent,first:boolean){if(!inside(e))return;if((!latest.current.world||latest.current.world.version===4)&&terrainTools.includes(latest.current.tool)){const at=terrainAnchor(e);if(!at||!drag)return;const key=at.toArray().join(',');if(drag.last===key)return;drag.last=key;const plane=drag.plane??'XY',cells=drag.paintCells??new Map<string,Vec3>();drag.paintCells=cells;for(const cell of faceBrush(voxelIndex(),at.toArray()as Vec3,plane,latest.current.brush,latest.current.tool==='erase'))cells.set(cell.join(','),cell);if(cells.size>4096){ghostValid=false;rectangleRoot.visible=false;setMessage('一笔最多编辑 4096 格；请取消后缩小笔画');draw();return;}drag.positions=[...cells.values()];ghostValid=true;ghost.visible=false;footprint.visible=false;showRectangle(drag.positions,true,latest.current.tool==='erase');setMessage(`${plane} 笔刷 · ${cells.size} 格 · 松手一步提交`);draw();return;}const p=point(e);if(!p)return;const x=Math.round(p.x),y=Math.round(p.y),w=latest.current.world;if(w&&!worldContains(w.map,x,y))return;const key=`${x},${y},${p.z}`;if(drag?.last===key&&!first)return;if(drag)drag.last=key;latest.current.onCell?.(x,y,first,p.z);}
  function placeholder(){const mesh=new T.Mesh(new T.BoxGeometry(.9,.9,.9),new T.MeshBasicMaterial({color:0xe2bd78,transparent:true,opacity:latest.current.placementPreferences.opacity,depthWrite:false}));mesh.userData.ownedGeometry=true;mesh.userData.ownedMaterial=true;return mesh;}
  function clearGhostModel(){disposeGhostResources(ghostModel);ghostModel.clear();}
  function footprintAt(at:T.Vector3,valid:boolean,w=1,h=1){let arrow=footprint.children.find(o=>o.userData.direction)as T.ArrowHelper;if(!arrow){arrow=new T.ArrowHelper(new T.Vector3(1,0,0),new T.Vector3(),1.25,0xf1cd89,.25,.12);arrow.userData.direction=true;footprint.add(arrow);}const e=ghostView?.entities.find(e=>e.type==='Gate'||e.type==='Promesst_Light'),angle=((latest.current.placing?.yaw??0)+(e?.yaw??0))*Math.PI/180;arrow.visible=Boolean(latest.current.placing);arrow.position.copy(at).add(new T.Vector3(0,0,.12));arrow.setDirection(e?.type==='Promesst_Light'?new T.Vector3(...beamDirection(beamEntityMount(e),angle*180/Math.PI).vector):e?new T.Vector3(...gateDirection(nativeQuaternion(latest.current.placing?.yaw??0,e.rotation),Boolean(e.nativeProperties?.find(p=>p.field.name==='sideways')?.value),Boolean(e.nativeProperties?.find(p=>p.field.name==='negate_direction')?.value))):new T.Vector3(Math.cos(angle),Math.sin(angle),0));let line=footprint.children.find(o=>o.userData.footbox)as T.LineSegments;if(!line){line=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1,1,1)),new T.LineBasicMaterial({depthTest:false,transparent:true,opacity:.9}));line.userData.footbox=true;line.renderOrder=120;footprint.add(line);}line.scale.set(w,h,.035);line.position.copy(at).add(new T.Vector3(0,0,.035));(line.material as T.LineBasicMaterial).color.set(valid?0xf1cd89:0xf09b82);}
  let hoverBrushSignature='',hoverBrushIndex:VoxelIndex|undefined,hoverWorldTiles:unknown;
  function updateGhost(e:{clientX:number;clientY:number;shiftKey?:boolean}){
    if(!perf.active||!latest.current.placing&&!terrainTools.includes(latest.current.tool))return moveGhost(e);
    const sample=perf.begin(),category=latest.current.placing?'object':'terrain';
    try{return moveGhost(e);}finally{perf.end(sample,'place.preview',{category});}
  }
  let objectGhostFrame:{placing:Placement;level:Props['level'];view:LevelView|null;ready:boolean;valid:boolean}|undefined;
  function moveGhost(e:{clientX:number;clientY:number;shiftKey?:boolean}){lastPointer=e;if(latest.current.ruler)return;if(!inside(e)||latest.current.terrainPreferences.mode!=='fixed'||!terrainTools.includes(latest.current.tool)||latest.current.placing)setTerrainMeasure(null);if(latest.current.tool==='water'){ghost.visible=false;footprint.visible=false;rectangleRoot.visible=false;if(!waterGesture)waterHover(e);return;}if(!inside(e)){const repaint=ghost.visible||footprint.visible||!drag&&rectangleRoot.visible||Boolean(latest.current.placing?.bundle?.transfer&&regionFrame.visible);ghost.visible=false;footprint.visible=false;if(!drag)rectangleRoot.visible=false;if(latest.current.placing?.bundle?.transfer)regionFrame.visible=false;if(repaint)draw();return;}const p=latest.current;if(p.tool==='extrude'&&selectedFace)return;if(!p.placing&&!terrainTools.includes(p.tool)&&!['entry','spawn'].includes(p.tool)){const repaint=ghost.visible||footprint.visible||!drag&&rectangleRoot.visible;if(!drag)rectangleRoot.visible=false;ghost.visible=false;footprint.visible=false;const at=point(e);if(at)p.onHover?.(at.toArray()as Vec3);if(repaint)draw();return;}const voxelTool=(!p.world||p.world.version===4)&&terrainTools.includes(p.tool),at=voxelTool?terrainAnchor(e as PointerEvent):point(e);ghostValid=Boolean(at);const display=at??planePoint(e,p.layer);if(!display){ghost.visible=false;return;}const outside=Boolean(p.world&&!worldContains(p.world.map,display.x,display.y));const invalid=!at||outside&&!p.placing?.bundle?.transfer||Math.abs(display.x)>10000||Math.abs(display.y)>10000;ghostValid=!invalid;
   if(p.placing&&!p.placing.bundle?.transfer){
     const previous=objectGhostFrame;
     if(ghost.visible&&footprint.visible&&ghost.position.equals(display)&&previous?.placing===p.placing&&previous.level===p.level&&previous.view===ghostView&&previous.ready===ghostReady&&previous.valid===ghostValid)return;
     objectGhostFrame={placing:p.placing,level:p.level,view:ghostView,ready:ghostReady,valid:ghostValid};
   }else objectGhostFrame=undefined;
   footprint.visible=true;ghost.position.copy(display);ghost.rotation.z=(p.placing?.yaw??0)*Math.PI/180;if(p.placing?.bundle?.transfer){const corners=regionCorners(p.placing.bundle.transfer.size,display.toArray() as Vec3,p.placing.yaw);const min=[0,1,2].map(i=>Math.min(...corners.map(c=>c[i]))) as Vec3,max=[0,1,2].map(i=>Math.max(...corners.map(c=>c[i]))) as Vec3;const occupied=new Set(p.regionEntryPoints?.map(pos=>cellKey(pos.map(Math.round) as Vec3)));
    const overlap=(p.world||p.nativeWorld)&&p.placing.bundle.transfer.entries.some(entry=>occupied.has(cellKey(regionPoint(entry.position,display.toArray() as Vec3,p.placing!.yaw).map(Math.round) as Vec3)));
    showRegion(min,max,Boolean(overlap||p.world&&corners.some(([x,y])=>!worldContains(p.world!.map,x,y))));}ghost.visible=(Boolean(p.placing)||terrainTools.includes(p.tool)||p.tool==='entry'||p.tool==='spawn')&&!(voxelTool&&p.tool==='erase'&&!voxelIndex().has(display.toArray()as Vec3));const decoration=p.placing&&ghostView?.entities.some(e=>['Inanimate','Decal','Ocean_Map','Wall_Set'].includes(e.type)),modelBounds=decoration?new T.Box3().setFromObject(ghostModel):null,extent=modelBounds?.getSize(new T.Vector3()),footCenter=modelBounds?.getCenter(new T.Vector3())??display.clone();footCenter.z=display.z;footprintAt(footCenter,!invalid,extent?Math.max(1,Math.ceil(extent.x-.001)):p.placing||voxelTool?1:p.brush,extent?Math.max(1,Math.ceil(extent.y-.001)):p.placing||voxelTool?1:p.brush);if(p.placing){const q=new T.Quaternion(...(ghostView?.entities[0]?.rotation??[0,0,0,1])),direction=new T.Vector3(1,0,0).applyQuaternion(q).applyAxisAngle(new T.Vector3(0,0,1),p.placing.yaw*Math.PI/180);direction.z=0;if(direction.lengthSq()>.01){let arrow=footprint.children.find(o=>o.userData.directionArrow)as T.ArrowHelper;if(!arrow){arrow=new T.ArrowHelper();arrow.userData.directionArrow=true;arrow.traverse(o=>o.renderOrder=120);footprint.add(arrow);}arrow.setDirection(direction.normalize());arrow.position.copy(display).add(new T.Vector3(0,0,.09));arrow.setLength(.7,.18,.12);arrow.setColor(invalid?0xef947c:0xf1cd89);}}ghostModel.traverse(o=>{const mesh=o as T.Mesh;if(!mesh.material)return;for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material]){const m=mat as T.MeshBasicMaterial;if(!m.color)continue;m.userData.originalColor??=m.color.clone();m.color.copy(m.userData.originalColor);if(invalid)m.color.set(0xef947b);}});
   if(!p.placing&&terrainTools.includes(p.tool)&&!settings.current.terrainBrush){
    const legacy=p.world&&p.world.version!==4,prefs=p.terrainPreferences,fixed=prefs.mode==='fixed';
    if(voxelTool||legacy&&fixed){
     ghost.visible=false;footprint.visible=false;
     const index=voxelIndex(),plane=legacy?'XY':terrainWorkplane(),normal=terrainNormal(plane).toArray(),erase=p.tool==='erase';
     const key=JSON.stringify([at?.toArray(),plane,prefs,p.tool,p.terrainPlacement,p.terrainPalette]);
     const changed=key!==hoverBrushSignature||index!==hoverBrushIndex||hoverWorldTiles!==p.world?.map.tiles;
     if(changed||!!at&&!rectangleRoot.visible){
      hoverBrushSignature=key;hoverBrushIndex=index;hoverWorldTiles=p.world?.map.tiles;
      if(!at){rectangleRoot.visible=false;setTerrainMeasure(null);setMessage('视线与工作面平行，请转动视角后放置');}
      else{
       const start=at.toArray(),end=fixed?fixedTerrainEnd(start,plane,prefs):start;
       const spec={start,end,plane,normal,thickness:legacy?p.tool==='wall'||erase?2:1:prefs.thickness,erase};
       const size=terrainRectSize(spec);
       try{
        const cells=legacy?rectangleCells(start,end,[1,1]):terrainRectCells(spec,q=>index.has(q));
        const issue=rectangleIssue(cells,erase);if(issue)throw Error(issue);
        const preview=legacy?worldPreviewCells(cells):cells;
        showRectangle(preview,true,erase);
        if(fixed)setTerrainMeasure({size,count:preview.length});
        setMessage(fixed?'点击放置':'拖动框选');
       }catch(error){
        ghostValid=false;rectangleRoot.visible=false;
        const issue=error instanceof Error?error.message:String(error);
        if(fixed)setTerrainMeasure({size,issue});setMessage(issue);
       }
      }
     }
     draw();return;
    }
   }
   if(!p.placing&&voxelTool&&settings.current.terrainBrush){ghost.visible=false;footprint.visible=false;const index=voxelIndex(),plane=terrainWorkplane(),key=JSON.stringify([at?.toArray(),plane,p.brush,p.tool,p.terrainPlacement,p.terrainPalette]);if(key!==hoverBrushSignature||index!==hoverBrushIndex||!rectangleRoot.visible){const positions=at?faceBrush(index,at.toArray()as Vec3,plane,p.brush,p.tool==='erase'):[];showRectangle(positions,true,p.tool==='erase');hoverBrushSignature=key;hoverBrushIndex=index;}draw();return;}
   if(!p.placing&&!p.entryPreviewKey){let cube=ghostModel.children[0]as T.Mesh;if(!cube||!cube.userData.brush){clearGhostModel();cube=placeholder();cube.userData.brush=true;ghostModel.add(cube);}cube.scale.set(voxelTool?1:p.brush,voxelTool?1:p.brush,p.tool==='entry'||p.tool==='spawn'?.08:1);cube.position.z=voxelTool?.5:p.tool==='wall'?.5:p.tool==='floor'||p.tool==='erase'?-.5:.02;(cube.material as T.MeshBasicMaterial).color.set(p.tool==='erase'?0xeb9a7b:0xe2bd78);}p.onHover?.(display.toArray()as Vec3);setMessage((p.placing?'X '+display.x.toFixed(1)+' · Y '+display.y.toFixed(1)+' · Z '+display.z.toFixed(1)+' · '+p.placing.yaw+'° · ':'')+(invalid?(p.heightMode==='surface'&&!at?'鼠标下没有可用落面；可切换到锁定高度':'超出可放置范围'):p.placing?ghostReady?'左键放置 · R 旋转 · 右键单击取消':'正在读取模型，显示占位范围…':terrainTools.includes(p.tool)?settings.current.rectangle?'拖出矩形，松手提交':'拖动绘制，松手提交':'')+(p.placing&&at&&p.level?.entities.some(e=>e.position&&e.editable&&e.type!=='Group'&&Math.abs(e.position[0]-at.x)<.45&&Math.abs(e.position[1]-at.y)<.45&&Math.abs(e.position[2]-at.z)<.45)?' · 此格已有物件，允许合法叠放':''));motionDraw();}
  const rectangleRoot=new T.Group();scene.add(rectangleRoot);let rectangleSignature='';let voxelSource:LevelView['terrain'],voxelDisplay:SceneDisplay|undefined,voxelLayer=NaN,voxels=new VoxelIndex([]),previousPlane:WorkPlane='XY';
  function voxelIndex(){const p=latest.current;if(voxelSource!==p.level?.terrain||voxelDisplay!==p.display||voxelLayer!==p.layer){voxelSource=p.level?.terrain;voxelDisplay=p.display;voxelLayer=p.layer;voxels=new VoxelIndex(p.display.categories.terrain.visible&&!p.display.categories.terrain.locked?(voxelSource??[]).filter(c=>heightVisibility(c.z,p.display,p.layer)==='visible'):[]);}return voxels;}
  function clearRectangle(){for(const o of rectangleRoot.children){const m=o as T.InstancedMesh;m.dispose();if(m.userData.ownedGeometry)m.geometry.dispose();if(m.userData.ownedMaterial)(m.material as T.Material).dispose();}rectangleRoot.clear();rectangleSignature='';rectangleRoot.visible=false;}
  function showRectangle(positions:Vec3[],voxel:boolean,erase=latest.current.tool==='erase'){
    const p=latest.current;
    const waterTile=p.tool==='waterTile';
    const placingTerrain=p.tool==='floor'||p.tool==='wall';
    const floor=placingTerrain?(p.tool==='floor'?p.terrainPlacement?.floor:undefined)??p.terrainPalette?.floor:undefined;
    const wall=placingTerrain?(p.tool==='wall'?p.terrainPlacement?.wall:undefined)??p.terrainPalette?.wall:undefined;
    const key=waterTile?'waterTile':voxel?`voxel:${p.tool}:${erase}:${floor??''}:${wall??''}`:'model:'+ghostRequest;
    if(key!==rectangleSignature){
      clearRectangle();
      rectangleSignature=key;
      if(voxel){
        const geometry=new T.BoxGeometry(.98,.98,waterTile?.055:.98);
        const neutral=new T.Color(waterTile?0x60bdd2:erase?0xef806c:0xe2bd78);
        const top=!erase&&floor?new T.Color(floor):neutral;
        const sides=!erase&&wall?new T.Color(wall):neutral;
        const normals=geometry.getAttribute('normal'),colors=[];
        for(let i=0;i<normals.count;i++){
          const z=normals.getZ(i);
          colors.push(...(z>0?top:z===0?sides:neutral).toArray());
        }
        geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        const material=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:p.placementPreferences.opacity,depthWrite:false});
        const mesh=new T.InstancedMesh(geometry,material,4096);
        mesh.userData.ownedGeometry=true;
        mesh.userData.ownedMaterial=true;
        rectangleRoot.add(mesh);
      }else{
        ghostModel.updateMatrixWorld(true);
        const inverse=new T.Matrix4().copy(ghost.matrixWorld).invert();
        ghostModel.traverse(o=>{
          const m=o as T.Mesh;
          if(!m.isMesh)return;
          const mesh=new T.InstancedMesh(m.geometry,m.material,4096);
          mesh.userData.localMatrix=new T.Matrix4().multiplyMatrices(inverse,m.matrixWorld);
          rectangleRoot.add(mesh);
        });
      }
    }
    const yaw=new T.Matrix4().makeRotationZ((p.placing?.yaw??0)*Math.PI/180);
    for(const o of rectangleRoot.children){
      const m=o as T.InstancedMesh;
      m.count=positions.length;
      for(const material of Array.isArray(m.material)?m.material:[m.material])if(material.transparent)setPreviewOpacity(material,p.placementPreferences.opacity);
      const matrix=new T.Matrix4();
      positions.forEach((at,i)=>{
        matrix.makeTranslation(at[0],at[1],at[2]+(waterTile?.03:voxel?.5:0));
        if(!voxel)matrix.multiply(yaw).multiply(m.userData.localMatrix);
        m.setMatrixAt(i,matrix);
      });
      m.instanceMatrix.needsUpdate=true;
      m.computeBoundingSphere();
    }
    rectangleRoot.visible=positions.length>0;
  }
  function worldPreviewCells(positions:Vec3[],erase=latest.current.tool==='erase'){const p=latest.current,w=p.world;if(!w)return positions;return positions.flatMap(([x,y])=>{const value=erase?w.map.tiles[y*w.map.width+x]:p.tool==='wall'?2:1;return value===2?[[x,y,-1],[x,y,0]]as Vec3[]:value===1?[[x,y,-1]]as Vec3[]:[];});}
  let currentTerrainFrame:TerrainFaceFrame|null=null;
  function terrainAnchor(e:{clientX:number;clientY:number},erase=latest.current.tool==='erase'){const p=latest.current;cast(e);currentTerrainFrame=terrainSurfaceFrame(voxelIndex(),ray.ray,settings.current.planeChoice,erase);if(p.heightMode==='surface')return currentTerrainFrame?new T.Vector3(...currentTerrainFrame.start):null;
   const hit=voxelIndex().hit(ray.ray),plane:WorkPlane=p.world&&p.world.version!==4?'XY':settings.current.planeChoice==='auto'?hit?(hit.normal[2]?'XY':hit.normal[1]?'XZ':'YZ'):'XY':settings.current.planeChoice,normal=planeNormal(plane);if(hit&&plane===(hit.normal[2]?'XY':hit.normal[1]?'XZ':'YZ'))normal.fromArray(hit.normal);else if(normal.dot(ray.ray.direction)>0)normal.negate();
   const at=plane==='XY'?planePoint(e,p.layer):hit?new T.Vector3(...facePlacement(hit.cell,normal.toArray()as Vec3,erase)):planePoint(e,p.layer);if(!at){currentTerrainFrame=null;return null;}const start:[number,number,number]=[Math.round(at.x),Math.round(at.y),p.layer-(p.tool==='wall'?0:1)];currentTerrainFrame={plane,normal:normal.toArray()as Vec3,start,empty:!hit};return new T.Vector3(...start);
  }
  function terrainNormal(plane:WorkPlane){if(currentTerrainFrame?.plane===plane)return new T.Vector3(...currentTerrainFrame.normal);const normal=planeNormal(plane);if(normal.dot(camera.getWorldDirection(new T.Vector3()))>0)normal.negate();return normal;}
  function terrainWorkplane(){if(latest.current.world&&latest.current.world.version!==4)return 'XY';return currentTerrainFrame?.plane??(settings.current.planeChoice==='auto'?'XY':settings.current.planeChoice);}
  function deletionTerrain(e:PointerEvent):Vec3|undefined{const p=latest.current;if(p.world&&p.world.version!==4)return terrainUnderPointer(e)?planePoint(e,0)?.round().toArray()as Vec3:undefined;cast(e);const h=voxelIndex().hit(ray.ray);if(!h)return;const candidates=root.children.filter(g=>g.visible&&!['terrain','water'].includes(g.userData.category)&&ray.ray.intersectsBox(cachedBox(g)));const nearest=ray.intersectObjects(candidates,true)[0];if(nearest&&nearest.distance<ray.ray.origin.distanceTo(h.point)-.001)return;return h.cell;}
  function terrainUnderPointer(e:PointerEvent){const p=latest.current;if(p.display.categories.terrain.locked||!p.display.categories.terrain.visible)return false;if(p.world&&p.world.version!==4){const at=planePoint(e,0);if(!at)return false;const x=Math.round(at.x),y=Math.round(at.y);return x>=0&&y>=0&&x<p.world.map.width&&y<p.world.map.height&&p.world.map.tiles[y*p.world.map.width+x]!==0;}cast(e);return Boolean(voxelIndex().hit(ray.ray));}
  function rectangleEnd(e:{clientX:number;clientY:number},d:Drag){if(d.fixed)return d.end?.clone()??d.start.clone();if(!d.voxel)return point(e,d.start.z);cast(e);const normal=planeNormal(d.plane??'XY');const at=ray.ray.intersectPlane(new T.Plane(normal,-normal.dot(d.start)),new T.Vector3());return at?.round()??null;}
  let worldLimit: {map:WorldProject['map'];lo:number;hi:number}|undefined;
  function rectangleIssue(positions:Vec3[],erase=false){
   const p=latest.current;
   if(p.world&&positions.some(([x,y])=>!worldContains(p.world!.map,x,y)))return '矩形超出大地图范围';
   if(p.world?.version===4&&!erase&&positions.length){
    const map=p.world.map;
    if(worldLimit?.map!==map)worldLimit={map,...worldVerticalExtent(map)};
    let {lo:low,hi:high}=worldLimit;
    for(const [,,z] of positions){low=Math.min(low,z);high=Math.max(high,z+1);}
    const size=Math.max(8,high-low+5);
    if(size>worldZLimit||(map.width+4)*(map.height+4)*size>worldVolumeLimit)return '大地图逻辑范围过大。高度最多 128 层，合计最多 100 万个逻辑格';
   }
   if(p.display.categories.terrain.locked||!p.display.categories.terrain.visible)return '地形已锁定或隐藏';
   if(terrainTouchesLocked(p.level,p.display,positions.map(([x,y,z])=>({x,y,z}))))return '地形操作涉及锁定对象，请先解锁';
   return '';
  }
  function rectanglePreview(end:T.Vector3){
   if(!drag)return;
   const key=end.toArray().join(',');
   if(drag.last===key)return;
   drag.last=key;drag.end=end;
   const p=latest.current,legacy=p.world&&p.world.version!==4;
   if(drag.spec)drag.spec.end=end.toArray();
   const size:Vec3=drag.spec?terrainRectSize(drag.spec):[Math.abs(end.x-drag.start.x)+1,Math.abs(end.y-drag.start.y)+1,1];
   if(legacy)size[2]=p.tool==='wall'||p.tool==='erase'||drag.rightErase?2:1;
   try{
    const positions=drag.voxel?drag.terrain!.update(end.toArray()):rectangleCells(drag.start.toArray(),end.toArray(),p.placing?settings.current.spacing:[1,1]);
    const waterTile=p.tool==='waterTile';
    const preview=legacy&&!p.placing&&!waterTile?worldPreviewCells(positions,drag.rightErase||p.tool==='erase'):positions;
    const issue=waterTile?(p.display.categories.water.locked||!p.display.categories.water.visible?'水域已隐藏或锁定':''):p.placing?(p.world&&positions.some(([x,y])=>!worldContains(p.world!.map,x,y))?'矩形超出大地图范围':''):rectangleIssue(legacy?positions:preview,drag.rightErase||p.tool==='erase');
    if(issue)throw Error(issue);
    drag.positions=positions;ghostValid=true;ghost.visible=false;footprint.visible=false;
    showRectangle(preview,Boolean(waterTile||legacy||drag.voxel),drag.rightErase);
    if(!p.placing)setTerrainMeasure({size,count:preview.length});
    setMessage('松手提交 · Esc 取消');
   }catch(error){
    ghostValid=false;rectangleRoot.visible=false;drag.positions=[];
    const issue=error instanceof Error?error.message:String(error);
    if(!p.placing)setTerrainMeasure({size,issue});
    setMessage(issue);
   }
   draw();
  }
  function selectedInRectangle(e:{clientX:number;clientY:number},d:Drag){const r=bounds(),ids:number[]=[];for(const[id,g]of groups){if(!g.userData.selectable)continue;const box=cachedBox(g),center=box.isEmpty()?g.position.clone():box.getCenter(new T.Vector3()),p=center.project(camera),x=r.left+(p.x+1)/2*r.width,y=r.top+(1-p.y)/2*r.height;if(p.z>=-1&&p.z<=1&&x>=Math.min(d.x,e.clientX)&&x<=Math.max(d.x,e.clientX)&&y>=Math.min(d.y,e.clientY)&&y<=Math.max(d.y,e.clientY))ids.push(id);}return ids;}
  function entriesInRectangle(e:{clientX:number;clientY:number},d:Drag){const r=bounds();return (latest.current.world?.map.entries??[]).filter(entry=>{if(!latest.current.display.categories.mechanism.visible||keyLocked(entryKey(entry.id),latest.current.display)||!keyVisible(entryKey(entry.id),latest.current.display)||heightVisibility(entry.z??0,latest.current.display,latest.current.layer)!=='visible')return false;const p=new T.Vector3(entry.x,entry.y,(entry.z??0)+.2).project(camera),x=r.left+(p.x+1)/2*r.width,y=r.top+(1-p.y)/2*r.height;return p.z>=-1&&p.z<=1&&x>=Math.min(d.x,e.clientX)&&x<=Math.max(d.x,e.clientX)&&y>=Math.min(d.y,e.clientY)&&y<=Math.max(d.y,e.clientY);}).map(e=>e.id);}
  function beginErase(e:PointerEvent){const p=latest.current;if(p.display.categories.terrain.locked||!p.display.categories.terrain.visible){setMessage('地形已锁定或隐藏');return;}const legacy=!!p.world&&p.world.version!==4;const start=legacy?planePoint(e,p.layer)?.round():terrainAnchor(e,true);if(!start)return;const plane:WorkPlane=p.world?'XY':terrainWorkplane(),normal=terrainNormal(plane).toArray()as Vec3,prefs=p.terrainPreferences,index=voxelIndex(),end=prefs.mode==='fixed'?new T.Vector3(...fixedTerrainEnd(start.toArray()as Vec3,plane,prefs)):start.clone();drag={kind:'rect',rightErase:true,singleCell:legacy?planePoint(e,0)?.round().toArray()as Vec3:voxelIndex().hit(ray.ray)?.cell,start,end,x:e.clientX,y:e.clientY,moved:false,add:false,items:new Map(),ids:[],last:'',voxel:!legacy,plane,fixed:prefs.mode==='fixed',spec:{start:start.toArray()as Vec3,end:end.toArray()as Vec3,plane,normal,thickness:legacy?1:prefs.thickness,erase:true},...legacy?{}:{terrain:new TerrainRectangleGesture(start.toArray()as Vec3,plane,true,at=>index.has(at),{normal,thickness:prefs.thickness})}};controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);rectanglePreview(end);}
  let paintableSource:LevelView['terrain'];
  let paintableCells=new Set<string>();
  function editableTerrainFace(cells:Vec3[]){
    const source=latest.current.level?.terrain;
    if(source!==paintableSource){
      paintableSource=source;
      paintableCells=new Set((source??[]).filter(cell=>cell.paintable).map(cell=>[cell.x,cell.y,cell.z-1].join(',')));
    }
    return cells.filter(cell=>paintableCells.has(cell.join(',')));
  }
  function previewTerrainTint(d:Drag){
    const {normal,face}=d;
    if(!normal||!face?.length){rectangleRoot.visible=false;draw();return;}
    const p=latest.current,color=p.tool==='material'?'#71b1cc':p.terrainPaintColor??paletteColor(p.terrainPalette,faceIndex(normal))??'#84978b';
    const signature='tint:'+color;
    if(signature!==rectangleSignature){
      clearRectangle();
      rectangleSignature=signature;
      const mesh=new T.InstancedMesh(new T.PlaneGeometry(.98,.98),new T.MeshBasicMaterial({color,transparent:true,opacity:.65,depthWrite:false,side:T.DoubleSide}),4096);
      mesh.userData.ownedGeometry=true;
      mesh.userData.ownedMaterial=true;
      mesh.frustumCulled=false;
      rectangleRoot.add(mesh);
    }
    const mesh=rectangleRoot.children[0] as T.InstancedMesh;
    const direction=new T.Vector3(...normal);
    const rotation=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),direction);
    const matrix=new T.Matrix4().makeRotationFromQuaternion(rotation);
    face.forEach((cell,i)=>{
      const at=new T.Vector3(...cell).add(new T.Vector3(0,0,.5)).addScaledVector(direction,.503);
      mesh.setMatrixAt(i,matrix.setPosition(at));
    });
    mesh.count=face.length;
    mesh.instanceMatrix.needsUpdate=true;
    rectangleRoot.visible=true;
    setMessage((p.tool==='material'?'刷材质':p.terrainPaintColor?'刷色':'恢复默认')+' · '+face.length+' 面 · 松手提交');
    draw();
  }
  function beginTerrainTint(e:PointerEvent){
    cast(e);
    const h=voxelIndex().hit(ray.ray);
    if(!h||faceIndex(h.normal)<0||!editableTerrainFace([h.cell]).length){
      setMessage('请选择由编辑器生成的可见地形面');
      return;
    }
    const normal=new T.Vector3(...h.normal);
    drag={kind:'tint',start:new T.Vector3(...h.cell),normal:h.normal,surfacePlane:new T.Plane(normal,-normal.dot(h.point)),face:[h.cell],items:new Map(),ids:[],x:e.clientX,y:e.clientY,moved:false,add:false,last:''};
    controls.enabled=false;
    renderer.domElement.setPointerCapture(e.pointerId);
    previewTerrainTint(drag);
  }
  function moveTerrainTint(e:PointerEvent,d:Drag){
    cast(e);
    const end=inside(e)?ray.ray.intersectPlane(d.surfacePlane!,new T.Vector3()):null;
    try{d.face=end?editableTerrainFace(rectangularFace(voxelIndex(),d.start.toArray() as Vec3,end.round().toArray() as Vec3,d.normal!)):[];}
    catch(error){d.face=[];setMessage(String(error));}
    previewTerrainTint(d);
  }
  function onDown(e:PointerEvent){passiveHover.cancel();prioritizeViewportInput();wheelAnchor=undefined;if(e.button===1&&middle){middle.click.cancel();return;}if(middle)middle.click.cancel();const p=latest.current;if((e.button===0?p.keyboardBlocked:p.navigationBlocked??p.keyboardBlocked)||p.cameraEditing||p.coordinatePicking)return;if(p.level?.overview&&e.button===0&&(p.placing||p.tool==='block'||p.tool==='tint'||p.tool==='material'||p.tool==='waterTile'||terrainTools.includes(p.tool))){setMessage('概览只显示轻量地图，请拉近后编辑');e.stopImmediatePropagation();return;}if(alignFace){e.stopImmediatePropagation();if(e.button===2){alignFace=false;return;}if(e.button===0){cast(e);const h=voxelIndex().hit(ray.ray);if(h){previousView=memory();const distance=camera.position.distanceTo(controls.target),direction=new T.Vector3(...h.normal);controls.target.copy(h.point);camera.setProjection(true,distance);camera.up.copy(stableUp(direction));camera.position.copy(h.point).addScaledVector(direction,distance);controls.update();remember();draw();alignFace=false;rectangleRoot.visible=false;samplePress=true;}}return;}if(nudge){finishNudge(false);if(e.button===2){e.stopImmediatePropagation();return;}}samplePress=false;setObjectMenu(null);if(!p.ruler&&e.button===2&&terrainTools.includes(p.tool)){if(drag){cancel();e.stopImmediatePropagation();return;}if(terrainUnderPointer(e)){beginErase(e);if(!drag)right={x:e.clientX,y:e.clientY,moved:false};e.stopImmediatePropagation();}else{controls.mouseButtons.RIGHT=T.MOUSE.ROTATE;right={x:e.clientX,y:e.clientY,moved:false};}return;}if(e.button===1){middle={pointerId:e.pointerId,click:new MiddleClick(e.clientX,e.clientY,e.timeStamp,{x:e.screenX,y:e.screenY}),cameraMark:middleCameraMark()};if(e.buttons!==4||e.altKey||e.ctrlKey||e.shiftKey||e.metaKey)middle.click.cancel();controls.mouseButtons.MIDDLE=(p.mousePreferences.rotate==='middle'?T.MOUSE.ROTATE:null) as any;
   if(p.mousePreferences.pan==='middle'&&!drag&&!gizmoStart&&controls.enabled&&e.buttons===4&&!e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey){
    const anchor=navigationAnchor(e),depth=anchor.sub(camera.position).dot(camera.getWorldDirection(new T.Vector3()));
    middle.pan={x:e.clientX,y:e.clientY,scale:viewHeight(camera,Math.max(.15,depth))/Math.max(1,bounds().height)*p.mousePreferences.panSpeed};
   }
   return;}middle=null;const chord=e.button===0?(e.altKey?'Alt+left':e.ctrlKey?'Ctrl+left':'left'):e.button===1?'middle':'right',action=chord===p.mousePreferences.rotate?T.MOUSE.ROTATE:chord===p.mousePreferences.pan?T.MOUSE.PAN:null;controls.mouseButtons[e.button===0?'LEFT':e.button===1?'MIDDLE':'RIGHT']=action as any;if(p.ruler){if(e.button===0&&action===null){rulerPress={x:e.clientX,y:e.clientY,id:e.pointerId,moved:false};renderer.domElement.setPointerCapture(e.pointerId);e.stopImmediatePropagation();}return;}if(e.button===2){if(waterGesture||drag||gizmoStart||selectedFace||nudge){cancel();e.stopImmediatePropagation();return;}const o=p.cameraRegionsEditing?null:hit(e);right={x:e.clientX,y:e.clientY,id:o?.userData.category==='terrain'?undefined:o?.userData.id,entry:o?.userData.entry,terrain:!p.placing&&!p.picking?deletionTerrain(e):undefined,moved:false};return;}if(e.button!==0)return;if(p.arrayPreview.length&&action===null){setMessage('阵列预览中，请在右侧确认或取消');return;}if(action!==null){cameraLeft=true;return;}controls.mouseButtons.LEFT=null as any;if(transformModes.includes(p.tool)&&transform.axis)return;
   if(p.tool==='block'||p.tool==='tint'||p.tool==='material'){beginTerrainTint(e);e.stopImmediatePropagation();return;}
   if(p.tool==='water'){beginWater(e);e.stopImmediatePropagation();return;}
   if(p.cameraRegionsEditing){if(transform.dragging||transformModes.includes(p.tool)&&transform.axis)return;if(p.cameraProbing){const at=point(e);if(at)p.onCameraProbe(at.toArray()as Vec3);return;}cast(e);const h=ray.intersectObjects(regions.children.filter(g=>g.userData.cameraRegion),true)[0];let g=h?.object;while(g&&!g.userData.cameraRegion&&g.parent)g=g.parent;if(g?.userData.cameraRegion){const id=g.userData.cameraRegion as number;p.onCameraRegionSelect(id);const start=planePoint(e,g.position.z);if(start){drag={kind:'cameraRegion',start,region:{id,position:g.position.toArray()as Vec3},items:new Map(),ids:[],x:e.clientX,y:e.clientY,moved:false,add:false,last:''};controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);}}return;}
   if((terrainTools.includes(p.tool)||p.tool==='extrude')&&(p.display.categories.terrain.locked||!p.display.categories.terrain.visible)){setMessage('地形已锁定或隐藏，请先解锁并显示');return;}
   if(p.overlapMode){const found=hitCandidates(e);setOverlap({x:Math.min(e.clientX-element.getBoundingClientRect().left,element.clientWidth-270),y:element.offsetTop+Math.min(e.clientY-element.getBoundingClientRect().top,Math.max(0,element.clientHeight-240)),keys:found.map(o=>o.userData.entry?entryKey(o.userData.entry):entityKey(o.userData.id))});samplePress=true;return;}
   if(p.picking){associationPress={pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false};e.stopImmediatePropagation();return;}
   if(p.tool==='extrude'){if(p.world&&p.world.version!==4){setMessage('旧版大地图基础地形暂不支持面拉伸');return;}cast(e);if(selectedFace){if(!ray.intersectObjects(extrudeArrow.children,true).length){setMessage('拖动法线箭头，或输入层数；Esc 重新选面');return;}const center=extrudeArrow.position.clone(),a=center.clone().project(camera),b=center.clone().add(new T.Vector3(...selectedFace.normal)).project(camera),dx=(b.x-a.x)*element.clientWidth/2,dy=-(b.y-a.y)*element.clientHeight/2,len=Math.hypot(dx,dy);drag={kind:'extrude',start:center,face:selectedFace.face,normal:selectedFace.normal,depth:0,screenNormal:len>5?[dx/len,dy/len]:[0,-1],screenScale:Math.max(24,len),positions:[],solid:true,x:e.clientX,y:e.clientY,moved:false,add:false,items:new Map(),ids:[],last:''};controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);return;}
    const h=voxelIndex().hit(ray.ray);if(!h){setMessage('先框选裸露地形面');return;}try{if(faceModeRef.current==='connected'){selectFace(exposedFace(voxelIndex(),h.cell,h.normal),h.normal);samplePress=true;return;}const normal=new T.Vector3(...h.normal);drag={kind:'faceSelect',start:new T.Vector3(...h.cell),normal:h.normal,plane:h.normal[2]?'XY':h.normal[1]?'XZ':'YZ',surfacePlane:new T.Plane(normal,-normal.dot(h.point)),face:[h.cell],items:new Map(),ids:[],x:e.clientX,y:e.clientY,moved:false,add:false,last:''};showRectangle([h.cell],true);controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);}catch(error){setMessage(String(error));}return;
   }
   if(p.tool==='waterTile'){
    const start=point(e);if(!start)return;
    start.round();
    drag={kind:'rect',plane:'XY',start,end:start.clone(),x:e.clientX,y:e.clientY,moved:false,add:false,items:new Map(),ids:[],last:''};
    controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);rectanglePreview(start.clone());return;
   }
   const selectionInput=!p.placing&&!terrainTools.includes(p.tool)?perf.begin(e.timeStamp):undefined;
   if(p.sampling){samplePress=true;lastPointer=e;sampleAt(e);return;}
   const terrainTool=terrainTools.includes(p.tool),o=terrainTool||p.placing?null:hit(e);if(!o&&!p.placing&&p.tool==='select'){cast(e);ray.params.Line.threshold=.12;const related=relationHit(ray.intersectObjects(links.children,true)[0]);if(related){p.onRelation(related);return;}}const forceMarquee=['marquee','deleteRect','copyRegion'].includes(p.tool);
   if(terrainTools.includes(p.tool)&&(!p.world||p.world.version===4)&&!settings.current.terrainBrush){const start=terrainAnchor(e);if(!start){setMessage('没有可用地形表面；可切换锁定高度');return;}const plane=terrainWorkplane();previousPlane=plane;const index=voxelIndex(),prefs=structuredClone(p.terrainPreferences),normal=terrainNormal(plane).toArray()as Vec3,end=prefs.mode==='fixed'?new T.Vector3(...fixedTerrainEnd(start.toArray()as Vec3,plane,prefs)):start.clone();drag={kind:'rect',start,end,x:e.clientX,y:e.clientY,moved:false,add:false,items:new Map(),ids:[],last:'',voxel:true,plane,fixed:prefs.mode==='fixed',spec:{start:start.toArray()as Vec3,end:end.toArray()as Vec3,plane,normal,thickness:prefs.thickness,erase:p.tool==='erase'},terrain:new TerrainRectangleGesture(start.toArray()as Vec3,plane,p.tool==='erase',at=>index.has(at),{normal,thickness:prefs.thickness})};controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);rectanglePreview(end);return;}
   if((settings.current.rectangle||terrainTool&&!settings.current.terrainBrush)&&(terrainTool||p.placing&&!p.placing.drag)){const at=point(e);if(!at){updateGhost(e);return;}if(p.placing&&!ghostView?.entities.every(v=>['Inanimate','Decal','Wall_Set'].includes(v.type))){setMessage('矩形铺设支持地形、静态装饰和贴花；该素材请单个放置');return;}const end=p.world&&p.terrainPreferences.mode==='fixed'?new T.Vector3(...fixedTerrainEnd(at.toArray()as Vec3,'XY',p.terrainPreferences)):at.clone();drag={kind:'rect',fixed:!!p.world&&p.terrainPreferences.mode==='fixed',plane:'XY',start:at.clone(),end,x:e.clientX,y:e.clientY,moved:false,add:false,items:new Map(),ids:[],last:''};controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);rectanglePreview(end);return;}
   if(p.placing){updateGhost(e);return;}
   if(terrainTool||p.world&&['entry','spawn'].includes(p.tool)){const at=terrainTool&&(!p.world||p.world.version===4)?terrainAnchor(e):point(e);if(!at){updateGhost(e);return;}drag={kind:'paint',voxel:!p.world||p.world.version===4,plane:terrainWorkplane(),start:at,items:new Map(),x:e.clientX,y:e.clientY,moved:false,add:false,last:'',ids:[]};paint(e,true);}
   else if(o?.userData.id!==undefined&&!forceMarquee){const id=o.userData.id as number;if(e.shiftKey){p.onSelect(p.selection.includes(id)?p.selection.filter(n=>n!==id):[...p.selection,id],selectionInput);return;}const ids=(p.selection.includes(id)?p.selection:[id]).filter(n=>groups.get(n)?.visible&&groups.get(n)?.userData.selectable);p.onSelect(ids,selectionInput);const z=groups.get(id)?.position.z??p.layer,entities=shownEntities();drag={kind:'move',start:planePoint(e,z)??new T.Vector3(),items:snapshot(ids),x:e.clientX,y:e.clientY,moved:false,add:false,last:'',ids,decorationMove:ids.every(id=>['Inanimate','Decal','Point_Light'].includes(entities.get(id)?.type??'')),copy:chord===p.mousePreferences.copy&&ids.every(id=>entities.get(id)?.cloneable&&!groups.get(id)?.userData.entry)};if(drag.copy){drag.copyModels=new Map();for(const id of ids){const original=groups.get(id)!;const copy=original.clone(true);copy.userData.id=id;copy.traverse(o=>{const mesh=o as T.Mesh;if(mesh.material){const mats=(Array.isArray(mesh.material)?mesh.material:[mesh.material]).map(m=>{const mat=previewMaterial(m,p.placementPreferences.opacity);mat.userData.copyPreview=true;return mat;});mesh.material=Array.isArray(mesh.material)?mats:mats[0];}});copyRoot.add(copy);drag.copyModels.set(id,copy);}}}
   else{drag={kind:p.tool==='copyRegion'?'capture':p.tool==='deleteRect'?'deleteRect':'marquee',start:planePoint(e,p.layer)??new T.Vector3(),items:new Map(),x:e.clientX,y:e.clientY,moved:false,add:e.shiftKey,last:'',ids:[...p.selection]};if(!e.shiftKey)p.onSelect([],selectionInput);}controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);
  }
  function passivePointer(e:PointerEvent){
    const p=latest.current;
    return e.buttons===0&&!drag&&!right&&!middle&&!gizmoStart&&!regionGizmo&&!nudge&&!alignFace&&!waterGesture&&!associationPress&&
      !p.placing&&!p.picking&&!p.ruler&&!p.coordinatePicking&&!p.cameraEditing&&!p.cameraRegionsEditing&&!p.keyboardBlocked&&!p.sampling&&!p.overlapMode&&p.tool==='select';
  }
  const passiveHover=new LatestPointerFrame<PointerEvent>(e=>{
    if(alive&&passivePointer(e)&&inside(e))movePointer(e);
  });
  function onMove(e:PointerEvent){
    prioritizeViewportInput();
    if(passivePointer(e)){lastPointer=e;passiveHover.push(e);return;}
    passiveHover.cancel();
    if(!perf.active||!draggingForCapture()&&!right)return movePointer(e);
    const category=dragCategory(),sample=perf.begin(),coalesced=e.getCoalescedEvents?.().length??0;
    dragInputCount+=Math.max(1,coalesced);
    try{return movePointer(e);}finally{perf.end(sample,'drag.move',{category});}
  }
  function movePointer(e:PointerEvent){if(latest.current.coordinatePicking)return;lastPointer=e;if(middle&&e.pointerId===middle.pointerId){middle.click.move(e.clientX,e.clientY,e.movementX,e.movementY,e.buttons);return;}if(latest.current.ruler){if(rulerPress?.id===e.pointerId&&Math.hypot(e.clientX-rulerPress.x,e.clientY-rulerPress.y)>4)rulerPress.moved=true;if(!e.buttons&&inside(e))rulerPoint(e);return;}if(alignFace){cast(e);const h=voxelIndex().hit(ray.ray);if(h)showRectangle([h.cell],true);else rectangleRoot.visible=false;draw();return;}if(waterGesture){moveWater(e);return;}if(latest.current.cameraRegionsEditing&&latest.current.cameraProbing&&e.buttons===1){const at=point(e);if(at)latest.current.onCameraProbe(at.toArray()as Vec3);return;}if(latest.current.cameraEditing||latest.current.keyboardBlocked)return;if(latest.current.picking&&!right&&!drag){
     if(associationPress&&Math.hypot(e.clientX-associationPress.x,e.clientY-associationPress.y)>5)associationPress.moved=true;
     const p=latest.current,found=hitCandidates(e,p.associationCandidates??new Set()),target=found[0],key=target&&objectKey(target);
     if(key!==hoverTarget){hoverTarget=key;highlightCandidate(key);
       if(target&&p.pickingIds&&p.level){const channel=relations(p.level).channels.find(c=>c.members.some(m=>m.id===target.userData.id));
         for(const member of channel?.members.slice(0,128)??[]){const g=groups.get(member.id);if(g?.visible&&g!==target)pickPreview.add(new T.BoxHelper(g,0x8edaca));}
         setMessage('加入频道 '+(channel?.id??'0')+' · 画布内 '+(channel?.members.length??0)+' 个成员 · 单击确认');
       }else setMessage(target?(found.length>1?'单击选择重叠候选 · 右键取消':'单击确认关联 · 右键取消'):'请选择有效目标 · 可在属性栏搜索');
     }
     return;
   }if(right){if(Math.hypot(right.x-e.clientX,right.y-e.clientY)>latest.current.mousePreferences.threshold)right.moved=true;if(!right.moved)e.stopImmediatePropagation();return;}if(drag){if(drag.kind==='tint'){moveTerrainTint(e,drag);return;}if(drag.kind==='faceSelect'){cast(e);const at=ray.ray.intersectPlane(drag.surfacePlane!,new T.Vector3());if(at&&inside(e)){try{const face=rectangularFace(voxelIndex(),drag.start.toArray()as Vec3,at.round().toArray()as Vec3,drag.normal!);drag.face=face;showRectangle(face,true);setMessage('已选 '+face.length+' 格 · 松手选面，再沿箭头拉伸');}catch(error){drag.face=[];rectangleRoot.visible=false;setMessage(String(error));}draw();}return;}if(drag.kind==='extrude'){const normal=drag.screenNormal??[0,-1],depth=Math.round(((e.clientX-drag.x)*normal[0]+(e.clientY-drag.y)*normal[1])/(drag.screenScale??24));if(depth===drag.depth)return;drag.depth=depth;setFaceDepth(depth);try{const result=extrudeFace(voxelIndex(),drag.face!,drag.normal!,depth);drag.positions=result.positions;drag.solid=result.solid;ghostValid=true;showRectangle(result.positions,true,!result.solid);setMessage(`${result.solid?'添加':'削减'} ${Math.abs(depth)} 层 · ${result.positions.length} 格 · 松手提交，Esc 取消`);}catch(error){drag.positions=[];ghostValid=false;rectangleRoot.visible=false;setMessage(String(error));}draw();return;}if(drag.kind==='cameraRegion'&&drag.region){const at=planePoint(e,drag.start.z);if(at){drag.moved=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4;if(drag.moved){const delta=at.sub(drag.start);regions.children.find(g=>g.userData.cameraRegion===drag!.region!.id)?.position.set(drag.region.position[0]+delta.x,drag.region.position[1]+delta.y,drag.region.position[2]);draw();}}return;}if(drag.kind==='rect'){if(drag.rightErase)drag.moved ||= Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>latest.current.mousePreferences.threshold;const end=rectangleEnd(e,drag);if(end&&inside(e))rectanglePreview(end);return;}if(drag.kind==='paint'){if(terrainTools.includes(latest.current.tool))paint(e,false);return;}if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4&&!drag.moved)return;drag.moved=true;
   if(drag.kind==='capture'){const end=planePoint(e,drag.start.z);if(end)showRegionEnd(drag.start,end,...(latest.current.regionRange??[latest.current.layer,latest.current.layer]));draw();return;}if(drag.kind==='marquee'||drag.kind==='deleteRect'){const r=bounds();setMarquee({x:Math.min(drag.x,e.clientX)-r.left,y:Math.min(drag.y,e.clientY)-r.top,w:Math.abs(e.clientX-drag.x),h:Math.abs(e.clientY-drag.y),danger:drag.kind==='deleteRect'});setMessage(`${selectedInRectangle(e,drag).length} 个物件${drag.kind==='deleteRect'?'将删除 · Esc 取消':''}`);return;}
   const locked=latest.current.heightMode==='locked'||drag.ids.every(id=>{const group=groups.get(id);return group?.userData.lightMarker||group?.userData.logicMarker;});
   const now=locked?planePoint(e,drag.start.z):point(e,undefined,drag.ids,true);
   if(!now){ghostValid=false;setMessage('没有可用落面，松手将取消移动');return;}
   ghostValid=true;
   drag.moveAnchor??=locked?drag.start:point({clientX:drag.x,clientY:drag.y},undefined,drag.ids,true)??drag.start;
   const delta=now.sub(drag.moveAnchor),decor=drag.decorationMove;
   if(!decor||settings.current.snap&&!e.shiftKey)roundOffset(delta,decor?stepSize():1);
   if(axisRef.current!==null)for(let axis=0;axis<3;axis++)if(axis!==axisRef.current)delta.setComponent(axis,0);
   const offsetKey=delta.toArray().join(',');
   if(drag.last===offsetKey)return;
   drag.last=offsetKey;
   for(const [id,initial] of drag.items)(drag.copyModels?.get(id)??groups.get(id))?.position.copy(initial.p).add(delta);
   motionDraw();return;
   }
   updateGhost(e);
  }
  function finishRectangle(e:PointerEvent,d:Drag){setTerrainMeasure(null);rectangleRoot.visible=false;ghostModel.visible=true;if(!inside(e)||!ghostValid||!d.end){d.terrain?.cancel();ghost.visible=false;draw();return;}const positions=d.terrain?d.terrain.finish():d.positions??[];if(positions.length){if(d.rightErase){if(latest.current.world)latest.current.onEraseWorld(positions);else latest.current.onTerrainEdit(positions,false);}else if(latest.current.tool==='waterTile')latest.current.onPlaceWater?.(positions);else if(latest.current.placing)latest.current.onStamp(positions);else latest.current.onPaintRect(positions,d.voxel);}ghost.visible=false;draw();}
  function onUp(e:PointerEvent){
    if(!perf.active)return releasePointer(e);
    const sample=dragInputCount||dragFrame?perf.begin():undefined,category=dragCategory();
    try{return releasePointer(e);}finally{
      perf.end(sample,'drag.release',{category});
      if(!draggingForCapture()){dragFrame=undefined;dragInputCount=0;mergedDraws=0;}
    }
  }
  function commitDrag(changes:EditOp[]){
    if(!changes.length)return true;
    perf.count('drag.commit',1,'object');
    return latest.current.onCommit(changes)!==false;
  }
  function releasePointer(e:PointerEvent){const p=latest.current;if(p.coordinatePicking)return;
   if(e.button===0&&associationPress){
     const press=associationPress;associationPress=undefined;lastAssociationClick=performance.now();
     if(!p.picking||!inside(e)||press.pointer!==e.pointerId||press.moved||Math.hypot(e.clientX-press.x,e.clientY-press.y)>5)return;
     const keys=hitCandidates(e,p.associationCandidates??new Set()).map(objectKey);
     if(keys.length===1)p.onAssociationPick?.(keys[0]);
     else if(keys.length>1)setOverlap({x:Math.min(e.clientX-element.getBoundingClientRect().left,element.clientWidth-270),y:element.offsetTop+Math.min(e.clientY-element.getBoundingClientRect().top,Math.max(0,element.clientHeight-240)),keys});
     else setMessage('此处没有符合条件的目标，可在属性栏搜索');
     return;
   }if(p.ruler&&e.button!==1){const press=rulerPress;rulerPress=null;if(e.button===0&&press?.id===e.pointerId&&!press.moved&&inside(e)&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<=4)rulerPoint(e,true);return;}if(e.button===2&&drag?.rightErase){setTerrainMeasure(null);const d=drag;drag=null;controls.enabled=true;if(d.moved)finishRectangle(e,d);else{d.terrain?.cancel();rectangleRoot.visible=false;if(inside(e)&&d.singleCell){if(p.world)p.onEraseWorld([d.singleCell]);else p.onTerrainEdit([d.singleCell],false);}draw();}return;}if(e.button===0&&waterGesture){finishWater(e);return;}if(e.button===1){if(middle&&middle.pointerId!==e.pointerId)return;const record=middle,click=record?.click;if(record?.pan)moveMiddlePan(e,record.pan);middle=null;if(record){click!.observe(e,true);if(record.cameraMark!==middleCameraMark())click!.cancel();}if(click?.finish(e.clientX,e.clientY,e.timeStamp,inside(e),e.buttons)&&p.mousePreferences.middleClickSample&&!p.ruler&&!p.keyboardBlocked&&!e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey)sampleAt(e);return;}if(samplePress){samplePress=false;return;}if(p.sampling)return;if(e.button===2){const r=right;right=null;if(!r||r.moved||!inside(e))return;if(p.placing||p.picking||p.tool==='water'||p.tool==='waterTile'||p.tool==='block'||p.tool==='tint'||p.tool==='material'||p.tool==='copyRegion'||terrainTools.includes(p.tool)){p.onCancel();ghost.visible=false;draw();return;}if(r.terrain){if(p.world)p.onEraseWorld([r.terrain]);else p.onTerrainEdit([r.terrain],false);return;}const o=hit(e);if(p.mousePreferences.rightClick==='menu'&&o){setObjectMenu({x:e.clientX-element.getBoundingClientRect().left,y:e.clientY-element.getBoundingClientRect().top,id:o.userData.id,entry:o.userData.entry});return;}if(r.entry&&o?.userData.entry===r.entry)p.onEntryDelete?.(r.entry);else if(r.id!==undefined&&o?.userData.id===r.id)p.onDelete(p.selection.includes(r.id)?p.selection:[r.id]);return;}if(e.button!==0)return;if(cameraLeft){cameraLeft=false;return;}const d=drag;if(d?.copy){drag=null;const first=d.ids[0],copy=d.copyModels?.get(first),base=d.items.get(first);if(d.moved&&ghostValid&&inside(e)&&copy&&base)latest.current.onDuplicateMove(d.ids,copy.position.clone().sub(base.p).toArray()as Vec3);clearCopies();setMarquee(null);controls.enabled=true;draw();return;}drag=null;controls.enabled=true;setMarquee(null);if(d?.kind==='tint'){if(inside(e)&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>2)moveTerrainTint(e,d);if(inside(e)&&d.face?.length){const face=faceIndex(d.normal!);
      if(p.tool==='block'){p.terrainControls?.pick(d.face,e.shiftKey);setMessage('Shift 加选 · 可合并或拆分');}
      else{
        const all=p.terrainControls?.wholeCell||p.tool==='material'&&p.materialBrush.value==='editor_hidden';
        const rows=d.face.flatMap(cell=>(all?[0,1,2,3,4,5]:[face]).map(face=>({cell,face})));
        if(p.tool==='material')p.materialBrush.onPaint(rows.map(r=>({...r,material:p.materialBrush.value})));
        else p.onTerrainPaint(rows.map(r=>({...r,color:p.terrainPaintColor})));
        setMessage(rows.length+' 面 · 可撤销');
      }}rectangleRoot.visible=false;draw();return;}if(d?.region){const g=regions.children.find(g=>g.userData.cameraRegion===d.region!.id);if(g){if(inside(e)&&d.moved)p.onCameraRegionPatch(d.region.id,{'position.x':g.position.x,'position.y':g.position.y,'position.z':g.position.z});else g.position.fromArray(d.region.position);}draw();return;}if(d?.kind==='faceSelect'){if(inside(e)&&d.face?.length)selectFace(d.face,d.normal!);else{rectangleRoot.visible=false;draw();}return;}if(d?.kind==='extrude'){selectedFace=null;setFaceCount(0);setFaceDepth(0);extrudeArrow.visible=false;rectangleRoot.visible=false;if(inside(e)&&ghostValid&&d.positions?.length)p.onTerrainEdit(d.positions,Boolean(d.solid));draw();return;}if(d?.kind==='rect'){finishRectangle(e,d);return;}if(p.placing&&!p.placing.drag){const at=point(e);if(at&&inside(e))p.onPlace(at.toArray()as Vec3,p.placing.yaw);return;}if(!d)return;if(!inside(e)){restore(d.items);if(d.kind==='paint')p.onStrokeEnd?.(true);draw();return;}if(d.kind==='paint'){if(d.voxel){rectangleRoot.visible=false;if(ghostValid&&d.positions?.length)p.onTerrainEdit(d.positions,p.tool!=='erase');draw();}else p.onStrokeEnd?.();return;}if(d.kind==='capture'){const end=planePoint(e,d.start.z);if(end)p.onCapture(d.start.toArray()as Vec3,end.toArray()as Vec3);draw();return;}if(d.kind==='marquee'||d.kind==='deleteRect'){const ids=d.moved?selectedInRectangle(e,d):[];if(d.kind==='deleteRect')p.onDeleteArea(ids.filter(id=>!groups.get(id)?.userData.entry),d.moved?entriesInRectangle(e,d):[]);else p.onSelect(d.add?[...new Set([...d.ids,...ids])]:ids);}else if(d.moved){if(!ghostValid||!commitDrag(ops(d.items)))restore(d.items);}draw();}
  function globalUp(e:PointerEvent){if(latest.current.coordinatePicking)return;if(middle&&e.button===1){middle=null;}if(waterGesture&&e.button===0){finishWater(e);return;}const p=latest.current,placing=p.placing;if(!placing?.drag||e.button!==0)return;if(inside(e)){const at=point(e);if(at){p.onPlace(at.toArray()as Vec3,placing.yaw,placing.key);draw();return;}}p.onCancel();ghost.visible=false;draw();}
  function middleCameraMark(){return[...camera.position.toArray(),...camera.quaternion.toArray(),...controls.target.toArray()].join(',');}
  function middleMotion(event:Event){if(!middle||!(event instanceof MouseEvent))return;const e=event;if('pointerId' in e&&e.pointerId!==middle.pointerId){middle.click.cancel();return;}middle.click.observe(e);}
  function cancelMiddleWheel(){middle?.click.cancel();}
  function moveMiddlePan(e:PointerEvent,pan:{x:number;y:number;scale:number}){
   const dx=e.clientX-pan.x,dy=e.clientY-pan.y;
   if(!dx&&!dy)return;
   pan.x=e.clientX;pan.y=e.clientY;
   if(nativePreview){nativePreview=false;previewTarget=null;freeCamera=null;renderer.clippingPlanes=[];setNavigation('all');}
   const offset=new T.Vector3(-dx,dy,0).applyQuaternion(camera.quaternion).multiplyScalar(pan.scale);
   camera.position.add(offset);controls.target.add(offset);controls.update();draw();
  }
  function globalMove(e:PointerEvent){if(latest.current.coordinatePicking)return;if(middle&&e.pointerId===middle.pointerId){middle.click.move(e.clientX,e.clientY,e.movementX,e.movementY,e.buttons);if(middle.pan&&e.buttons===4&&!(latest.current.navigationBlocked??latest.current.keyboardBlocked))moveMiddlePan(e,middle.pan);}if(waterGesture){moveWater(e);return;}if(latest.current.tool==='water'&&!inside(e)){waterPreview.visible=false;waterFlowPreview.visible=false;draw();}if(latest.current.placing?.drag)updateGhost(e);}
  function adoptReason(){if(camera.orthographic)return '正交视图仅用于编辑，请切换透视后采用';if(nativePreview)return '请先返回自由编辑视角';const p=latest.current,reason=adoptionReason(p.level,p.cameraConfig,p.cameraId);if(reason)return reason;try{adoptView(p.level!,p.cameraConfig,p.cameraId,memory());return '';}catch(error){return String(error).replace(/^Error: /,'');}}
  function adopt(){const p=latest.current;try{const reason=adoptReason();if(reason)throw Error(reason);const c=selectedPlayCamera(p.level!,p.cameraId)!;p.onAdoptCamera(adoptView(p.level!,p.cameraConfig,c.id,memory()),c.id);}catch(e){setWarning(String(e));}}
  function refitGameCamera(){const p=latest.current,c=p.level&&selectedPlayCamera(p.level,p.cameraId);if(!p.level||!c)return;const effective=effectiveCamera(p.level,p.cameraConfig,c.id)!;const b=gameplayBounds(p.level,groups);if(b.isEmpty())return;const target=b.getCenter(new T.Vector3()).toArray()as Vec3,ratio=framingRect(element.clientWidth,element.clientHeight,ratioRef.current).aspect,fit=fitCameraToBounds(b,target,effective.upDistance,effective.southDistance,effective.fov,ratio,effective.yaw),controls=(p.cameraConfig?.controls??[]).filter(v=>v.id!==c.id);controls.push({...p.cameraConfig?.controls?.find(o=>o.id===c.id),id:c.id,target,...fit,yaw:effective.yaw});delete controls[controls.length-1].position;const candidate={...p.cameraConfig,mode:'single' as const,controls},frame=cameraFrame(p.level,candidate,c.id);if(frame&&!fitsFrame(b,frame,ratio)){setWarning('范围超出原生镜头远近限制，请缩小范围或使用分屏');return;}p.onAdoptCamera(candidate,c.id);setCameraWarning(false);}
  let turnMemory:{key:string;signature:string;pivot:Vec3}|null=null;
  function command(id:CommandId,e:KeyboardEvent):boolean{if(latest.current.coordinatePicking)return false;if(id==='cameraLayout'){window.dispatchEvent(new Event('sstar:camera-layout'));return true;}if(['viewAlign','viewFace','viewProjection','viewPrevious','viewRotateX','viewRotateY','viewRotateZ'].includes(id)){if(latest.current.cameraEditing&&!latest.current.coordinatePicking||nativePreview){setMessage('请先退出游戏镜头编辑／原生预览');return true;}if(id==='viewAlign')viewAlign();else if(id==='viewFace'){cancel();alignFace=true;setMessage('点击地形面进行对齐 · Esc 取消');}else if(id==='viewProjection')projection();else if(id==='viewPrevious')state.current?.previousView();else viewRotate(['viewRotateX','viewRotateY','viewRotateZ'].indexOf(id),90);return true;}const p=latest.current;if(p.ruler&&id==='cancel'){setRuler(false);clearRuler();return true;}if(p.ruler&&['turn','turnBack','delete','duplicate','duplicateInPlace','paste','nudgeWest','nudgeEast','nudgeNorth','nudgeSouth','nudgeRise','nudgeFall'].includes(id))return true;if(p.keyboardBlocked&&(!viewPanDirection(id)||(p.navigationBlocked??true)))return false;if(id==='cancel'||id==='undo'||id==='redo'){cancel();if(id==='cancel')restoreFree();return false;}if(p.cameraEditing){if(id==='select'){p.onTool('select');return true;}return false;}const pan=viewPanDirection(id);
   if(pan){
    if(!p.ruler&&(p.placing||p.picking||p.sampling||p.overlapMode||p.selection.length||p.selectedEntry||p.selectedEntries?.length)||p.cameraRegionsEditing||p.cameraProbing||drag||gizmoStart||middle||right||!controls.enabled)return false;
    if(nativePreview){nativePreview=false;previewTarget=null;freeCamera=null;renderer.clippingPlanes=[];setNavigation('all');}
    const height=viewHeight(camera,camera.position.distanceTo(controls.target));
    const delta=keyPanOffset(camera.quaternion,height,pan);
    camera.position.add(delta);controls.target.add(delta);controls.update();draw();
    return true;
   }
   if(p.tool==='water'&&id==='delete'){cancelWaterGesture();setMessage('清除水流请用“清除流向”；删除整片水域请先返回选择工具');return true;}if(p.tool==='water'&&(id==='turn'||id==='turnBack')&&p.waterBrush){cancelWaterGesture();const old=p.waterBrush.direction||1,direction=((old-1+(id==='turn'?1:3))%4+1)as WaterBrush['direction'];p.onWaterBrush?.({...p.waterBrush,mode:'flow',direction});return true;}if(id==='adoptCamera'){adopt();return true;}if(id==='extrude'){if(p.world&&p.world.version!==4){setMessage('旧版大地图基础地形暂不支持面拉伸');return true;}useTool('extrude');setMessage('框选局部裸露面，再沿法线箭头或输入层数拉伸');return true;}if(['nudgeWest','nudgeEast','nudgeNorth','nudgeSouth','nudgeRise','nudgeFall'].includes(id)){return startNudge(id,e);}if(id==='focus'){fit();return true;}if(id==='overview'){if(p.nativeWorld){p.onNativeOverview?.();return true;}restoreFree();fit(false);return true;}if(id==='top'){restoreFree();const distance=camera.position.distanceTo(controls.target);camera.up.set(0,0,1);camera.position.copy(controls.target).add(new T.Vector3(0,-.001,distance));controls.update();draw();return true;}if(id==='snap'){p.onPlacementPreferences({...p.placementPreferences,snap:!settings.current.snap});return true;}if(id==='terrainPlane'){if(!terrainTools.includes(p.tool)||p.world&&p.world.version!==4)return false;cancel();const modes:PlaneChoice[]=['auto','XY','XZ','YZ'],next=modes[(modes.indexOf(settings.current.planeChoice)+1)%4];setPlaneChoice(next);writePref('terrainPlane075',next);return true;}if(id==='terrainSize'){if(!terrainTools.includes(p.tool))return false;cancel();p.onTerrainPreferences({...p.terrainPreferences,brush:false,mode:p.terrainPreferences.mode==='fixed'?'drag':'fixed'});return true;}if(id==='terrainBrush'){if(!terrainTools.includes(p.tool))return false;cancel();setTerrainBrush(v=>!v);return true;}if(id==='rectangle'){cancel();if(terrainTools.includes(p.tool))setTerrainBrush(v=>!v);else setRectangle(v=>!v);return true;}if(id==='surface'&&p.placing){surfaceIndex.current++;if(lastPointer)updateGhost(lastPointer);return true;}if(['axisX','axisY','axisZ'].includes(id)){const axis=['axisX','axisY','axisZ'].indexOf(id);placementOrigin=ghost.position.clone();setAxisLock(v=>v===axis?null:axis);return true;}if(id==='turn'||id==='turnBack'){if(p.placing)return false;if(drag||right||gizmoStart)return true;if(!p.selection.length){setMessage('先选择物件再旋转');return true;}const selected=p.selection.map(id=>p.level?.entities.find(e=>e.id===id));if(selected.some(e=>!e||e.id===p.level?.managedSpawnId||!groups.get(e.id)?.visible||!groups.get(e.id)?.userData.selectable)){setMessage('选中项包含锁定或不可编辑物件');return true;}if(selected.every(e=>e?.type==='Promesst_Light')){
    p.onCommit((selected as EntityView[]).flatMap(e=>{const next=nextBeamRotation(beamEntityMount(e),e.yaw,id==='turnBack',p.quickTurnStep);return beamDirectionEdits(e,next.mount,next.yaw);}));
    return true;
   }try{const pose=(selected as EntityView[]).map(e=>{const g=groups.get(e.id)!;return{...e,position:g.position.toArray()as Vec3,rotation:g.quaternion.toArray()as[number,number,number,number]};}),rotationSnap=settings.current.snap||pose.some(e=>!['Inanimate','Decal','Group'].includes(e.type)),turnKey=p.viewKey+':'+p.selection.join(',')+':'+rotationSnap,signature=JSON.stringify(pose.map(e=>e.position)),pivot=turnMemory?.key===turnKey&&turnMemory.signature===signature?turnMemory.pivot:rotationCenter(pose,rotationSnap),changes=quickTurn(pose,id==='turnBack'?-1:1,p.quickTurnStep??90,rotationSnap,pivot);for(const op of changes)if(op.kind==='transform'){const g=groups.get(op.id)!;if(op.position)g.position.fromArray(op.position);if(op.rotation)g.quaternion.fromArray(op.rotation);}if((p.quickTurnStep??90)===90)turnMemory={key:turnKey,pivot,signature:JSON.stringify(changes.map(op=>op.kind==='transform'?op.position:null))};draw();p.onCommit(changes);setMessage(uiText('旋转 {0}° · 可一步撤销',p.quickTurnStep??90));}catch(error){setMessage((error as Error).message);}return true;}const tool=({select:'select',move:'translate',rotate:'rotate',scale:'scale',marquee:'marquee',deleteRect:'deleteRect'}as Record<string,EditorTool>)[id];if(tool){useTool(tool);return true;}return false;}

  function leaveCanvas(){passiveHover.cancel();if(drag||!terrainTools.includes(latest.current.tool)||latest.current.terrainPreferences.mode!=='fixed')return;setTerrainMeasure(null);rectangleRoot.visible=false;draw();}
  function context(e:Event){e.preventDefault();}function blur(){cancel();setRuler(false);latest.current.onCancel();}function doubleClick(e:MouseEvent){if(latest.current.ruler||latest.current.cameraEditing||latest.current.coordinatePicking||latest.current.picking||performance.now()-lastAssociationClick<420)return;if(latest.current.placing||drag)return;const o=hit(e);if(o?.userData.entry){const entry=latest.current.world?.map.entries.find(v=>v.id===o.userData.entry);if(entry?.levelId)latest.current.onOpen?.(entry.levelId);return;}if(o?.userData.id){const entry=latest.current.nativeWorld?latest.current.level?.entities.find(e=>e.id===o.userData.id&&e.type==='Level_Entry'):undefined;const target=entry?.nativeProperties?.find(p=>p.field.name==='level_name')?.value;if(typeof target==='string'&&target){latest.current.onNativeOpen?.(target);return;}latest.current.onSelect([o.userData.id]);latest.current.onInspect?.(o.userData.id);return;}}
  renderer.domElement.addEventListener('pointerdown',onDown,true);renderer.domElement.addEventListener('pointermove',onMove,true);renderer.domElement.addEventListener('pointerup',onUp);renderer.domElement.addEventListener('pointerleave',leaveCanvas);renderer.domElement.addEventListener('pointercancel',cancel);renderer.domElement.addEventListener('contextmenu',context);renderer.domElement.addEventListener('dblclick',doubleClick);window.addEventListener('keyup',keyUp);window.addEventListener('sstar:cancel-gesture',cancel);window.addEventListener('blur',blur);window.addEventListener('wheel',cancelMiddleWheel,{capture:true,passive:true});renderer.domElement.addEventListener('wheel',wheelView,{capture:true,passive:false});window.addEventListener('pointerrawupdate',middleMotion,true);window.addEventListener('mousemove',middleMotion,true);window.addEventListener('pointermove',middleMotion,true);window.addEventListener('pointermove',globalMove);window.addEventListener('pointerup',globalUp);
  const resize=new ResizeObserver(()=>{if(!element.clientWidth||!element.clientHeight)return;element.parentElement?.style.setProperty('--v07-scene-top',element.offsetTop+'px');renderer.setSize(element.clientWidth,element.clientHeight);camera.aspect=element.clientWidth/Math.max(element.clientHeight,1);camera.updateProjectionMatrix();draw();});resize.observe(element);
  state.current={showRegion,regionFrame,clearRuler,viewCorner:(signs:number[])=>{if(latest.current.cameraEditing&&!latest.current.coordinatePicking||nativePreview)return;cancel();previousView=memory();const distance=camera.position.distanceTo(controls.target),direction=new T.Vector3().fromArray(signs).normalize();camera.setProjection(false,distance);camera.up.set(0,0,1);camera.position.copy(controls.target).addScaledVector(direction,distance);controls.update();remember();draw();},viewAlign,viewRotate,projection,alignFace:()=>{cancel();alignFace=true;setMessage('点击地形面进行对齐 · 右键或 Esc 取消');},previousView:()=>{if(previousView){const old=memory();loadMemory(previousView);previousView=old;remember();}},waterOverlay,waterPreview,waterFlowPreview,cancelWaterGesture,level:()=>latest.current.level,terrainPreferences:()=>latest.current.terrainPreferences,adopt,adoptReason,refitGameCamera,frameBounds:()=>{const r=bounds(),f=framingRect(r.width,r.height,ratioRef.current);return{left:r.left+f.x,top:r.top+f.y,width:f.width,height:f.height};},previewDepth,commitDepth,markAssociationCandidates,highlightCandidate,hitCandidates,sampleAt,terrainWorkplane,terrainAnchor,rectangleRoot,arrayRoot,terrainChunks,syncTerrain,refreshTerrainArt,streamRange,logicSprites,logicGroups,scope:()=>latest.current.cameraEditing?'camera':latest.current.ruler?'idle':drag||gizmoStart?'moving':latest.current.placing?'placing':latest.current.selection.length||latest.current.selectedEntry||latest.current.selectedEntries?.length||latest.current.cameraRegionsEditing&&latest.current.cameraRegionId?'selected':'idle',command,element,renderer,controls,camera,assets,draw,ray,cast,inside,planePoint,coordinatePoint,copyRoot,scene,root,terrainRoot,ghost,ghostModel,entryRoot,links,regions,topologyBounds,footprint,pickPreview,grid,transform,pivot,groups,models,sun,invalidatePickBox:(g:T.Group)=>pickBoxes.delete(g),fade,releaseGroup,fit,fitBox,outlines,disposeHelper,cancel,useTool,memory,refreshGhost:()=>{if(lastPointer)updateGhost(lastPointer);},cameraOwner:()=>cameraOwnerKey,setLensView:(value:ReturnType<typeof cameraFrame>)=>{if(value&&!lensView){lensClipping=renderer.clippingPlanes.slice();renderer.clippingPlanes=[];}if(!value&&lensView){renderer.clippingPlanes=lensClipping??[];lensClipping=null;}if(value)camera.setProjection(false,camera.position.distanceTo(controls.target));lensView=value;controls.enabled=!value;draw();},setEditingMemory:(value:CameraMemory|null)=>{workshopMemory=value;},editingMemory:()=>workshopMemory??(nativePreview&&freeCamera?freeCamera:memory()),loadMemory,restoreFree,
   loadCamera:(key:string)=>{cameraOwnerKey=key;nativePreview=false;previewTarget=null;renderer.clippingPlanes=[];freeCamera=null;const saved=cameraMemory.get(key)??readPref<CameraMemory|null>('camera:'+key,null);if(saved)loadMemory(saved);else fit(false);},
   nativeCamera:(id:number,room?:[number,number])=>{const p=latest.current;if(!p.level)return;const target:CameraViewTarget=room?{kind:'screen',id,room:[...room]}:{kind:'camera',id},frame=cameraViewFrame(p.level,p.cameraConfig,target,framingRect(element.clientWidth,element.clientHeight,ratioRef.current).aspect);if(!frame){setMessage('没有可用镜头，请先在镜头清单选择玩法镜头');return;}if(!nativePreview)freeCamera=memory();nativePreview=true;previewTarget=target;camera.setProjection(false,camera.position.distanceTo(controls.target));renderer.clippingPlanes=[];setMessage(frame.orthographicSpan!==undefined?'总览预览 · 俯视；拖动可返回自由视角':room?'分屏构图 · 与编辑该屏使用相同取景；拖动可返回自由视角':'镜头构图 · 与编辑取景一致；拖动可返回自由视角');draw();},
   setGhost:async(key:string)=>{const request=++ghostRequest;surfaceIndex.current=0;placementOrigin=null;ghostReady=false;ghostView=null;ghost.visible=false;ghostModel.visible=true;for(const child of [...ghost.children])if(child!==ghostModel)ghost.remove(child);clearRectangle();disposeGhostResources(ghostModel);ghostModel.clear();if(!key)return;const resourceSample=perf.begin();const temp=placeholder();temp.position.z=.5;temp.userData.ownedGeometry=true;temp.userData.ownedMaterial=true;ghostModel.add(temp);
    try{const bundle=latest.current.placing?.bundle;const view=bundle?await cachedRegionView(bundle):await presetView(key);if(request!==ghostRequest||!alive)return;ghostView=view;const result=new T.Group();for(const cell of view.terrain??[]){const cube=placeholder();cube.position.set(cell.x,cell.y,cell.z-.5);cube.userData.ownedGeometry=true;cube.userData.ownedMaterial=true;result.add(cube);}for(const water of view.waters??[]){const cells=water.cells.flatMap((v,i)=>waterWet(v)?[i]:[]);if(cells.length>30000)continue;const m=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({color:0x73c2df,transparent:true,opacity:latest.current.placementPreferences.opacity,side:T.DoubleSide,depthWrite:false}),cells.length);m.userData.ownedGeometry=true;m.userData.ownedMaterial=true;cells.forEach((n,i)=>m.setMatrixAt(i,new T.Matrix4().makeTranslation(water.x+n%water.width,water.y+Math.floor(n/water.width),water.z)));result.add(m);}for(const e of view.entities){if(!e.position||e.generatedSurface||['Wall_Set','Ocean_Map','Group'].includes(e.type))continue;const g=new T.Group();g.position.fromArray(e.position);if(e.rotation)g.quaternion.fromArray(e.rotation);if(e.scale)g.scale.fromArray(e.scale);if(e.type==='Level_Entry')g.scale.multiplyScalar(entryModelSize(e));try{if(e.mesh){const mesh=await assets.entity(e);mesh.material=(Array.isArray(mesh.material)?mesh.material:[mesh.material]).map(m=>{return previewMaterial(m,latest.current.placementPreferences.opacity);});mesh.userData.ownedMaterial=true;g.add(mesh);}else{const mesh=placeholder();mesh.userData.ownedMaterial=true;mesh.userData.ownedGeometry=true;g.add(mesh);}}catch(error){setWarning(String(error));const fallback=placeholder();fallback.userData.ownedGeometry=true;fallback.userData.ownedMaterial=true;g.add(fallback);}result.add(g);}if(request!==ghostRequest||!alive){disposeGhostResources(result);return;}
    // Only dispose owned ghost resources; native geometry is shared with the scene.
    for(const o of [...ghostModel.children]){if(o.userData.ownedGeometry)(o as T.Mesh).geometry?.dispose();if(o.userData.ownedMaterial)((o as T.Mesh).material as T.Material)?.dispose();}ghostModel.clear();ghostModel.add(...result.children);ghostReady=true;clearRectangle();if(drag?.kind==='rect'&&drag.end){drag.last='';rectanglePreview(drag.end.clone());}const size=new T.Box3().setFromObject(ghostModel).getSize(new T.Vector3());setSpacing(preference('spacing:'+key,[Math.max(1,Math.ceil(size.x-.001)),Math.max(1,Math.ceil(size.y-.001))]));if(lastPointer&&drag?.kind!=='rect')updateGhost(lastPointer);draw();}catch(error){if(alive)setWarning('原生预览失败：'+String(error));}finally{if(request===ghostRequest&&alive)perf.end(resourceSample,'place.resources',{category:'object'});}
   }
  };state.current.captureCover=captureCover;
  state.current.previewLightDirection=(id:number,rotation?:EntityView['rotation'])=>{
   if(lightOverlay.current?.setDirection(id,rotation))draw();
  };
  latest.current.onProbe?.(state.current);fit(false);
  return()=>{window.removeEventListener('sstar:theme',draw);clearTimeout(rememberTimer);clearTimeout(idleQualityTimer);alive=false;passiveHover.cancel();clearTimeout(rangeTimer);waterOverlay.dispose();rulerGeometry.dispose();rulerMaterial.dispose();rulerLine.geometry.dispose();rulerLine.material.dispose();waterFlowPreview.dispose();waterFlowPreview.geometry.dispose();(waterFlowPreview.material as T.Material).dispose();waterPreview.dispose();waterPreview.geometry.dispose();(waterPreview.material as T.Material).dispose();ghostRequest++;resize.disconnect();window.removeEventListener('keyup',keyUp);window.removeEventListener('sstar:cancel-gesture',cancel);clearTimeout(nudgeTimer);terrainChunks.dispose();window.removeEventListener('blur',blur);window.removeEventListener('wheel',cancelMiddleWheel,true);renderer.domElement.removeEventListener('wheel',wheelView,true);window.removeEventListener('pointerrawupdate',middleMotion,true);window.removeEventListener('mousemove',middleMotion,true);window.removeEventListener('pointermove',middleMotion,true);window.removeEventListener('pointermove',globalMove);window.removeEventListener('pointerup',globalUp);clearCopies();controls.dispose();transform.dispose();disposeGhostResources(ghostModel);for(const group of groups.values())if(!group.userData.entry)releaseGroup(group);logicSprites.dispose();models.dispose();assets.dispose();clearRectangle();regionFrame.geometry.dispose();regionFrame.material.dispose();disposeHelper(terrainRoot);for(const entry of entryRoot.children){disposeHelper(entry.getObjectByName('entry-label-and-marker')!);releaseGroup(entry.getObjectByName('entry-native') as T.Group);}entryRoot.clear();disposeHelper(links);disposeHelper(regions);disposeHelper(topologyBounds);disposeHelper(footprint);disposeHelper(pickPreview);extrudeArrow.dispose();for(const o of arrayRoot.children){const m=o as T.InstancedMesh;m.dispose();for(const mat of Array.isArray(m.material)?m.material:[m.material])mat.dispose();}outlines.dispose();grid.geometry.dispose();(grid.material as T.Material).dispose();renderer.dispose();renderer.domElement.remove();state.current=null;};
 },[]);
 useEffect(()=>{if(!ruler)state.current?.clearRuler();},[ruler,props.viewKey]);
 useEffect(()=>{if(!terrainTools.includes(props.tool)||props.placing)setTerrainMeasure(null);},[props.tool,props.placing]);
 const topologyKey=JSON.stringify(props.level?.topology);
 useEffect(()=>{
   const s=state.current;if(!s)return;
   if(props.regionBox)s.showRegion(props.regionBox.min,props.regionBox.max);
   else if(!props.placing?.bundle?.transfer)s.regionFrame.visible=false;
   s.draw();
 },[props.regionBox,props.placing?.bundle]);
 useEffect(()=>{
  const s=state.current;
  if(!s||!props.lighting?.length)return;
  const overlay=mountLightPreview(s.scene,s.sun,props.lighting,id=>s.groups.get(id)?.userData.lightMarker?s.groups.get(id):undefined);
  lightOverlay.current=overlay;
  s.draw();
  return()=>{lightOverlay.current=null;overlay.dispose();s.draw();};
 },[props.lighting]);
 useEffect(()=>{const s=state.current;if(!s)return;s.disposeHelper(s.topologyBounds);const v=props.level?.topology;if(loopBounds&&v?.wrapping){const size=new T.Vector3(...v.size),center=new T.Vector3(...v.corner).addScaledVector(size,.5).addScalar(-.5),box=new T.BoxGeometry(...v.size),edges=new T.EdgesGeometry(box);box.dispose();const line=new T.LineSegments(edges,new T.LineBasicMaterial({color:0x78d9bd,transparent:true,opacity:.7,depthWrite:false}));line.position.copy(center);s.topologyBounds.add(line);}s.draw();},[topologyKey,loopBounds]);
 useEffect(()=>{
  const s=state.current;if(!s)return;
  const {level,design,world,nativeWorld,display,layer}=props,editLights=props.lighting!==undefined;
  perf.setScene(nativeWorld||world?'world':level?'level':'none',level?.entities.length??0,level?.terrain?.length??0);
  const sync=perf.begin(),previous=objectSync.current;
  const sameContext=previous!==null&&previous.engine===s&&previous.viewKey===props.viewKey&&previous.design===design&&previous.editLights===editLights&&
    previous.nativeWorld===nativeWorld&&previous.worldId===world?.id&&previous.display===display&&previous.layer===layer&&
    previous.terrain===level?.terrain&&previous.waters===level?.waters&&previous.camera===level?.camera&&previous.spawn===level?.managedSpawnId;
  const entities=new Map<number,EntityView>(),keep=new Set<number>();
  const cameraIds=cameraOwnedIds(level),reuseTerrainBoxes=previous!==null&&previous.terrain===level?.terrain;
  const terrainBoxes=reuseTerrainBoxes?previous.terrainBoxes:new Map<number,T.Box3>();
  if(!reuseTerrainBoxes){
   const point=new T.Vector3();
   for(const cell of level?.terrain??[]){
    if(cell.id===undefined)continue;
    const box=terrainBoxes.get(cell.id)??new T.Box3();
    box.expandByPoint(point.set(cell.x,cell.y,cell.z));terrainBoxes.set(cell.id,box);
   }
  }
  const waters=new Map(level?.waters?.map(water=>[water.id,water]));
  let changed=false;
  setWarning('');
  for(const e of level?.entities??[]){
   entities.set(e.id,e);
   let group=s.groups.get(e.id)as T.Group|undefined;
   if(sameContext&&previous.entities.get(e.id)===e){
    if(group&&!group.userData.entry)keep.add(e.id);
    continue;
   }
   if(cameraIds.has(e.id)||!e.position||e.type==='Level_Entry'&&!nativeWorld||e.generatedSurface&&(design||e.type==='Inanimate'))continue;
   const lightMarker=editLights&&!display.decorationMode&&e.type==='Point_Light';
   const logicMarker=logicMarkerKind(e);
   const category=categoryOf(e),shown=visibility(e,display,layer,editLights),selectable=lightMarker||logicMarker?e.editable:selectableObject(e,unlock);
   if(category==='terrainArt'&&design||shown==='hidden')continue;
   if(!e.mesh&&!logicMarker&&!selectable&&!(nativeWorld&&e.type==='Level_Entry')&&!['Wall_Set','Ocean_Map'].includes(e.type))continue;
   keep.add(e.id);changed=true;
   if(!group||group.userData.entry){group=new T.Group();group.userData.id=e.id;s.groups.set(e.id,group);s.root.add(group);}
   group.userData.category=category;group.userData.lightMarker=lightMarker;group.userData.logicMarker=logicMarker;
   group.userData.framingVisible=!lightMarker&&!logicMarker&&(gameplayObject(e)||framingTypes.has(e.type));
   group.visible=true;group.userData.faded=shown==='faded';
   const modifiable=canModify(e,display,layer,editLights);
   group.userData.selectable=modifiable&&(selectable||nativeWorld&&e.type==='Level_Entry'&&e.editable)&&(!world||(e.id>>>20)===900||e.id===level?.managedSpawnId);
   group.userData.support=modifiable&&(['Rock','Elevator_Platform','Lily','Rover'].includes(e.type)||e.type==='Inanimate'&&selectable);
   group.position.fromArray(e.position);group.quaternion.fromArray(e.rotation??[0,0,0,1]);group.scale.fromArray(e.scale??[1,1,1]);
   const water=waters.get(e.id);
   const signature=JSON.stringify([lightMarker,logicMarker,e.story?.size,e.mesh,e.materials,e.tint,e.type==='Promesst_Light'?beamEntityColor(e):undefined,e.nativeFlags,e.accessoryMask,e.nativeProperties?.find(p=>p.field.name==='inventory_flags')?.value,e.type==='Wall_Set'?terrainBoxes.get(e.id):null,water&&[water.id,water.x,water.y,water.z,water.width,water.height]]);
   if(group.userData.resource!==signature){
    group.userData.resource=signature;s.releaseGroup(group);
    const g=group;
    if(lightMarker){
     const marker=new T.Mesh(new T.SphereGeometry(.18,12,8),new T.MeshBasicMaterial({color:0xffd083}));
     marker.userData.ownedMaterial=true;
     g.add(marker);
    }else if(logicMarker){
     g.add(s.logicSprites.create(logicMarker));s.logicGroups.add(g);
     if(logicMarker==='dialogue'&&e.story?.size){
       const shape=new T.BoxGeometry(...e.story.size);
       const outline=new T.LineSegments(new T.EdgesGeometry(shape),new T.LineBasicMaterial({color:0xf7be87,transparent:true,opacity:.8,depthWrite:false}));
       shape.dispose();outline.userData.ownedMaterial=true;outline.raycast=()=>{};g.add(outline);
     }
    }else if(e.mesh&&!['Wall_Set','Ocean_Map'].includes(e.type)){
     void s.assets.entity(e).then((mesh:T.Mesh)=>{
      if(s.groups.get(e.id)!==g||g.userData.resource!==signature)return;
      const current=objectSync.current?.entities.get(e.id)??e;
      mesh.userData.native=true;g.add(mesh);g.userData.category=categoryOf(current);
      g.visible=visibility(current,latest.current.display,latest.current.layer)!=='hidden'&&!(g.userData.category==='terrainArt'&&latest.current.design);
      if(g.userData.category==='terrainArt'&&(Array.isArray(mesh.material)?mesh.material:[mesh.material]).some(material=>material.visible&&!material.transparent&&!(material as T.MeshStandardMaterial).wireframe)){
       g.userData.nativeTerrainMesh=mesh;
       s.refreshTerrainArt();
      }
      s.invalidatePickBox(g);s.fade(g);s.models.refresh();s.draw();
     }).catch((error:unknown)=>{
      setWarning('原生模型预览失败：'+String(error));
      if(s.groups.get(e.id)===g){g.add(new T.Mesh(new T.BoxGeometry(.8,.8,.8),new T.MeshBasicMaterial({color:0xe4ab85,wireframe:true})));s.draw();}
     });
    }else if(['Wall_Set','Ocean_Map'].includes(e.type)){
     const box=terrainBoxes.get(e.id)?.clone();
     if(water){
      const lower=new T.Vector3(water.x-.5,water.y-.5,water.z-.05),upper=new T.Vector3(water.x+water.width-.5,water.y+water.height-.5,water.z+.05);
      const bounds=new T.Box3(lower,upper),mesh=new T.Mesh(new T.BoxGeometry(...bounds.getSize(new T.Vector3()).toArray()),new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
      const inverse=g.quaternion.clone().invert();
      mesh.position.copy(bounds.getCenter(new T.Vector3())).sub(g.position).applyQuaternion(inverse);mesh.quaternion.copy(inverse);g.add(mesh);
     }else if(box&&!box.isEmpty()){
      box.min.add(new T.Vector3(-.5,-.5,-1));box.max.add(new T.Vector3(.5,.5,0));
      const mesh=new T.Mesh(new T.BoxGeometry(...box.getSize(new T.Vector3()).toArray()),new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
      mesh.position.copy(box.getCenter(new T.Vector3())).sub(g.position);g.add(mesh);
     }
    }else{
     const proxy=new T.Mesh(new T.OctahedronGeometry(.35),new T.MeshStandardMaterial({color:0xd5b778,transparent:true,opacity:.65}));
     proxy.position.z=.3;g.add(proxy);
    }
   }
   if(logicMarker)positionLogicMarker(group);
   s.fade(group);
  }
  for(const[id,g]of s.groups)if(!keep.has(id)&&!g.userData.entry){s.releaseGroup(g);s.root.remove(g);s.groups.delete(id);changed=true;}
  objectSync.current={engine:s,viewKey:props.viewKey,design,editLights,nativeWorld,worldId:world?.id,display,layer,terrain:level?.terrain,terrainBoxes,waters:level?.waters,camera:level?.camera,spawn:level?.managedSpawnId,entities};
  if(changed)s.models.refresh();
  perf.end(sync,'frame.sceneSync');s.draw();
  const timer=setTimeout(()=>{if(state.current===s)void s.assets.prune(s.scene).catch(()=>{});},1500);
  return()=>clearTimeout(timer);
 },[props.viewKey,props.level,props.design,props.world?.id,props.nativeWorld,props.display,props.layer,Boolean(props.lighting)]);
 useEffect(()=>{const s=state.current;if(!s)return;for(const o of [...s.arrayRoot.children]){const m=o as T.InstancedMesh;m.dispose();for(const mat of Array.isArray(m.material)?m.material:[m.material])mat.dispose();s.arrayRoot.remove(m);}if(props.arrayPreview.length){for(const id of props.selection){const source=s.groups.get(id)as T.Group|undefined;if(!source)continue;source.updateMatrixWorld(true);source.traverse(o=>{const mesh=o as T.Mesh;if(!mesh.isMesh)return;const materials=(Array.isArray(mesh.material)?mesh.material:[mesh.material]).map(m=>{return previewMaterial(m,.5);});const preview=new T.InstancedMesh(mesh.geometry,materials,props.arrayPreview.length);const matrix=new T.Matrix4();props.arrayPreview.forEach((offset,i)=>preview.setMatrixAt(i,matrix.makeTranslation(...offset).multiply(mesh.matrixWorld)));preview.instanceMatrix.needsUpdate=true;preview.computeBoundingSphere();s.arrayRoot.add(preview);});}}s.draw();},[props.arrayPreview,props.selection,props.level]);
 useEffect(()=>{const s=state.current;if(!props.picking&&s){setOverlap(null);s.disposeHelper(s.pickPreview);s.draw();}},[props.picking]);
 const terrainDisplayKey=JSON.stringify([props.display.mode,props.display.min,props.display.max,props.display.follow,props.display.upper,props.display.categories.terrain,props.display.categories.water,props.display.categories.background.visible,props.display.categories.terrainArt,props.design?undefined:props.display.objects]);
 useEffect(()=>{const s=state.current;if(!s)return;const sync=perf.begin();s.syncTerrain(collision);perf.end(sync,'frame.terrainSync');},[props.level?.terrain,props.level?.waters,props.level?.overview,props.design?undefined:props.level?.entities,props.design,collision,props.layer,terrainDisplayKey]);
 useEffect(()=>{
  const s=state.current;if(!s)return;
  const entries=props.world?.map.entries??[],keep=new Set(entries.map(entry=>entry.id));
  const visuals=new Map(props.level?.entities.filter(entity=>entity.type==='Level_Entry').map(entity=>[entity.id,entity]));
  const groupsByEntry=new Map<string,T.Group>(s.entryRoot.children.map((group:T.Group)=>[group.userData.entry,group]));
  function unindex(group:T.Group){if(s.groups.get(group.userData.id)===group)s.groups.delete(group.userData.id);}
  function release(group:T.Group){unindex(group);s.disposeHelper(group.getObjectByName('entry-label-and-marker')!);s.releaseGroup(group.getObjectByName('entry-native')!);s.entryRoot.remove(group);}
  for(const entry of entries){
    const id=props.level?.managedEntryIds?.[entry.id],entity=id===undefined?undefined:visuals.get(id);
    const size=entryModelSize(entity),modelKey=JSON.stringify([entity?.mesh,entity?.materials,entity?.tint,size]);
    const signature=JSON.stringify([entry.title,entry.levelId,modelKey]);
    let group=groupsByEntry.get(entry.id);
    if(group&&group.userData.signature!==signature){release(group);group=undefined;}
    if(!group){
      const view=new T.Group(),marker=new T.Group(),model=new T.Group();group=view;
      view.userData.entry=entry.id;view.userData.signature=signature;
      marker.name='entry-label-and-marker';model.name='entry-native';view.add(marker,model);
      const ring=new T.Mesh(new T.TorusGeometry(.41,.045,8,24),new T.MeshBasicMaterial({color:0xe9bd73,depthTest:false}));
      ring.name='ring';ring.position.z=.14;ring.renderOrder=110;marker.add(ring);
      const hitArea=new T.Mesh(new T.BoxGeometry(.76,.76,.28),new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
      hitArea.name='entry-hit-area';hitArea.position.z=.14;marker.add(hitArea);
      s.entryRoot.add(view);
      if(entity?.mesh){
        model.scale.setScalar(size);
        void s.assets.entity(entity).then((mesh:T.Mesh)=>{
          if(view.parent!==s.entryRoot)return;
          mesh.userData.native=true;model.add(mesh);view.userData.nativeReady=true;s.invalidatePickBox(view);
          ring.visible=!!view.userData.active||!entry.levelId;s.draw();
        }).catch((error:unknown)=>{if(view.parent===s.entryRoot)setWarning('入口模型预览失败：'+String(error));});
      }
    }
    if(group.userData.id!==id)unindex(group);
    group.userData.id=id;
    if(id!==undefined)s.groups.set(id,group);
    group.position.fromArray(entity?.position??[entry.x,entry.y,entry.z??0]);
    group.quaternion.fromArray(entity?.rotation??entry.rotation??[0,0,0,1]);
    group.scale.fromArray(entity?.scale??entry.scale??[1,1,1]);
    group.userData.selectable=id!==undefined&&!keyLocked(entryKey(entry.id),props.display);
    group.visible=props.display.categories.mechanism.visible&&keyVisible(entryKey(entry.id),props.display)&&heightVisibility(entry.z??0,props.display,props.layer)==='visible';
    const active=entry.id===props.selectedEntry||props.selectedEntries?.includes(entry.id);
    if(group.userData.active!==active)s.invalidatePickBox(group);
    group.userData.active=active;
    const label=group.getObjectByName('entry-name') as T.Sprite|undefined;
    if(entry.id===props.selectedEntry&&!label){
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=64;
      const ctx=canvas.getContext('2d')!;
      ctx.fillStyle='#172027dd';ctx.fillRect(0,0,512,64);ctx.font='28px Microsoft YaHei';ctx.textAlign='center';
      ctx.fillStyle=entry.levelId?'#f1d2a0':'#f4b09a';ctx.fillText((entry.title||'未关联入口').slice(0,22),256,42);
      const tex=new T.CanvasTexture(canvas),sprite=new T.Sprite(new T.SpriteMaterial({map:tex,depthTest:false,transparent:true}));
      sprite.name='entry-name';sprite.raycast=()=>{};
      sprite.material.userData.ownedTexture=tex;sprite.scale.set(3.2,.4,1);sprite.position.z=Math.max(.85,size*.8);sprite.renderOrder=115;
      group.getObjectByName('entry-label-and-marker')!.add(sprite);s.invalidatePickBox(group);
    }else if(entry.id!==props.selectedEntry&&label){
      label.removeFromParent();label.material.map?.dispose();label.material.dispose();s.invalidatePickBox(group);
    }
    const ring=group.getObjectByName('ring') as T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>;
    ring.visible=!!active||!entry.levelId||!group.userData.nativeReady;ring.scale.setScalar(active?1.25:1);
    ring.material.color.setHex(active?0xffedb6:entry.levelId?0xe9bd73:0xf19a83);
  }
  for(const [key,group] of groupsByEntry)if(!keep.has(key))release(group);
  s.draw();
 },[props.world?.map.entries,props.level?.entities,props.level?.managedEntryIds,props.selectedEntry,props.selectedEntries,props.display,props.layer]);
 useEffect(()=>{state.current?.markAssociationCandidates(props.associationCandidates);},[props.associationCandidates,props.level,props.display,props.layer,props.world?.map.entries]);
 useEffect(()=>{const s=state.current;if(!s)return;s.transform.detach();if(interactionOwned){s.draw();return;}if(props.cameraRegionsEditing){s.outlines.setObjects([]);const g=s.regions.children.find((g:T.Object3D)=>g.userData.cameraRegion===props.cameraRegionId);if(g&&['translate','scale'].includes(props.tool)){s.transform.attach(g);s.transform.setMode(props.tool);}s.draw();return;}const selected=selection.map(id=>s.groups.get(id)as T.Group).filter((g:T.Group)=>Boolean(g?.visible));if(!s.selectedArrow){s.selectedArrow=new T.ArrowHelper(new T.Vector3(1,0,0),new T.Vector3(),1.4,0xf1cd89,.25,.12);s.scene.add(s.selectedArrow);}s.selectedArrow.visible=selected.length===1&&!selected[0].userData.entry&&!selected[0].userData.lightMarker;if(selected.length===1){const g=selected[0],e=props.level?.entities.find(e=>e.id===g.userData.id),yaw=(e?.yaw??0)*Math.PI/180;s.selectedArrow.position.copy(g.position).add(new T.Vector3(0,0,.15));s.selectedArrow.setDirection(e?.type==='Gate'?new T.Vector3(...gateEntityDirection(e)):e?.type==='Promesst_Light'?new T.Vector3(...beamDirection(beamEntityMount(e),e.yaw).vector):new T.Vector3(Math.cos(yaw),Math.sin(yaw),0));}s.outlines.setObjects(selected);if(transformModes.includes(props.tool)&&(props.tool==='translate'||!selection.includes(props.level?.managedSpawnId??-1))){if(selected.length===1&&selected[0].userData.selectable)s.transform.attach(selected[0]);else if(selected.length>1&&selected.every(g=>g.userData.selectable)&&props.tool!=='scale'){const center=new T.Vector3();selected.forEach(g=>center.add(g.position));center.divideScalar(selected.length);if(snap&&props.tool!=='translate')center.round();s.pivot.position.copy(center);s.pivot.rotation.set(0,0,0);s.pivot.scale.set(1,1,1);s.transform.attach(s.pivot);}s.transform.setMode(props.tool);}perf.selectionPhase(props.selection,'select.highlight');s.draw();},[selection,props.level,props.world?.map.entries,props.design,props.tool,snap,unlock,props.display,props.layer,props.cameraRegionsEditing,props.cameraRegionId,props.cameraConfig,interactionOwned,Boolean(props.lighting)]);
 useEffect(()=>{const s=state.current;if(s){s.grid.visible=gridVisible;s.draw();}},[gridVisible]);
 useEffect(()=>{const s=state.current;if(s){setTerrainGrid(s.terrainRoot,terrainLines);s.draw();}},[terrainLines]);
 useEffect(()=>{const s=state.current;if(!s)return;const gameplay=props.selection.some(id=>!['Inanimate','Decal'].includes(props.level?.entities.find(e=>e.id===id)?.type??''));s.transform.setTranslationSnap(props.cameraRegionsEditing?(gameplay?1:snap?props.placementPreferences.step:null):null);s.transform.setRotationSnap(gameplay?Math.PI/2:snap?props.placementPreferences.rotationStep*Math.PI/180:null);s.transform.setScaleSnap(snap?.1:null);},[snap,props.selection,props.level,props.placementPreferences.step,props.placementPreferences.rotationStep,props.placementPreferences.profile,props.cameraRegionsEditing]);
 useEffect(()=>{const s=state.current;if(!s||!props.level)return;s.disposeHelper(s.links);drawRelations(s.links,props.level,props.selection,props.showRelations?props.relationScope:'selected',props.display,props.layer);s.draw();},[props.selection,props.level,props.showRelations,props.relationScope,props.display,props.layer]);
 useEffect(()=>{const s=state.current;if(!s)return;s.cancel();setNavigation('all');setNavigationPage(0);setBookmarks(readPref('bookmarks:'+props.viewKey,{}));const key=props.viewKey;return()=>{const m=s.editingMemory();cameraMemory.set(key,m);writePref('camera:'+key,m);};},[props.viewKey]);

 useEffect(()=>{const s=state.current;if(!s)return;s.cancelWaterGesture();s.draw();},[props.viewKey,props.tool,props.waterBrush?.id,props.waterBrush?.mode,props.waterBrush?.direction,props.waterBrush?.shape,props.waterReason]);
 useEffect(()=>{const s=state.current;if(!s)return;const waters=props.waterBrush?.showArrows===false||!props.display.categories.water.visible?[]:(props.level?.waters??[]).filter(w=>!props.display.objects?.[`entity:${w.id}`]?.hidden&&heightVisibility(w.gridZ??w.z,props.display,props.layer)!=='hidden');s.waterOverlay.updateAll(waters,props.level?.terrain);s.draw();},[props.level?.waters,props.level?.terrain,props.waterBrush?.showArrows,props.display,props.layer]);
 useEffect(()=>{state.current?.streamRange();},[props.nativeWorld,props.viewKey,props.display.mode,props.display.min,props.display.max,props.display.follow,props.display.mode==='current'?props.layer:undefined,props.display.categories.background.visible,props.display.categories.terrainArt?.visible,props.display.categories.effects?.visible,props.display.categories.helpers.visible,props.design]);
 const tc=props.terrainControls;
 useEffect(()=>{
   const s=state.current;
   if(!s||props.tool!=='block'||!tc?.cells.length)return;
   const mesh=new T.InstancedMesh(new T.BoxGeometry(1.015,1.015,1.015),new T.MeshBasicMaterial({color:0x31dec1,transparent:true,opacity:.36,depthWrite:false}),tc.cells.length);
   const m=new T.Matrix4();
   tc.cells.forEach(([x,y,z],i)=>mesh.setMatrixAt(i,m.makeTranslation(x,y,z+.5)));
   s.scene.add(mesh);s.draw();
   return ()=>{s.scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();mesh.dispose();s.draw();};
 },[tc?.cells,props.tool,props.viewKey]);
 const initialFit=useRef('');useEffect(()=>{if(props.level&&initialFit.current!==props.viewKey){initialFit.current=props.viewKey;state.current?.loadCamera(props.viewKey);}},[props.level,props.viewKey]);
 useEffect(()=>{state.current?.fit();},[props.fitKey]);useEffect(()=>{void state.current?.setGhost(props.placing?.key??props.entryPreviewKey??'');},[props.placing?.key,props.entryPreviewKey]);useEffect(()=>{const s=state.current;if(s){s.ghost.rotation.z=(props.placing?.yaw??0)*Math.PI/180;if(props.placing||props.entryPreviewKey)s.refreshGhost();if(!props.placing&&!terrainTools.includes(props.tool)&&!['entry','spawn'].includes(props.tool)){s.ghost.visible=false;s.disposeHelper(s.footprint);setMessage('');}s.draw();}},[props.placing,props.tool]);
 useEffect(()=>{const s=state.current;if(!s)return;for(const id of props.selection){const e=props.level?.entities.find(e=>e.id===id),g=s.groups.get(id);if(e&&g){if(e.position)g.position.fromArray(e.position);g.quaternion.fromArray(e.rotation??[0,0,0,1]);g.scale.fromArray(e.scale??[1,1,1]);}}for(const op of props.draft??[])if(op.kind==='transform'){const g=s.groups.get(op.id);if(g){if(op.position)g.position.fromArray(op.position);if(op.rotation)g.quaternion.fromArray(op.rotation);if(op.scale)g.scale.fromArray(op.scale);}}s.draw();},[props.draft]);
 const roomNavigation=useMemo(()=>props.level?screenNavigation(props.level,props.cameraConfig,props.cameraPlan,props.layer,navigationPage):{rooms:[],total:0,page:0,pages:0,offset:0},[props.level,props.cameraConfig,props.cameraPlan,props.layer,navigationPage]),rooms=roomNavigation.rooms;
 const navigationValue=navigation.startsWith('room:')&&!rooms.some(r=>'room:'+r.key===navigation)?'all':navigation;
 useEffect(()=>{const s=state.current;if(!s)return;if(props.cameraRegionsEditing)s.transform.detach();s.disposeHelper(s.regions);for(const original of props.level?.camera?.regions??[]){const r=regionPreview(original,props.cameraConfig);if(!props.cameraRegionsEditing&&Math.abs(r.position[2]-props.layer)>Math.abs(r.extents[2]))continue;const group=new T.Group(),active=r.id===props.cameraRegionId,color=active?0xf1cd89:r.category==='height-lock'?0x99bcca:r.category==='limiter'?0xe49b83:0x8ca0bd;group.position.fromArray(r.position);group.scale.set(...r.extents.map(n=>Math.max(.05,Math.abs(n))*2)as Vec3);group.userData.cameraRegion=r.id;const line=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1,1,1)),new T.LineBasicMaterial({color,transparent:true,opacity:props.cameraRegionsEditing?.85:.25,depthTest:false}));line.renderOrder=100;group.add(line);if(props.cameraRegionsEditing){const pick=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color,transparent:true,opacity:active?.06:.015,depthWrite:false,side:T.DoubleSide}));group.add(pick);}s.regions.add(group);}if(props.cameraProbe&&props.cameraRegionsEditing){const sphere=new T.Mesh(new T.SphereGeometry(.22,12,8),new T.MeshBasicMaterial({color:0xffdb83,depthTest:false}));sphere.position.fromArray(props.cameraProbe);sphere.renderOrder=130;sphere.userData.probe=true;s.regions.add(sphere);}if(props.cameraRegionsEditing){const selected=s.regions.children.find((g:T.Object3D)=>g.userData.cameraRegion===props.cameraRegionId);if(selected&&['translate','scale'].includes(props.tool)){s.transform.attach(selected);s.transform.setMode(props.tool);}}s.draw();},[props.layer,props.level?.camera,props.cameraRegionsEditing,props.cameraRegionId,props.cameraConfig,props.tool]);

 useEffect(()=>{const s=state.current;if(!s)return;let marker=s.regions.children.find((g:T.Object3D)=>g.userData.probe);if(props.cameraProbe&&props.cameraRegionsEditing){if(!marker){marker=new T.Mesh(new T.SphereGeometry(.22,12,8),new T.MeshBasicMaterial({color:0xffdb83,depthTest:false}));marker.userData.probe=true;marker.renderOrder=130;s.regions.add(marker);}marker.position.fromArray(props.cameraProbe);}else if(marker){s.regions.remove(marker);(marker as T.Mesh).geometry.dispose();((marker as T.Mesh).material as T.Material).dispose();}s.draw();},[props.cameraProbe,props.cameraRegionsEditing]);
 useEffect(()=>{state.current?.refreshGhost();},[props.terrainPreferences,props.terrainPlacement?.floor,props.terrainPlacement?.wall,props.terrainPalette?.floor,props.terrainPalette?.wall]);
 useEffect(()=>{const s=state.current;if(!s)return;const m=props.mousePreferences;s.controls.rotateSpeed=m.rotateSpeed;s.controls.panSpeed=m.panSpeed;s.controls.zoomSpeed=m.zoomSpeed*(m.invertWheel?-1:1);s.controls.mouseButtons.MIDDLE=m.rotate==='middle'?T.MOUSE.ROTATE:m.pan==='middle'?T.MOUSE.PAN:null;s.controls.mouseButtons.RIGHT=m.rotate==='right'?T.MOUSE.ROTATE:m.pan==='right'?T.MOUSE.PAN:null;},[props.mousePreferences]);
 useEffect(()=>{if(planeRequest.current===props.workplaneRequest)return;planeRequest.current=props.workplaneRequest;const s=state.current;if(s){props.onLayer(Math.round(s.ghost.position.z));props.onHeightMode('locked');}},[props.workplaneRequest]);
 useEffect(()=>{const s=state.current;if(!s)return;for(const root of [s.ghost,s.rectangleRoot,s.copyRoot])root.traverse((o:T.Object3D)=>{const mesh=o as T.Mesh;if(mesh.material)for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material])if(mat.transparent)setPreviewOpacity(mat,props.placementPreferences.opacity);});s.draw();},[props.placementPreferences.opacity]);
 useEffect(()=>{if(props.keyboardBlocked){state.current?.cancel();setObjectMenu(null);}},[props.keyboardBlocked]);
 const restricted=props.selection.some(id=>['Wall_Set','Ocean_Map'].includes(props.level?.entities.find(e=>e.id===id)?.type??''));
 useEffect(()=>{setAdoptionIssue(state.current?.adoptReason()??'正在读取视角');},[props.level?.camera,props.cameraConfig,props.cameraId,props.cameraEditing]);
 useEffect(()=>{const l=props.level,key=props.viewKey,signature=JSON.stringify(props.cameraConfig);if(!props.blankScene||!l||l.camera?.perScreen||l.camera?.controls.filter(c=>!c.overview).length!==1||l.camera?.regions.length){boundsMemory.current=null;setCameraWarning(false);return;}const box=terrainBounds(l),old=boundsMemory.current;if(!old||old.key!==key||old.signature!==signature){boundsMemory.current={key,signature,box};setCameraWarning(false);return;}if(!box.isEmpty()&&!old.box.containsBox(box)){old.box.union(box);const c=selectedPlayCamera(l,props.cameraId),frame=c&&cameraFrame(l,props.cameraConfig,c.id),el=host.current;if(frame&&el&&!fitsFrame(box,frame,framingRect(el.clientWidth,el.clientHeight,cameraRatio).aspect))setCameraWarning(true);}},[props.viewKey,props.blankScene,props.level?.terrain,props.cameraConfig,cameraRatio]);
 function navigate(key:string){const s=state.current;if(!s)return;s.cancel();if(key==='all'){s.restoreFree();s.fit(false);}else if(key.startsWith('camera:'))s.nativeCamera(Number(key.slice(7)));else if(key.startsWith('bookmark:')){s.restoreFree();s.loadMemory(bookmarks[key.slice(9)]);}else{const r=rooms.find(r=>'room:'+r.key===key);if(r){const c=selectedScreenCamera(props.level?.camera,props.cameraConfig,props.cameraId);if(c){props.onLayer(r.z);s.nativeCamera(c.id,[r.column,r.row]);}}}setNavigation(key);}
 return <div className={"s-viewport "+(moreTools?"s-more-tools ":"")+(props.cameraEditing?"s-lens-editing":"")}><div className="s-viewport-toolbar"><button className="s-more-toggle" aria-expanded={moreTools} onClick={()=>setMoreTools(v=>!v)}>{uiText("更多工具")}</button>{loopBounds&&props.level?.topology?.wrapping&&!props.cameraEditing&&<span className="s-loop-label">{uiText("原生循环 ")}{props.level.topology.size[0]}×{props.level.topology.size[1]}{uiText(" · Z 不循环")}</span>}
  <div className="s-tool-group">{(['select','translate','rotate','scale']as const).map((tool,i)=><IconButton key={tool} icon={['select','move','rotate','scale'][i]} label={['选择 (Q)','移动操纵柄 (W)','旋转操纵柄 (E) · R 快转 / Shift+R 反向','缩放操纵柄 (T)'][i]+(restricted&&i>1?' · 原生地形请修改尺寸':props.selection.length>1&&tool==='scale'?' · 多选缩放请逐项修改':'')} active={props.tool===tool&&!props.placing} disabled={restricted&&i>1||props.selection.length>1&&tool==='scale'} onClick={()=>state.current?.useTool(tool)}/>)}</div>
  <div className="s-tool-group"><IconButton icon="scale" label="地形面拉伸 · 先框选局部面，再沿法线或输入层数" active={props.tool==='extrude'} disabled={Boolean(props.world)||props.display.categories.terrain.locked} onClick={()=>state.current?.useTool('extrude')}/><IconButton icon="marquee" label="框选物件 (B) · 从任意位置开始" active={props.tool==='marquee'} onClick={()=>state.current?.useTool(props.tool==='marquee'?'select':'marquee')}/><IconButton icon="deleteRect" label="框选删除 · 红色预览，松手删除" active={props.tool==='deleteRect'} onClick={()=>state.current?.useTool(props.tool==='deleteRect'?'select':'deleteRect')}/></div>
  <div className="s-tool-group s-primary-tools"><IconButton icon="ruler" label="量尺 · 单击两个格子测距" active={ruler} disabled={!props.level||props.cameraEditing||props.cameraRegionsEditing||interactionOwned||props.keyboardBlocked} onClick={()=>{if(ruler){setRuler(false);return;}props.onCancel();state.current?.restoreFree();setRuler(true);}}/><button type="button" className={'s-quick-turn'+(props.quickTurnStep===45?' active':'')} aria-pressed={props.quickTurnStep===45} title={uiText('R 快转步长 · 在 90° 和 45° 之间切换')} aria-label={uiText('R 快转步长 · 在 90° 和 45° 之间切换')} onClick={()=>setPreference('quickTurnStep',props.quickTurnStep===45?90:45)}>{props.quickTurnStep??90}°</button></div><DecorationsControl value={props.display} onChange={props.onDisplay} onMode={props.onDecorationMode} disabled={!props.level||props.keyboardBlocked}/><IconButton icon="pin" label="显示逻辑标记" active={props.display.categories.logic.visible} disabled={!props.level||props.keyboardBlocked} onClick={()=>{const {categories}=props.display;props.onDisplay({...props.display,categories:{...categories,logic:{...categories.logic,visible:!categories.logic.visible}}});}}/>{props.level&&screenLayout(props.level,props.cameraConfig).enabled&&<ScreenDisplayControl height={boundaryHeight} layer={props.layer} onHeight={changeBoundaryHeight} visible={showScreenLines} locked={screenLocked} onVisible={value=>{writePref('screenLinesToolbar',value);setShowScreenLines(value);}} onLocked={value=>{writePref('screenSelectionLocked',value);setScreenLocked(value);}}/>}<div className="s-tool-group"><IconButton icon="magnet" label="格子吸附（装饰可用 Shift 临时关闭）" active={snap} onClick={()=>setSnap(v=>!v)}/><IconButton icon="refresh" label="显示原生循环边界 · X/Y 首尾相接，Z 不循环" active={loopBounds&&Boolean(props.level?.topology?.wrapping)} disabled={!props.level?.topology?.wrapping} onClick={()=>setLoopBounds(v=>{writePref('loopBounds077',!v);return!v;})}/><IconButton icon="cube" label="碰撞格" active={collision} onClick={()=>setCollision(v=>!v)}/><IconButton icon="eye" label={props.design?'地形显示：设计网格，点击切换原生材质':'地形显示：原生材质，点击切换设计网格'} active={!props.design} disabled={props.display.decorationMode} onClick={()=>props.onDesign(!props.design)}/></div>
  <div className="s-tool-group"><IconButton icon="expand" label="整关总览" onClick={()=>navigate('all')}/><IconButton icon="target" label="聚焦选中 / 适应关卡 (F)" onClick={()=>state.current?.fit()}/><IconButton icon="floor" label="俯视图" onClick={()=>{const s=state.current;if(s){s.restoreFree();const distance=s.camera.position.distanceTo(s.controls.target);s.camera.up.set(0,0,1);s.camera.position.copy(s.controls.target).add(new T.Vector3(0,-.001,distance));s.controls.update();s.draw();}}}/></div>
 {!props.cameraEditing&&<TerrainPaletteControls defaults={props.terrainPalette} onDefaults={props.onTerrainPalette} brushColor={props.terrainPaintColor} onColor={props.onTerrainPaintColor} active={props.tool==='tint'} disabled={props.keyboardBlocked||layoutEditing||Boolean(coordinatePicking)||Boolean(props.terrainColorIssue)} disabledReason={layoutEditing?uiText("请先完成分屏布局"):props.terrainColorIssue} onTool={()=>{props.onCancel();props.onTool(props.tool==='tint'?'select':'tint');}}/>}{tc&&!props.cameraEditing&&<>
     <button type="button" aria-pressed={props.tool==='block'} disabled={props.keyboardBlocked||layoutEditing||!!props.terrainColorIssue||!!coordinatePicking}
      title={uiText('单击或拖框选地形，Shift 加选')} onClick={()=>{props.onCancel();props.onSelect([]);props.onTool(props.tool==='block'?'select':'block');}}>{uiText('地形块')}</button>
     {props.tool==='block'&&<>
      <button onClick={()=>tc.setWholeBlock(!tc.wholeBlock)}>{tc.wholeBlock?uiText('按块选择'):uiText('逐格选择')} · {tc.cells.length}</button>
      {(['X','Y','Z'] as const).map((a,i)=><label key={a}>{a}<input type="number" style={{width:54}} defaultValue={Number.isFinite(tc.offset[i])?tc.offset[i]:''} onChange={e=>{const v=[...tc.offset] as Vec3;v[i]=e.target.valueAsNumber;tc.setOffset(v);}}/></label>)}
      {(['move','copy','delete','merge','split'] as const).map((action,i)=><button key={action} disabled={!tc.cells.length||props.keyboardBlocked} onClick={()=>tc.apply(action)}>{uiText(['移动','复制','删除','合并','拆分'][i])}</button>)}
     </>}
     {(props.tool==='tint'||props.tool==='material')&&<button aria-pressed={tc.wholeCell} onClick={()=>tc.setWholeCell(!tc.wholeCell)}>{tc.wholeCell?uiText('整格（六面）'):uiText('单面')}</button>}
    </>}{!props.cameraEditing&&<><IconButton icon="brush" label={uiText('刷材质')} active={props.tool==='material'} disabled={props.keyboardBlocked||layoutEditing||Boolean(coordinatePicking)||Boolean(props.terrainColorIssue)} onClick={()=>{props.onCancel();props.onTool(props.tool==='material'?'select':'material');}}/>{props.tool==='material'&&<TerrainMaterialSelect label={uiText('笔刷材质')} value={props.materialBrush.value} onChange={props.materialBrush.onChange} disabled={Boolean(props.terrainColorIssue)}/>}</>}{terrainTools.includes(props.tool)&&<TerrainControls value={props.terrainPreferences} onChange={props.onTerrainPreferences} world={!!props.world&&props.world.version!==4}/>}{!props.cameraEditing&&<button className="s-camera-adopt" aria-label={uiText("采用当前视角")} disabled={props.keyboardBlocked||!!adoptionIssue} title={adoptionIssue||uiText("将自由视角保存为游戏镜头，可一步撤销")} onClick={()=>state.current?.adopt()}>{uiText("采用当前视角")}</button>}{props.extras}</div><div className="s-navigation-bar"><IconButton icon="flow" label="显示所有可见水域流向" active={props.waterBrush?.showArrows!==false} onClick={()=>props.onWaterBrush?.({showArrows:props.waterBrush?.showArrows===false})}/><IconButton icon="grid" label="地形表面格线" active={terrainLines} onClick={()=>setTerrainLines(v=>{writePref('terrainLines0714',!v);return!v;})}/><IconButton icon="grid" label="显示固定网格（不跟随鼠标）" active={gridVisible} onClick={()=>setGridVisible(v=>{writePref('fixedGrid075',!v);return!v;})}/><details className="s-align-menu"><summary>{uiText("对齐")}</summary><div><button disabled={props.cameraEditing} onClick={()=>state.current?.viewAlign()}>{uiText("最近轴向")}</button><button disabled={props.cameraEditing} onClick={()=>state.current?.alignFace()}>{uiText("对准地形面…")}</button><button disabled={props.cameraEditing} onClick={()=>state.current?.projection()}>{uiText("透视／正交")}</button><button onClick={()=>state.current?.previousView()}>{uiText("返回上一视角")}</button><label>{uiText("旋转角度")}<input type="number" min="1" max="360" value={rotationStep} onChange={e=>setRotationStep(Number(e.target.value))}/></label>{['X','Y','Z'].map((a,i)=><div key={a}>{a}{[-1,1].map(sign=><button key={sign} onClick={()=>props.cameraEditing?state.current?.lensRotate?.(i,sign*rotationStep):state.current?.viewRotate(i,sign*rotationStep)}>{sign>0?'+':'−'}{rotationStep}°</button>)}</div>)}</div></details><select aria-label={uiText("相机与分区导航")} title={uiText("选择镜头或分屏查看实际构图；双击镜头清单或选屏后编辑可修改取景")} value={navigationValue} onChange={e=>navigate(e.target.value)}><option value="all">{uiText("自由编辑 · 全关")}</option>{rooms.map(r=><option value={'room:'+r.key} key={r.key}>{uiText("分屏构图 ")}{r.index+1}{uiText(" · 第")}{r.columnNumber}{uiText("列 / 第")}{r.rowNumber}{uiText("行")}</option>)}{props.level?.camera?.controls.map(c=><option value={'camera:'+c.id} key={c.id}>{c.overview?uiText("总览构图参考"):uiText("镜头构图参考")} · {c.name} · Z{Math.round(c.position[2])}</option>)}{Object.keys(bookmarks).map(k=><option value={'bookmark:'+k} key={k}>{uiText("书签 · ")}{k}</option>)}</select>{roomNavigation.total>0&&<span className="s-muted" aria-label={uiText("自由定位分屏数量")}>{roomNavigation.total}{uiText(" 屏")}</span>}{roomNavigation.pages>1&&<><button aria-label={uiText("上一页分屏定位")} disabled={roomNavigation.page===0} onClick={()=>setNavigationPage(roomNavigation.page-1)}>‹</button><span className="s-muted">{roomNavigation.page+1}/{roomNavigation.pages}</span><button aria-label={uiText("下一页分屏定位")} disabled={roomNavigation.page+1===roomNavigation.pages} onClick={()=>setNavigationPage(roomNavigation.page+1)}>›</button></>}<IconButton icon="pin" label="保存当前编辑视角书签" onClick={()=>{const key='视角 '+(Object.keys(bookmarks).length+1),next={...bookmarks,[key]:state.current?.memory()};setBookmarks(next);writePref('bookmarks:'+props.viewKey,next);}}/>{rectangle&&<><span className="s-muted">{uiText("铺设间距")}</span>{([0,1]as const).map(a=><label key={a}>{'XY'[a]}<input aria-label={uiText("铺设间距 {0}", 'XY'[a])} type="number" min="1" max="128" value={spacing[a]} onChange={e=>{const next=spacing.map((n,i)=>i===a?Math.max(1,Math.min(128,Math.round(Number(e.target.value)))):n)as[number,number];setSpacing(next);if(props.placing)setPreference('spacing:'+props.placing.key,next);props.onPlacementPreferences({...props.placementPreferences,spacing:next});}}/></label>)}</>}</div>
 <ViewCube controlRef={directionControl} getCamera={()=>state.current?.camera??null} disabled={props.keyboardBlocked||!!rectanglePicker?.active} reason={direction=>props.cameraEditing&&!coordinatePicking?(state.current?.lensDirectionReason?.(direction)??'镜头正在准备'):''} onDirection={direction=>{if(props.cameraEditing&&!coordinatePicking)state.current?.lensAlign?.(direction);else if(direction.filter(Boolean).length===1){const axis=direction.findIndex(Boolean);state.current?.viewAlign(axis,direction[axis]);}else state.current?.viewCorner(direction);}}/>{cameraWarning&&<div className="s-camera-warning"><span>{uiText("地形扩大，部分范围超出主镜头")}</span><button onClick={()=>state.current?.refitGameCamera()}>{uiText("重新框住")}</button><button onClick={()=>setCameraWarning(false)}>{uiText("忽略")}</button></div>}{props.tool==='extrude'&&<div className="s-extrude079"><label>{uiText("选面 ")}<select value={faceMode} onChange={e=>{state.current?.cancel();setFaceMode(e.target.value as typeof faceMode);}}><option value="local">{uiText("局部矩形")}</option><option value="connected">{uiText("整个连续面")}</option></select></label><span>{faceCount}{uiText(" 格")}</span><label>{uiText("层数 ")}<input type="number" min={-128} max={128} step={1} value={faceDepth} onChange={e=>{const v=Number(e.target.value);setFaceDepth(v);state.current?.previewDepth(v);}} onKeyDown={e=>{if(e.key==='Enter')state.current?.commitDepth(faceDepth);if(e.key==='Escape')state.current?.cancel();e.stopPropagation();}}/></label><button onClick={()=>state.current?.commitDepth(faceDepth)}>{uiText("确认拉伸")}</button></div>}<div className="s-operation079"><strong>{props.overlapMode?uiText("重叠选择"):props.picking?uiText("关联目标"):props.placing?uiText("连续放置"):props.cameraEditing?uiText("编辑镜头"):props.tool==='water'?uiText("水流绘制"):props.tool==='extrude'?uiText("地形拉伸"):props.tool==='material'?uiText('刷材质'):props.tool==='block'?uiText('地形块'):props.tool==='tint'?uiText("地形刷色"):props.tool==='select'?uiText("选择"):props.tool}</strong>{props.selection.length}{uiText(" 项 · ")}{planeChoice.toUpperCase()} · {props.heightMode==='surface'?uiText("鼠标落面"):uiText("锁定 Z {0}", props.layer)}{uiText(" · Esc 取消")}</div>{overlap&&<div className="s-overlap079" style={{left:Math.max(0,overlap.x),top:Math.max(0,overlap.y)}}><strong>{uiText("选择重叠物件")}</strong>{overlap.keys.map(key=>{const entry=key.startsWith('entry:')?props.world?.map.entries.find(v=>entryKey(v.id)===key):undefined,id=Number(key.slice(7)),e=entry?undefined:props.level?.entities.find(v=>v.id===id);return <button key={key} onMouseEnter={()=>state.current?.highlightCandidate(key)} onFocus={()=>state.current?.highlightCandidate(key)} onClick={()=>{if(props.picking)props.onAssociationPick?.(key);else if(entry)props.onEntry?.(entry.id);else props.onSelect([id]);setOverlap(null);state.current?.highlightCandidate();props.onOverlapEnd();}}>{entry?uiText("{0} · 关卡入口", entry.title):String(e?.nativeProperties?.find(p=>p.field.name==='entity_name')?.value||e?.type)+' #'+id} · Z {entry?0:e?.position?.[2]}</button>;})}{!overlap.keys.length&&<p>{uiText("此处没有可选物件")}</p>}<button onClick={()=>{setOverlap(null);state.current?.highlightCandidate();props.onOverlapEnd();}}>{uiText("取消")}</button></div>}<div className="s-three-host" ref={host} aria-label={uiText("三维关卡编辑视口")}>{ruler?<div className="s-grid-measure">
   <strong>{!measurement?uiText('量尺 · 选择起点'):measurement.fixed?uiText('量尺 · 单击开始新测量'):uiText('量尺 · 选择终点')}</strong>
   {measurement&&<><span>{uiText('距离 {0} 格',Number(measurement.distance.toFixed(3)))}</span><span>{measurement.delta.map((value,i)=>'Δ'+'XYZ'[i]+' '+(value>0?'+':'')+value).join(' · ')}</span></>}
  </div>:terrainMeasure&&<div className={'s-grid-measure'+(terrainMeasure.issue?' s-warning':'')}><strong>{terrainMeasure.size.join(' × ')}</strong>
   {terrainMeasure.count!==undefined&&<span>· {terrainMeasure.count===terrainMeasure.size.reduce((a,b)=>a*b,1)?uiText('{0} 格',terrainMeasure.count):uiText('影响 {0} 格',terrainMeasure.count)}</span>}{terrainMeasure.issue&&<span>{uiMessage(terrainMeasure.issue)}</span>}
  </div>}{marquee&&<div className={'s-marquee '+(marquee.danger?'danger':'')} style={{left:marquee.x,top:marquee.y,width:marquee.w,height:marquee.h}}/>}</div>{!coordinatePicking&&props.cameraEditing&&props.level&&<CameraWorkshop onRoomChange={props.onCameraRoom} entry={props.cameraEditSource==='screen'?screenEntry:undefined} ratio={cameraRatio} onRatio={v=>{setCameraRatio(v);writePref('cameraRatio0710',v);state.current?.draw();}} editing onClose={()=>{setScreenEntry(undefined);props.onTool('select');}} selectedId={props.cameraId} onSelect={props.onCameraId} level={props.level} config={props.cameraConfig} selection={props.selection} viewKey={props.viewKey} getScene={()=>state.current} onDraft={props.onCameraDraft} onCommit={props.onCameraCommit} blocked={props.keyboardBlocked}/>} {layoutEditing&&!coordinatePicking&&props.level&&<ScreenLayoutEditor plan={props.cameraPlan} getScene={()=>state.current} level={props.level} config={props.cameraConfig} cameraId={props.cameraId} viewKey={props.viewKey} layer={props.layer} boundaryZ={boundaryHeight??props.layer} onBoundaryZ={changeBoundaryHeight} onCommit={(c,p)=>p?props.onCameraLayoutCommit(c,p):props.onCameraCommit(c)} onClose={()=>setLayoutEditing(false)} blocked={props.keyboardBlocked} onEdit={editScreen}/>}{props.level&&screenLayout(props.level,props.cameraConfig).enabled&&showScreenLines&&(!props.cameraEditing||props.cameraEditSource==='screen')&&!coordinatePicking&&!layoutEditing&&<ScreenGridOverlay editingRoom={props.cameraEditing&&props.cameraEditSource==='screen'?props.cameraRoom:undefined} onLayout={()=>window.dispatchEvent(new Event('sstar:camera-layout'))} enabled={!ruler&&(!screenLocked||props.cameraEditing&&props.cameraEditSource==='screen')&&!!props.onEditCamera&&!props.keyboardBlocked&&!props.placing&&!props.sampling&&!props.picking&&!props.overlapMode&&!props.arrayPreview.length&&!props.cameraRegionsEditing&&(props.tool==='select'||props.cameraEditing&&props.cameraEditSource==='screen')} onSelect={()=>props.onSelect([])} onEdit={editScreen} getScene={()=>state.current} level={props.level} config={props.cameraConfig} plan={props.cameraPlan} cameraId={props.cameraId} layer={props.layer} boundaryZ={boundaryHeight??props.layer} viewKey={props.viewKey}/>}<RectanglePickerSurface getScene={()=>state.current} viewKey={props.viewKey} blocked={props.keyboardBlocked}/><PointPickerSurface getScene={()=>state.current} viewKey={props.viewKey} blocked={props.keyboardBlocked}/> {objectMenu&&<div className="s-object-menu07" style={{left:objectMenu.x,top:objectMenu.y+70}}><button onClick={()=>{if(objectMenu.id!==undefined)props.onSelect([objectMenu.id]);setObjectMenu(null);}}>{uiText("选择")}</button><button onClick={()=>{if(objectMenu.id!==undefined)props.onDuplicateMove([objectMenu.id],[1,0,0]);setObjectMenu(null);}}>{uiText("复制")}</button><button onClick={()=>{if(objectMenu.id!==undefined)props.onDelete(props.selection.includes(objectMenu.id)?props.selection:[objectMenu.id]);if(objectMenu.entry)props.onEntryDelete?.(objectMenu.entry);setObjectMenu(null);}}>{uiText("删除")}</button><button onClick={()=>setObjectMenu(null)}>{uiText("关闭")}</button></div>}<div className="s-viewport-note"><span className={warning?'s-warning':''} title={uiMessage(warning)}>{axisLock!==null&&<b>{uiText("锁定 ")}{'XYZ'[axisLock]}{uiText(" 轴 · ")}</b>}{warning?uiText("预览提示：{0}", warning.slice(0,110)):uiMessage(message)}</span><span>{ruler?uiText('单击选点 · 中键平移 · 滚轮缩放 · Esc 退出'):props.cameraEditing?uiText("正在编辑游戏镜头 · 物件操作已暂停"):props.tool==='water'?uiText("左键绘制 · R 转向 · 右键单击退出，拖动旋转"):props.tool==='material'?uiText('单击或左拖刷材质 · 右键单击退出'):props.tool==='block'?uiText('Shift 加选 · XYZ 为移动或复制的偏移量'):props.tool==='tint'?uiText("单击或左拖刷色 · 右键单击退出"):terrainTools.includes(props.tool)?uiText("左拖添加 · 右击删一格／右拖擦除 · 空白处右拖旋转 · 中键取样／平移"):props.cameraRegionsEditing?uiText("原生区域编辑 · W 移动 / T 范围 · 关闭区域面板返回物件选择"):uiText("右键拖动旋转 · 单击删除 · 中键平移")}</span></div></div>;
}
