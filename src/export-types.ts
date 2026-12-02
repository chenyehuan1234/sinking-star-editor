import type {RunRequest,WorldProject} from './shared';
import type {NativeWorldProject} from './v08-types';
export const levelStudyFormat='sstar-level-study';
export const exportFormats=['ai-v3','project','runtime','study'] as const;
export interface ExportRequest {project:WorldProject|NativeWorldProject;scope:RunRequest;format:typeof exportFormats[number]}
export interface ExportResult {path:string;files:number;hash?:string;levelCount?:number;reportPath?:string}
