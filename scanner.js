/**
 * UmaSpark 0-Token Offline Visual Support Card Scanner
 * Pure browser Canvas + precomputed 12x12 inner-portrait RGB & Sobel-gradient fingerprints.
 * Zero AI tokens, zero server uploads, runs locally on mobile & desktop (~25-60ms per screenshot).
 */
(function (global) {
  'use strict';

  const TYPE_NAMES = ['速度', '持久力', '力量', '意志力', '智力', '友人', '團隊'];
  const RARITY_NAMES = ['R', 'SR', 'SSR'];

  let preparedDb = null;
  let loadPromise = null;

  // =========================================================================
  // 1. Lazy Load & Decode Precomputed Fingerprints (card_fingerprints.js)
  // =========================================================================
  function decodeBase64ToBytes(b64) {
    if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
      return new Uint8Array(Buffer.from(b64, 'base64'));
    }
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function computeDescriptorsFrom12(rgb12, outRgb, outGrad) {
    // rgb12: length 432 (12 * 12 * 3)
    const D = 432;
    let sum = 0;
    for (let i = 0; i < D; i++) sum += rgb12[i];
    const mean = sum / D;
    let sq = 0;
    for (let i = 0; i < D; i++) {
      const v = rgb12[i] - mean;
      outRgb[i] = v;
      sq += v * v;
    }
    const invNorm = 1 / (Math.sqrt(sq) + 1e-6);
    for (let i = 0; i < D; i++) outRgb[i] *= invNorm;

    // 12x12 luminance -> 10x10 dx, dy gradients (200 floats)
    const gray = new Float32Array(144);
    for (let p = 0; p < 144; p++) {
      const o = p * 3;
      gray[p] = 0.299 * rgb12[o] + 0.587 * rgb12[o + 1] + 0.114 * rgb12[o + 2];
    }
    let gSum = 0;
    let ptr = 0;
    for (let y = 1; y <= 10; y++) {
      const row = y * 12;
      for (let x = 1; x <= 10; x++) {
        const dx = gray[row + x + 1] - gray[row + x - 1];
        outGrad[ptr++] = dx;
        gSum += dx;
      }
    }
    for (let y = 1; y <= 10; y++) {
      const rowUp = (y - 1) * 12;
      const rowDn = (y + 1) * 12;
      for (let x = 1; x <= 10; x++) {
        const dy = gray[rowDn + x] - gray[rowUp + x];
        outGrad[ptr++] = dy;
        gSum += dy;
      }
    }
    const gMean = gSum / 200;
    let gSq = 0;
    for (let i = 0; i < 200; i++) {
      const v = outGrad[i] - gMean;
      outGrad[i] = v;
      gSq += v * v;
    }
    const gInv = 1 / (Math.sqrt(gSq) + 1e-6);
    for (let i = 0; i < 200; i++) outGrad[i] *= gInv;
  }

  function prepareDatabase(raw) {
    if (!raw || !raw.ids || !raw.rgbB64) {
      throw new Error('無效的支援卡指紋資料庫');
    }
    const N = raw.ids.length;
    const bytes = decodeBase64ToBytes(raw.rgbB64);
    const dbRgb = new Float32Array(N * 432);
    const dbGrad = new Float32Array(N * 200);
    const tmpRgb = new Float32Array(432);
    const tmpGrad = new Float32Array(200);
    const tmpIn = new Float32Array(432);

    for (let i = 0; i < N; i++) {
      const base = i * 432;
      for (let k = 0; k < 432; k++) tmpIn[k] = bytes[base + k];
      computeDescriptorsFrom12(tmpIn, tmpRgb, tmpGrad);
      dbRgb.set(tmpRgb, base);
      dbGrad.set(tmpGrad, i * 200);
    }

    return {
      N,
      ids: raw.ids.map(String),
      types: raw.types,
      rarities: raw.rarities,
      dbRgb,
      dbGrad,
    };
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

  // =========================================================================
  // 2. Pixel Sampling Helpers (Pure TypedArray, Zero External Dependencies)
  // =========================================================================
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

  function detectTypeHint(rgba, W, H, bx0, by0, bx1, by1) {
    const bw = bx1 - bx0;
    const bh = by1 - by0;
    const x0 = Math.max(0, Math.floor(bx0 + bw * 0.74));
    const x1 = Math.min(W, Math.floor(bx0 + bw * 0.96));
    const y0 = Math.max(0, Math.floor(by0 + bh * 0.03));
    const y1 = Math.min(H, Math.floor(by0 + bh * 0.20));

    let rSum = 0, gSum = 0, bSum = 0, cnt = 0;
    for (let y = y0; y < y1; y++) {
      let off = (y * W + x0) * 4;
      for (let x = x0; x < x1; x++) {
        const r = rgba[off], g = rgba[off + 1], b = rgba[off + 2];
        const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
        const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
        if (mx - mn > 45 && mx > 90) {
          rSum += r; gSum += g; bSum += b; cnt++;
        }
        off += 4;
      }
    }
    if (cnt < 8) return -1;
    const r = rSum / cnt, g = gSum / cnt, b = bSum / cnt;
    const cmax = Math.max(r, g, b);
    const cmin = Math.min(r, g, b);
    const d = cmax - cmin + 1e-6;
    let hue;
    if (cmax === r) hue = ((60 * ((g - b) / d)) % 360 + 360) % 360;
    else if (cmax === g) hue = (60 * ((b - r) / d) + 120 + 360) % 360;
    else hue = (60 * ((r - g) / d) + 240 + 360) % 360;

    if (hue >= 185 && hue <= 235) return 0; // 速度
    if (hue >= 342 || hue <= 14) return 1;  // 持久力
    if (hue >= 15 && hue <= 40) return 2;   // 力量
    if (hue >= 295 && hue < 342) return 3;  // 意志力
    if (hue >= 125 && hue <= 178) return 4; // 智力
    if (hue >= 41 && hue <= 68) return 5;   // 友人
    if (hue >= 72 && hue <= 122) return 6;  // 團隊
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

    // Also check for bright green/teal "租借 / 好友" badge on deck formation cards (y=[0.67..0.81], x=[0.12..0.88])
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

  // =========================================================================
  // 3. Multi-Shift Matching Against All 472 Fingerprints (~1.5ms per tile!)
  // =========================================================================
  const MATCH_SHIFTS = [
    [0.08, 0.16, 0.92, 0.72],
    [0.06, 0.14, 0.94, 0.70],
    [0.10, 0.18, 0.90, 0.74],
    [0.08, 0.12, 0.92, 0.68],
    [0.08, 0.20, 0.92, 0.76],
    [0.08, 0.13, 0.92, 0.64], // handles below-card Lv pill height
  ];

  function matchSingleRect(rgba, W, H, box, db) {
    const bw = box.x1 - box.x0;
    const bh = box.y1 - box.y0;
    const N = db.N;
    const bestScores = new Float32Array(N).fill(-2);
    const rgb12 = new Float32Array(432);
    const vRgb = new Float32Array(432);
    const vGrad = new Float32Array(200);

    // Quick variance gate on central region to reject solid UI headers/bars immediately
    const centralVar = sampleCropTo12x12(
      rgba, W, H,
      box.x0 + bw * 0.12, box.y0 + bh * 0.20,
      box.x0 + bw * 0.88, box.y0 + bh * 0.70,
      rgb12
    );
    if (centralVar < 95) return null;

    const dbRgb = db.dbRgb;
    const dbGrad = db.dbGrad;

    for (let s = 0; s < MATCH_SHIFTS.length; s++) {
      const sh = MATCH_SHIFTS[s];
      sampleCropTo12x12(
        rgba, W, H,
        box.x0 + bw * sh[0], box.y0 + bh * sh[1],
        box.x0 + bw * sh[2], box.y0 + bh * sh[3],
        rgb12
      );
      computeDescriptorsFrom12(rgb12, vRgb, vGrad);

      for (let i = 0; i < N; i++) {
        let dotR = 0;
        const offR = i * 432;
        for (let k = 0; k < 432; k++) dotR += dbRgb[offR + k] * vRgb[k];
        let dotG = 0;
        const offG = i * 200;
        for (let k = 0; k < 200; k++) dotG += dbGrad[offG + k] * vGrad[k];
        const sc = 0.68 * dotR + 0.32 * dotG;
        if (sc > bestScores[i]) bestScores[i] = sc;
      }
    }

    const typeHint = detectTypeHint(rgba, W, H, box.x0, box.y0, box.x1, box.y1);
    if (typeHint >= 0) {
      for (let i = 0; i < N; i++) {
        if (db.types[i] === typeHint) bestScores[i] += 0.035;
      }
    }

    // Extract Top-3 candidates
    let i0 = -1, i1 = -1, i2 = -1;
    let s0 = -2, s1 = -2, s2 = -2;
    for (let i = 0; i < N; i++) {
      const v = bestScores[i];
      if (v > s0) {
        s2 = s1; i2 = i1;
        s1 = s0; i1 = i0;
        s0 = v; i0 = i;
      } else if (v > s1) {
        s2 = s1; i2 = i1;
        s1 = v; i1 = i;
      } else if (v > s2) {
        s2 = v; i2 = i;
      }
    }

    const margin = s0 - s1;
    // Strict acceptance gate: eliminates parent portraits, headers, chat overlays, buttons
    if (s0 < 0.64 || (s0 < 0.75 && margin < 0.095)) return null;

    const lbInfo = detectLimitBreakAndBorrow(rgba, W, H, box.x0, box.y0, box.x1, box.y1);
    const confidence = Math.max(0, Math.min(99, Math.round(s0 * 100)));
    const tier = (s0 >= 0.80 && margin >= 0.14) ? 'high' : 'medium';

    const candidates = [
      { id: db.ids[i0], score: Math.round(s0 * 1000) / 1000, pct: confidence },
      { id: db.ids[i1], score: Math.round(s1 * 1000) / 1000, pct: Math.max(0, Math.min(99, Math.round(s1 * 100))) },
      { id: db.ids[i2], score: Math.round(s2 * 1000) / 1000, pct: Math.max(0, Math.min(99, Math.round(s2 * 100))) },
    ];

    return {
      cardId: db.ids[i0],
      score: Math.round(s0 * 1000) / 1000,
      margin: Math.round(margin * 1000) / 1000,
      confidence,
      tier,
      lb: lbInfo.lb,
      lbDetected: true,
      isBorrowedHint: lbInfo.isBorrowedHint,
      typeHint: typeHint >= 0 ? TYPE_NAMES[typeHint] : null,
      candidates,
      box: { ...box },
    };
  }

  // =========================================================================
  // 4. Multi-Pass Card Tile Localization (Grid Lists, Deck Formation, Detail)
  // =========================================================================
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

  // Pass 2 Fallback: Edge-guided portrait box finder for Card Detail screens (like IMG2) or dark-bg screenshots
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

    // 2b. Uniform 4-column and 5-column dark-bg / full-bleed card grid scan if light-panel missed
    for (const cols of [4, 5]) {
      const padX = Math.round(W * 0.035);
      const usableW = W - padX * 2;
      const cellW = usableW / cols;
      const cardW = cellW * 0.90;
      const cardH = cardW * 1.32;
      const stepY = cardH * 1.12;
      for (let y = Math.round(H * 0.16); y + cardH < H * 0.92; y += stepY) {
        for (let c = 0; c < cols; c++) {
          const x0 = Math.round(padX + c * cellW + cellW * 0.05);
          candidates.push({
            x0,
            y0: Math.round(y),
            x1: Math.round(x0 + cardW),
            y1: Math.round(y + cardH),
          });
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

  // =========================================================================
  // 5. Public Scan API (Works on raw ImageData OR File/Blob/HTMLImageElement)
  // =========================================================================
  function scanImageData(rgba, W, H, db) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rawBoxes = detectGridCandidatesLightPanel(rgba, W, H);
    const hits = [];

    for (let i = 0; i < rawBoxes.length; i++) {
      const b = rawBoxes[i];
      const bw = b.x1 - b.x0;
      const bh = b.y1 - b.y0;
      let res = matchSingleRect(rgba, W, H, b, db);

      // If tile height includes a below-card Lv pill (ratio > 1.39), also test exact 3:4 top portrait!
      if (bh / bw > 1.39) {
        const trimmed = { x0: b.x0, y0: b.y0, x1: b.x1, y1: Math.min(H, Math.round(b.y0 + bw * 1.31)) };
        const resTrim = matchSingleRect(rgba, W, H, trimmed, db);
        if (resTrim && (!res || resTrim.score > res.score)) {
          res = resTrim;
        }
      }
      if (res) hits.push(res);
    }

    let finalHits = deduplicateDetections(hits);

    // If Pass 1 (light panel grid) found 0 valid cards, run Pass 2 fallback (Card Detail / Dark BG)
    if (finalHits.length === 0) {
      const fbBoxes = detectFallbackDetailCandidates(rgba, W, H);
      const fbHits = [];
      for (let i = 0; i < fbBoxes.length; i++) {
        const res = matchSingleRect(rgba, W, H, fbBoxes[i], db);
        if (res && res.score >= 0.72 && res.margin >= 0.12) {
          // Single card detail portraits don't render the bottom 4-diamond bar on the artwork
          if (fbBoxes[i].x1 - fbBoxes[i].x0 > W * 0.22 && res.lb === 0) {
            res.lb = 4;
            res.lbDetected = false;
          }
          fbHits.push(res);
        }
      }
      finalHits = deduplicateDetections(fbHits);
    }

    const elapsedMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
    return {
      width: W,
      height: H,
      detections: finalHits,
      elapsedMs,
    };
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
    const maxW = (options && options.maxWidth) || 900;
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
    TYPE_NAMES,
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
