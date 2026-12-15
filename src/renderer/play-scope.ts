import type {RunRequest} from '../shared';

// Fresh is a start option on the full project, never an IPC mode or a subset.
export type PlayScope=RunRequest['mode']|'fresh';
export function playRequest(scope:PlayScope,view:string,selected:string[]):RunRequest{
 switch(scope){
  case 'fresh':return {mode:'world',levelIds:[],start:'fresh'};
  case 'world':return {mode:'world',levelIds:[]};
  case 'single':return {mode:'single',levelIds:view==='world'?[]:[view]};
  case 'subset':return {mode:'subset',levelIds:selected};
 }
}
