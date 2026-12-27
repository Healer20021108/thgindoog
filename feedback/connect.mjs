// Interactive setup for the maintainer. The access token goes directly into Wrangler.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
const cwd=fileURLToPath(new URL('.',import.meta.url));
const owner='Healer20021108', repo=owner+'/umaspark-reports';
const config=JSON.parse(readFileSync(new URL('wrangler.jsonc',import.meta.url),'utf8'));
if(config.name!=='umaspark-island-reports' || config.vars.INBOX!==repo)
  throw new Error('請核對收件端設定。');
function gh(...args){
  const result=spawnSync('gh',['api','--hostname','github.com',...args],{cwd,encoding:'utf8'});
  if(result.error) throw result.error;
  if(result.status===0) return JSON.parse(result.stdout);
  if(result.stderr.includes('HTTP 404')) return null;
  throw new Error('無法確認 GitHub 權限。請檢查網路與 gh auth status。');
}
function run(executable,args){
  const result=spawnSync(executable,args,{cwd,stdio:'inherit'});
  if(result.status!==0) throw new Error('設定尚未完成，請確認上方提示。');
}
if(!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('請在互動終端機執行。');
if(process.env.GH_HOST && process.env.GH_HOST!=='github.com') throw new Error('請使用 github.com。');
if(spawnSync('gh',['auth','status','--hostname','github.com','--active'],{cwd,stdio:'ignore'}).status!==0)
  run('gh',['auth','login','--hostname','github.com','--git-protocol','https','--web','--skip-ssh-key']);
if(gh('user').login!==owner) throw new Error('請切換至 '+owner+' 再設定。');
const info=gh('repos/'+repo) ?? gh('user/repos','-X','POST','-f','name=umaspark-reports',
  '-F','private=true','-F','auto_init=true','-F','has_issues=false','-F','has_wiki=false');
if(!info || info.full_name!==repo || info.private!==true || info.visibility!=='private' || info.archived)
  throw new Error('回報庫必須是指定的私人庫。');
console.log('已確認私人庫 '+repo+'。正在確認已部署的 Worker。');
if(process.platform==='win32')
  run('cmd.exe',['/d','/c','wrangler.cmd secret list --config wrangler.jsonc']);
else run('wrangler',['secret','list','--config','wrangler.jsonc']);
console.log('請開啟下方 GitHub 頁面，選 Only select repositories，僅勾選 umaspark-reports。');
console.log('確認 Contents 為 Read and write，再按 Generate token。請勿將權杖傳給任何人。');
console.log('https://github.com/settings/personal-access-tokens/new?name=UmaSpark-reports&target_name=Healer20021108&expires_in=90&contents=write');
console.log('請等到 Wrangler 顯示 Enter a secret value 後，才將權杖貼入這個遮蔽輸入欄並按 Enter。');
if(process.platform==='win32')
  run('cmd.exe',['/d','/c','wrangler.cmd secret put REPORT_TOKEN --config wrangler.jsonc']);
else run('wrangler',['secret','put','REPORT_TOKEN','--config','wrangler.jsonc']);
console.log('已更新專用權杖，請驗證收件後再開啟網站的送出功能。');
