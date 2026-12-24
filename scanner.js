/** UmaSpark offline scanner prototype. Uses existing v1 12x12 RGB fingerprints. */
(function (global) {
  'use strict';

  const TYPE_NAMES = ['速度', '持久力', '力量', '意志力', '智力', '友人', '團隊'];
  const RARITY_NAMES = ['R', 'SR', 'SSR'];

  let preparedDb = null;
  let loadPromise = null;

  // 1. Lazy Load & Decode Precomputed Fingerprints (card_fingerprints.js)
  function decodeBase64ToBytes(b64) {
    if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
      return new Uint8Array(Buffer.from(b64, 'base64'));
    }
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // V1 stores only RGB. Normalise the RGB and central differences independently,
  // with the same spatial mask on the query and the gallery. A dot product
  // then gives the weighted cosine on exactly the pixels visible in both.
  function makeMask(lo,hi) {
    const rgb=[],grad=[];
    function valid(x,y) {return y>=lo&&y<hi&&(y>0||(x>=4&&x<=8));}
    for(let y=lo;y<hi;y++)for(let x=0;x<12;x++){
      const i=y*12+x;
      if(valid(x,y))rgb.push(3*i,3*i+1,3*i+2);
      if(x>0&&x<11&&y>lo&&y+1<hi){
        if(valid(x-1,y)&&valid(x+1,y))grad.push(i-1,i+1);
        if(valid(x,y-1)&&valid(x,y+1))grad.push(i-12,i+12);
      }
    }
    return {rgb,grad,D:rgb.length+grad.length/2,lo,hi};
  }
  const full=makeMask(0,12),lower=makeMask(5,12),upper=makeMask(0,9);
  function normalise(a,start,end,weight){
    let sum=0,sq=0;
    for(let i=start;i<end;i++)sum+=a[i];
    const mean=sum/(end-start);
    for(let i=start;i<end;i++){const z=a[i]-mean;a[i]=z;sq+=z*z;}
    const scale=Math.sqrt(weight/(sq+1e-8));
    for(let i=start;i<end;i++)a[i]*=scale;
  }
  function describe(rgb,mask,out,offset,lum){
    let j=offset;
    for(let i=0;i<mask.rgb.length;i++)out[j++]=rgb[mask.rgb[i]];
    normalise(out,offset,j,.68);
    for(let i=0;i<144;i++)lum[i]=.299*rgb[i*3]+.587*rgb[i*3+1]+.114*rgb[i*3+2];
    const k=j;
    for(let i=0;i<mask.grad.length;i+=2)out[j++]=lum[mask.grad[i]]-lum[mask.grad[i+1]];
    normalise(out,k,j,.32);
  }
  function prepareDatabase(raw) {
    if(!raw||!raw.ids||!raw.rgbB64||raw.grid!==12||raw.ids.length<3)throw Error('無效的支援卡指紋資料庫');
    const ids=raw.ids.map(String),N=ids.length,bytes=decodeBase64ToBytes(raw.rgbB64);
    if(bytes.length!==432*N)throw Error('支援卡指紋資料不完整');
    const bank=new Map(),lum=new Float32Array(144);
    for(const mask of [full,lower,upper]){
      const vectors=new Float32Array(mask.D*N);
      for(let i=0;i<N;i++)describe(bytes.subarray(432*i,432*(i+1)),mask,vectors,i*mask.D,lum);
      bank.set(mask,vectors);
    }
    return {N,ids,types:raw.types||[],rarities:raw.rarities||[],bank};
  }

  function ensureFingerprintsLoaded() {
    if (preparedDb) return Promise.resolve(preparedDb);
    if (global.UMA_CARD_FINGERPRINTS) {
      preparedDb = prepareDatabase(global.UMA_CARD_FINGERPRINTS);
      return Promise.resolve(preparedDb);
    }
    if (loadPromise) return loadPromise;

    loadPromise = new Promise((resolve, reject) => {
      if (typeof document === 'undefined') {
        reject(new Error('card_fingerprints.js 尚未載入'));
        return;
      }
      const script = document.createElement('script');
      script.src = 'card_fingerprints.js';
      script.async = true;
      script.onload = () => {
        try {
          if (!global.UMA_CARD_FINGERPRINTS) throw new Error('card_fingerprints.js 未定義指紋資料');
          preparedDb = prepareDatabase(global.UMA_CARD_FINGERPRINTS);
          resolve(preparedDb);
        } catch (err) {
          loadPromise = null;
          reject(err);
        }
      };
      script.onerror = () => {
        loadPromise = null;
        reject(new Error('無法載入 card_fingerprints.js（請確認網路或本機檔案完整）'));
      };
      document.head.appendChild(script);
    });
    return loadPromise;
  }

  // 2. Pixel Sampling Helpers (Pure TypedArray, Zero External Dependencies)
  function sampleCropTo12x12(rgba, W, H, rx0, ry0, rx1, ry1, outRgb12) {
    // Area/box-averaged 12x12 sampling for crisp downscaling without aliasing
    const cw = rx1 - rx0;
    const ch = ry1 - ry0;
    if (cw <= 2 || ch <= 2) return 0;

    let sumLum = 0;
    let sumLumSq = 0;
    let ptr = 0;

    for (let gy = 0; gy < 12; gy++) {
      const sy0 = Math.max(0, Math.floor(ry0 + (gy * ch) / 12));
      const sy1 = Math.min(H, Math.max(sy0 + 1, Math.floor(ry0 + ((gy + 1) * ch) / 12)));
      for (let gx = 0; gx < 12; gx++) {
        const sx0 = Math.max(0, Math.floor(rx0 + (gx * cw) / 12));
        const sx1 = Math.min(W, Math.max(sx0 + 1, Math.floor(rx0 + ((gx + 1) * cw) / 12)));

        let r = 0, g = 0, b = 0, cnt = 0;
        const stepY = Math.max(1, ((sy1 - sy0) >> 2));
        const stepX = Math.max(1, ((sx1 - sx0) >> 2));
        for (let y = sy0; y < sy1; y += stepY) {
          let rowOff = (y * W + sx0) * 4;
          const rowStep = stepX * 4;
          for (let x = sx0; x < sx1; x += stepX) {
            r += rgba[rowOff];
            g += rgba[rowOff + 1];
            b += rgba[rowOff + 2];
            cnt++;
            rowOff += rowStep;
          }
        }
        const inv = cnt > 0 ? 1 / cnt : 1;
        const rr = r * inv, gg = g * inv, bb = b * inv;
        outRgb12[ptr++] = rr;
        outRgb12[ptr++] = gg;
        outRgb12[ptr++] = bb;
        const lum = 0.299 * rr + 0.587 * gg + 0.114 * bb;
        sumLum += lum;
        sumLumSq += lum * lum;
      }
    }

    const mean = sumLum / 144;
    return Math.max(0, sumLumSq / 144 - mean * mean); // luminance variance (rejects flat UI bars!)
  }

  function detectTypeHint(rgba,W,H,x0,y0,x1,y1){
    const w=x1-x0,h=y1-y0, bins=new Uint32Array(360);
    let n=0;
    // Median hue of saturated chip pixels, with the wrap placed away from red.
    // The white icon and occasional bits of artwork should not move the estimate.
    for(let y=Math.max(0,Math.floor(y0+h*.023));y<Math.min(H,Math.floor(y0+h*.16));y++){
      for(let x=Math.max(0,Math.floor(x0+w*.765));x<Math.min(W,Math.floor(x0+w*.95));x++){
        const i=(W*y+x)*4,r=rgba[i],g=rgba[i+1],b=rgba[i+2];
        const m=Math.max(r,g,b),d=m-Math.min(r,g,b);
        if(d<=75)continue;
        const hue=m===r?(g-b)/d:m===g?2+(b-r)/d:4+(r-g)/d;
        bins[Math.round(60*(hue+1))%360]++;n++;
      }
    }
    if(n<8)return -1;
    let i=0,acc=0;
    while(i<359&&(acc+=bins[i])<n/2)i++;
    const hue=i-60;
    if(hue>=185&&hue<=235)return 0;
    if(hue>=-10&&hue<=14)return 1;
    if(hue>=15&&hue<=39)return 2;
    if(hue>=-55&&hue< -10)return 3;
    if(hue>=125&&hue<=178)return 4;
    if(hue>=40&&hue<=68)return 5;
    if(hue>=72&&hue<=122)return 6;
    return -1;
  }

  function detectLimitBreakAndBorrow(rgba, W, H, bx0, by0, bx1, by1) {
    const bw = bx1 - bx0;
    const bh = by1 - by0;
    // Calibrated inner centers of the 4 bottom-left cyan diamonds (avoids inter-diamond bleed)
    const y0 = Math.max(0, Math.floor(by0 + bh * 0.855));
    const y1 = Math.min(H, Math.floor(by0 + bh * 0.965));
    const slotCenters = [
      [0.030, 0.098],
      [0.128, 0.196],
      [0.228, 0.296],
      [0.328, 0.398],
    ];
    const slotRatios = [0, 0, 0, 0];

    for (let k = 0; k < 4; k++) {
      const x0 = Math.max(0, Math.floor(bx0 + bw * slotCenters[k][0]));
      const x1 = Math.min(W, Math.max(x0 + 1, Math.floor(bx0 + bw * slotCenters[k][1])));
      let lit = 0, tot = 0;
      for (let y = y0; y < y1; y++) {
        let off = (y * W + x0) * 4;
        for (let x = x0; x < x1; x++) {
          const r = rgba[off], g = rgba[off + 1], b = rgba[off + 2];
          // Brightness-invariant cyan diamond check (works on normal AND dimmed cards!)
          if (b > 88 && g > 70 && (b - r) > 24 && (b / (r + 8)) > 1.32) lit++;
          tot++;
          off += 4;
        }
      }
      slotRatios[k] = tot > 0 ? lit / tot : 0;
    }

    // Count contiguous lit diamonds from left
    let lb = 0;
    for (let k = 0; k < 4; k++) {
      const thresh = k === 3 ? 0.075 : 0.11;
      if (slotRatios[k] >= thresh) lb++;
      else break;
    }

    const gy0 = Math.max(0, Math.floor(by0 + bh * 0.67));
    const gy1 = Math.min(H, Math.floor(by0 + bh * 0.81));
    const gx0 = Math.max(0, Math.floor(bx0 + bw * 0.12));
    const gx1 = Math.min(W, Math.floor(bx0 + bw * 0.88));
    let greenPill = 0, gTot = 0;
    for (let y = gy0; y < gy1; y++) {
      let off = (y * W + gx0) * 4;
      for (let x = gx0; x < gx1; x++) {
        const r = rgba[off], g = rgba[off + 1], b = rgba[off + 2];
        // Bright Uma emerald/cyan borrow tag (#18c890 / #46d250)
        if (g > 165 && (g - r) > 45 && b > 95 && b < 225) greenPill++;
        gTot++;
        off += 4;
      }
    }
    // Check cyan glowing outer border too (left/right edges of borrowed card)
    const isBorrowedHint = gTot > 0 && (greenPill / gTot) > 0.24;

    return { lb, slotRatios, isBorrowedHint };
  }

  // Straight frame edges score well regardless of the colours on either side.
  // Only the edge pass is subsampled. Fingerprint pixels retain the input scale.
  function project(data, W, H, left=0, right=W) {
    const dx=new Float32Array(W), dy=new Float32Array(H);
    const step=Math.max(1,Math.round((right-left)*H/740000));
    const stride=W*4,side=4;
    for(let y=1;y<H-1;y++){
      let sum=0;
      for(let x=left+1+(y%step),i=(W*y+x)*4;x<right-1;x+=step,i+=4*step){
        const a=Math.abs(data[i+side]-data[i-side])+Math.abs(data[i+side+1]-data[i-side+1])+Math.abs(data[i+side+2]-data[i-side+2]);
        const b=Math.abs(data[i+stride]-data[i-stride])+Math.abs(data[i+stride+1]-data[i-stride+1])+Math.abs(data[i+stride+2]-data[i-stride+2]);
        dx[x]+=Math.max(0,Math.min(195,a-.6*b));
        sum+=Math.max(0,Math.min(195,b-.6*a));
      }
      dy[y]=sum;
    }
    return {dx,dy,step:1};
  }

  function profile(raw,step) {
    const n=raw.length, energy=new Float32Array(n), peaks=[];
    let sum=0;
    for(let i=step;i<n;i+=step) {
      energy[i]=raw[i]+.5*(raw[i-step]+(raw[i+step]||0));
      sum+=energy[i];
    }
    const mean=sum*step/n;
    if(!mean) return {peaks,signal:energy};
    for(let i=step;i<n;i+=step){
      const v=energy[i];
      if(v>1.12*mean && v>energy[i-step] && v>=(energy[i+step]||0))peaks.push(i);
    }
    peaks.sort((a,b)=>energy[b]-energy[a]);
    const top=[],signal=new Float32Array(n);
    for(const p of peaks){
      if(top.some(t=>Math.abs(t-p)<4*step))continue;
      top.push(p);
      if(top.length>=52)break;
    }
    // Soft support around measured peaks allows a fractional pitch and JPEG blur.
    for(const p of top) {
      const v=Math.min(3,energy[p]/mean-.94);
      for(let j=-5*step;j<=5*step;j++)if(p+j>=0&&p+j<n)
        signal[p+j]=Math.max(signal[p+j],v*(1-Math.abs(j)/(6*step)));
    }
    return {peaks:top,signal};
  }

  // Fit repeated paired lines with an unknown first edge, pitch, gap and count.
  function lattice(prof,lim) {
    const {peaks,signal}=prof;
    const minPitch=40, maxPitch=lim/2.73;
    let best=null;
    for(const a of peaks)for(const c of peaks){
      const pitch=(c-a)/2;
      if(pitch<minPitch||pitch>maxPitch)continue;
      const minSpan=Math.round(pitch*.762);
      const maxSpan=Math.round(pitch*.993);
      const mid=Math.round(a+pitch);
      if(!signal[mid])continue;
      for(const d of peaks){
        const span=d-a;
        if(span<minSpan||span>maxSpan)continue;
        const right=Math.round(mid+span);
        if(!signal[right]&&!signal[c+span])continue;
        const aspect=span/pitch;
        const prior=1-.5*Math.abs(aspect-.90)-(aspect>.98 ? .27 : 0);
        let score=0;
        for(let k=0;k<7;k++){
          const p=Math.round(a+k*pitch), q=p+span;
          if(q>lim+3)break;
          const l=signal[p]||0,r=signal[q]||0;
          score+=.65*Math.min(l,r)+.35*Math.max(l,r);
          if(k>=2){
            const v=score/Math.pow(k+1,.53)*prior;
            if(!best||v>best.v)best={a,pitch,span,n:k+1,v};
          }
        }
      }
    }
    return best;
  }
  function rows(prof,w){
    const {peaks,signal:s}=prof;
    // Score the top, the level strip, the lower edge, then the type chip.
    // Hard UI bars might be stronger than every frame edge, but lack the other landmarks.
    const starts=[];
    for(const a of peaks)for(const b of peaks) {
      const d=b-a;
      if(d<1.22*w||d>1.44*w)continue;
      const h=d+1, v=.85*s[a]+s[b]+.95*s[Math.round(a+.846*h)]+.46*s[Math.round(a+.184*h)];
      starts.push({a,h,v:v*(1-2.35*Math.abs(h/w-1.335))});
    }
    let best=null;
    for(const r of starts)for(const t of starts){
      if(t.a<=r.a||Math.abs(r.h-t.h)>.05*w)continue;
      const h=(r.h+t.h)/2;
      for(let n=1;n<=5;n++){
        const pitch=(t.a-r.a)/n;
        if(pitch<1.016*h||pitch>1.36*h)continue;
        let total=0,count=0,span=0;
        for(let y=r.a;y<=t.a+.1;y+=pitch){
          let q=null,z=0;
          for(const u of starts){
            const dist=Math.abs(y-u.a),dh=Math.abs(h-u.h);
            if(dist>5||dh>.05*w)continue;
            const v=u.v*(1-dist*.11-dh*.034);
            if(v>z){q=u;z=v;}
          }
          if(q){total+=z;count++;span+=q.h;}
        }
        const v=total/Math.pow(n+1,.42)*(1-.68*Math.abs(pitch/h-1.13));
        if(!best||v>best.v)best={a:r.a,pitch,span:span/count,n:n+1,v};
      }
    }
    return best;
  }
  function gridOf(data,W,H) {
    const P=project(data,W,H), X=profile(P.dx,P.step);
    const x=lattice(X,W);
    if(!x||x.span<.075*Math.min(W,H)||x.v<1.68)return null;
    let yStep=P.step,yEnergy=P.dy;
    if(x.n*x.pitch<W*.76){
      const py=project(data,W,H,x.a,Math.min(W,Math.round(x.a+x.n*x.pitch)));
      yStep=py.step; yEnergy=py.dy;
    }
    const y=rows(profile(yEnergy,yStep),x.span);
    if(!y)return null;
    x.support=X.signal;
    return {x,y};
  }

  function matchSingleRect(rgba,W,H,box,db,mode='grid',mask=full) {
    const {x0,y0,x1,y1}=box,w=x1-x0,h=y1-y0;
    const crop=new Float32Array(432),lum=new Float32Array(144),q=new Float32Array(mask.D);
    const scores=new Float32Array(db.N).fill(-2),vectors=db.bank.get(mask);
    const type=mask===lower?-1:detectTypeHint(rgba,W,H,x0,y0,x1,y1);
    let best=-2;
    function score(scale,dx,dy,ids) {
      const cx=x0+(.5+dx)*w+.5,cy=y0+(.5+dy)*h+.5;
      const v=sampleCropTo12x12(rgba,W,H,cx-w*scale*5/12,cy-h*scale*54/160,cx+w*scale*5/12,cy+h*scale*35/160,crop);
      if(v<90)return;
      describe(crop,mask,q,0,lum);
      for(let i=0,n=ids?ids.length:db.N;i<n;i++){
        const j=ids?ids[i]:i;
        let dot=0;
        for(let k=0,o=j*mask.D;k<mask.D;k++)dot+=vectors[o+k]*q[k];
        const sim=dot*.965+(type<0||type===db.types[j] ? .035 : 0);
        if(sim>scores[j])scores[j]=sim;
        if(sim>best)best=sim;
      }
    }
    score(mode==='grid' ? .968 : 1,0,0);
    if(mode==='detail'){
      for(const dy of [-.04,.04,-.08,.08])score(1,0,dy);
    }
    // Refine plausible matches only. Test the same alignments on competitors.
    if(best>.54&&best<.95) {
      const candidates=[];
      for(let i=0;i<db.N;i++)if(scores[i]>Math.max(.22,best-.65))candidates.push(i);
      candidates.sort((a,b)=>scores[b]-scores[a]);candidates.length=Math.min(7,candidates.length);
      for(const sc of [.94,1.01]){
        for(const dx of [-.017,0,.017])score(sc,dx,.008,candidates);
        for(const dy of [-.044,-.018,.034])score(sc,0,dy,candidates);
        for(const dx of [-.017,.017])score(sc,dx,.024,candidates);
      }
    }
    let a=0,b=1,c=2;
    if(scores[b]>scores[a])[a,b]=[b,a];
    if(scores[c]>scores[b])[b,c]=[c,b];
    if(scores[b]>scores[a])[a,b]=[b,a];
    for(let i=3;i<db.N;i++){
      const s=scores[i];
      if(s>scores[c]){c=i;if(s>scores[b]){c=b;b=i;if(s>scores[a]){b=a;a=i;}}}
    }
    const top=scores[a],delta=top-scores[b];
    // R portraits share uniform, pose and backdrop. Require stronger evidence.
    if(db.rarities[a]===0&&top<.85)return null;
    if(mask===full?(top<.735||delta<.095):(top<.79||delta<.13))return null;
    const lb=detectLimitBreakAndBorrow(rgba,W,H,x0,y0,x1,y1);
    const round=x=>Math.round(x*1000)/1000;
    const candidates=[a,b,c].map(i=>({id:db.ids[i],score:round(scores[i]),pct:Math.max(0,Math.min(99,Math.round(scores[i]*100)))}));
    return {cardId:db.ids[a],score:round(top),margin:round(delta),confidence:candidates[0].pct,
      tier:top>=.90&&delta>=.18?'high':'medium',lb:mask===upper?0:lb.lb,lbDetected:mask!==upper,
      isBorrowedHint:lb.isBorrowedHint,typeHint:TYPE_NAMES[type]||null,candidates,box};
  }
  function medianNum(arr) {
    const s = arr.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function detectGridCandidatesLightPanel(rgba, W, H) {
    // Build binary foreground mask: non-(bright neutral light panel)
    const fg = new Uint8Array(W * H);
    for (let p = 0; p < W * H; p++) {
      const o = p * 4;
      const r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const bright = (r + g + b) * 0.333333;
      if (bright < 224 || (mx - mn) > 19) fg[p] = 1;
    }

    const xL = Math.floor(W * 0.04);
    const xR = Math.floor(W * 0.96);
    const spanW = Math.max(1, xR - xL);
    const rowCov = new Float32Array(H);
    for (let y = 0; y < H; y++) {
      let c = 0;
      const rowOff = y * W;
      for (let x = xL; x < xR; x++) c += fg[rowOff + x];
      rowCov[y] = c / spanW;
    }

    // Horizontal card bands
    const bands = [];
    let inB = false, st = 0;
    const minBandH = Math.max(24, W * 0.10);
    for (let y = 0; y < H; y++) {
      if (rowCov[y] > 0.29 && !inB) {
        inB = true; st = y;
      } else if (rowCov[y] <= 0.29 && inB) {
        inB = false;
        if (y - st >= minBandH) bands.push([st, y]);
      }
    }
    if (inB && H - st >= minBandH) bands.push([st, H]);

    const boxes = [];
    for (let bi = 0; bi < bands.length; bi++) {
      const y0 = bands[bi][0];
      const y1 = bands[bi][1];
      const bh = y1 - y0;
      if (bh > W * 0.54) continue; // skip huge splash/banner regions

      const my0 = y0 + Math.floor(bh * 0.14);
      const my1 = y1 - Math.floor(bh * 0.14);
      const mh = Math.max(1, my1 - my0);
      const colCov = new Float32Array(W);
      for (let x = 0; x < W; x++) {
        let c = 0;
        for (let y = my0; y < my1; y++) c += fg[y * W + x];
        colCov[x] = c / mh;
      }

      const segs = [];
      let inC = false, cx0 = 0;
      const minColW = Math.max(20, W * 0.08);
      for (let x = 0; x < W; x++) {
        if (colCov[x] > 0.42 && !inC) {
          inC = true; cx0 = x;
        } else if (colCov[x] <= 0.42 && inC) {
          inC = false;
          if (x - cx0 >= minColW) segs.push([cx0, x]);
        }
      }
      if (inC && W - cx0 >= minColW) segs.push([cx0, W]);

      const rowBoxes = [];
      for (let si = 0; si < segs.length; si++) {
        const sx0 = segs[si][0];
        const sx1 = segs[si][1];
        const cw = sx1 - sx0;

        // Refine exact top/bottom inside this column segment
        const scanY0 = Math.max(0, y0 - 10);
        const scanY1 = Math.min(H, y1 + 10);
        const innerX0 = Math.min(sx1 - 1, sx0 + 2);
        const innerX1 = Math.max(innerX0 + 1, sx1 - 2);
        const innerW = innerX1 - innerX0;

        let ry0 = -1, ry1 = -1;
        for (let y = scanY0; y < scanY1; y++) {
          let c = 0;
          const rowOff = y * W;
          for (let x = innerX0; x < innerX1; x++) c += fg[rowOff + x];
          if (c / innerW > 0.42) {
            if (ry0 < 0) ry0 = y;
            ry1 = y + 1;
          }
        }
        if (ry0 < 0) continue;

        const ch = ry1 - ry0;
        const estSingleW = ch / 1.31;
        const kSplit = Math.max(1, Math.round(cw / estSingleW));

        if (kSplit >= 2 && kSplit <= 6) {
          const singleRatio = ch / (cw / kSplit);
          if (singleRatio >= 1.05 && singleRatio <= 1.66) {
            const step = cw / kSplit;
            for (let k = 0; k < kSplit; k++) {
              rowBoxes.push({
                x0: Math.round(sx0 + k * step),
                y0: ry0,
                x1: Math.round(sx0 + (k + 1) * step),
                y1: ry1,
              });
            }
          }
        } else {
          const ratio = ch / cw;
          if (ratio >= 1.05 && ratio <= 1.68) {
            rowBoxes.push({ x0: sx0, y0: ry0, x1: sx1, y1: ry1 });
          }
        }
      }

      // Row-level median y0/y1 alignment (eliminates chat overlay or badge bleed!)
      if (rowBoxes.length >= 3) {
        const medY0 = Math.round(medianNum(rowBoxes.map(b => b.y0)));
        const medY1 = Math.round(medianNum(rowBoxes.map(b => b.y1)));
        const medH = medY1 - medY0;
        for (let i = 0; i < rowBoxes.length; i++) {
          const b = rowBoxes[i];
          if (Math.abs(b.y0 - medY0) > medH * 0.05) b.y0 = medY0;
          if (Math.abs(b.y1 - medY1) > medH * 0.05) b.y1 = medY1;
        }
      }

      for (let i = 0; i < rowBoxes.length; i++) boxes.push(rowBoxes[i]);
    }
    return boxes;
  }

  function detectFallbackDetailCandidates(rgba, W, H) {
    const candidates = [];

    // 2a. Edge-guided top-left card detail detector (works across phone & PC aspect ratios)
    const maxX = Math.floor(W * 0.48);
    const scanY0 = Math.floor(H * 0.12);
    const scanY1 = Math.floor(H * 0.36);
    const xEnergy = new Float32Array(maxX);
    for (let x = 4; x < maxX - 4; x++) {
      let s = 0;
      for (let y = scanY0; y < scanY1; y += 2) {
        const o1 = (y * W + x - 1) * 4;
        const o2 = (y * W + x + 1) * 4;
        s += Math.abs(rgba[o2] - rgba[o1]) + Math.abs(rgba[o2 + 1] - rgba[o1 + 1]) + Math.abs(rgba[o2 + 2] - rgba[o1 + 2]);
      }
      xEnergy[x] = s;
    }
    // Find strongest left edge (x in 3%..14% W) and right edge (x in 24%..44% W)
    let bestLx = Math.round(W * 0.07), bestLv = -1;
    for (let x = Math.floor(W * 0.03); x < Math.floor(W * 0.15); x++) {
      if (xEnergy[x] > bestLv) { bestLv = xEnergy[x]; bestLx = x; }
    }
    let bestRx = Math.round(W * 0.33), bestRv = -1;
    for (let x = Math.floor(W * 0.24); x < Math.floor(W * 0.45); x++) {
      if (xEnergy[x] > bestRv) { bestRv = xEnergy[x]; bestRx = x; }
    }
    const estW = bestRx - bestLx;
    if (estW >= W * 0.16 && estW <= W * 0.38) {
      const estH = Math.round(estW * 1.32);
      // Slide y0 from 8%..22% H in crisp steps
      for (let yFrac = 0.09; yFrac <= 0.21; yFrac += 0.025) {
        const y0 = Math.round(H * yFrac);
        if (y0 + estH < H * 0.65) {
          candidates.push({ x0: bestLx, y0, x1: bestRx, y1: y0 + estH });
        }
      }
    }

    return candidates;
  }
  function boxIoU(a, b) {
    const ix0 = Math.max(a.x0, b.x0);
    const iy0 = Math.max(a.y0, b.y0);
    const ix1 = Math.min(a.x1, b.x1);
    const iy1 = Math.min(a.y1, b.y1);
    if (ix1 <= ix0 || iy1 <= iy0) return 0;
    const inter = (ix1 - ix0) * (iy1 - iy0);
    const areaA = (a.x1 - a.x0) * (a.y1 - a.y0);
    const areaB = (b.x1 - b.x0) * (b.y1 - b.y0);
    return inter / Math.max(1, areaA + areaB - inter);
  }

  function deduplicateDetections(list) {
    const sorted = list.slice().sort((a, b) => b.score - a.score);
    const kept = [];
    for (let i = 0; i < sorted.length; i++) {
      const cur = sorted[i];
      let overlap = false;
      for (let j = 0; j < kept.length; j++) {
        if (boxIoU(cur.box, kept[j].box) > 0.35) {
          overlap = true;
          break;
        }
      }
      if (!overlap) kept.push(cur);
    }
    // Sort cleanly in reading order (top-to-bottom rows, left-to-right columns)
    kept.sort((a, b) => {
      const rowH = Math.max(20, (a.box.y1 - a.box.y0) * 0.55);
      if (Math.abs(a.box.y0 - b.box.y0) > rowH) return a.box.y0 - b.box.y0;
      return a.box.x0 - b.box.x0;
    });
    return kept;
  }


  // Accept ImageData + db or the existing four-argument RGBA API.
  function scanImageData(rgba,W,H,db){
    if(rgba&&rgba.data){ db=db||W;W=rgba.width;H=rgba.height;rgba=rgba.data; }
    if(!rgba||!W||!H||rgba.length!==4*W*H||!db||!db.bank)throw Error('Expected RGBA ImageData and prepared fingerprints');
    const now=typeof performance==='undefined'?Date.now:()=>performance.now();
    const start=now(), hits=[];
    const g=gridOf(rgba,W,H);
    if(g&&g.x.n<=6){
      const {x,y}=g;
      const h=Math.round(y.span),w=Math.round(Math.max(x.span, Math.min(x.pitch*.978,h/1.32)));
      x.a-=Math.round((w-x.span)*.5);
      const left=x.a-Math.min(2,Math.floor((x.a+2)/x.pitch))*x.pitch;
      const top=y.a-Math.min(2,Math.floor((y.a+h*.38)/y.pitch))*y.pitch;
      for(let yy=top;yy+.60*h<=H&&yy<y.a+(y.n+2)*y.pitch;yy+=y.pitch){
        const first=hits.length;
        for(let xx=left;xx+w<=W+2 && xx<x.a+x.pitch*(x.n+2);xx+=x.pitch){
          if((xx<x.a||xx>=x.a+x.n*x.pitch)&&!x.support[Math.round(xx)]&&!x.support[Math.round(xx+w)])continue;
          const box={x0:Math.round(xx),y0:Math.round(yy),x1:Math.round(xx+w),y1:Math.round(yy+h)};
          let res=matchSingleRect(rgba,W,H,box,db);
          if(!res||res.score<.84){
            const edge=yy<y.a+y.pitch*.5?lower:yy>y.a+y.pitch*(y.n-1.5)?upper:null;
            if(edge){
              const part=matchSingleRect(rgba,W,H,box,db,'grid',edge);
              if(part&&(!res||part.score>res.score+.025))res=part;
            }
          }
          if(res){res.isBorrowedHint=false;hits.push(res);}
        }
        // A desaturated control bar can cover an entire row of diamonds.
        // Do not convert a missing observation to a measured limit break.
        if(hits.length>first){
          let n=0,colour=0,white=0;
          for(let i=first;i<hits.length;i++){
            const b=hits[i].box;
            for(let j=Math.round(yy+h*.85);j<Math.min(H,yy+h*.98);j+=2)
              for(let l=b.x0+3;l<b.x0+w*.47;l+=2){
                const o=4*(W*j+l),r=rgba[o],g=rgba[o+1],b1=rgba[o+2];
                if(Math.max(r,g,b1)-Math.min(r,g,b1)>38)colour++;
                if(r+g+b1>684)white++;
                n++;
              }
          }
          if(yy+h*.985>H||colour<.24*n&&white>.19*n)
            for(let i=first;i<hits.length;i++){hits[i].lbDetected=false;hits[i].lb=0;}
        }
      }
      if(hits.length<3)hits.length=0;
    }
    if(!hits.length){
      const candidates=detectGridCandidatesLightPanel(rgba,W,H);
      for(const seed of candidates){
        const b={...seed};
        if(candidates.length>=4){
          const line=candidates.filter(p=>Math.abs(p.y0-b.y0)<.13*(b.y1-b.y0));
          if(line.length>=4){
            const mw=medianNum(line.map(p=>p.x1-p.x0)),mh=medianNum(line.map(p=>p.y1-p.y0));
            const cx=(b.x0+b.x1)/2,cy=(b.y0+b.y1)/2;
            b.x0=Math.round(cx-mw*.47);b.x1=Math.round(cx+mw*.47);b.y0=Math.round(cy-mh*.48);b.y1=Math.round(cy+mh*.48);
          }
        }
        const w=b.x1-b.x0, h=b.y1-b.y0;
        if(h/w>1.39)b.y1=b.y0+Math.round(w*1.31);
        const res=matchSingleRect(rgba,W,H,b,db,'deck');
        if(res)hits.push(res);
      }
    }
    if(!hits.length){
      for(const b of detectFallbackDetailCandidates(rgba,W,H)) {
        const res=matchSingleRect(rgba,W,H,b,db,'detail');
        if(res&&res.score>=.72&&res.margin>=.12){
          res.lb=4;res.lbDetected=false;res.isBorrowedHint=false;
          hits.push(res);
        }
      }
    }
    return {width:W,height:H,detections:deduplicateDetections(hits),elapsedMs:now()-start};
  }
  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`無法讀取圖片：${file.name || '截圖'}`));
      };
      img.src = url;
    });
  }

  async function scanImageFile(file, options) {
    const db = await ensureFingerprintsLoaded();
    const img = await loadImageFromFile(file);
    const maxW = (options && options.maxWidth) || 1920;
    const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
    const W = Math.max(1, Math.round(img.naturalWidth * scale));
    const H = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);
    const imageData = ctx.getImageData(0, 0, W, H);

    const res = scanImageData(imageData.data, W, H, db);
    const CV = global.UmaCardVision;
    if (CV && res.detections.length) {
      if (options && options.yieldToMain) await options.yieldToMain();
      const t1 = performance.now();
      const rarityOf = (id) => ({ 1: 'R', 2: 'SR', 3: 'SSR' })[String(id)[0]];
      const an = CV.analyzeScreenshot(imageData.data, W, H, res.detections.map((d) => d.box), res.detections.map((d) => rarityOf(d.cardId)));
      res.detections = res.detections.map((d, i) => CV.toBatchDetection(d, an[i], (options && options.shot) || file.name));
      res.elapsedMs += performance.now() - t1;
    }
    res.elapsedMs = Math.round(res.elapsedMs);

    // Render crisp annotated preview DataURL so the user visually sees every box found!
    const previewScale = Math.min(1, 560 / Math.max(W, H));
    const pCanvas = document.createElement('canvas');
    pCanvas.width = Math.max(1, Math.round(W * previewScale));
    pCanvas.height = Math.max(1, Math.round(H * previewScale));
    const pCtx = pCanvas.getContext('2d');
    pCtx.drawImage(canvas, 0, 0, pCanvas.width, pCanvas.height);

    for (let i = 0; i < res.detections.length; i++) {
      const det = res.detections[i];
      const b = det.box;
      const x = b.x0 * previewScale;
      const y = b.y0 * previewScale;
      const w = (b.x1 - b.x0) * previewScale;
      const h = (b.y1 - b.y0) * previewScale;
      pCtx.strokeStyle = det.isBorrowedHint ? '#f59e0b' : (det.tier === 'high' ? '#10b981' : '#38bdf8');
      pCtx.lineWidth = 2.5;
      pCtx.strokeRect(x, y, w, h);

      // Small confidence + index pill at top-left of detected box
      const tag = `#${i + 1}`;
      pCtx.fillStyle = det.isBorrowedHint ? 'rgba(245,158,11,0.92)' : (det.tier === 'high' ? 'rgba(16,185,129,0.92)' : 'rgba(56,189,248,0.92)');
      pCtx.fillRect(x, Math.max(0, y - 16), 24, 16);
      pCtx.fillStyle = '#041812';
      pCtx.font = 'bold 11px system-ui, sans-serif';
      pCtx.fillText(tag, x + 3, Math.max(12, y - 4));
    }

    return {
      fileName: file.name || '貼上的截圖',
      previewUrl: pCanvas.toDataURL('image/jpeg', 0.82),
      ...res,
    };
  }

  const api = {
    gridOf, matchSingleRect, TYPE_NAMES,
    RARITY_NAMES,
    ensureFingerprintsLoaded,
    prepareDatabase,
    scanImageData,
    scanImageFile,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.UmaCardScanner = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

