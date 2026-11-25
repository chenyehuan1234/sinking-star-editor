import type {EditorProject,EntityView,LevelView,Vec3} from '../shared';
import {solutionChangeLimit,solutionSizeLimit,solutionStepLimit,type LevelSolution,type SolutionChange,type SolutionStep} from '../solution';
import {nativeQuaternion} from '../editor-math';
import {sha256} from './package';
import type {PropertyCodec,PropertyValue} from './properties';

const invalid='关卡解法数据无效或超过大小上限。';
const unsupported='本次试玩包含尚不能还原的原版记录。已有解法仍然保留。';
class UnsupportedHistory extends Error {
  constructor(readonly detail:string){super(unsupported);}
}
const entityId=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>0&&value<=0xffffffff;
const tuple=(value:unknown,size:number)=>Array.isArray(value)&&value.length===size&&value.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=100_000);
const record=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const only=(value:Record<string,unknown>,keys:string[])=>Object.keys(value).every(key=>keys.includes(key));

export function solutionRevision(project:EditorProject){
  return sha256(JSON.stringify([project.sourceHash,project.template,project.base??null,project.operations,project.topology??null,project.camera??null]));
}

export function validateSolution(value:unknown):asserts value is LevelSolution {
  if(!record(value)||!only(value,['version','design','steps'])||value.version!==1||typeof value.design!=='string'||!/^[a-f0-9]{64}$/.test(value.design)||
    !Array.isArray(value.steps)||!value.steps.length||value.steps.length>solutionStepLimit)throw Error(invalid);
  let count=0;
  for(const step of value.steps){
    if(!record(step)||!only(step,['actor','changes'])||step.actor!==undefined&&!entityId(step.actor)||!Array.isArray(step.changes))throw Error(invalid);
    count+=step.changes.length;
    if(count>solutionChangeLimit)throw Error(invalid);
    const ids=new Set<number>();
    for(const change of step.changes){
      if(!record(change)||!only(change,['id','position','rotation','scale','hidden','open','pressed'])||!entityId(change.id)||ids.has(change.id)||
        change.position!==undefined&&!tuple(change.position,3)||change.rotation!==undefined&&!tuple(change.rotation,4)||change.scale!==undefined&&!tuple(change.scale,3)||
        ['hidden','open','pressed'].some(k=>change[k]!==undefined&&typeof change[k]!=='boolean'))throw Error(invalid);
      ids.add(change.id);
    }
  }
  if(Buffer.byteLength(JSON.stringify(value))>solutionSizeLimit)throw Error(invalid);
}

export function attachSolution(project:EditorProject,solution:LevelSolution|undefined):EditorProject {
  if(!solution||solution.design!==solutionRevision(project))return project;
  return {...project,editor:{groups:[],...project.editor,solution}};
}

export function solutionFor(project:EditorProject){
  const solution=project.editor?.solution;
  return solution?.design===solutionRevision(project)?solution:undefined;
}

class HistoryReader {
  offset=0;
  constructor(readonly bytes:Buffer){}
  take(size:number){
    if(!Number.isSafeInteger(size)||size<0||this.offset+size>this.bytes.length)throw Error(invalid);
    const value=this.bytes.subarray(this.offset,this.offset+size);this.offset+=size;return value;
  }
  u8(){return this.take(1).readUInt8();}
  u16(){return this.take(2).readUInt16LE();}
  u32(){return this.take(4).readUInt32LE();}
  count(limit:number){const n=Number(this.take(8).readBigUInt64LE());if(n>limit)throw Error(invalid);return n;}
}

function changedVector(previous:Vec3,fields:Map<string,PropertyValue>,name:string):Vec3|undefined {
  const next=previous.map((value,i)=>Number(fields.get(name+'.'+'xyz'[i])??value)) as Vec3;
  return next.some((value,i)=>value!==previous[i])?next:undefined;
}

function visualChange(entity:EntityView,state:SolutionChange|undefined,values:Map<string,PropertyValue>):SolutionChange {
  const value:SolutionChange={id:entity.id};
  if(entity.position){
    const position=changedVector(state?.position??entity.position,values,'position');
    if(position)value.position=position;
  }
  const scale=changedVector(state?.scale??entity.scale??[1,1,1],values,'scale');
  if(scale)value.scale=scale;
  const theta=values.get('theta_target')??values.get('theta_current');
  if(typeof theta==='number'&&['Guy','Rock','Monster','Lily','Rover'].includes(entity.type))value.rotation=nativeQuaternion(theta);
  const orientation=state?.rotation??entity.rotation??[0,0,0,1];
  const rotation=orientation.map((n,i)=>Number(values.get('orientation.'+'xyzw'[i])??n)) as NonNullable<SolutionChange['rotation']>;
  if(rotation.some((n,i)=>n!==orientation[i]))value.rotation=rotation;
  const flags=values.get('status_flags');
  if(flags!==undefined)value.hidden=Boolean(Number(flags)&1);
  const open=values.get('open');
  const animation=values.get('open_t');
  if(entity.type==='Gate'&&typeof animation==='number')value.open=animation>=.5;
  else if((entity.type==='Gate'||entity.type==='Door')&&typeof open==='boolean')value.open=open;
  const pressed=values.get('pressed');
  if(entity.type==='Switch'&&typeof pressed==='boolean')value.pressed=pressed;
  return value;
}

/** Read the committed timeline of retail undo history v73. Only share visual deltas. */
export function recordNativeSolution(bytes:Buffer,scene:LevelView,codec:PropertyCodec,design:string):LevelSolution {
  if(bytes.length>8*1024*1024)throw Error(invalid);
  const reader=new HistoryReader(bytes);
  if(reader.u32()!==73)throw Error('当前游戏的解法记录格式尚未支持。');
  reader.u32();
  if(reader.count(256)!==25)throw new UnsupportedHistory('schema');
  const types=Array.from({length:reader.count(256)},()=>{
    const name=reader.take(reader.count(128)).toString('utf8');reader.take(8);return name;
  });
  reader.u32();
  const cursor=reader.count(solutionStepLimit+1),stored=reader.count(solutionStepLimit+1);
  if(cursor<2||stored<cursor)throw Error('本次试玩没有可保存的解法步骤。');
  reader.u32();
  if(reader.u8()!==8)throw new UnsupportedHistory('groups');
  reader.take(14);
  const count=reader.count(solutionStepLimit);
  if(count<cursor-1)throw new UnsupportedHistory(`timeline: ${count} / ${cursor-1}`);
  const steps:SolutionStep[]=[],state=new Map<number,SolutionChange>();
  const entities=new Map(scene.entities.map(entity=>[entity.id,entity]));
  for(let i=0;i<cursor-1;i++){
    if(reader.count(solutionStepLimit)!==i+1)throw new UnsupportedHistory(`step ${i+1}: ordinal at ${reader.offset-8}`);
    reader.u32();
    const actor=reader.u32();
    reader.take(28);
    const extra=reader.u32();
    if(extra!==0)throw new UnsupportedHistory(`step ${i+1}: ${extra} auxiliary records at ${reader.offset}`);
    const motions=reader.u8();
    for(let j=0;j<motions;j++){
      reader.take(5);const points=reader.u32();if(points>100_000)throw Error(invalid);reader.take(points*12);
    }
    const changed=reader.u32(),updates=new Map<number,SolutionChange>();
    if(changed>solutionChangeLimit)throw Error(invalid);
    for(let j=0;j<changed;j++){
      const kind=reader.u8();
      if(kind===4){reader.take(9);continue;}
      if(kind!==1)throw new UnsupportedHistory(`step ${i+1}: change type ${kind} at ${reader.offset-1}`);
      const id=reader.u32(),typeIndex=reader.count(types.length-1),type=types[typeIndex];
      const diff=reader.take(reader.count(512*1024));
      if(diff.length<5||diff.readUInt16LE()!==25||diff[diff.length-1]!==0xfd)throw Error(invalid);
      const entity=entities.get(id);
      if(!entity?.position||entity.type!==type||!entity.mesh)continue;
      const fields=codec.parseTransient({id,type,typeIndex,diff:diff.subarray(4)});
      if(!fields.complete)throw new UnsupportedHistory(`step ${i+1}: ${type} property at ${reader.offset-diff.length+4+fields.tail}`);
      const values=new Map(fields.fields.map(f=>[f.schema.name,f.value]));
      const change=visualChange(entity,state.get(id),values);
      if(Object.keys(change).length===1)continue;
      state.set(id,{...state.get(id),...change});
      updates.set(id,{...updates.get(id),...change});
    }
    steps.push({...(entities.get(actor)?.type==='Guy'?{actor}:{}),changes:[...updates.values()]});
  }
  if(!steps.some(step=>step.changes.length))throw Error('本次试玩没有可保存的解法步骤。');
  const solution:LevelSolution={version:1,design,steps};
  validateSolution(solution);
  return solution;
}
