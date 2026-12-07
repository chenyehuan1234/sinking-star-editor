export const suggestionTypes=[
  ['workflow','操作效率'],['feature','功能缺失'],['interface','界面指引'],['bug','异常Bug'],['other','其他'],
] as const;

export type SuggestionType=typeof suggestionTypes[number][0];
export const suggestionLimits={scene:500,pain:900,expected:900,reply:1500} as const;
export const suggestionsRoute='/api/v2/suggestions';

export interface CommunitySuggestion {
  id:string;
  kind:SuggestionType;
  scene:string;
  pain:string;
  expected:string;
  author:string;
  created:string;
  reply:string;
  replyAuthor:string|null;
  repliedAt:string|null;
  account?:string;
  replyCount?:number;
}

export interface SuggestionReply {
  id:string;
  account:string|null;
  author:string|null;
  parent:string|null;
  parentAuthor:string|null;
  body:string;
  created:string;
  official:number;
  deleted:number;
  replyCount:number;
}
