// Run on the maintainer's machine with gh authenticated. Never expose a public read route.
import {execFileSync} from 'node:child_process';
const repo='Healer20021108/umaspark-reports';
const api=(url)=>JSON.parse(execFileSync('gh',['api','repos/'+repo+url],
  {encoding:'utf8',maxBuffer:8*1024*1024,windowsHide:true}));
const info=api('');
if(info.private!==true || info.visibility!=='private' || info.full_name!==repo)
  throw new Error('請先確認私人回報庫設定。');
const [when,id,mode]=process.argv.slice(2);
if(when && !/^\d{4}-\d{2}-\d{2}$/.test(when)) throw new Error('日期格式為 YYYY-MM-DD（UTC）');
if(id && !/^[a-f0-9]{12,64}$/.test(id)) throw new Error('請輸入回報編號');
const tree=api('/git/trees/'+encodeURIComponent(info.default_branch)+'?recursive=1');
if(tree.truncated) throw new Error('檔案過多，請改用私人庫的 git clone 讀取完整資料。');
const entries=tree.tree.filter(e=>e.type==='blob' &&
  /^reports\/\d{4}-\d{2}-\d{2}\/[a-f0-9]{64}\.json$/.test(e.path) &&
  (!when || e.path.startsWith('reports/'+when+'/'+(id||''))));
if(id && entries.length!==1) throw new Error('請確認回報日期與編號。');
if(!when){
  const counts={};
  for(const item of entries) {
    const day=item.path.split('/')[1];
    counts[day]=(counts[day]||0)+1;
  }
  console.log(JSON.stringify(counts,null,2));
} else {
  for(const item of entries){
    const blob=api('/git/blobs/'+item.sha);
    const record=JSON.parse(Buffer.from(blob.content,'base64').toString('utf8'));
    if(id){
      if(mode!=='--image' && record.capture) delete record.capture.frame;
      console.log(JSON.stringify(record,null,2));
    } else console.log(JSON.stringify({id:item.path.split('/')[2].slice(0,12),created:record.createdAt,
      kind:record.kind,turn:record.turnNumber,suggestion:record.suggestion,player:record.preference,
      image:!!record.capture?.frame}));
  }
}
