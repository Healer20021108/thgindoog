(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const canvas=$('screen'), video=$('video'), ctx=canvas.getContext('2d',{willReadFrequently:true});
  // Keep one clean, cropped frame paired with its OCR result, before drawing guides.
  const clean=document.createElement('canvas');
  clean.width=canvas.width;clean.height=canvas.height;
  const cleanCtx=clean.getContext('2d');
  let sample=null;
  function discardSample() {
    sample=null;
    cleanCtx.clearRect(0,0,clean.width,clean.height);
    ctx.clearRect(0,0,canvas.width,canvas.height);
  }
  const message=s=>{$('scanStatus').textContent=s;};
  let stream, image, revision=0, timer;
  const fields={};
  function numeric(parent,label,key,max) {
    const box=document.createElement('label'), input=document.createElement('input');
    input.type='number';input.min=0;input.max=max;input.placeholder='—';input.inputMode='numeric';
    input.id='read-'+key;
    box.append(label,input);$(parent).append(box);
    return input;
  }
  const crop=['水平位置 %','垂直位置 %','範圍大小 %'].map((name,i)=>{
    const node=numeric('crop',name,'crop'+i,100);
    node.min=i===2?10:0;node.value=i===2?100:50;
    node.onchange=()=>{if(!node.checkValidity()||!node.value) node.value=i===2?100:50;scan();};
    return node;
  });
  Island.names.forEach((name,i)=>{
    fields['stats-'+i]=numeric('readings',name,'stat'+i,i===5?15000:3000);
    if(i<5) $('slot').add(new Option(name,i));
  });
  Island.names.slice(0,5).forEach((name,i)=>{fields['caps-'+i]=numeric('readings',name+'上限','cap'+i,3000);});
  for(const [key,name,max] of [['energy','體力 %',100],['heads','人數',6],['fail','失敗率 %',100]])
    fields[key]=numeric('readings',name,key,max);
  Island.names.forEach((name,i)=>{fields['gain'+i]=numeric('readings','+'+name,'gain'+i,500);});
  fields.buildGap=numeric('readings','建設尚差','buildGap',999);
  const mood=document.createElement('label');
  mood.innerHTML='幹勁<select id="read-mood"><option value="">未辨識</option><option value="best">絕佳</option><option value="good">佳</option><option value="normal">普通</option><option value="low">不佳</option><option value="bad">極差</option></select>';
  $('readings').append(mood);
  fields.mood=$('read-mood');
  const trainingOnly=['heads','fail','buildGap',...Island.names.map((_,i)=>'gain'+i)];
  const live=document.createElement('button');
  live.className='btn btn-secondary';live.hidden=true;live.textContent='連續預覽';
  $('stop').before(live);
  function freeze() {
    clearInterval(timer);timer=null;live.textContent='連續預覽';
  }
  function startPreview() {
    freeze();
    scan();timer=setInterval(scan,1200);live.textContent='凍結畫面';
  }
  live.onclick=()=>timer?freeze():startPreview();
  $('review').addEventListener('focusin',freeze);
  function stop() {
    revision++;
    freeze();
    stream?.getTracks().forEach(t=>t.stop());
    stream=null;video.srcObject=null;
    image?.close();image=null;
    discardSample();
    $('stop').hidden=live.hidden=$('review').hidden=true;
    message('');
  }
  function scan() {
    const src=image||video;
    const w=image?image.width:video.videoWidth, h=image?image.height:video.videoHeight;
    if(!w||!h) return message('尚無畫面，請重新選取來源。');
    const [x,y,size]=crop.map(input=>Number(input.value)/100);
    const scale=Math.min(w/720,h/1280)*size;
    const sw=scale*720, sh=scale*1280;
    discardSample();
    ctx.drawImage(src,(w-sw)*x,(h-sh)*y,sw,sh,0,0,720,1280);
    const {data,boxes,home,aligned}=IslandVision.inspect(canvas);
    cleanCtx.drawImage(canvas,0,0);
    sample={at:new Date().toISOString(),source:stream?'stream':'image',raw:data,crop:[x,y,size],home};
    for(const id of trainingOnly) fields[id].closest('label').hidden=home;
    $('slot').closest('label').hidden=$('award').closest('label').hidden=home;
    $('award').checked=false;
    for(const [id,input] of Object.entries(fields)) {
      if(id.startsWith('stats-')) input.value=data.stats[id.at(-1)]??'';
      else if(id.startsWith('caps-')) input.value=data.caps[id.at(-1)]??'';
      else if(id.startsWith('gain')) input.value=data.gains[id.at(-1)]??'';
      else input.value=data[id]??'';
    }
    ctx.lineWidth=2;
    boxes.forEach(([l,t,w,h,read])=>{
      ctx.strokeStyle=read?'#00ffc3':'#ffc340';ctx.setLineDash(read?[]:[6,4]);
      ctx.strokeRect(l-1,t-1,w+2,h+2);
    });
    ctx.setLineDash([]);
    $('stop').hidden=$('review').hidden=false;
    live.hidden=!stream;
    preview();
    const mode=home?'育成主畫面':aligned?'已對齊能力欄':'未自動定位，請核對框線';
    message((stream?'視窗分享中。':'截圖已載入。')+mode+'，讀到 '+data.stats.filter(v=>v!=null).length+
      ' / 6 項現值。'+(home?'進入遊戲的「訓練」後再讀取人數、增量和失敗率。':'請核對數字、人數及失敗率。'));
  }
  $('upload').onclick=()=>$('file').click();
  $('file').onchange=async e=>{
    const file=e.target.files[0];
    e.target.value='';
    if(!file) return;
    stop();
    const id=revision;
    try {
      const bmp=await createImageBitmap(file);
      if(id!==revision) return bmp.close();
      image=bmp;scan();
    } catch {if(id===revision) {stop();message('讀圖失敗，請選擇 PNG、JPEG 或 WebP。');}}
  };
  $('share').onclick=async()=>{
    if(!navigator.mediaDevices?.getDisplayMedia) return message('此環境無法分享，請用桌面瀏覽器開啟 HTTPS 或 localhost，或選擇截圖。');
    stop();
    const id=revision;
    try {
      const s=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
      if(id!==revision) return s.getTracks().forEach(t=>t.stop());
      stream=s;
      s.getVideoTracks()[0].onended=()=>{if(id===revision)stop();};
      $('stop').hidden=false;video.srcObject=s;
      await video.play();
      if(id===revision) startPreview();
    } catch {if(id===revision) {stop();message('未啟用視窗分享，可改用截圖或手填。');}}
  };
  $('stop').onclick=stop;$('rescan').onclick=scan;
  $('capture').ontoggle=()=>{if(!$('capture').open) stop();};
  window.addEventListener('pagehide',stop);
  function readings(validate=false) {
    const slot=$('slot').value, patch={};
    for(const [key,input] of Object.entries(fields)) {
      if(sample?.home && trainingOnly.includes(key)) continue;
      if(validate ? !input.reportValidity() : !input.validity.valid) return;
      if(input.value==='') continue;
      if(key==='buildGap') {
        if($('award').checked) patch.toTicket=input.value;
        continue;
      }
      if(key==='heads'||key==='fail') patch['trains-'+slot+'-'+key]=input.value;
      else if(!key.startsWith('gain')) patch[key]=input.value;
    }
    const selected='trains-'+slot+'-';
    if(fields.gain5.value) patch[selected+'pt']=fields.gain5.value;
    if(fields['gain'+slot].value) patch[selected+'gain']=fields['gain'+slot].value;
    const rest=[0,1,2,3,4].filter(i=>String(i)!==slot).map(i=>fields['gain'+i].value);
    if(rest.every(x=>x!=='')) patch[selected+'extra']=rest.reduce((sum,v)=>sum+Number(v),0);
    return patch;
  }
  function preview() {
    if($('review').hidden) return;
    if(sample?.home) {
      $('previewChoice').textContent='主畫面只讀取現值。請進入「訓練」比較各格收益。';
      return;
    }
    const patch=readings();
    const best=patch && IslandReadings.preview(patch);
    $('previewChoice').textContent=best && Object.keys(patch).length ?
      '套用後預估首選 · '+best.label+'。'+best.why:'待補資料';
  }
  $('review').addEventListener('input',preview);
  $('capture').addEventListener('turnupdate',preview);
  $('capture').addEventListener('nextturn',()=>{
    if(!stream) return stop();
    freeze();
    discardSample();
    $('review').hidden=true;
    message('視窗仍分享中。切到新回合的訓練畫面後，按連續預覽。');
  });
  window.IslandCapture={
    report() {
      if(!sample || !$('capture').open || $('review').hidden) return null;
      const frame=clean.cloneNode(false);
      frame.getContext('2d').drawImage(clean,0,0);
      return {...sample,frame,slot:$('slot').value,preview:$('previewChoice').textContent,
        reviewed:Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value])),
        ticketConfirmed:$('award').checked};
    }
  };
  $('apply').onclick=()=>{
    freeze();
    const patch=readings(true);
    if(!patch) return;
    IslandReadings.apply(patch);
    const n=Object.keys(patch).length;
    const target=sample?.home?'本回合':'本回合與'+Island.names[$('slot').value]+'訓練';
    message(n?'已套用 '+n+' 項到'+target+'。空欄保留原值。':'沒有可套用的數字，請調整範圍或手動輸入。');
  };
})();
