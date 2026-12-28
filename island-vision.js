// Local-only reader. Input is a 720×1280 portrait, possibly with window chrome.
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
  const ink = limit=>(r,g,b)=>r-b>25 && g<limit && r>g;

  // Locate the turquoise header ending immediately above the white stat cells.
  // The game may inset the content inside a titled or letterboxed window.
  function statStrip(ctx) {
    const top=690, height=340, pixels=ctx.getImageData(0,top,720,height).data;
    const rows=[];
    for(let y=0;y<height;y++){
      let left=720,right=0,hits=0,light=0;
      for(let x=0;x<720;x+=2) {
        const k=(y*720+x)*4, r=pixels[k],g=pixels[k+1],b=pixels[k+2];
        if(g>140 && g<227 && g-r>41 && Math.abs(b-g)<32){
          hits++;left=Math.min(left,x);right=x;
        }
        if(white(r,g,b)) light++;
      }
      rows.push({left,right,hits,light});
    }
    let best=null;
    for(let y=18;y<height-40;y++){
      if(rows[y].hits<195 || rows[y+1].hits>110 || rows[y+7].light<140) continue;
      const band=rows.slice(y-17,y+1).filter(row=>row.hits>148);
      if(band.length<10) continue;
      const median=key=>band.map(r=>r[key]).sort((a,b)=>a-b)[Math.floor(band.length/2)];
      const left=median('left'),width=median('right')+2-left;
      if(width<475 || Math.abs(left+width/2-360)>85) continue;
      if(!best || best.score<rows[y].hits) best={left,scale:width/668,y:top+y+1,score:rows[y].hits};
    }
    return best;
  }
  function layout(ctx,strip) {
    const {left,scale:s,y}=strip;
    const x=n=>Math.round(left+(n-26)*s);
    const box=([a,b,w,h])=>[x(a),Math.round(y+b*s),Math.round(w*s),Math.round(h*s)];
    // The first five cells have a second (cap) row. Pt is centered across both.
    const cells=[56,170,284,397,510,595].map((a,i)=>box([a,1,i===5?99:85,i===5?47:29]));
    const colors=[
      [45,194,(r,g,b)=>g>120 && g-r>37 && g-b>54],
      [233,486,(r,g,b)=>b>125 && b-g>43 && g-r>38],
      [526,680,(r,g,b)=>b>140 && g-r>55 && b-r>66 && Math.abs(b-g)<44],
      [530,665,(r,g,b)=>r>170 && r-g>70 && b-g>19]
    ];
    // Rest / Training / Skills, and Race on the following row. The hint
    // portrait on this screen is not a training partner.
    const home=colors.filter(([l,r,test],i)=>{
      const region=box([l,i===3?267:145,r-l,55]);
      return mask(ctx,region,test).flat().filter(Boolean).length>region[2]*region[3]*0.16;
    }).length>=3;
    const gainsAt=gains.map(([a,b,w,h])=>box([a,b-861,w,h]));
    return {cells,home,gainsAt,gap:box([73,707-861,58,26]),fail:box([104,925-861,64,33])};
  }

  // Find the blue start of the energy gradient independently of the stat panel.
  // A title bar shifts the two by different amounts when the game is resized.
  function meter(ctx,{left,scale}) {
    const start=Math.round(left+204*scale), top=95;
    const area=mask(ctx,[start-20,top,60,190],(r,g,b)=>b>185 && b-r>90 && g-r>55 && b-g>19);
    let best=null;
    for(let j=0;j<area[0].length;j++){
      const row=area.map(col=>col[j]);
      const first=row.indexOf(1);
      if(first<0 || first>34) continue;
      const n=row.slice(first).indexOf(0);
      const length=n===-1?row.length-first:n;
      if(length<5) continue;
      let depth=0;
      while(area[first+3][j+depth]) depth++;
      if(depth<9 || depth>40) continue;
      const score=length+depth-Math.abs(first-20);
      if(!best || score>best.score) best={score,x:start-20+first,y:top+j+Math.floor(depth/2)};
    }
    if(!best) return null;
    const width=Math.round(276*scale);
    return [best.x,best.y-3,width,7];
  }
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
  // A resized window often leaves only 1-2 source pixels per stroke. Compare
  // local stroke coverage instead of requiring an exact binary pixel match.
  function coverage(bits) {
    return bits.map((_,i)=>{
      let total=0;
      for(let y=-1;y<=1;y++) for(let x=-1;x<=1;x++)
        if(i%14+x>=0 && i%14+x<14) total+=bits[i+14*y+x]||0;
      return total/9;
    });
  }
  let alphabet;
  function templates() {
    const c=document.createElement('canvas');
    c.width=60; c.height=50;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    const chars=[];
    for(const font of ['bold 31px Arial','900 30px "Arial Black"','bold 32px system-ui','bold 26px Arial','bold 30px Verdana',
      '32px Arial','31px Verdana','500 32px system-ui','600 32px system-ui']) {
      ctx.font=font;
      for(const digit of '0123456789+%') {
        ctx.fillStyle='white';ctx.fillRect(0,0,60,50);
        ctx.fillStyle='black';ctx.fillText(digit,3,39);
        const group=glyphs(mask(ctx,[0,0,60,50],dark));
        if(group.length===1) chars.push({...group[0],digit,smooth:coverage(group[0].bits)});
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
      const smooth=kind==='stat'?coverage(bits):null;
      for(const t of alphabet) {
        let distance=0;
        for(let j=0;j<bits.length;j++)
          distance+=smooth?(smooth[j]-t.smooth[j])**2:Number(bits[j]!==t.bits[j]);
        const delta=distance/bits.length+Math.abs(ratio-t.ratio)*0.16;
        matches[t.digit]=Math.min(delta,matches[t.digit]??1);
      }
      const [a,b]=Object.entries(matches).sort((a,b)=>a[1]-b[1]);
      if(a[1]>(smooth?0.16:0.225) || b[1]-a[1]<0.012 || h<box[3]*0.4) return null;
      value+=a[0];
    }
    if(kind==='gain') value=value.replace(/^\+/,'');
    if(kind==='fail') value=value.replace(/%$/,'');
    return /^(0|[1-9]\d*)$/.test(value) && Number(value)<=max ? Number(value) : null;
  }
  function currentStat(ctx,box,max) {
    // Window scaling lightens thin strokes. Retry only rejected readings.
    for(const limit of [175,165,180]) {
      const n=digits(ctx,box,ink(limit),max,'stat');
      if(n!==null) return n;
    }
    return null;
  }
  function bar(ctx,region) {
    if(!region) return null;
    const cols=mask(ctx,region,(r,g,b)=>Math.max(r,g,b)-Math.min(r,g,b)>63 && Math.max(r,g,b)>155);
    let end=0;
    for(let i=0;i<cols.length && i-end<10;i++)
      if(cols[i].reduce((a,b)=>a+b,0)>=3) end=i+1;
    return end>=cols.length-4?100:end>=5?Math.round(100*end/cols.length):null;
  }
  // Vertical column of circular portraits. Require edge contrast on several arcs.
  function countHeads(ctx,strip) {
    const {scale,left,y}=strip || {scale:1,left:26,y:861};
    const width=Math.round(150*scale);
    const data=ctx.getImageData(Math.round(left+544*scale),Math.round(y-691*scale),width,Math.round(716*scale)).data;
    let count=0;
    for(let i=0;i<6;i++) {
      let best=0;
      for(let dx=-6;dx<=6;dx+=3) for(let dy=-8;dy<=8;dy+=4) {
        let hits=0;
        for(let k=0;k<24;k++) {
          const a=Math.PI*k/12;
          const point=r=>4*(Math.round((76+dx+Math.cos(a)*r)*scale)+width*Math.round((66+i*114+dy+Math.sin(a)*r)*scale));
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
  function inspect(canvas) {
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const strip=statStrip(ctx);
    const {cells,home,gainsAt,gap,fail}=strip?layout(ctx,strip):
      {cells:stats,home:false,gainsAt:gains,gap:buildGap,fail:[104,925,64,33]};
    const values=cells.map((b,i)=>{
      const max=i===5?15000:3000;
      return strip?currentStat(ctx,b,max):digits(ctx,b,dark,max);
    });
    // Without a panel or any legible stats, background art can look like
    // a depleted bar and lead to a spurious rest recommendation.
    const located=!!strip || values.some(v=>v!==null);
    const track=strip?meter(ctx,strip):located?energy:null;
    const boxes=[...cells];
    if(track) boxes.push(track);
    const mood=track && mask(ctx,[track[0]+track[2]+32,track[1]-7,11,14],(r,g,b)=>r>200 && g<145 && b>115);
    const data={stats:values,energy:bar(ctx,track),gains:Array(6).fill(null),heads:null,
      mood:mood && mood.flat().filter(Boolean).length>100?'best':null,buildGap:null,fail:null};
    if(located && !home) {
      boxes.push(...gainsAt,gap,fail);
      data.gains=gainsAt.map(b=>digits(ctx,b,orange,500,'gain'));
      data.heads=countHeads(ctx,strip);
      data.buildGap=digits(ctx,gap,white,999);
      data.fail=digits(ctx,fail,white,100,'fail');
    }
    return {data,boxes,home,aligned:!!strip};
  }
  window.IslandVision={inspect,read:canvas=>inspect(canvas).data};
})();
