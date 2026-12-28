(() => {
  'use strict';
  const I=window.Island, $=id=>document.getElementById(id);
  const key='umaspark-island-v1';
  const training=I.names.slice(0,5);
  const actionLabel=id=>I.actions[id] ?? (training[id] ? training[id]+'訓練' : '未推薦');
  function fresh() {
    return {history:[],turn:{...I.newTurn(),outings:0,low:30,maxFail:10,
      stats:Array(6).fill(null),targets:[null,null,null,null,null,7000],limits:Array(6).fill(null),caps:Array(5).fill(null),
      priority:[true,false,true,false,false],spent:0}};
  }
  let session=fresh(), manual=false;
  try {
    const data=JSON.parse(localStorage.getItem(key));
    if(data && Array.isArray(data.history) && data.turn?.trains?.length===5 && data.turn.stats?.length===6)
      session={...data,turn:{...fresh().turn,...data.turn}};
  } catch { $('notice').textContent='無法讀取本機紀錄，將暫存在此頁。'; }
  function persist() {
    try { localStorage.setItem(key,JSON.stringify(session)); }
    catch { $('notice').textContent='瀏覽器無法保存這一局，關閉前請匯出。'; }
  }
  function el(tag,parent,text,cls) {
    const node=document.createElement(tag);
    if(text!=null) node.textContent=text;
    if(cls) node.className=cls;
    parent.append(node);
    return node;
  }
  const bindings=[];
  const setters=new Map();
  const facilities=[...training,'海之家'];
  facilities.forEach((name,i)=>field($('facilities'),name+' Lv.','facilities.'+i,'number',99));
  function field(parent,label,path,type='number',max=9999,aria=label) {
    const wrap=el('label',parent,label);
    const input=el(typeof type==='object'?'select':'input',wrap);
    if(typeof type==='object') {
      for(const [k,v] of Object.entries(type)) input.add(new Option(v,k));
    } else {
      input.type=type;
      if(type==='number') {
        input.min='0'; input.max=max; input.placeholder='—';input.inputMode='numeric';
      }
      if(type==='text') input.maxLength=80;
      if(type==='checkbox') {wrap.className='check';wrap.prepend(input);}
    }
    input.id='i-'+path.replaceAll('.','-');
    input.setAttribute('aria-label',aria);
    const steps=path.split('.'), last=steps.pop();
    setters.set(input.id.slice(2),(target,value)=>{
      const obj=steps.reduce((o,k)=>o[k],target);
      obj[last]=type==='number'?Number(value):value;
    });
    const owner=()=>steps.reduce((obj,k)=>obj[k],session.turn);
    const sync=()=>{
      const v=owner()[last];
      if(type==='checkbox') input.checked=!!v;
      else input.value=v??'';
    };
    bindings.push(sync);
    input.oninput=()=>{
      const v=type==='checkbox'?input.checked:type==='number' ?
        (input.value==='' ? null : Math.min(max,Math.max(0,Math.floor(input.valueAsNumber)))):input.value;
      owner()[last]=v;
      if(type==='number' && input.value!=='' && Number(input.value)!==v) sync();
      update();
    };
    input.onchange=sync;
    return input;
  }
  field($('state'),'育成階段','phase',{early:'開局拉情誼',normal:'一般回合',camp:'暑假／URA'});
  field($('state'),'體力 %','energy','number',100);
  field($('state'),'幹勁','mood',{unknown:'未確認',best:'絕佳',good:'佳',normal:'普通',low:'不佳',bad:'極差'});
  field($('state'),'可用外出次數','outings','number',99);
  field($('state'),'持有島訓券','tickets','number',99);
  field($('state'),'已用券數','used','number',99);
  field($('state'),'島訓預覽人數','islandHeads','number',6);
  field($('state'),'剩餘行動回合','remaining','number',150);
  for(const [k,v] of Object.entries({required:'本回合目標賽',race:'可自由出賽',overflow:'再練會溢券',outingTicket:'本次外出可取券'}))
    field($('flags'),v,k,'checkbox');
  for(const [k,v] of Object.entries({toTicket:'取券還差幾點',deadline:'期限剩幾回合',build:'每練建設點',low:'低體力線 %',maxFail:'可接受失敗率 %'}))
    field($('timing'),v,k,'number',k==='low'||k==='maxFail'?100:9999);
  function gridRow(parent,items) {
    const line=el('div',parent,null,'line');
    for(const s of items) el('span',line,s);
    return line;
  }
  const headers=['訓練','人數','主屬性','其他','Pt','失敗 %','靈感'];
  gridRow($('grid'),headers);
  training.forEach((name,i)=>{
    const row=gridRow($('grid'),[name]);
    ['heads','gain','extra','pt','fail','hint'].forEach((k,j)=>
      field(row,'','trains.'+i+'.'+k,k==='hint'?'checkbox':'number',[6,500,1200,500,100][j],name+' '+headers[j+1]));
    const cell=el('div',$('bond'));
    field(cell,name,'priority.'+i,'checkbox');
    field(cell,'','trains.'+i+'.bond','number',6,name+'待拉情誼人數');
  });
  const statLabels=['項目','目前','能力上限','目標','每回可加'];
  gridRow($('stats'),statLabels);
  I.names.forEach((name,i)=>{
    const row=gridRow($('stats'),[name]);
    ['stats','caps','targets','limits'].forEach((k,j)=>{
      if(k==='caps' && i===5) el('span',row,'—');
      else field(row,'',k+'.'+i,'number',i===5?20000:3000,name+' '+statLabels[j+1]);
    });
  });
  field($('more'),'已花 Pt','spent','number',20000);
  field($('more'),'本局賽道／角色','course','text');
  field($('more'),'確定已錯失的必拿技','lost','text');
  field($('more'),'本回合備註','note','text');
  function link(anchor,key) {
    const [s]=I.rules[key];
    anchor.href='https://www.youtube.com/watch?v=rhoKMRXBedQ&t='+s+'s';
    anchor.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+' ↗';
    anchor.target='_blank';anchor.rel='noopener';
  }
  for(const [id,[,title,text]] of Object.entries(I.rules)) {
    const line=el('div',$('rules'),null,'rule');
    link(el('a',line),id);
    const box=el('div',line);
    el('strong',box,title);
    el('p',box,text);
  }
  const levels={met:'已填目標達標',unknown:'資料待補',pace:'估計仍可追上',risk:'超出預估，考慮重養',missed:'回合用完，未達標',blocked:'必拿技錯失，考慮重養'};
  function progress() {
    const {level,rows}=I.assess(session.turn);
    $('level').textContent=levels[level];
    $('level').className=level;
    const list=$('progress');
    list.replaceChildren();
    if(session.turn.lost?.trim()) el('p',list,'已確認錯失 '+session.turn.lost);
    for(const r of rows) {
      const line=el('div',list,null,'bar');
      el('strong',line,r.name);
      el('span',line,(r.total??'—')+' / '+r.target);
      const meter=el('progress',list);
      meter.max=r.target;meter.value=r.total??0;meter.setAttribute('aria-label',r.name);
      const suffix=r.rate!=null && r.rate>0?' · 每回需 +'+r.rate:'';
      el('small',list,(r.gap==null?'待補現值':r.gap?'尚差 '+r.gap:'達標')+suffix+(r.state==='risk'?'，超出每回可加':'')+(r.overCap!=null?' · 目標高於能力上限 '+r.overCap:''),r.state);
    }
  }
  function update() {
    const {turn:t,history:h}=session;
    const {best,options,warnings}=I.advise(t,h);
    const end=t.remaining===0;
    $('turn').textContent='第 '+(h.length+1)+' 回合';
    $('choice').textContent=end?'本局回合已用完':best?.label??(warnings.some(w=>w.includes('已排除'))?'沒有合適的訓練':'等待回合資料');
    $('jump').textContent='第 '+(h.length+1)+' 回合　'+$('choice').textContent+'　↑ 查看建議';
    $('i-toTicket').placeholder=t.ticketEstimate!=null?'估 '+t.ticketEstimate:'—';
    $('why').textContent=end?'可更新結算數值，查看達標評估。':best?.why??'填入可行的訓練人數或收益，或使用範例。';
    $('source').hidden=!best || end;
    if (best) link($('source'),best.rule);
    $('others').replaceChildren();
    if(!end) for(const opt of options.slice(1,3)) {
      const line=el('div',$('others'));
      el('strong',line,'備選 · '+opt.label);
      el('small',line,opt.why);
    }
    $('alerts').replaceChildren();
    if(!end) for(const warning of warnings) el('small',$('alerts'),warning);
    const ids=t.required ? ['required'] : [...training.keys()].map(String).concat(
      t.phase!=='camp' && t.tickets ? ['island']:[],t.phase==='camp'?[]:['rest','race'],t.phase!=='camp'&&t.outings?['outing']:[]);
    const actual=$('actual'), prior=actual.value;
    actual.replaceChildren(new Option('選取實際行動',''));
    for(const id of ids) actual.add(new Option(actionLabel(id),id));
    if(!ids.includes(prior)) manual=false;
    actual.value=manual?prior:best?.id??'';
    $('save').disabled=end||!actual.value;
    $('undo').disabled=!h.length;
    $('memory').textContent=h.length?'上回合選了'+actionLabel(h.at(-1).action)+'。請更新本回合數值及券數。':'記錄時可改選其他行動。';
    if(t.ticketEstimate!=null && t.toTicket==null) $('memory').textContent+=' 預估取券還差 '+t.ticketEstimate+' 點，請核對後填入。';
    progress();
    persist();
    $('capture').dispatchEvent(new Event('turnupdate'));
  }
  window.IslandReadings = {
    report() {
      const {turn,history}=session;
      // Only share game data. Free-text notes and identifying labels stay local.
      const {note,course,lost,...state}=turn;
      return structuredClone({
        turnNumber:history.length+1, turn:state, missedSkill:Boolean(lost?.trim()),
        previous:history.at(-1)?.action??null,
        preference:manual && $('actual').value ? $('actual').value : null,
        advice:I.advise(turn,history), assessment:I.assess(turn),
        choice:$('choice').textContent, level:$('level').textContent
      });
    },
    preview(patch) {
      const t=structuredClone(session.turn);
      for(const [k,v] of Object.entries(patch)) setters.get(k)?.(t,v);
      return I.advise(t,session.history).best;
    },
    apply(patch) {
      for(const [k,v] of Object.entries(patch)) setters.get(k)?.(session.turn,v);
      bindings.forEach(fn=>fn());
      update();
    }
  };
  function redraw() {
    manual=false;
    bindings.forEach(fn=>fn());
    $('log').replaceChildren();
    const h=session.history;
    h.slice().reverse().forEach(({turn,action,suggested},i)=>{
      const row=el('details',$('log'));
      el('summary',row,'第 '+(h.length-i)+' 回合 · '+actionLabel(action)+'　建議 '+actionLabel(suggested));
      el('p',row,'體力 '+(turn.energy??'—')+'% · 券 '+(turn.tickets??0)+' · 可外出 '+(turn.outings??0)+' 次');
      el('p',row,I.names.map((n,j)=>n+' '+(turn.stats[j]??'—')).join(' · '));
      if(turn.course) el('p',row,turn.course);
      if(turn.facilities?.some(n=>n!=null))
        el('p',row,'設施等級 · '+facilities.map((n,j)=>n+' '+(turn.facilities[j]??'—')).join(' · '));
      if(turn.note) el('p',row,turn.note);
    });
    if(!h.length) el('small',$('log'),'尚未記錄行動');
    update();
  }
  $('actual').onchange=()=>{manual=true;$('save').disabled=!$('actual').value||session.turn.remaining===0;};
  $('save').onclick=()=>{
    if(!$('actual').value||session.turn.remaining===0) return;
    session=I.record(session,$('actual').value);
    $('capture').dispatchEvent(new Event('nextturn'));
    redraw();
  };
  $('undo').onclick=()=>{session=I.undo(session);session.turn={...fresh().turn,...session.turn};$('capture').dispatchEvent(new Event('nextturn'));redraw();};
  $('clear').onclick=()=>{session.turn.trains=I.newTurn().trains;redraw();};
  function start(demo) {
    if(JSON.stringify(session)!==JSON.stringify(fresh()) && !confirm('會取代目前的數值和回合紀錄，是否繼續？')) return;
    session=fresh();
    if(demo) {
      const t=session.turn;
      Object.assign(t,{phase:'normal',energy:72,mood:'good',tickets:1,used:1,islandHeads:3,outings:3,
        remaining:32,race:true,course:'阪神 2200m',facilities:[3,2,4,2,1,1],
        stats:[926,739,918,429,701,2629],limits:[45,30,35,30,25,150],caps:[1881,1714,1725,1624,1301],
        targets:[1700,1200,1500,1200,1200,7000],note:'示範用模擬資料'});
      t.trains=[2,1,3,1,2].map((heads,i)=>({heads,pt:[14,12,28,12,19][i],fail:0,gain:[24,15,32,13,21][i],hint:i===2}));
    }
    $('notice').textContent=demo?'範例為模擬回合。試著把島訓預覽改成 2 人，觀察首選變化。':'';
    $('capture').open=false;
    $('capture').dispatchEvent(new Event('resetreport'));
    redraw();
  }
  $('demo').onclick=()=>start(true);
  $('reset').onclick=()=>start(false);
  $('export').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(session,null,2)],{type:'application/json'}));
    a.download='umaspark-island-'+Date.now()+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  redraw();
})();
