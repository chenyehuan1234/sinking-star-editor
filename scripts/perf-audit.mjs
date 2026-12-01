import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const baseline=process.argv[2]??'d1c7ac3';
const cases=process.argv.slice(3);
const root=path.resolve('workspace/perf-audit');
await fs.mkdir(root,{recursive:true});
const previousFiles=new Set([
  'src/preview-delta.ts','src/renderer/terrain-chunks.ts','src/core/terrain.ts',
  'src/core/native-world-v5.ts','src/core/package.ts','src/main/service.ts','src/main/playtest-reuse.ts',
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
for(const variant of ['before','after']){
  const entry=path.join(root,variant+'.mjs');
  await build({entryPoints:['scripts/perf-audit-scenarios.ts'],outfile:entry,bundle:true,platform:'node',
    format:'esm',packages:'external',plugins:variant==='before'?[readBaseline]:[]});
}
for(const order of [['before','after'],['after','before'],['before','after']]){
  for(const variant of order){
    const output=execFileSync(process.execPath,['--expose-gc',path.join(root,variant+'.mjs'),...cases],{encoding:'utf8'});
    results.push({variant,scenarios:JSON.parse(output)});
  }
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
