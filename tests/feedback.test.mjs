import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../feedback/worker.mjs';
import I from '../island.js';

const origin='https://healer20021108.github.io';
const target='Healer20021108/umaspark-reports';
test('只接受指定來源的寫入請求，沒有公開讀取途徑',async()=>{
  const req=(method,from=origin,path='/reports')=>new Request('https://test.dev'+path,{method,headers:{Origin:from}});
  const allowed=await handle(req('OPTIONS'),{});
  assert.equal(allowed.status,204);
  assert.equal(allowed.headers.get('Access-Control-Allow-Origin'),origin);
  assert.equal((await handle(req('POST','https://example.com'),{})).status,403);
  assert.equal((await handle(req('GET'),{})).status,405);
  assert.equal((await handle(req('GET',origin,'/reports/2026-01-01/123.json'),{})).status,404);
});
function example(){
  return {schema:'umaspark-island-submit-v1',kind:'回合問題',turnNumber:2,createdAt:new Date().toISOString(),
    preference:'2',suggestion:'island',previous:null,level:'unknown',
    turn:{...I.newTurn(),stats:Array(6).fill(null),targets:[null,null,null,null,null,7000],
      limits:Array(6).fill(null),priority:[true,false,true,false,false],note:'do not send',course:'private'}};
}
function submit(data,github,overrides={}){
  const body=JSON.stringify(data);
  const request=new Request('https://example.org/reports',{method:'POST',
    headers:{origin,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))},body});
  return handle(request,{INBOX:target,REPORT_TOKEN:'fixture',SUBMISSIONS:{limit:async()=>({success:true})},...overrides},github);
}
test('收件庫必須為私人且帳號和名稱一致',async()=>{
  for(const repo of [{private:false,visibility:'public',full_name:target},{private:true,visibility:'private',full_name:'other/repo'}]){
    let writes=0;
    const result=await submit(example(),async(url,opts)=>{
      if(opts.method==='PUT') writes++;
      return Response.json(repo);
    });
    assert.equal(result.status,503);
    assert.equal(writes,0);
  }
});
test('同一筆重試只認相同內容，不覆蓋舊檔，不上傳自填文字',async()=>{
  const r=example();
  let prior;
  const send=async(url,opts)=>{
    if(!url.includes('/contents/')) return Response.json({full_name:target,private:true,visibility:'private'});
    assert.match(url,/\/reports\/\d{4}-\d\d-\d\d\/[a-f0-9]{64}\.json$/);
    if(opts.method!=='PUT') return Response.json({encoding:'base64',content:prior});
    if(prior) return Response.json({},{status:422});
    const payload=JSON.parse(opts.body);
    assert.equal(payload.sha,undefined);
    prior=payload.content;
    return Response.json({},{status:201});
  };
  const first=await submit(r,send);
  assert.equal(first.status,201);
  assert.deepEqual(await first.json(),await (await submit(r,send)).json());
  const stored=JSON.parse(Buffer.from(prior,'base64').toString());
  assert.equal(stored.turn.note,undefined);
  assert.equal(stored.turn.course,undefined);
  assert.equal(stored.preference,'2');
  prior='b3RoZXI=';
  assert.equal((await submit(r,send)).status,503);
});
test('回報格式錯誤、超出限制或未設定寫入權限時不轉送',async()=>{
  let calls=0;
  const send=async()=>{calls++;return Response.json({})};
  assert.equal((await submit({},send)).status,400);
  assert.equal((await submit({...example(),preference:'備註'},send)).status,400);
  assert.equal((await submit({...example(),capture:{frame:'other'}},send)).status,400);
  assert.equal((await submit(example(),send,{REPORT_TOKEN:''})).status,503);
  assert.equal((await submit(example(),send,{SUBMISSIONS:{limit:async()=>({success:false})}})).status,429);
  assert.equal((await submit({text:'a'.repeat(1000001)},send)).status,413);
  assert.equal(calls,0);
});
test('GitHub 連線、權限及寫入失敗都不回傳成功編號或內部錯誤',async()=>{
  const repo={full_name:target,private:true,visibility:'private'};
  for(const send of [
    async()=>{throw new Error('sensitive failure')},
    async()=>Response.json({message:'sensitive failure'},{status:401}),
    async(url,opts)=>opts.method==='PUT'?Response.json({message:'sensitive failure'},{status:403}):Response.json(repo)
  ]){
    const result=await submit(example(),send);
    assert.equal(result.status,503);
    assert.deepEqual(await result.json(),{ok:false});
  }
});
