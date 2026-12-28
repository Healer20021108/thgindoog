// Local-only reader. Input is a 720×1280 portrait, possibly with window chrome.
(function () {
  'use strict';
  const columns = [60,176,292,408,524,596];
  const stats = columns.map((x,i)=>[x,861,i===5?109:85,37]);
  const gains = [26,146,260,375,490,594].map(x=>[x,804,97,32]);
  const energy = [232,158,324,7];
  const buildGap = [73,707,58,26];
  const dark = (r,g,b)=>r<174 && g<129 && b<128 && r>=b;
  const white = (r,g,b)=>Math.min(r,g,b)>217;
  // How strongly a pixel belongs to the text. Cutoffs are relative to each box,
  // because window scaling blurs thin strokes into the background. Shared
  // windows arrive with half-resolution color, so prefer brightness.
  const luma=(r,g,b)=>0.3*r+0.59*g+0.11*b;
  const inks = {
    stat:(r,g,b)=>255-luma(r,g,b),            // brown or gold on white
    cap:(r,g,b)=>255-luma(r,g,b),
    fail:luma,                                // white on a saturated label
    gap:luma
  };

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
    // Numbers are right-aligned in five 112-unit cells, after the rank badge
    // and above a second (cap) row. Pt is centered across both rows.
    const cells=[0,1,2,3,4].map(i=>box([69+i*111.5,1,71,29]));
    cells.push(box([599,1,92,47]));
    const caps=[0,1,2,3,4].map(i=>box([74+i*111.5,31,66,20]));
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
    // Gains are centered over the same cells and slightly overlap the header.
    const gainsAt=[82,194,306,418,530,645].map(c=>box([c-52,-56,104,30]));
    return {cells,caps,home,gainsAt,gap:gapBox(ctx,box),fail:failBox(ctx,box)};
  }
  // The magenta "remaining" bar under the build meter. Skip its label and "pt".
  function gapBox(ctx,box) {
    const [x,y,w,h]=box([22,-185,126,100]);
    const cols=mask(ctx,[x,y,w,h],(r,g,b)=>r>110 && r-g>50 && b-g>35);
    let top=0,best=[0,0];
    for(let j=0;j<=h;j++) {
      if(j<h && cols.filter(c=>c[j]).length>w*0.6) continue;
      if(j-top>best[1]-best[0]) best=[top,j];
      top=j+1;
    }
    const [a,,width,limit]=box([77,0,47,36]);
    return best[1]-best[0]>=limit/3 && best[1]-best[0]<=limit ? [a,y+best[0],width,best[1]-best[0]] : null;
  }
  // The failure label is white text on one flat color. Its size and position
  // differ between regular and island training, so look for the shape itself.
  function failBox(ctx,box) {
    const [x,y,w,h]=box([0,50,720,72]), left=Math.max(0,x), width=Math.min(720,x+w)-left;
    const {data}=ctx.getImageData(left,y,width,h), seen=new Uint8Array(width*h);
    const [,,wide,tall]=box([0,0,100,10]);
    let best=null;
    for(let sy=4;sy<h;sy+=5) for(let sx=4;sx<width;sx+=8) {
      const from=sy*width+sx, base=[0,1,2].map(n=>data[from*4+n]);
      if(seen[from] || Math.max(...base)-Math.min(...base)<100) continue;
      const colCount=new Array(width).fill(0), rowCount=new Array(h).fill(0), next=[from];
      seen[from]=1;
      while(next.length) {
        const p=next.pop(), px=p%width, py=(p-px)/width;
        colCount[px]++;rowCount[py]++;
        for(const [q,ok] of [[p-1,px>0],[p+1,px<width-1],[p-width,py>0],[p+width,py<h-1]])
          if(ok && !seen[q] && base.every((v,n)=>Math.abs(data[q*4+n]-v)<48)) {seen[q]=1;next.push(q);}
      }
      // Ignore the pointer below the label and stray connected pixels.
      const span=(counts,share)=>{
        const limit=Math.max(...counts)*share, a=counts.findIndex(n=>n>=limit);
        return [a,counts.findLastIndex(n=>n>=limit)+1-a];
      };
      const [l,pw]=span(colCount,0.45), [t,ph]=span(rowCount,0.35);
      if(pw<wide*1.02 || pw>wide*1.7 || ph<tall*2.4 || ph>tall*4.6) continue;
      const fill=rowCount.slice(t,t+ph).reduce((a,b)=>a+b,0)/(pw*ph);
      if(fill>0.5 && fill<0.95 && (!best || fill>best.fill))
        best={fill,box:[left+l+Math.round(pw*0.5),y+t+1,Math.round(pw*0.44),ph-2]};
    }
    return best && best.box;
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
    // The track grows with maximum energy. Its right end meets a white rim.
    const from=Math.round(240*scale), rim=mask(ctx,[best.x+from,best.y-3,Math.round(110*scale),7],
      (r,g,b)=>Math.min(r,g,b)>185).findIndex(col=>col.reduce((a,b)=>a+b,0)>4);
    const width=rim>0?from+rim:Math.round(276*scale);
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
  function levels(ctx,[x,y,w,h],ink) {
    const {data}=ctx.getImageData(x,y,w,h);
    const cols=Array.from({length:w},(_,i)=>Array.from({length:h},(_,j)=>{
      const k=4*(j*w+i);
      return ink(data[k],data[k+1],data[k+2]);
    }));
    const sorted=cols.flat().sort((a,b)=>a-b);
    const low=sorted[Math.floor(sorted.length*0.2)], high=sorted[Math.floor(sorted.length*0.97)];
    return high-low<45 ? null : cut=>cols.map(col=>col.map(v=>+(v>low+(high-low)*cut)));
  }
  // Blurred neighbors touch. Cut an over-wide run at its thinnest column.
  function split(cols,[from,to]) {
    const part=cols.slice(from,to), sums=part.map(c=>c.reduce((a,b)=>a+b,0));
    const h=Math.max(...part.map(c=>c.lastIndexOf(1)))-Math.min(...part.filter(c=>c.includes(1)).map(c=>c.indexOf(1)))+1;
    // Too short to be a digit: glyphs() discards it.
    if(h<cols[0].length*0.35 || part.length<h*0.95) return [[from,to]];
    let at=-1;
    for(let i=Math.ceil(h*0.3);i<part.length-h*0.3;i++) if(at<0 || sums[i]<sums[at]) at=i;
    if(at<0 || sums[at]>h*0.5) return [[from,to]];
    return [...split(cols,[from,from+at]),...split(cols,[from+at+1,to])];
  }
  // Gains are orange or gold with a white rim over arbitrary art. Either match
  // the fill color, or keep only darker areas fully enclosed by the rim.
  function gainMasks(ctx,box) {
    const [x,y,w,h]=box, {data}=ctx.getImageData(x,y,w,h);
    const grid=f=>Array.from({length:w},(_,i)=>Array.from({length:h},(_,j)=>{
      const k=4*(j*w+i);
      return f(data[k],data[k+1],data[k+2]);
    }));
    const filled=[119,135,150].map(blue=>grid((r,g,b)=>+(r>186 && g>72 && g<blue+84 && b<blue && r-g>16)));
    const light=grid(luma), sorted=light.flat().sort((a,b)=>a-b), high=sorted[Math.floor(sorted.length*0.96)];
    const enclosed=[25,38,50,62].map(drop=>{
      const cols=light.map(col=>col.map(v=>+(v<high-drop))), next=[];
      const visit=(i,j)=>{if(cols[i]?.[j]===1){cols[i][j]=0;next.push([i,j]);}};
      // The header covers the lower rim, so do not enter from below.
      for(let i=0;i<w;i++) visit(i,0);
      for(let j=0;j<h;j++) {visit(0,j);visit(w-1,j);}
      while(next.length) {
        const [i,j]=next.pop();
        visit(i-1,j);visit(i+1,j);visit(i,j-1);visit(i,j+1);
      }
      return cols;
    });
    return [...filled,...enclosed];
  }
  // Segment on blank columns. Reject merged or truncated text instead of guessing a whole number.
  // Whether the strokes enclose some background, as in 0, 6, 8 and 9.
  function hole(group) {
    const h=group[0].length, open=group.map(c=>c.slice()), next=[];
    const visit=(i,j)=>{if(open[i]?.[j]===0){open[i][j]=1;next.push([i,j]);}};
    for(let i=0;i<group.length;i++) {visit(i,0);visit(i,h-1);}
    for(let j=0;j<h;j++) {visit(0,j);visit(group.length-1,j);}
    while(next.length) {
      const [i,j]=next.pop();
      visit(i-1,j);visit(i+1,j);visit(i,j-1);visit(i,j+1);
    }
    return open.flat().filter(v=>!v).length>2;
  }
  function glyphs(cols,whole=()=>false) {
    const result=[], runs=[];
    let start;
    for(let x=0;x<=cols.length;x++){
      if(cols[x]?.includes(1)){ start ??= x; continue; }
      if(start!==undefined) runs.push([start,x]);
      start=undefined;
    }
    const shape=([from,x])=>{
      const group=cols.slice(from,x);
      const top=Math.min(...group.map(c=>c.indexOf(1)));
      const h=Math.max(...group.map(c=>c.lastIndexOf(1)))-top+1;
      if(h<cols[0].length*0.35 || group.length<2) return null;
      const bits=[];
      for(let j=0;j<20;j++) for(let i=0;i<14;i++)
        bits.push(group[Math.floor((i+0.5)*group.length/14)][top+Math.floor((j+0.5)*h/20)]);
      return {bits,ratio:group.length/h,h,x:from,y:top,w:group.length,hole:hole(group)};
    };
    for(const [i,run] of runs.entries()) {
      const glyph=shape(run);
      if(glyph && whole(glyph,i===runs.length-1)) result.push(glyph);
      else result.push(...split(cols,run).map(shape).filter(Boolean));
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
  // A filled cross with four empty corners, whatever its stroke weight.
  function isPlus(bits) {
    let arms=0,corners=0;
    for(let i=0;i<14;i++) arms+=bits[9*14+i]|bits[10*14+i];
    for(let j=0;j<20;j++) arms+=bits[j*14+6]|bits[j*14+7];
    for(let j=0;j<5;j++) for(let i=0;i<4;i++)
      corners+=bits[j*14+i]+bits[j*14+13-i]+bits[(19-j)*14+i]+bits[(19-j)*14+13-i];
    return arms>=31 && corners<=20;
  }
  // Returns the value (or null) and the tight bounds of the text it came from.
  function locate(box,cols,max,kind='') {
    alphabet ??= templates();
    let groups=glyphs(cols,(g,last)=>{
      // Signs are as wide as two digits. Do not cut them in half.
      if(kind==='fail') g.sign=last && g.ratio>0.85 && g.ratio<1.5 && '%';
      if(kind==='gain') g.sign=g.ratio>0.75 && g.ratio<1.35 && isPlus(g.bits) && '+';
      return g.sign;
    });
    if(kind==='cap') {
      // "/1881": always four digits here, flush with the right edge. Anything
      // shorter is a partial reading, and the slash can pass for a digit.
      const end=groups.at(-1);
      if(groups.length<4 || groups.length>5 || end.x+end.w<box[2]*0.84) return {n:null,box};
      groups=groups.slice(-4);
    }
    let read=groups.map(g=>g.sign || classify(g,box,kind));
    if(kind==='gain') {
      // Boosted gains have an arrow icon before the plus sign.
      const plus=read.lastIndexOf('+');
      if(plus<0) return {n:null,box};
      groups=groups.slice(plus);read=read.slice(plus+1);
    }
    if(kind==='fail') read=read.includes('%')?read.slice(0,read.indexOf('%')):[null];
    const value=read.includes(null)?'':read.join('');
    const n=/^(0|[1-9]\d*)$/.test(value) && Number(value)<=max ? Number(value) : null;
    if(!groups.length) return {n,box};
    const edge=(key,size,f)=>f(...groups.map(g=>g[key]+(size?g[size]:0)));
    const l=edge('x',0,Math.min),t=edge('y',0,Math.min);
    return {n,box:[box[0]+l-2,box[1]+t-2,edge('x','w',Math.max)-l+4,edge('y','h',Math.max)-t+4]};
  }
  function classify({bits,ratio,h,hole},box,kind) {
    const matches={};
    const smooth=kind==='stat'||kind==='cap'?coverage(bits):null;
    for(const t of alphabet) {
      if((hole?'12357+':'0689').includes(t.digit)) continue;
      let distance=0;
      for(let j=0;j<bits.length;j++)
        distance+=smooth?(smooth[j]-t.smooth[j])**2:Number(bits[j]!==t.bits[j]);
      const delta=distance/bits.length+Math.abs(ratio-t.ratio)*0.16;
      matches[t.digit]=Math.min(delta,matches[t.digit]??1);
    }
    const [a,b]=Object.entries(matches).sort((a,b)=>a[1]-b[1]);
    return a[1]>(smooth?0.16:0.225) || b[1]-a[1]<0.012 || h<box[3]*0.4 ? null : a[0];
  }
  // Try several cutoffs. A wrong number is worse than a blank one, so two
  // must agree and outvote every other reading.
  function text(ctx,box,max,kind) {
    let masks;
    if(kind==='gain') masks=gainMasks(ctx,box);
    else {
      const at=levels(ctx,box,inks[kind]);
      if(!at) return {n:null,box};
      masks=[0.5,0.45,0.55,0.4,0.6,0.35,0.65,0.7].map(at);
    }
    const found=masks.map(cols=>locate(box,cols,max,kind));
    const votes={};
    for(const {n} of found) if(n!==null) votes[n]=(votes[n]||0)+1;
    const [a,b]=Object.entries(votes).sort((a,b)=>b[1]-a[1]);
    if(a && a[1]>1 && a[1]>(b?.[1]??0)) return found.find(f=>String(f.n)===a[0]);
    return {...(found.find(f=>f.box!==box) || found[0]),n:null};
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
    const {cells,caps,home,gainsAt,gap,fail}=strip?layout(ctx,strip):
      {cells:stats,caps:[],home:false,gainsAt:gains,gap:buildGap,fail:[104,925,64,33]};
    const found=cells.map((b,i)=>{
      const max=i===5?15000:3000;
      return strip?text(ctx,b,max,'stat'):locate(b,mask(ctx,b,dark),max);
    });
    const values=found.map(f=>f.n);
    // The second row holds each ability's cap. A cap below its own stat is a misread.
    const limits=caps.map((b,i)=>{
      const f=text(ctx,b,3000,'cap');
      return f.n<1000 || f.n<values[i] ? {...f,n:null} : f;
    });
    // Without a panel or any legible stats, background art can look like
    // a depleted bar and lead to a spurious rest recommendation.
    const located=!!strip || values.some(v=>v!==null);
    const track=strip?meter(ctx,strip):located?energy:null;
    // Each guide hugs the text it found; the last item tells whether it was read.
    const guide=f=>[...f.box,f.n!==null];
    const boxes=found.map(guide);
    boxes.push(...limits.map(guide));
    if(track) boxes.push([...track,true]);
    const mood=track && mask(ctx,[track[0]+track[2]+32,track[1]-7,60,14],(r,g,b)=>r>200 && g<145 && b>105);
    const data={stats:values,caps:[0,1,2,3,4].map(i=>limits[i]?.n??null),energy:bar(ctx,track),gains:Array(6).fill(null),heads:null,
      mood:mood && mood.flat().filter(Boolean).length>420?'best':null,buildGap:null,fail:null};
    if(located && !home) {
      const extra=gainsAt.map(b=>text(ctx,b,500,'gain'));
      const left=gap && text(ctx,gap,999,'gap');
      const risk=fail && text(ctx,fail,100,'fail');
      boxes.push(...[...extra,left,risk].filter(Boolean).map(guide));
      data.gains=extra.map(f=>f.n);
      data.heads=countHeads(ctx,strip);
      data.buildGap=left?left.n:null;
      data.fail=risk?risk.n:null;
    }
    return {data,boxes,home,aligned:!!strip};
  }
  window.IslandVision={inspect,read:canvas=>inspect(canvas).data};
})();
