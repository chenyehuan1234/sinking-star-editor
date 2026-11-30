import {releaseHistoryPage,releasesApi,type ReleaseHistoryEntry} from '../release-history';

const pageSize=100;
const cacheTime=15*60*1000;

export class ReleaseHistory {
  private checkedAt=0;
  private entries:ReleaseHistoryEntry[]=[];
  private pending?:Promise<ReleaseHistoryEntry[]>;

  constructor(private readonly fetchPage:(url:string,options:RequestInit)=>Promise<Response>=fetch){}

  list(refresh=false):Promise<ReleaseHistoryEntry[]>{
    if(this.pending)return this.pending;
    if(!refresh&&Date.now()-this.checkedAt<cacheTime)return Promise.resolve(this.entries);
    const pending=this.load().then(entries=>{
      this.entries=entries;
      this.checkedAt=Date.now();
      return entries;
    }).finally(()=>{this.pending=undefined;});
    this.pending=pending;
    return pending;
  }

  private async load(){
    const entries=new Map<string,ReleaseHistoryEntry>(),signal=AbortSignal.timeout(10000);
    for(let page=1;;page++){
      const response=await this.fetchPage(releasesApi+'?per_page='+pageSize+'&page='+page,{
        headers:{Accept:'application/vnd.github+json'},signal,
      });
      if(!response.ok)throw Error('GitHub HTTP '+response.status);
      const rows:unknown=await response.json();
      const parsed=releaseHistoryPage(rows);
      for(const entry of parsed)if(!entries.has(entry.version))entries.set(entry.version,entry);
      if(!Array.isArray(rows)||rows.length<pageSize)break;
    }
    return [...entries.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
  }
}
