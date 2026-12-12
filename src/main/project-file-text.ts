import {shareExpandedLimit} from '../share-types';

/** Existing local readers already accept up to 64 MiB. Count UTF-8 bytes. */
export function projectFileText(document:unknown,pretty=false):string{
  if(pretty){
    const text=JSON.stringify(document,null,2);
    if(Buffer.byteLength(text)<=shareExpandedLimit)return text;
  }
  const compact=JSON.stringify(document);
  if(Buffer.byteLength(compact)>shareExpandedLimit)throw Error('工程文件超过 64 MiB');
  return compact;
}
