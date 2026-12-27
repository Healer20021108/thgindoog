// Local-only reader for an aligned portrait training screen. All crops are relative to 720×1280.
(function () {
  'use strict';
  const columns = [60,176,292,408,524,596];
  const stats = columns.map((x,i)=>[x,861,i===5?109:85,37]);
  const gains = [26,146,260,375,490,594].map(x=>[x,804,97,32]);
  const energy = [232,158,324,7];
  const buildGap = [73,707,58,26];
  const dark = (r,g,b)=>r<174 && g<129 && b<128 && r>=b;
  const orange = (r,g,b)=>r>186 && g>72 && g<203 && b<119 && r-g>30;
  const white = (r,g,b)=>Math.min(r,g,b)>217;
  function mask(ctx,box,match) {
    const [x,y,w,h]=box;
    const {data}=ctx.getImageData(x,y,w,h);
    return Array.from({length:w},(_,i)=>Array.from({length:h},(_,j)=>{
      const k=4*(j*w+i);
      return +match(data[k],data[k+1],data[k+2]);
    }));
  }
  // Segment on blank columns. Reject merged or truncated text instead of guessing a whole number.
  function glyphs(cols) {
    const result=[];
    let start;
    for(let x=0;x<=cols.length;x++){
      if(cols[x]?.includes(1)){ start ??= x; continue; }
      if(start===undefined) continue;
      const group=cols.slice(start,x);
      start=undefined;
      const top=Math.min(...group.map(c=>c.indexOf(1)));
      const h=Math.max(...group.map(c=>c.lastIndexOf(1)))-top+1;
      if(h<cols[0].length*0.35 || group.length<2) continue;
      const bits=[];
      for(let j=0;j<20;j++) for(let i=0;i<14;i++)
        bits.push(group[Math.floor((i+0.5)*group.length/14)][top+Math.floor((j+0.5)*h/20)]);
      result.push({bits,ratio:group.length/h,h});
    }
    return result;
  }
  let alphabet;
  function templates() {
    const c=document.createElement('canvas');
    c.width=60; c.height=50;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    const chars=[];
    for(const font of ['bold 31px Arial','900 30px "Arial Black"','bold 32px system-ui','bold 26px Arial','bold 30px Verdana']) {
      ctx.font=font;
      for(const digit of '0123456789+%') {
        ctx.fillStyle='white';ctx.fillRect(0,0,60,50);
        ctx.fillStyle='black';ctx.fillText(digit,3,39);
        const group=glyphs(mask(ctx,[0,0,60,50],dark));
        if(group.length===1) chars.push({...group[0],digit});
      }
    }
    return chars;
  }
  function digits(ctx,box,color,max,kind='') {
    alphabet ??= templates();
    let value='';
    const groups=glyphs(mask(ctx,box,color));
    for(const {bits,ratio,h} of groups) {
      const matches={};
      for(const t of alphabet) {
        let distance=0;
        for(let j=0;j<bits.length;j++) distance+=bits[j]!==t.bits[j];
        const delta=distance/bits.length+Math.abs(ratio-t.ratio)*0.16;
        matches[t.digit]=Math.min(delta,matches[t.digit]??1);
      }
      const [a,b]=Object.entries(matches).sort((a,b)=>a[1]-b[1]);
      if(a[1]>0.225 || b[1]-a[1]<0.012 || h<box[3]*0.4) return null;
      value+=a[0];
    }
    if(kind==='gain') value=value.replace(/^\+/,'');
    if(kind==='fail') value=value.replace(/%$/,'');
    return /^(0|[1-9]\d*)$/.test(value) && Number(value)<=max ? Number(value) : null;
  }
  function bar(ctx) {
    const cols=mask(ctx,energy,(r,g,b)=>Math.max(r,g,b)-Math.min(r,g,b)>63 && Math.max(r,g,b)>155);
    let end=0;
    for(let i=0;i<cols.length && i-end<10;i++)
      if(cols[i].reduce((a,b)=>a+b,0)>=3) end=i+1;
    return end>=5 ? Math.round(100*end/cols.length) : null;
  }
  // Vertical column of circular portraits. Require edge contrast on several arcs.
  function countHeads(ctx) {
    const data=ctx.getImageData(570,170,150,716).data;
    let count=0;
    for(let i=0;i<6;i++) {
      let best=0;
      for(let dx=-6;dx<=6;dx+=3) for(let dy=-8;dy<=8;dy+=4) {
        let hits=0;
        for(let k=0;k<24;k++) {
          const a=Math.PI*k/12;
          const point=r=>4*(Math.round(76+dx+Math.cos(a)*r)+150*Math.round(66+i*114+dy+Math.sin(a)*r));
          const inside=point(38),edge=point(45),outside=point(50);
          const contrast=(p,q)=>Math.abs(data[p]-data[q])+Math.abs(data[p+1]-data[q+1])+Math.abs(data[p+2]-data[q+2]);
          if(Math.max(contrast(inside,edge),contrast(inside,outside))>145) hits++;
        }
        best=Math.max(best,hits);
      }
      if(best<15) break;
      count++;
    }
    return count||null;
  }
  function read(canvas) {
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const values=stats.map((b,i)=>digits(ctx,b,dark,i===5?15000:3000));
    const gainsFound=gains.map(b=>digits(ctx,b,orange,500,'gain'));
    const mood=mask(ctx,[588,151,11,14],(r,g,b)=>r>200 && g<145 && b>115);
    return {stats:values,energy:bar(ctx),gains:gainsFound,heads:countHeads(ctx),
      mood:mood.flat().filter(Boolean).length>100?'best':null,
      buildGap:digits(ctx,buildGap,white,999),
      fail:digits(ctx,[104,925,64,33],white,100,'fail')};
  }
  window.IslandVision={read,boxes:[...stats,...gains,energy,buildGap]};
})();
