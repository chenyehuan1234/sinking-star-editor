import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const baseline=process.argv[2]??'d1c7ac3';
const cases=process.argv.slice(3);
const warm=cases[0]==='native-warm';
const root=path.resolve('workspace/perf-audit');
await fs.mkdir(root,{recursive:true});
const previousFiles=new Set([
  'src/preview-delta.ts','src/renderer/terrain-chunks.ts','src/core/terrain.ts',
  'src/core/native-world-v5.ts','src/core/package.ts','src/main/service.ts','src/main/playtest-reuse.ts',
  'src/core/project.ts','src/renderer/scene-model-batches.ts','src/renderer/preview-session.ts',
]);
const readBaseline={
  name:'audit-baseline',
  setup(plugin){
    plugin.onLoad({filter:/\.ts$/},args=>{
      const name=path.relative(process.cwd(),args.path).split(path.sep).join('/');
      if(!previousFiles.has(name))return;
      return {contents:execFileSync('git',['show',baseline+':'+name],{encoding:'utf8'}),loader:'ts',resolveDir:path.dirname(args.path)};
    });
  },
};
const results=[];
const extension=warm?'cjs':'mjs';
if(warm&&!process.env.SSTAR_AUDIT_WORKSPACE)throw Error('Set SSTAR_AUDIT_WORKSPACE to an existing successful native smoke workspace');
for(const variant of ['before','after']){
  const entry=path.join(root,variant+'.'+extension);
  await build({entryPoints:[warm?'scripts/perf-audit-native-smoke.ts':'scripts/perf-audit-scenarios.ts'],outfile:entry,bundle:true,platform:'node',
    format:warm?'cjs':'esm',packages:'external',plugins:variant==='before'?[readBaseline]:[]});
}
for(const order of [['before','after'],['after','before'],['before','after']]){
  for(const variant of order){
    const output=execFileSync(process.execPath,['--expose-gc',path.join(root,variant+'.'+extension),...cases],{encoding:'utf8',env:{...process.env,SSTAR_AUDIT_VARIANT:variant}});
    if(warm){
      const row=JSON.parse(output.trim().split(/\r?\n/).at(-1));
      if(!row.openedWindow||!row.originalUnchanged||row.temporaryProfiles!==0)throw Error('Native warm smoke failed');
      results.push({variant,...row});
    }else results.push({variant,scenarios:JSON.parse(output)});
  }
}
if(warm){
  await fs.writeFile(path.join(root,'results-native-warm.json'),JSON.stringify({baseline,results},null,2));
  for(const {variant,requestToSpawnMs,requestToWindowObservedMs} of results)console.log(JSON.stringify({variant,requestToSpawnMs,requestToWindowObservedMs}));
  process.exit(0);
}
const expected=JSON.stringify(results[0].scenarios.map(({name,digest})=>({name,digest})));
for(const {scenarios} of results)if(JSON.stringify(scenarios.map(({name,digest})=>({name,digest})))!==expected){
  throw Error('The measured workloads did not produce equivalent outputs');
}
const resultsName='results'+(cases.length?'-'+cases.join('-'):'')+'.json';
await fs.writeFile(path.join(root,resultsName),JSON.stringify({baseline,results},null,2));
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
for(const {name} of results[0].scenarios){
  const row={name};
  for(const variant of ['before','after']){
    const list=results.filter(r=>r.variant===variant).map(r=>r.scenarios.find(s=>s.name===name));
    row[variant]={p50:median(list.map(r=>r.p50)),p95:median(list.map(r=>r.p95)),max:Math.max(...list.map(r=>r.max)),
      samples:list.reduce((n,r)=>n+r.samples,0),externalGrowth:Math.max(...list.map(r=>r.externalGrowth))};
  }
  console.log(JSON.stringify(row));
}
