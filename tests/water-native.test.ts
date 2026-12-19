import{waterView,waterLayout,nativeWaterCells,applyWater}from'../src/core/water';import{transform}from'../src/core/mechanisms';
import type{EditorProject}from'../src/shared';
import{test}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import path from'node:path';import{GamePackage,sha256}from'../src/core/package';import{PropertyCodec}from'../src/core/properties';import{ExeReflection}from'../src/core/reflection';import{createBlank}from'../src/core/blank';import{applyProject,buildChanges,levelView,projectSources}from'../src/core/project';import{parseEntities,writeEntities}from'../src/core/entities';import{captureRegion,applyStamp}from'../src/core/regions';import{waterDirection}from'../src/water-edit';
const game=process.env.SINKING_STAR_GAME,available=!!game&&fs.existsSync(path.join(game,'sinking_star.exe')),pkg=available?new GamePackage(fs.readFileSync(path.join(game!,'data/levels.package'))):null,c=available?new PropertyCodec(new ExeReflection(fs.readFileSync(path.join(game!,'sinking_star.exe')))):null,id=900*0x100000+1;
test('native water creation, flow changes, save/reopen and build keep terrain untouched',{skip:!available},()=>{const p=createBlank(sha256(pkg!.buffer),'native-test'),base=applyProject(pkg!,p,c!),terrain=base.records.filter(r=>r.type==='Wall_Set').map(r=>r.diff.toString('base64'));p.name='water_native_test';p.operations.push({kind:'waterCreate',id,position:[-3,-2,2],width:6,height:4},{kind:'water',id,mode:'flow',direction:2,cells:[[-3,-2],[-2,-2]]},{kind:'water',id,mode:'hole',direction:1,cells:[[-1,-2]]});const reopened=JSON.parse(JSON.stringify(p)),f=applyProject(pkg!,reopened,c!),water=f.records.find(r=>r.id===id)!;assert.ok(c!.parse(water).complete);assert.deepEqual(c!.get(water,'ocean_values'),[9,9,0,...Array(21).fill(1)]);assert.deepEqual(f.records.filter(r=>r.type==='Wall_Set').map(r=>r.diff.toString('base64')),terrain);assert.equal(c!.get(water,'group_id'),0);assert.equal(c!.get(water,'detect_holes'),false);assert.ok(projectSources(p).includes('mirror_1'));const built=buildChanges(pkg!,reopened,c!);assert.ok(built.has('data-common/water_native_test.entities'));assert.deepEqual(writeEntities(parseEntities(built.get('data-common/water_native_test.entities')!)),writeEntities(f));});
test('generated water uses the same native appearance as the library water, including when reopening an older design',{skip:!available},()=>{
  const project=createBlank(sha256(pkg!.buffer),'native-test');
  project.name='water_appearance_test';
  const template='end1',material='Ocean_Basic_Prom-child~end1';
  const source=parseEntities(pkg!.get('data-common/'+template+'.entities')).records.find(r=>r.type==='Ocean_Map'&&
    (c!.get(r,'materials',[]) as string[]).includes(material))!;
  assert.ok(source);
  project.operations.push({kind:'waterCreate',id,position:[1,2,3],width:2,height:2},
    {kind:'waterCreate',id:id+1,position:[3,5,3],width:1,height:1,appearance:'clear'},
    {kind:'prefab',id:id+2,template,sourceId:source.id,position:[6,2,3]});
  const compiled=buildChanges(pkg!,JSON.parse(JSON.stringify(project)),c!);
  const file=parseEntities(compiled.get('data-common/water_appearance_test.entities')!);
  const [water,legacy,library]=[id,id+1,id+2].map(id=>file.records.find(record=>record.id===id)!);
  for(const field of ['materials','murkiness','deep_color.x','deep_color.y','deep_color.z','grid_height_scale','grid_foam_scale','shore_texture','sink']){
    assert.deepEqual(c!.get(water,field),c!.get(library,field),field);
    assert.deepEqual(c!.get(legacy,field),c!.get(library,field),field);
  }
  assert.ok(projectSources({...project,operations:project.operations.slice(0,1)}).includes(template));
  assert.deepEqual(nativeWaterCells(c!,file,water),[1,1,1,1]);
});
test('resize keeps old water and flows, new cells are still, outside paint is rejected atomically',{skip:!available},()=>{const p=createBlank(sha256(pkg!.buffer),'native-test');p.operations.push({kind:'waterCreate',id,position:[0,0,0],width:3,height:2},{kind:'water',id,mode:'flow',direction:4,cells:[[0,0]]},{kind:'waterResize',id,position:[-1,0,1],width:4,height:2});const f=applyProject(pkg!,p,c!),v=levelView(pkg!,p.template,f,c!).waters![0];assert.equal(v.gridZ,1);assert.deepEqual(v.cells,[1,17,1,1,1,1,1,1]);const bad=structuredClone(p);bad.operations.push({kind:'water',id,mode:'flow',direction:1,cells:[[999,999]]});assert.throws(()=>applyProject(pkg!,bad,c!),/超出/);assert.deepEqual(levelView(pkg!,p.template,f,c!).waters![0].cells,v.cells);});
test('native imported flow survives no-op build and region rotation rotates its directions',{skip:!available},()=>{const name='skipping_near_beams_v2',p:EditorProject={format:'sinking-star-project' as const,version:3,sourceHash:sha256(pkg!.buffer),sourceBuild:'native-test',template:name,name,operations:[]},original=pkg!.get('data-common/'+name+'.entities'),file=applyProject(pkg!,p,c!);assert.deepEqual(writeEntities(file),original);const water=file.records.find(r=>r.type==='Ocean_Map'&&(c!.get(r,'ocean_values')as number[]).some(v=>waterDirection(v)>0))!;assert.ok(water);const bundle=captureRegion(c!,file,p,{ids:[water.id],single:true},projectSources(p));const out:typeof file={...file,records:[]};applyStamp(pkg!,c!,out,{kind:'stamp',id,bundle,position:[10,-10,0],yaw:90});const source=(c!.get(water,'ocean_values')as number[]).filter(v=>v&1).map(v=>waterDirection(v)).filter(Boolean),rotated=(c!.get(out.records.find(r=>r.type==='Ocean_Map')!,'ocean_values')as number[]).filter(v=>v&1).map(v=>waterDirection(v)).filter(Boolean);assert.deepEqual(rotated.sort(),source.map(v=>v>=1&&v<=4?v%4+1:v).sort());});

test('original water uses local XY and entity height with the native default inset',{skip:!available},()=>{
 const threeAreaBuilds=[
  '8f3d018e3b951db2b8c536385731ac7447b9e2655bf5ac2413e1b5ebce8c3a3f', // 27506648
  'a736bb1c2b6d44b80fb6de5b30a1f93308ebac0d3ead0e7c022b58a0eee47314', // 26466613
  'b78c8cb3796fd0bf370461b267a299dc107d90d407f4fd59c75778d98f778653', // 26787118
 ];
 const nearBeams=[[-29,-4,0,130,73],[-5,-5,-15,89,80]];
 if(threeAreaBuilds.includes(sha256(pkg!.buffer)))nearBeams.push([-17,34,0,41,35]);
 for(const [name,expected] of [['skipping_stones',[[-25,-17,0,126,101]]],['skipping_near_beams_v2',nearBeams]] as const){
  const file=parseEntities(pkg!.get('data-common/'+name+'.entities')),before=writeEntities(file);
  const waters=file.records.filter(r=>r.type==='Ocean_Map').map(r=>waterView(c!,file,r));
  assert.equal(waters.length,expected.length,'原版水域数量变化，请核对对应游戏版本的基准');
  waters.forEach((w,i)=>{
   const [x,y,z,width,height]=expected[i];
   assert.deepEqual([w.x,w.y,w.gridZ,w.width,w.height],[x,y,z,width,height]);
   assert.ok(Math.abs(w.z-(z-.1))<1e-6);
   assert.equal(w.error,undefined);
  });
  assert.deepEqual(writeEntities(file),before);
 }
});
test('painting a translated water grid writes the intended native byte and moving translates only once',{skip:!available},()=>{const file=parseEntities(pkg!.get('data-common/skipping_stones.entities')),r=file.records.find(r=>r.type==='Ocean_Map')!,l=waterLayout(c!,r),before=c!.get(r,'ocean_values')as number[];applyWater(pkg!,c!,file,{kind:'water',id:r.id,mode:'flow',direction:4,cells:[[l.x,l.y]]});const out=file.records.find(v=>v.id===r.id)!,after=c!.get(out,'ocean_values')as number[];assert.equal(after[0],17);assert.deepEqual(after.slice(1),before.slice(1));const p=l.position.map((n,i)=>n+[3,-4,2][i])as[number,number,number],moved=transform(c!,out,p),next=waterLayout(c!,moved);assert.deepEqual([next.x-l.x,next.y-l.y,next.gridZ-l.gridZ],[3,-4,2]);assert.equal(c!.get(moved,'grid.corner.x'),c!.get(r,'grid.corner.x'));assert.deepEqual(c!.get(moved,'ocean_values'),after);});
test('automatic holes set wet before projecting linked holes and retain flow bits',{skip:!available},()=>{const file=parseEntities(pkg!.get('data-common/skipping_stones.entities')),source=file.records.find(r=>r.type==='Ocean_Map')!,water=c!.patch({...source,id},{'position.x':10,'position.y':20,'position.z':-3,'orientation.z':1,'orientation.w':0,'grid.corner.x':2,'grid.corner.y':3,'grid.squares_x':2,'grid.squares_y':1,'grid.num_squares':2,detect_holes:true,ocean_values:[12,0]}),proto=file.records.find(r=>r.type==='Wall_Set')!,hole=c!.patch({...proto,id:id+1},{kind:1,ocean_hole_id:id,'position.x':8,'position.y':17,'position.z':-3,'wall_data.corner.x':0,'wall_data.corner.y':0,'wall_data.corner.z':0,'wall_data.dimensions.x':1,'wall_data.dimensions.y':1,'wall_data.dimensions.z':1,'wall_data.bits.count':1,'wall_data.bits.slots':['1']});const f={...file,records:[water,hole]};assert.deepEqual(nativeWaterCells(c!,f,water),[12,1]);const v=waterView(c!,f,water);assert.deepEqual([v.x,v.y,v.gridZ,v.cells],[7,17,-3,[1,12]]);});
test('every shipped native water supports its actual position, cardinal orientation and level',{skip:!available},()=>{let count=0;for(const e of pkg!.entries.filter(e=>e.name.endsWith('.entities')))for(const r of parseEntities(e.data).records.filter(r=>r.type==='Ocean_Map')){const l=waterLayout(c!,r);assert.ok(Number.isFinite(l.x+l.y+l.z));const at=l.at(0);if(l.width*l.height)assert.equal(l.index(...at),0);count++;}assert.ok(count>=1000);});
