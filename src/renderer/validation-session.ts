import type {EditorApi,WorldProject} from '../shared';
import {validationRequest} from '../validation-delta';

/** LatestValidation serializes calls. Never infer acknowledgement from a UI revision. */
export class ValidationSession {
  private last?:{world:WorldProject;token:string;single:boolean};
  constructor(private readonly api:Pick<EditorApi,'validationUpdate'|'runValidate'|'worldValidate'>){}
  async check(world:WorldProject,single:boolean){
    const {api,last}=this;
    const full=()=>single?api.runValidate(world,{mode:'single',levelIds:[world.levels[0].id]}):api.worldValidate(world,true);
    if(!api.validationUpdate)return full();
    const request=last&&last.single===single?validationRequest(last.world,world,last.token,single):{world,single};
    this.last=undefined;
    let result=await api.validationUpdate(request);
    if('needsWorld' in result&&!('world' in request))result=await api.validationUpdate({world,single});
    if('needsWorld' in result)return full();
    if(result.token)this.last={world,token:result.token,single};
    return result.issues;
  }
}
