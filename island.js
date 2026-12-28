// 茶巴的無人島示範。時間為影片秒數，摘要只描述教學，評分參數另列。
(function (root) {
  'use strict';
  const rules = {
    target: [15, '阪神 2200m 的配卡', '示範採兩速兩力一智，種馬需要提供足夠實用技能，才能消化大量技能點。'],
    points: [39, '技能點目標', '作者以 7000 Pt 作為熟練參考，在這場中距離配置下，意志力過 1200 後更重視技能點。'],
    bond: [76, '開局拉情誼', '優先照顧最先興建設施對應的支援卡，示範先蓋速度與力量。'],
    save: [125, '人少時保留體力', '每格只有一人時，體力還多可練智力，體力不足可休息。'],
    overflow: [172, '避免浪費券', '再練一次會損失新券時，先消耗手上的島訓券。'],
    three: [212, '第二張券起', '島訓預覽有至少三人時，作者選擇直接用券。'],
    wait: [334, '等待好機會', '持券時等三人島訓或多人普通訓練。沒有好格可考慮出賽。'],
    friend: [360, '低體力', '可選友人外出，爭取彩圈機會，也可普通休息。'],
    weak: [634, '智力也要比較收益', '示範回顧時認為這格智力偏弱，出賽可能更好。'],
    mood: [722, '幹勁下降', '外出可同時調整幹勁、等待三人島訓。'],
    camp: [827, '暑假與 URA', '比較各格人數、技能點和落後的能力。合宿多次遇到好格有助衝高上限。'],
    replenish: [923, '外出取券', '當下體力低又沒券，利用能取券的友人外出準備下一回合。'],
    chain: [983, '記住上回合', '剛跑完目標賽又掉幹勁，再跑一場會壓縮下回合的選擇。當時有三人、靈感和友人機會。'],
    peak: [1049, '留意幹勁', '示範遇到五人訓練，幹勁未達最高，少拿了一些技能點。'],
    limited: [1133, '出賽受限', '無法出賽、幹勁也沒改善時，選相對好的訓練。'],
    far: [1289, '距離取券仍遠', '示範當下沒有券，距離下一張還差超過 80 點，當回合休息。80 點只描述該局。'],
    urgent: [1314, '趕在期限前取券', '後來還差 98 點，若再拖就來不及，這時改為訓練。判斷要連同剩餘回合一起看。']
  };
  const names = ['速度','耐力','力量','意志力','智力','技能 Pt'];
  const actions = { island:'島訓', rest:'休息', race:'參賽', outing:'友人外出', required:'目標賽' };
  function newTurn() {
    return { phase:'early', energy:null, mood:'unknown', tickets:0, used:0, islandHeads:null,
      facilities:Array(6).fill(null),course:'',
      trains:names.slice(0,5).map(()=>({ heads:null, pt:null, fail:null })) };
  }
  function advise(turn, history) {
    if (turn.remaining === 0) return {options:[],warnings:[]};
    const options = [];
    function add(id, score, why, rule) {
      options.push({id, label:actions[id] || names[id]+'訓練', score, why, rule});
    }
    const camp = turn.phase === 'camp';
    const early = turn.phase === 'early';
    const warnings = [];
    let excluded = 0;
    turn.trains.forEach((t,i)=>{
      if (t.heads == null && t.pt == null && t.gain == null && !t.bond) return;
      if (t.fail > (turn.maxFail ?? 10) || t.fail === 100) {
        warnings.push(names[i]+'失敗率 '+t.fail+'%，已排除');
        excluded++;
        return;
      }
      const why = [];
      const gap = turn.stats?.[i] == null ? 0 : Math.max(0,(turn.targets?.[i] || 0)-turn.stats[i]);
      const bond = early ? (t.bond || 0) * (turn.priority?.[i] ? 16 : 9) : 0;
      // Points past the ability cap are lost. The split of "extra" is unknown.
      const room = turn.caps?.[i] == null || turn.stats?.[i] == null ? Infinity
        : Math.max(0,turn.caps[i]-turn.stats[i]);
      const main = Math.min(t.gain || 0,room);
      const gain = main + (t.extra || 0);
      const bonus = Math.min(main,gap) * 0.6;
      const score = (t.heads || 0)*10 + (t.pt || 0)*(camp ? 1.5 : 1)
        + gain*0.45 + bonus + bond + (t.hint ? 7 : 0) - (t.fail ?? 5)*1.5 - (room ? 0 : 20);
      if (t.heads != null) why.push(t.heads+' 人');
      if (t.pt != null) why.push('+'+t.pt+' Pt');
      if (gain) why.push('五維合計 +'+gain);
      if (bonus) why.push('補'+names[i]+'缺口');
      if (bond) why.push((turn.priority?.[i]?'優先設施・':'')+'拉情誼 '+t.bond+' 人');
      if (t.hint) why.push('有靈感');
      if (!room) {
        why.push('已達能力上限');
        warnings.push(names[i]+'已達上限 '+turn.caps[i]+'，再練不會增加'+names[i]);
      } else if (t.gain > room)
        warnings.push(names[i]+'距上限只剩 '+room+'，這次會浪費 '+(t.gain-room)+' 點');
      why.push(t.fail == null ? '請確認失敗率' : '失敗率 '+t.fail+'%');
      add(String(i),score,why.join('，'),camp?'camp':early?'bond':'wait');
    });
    const trains = options.slice();
    const inspected = trains.length + excluded;
    const low = turn.energy != null && turn.energy <= (turn.low ?? 30);
    const urgent = !camp && turn.toTicket > 0 && turn.build > 0 && turn.deadline > 0 &&
      Math.ceil(turn.toTicket/turn.build) >= turn.deadline;
    if (urgent) {
      if (turn.deadline*turn.build < turn.toTicket) warnings.push('照目前估計，連續訓練仍可能趕不上取券');
      for (const t of trains) {
        t.score += 200;
        t.why = '剩 '+turn.deadline+' 回合，取券還差 '+turn.toTicket+' 點。'+t.why;
        t.rule = 'urgent';
      }
    }
    if (!camp && turn.tickets && turn.overflow)
      add('island', 2000, '繼續普通訓練會浪費島訓券', 'overflow');
    else if (!camp && turn.tickets && turn.used && turn.islandHeads >= 3)
      add('island', 1500, '第二張起已有三人以上參加島訓', 'three');
    if (!camp && low) add('rest',120,'體力偏低，先恢復體力',turn.toTicket>80?'far':'save');
    const raced = ['race','required'].includes(history.at(-1)?.action);
    const badMood = ['low','bad'].includes(turn.mood);
    const weak = inspected>0 && trains.every(t=>turn.trains[t.id].heads < 3 && t.score < 55);
    if (!camp && (!urgent || !trains.length)) {
      if (turn.outings > 0 && (low || badMood || turn.outingTicket)) {
        const take = low && !turn.tickets && turn.outingTicket;
        add('outing',take ? 180 : low ? 130 : badMood ? 64 : 25,
          take?'補體力並取得島訓券':low?'外出恢復體力':'等待較好的島訓，留意幹勁',take?'replenish':low?'friend':'mood');
      }
      if (turn.race && !low && !raced && weak)
        add('race',56,'普通訓練偏弱，可趁機出賽賺技能點','weak');
      if (weak && !low && early && turn.energy != null && trains.every(t=>{
        const n=turn.trains[t.id].heads;
        return n!=null && n<=1;
      })) {
        const wisdom = trains.find(t=>t.id==='4');
        if (wisdom) {
          wisdom.score += 58;
          wisdom.why = '人少時練智力保留體力。'+wisdom.why;
          wisdom.rule='save';
        }
      }
    }
    if (raced && !camp) warnings.push('上回合已出賽，暫緩非必要連賽');
    if (turn.mood !== 'best' && trains.some(t=>turn.trains[t.id].heads >= 5))
      warnings.push('多人訓練，幹勁未達最高可能少拿技能點');
    if (inspected && inspected < 5) warnings.push('已查看 '+inspected+' / 5 格，未填訓練不參與比較');
    if (turn.required) {
      options.length = warnings.length = 0;
      add('required',0,'本回合指定出賽','chain');
    }
    options.sort((a,b)=>b.score-a.score);
    return {best: options[0], options, warnings};
  }
  function record(session, action) {
    const {turn,history} = session;
    const entry = {turn:structuredClone(turn), action, suggested:advise(turn,history).best?.id ?? null};
    const next = {...structuredClone(turn), trains:newTurn().trains, required:false, race:false,
      overflow:false, islandHeads:null, outingTicket:false, toTicket:null, energy:null, mood:'unknown',
      note:'', stats:Array(6).fill(null)};
    if (turn.remaining > 0) next.remaining--;
    if (turn.deadline > 0) next.deadline--;
    delete next.ticketEstimate;
    if (/^[0-4]$/.test(action) && turn.toTicket>0 && turn.build>0)
      next.ticketEstimate=Math.max(0,turn.toTicket-turn.build);
    if (action==='island') {
      next.tickets=Math.max(0,turn.tickets-1);
      next.used++;
    }
    if (action==='outing') {
      next.outings=Math.max(0,turn.outings-1);
      if (turn.outingTicket) next.tickets++;
    }
    return {turn:next,history:[...history,entry]};
  }
  function undo(session) {
    if (!session.history.length) return session;
    return {turn:structuredClone(session.history.at(-1).turn),history:session.history.slice(0,-1)};
  }
  function assess(t) {
    const rows = [];
    const n = t.remaining;
    names.forEach((name,i)=>{
      if (!(t.targets?.[i]>0)) return;
      const current = t.stats?.[i];
      const total = current == null ? null : current + (i===5 ? (t.spent||0) : 0);
      const gap = total == null ? null : Math.max(0,t.targets[i]-total);
      const rate = gap != null && n>0 ? Math.ceil(gap/n) : null;
      const limit = t.limits?.[i];
      const state = gap == null ? 'unknown' : !gap ? 'met' : n===0 ? 'missed'
        : rate==null || limit==null ? 'unknown' : rate>limit ? 'risk' : 'pace';
      rows.push({name,total,gap,rate,state,target:t.targets[i],overCap:t.caps?.[i]<t.targets[i]?t.caps[i]:null});
    });
    const level = t.lost?.trim() ? 'blocked' : ['missed','risk','unknown','pace','met']
      .find(k=>rows.some(r=>r.state===k)) || 'unknown';
    return {level,rows};
  }
  const api = {rules,names,actions,newTurn,advise,record,undo,assess};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Island = api;
})(globalThis);
