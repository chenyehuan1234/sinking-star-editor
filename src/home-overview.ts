import type {HomeProject} from './home-types';

// The project list excludes standalone levels, but they are still resumable work.
export function homeOverview(entries:readonly HomeProject[]){
  let latest:HomeProject|undefined;
  let projects=0,standalone=0;
  for(const entry of entries){
    if(entry.missing)continue;
    if(entry.singleLevel)standalone++;
    else projects++;
    if(!latest||entry.modified>latest.modified)latest=entry;
  }
  return {latest,projects,standalone};
}
