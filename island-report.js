// Capture a single snapshot for the receipt, download and any explicit retry.
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const png=$('reportPng'), status=$('reportStatus'), files=$('reportFiles');
  const buttons=[$('reportCopy'),$('quickReport')];
  const retry=$('reportRetry');
  const localHint=$('reportHint').textContent;
  function refreshDestination() {
    const label=window.IslandDelivery?.destination();
    $('reportImageOption').hidden=!label;
    $('reportHint').textContent=label?'按下後，回合數值、建議與辨識結果會經 Cloudflare 轉送到'+label+'。':localHint;
    buttons.forEach(b=>b.textContent=label?'送出回報':'一鍵回報');
  }
  const fmt=n=>n??'—';
  function busy(value) {
    for(const button of [...buttons,$('reportImage'),$('reportForget')]) button.disabled=value;
  }
  const action=id=>Island.actions[id] || (Island.names[id] ? Island.names[id]+'訓練' : '未選');
  const phase={early:'開局',normal:'一般',camp:'暑假／URA'};
  const mood={best:'絕佳',good:'佳',normal:'普通',low:'不佳',bad:'極差'};
  let last, revision=0;

  function render(report) {
    const {turn:t,advice,capture:c}=report;
    const canvas=document.createElement('canvas');
    canvas.width=c?1560:840;canvas.height=1280;
    const g=canvas.getContext('2d');
    g.fillStyle='#0c1422';g.fillRect(0,0,canvas.width,canvas.height);
    if(c) g.drawImage(c.frame,840,0);
    const mint='#70e8be', white='#f3f6fc', light='#bbcbdf', gold='#ffda8c';
    function text(s,y,size=26,color=white,x=40,width=760) {
      g.fillStyle=color;
      g.font=(size>27?'bold ':'')+size+'px "Microsoft JhengHei", sans-serif';
      g.fillText(s,x,y,width);
    }
    function rule(y) {g.fillStyle='#2a4056';g.fillRect(40,y,760,2);}
    text('UmaSpark   /   無人島戰馬助手',62,28,mint);
    text(new Date(report.createdAt).toLocaleString('zh-TW',{hour12:false}),62,22,light,510,290);
    text('第 '+report.turnNumber+' 回合 · '+report.kind,133,42);
    text('首選　'+report.choice,201,34,gold);
    text(advice.best?.why??'尚無可比較的建議',245,24,light);
    text('備選　'+(advice.options.slice(1,3).map(o=>o.label).join('、')||'—'),290);
    text('玩家改選　'+action(report.preference)+'　　 上回合　'+action(report.previous),333);
    rule(365);
    text(phase[t.phase]+'　 體力 '+fmt(t.energy)+'%　 幹勁 '+fmt(mood[t.mood])+'　 剩 '+fmt(t.remaining)+' 回合',414,27,mint);
    text('島訓券 '+fmt(t.tickets)+'　已用 '+fmt(t.used)+'　島訓 '+fmt(t.islandHeads)+' 人　外出 '+fmt(t.outings)+' 次',458);
    text('取券差 '+fmt(t.toTicket)+' 點　期限 '+fmt(t.deadline)+' 回合　失敗率上限 '+(t.maxFail??10)+'%',502);
    const row=(cells,y,color)=>cells.forEach((v,i)=>text(String(fmt(v)),y,24,color,40+i*110,105));
    row(['訓練','人數','主屬性','其他','Pt','失敗%','靈感'],568,light);
    t.trains.forEach((a,i)=>row([Island.names[i],a.heads,a.gain,a.extra,a.pt,a.fail,a.hint?'有':'—'],613+44*i,white));
    rule(821);
    text('達標評估　'+report.level,870,28,mint);
    row(['項目','速','耐','力','意','智','Pt'],919,light);
    row(['目前',...t.stats],961,white);
    row(['目標',...t.targets],1003,white);
    text('已花 '+fmt(t.spent)+' Pt　'+(advice.warnings.join(' · ')||''),1045,22,light);
    rule(1074);
    if(c) {
      text('預覽 · '+Island.names[c.slot]+'　'+(c.source==='stream'?'視窗分享':'截圖')+'　'+new Date(c.at).toLocaleTimeString('zh-TW'),1120,27,mint);
      row(['原讀值',...c.raw.stats],1164,white);
      text('體力 '+fmt(c.raw.energy)+'%　人數 '+fmt(c.raw.heads)+'　失敗率 '+fmt(c.raw.fail)+'%　技能 Pt +'+fmt(c.raw.gains[5]),1205,24);
      text(c.preview,1246,22,gold);
    } else {
      text('未附遊戲畫面',1130,28,light);
      text('本次回報只含目前的回合資料與建議。',1178,24,light);
    }
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG')),'image/png'));
  }
  function clear() {
    revision++;
    if(png.hasAttribute('href')) URL.revokeObjectURL(png.href);
    png.removeAttribute('href');
    last=null;files.hidden=true;retry.hidden=true;status.textContent='';
    busy(false);
  }
  async function deliver(snapshot) {
    const id=revision;
    retry.hidden=true;
    busy(true);
    status.textContent='正在傳送回報…';
    try {
      const receipt=await IslandDelivery.send(snapshot);
      if(id===revision) status.textContent='已送達'+snapshot.destination+' · '+receipt+
        (snapshot.attach?'（含裁切圖）':'（未附畫面）');
    } catch {
      if(id!==revision) return;
      status.textContent='尚未確認送達。請檢查連線和收件設定，或先下載備份。';
      retry.hidden=false;
    } finally {
      if(id===revision) busy(false);
    }
  }
  async function submit() {
    clear();
    const id=revision;
    busy(true);
    status.textContent='正在製作回報圖…';
    try {
      const report={schema:'umaspark-island-feedback-v1',createdAt:new Date().toISOString(),
        kind:$('reportKind').value,...IslandReadings.report(),capture:IslandCapture.report()};
      const name='umaspark-turn-'+report.turnNumber+'-'+Date.now();
      const destination=window.IslandDelivery?.destination();
      const attach=!!report.capture && (!destination || $('reportImage').checked);
      const image=render(attach?report:{...report,capture:null});
      if(destination) {
        const blob=await image;
        if(id!==revision) return;
        last={report,name,blob,destination,attach};
        png.href=URL.createObjectURL(blob);png.download=name+'.png';
        files.hidden=false;
        await deliver(last);
        return;
      }
      // Keep the clipboard call inside the click, even when encoding takes time.
      let copied=false;
      try {
        if(navigator.clipboard?.write && window.ClipboardItem) {
          await navigator.clipboard.write([new ClipboardItem({'image/png':image})]);
          copied=true;
        }
      } catch { /* File download works without clipboard access. */ }
      const blob=await image;
      if(id!==revision) return;
      last={report,name};
      png.href=URL.createObjectURL(blob);png.download=name+'.png';
      files.hidden=false;
      if(!copied) png.click();
      status.textContent=(report.capture?'已附預覽畫面。':'未附畫面。')+
        (copied?'回報圖已複製，請貼到聊天室傳給開發者。':'無法複製，已改用下載。請傳送 PNG 檔。');
    } catch {
      if(id===revision) status.textContent='回報圖製作失敗，請重試。';
    } finally {
      if(id===revision) busy(false);
    }
  }
  $('reportData').onclick=()=>{
    if(!last) return;
    const {report,name}=last;
    const capture=report.capture;
    const data={...report,capture:capture?{...capture,frame:last.attach===false?null:capture.frame.toDataURL('image/png')}:null};
    const a=document.createElement('a');
    a.download=name+'.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  retry.onclick=()=>{if(last && !retry.hidden) deliver(last);};
  $('reportImage').onchange=clear;
  $('reportCopy').onclick=submit;
  $('quickReport').onclick=()=>{submit();$('reportCopy').closest('.report-box').scrollIntoView({block:'center'});};
  window.addEventListener('reportdestination',()=>{clear();refreshDestination();});
  refreshDestination();
  $('reportForget').onclick=clear;
  window.addEventListener('pagehide',clear);
  $('capture').addEventListener('nextturn',clear);
  $('capture').addEventListener('resetreport',clear);
})();
