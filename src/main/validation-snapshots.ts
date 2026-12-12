import {randomUUID} from 'node:crypto';
import type {WorldIssue,WorldProject} from '../shared';
import {applyValidationChanges,type ValidationRequest,type ValidationResponse} from '../validation-delta';

type Snapshot={token:string;world:WorldProject;single:boolean};
/** Private to the preview worker. Dropping an entry only costs a full resend. */
export class ValidationSnapshots {
  private readonly active=new Map<string,Snapshot>();
  drop(owner:string){this.active.delete(owner);}
  async check(owner:string,request:ValidationRequest,validate:(world:WorldProject,single:boolean)=>Promise<WorldIssue[]>):Promise<ValidationResponse>{
    const last=this.active.get(owner);
    const world='world' in request?request.world:
      last&&last.token===request.base&&last.single===request.single?applyValidationChanges(last.world,request):undefined;
    if(!world)return {needsWorld:true};
    const slot={token:randomUUID(),world,single:request.single};
    this.active.delete(owner);
    this.active.set(owner,slot);
    if(this.active.size>2)this.drop(this.active.keys().next().value!);
    try{
      const issues=await validate(world,request.single);
      return this.active.get(owner)===slot?{token:slot.token,issues}:{issues};
    }catch(error){
      if(this.active.get(owner)===slot)this.drop(owner);
      throw error;
    }
  }
}
