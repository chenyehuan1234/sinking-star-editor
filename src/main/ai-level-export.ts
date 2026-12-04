import fs from 'node:fs/promises';
import path from 'node:path';
import {aiLevelBatchFormat,aiLevelVersion,type AiLevel} from '../ai-level';
import type {ExportResult} from '../export-types';

export type AiExportRow={
  id:string;title:string;level?:Extract<AiLevel,{version:3}>;notes:string[];
};

export async function writeAiLevelExport(file:string,rows:AiExportRow[],writeMain:(file:string,data:string)=>Promise<void>):Promise<ExportResult>{
  const levels=rows.flatMap(({level})=>level?[level]:[]);
  let reportPath:string|undefined;

  try{
    if(!levels.length||rows.some(row=>row.notes.length)){
      const summary=[
        '# AI v3 转换报告','',
        `已导出 ${levels.length} / ${rows.length} 关。`,'',
        '再次导入时会按 V3 的分屏设置生成镜头，并分配新的原生对象 ID。物件和环境采用 V3 预设。请按备注补全机关，并在游戏中验证可玩性。','',
        ...(levels.length?['- '+path.basename(file)]:[]),
      ];
      for(const row of rows)if(row.notes.length)summary.push('',`## ${row.title}（${row.id}）`, '',
        row.level?'已生成 v3。':'跳过此关。','',...row.notes.map(note=>'- '+note));
      const stem=file.replace(/(?:\.ai-levels?)?\.json$/i,'')+'.conversion';
      for(let n=1;;n++){
        const target=stem+(n===1?'':'-'+n)+'.md';
        const handle=await fs.open(target,'wx').catch(error=>{
          if(error.code!=='EEXIST')throw error;
        });
        if(!handle)continue;
        reportPath=target;
        try{await handle.writeFile(summary.join('\n')+'\n','utf8');}finally{await handle.close();}
        break;
      }
    }
    if(levels.length){
      const document=levels.length===1?levels[0]:{format:aiLevelBatchFormat,version:aiLevelVersion,
        levels:levels.map(({format,version,...fields})=>fields)};
      await writeMain(file,JSON.stringify(document,null,2)+'\n');
    }
  }catch(error){
    if(reportPath)await fs.unlink(reportPath).catch(()=>{});
    throw error;
  }
  return {path:levels.length?file:reportPath!,files:Number(levels.length>0)+Number(Boolean(reportPath)),levelCount:levels.length,reportPath};
}
