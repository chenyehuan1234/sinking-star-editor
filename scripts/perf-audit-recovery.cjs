// Run with the project's Electron after npm run build. The receiver checks
// the captured snapshot instead of writing to a user's recovery directory.
const {app,BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const out=path.resolve('workspace/perf-audit/recovery');
app.setPath('userData',path.join(out,'profile'));
app.whenReady().then(async()=>{
  await fs.mkdir(out,{recursive:true});
  const page=path.join(out,'index.html');
  await fs.writeFile(page,'<!doctype html><meta charset="utf-8"><title>Recovery IPC audit</title>');
  ipcMain.handle('editor:recoveryWrite',(_event,world)=>{
    assert.equal(world.map.objects.length,9000);
    assert.equal(world.map.objects[8999].position[0],world.revision);
    return world.revision;
  });
  const win=new BrowserWindow({show:false,webPreferences:{
    preload:path.resolve('dist/main/preload.cjs'),contextIsolation:true,backgroundThrottling:false,
  }});
  await win.loadFile(page);
  const rounds=await win.webContents.executeJavaScript(`(async()=>{
    const world={revision:0,map:{objects:Array.from({length:9000},(_,id)=>({kind:'transform',id,position:[0,id%32,0]}))}};
    let revision=0;
    const rounds=[];
    for(const order of [['before','after'],['after','before'],['before','after']]){
      for(const variant of order){
        const send=[],elapsed=[];
        for(let i=-2;i<30;i++){
          world.map.objects[8999].position[0]=world.revision=++revision;
          const start=performance.now();
          const pending=window.editor.recoveryWrite(variant==='before'?structuredClone(world):world);
          const sent=performance.now();
          world.map.objects[8999].position[0]=-1;
          if(await pending!==revision)throw Error('IPC did not capture the submitted snapshot');
          if(i>=0){send.push(sent-start);elapsed.push(performance.now()-start);}
        }
        rounds.push({variant,send,elapsed});
      }
    }
    return rounds;
  })()`);
  const percentile=(values,q)=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*q)-1];
  const summary=Object.fromEntries(['before','after'].map(variant=>{
    const group=rounds.filter(r=>r.variant===variant);
    return [variant,Object.fromEntries(['send','elapsed'].map(key=>[
      key,{p50:percentile(group.map(r=>percentile(r[key],.5)),.5),
        p95:percentile(group.map(r=>percentile(r[key],.95)),.5),max:Math.max(...group.flatMap(r=>r[key]))}
    ]))];
  }));
  await fs.writeFile(path.join(out,'results.json'),JSON.stringify({rounds,summary},null,2));
  console.log(JSON.stringify(summary));
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
