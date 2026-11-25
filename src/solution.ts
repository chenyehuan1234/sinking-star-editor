import type {LevelView,Vec3} from './shared';

export interface SolutionChange {
  id:number;
  position?:Vec3;
  rotation?:[number,number,number,number];
  scale?:Vec3;
  hidden?:boolean;
  open?:boolean;
  pressed?:boolean;
}
export interface SolutionStep {actor?:number;changes:SolutionChange[]}
export interface LevelSolution {
  version:1;
  design:string;
  steps:SolutionStep[];
}
export interface SolutionView {level:LevelView;solution:LevelSolution}
export const solutionStepLimit=4096;
export const solutionChangeLimit=32_768;
export const solutionSizeLimit=768*1024;
