import type {Database} from './database';
import {socialAuth} from './social-auth';
import {socialComments} from './social-comments';
import {socialInbox} from './social-inbox';
import {socialWorks} from './social-works';
import {listSuggestions,socialSuggestions} from './social-suggestions';
import {fail,fields,reply,SocialError,type Identity} from './social-http';

export function social(db:Database,identify:(request:Request)=>Promise<Identity|null>,adminIds:string){
  const auth=socialAuth(db,new Set(adminIds.split(/[\s,]+/).filter(id=>/^[a-f\d]{32}$/.test(id))));
  const works=socialWorks(db,auth.need,auth.staff);
  const comments=socialComments(db,auth.need);
  const messages=socialInbox(db,auth.need,auth.staff);
  const suggestions=socialSuggestions(db,auth.need,auth.staff,auth.admin);
  return async(request:Request,visitor:string):Promise<Response>=>{
    try{
      const url=new URL(request.url),[area,id='',action='',...rest]=url.pathname.slice('/api/v2/'.length).split('/');
      const method=request.method,origin=request.headers.get('origin');
      if(rest.length||!['GET','POST','PATCH','DELETE'].includes(method))return fail(404,'Route unavailable');
      if(method!=='GET'&&origin&&origin!==url.origin)return fail(403,'Use the community site to submit');
      if(area==='suggestions'&&!id&&!action&&method==='GET')return await listSuggestions(db,url);
      const limit=area==='works'&&action==='notes'?40_960:undefined;
      const input=['POST','PATCH'].includes(method)?await fields(request,limit):{};
      const current=await identify(request);
      switch(area){
        case 'account':if(!action)return await auth.account(id,request,current,visitor,input);break;
        case 'support':if(!action)return await auth.support(id,request,current,visitor,input);break;
        case 'suggestions':return await suggestions.route(id,action,method,current,input,url);
        case 'suggestion-replies':if(id&&!action&&method==='DELETE')return await suggestions.removeReply(id,current);break;
        case 'catalog':if(!id&&method==='GET')return await works.catalog(url,current);break;
        case 'works':
          if(id&&action==='comments'){const work=await works.active(id);return await comments.thread(id,request,current,input,work.account);}
          if(id&&action)return await works.work(id,action,request,current,input);break;
        case 'authors':
          if(!id&&method==='GET')return await comments.profileSearch(url);
          if(id)return await works.profile(id,action,request,current,input);break;
        case 'comments':if(id&&!action)return await comments.editComment(id,request,current,input);break;
        case 'notices':if(!id)return await comments.notices(request,current);break;
        case 'drafts':if(!action)return await works.drafts(id,request,current,input);break;
        case 'messages':return await messages.inbox(id,action,request,current,input);
        case 'blocks':if(!action)return await messages.block(id,request,current,input);break;
        case 'reports':if(!id)return await messages.report(request,current,input);break;
        case 'admin':if(id&&!action)return await messages.moderation(id,request,current,input);break;
      }
      return fail(404,'Route unavailable');
    }catch(error){
      if(error instanceof SocialError)return reply({error:error.message},error.status);
      console.error('Community v2 failed',error instanceof Error?error.name:'Unknown');
      return reply({error:'Community temporarily unavailable'},503);
    }
  };
}
