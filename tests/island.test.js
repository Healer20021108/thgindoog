const { test } = require('node:test');
const assert = require('node:assert/strict');
const I = require('../island.js');
test('保留設施等級與目標賽，按實際訓練估算缺口，不把預估寫成取券事實',()=>{
  const t=example();
  Object.assign(t,{course:'京都 2000m',facilities:[3,2,4,2,1,1],toTicket:98,build:55});
  const next=I.record({turn:t,history:[]},'2');
  assert.equal(next.turn.ticketEstimate,43);
  assert.equal(next.turn.toTicket,null);
  next.turn.facilities[0]=4;
  assert.equal(next.history[0].turn.facilities[0],3);
  assert.equal(next.turn.course,'京都 2000m');
  assert.equal(I.record({turn:t,history:[]},'race').turn.ticketEstimate,undefined);
});
test('高風險全部排除後仍比較出賽；人數不明時不假設全是一人練習',()=>{
  const t=example();
  Object.assign(t,{phase:'early',tickets:0});
  t.trains[0].fail=99;
  assert.equal(I.advise(t,[]).best?.id,'race');
  t.trains[0]={heads:1,pt:10,fail:0};
  t.trains[4]={heads:1,pt:5,fail:0};
  assert.equal(I.advise(t,[]).best.id,'4');
  t.trains[0].heads=null;
  assert.equal(I.advise(t,[]).best.id,'race');
  t.phase='camp';
  t.trains[0].fail=t.trains[4].fail=100;
  assert.equal(I.advise(t,[]).best,undefined);
});
test('不沿用上一回合的現值誤判重養，零回合不再推薦',()=>{
  const t=example();
  Object.assign(t,{remaining:1,stats:[800],targets:[810],limits:[12]});
  const next=I.record({turn:t,history:[]},'0');
  assert.equal(next.turn.remaining,0);
  assert.equal(I.assess(next.turn).level,'unknown');
  assert.equal(I.advise(next.turn,next.history).best,undefined);
  assert.equal(next.history[0].turn.stats[0],800);
});
test('重養評估只採用玩家填的目標及預估上限，已花 Pt 仍計入累積',()=>{
  const t={remaining:5, stats:[800,null,null,null,null,4000],targets:[1000,null,null,null,null,7000],spent:2600};
  assert.equal(I.assess(t).level,'unknown');
  t.limits=[35,null,null,null,null,100];
  assert.equal(I.assess(t).level,'risk');
  t.limits[0]=50;
  assert.equal(I.assess(t).level,'pace');
  t.remaining=0;
  assert.equal(I.assess(t).level,'missed');
  t.stats[0]=1000;
  t.spent=3000;
  assert.equal(I.assess(t).level,'met');
  t.lost='關鍵金技';
  assert.equal(I.assess(t).level,'blocked');
});
test('只記實際選擇，跨回合防連賽，撤銷後能還原', () => {
  const t=example();
  t.islandHeads=1;
  assert.equal(I.advise(t,[]).best.id,'race');
  const s=I.record({turn:t,history:[]},'required');
  assert.equal(s.turn.trains[0].heads,null);
  assert.equal(I.advise(t,s.history).best.id,'0');
  assert.equal(I.undo(s).turn.trains[0].heads,2);
  assert.equal(I.undo(s).history.length,0);
  const next=I.record({turn:t,history:[]},'island');
  assert.equal(next.turn.tickets,0);
  assert.equal(next.turn.used,2);
  Object.assign(t,{energy:15,outings:1,outingTicket:true,tickets:0});
  assert.equal(I.advise(t,[]).best.id,'outing');
  const after=I.record({turn:t,history:[]},'outing');
  assert.equal(after.turn.outings,0);
  assert.equal(after.turn.tickets,1);
});
test('同樣差 98 點，取券期限與溢出風險能改變決策；目標賽優先', () => {
  const t=example();
  Object.assign(t,{tickets:0,energy:18,toTicket:98,deadline:3,build:55});
  assert.equal(I.advise(t,[]).best.id,'rest');
  t.deadline=2;
  assert.equal(I.advise(t,[]).best.id,'0');
  Object.assign(t,{tickets:1,used:0,overflow:true});
  assert.equal(I.advise(t,[]).best.id,'island');
  t.required=true;
  assert.equal(I.advise(t,[]).best.id,'required');
  assert.equal(I.advise(t,[]).options.length,1);
});
test('合宿比較技能點，避開超出可接受失敗率的格子，開局看優先設施與情誼', () => {
  const turn = example();
  Object.assign(turn,{phase:'camp', maxFail:10});
  turn.trains[2]={heads:2,pt:55,fail:2};
  assert.equal(I.advise(turn,[]).best.id,'2');
  turn.trains[2].fail=11;
  assert.equal(I.advise(turn,[]).best.id,'0');
  Object.assign(turn,{phase:'early',tickets:0,priority:[true,false,false,false,false]});
  turn.trains[2]={heads:2,pt:28,fail:0};
  turn.trains[0].bond=2;
  assert.equal(I.advise(turn,[]).best.id,'0');
});

test('接近能力上限只計有效增量並提醒，到頂後改推其他訓練，上限跨回合保留',()=>{
  const t=example();
  Object.assign(t,{phase:'camp',stats:[1870,700,null,null,null,null],caps:[1881,1714,null,null,null]});
  t.trains[0]={heads:3,pt:20,gain:30,fail:0};
  t.trains[1]={heads:2,pt:20,gain:20,fail:0};
  let result=I.advise(t,[]);
  assert.equal(result.best.id,'0');
  assert.match(result.warnings.join(),/速度距上限只剩 11，這次會浪費 19 點/);
  assert.match(result.warnings.join(),/已查看 2 \/ 5 格/);
  t.stats[0]=1881;
  result=I.advise(t,[]);
  assert.equal(result.best.id,'1');
  assert.match(result.warnings.join(),/速度已達上限 1881/);
  assert.deepEqual(I.record({turn:t,history:[]},'1').turn.caps,[1881,1714,null,null,null]);
  delete t.caps;
  assert.equal(I.advise(t,[]).best.id,'0');
  Object.assign(t,{caps:[1881],targets:[1900]});
  assert.equal(I.assess(t).rows[0].overCap,1881);
});

function example() {
  const turn = I.newTurn();
  Object.assign(turn, { energy:85, phase:'normal', tickets:1, used:1, islandHeads:3, race:true });
  turn.trains[0] = { heads:2, pt:24, fail:0 };
  return turn;
}
test('03:32 第二張起三人島訓，不能把一般訓練人數當島訓', () => {
  const turn = example();
  assert.equal(I.advise(turn, []).best.id, 'island');
  turn.islandHeads = 2;
  turn.trains[0].heads = 4;
  assert.equal(I.advise(turn, []).best.id, '0');
});
