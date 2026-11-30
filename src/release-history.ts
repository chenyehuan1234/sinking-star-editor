export interface ReleaseHistoryEntry {
  version:string;
  title:string;
  notes:string;
  publishedAt:string;
  prerelease:boolean;
}

const repository='https://github.com/chenyehuan1234/sinking-star-editor';
export const releasesApi='https://api.github.com/repos/chenyehuan1234/sinking-star-editor/releases';
const versionPattern=/^[\w.-]{1,100}$/;
export function releasePage(version:string){
  return repository+'/releases/tag/'+encodeURIComponent(version);
}

export function releaseHistoryLink(value:unknown,base=repository){
  if(typeof value!=='string'||!value||value.length>4096)return;
  try{
    const url=new URL(value,base);
    if(url.protocol==='https:'&&!url.username&&!url.password&&
      ['https://github.com','https://raw.githubusercontent.com'].includes(url.origin))return url.href;
  }catch{}
}

export function releaseHistoryPage(rows:unknown):ReleaseHistoryEntry[]{
  if(!Array.isArray(rows))throw Error('GitHub 返回的版本记录无效');
  return rows.flatMap(row=>{
    if(row?.draft!==false||typeof row.tag_name!=='string'||!versionPattern.test(row.tag_name)||
      typeof row.published_at!=='string'||!Number.isFinite(Date.parse(row.published_at)))return [];
    return [{
      version:row.tag_name,
      title:typeof row.name==='string'&&row.name.trim()?row.name:row.tag_name,
      notes:typeof row.body==='string'?row.body:'',
      publishedAt:row.published_at,
      prerelease:row.prerelease===true,
    }];
  });
}
