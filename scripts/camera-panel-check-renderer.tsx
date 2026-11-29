import React from 'react';import {createRoot} from 'react-dom/client';import {StudioApp} from '../src/renderer/studio-app';import {executeCommand} from '../src/renderer/commands';import './ui-check-types';
let probe:any,mountId=0;const checks:string[]=[],wait=(n:number)=>new Promise(r=>setTimeout(r,n));
function assert(v:unknown,label:string){if(!v)throw Error(label);checks.push(label);console.log(label);}
async function until(f:()=>unknown,label:string){for(let n=0;n<500;n++){if(f())return;await wait(30);}throw Error('超时 '+label);}
const section=(id:string)=>document.querySelector<HTMLDetailsElement>('[data-camera-section="'+id+'"]')!;
const button=(label:string)=>document.querySelector<HTMLButtonElement>('[aria-label="'+label+'"]')!;
async function fold(id:string,open=true){section(id).open=open;await wait(100);}
async function saved(){executeCommand('save');await wait(300);return(await window.uiCheck.saved()).levels.find((l:any)=>l.id==='camera_blank').project;}
const selected=()=>Number(document.querySelector('[data-selected-camera]')?.getAttribute('data-selected-camera'));
const row=(id:number)=>document.querySelector<HTMLButtonElement>('[data-camera-row="'+id+'"] .s-camera-list-select')!;
async function input(label:string,text:string){const e=document.querySelector<HTMLInputElement>('[aria-label="'+label+'"]')!;e.focus();await window.uiCheck.input(text);await wait(350);if(e.type==='text')e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await wait(200);}
async function create(label:string){const n=probe.level().camera.controls.length;button('新建镜头').click();await wait(50);button('新建'+label).click();await until(()=>probe.level().camera.controls.length===n+1,label);await wait(150);return selected();}
function assertSummary(label:string){const e=document.querySelector<HTMLElement>('.s-camera-layout-summary')!,stats=e.querySelector<HTMLElement>('.s-camera-layout-stats')!,b=e.querySelector('button')!,r=stats.getBoundingClientRect(),br=b.getBoundingClientRect();assert((br.top>=r.bottom||br.left>=r.right)&&Array.from(stats.children).every(c=>c.getBoundingClientRect().height<28)&&e.scrollWidth<=e.clientWidth+1,label+' 分屏摘要按短横行排列，不逐字折行或被按钮挤压');}
function view(){return [...probe.camera.position.toArray(),...probe.controls.target.toArray(),...probe.camera.up.toArray(),...probe.camera.quaternion.toArray(),probe.camera.fov,probe.camera.aspect];}
function sameView(a:number[],label:string){const b=view();if(!a.every((n,i)=>Math.abs(n-b[i])<1e-7))console.log('POSE MISMATCH '+JSON.stringify({label,a,b,navigation:document.querySelector<HTMLSelectElement>('[aria-label="相机与分区导航"]')?.value}));assert(a.every((n,i)=>Math.abs(n-b[i])<1e-7),label);}
async function navigate(value:string){const e=document.querySelector<HTMLSelectElement>('[aria-label="相机与分区导航"]')!;e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));await wait(180);}
async function doubleCamera(id:number){row(id).click();await wait(50);row(id).dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));await until(()=>document.querySelector('[data-camera-id="'+id+'"]'),'双击镜头取景');await wait(180);}
const root=createRoot(document.getElementById('root')!);function mount(){probe=null;root.render(<StudioApp key={mountId++} onViewportProbe={p=>{probe=p;}}/>);}
function floorButton(label:string){return Array.from(document.querySelectorAll<HTMLButtonElement>('.s-camera-layer-panel button')).find(b=>b.textContent===label)!;}
localStorage.clear();localStorage.setItem('sstar04:screenLines094','false');mount();
async function run(){
 await until(()=>document.querySelector('[data-level-id="camera_blank"]'),'关卡');document.querySelector<HTMLElement>('[data-level-id="camera_blank"]')!.click();await until(()=>probe?.level()?.camera,'预览');document.querySelector<HTMLButtonElement>('.s-camera-edit-button')!.click();await until(()=>section('list'),'单页镜头栏');await wait(200);executeCommand('select');await wait(120);
 const main=probe.level().camera.controls.find((c:any)=>c.primary&&!c.overview).id;
 assert(document.querySelectorAll('[aria-label="镜头清单"]').length===1,'单页仅保留一张镜头清单');assert(!document.querySelector('[aria-label="编辑原生镜头"]')&&!document.querySelector('.s-camera-advanced'),'移除重复下拉与旧高级相机分类');assert(section('rules').open&&section('list').open,'首次展开画面规则与镜头清单');assert(!section('parameters').open&&!section('links').open&&!section('regions').open&&!section('help').open,'精确参数、关联、区域与说明默认折叠');assert(!document.querySelector('[data-panel-mount="inspector"] [data-camera-section]'),'空白属性页不再嵌入第二套镜头参数');
 executeCommand('cameraRegions');await until(()=>section('regions').open,'区域快捷入口');assert(section('regions').open&&!document.querySelector('.s-lens-bar'),'区域快捷入口只展开区域，不误进镜头取景');await fold('regions',false);
 const before=await saved(),stats=await window.uiCheck.stats();await fold('parameters');assert(document.querySelector('[aria-label="镜头高度"]')!.getBoundingClientRect().height>0,'展开精确参数后可查看数字');await fold('parameters',false);await fold('links');await fold('links',false);assert(JSON.stringify(await saved())===JSON.stringify(before),'展开、折叠与阅读不改写工程');assert((await window.uiCheck.stats()).previewUpdate===stats.previewUpdate,'折叠不触发原生预览或场景重建');
 const aux=await create('额外视角');assert(aux&&aux!==main&&!probe.level().camera.controls.find((c:any)=>c.id===aux).primary,'新增额外视角自动设置辅助用途并选中正确对象');executeCommand('undo');await until(()=>probe.level().camera.controls.length===1,'撤销创建');executeCommand('redo');await until(()=>probe.level().camera.controls.length===2,'重做创建');assert(!probe.level().camera.controls.find((c:any)=>c.id===aux).primary,'一次撤销重做包含用途设置');
 const overview=await create('地图总览镜头');assert(probe.level().camera.controls.find((c:any)=>c.id===overview).overview,'总览镜头和玩法镜头在同一清单');assert(row(overview).textContent?.includes('地图总览'),'总览用途直接标在清单行');assert(!document.querySelector('.s-camera-current')?.textContent?.includes('玩法高度'),'总览参数不再显示误导性的玩法层高度');await window.uiCheck.capture('camera-panel-default');
 const referenceBefore=JSON.stringify(await saved());
 for(const [id,label]of[[main,'普通'],[aux,'辅助'],[overview,'总览']]as const){await navigate('camera:'+id);const reference=view();await doubleCamera(id);sameView(reference,label+'镜头下拉与双击编辑的位置、朝向、视角和比例完全一致');assert(document.querySelector('.s-lens-exit')!.textContent==='完成镜头编辑 · Q','画布显示完成镜头编辑');document.querySelector<HTMLButtonElement>('.s-lens-exit')!.click();await until(()=>!document.querySelector('.s-lens-bar'),'完成取景');}
 assert(JSON.stringify(await saved())===referenceBefore,'下拉预览、双击进入和完成取景不改写工程或产生撤销');

 button('搜索镜头').click();await wait(50);await input('搜索镜头名称用途或编号','额外');assert(document.querySelectorAll('[data-camera-row]').length===1&&row(aux),'用途搜索只留下对应镜头');row(aux).click();await wait(100);assert(selected()===aux&&!document.querySelector('.s-lens-bar'),'单击只选镜头，不自动进入取景');button('搜索镜头').click();await wait(100);assert(document.querySelectorAll('[data-camera-row]').length===3,'收起搜索恢复完整清单，保留搜索词记忆');
 await fold('links');assert((document.querySelector('[aria-label="镜头用途"]')as HTMLSelectElement).value==='aux','当前参数对应清单选中的辅助镜头');await input('原生相机对象名称','我的侧视镜头');await until(()=>probe.level().camera.controls.find((c:any)=>c.id===aux)?.name==='我的侧视镜头','改名');assert(row(aux).textContent?.includes('我的侧视镜头'),'改名同步清单且保留稳定选择');await fold('links',false);
 await fold('regions');const kinds=document.querySelector<HTMLSelectElement>('[aria-label="新建控制区域类别"]')!;assert(kinds.options.length===3,'区域新增只列三种控制区域，不再混入相机');assert(document.querySelector('[aria-label="特殊控制区域清单"]')===null,'没有区域时不铺出空分类列表');button('新建控制区域').click();await until(()=>probe.level().camera.regions.length===1,'新增区域');await until(()=>document.querySelector('[data-selected-camera-region]'),'选中区域');assert(!document.querySelector('[data-selected-camera]')&&!document.querySelector('.s-camera-list-row.active'),'选择区域时不会同时显示另一相机的参数');
 document.querySelector<HTMLButtonElement>('.s-camera-edit-button')!.click();await until(()=>document.querySelector('[data-camera-kind="camera"]'),'区域后普通入口');assert(!document.querySelector('[data-selected-camera-region]'),'从普通取景入口进入会清除旧区域参数');executeCommand('select');await wait(100);row(main).click();await wait(150);assert(selected()===main&&!document.querySelector('[data-selected-camera-region]'),'从区域切回镜头清除旧区域选择');await fold('regions',false);document.querySelector<HTMLButtonElement>('.s-camera-edit-primary')!.click();await until(()=>document.querySelector('[data-camera-kind="camera"]'),'普通取景');assert(document.querySelector('[data-camera-kind="camera"]')!.getAttribute('data-camera-id')===String(main),'编辑取景明确指向选中普通镜头');executeCommand('select');await wait(100);
 const mode=document.querySelector<HTMLSelectElement>('[aria-label="原生相机模式"]')!;mode.value='screens';mode.dispatchEvent(new Event('change',{bubbles:true}));await until(()=>probe.level().camera.perScreen,'分屏方式');await fold('screen');await input('每屏格数 X','8');await input('每屏格数 Y','8');await input('横向分屏数量','3');await input('纵向分屏数量','2');assert(section('rules').textContent?.includes('3 列 × 2 行'),'分屏布局摘要与横纵屏数一致');
 const boundary=button('分屏显示');assert(!!boundary.closest('.s-viewport-toolbar')&&!document.querySelector('.s-screen-lines-toggle'),'分屏边界移入上方图标栏并移除浮动文字按钮');assert(boundary.getAttribute('aria-pressed')==='true','升级忽略旧浮动开关关闭值，图标默认开启');const simple=document.documentElement.dataset.simple;document.documentElement.dataset.simple='true';assert(boundary.getBoundingClientRect().height>0,'简洁模式也可直接访问分屏边界图标');if(simple===undefined)delete document.documentElement.dataset.simple;else document.documentElement.dataset.simple=simple;boundary.click();await wait(80);assert(button('分屏显示').getAttribute('aria-pressed')==='false','边界图标可手动关闭');button('分屏显示').click();await wait(80);

 Array.from(document.querySelectorAll<HTMLButtonElement>('[data-camera-section="rules"] button')).find(b=>b.textContent==='布局分屏')!.click();await until(()=>probe.screenSession,'布局');assert(probe.screenSession.gizmo.enabled&&probe.screenSession.gizmo.getHelper().visible,'布局仍直接显示整套移动柄，无需 W');button('编辑所选分屏镜头').click();await until(()=>document.querySelector('[data-camera-kind="screen"]'),'分屏取景');assert(document.querySelector('.s-camera-context')?.textContent?.includes('本层共用这套取景'),'分屏入口同步同一清单并明确共享取景');await wait(180);const screenView=view(),room=document.querySelector('.s-lens-bar')!.getAttribute('data-screen-room')!;executeCommand('select');await wait(100);const nav=document.querySelector<HTMLSelectElement>('[aria-label="相机与分区导航"]')!,option=Array.from(nav.options).find(o=>o.value.startsWith('room:'+room+','))!;assert(!!option,'分屏导航包含取景中的同一行列');await navigate(option.value);sameView(screenView,'分屏构图导航与编辑同一屏的位置、朝向及比例一致');await navigate('camera:'+main);const objectReference=view();await doubleCamera(main);sameView(objectReference,'启用分屏后普通镜头导航仍使用普通世界姿态');await until(()=>document.querySelector('[data-camera-kind="camera"]'),'再进普通镜头');assert(!document.querySelector('[data-camera-kind="screen"]'),'清单入口不会继承旧分屏取景上下文');executeCommand('select');await wait(150);
 row(aux).click();await wait(100);await fold('parameters');await fold('rules',false);await fold('links',false);await saved();const pane=document.querySelector<HTMLDivElement>('[aria-label="镜头设置"]')!;pane.scrollTop=60;await wait(250);mount();await until(()=>document.querySelector('[data-level-id="camera_blank"]'),'重启工作台');await until(()=>probe?.level()?.camera,'重启场景');document.querySelector<HTMLButtonElement>('[data-dock-tab="camera"]')?.click();await until(()=>section('parameters')&&section('rules')&&selected()===aux,'恢复选择');assert(section('parameters').open&&!section('rules').open,'重启恢复本关折叠状态和镜头选择');assert((await saved()).camera.mode==='screens','面板记忆不改变工程运行方式');
 await fold('rules');await fold('parameters',false);await fold('screen',false);await window.uiCheck.resize(1366,768,1);await wait(250);assertSummary('1366×768');await window.uiCheck.capture('camera-panel-1366');assert(document.querySelector('.s-camera-edit-primary')!.getBoundingClientRect().width>40,'1366×768 常用取景按钮可访问');for(const scale of [1.25,1.5]){await window.uiCheck.resize(1920,1080,scale);await wait(250);assert(document.querySelector('.s-camera-edit-primary')!.getBoundingClientRect().width>40,'Windows '+scale*100+'% 缩放布局可用');assertSummary('Windows '+scale*100+'%');}await window.uiCheck.capture('camera-panel-150');
 floorButton('添加楼层').click();
 await until(()=>floorButton('应用分层'),'楼层编辑器');
 assert((document.querySelector('[aria-label="地下分界 Z"]') as HTMLInputElement).value==='-2','两层关卡可直接采用地下分界 Z −2');
 floorButton('应用分层').click();
 await until(()=>probe.level().camera.layered&&floorButton('设置分层'),'应用两层取景');
 const underground=probe.level().camera.layers.find((layer:any)=>layer.kind==='underground').cameraId;
 const floorRow=Array.from(document.querySelectorAll('.s-camera-layer-row')).find(row=>row.textContent?.startsWith('地下'))!;
 await window.uiCheck.capture('camera-panel-floors');
 floorRow.querySelector('button')!.click();
 await until(()=>document.querySelector('[data-camera-kind="screen"][data-camera-id="'+underground+'"]'),'地下层直接进入对应分屏取景');
 assert(section('parameters').open,'楼层取景直接打开精确参数');
 const layeredSave=await saved();
 assert(layeredSave.camera.layerSettings.underground.cameraId===underground,'分层配置和镜头 ID 写入工程');
 const floorSelect=document.querySelector<HTMLSelectElement>('[aria-label="当前取景楼层"]')!;
 assert(Array.from(floorSelect.options).map(option=>option.text).join(',')==='地面,地下','取景工具条直接显示楼层名');
 floorSelect.value=String(main);floorSelect.dispatchEvent(new Event('change',{bubbles:true}));
 await until(()=>document.querySelector('[data-camera-kind="screen"][data-camera-id="'+main+'"]'),'工具条从地下切到地面分屏取景');
 await window.uiCheck.capture('camera-panel-layered');
 executeCommand('select');
 await window.uiCheck.resize(1366,768,1);
 row(overview).click();
 await until(()=>document.querySelector('.s-overview-settings'),'规则分屏的总览设置');
 assert(!section('parameters'),'规则分屏总览只显示楼层和覆盖范围');
 const overviewFloor=document.querySelector<HTMLSelectElement>('[aria-label="总览所属楼层"]')!;
 overviewFloor.value='ground';overviewFloor.dispatchEvent(new Event('change',{bubbles:true}));
 await until(()=>probe.level().camera.controls.find((camera:any)=>camera.id===overview)?.position[2]===probe.level().camera.layers.find((layer:any)=>layer.kind==='ground').baseZ,'总览楼层生效');
 document.querySelector<HTMLButtonElement>('.s-camera-edit-primary')!.click();
 await until(()=>probe.camera.orthographic,'俯视预览');
 assert(!document.querySelector('.s-lens-bar')&&probe.camera.position.x===probe.controls.target.x&&probe.camera.position.y===probe.controls.target.y,'总览直接预览正交俯视');
 await window.uiCheck.capture('camera-panel-overview');
 document.querySelector<HTMLButtonElement>('.s-overview-settings .s-draw-rectangle')!.click();
 await until(()=>document.querySelector('.s-coordinate-bar'),'总览画布框选');
 const rect=probe.renderer.domElement.getBoundingClientRect(),x=Math.round(rect.left+rect.width/2),y=Math.round(rect.top+rect.height/2);
 await window.uiCheck.pointer({type:'mouseDown',x:x-36,y:y-28,button:'left',clickCount:1});
 await window.uiCheck.pointer({type:'mouseMove',x:x+36,y:y+28,movementX:72,movementY:56});
 await window.uiCheck.pointer({type:'mouseUp',x:x+36,y:y+28,button:'left',clickCount:1});
 const confirm=()=>Array.from(document.querySelectorAll<HTMLButtonElement>('.s-coordinate-bar button')).find(b=>b.textContent?.includes('确认范围'));
 await until(()=>confirm()&&!confirm()!.disabled,'总览覆盖范围可提交');
 confirm()!.click();
 await until(()=>probe.level().camera.regions.some((region:any)=>region.cameraId===overview),'总览覆盖范围保存');
 const overviewSave=await saved();
 assert(overviewSave.camera.controls.find((camera:any)=>camera.id===overview).overviewFloor==='ground'&&overviewSave.camera.edits.some((edit:any)=>edit.kind==='patch'&&edit.values.overhead_map_id===overview),'总览楼层和覆盖范围随工程保存');
 executeCommand('undo');
 await until(()=>!probe.level().camera.regions.some((region:any)=>region.cameraId===overview),'总览覆盖范围一步撤销');
 await window.uiCheck.finish({checks,nativeGameplayTested:false});
}
run().catch(async e=>{await window.uiCheck.capture('camera-panel-failure');await window.uiCheck.finish({checks,error:String(e),stack:e.stack});});
