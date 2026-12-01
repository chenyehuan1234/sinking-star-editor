import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {sha256} from '../src/core/package';
import {parseEntities} from '../src/core/entities';
import {EditorService} from '../src/main/service';
import {savedGamesDirectory,RUNTIME_EXE} from '../src/main/save-isolation';
import {fileHash} from '../src/main/playtest-reuse';

async function smoke(){
const installed=process.env.SINKING_STAR_GAME;
if(!installed||process.platform!=='win32')throw Error('Set SINKING_STAR_GAME on Windows');
const base=path.resolve('workspace/perf-audit');
await fs.mkdir(base,{recursive:true});
const existing=process.env.SSTAR_AUDIT_WORKSPACE;
const actualBase=await fs.realpath(base);
const scratch=existing?await fs.realpath(path.join(base,path.basename(existing))):await fs.mkdtemp(path.join(base,'native-smoke-'));
if(existing&&(path.dirname(scratch)!==actualBase||!/^native-smoke-[a-z0-9]+$/i.test(path.basename(scratch))))throw Error('Invalid audit workspace');
if(existing){
  const initial=JSON.parse(await fs.readFile(path.join(scratch,'results.json'),'utf8'));
  assert.equal(initial.openedWindow,true,'Run a fresh native smoke check first');
  assert.equal(initial.originalUnchanged,true);
}
const service=new EditorService(scratch);
await service.assertStopped();
const originalSave=path.join(await savedGamesDirectory(),'Order of the Sinking Star');
const sourceFiles=['sinking_star.exe','data/levels.package'].map(file=>path.join(installed,file));
async function originalState(){
  const rows:unknown[]=[];
  async function list(folder:string){
    const entries=await fs.readdir(folder,{withFileTypes:true}).catch(error=>{
      if(folder===originalSave&&error.code==='ENOENT')return [];throw error;
    });
    for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))){
      const file=path.join(folder,entry.name),relative=path.relative(originalSave,file);
      const stat=await fs.lstat(file);
      if(entry.isSymbolicLink())rows.push([relative,stat.mtimeMs,await fs.readlink(file)]);
      else if(entry.isDirectory()){rows.push([relative,stat.mtimeMs]);await list(file);}
      else if(entry.isFile())rows.push([relative,stat.size,stat.mtimeMs,await fileHash(file,true)]);
    }
  }
  await list(originalSave);
  return {saveDigest:sha256(JSON.stringify(rows)),saveEntries:rows.length,
    source:await Promise.all(sourceFiles.map(async file=>[(await fs.stat(file)).mtimeMs,await fileHash(file,true)]))};
}

const before=await originalState(),result:Record<string,unknown>={before};
const exe=path.join(service.testRoot,RUNTIME_EXE);
const inspect=promisify(execFile);
async function processState(close=false){
  const command=[
    '$p=Get-Process -Name SinkingStarPlaytest -ErrorAction SilentlyContinue | Where-Object {$_.Path -ieq $env:SSTAR_AUDIT_EXE} | Select-Object -First 1',
    'if($p){if($p.MainWindowHandle -ne 0){if($env:SSTAR_AUDIT_CLOSE -eq "1"){[void]$p.CloseMainWindow()}; "window"}else{"starting"}}else{"absent"}',
  ].join('\n');
  return (await inspect('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{
    windowsHide:true,timeout:5000,env:{...process.env,SSTAR_AUDIT_EXE:exe,SSTAR_AUDIT_CLOSE:close?'1':'0'},
  })).stdout.trim();
}
try{
  const game=await service.connect(installed);
  result.build=game.build;
  service.onPlaytestProgress=text=>{if(text)console.log(text);};
  const world=await service.worldCreate(),scene=await service.levelCreateBlank(8,8);
  const door=parseEntities(service.pkg.get('data-common/mirror_1.entities')).records.find(r=>r.type==='Door')!;
  scene.operations.push(
    {kind:'prefab',id:900*0x100000+1,template:'mirror_1',sourceId:door.id,position:[5,5,0]},
    {kind:'terrain',id:0,cells:[{x:0,y:0,z:-1,solid:false},{x:1,y:0,z:0,solid:true}]},
    {kind:'terrainPaint',id:0,faces:[{cell:[1,0,0],face:1,color:'#448899'},{cell:[1,1,-1],face:4,color:'#b58268'}]},
  );
  world.levels=[{id:'painted',title:'Audit room',project:scene}];
  const started=performance.now();
  result.launch=await service.runLaunch(world,{mode:'single',levelIds:['painted']},{temporary:true});
  result.requestToSpawnMs=performance.now()-started;
  let state='starting';
  for(let i=0;i<40;i++){
    state=await processState();
    if(state!=='starting')break;
    await delay(300);
  }
  result.requestToWindowObservedMs=performance.now()-started;
  result.openedWindow=state==='window';
  assert.equal(state,'window','The native game did not open a window');
  await processState(true);
  for(let i=0;i<20&&await processState()!=='absent';i++)await delay(350);
  assert.equal(await processState(),'absent','The test instance did not exit');
  await service.assertStopped();
  const profiles=()=>fs.readdir(path.join(scratch,'temp-playtests')).catch(error=>{
    if(error.code==='ENOENT')return [];throw error;
  });
  for(let i=0;i<20&&(await profiles()).length;i++)await delay(250);
  result.temporaryProfiles=(await profiles()).length;
  assert.equal(result.temporaryProfiles,0);
}catch(error){
  result.error=String(error);
  throw error;
}finally{
  await service.assets?.dispose();
  const after=await originalState();
  result.originalUnchanged=JSON.stringify(before)===JSON.stringify(after);
  if(!existing)await fs.writeFile(path.join(scratch,'results.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({directory:path.basename(scratch),...result,before:undefined}));
  assert.deepEqual(after,before);
}
}
void smoke().catch(error=>{console.error(error);process.exitCode=1;});
