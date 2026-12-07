import{parentPort}from'node:worker_threads';import fs from'node:fs/promises';import{decodeMesh,decodeTexture}from'../core/assets';import{GamePackage}from'../core/package';import{nativeIdlePose}from'../core/pose';
let animations:Promise<GamePackage>|undefined;
parentPort!.on('message',async task=>{
  try{
    const started=task.profile?performance.now():0;
    const bytes=await fs.readFile(task.file);
    let read=task.profile?performance.now()-started:0;
    let value;
    if(task.kind==='pose'){
      const mesh=decodeMesh(bytes,task.name,task.lod);
      value=mesh;
      if(mesh.skinned){
        const animationStart=task.profile?performance.now():0;
        const data=await (animations??=fs.readFile(task.animationFile).then(buffer=>new GamePackage(buffer)));
        if(task.profile)read+=performance.now()-animationStart;
        value=nativeIdlePose(data,mesh);
      }
    }else value=task.kind==='mesh'?decodeMesh(bytes,task.name,task.lod):decodeTexture(bytes,task.name,task.maxSize);
    const total=task.profile?performance.now()-started:0;
    parentPort!.postMessage({id:task.id,value,timing:task.profile?{read,decode:Math.max(0,total-read),total}:undefined});
  }catch(error){parentPort!.postMessage({id:task.id,error:String(error)});}
});
