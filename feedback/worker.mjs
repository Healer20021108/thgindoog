// Stateless, write-only relay. Reports and cropped frames live in the private repo.
import { Buffer } from 'node:buffer';

const origin='https://healer20021108.github.io';
const maxBytes=1_000_000;
const kinds=['回合問題','建議不合理','辨識錯誤','達標評估有誤','操作異常'];
const actions=['0','1','2','3','4','rest','outing','race','island','required',null];
const headers={
  'Access-Control-Allow-Origin':origin, 'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type', 'Cache-Control':'no-store', 'Vary':'Origin'
};
const respond=(status,body={ok:false})=>Response.json(body,{status,headers});
function check(condition) { if(!condition) throw new Error('invalid report'); }
function only(obj,keys) {
  check(obj && typeof obj==='object' && !Array.isArray(obj));
  return Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
}
function numbers(obj,keys) {
  const data=only(obj,keys);
  check(Object.values(data).every(n=>n===null || (Number.isInteger(n)&&n>=0&&n<=20000)));
  return data;
}
function series(v,n=6) {
  check(Array.isArray(v) && v.length===n && v.every(x=>x===null || (Number.isInteger(x)&&x>=0&&x<=20000)));
  return v;
}
function date(s) {
  check(typeof s==='string' && s.length===24 && new Date(s).toISOString()===s);
  return s;
}
function capture(c) {
  if(!c) return null;
  check(['image','stream'].includes(c.source) && ['0','1','2','3','4'].includes(c.slot));
  const raw=numbers(c.raw,['energy','heads','fail','buildGap']);
  raw.stats=series(c.raw.stats);
  raw.gains=series(c.raw.gains);
  if(c.raw.caps!=null) raw.caps=series(c.raw.caps,5);
  raw.mood=c.raw.mood==='best'?'best':null;
  check(Array.isArray(c.crop)&&c.crop.length===3&&c.crop.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  const reviewed=only(c.reviewed,['energy','heads','fail','buildGap','mood',
    ...IslandIndices.flatMap(i=>['stats-'+i,'gain'+i,...(i<5?['caps-'+i]:[])])]);
  for(const [k,v] of Object.entries(reviewed))
    check(typeof v==='string' && (k==='mood'?moods.includes(v):/^\d{0,5}$/.test(v)));
  if(c.frame!=null) {
    check(typeof c.frame==='string' && c.frame.startsWith('data:image/jpeg;base64,/9j/') &&
      c.frame.length<=950000 && /^[A-Za-z0-9+/]+=*$/.test(c.frame.slice(23)));
    const bytes=Buffer.from(c.frame.slice(23),'base64');
    check(bytes.length>100 && bytes.at(-2)===255 && bytes.at(-1)===217);
  }
  return {source:c.source,at:date(c.at),slot:c.slot,crop:c.crop,raw,reviewed,
    ticketConfirmed:c.ticketConfirmed===true,frame:c.frame??null};
}
const IslandIndices=[0,1,2,3,4,5];
const moods=['','unknown','bad','low','normal','good','best'];
function clean(r) {
  check(r.schema==='umaspark-island-submit-v1' && kinds.includes(r.kind));
  check(Number.isInteger(r.turnNumber) && r.turnNumber>0 && r.turnNumber<=9999);
  check(actions.includes(r.preference) && actions.includes(r.previous) && actions.includes(r.suggestion));
  check(['unknown','risk','met','missed','pace','blocked'].includes(r.level));
  const t=r.turn;
  check(['early','normal','camp'].includes(t.phase) && moods.includes(t.mood));
  const turn=numbers(t,['energy','tickets','used','islandHeads','outings','remaining','toTicket',
    'deadline','build','low','maxFail','spent','ticketEstimate']);
  turn.phase=t.phase;turn.mood=t.mood;
  for(const key of ['race','required','overflow','outingTicket']) turn[key]=t[key]===true;
  for(const key of ['stats','targets','limits','facilities']) turn[key]=series(t[key]);
  if(t.caps!=null) turn.caps=series(t.caps,5);
  check(Array.isArray(t.priority)&&t.priority.length===5);
  turn.priority=t.priority.map(x=>x===true);
  check(Array.isArray(t.trains)&&t.trains.length===5);
  turn.trains=t.trains.map(a=>({...numbers(a,['heads','pt','gain','extra','fail','bond']),hint:a.hint===true}));
  return {schema:r.schema,createdAt:date(r.createdAt),kind:r.kind,turnNumber:r.turnNumber,
    previous:r.previous,preference:r.preference,suggestion:r.suggestion,level:r.level,
    missedSkill:r.missedSkill===true,turn,capture:capture(r.capture)};
}

async function save(report,env,send) {
  const base='https://api.github.com/repos/'+env.INBOX;
  const auth={Authorization:'Bearer '+env.REPORT_TOKEN,Accept:'application/vnd.github+json',
    'User-Agent':'UmaSpark-island-reports','Content-Type':'application/json'};
  const api=(url,options={})=>send(url,{headers:auth,redirect:'error',signal:AbortSignal.timeout(8000),...options});
  const info=await api(base);
  if(!info.ok) return respond(503);
  const repo=await info.json();
  if(repo.private!==true || repo.visibility!=='private' || repo.full_name!==env.INBOX || repo.archived)
    return respond(503);

  const data=Buffer.from(JSON.stringify(report));
  const digest=await crypto.subtle.digest('SHA-256',data);
  const id=Buffer.from(digest).toString('hex');
  const day=report.createdAt.slice(0,10);
  const file='reports/'+day+'/'+id+'.json';
  const result=await api(base+'/contents/'+file,{method:'PUT',
    body:JSON.stringify({message:'Report '+day+' '+id.slice(0,12),content:data.toString('base64')})});
  // A retry after a lost response must not create a second commit or replace a file.
  if(result.status===422 || result.status===409) {
    const prior=await api(base+'/contents/'+file);
    if(!prior.ok) return respond(503);
    const entry=await prior.json();
    if(entry.encoding!=='base64' || !Buffer.from(entry.content,'base64').equals(data)) return respond(503);
  } else if(result.status!==201) return respond(503);
  return respond(201,{ok:true,id:id.slice(0,12)});
}

export async function handle(request,env,send=fetch) {
  if(new URL(request.url).pathname!=='/reports') return respond(404);
  if(request.headers.get('Origin')!==origin) return respond(403);
  if(request.method==='OPTIONS') return new Response(null,{status:204,headers});
  if(request.method!=='POST') return respond(405);
  if(!env.REPORT_TOKEN || !env.INBOX) return respond(503);
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json') return respond(415);
  const size=Number(request.headers.get('Content-Length'));
  if(!size || size>maxBytes || request.headers.has('Content-Encoding')) return respond(413);
  try {
    const allowed=await env.SUBMISSIONS.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'});
    if(!allowed.success) return respond(429);
    let report;
    try {
      const reader=request.body.getReader();
      const chunks=[];
      let total=0;
      while(true) {
        const {done,value}=await reader.read();
        if(done) break;
        total+=value.length;
        if(total>maxBytes) {await reader.cancel();return respond(413);}
        chunks.push(value);
      }
      report=clean(JSON.parse(Buffer.concat(chunks).toString()));
    } catch {return respond(400);}
    return await save(report,env,send);
  } catch {return respond(503);}
}
export default {fetch(request,env) {return handle(request,env);}};
