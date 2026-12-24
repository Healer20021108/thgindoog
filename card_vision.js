/**
 * UmaSpark Track B — Limit-Break / Occlusion / Rarity / Type / Favorite detectors + batch merge.
 * Pure vanilla JS, 0 AI token, no dependency. Runs unchanged in a browser (canvas ImageData.data) and in Node.
 *
 *   Browser : window.UmaCardVision.*
 *   Node    : require('./cv_claude_lb_rarity.js')      |   node cv_claude_lb_rarity.js   -> self-test
 *
 * Every detector takes (rgba, W, H, box) with box = {x0,y0,x1,y1} = OUTER card frame (x1/y1 exclusive).
 * A localisation error of about +-3% of the card size is absorbed (see the report for the exact sweep).
 *
 * Measured facts this file relies on (280 un-occluded real tiles):
 *   - The 4 diamonds are opaque (artwork transmission 0.2%~3.8%); only the bar BETWEEN them is translucent
 *     (80% at the left -> 0% at the right). Classifying inside the diamond core is immune to artwork bleed.
 *   - lit core rgb(61,213,229): min(g,b)-r ~ +150.   unlit core rgb(162,162,162): min(g,b)-r ~ 0.
 *   - Two bar geometries exist: "list" (支援卡片一覽, pitch .1182 W) and "deck" (編組資訊, pitch .094 W).
 */
(function (global) {
  'use strict';

  const TYPE_NAMES = ['速度', '持久力', '力量', '意志力', '智力', '友人', '團隊'];
  const RARITY_NAMES = ['R', 'SR', 'SSR'];
  const LV_CAP_BASE = { SSR: 30, SR: 25, R: 20 }; // level cap = base + 5 * LB

  // =========================================================================
  // 0. Shared helpers
  // =========================================================================
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function round3(v) { return Math.round(v * 1000) / 1000; }

  /** Resample a box-relative sub-rectangle on a cols x rows grid (bilinear, up to 4x4 sub-samples per cell). */
  function sampleRegion(rgba, W, H, box, rx0, ry0, rx1, ry1, cols, rows) {
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    const n = cols * rows;
    const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
    const ok = new Uint8Array(n);
    const px0 = box.x0 + rx0 * bw, py0 = box.y0 + ry0 * bh;
    const cw = ((rx1 - rx0) * bw) / cols, ch = ((ry1 - ry0) * bh) / rows;
    const sx = Math.max(1, Math.min(4, Math.round(cw)));
    const sy = Math.max(1, Math.min(4, Math.round(ch)));
    const inv = 1 / (sx * sy), wb = box.wb; // optional white-balance gains, see whiteBalance()
    const kr = wb ? inv * wb[0] : inv, kg = wb ? inv * wb[1] : inv, kb = wb ? inv * wb[2] : inv;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let sr = 0, sg = 0, sb = 0, valid = true;
        for (let v = 0; v < sy && valid; v++) {
          const fy = py0 + (j + (v + 0.5) / sy) * ch - 0.5;
          if (fy < -0.5 || fy > H - 0.5) { valid = false; break; }
          const y0 = fy < 0 ? 0 : (fy | 0);
          const y1 = y0 + 1 < H ? y0 + 1 : y0;
          const wy = fy < 0 ? 0 : fy - y0;
          for (let u = 0; u < sx; u++) {
            const fx = px0 + (i + (u + 0.5) / sx) * cw - 0.5;
            if (fx < -0.5 || fx > W - 0.5) { valid = false; break; }
            const x0 = fx < 0 ? 0 : (fx | 0);
            const x1 = x0 + 1 < W ? x0 + 1 : x0;
            const wx = fx < 0 ? 0 : fx - x0;
            const a = (y0 * W + x0) * 4, e = (y0 * W + x1) * 4;
            const c = (y1 * W + x0) * 4, d = (y1 * W + x1) * 4;
            const wa = (1 - wx) * (1 - wy), wb = wx * (1 - wy), wc = (1 - wx) * wy, wd = wx * wy;
            sr += rgba[a] * wa + rgba[e] * wb + rgba[c] * wc + rgba[d] * wd;
            sg += rgba[a + 1] * wa + rgba[e + 1] * wb + rgba[c + 1] * wc + rgba[d + 1] * wd;
            sb += rgba[a + 2] * wa + rgba[e + 2] * wb + rgba[c + 2] * wc + rgba[d + 2] * wd;
          }
        }
        if (valid) {
          const p = j * cols + i;
          r[p] = sr * kr; g[p] = sg * kg; b[p] = sb * kb; ok[p] = 1;
        }
      }
    }
    return { r, g, b, ok, cols, rows };
  }

  /**
   * whiteBalance(rgba, W, H, boxes) -> same boxes, with .wb gains when the capture is dimmed / tinted.
   * Reference: the right end of the Lv bar is opaque near-white (measured 252,249,243) on every card.
   * Normal game screenshots give gains within 2% of 1 (blurred stream frame: 12%) and are left untouched.
   */
  function whiteBalance(rgba, W, H, boxes) {
    const ch = [[], [], []];
    for (const box of boxes) {
      const z = sampleRegion(rgba, W, H, { x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1 }, 0.70, 0.875, 0.94, 0.945, 24, 10);
      const c = [[], [], []];
      let ink = 0;
      for (let i = 0; i < z.r.length; i++) {
        if (!z.ok[i]) continue;
        c[0].push(z.r[i]); c[1].push(z.g[i]); c[2].push(z.b[i]);
      }
      if (c[0].length < 120) continue;
      const p = c.map((a) => a.sort((x, y) => x - y)[Math.floor(a.length * 0.85)]);
      const lo = Math.min(p[0], p[1], p[2]);
      for (let i = 0; i < z.r.length; i++) if (z.ok[i] && z.r[i] - z.b[i] > 0.05 * p[0] && z.g[i] < 0.80 * p[1]) ink++;
      if (lo < 105 || ink < z.r.length * 0.12) continue; // must look like brown text on a light bar
      for (let k = 0; k < 3; k++) ch[k].push(p[k]);
    }
    if (ch[0].length < Math.max(1, boxes.length * 0.25)) return boxes;
    const ref = [252, 249, 243];
    const g = ch.map((a, k) => Math.max(0.85, Math.min(2.0, ref[k] / a.sort((x, y) => x - y)[a.length >> 1])));
    if (Math.max(Math.abs(g[0] - 1), Math.abs(g[1] - 1), Math.abs(g[2] - 1)) < 0.13) return boxes;
    return boxes.map((b) => Object.assign({}, b, { wb: g }));
  }

  // =========================================================================
  // 1. Diamond comb registration
  // =========================================================================
  const ST = { x0: -0.06, x1: 0.60, y0: 0.79, y1: 1.03, cols: 79, rows: 38 }; // ~120 x 158 cells per card
  const CELLS_X = ST.cols / (ST.x1 - ST.x0);
  const CELLS_Y = ST.rows / (ST.y1 - ST.y0);
  // c0 = centre of diamond 1, p = pitch, cy = centre row, hw/hh = rhombus half size (all box-relative)
  const LAYOUTS = [
    { name: 'list', c0: 0.0980, p: 0.1182, cy: 0.9045, hw: 0.0500, hh: 0.0560 },
    { name: 'deck', c0: 0.0870, p: 0.0940, cy: 0.9180, hw: 0.0420, hh: 0.0450 },
  ];
  const SCALES = [0.90, 0.94, 0.97, 1.0, 1.03, 1.07];
  const MAX_SHIFT = 7; // cells, ~ +-5.8% of card width / +-4.4% of card height

  // Kernels as linear offsets. The strip window is wide enough that no reachable hypothesis ever leaves it.
  const KERNELS = LAYOUTS.map((l) => {
    const rx = l.hw * CELLS_X, ry = l.hh * CELLS_Y;
    const core = [], ring = [];
    for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
      for (let x = -Math.ceil(rx); x <= Math.ceil(rx); x++) {
        const d = Math.abs(x) / rx + Math.abs(y) / ry;
        if (d <= 0.62) core.push(y * ST.cols + x);
        else if (d > 0.86 && d <= 1.06) ring.push(y * ST.cols + x);
      }
    }
    return {
      core: Int32Array.from(core), ring: Int32Array.from(ring),
      baseX: Math.round((l.c0 - ST.x0) * CELLS_X - 0.5), baseY: Math.round((l.cy - ST.y0) * CELLS_Y - 0.5),
      padX: Math.ceil(rx), padY: Math.ceil(ry),
    };
  });

  /** Per-pixel channels shared by both layouts */
  function sampleStrip(rgba, W, H, box) {
    const s = sampleRegion(rgba, W, H, box, ST.x0, ST.y0, ST.x1, ST.y1, ST.cols, ST.rows);
    const n = ST.cols * ST.rows;
    const cy = new Float32Array(n), lum = new Float32Array(n), neu = new Uint8Array(n), wht = new Float32Array(n);
    for (let q = 0; q < n; q++) {
      if (!s.ok[q]) { cy[q] = -255; continue; }
      const R = s.r[q], G = s.g[q], B = s.b[q];
      const L = (R + G + B) / 3;
      const mx = R > G ? (R > B ? R : B) : (G > B ? G : B);
      const mn = R < G ? (R < B ? R : B) : (G < B ? G : B);
      cy[q] = (G < B ? G : B) - R;
      lum[q] = L;
      neu[q] = (mx - mn < 34 && L > 112 && L < 205) ? 1 : 0;
      wht[q] = clamp01((mn - 165) / 55); // thin white diamond outline => high minimum channel
    }
    return { cols: ST.cols, rows: ST.rows, cy, lum, neu, wht };
  }

  function computeSlotMaps(s, kernel) {
    const cols = s.cols, n = cols * s.rows;
    const cyan = new Float32Array(n).fill(-255);
    const ev = new Float32Array(n); // positive evidence that a diamond (lit OR unlit) is centred here
    const core = kernel.core, ring = kernel.ring, nc = core.length, nr = ring.length;
    const y0 = Math.max(kernel.padY, kernel.baseY - MAX_SHIFT), y1 = Math.min(s.rows - 1 - kernel.padY, kernel.baseY + MAX_SHIFT);
    const x0 = Math.max(kernel.padX, kernel.baseX - MAX_SHIFT), x1 = cols - 1 - kernel.padX;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const p = y * cols + x;
        let c = 0, lum = 0, neu = 0;
        for (let k = 0; k < nc; k++) { const q = p + core[k]; c += s.cy[q]; lum += s.lum[q]; neu += s.neu[q]; }
        c /= nc; lum /= nc; neu /= nc;
        cyan[p] = c;
        const lit = (0.75 * clamp01((c - 18) / 40) + 0.25 * clamp01((c - 60) / 80)) * clamp01((lum - 95) / 30);
        const unl = neu * clamp01(1.5 - Math.abs(lum - 162) / 40) * clamp01((34 - c) / 16);
        const e = lit > unl ? lit : unl;
        if (e <= 0) continue;
        let w = 0, rl = 0;
        for (let k = 0; k < nr; k++) { const q = p + ring[k]; w += s.wht[q]; rl += s.lum[q]; }
        w /= nr;
        // An unlit diamond is grey INSIDE a brighter outline; a flat grey area (dimmed button, artwork) is not a diamond
        const edge = unl > lit ? 0.45 + 0.55 * clamp01((rl / nr - lum) / 16) : 1;
        ev[p] = e * (0.6 + 0.4 * w) * edge;
      }
    }
    return { cyan, ev };
  }

  function registerComb(s, li, m, hint) {
    const K = KERNELS[li];
    m = m || computeSlotMaps(s, K);
    let best = null;
    for (let si = 0; si < SCALES.length; si++) {
      const sc = SCALES[si];
      const pitch = LAYOUTS[li].p * sc * CELLS_X;
      const o1 = Math.round(pitch), o2 = Math.round(2 * pitch), o3 = Math.round(3 * pitch);
      for (let dy = -MAX_SHIFT; dy <= MAX_SHIFT; dy++) {
        for (let dx = -MAX_SHIFT; dx <= MAX_SHIFT; dx++) {
          const p = (K.baseY + dy) * s.cols + K.baseX + dx;
          const e0 = m.ev[p], e1 = m.ev[p + o1], e2 = m.ev[p + o2], e3 = m.ev[p + o3];
          const q = (e0 + e1 + e2 + e3) * 0.25;
          const mn = Math.min(e0, e1, e2, e3);
          const prior = hint
            ? 0.012 * (Math.abs(dx - hint.dx) + Math.abs(dy - hint.dy)) + 0.6 * Math.abs(sc - hint.sc)
            : 0.0035 * (Math.abs(dx) + Math.abs(dy)) + 0.17 * Math.abs(sc - 1);
          const score = q + 0.35 * mn - prior;
          if (!best || score > best.score) {
            best = { score, q, mn, li, sc, dx, dy, slots: [m.cyan[p], m.cyan[p + o1], m.cyan[p + o2], m.cyan[p + o3]] };
          }
        }
      }
    }
    return best;
  }

  /** Decode 0..4 from the 4 registered core values (sharp capture: lit ~150; blurred stream frame: lit ~45..90). */
  function decodeSlots(v) {
    const vMax = Math.max(v[0], v[1], v[2], v[3]);
    const T = vMax >= 34 ? Math.max(20, 0.38 * vMax) : 34;
    let lb = 0, b1 = -1e9, b2 = -1e9;
    for (let n = 0; n <= 4; n++) { // first n lit, the rest unlit (the game always fills from the left)
      let ll = 0;
      for (let k = 0; k < 4; k++) {
        const z = Math.max(-1, Math.min(1, (v[k] - T) / T));
        ll += k < n ? z : -z;
      }
      if (ll > b1) { b2 = b1; b1 = ll; lb = n; } else if (ll > b2) b2 = ll;
    }
    let monotone = true;
    for (let k = 0; k < 4; k++) if ((v[k] > T) !== (k < lb)) monotone = false;
    return { lb, margin: clamp01((b1 - b2) / 1.2), monotone };
  }

  // =========================================================================
  // 2. Bottom-bar occlusion guard
  // =========================================================================
  /**
   * detectBottomOcclusion(rgba, W, H, box [, comb]) -> { occluded, kind, darkFrac, whiteFrac, brownFrac }
   *   kind: null | 'cropped' | 'dark-overlay' (持有數/篩選 pill) | 'light-overlay' (稀有度/降序 buttons) | 'no-bar'
   * x .69~.94 of a real bar is >= 76% opaque near-white + brown Lv text, so it can never contain neutral dark pixels.
   */
  function detectBottomOcclusion(rgba, W, H, box, comb) {
    const bh = box.y1 - box.y0;
    if (box.y0 + bh * 0.95 > H + 0.5) {
      return { occluded: true, kind: 'cropped', darkFrac: 0, whiteFrac: 0, brownFrac: 0 };
    }
    const z = sampleRegion(rgba, W, H, box, 0.56, 0.865, 0.94, 0.955, 44, 14);
    let dark = 0, white = 0, brown = 0, n = 0, dn = 0, dSum = 0, dSq = 0;
    for (let i = 0; i < z.r.length; i++) {
      if (!z.ok[i]) continue;
      n++;
      const r = z.r[i], g = z.g[i], b = z.b[i], L = (r + g + b) / 3;
      const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      if (L < 150 && r - b < 25 && (i % 44) >= 14) { dark++; dn++; dSum += L; dSq += L * L; }
      if (mn > 222) white++;
      if (r - b > 45 && L < 190) brown++;
    }
    if (!n) return { occluded: true, kind: 'cropped', darkFrac: 0, whiteFrac: 0, brownFrac: 0 };
    const res = { occluded: false, kind: null, darkFrac: round3(dark / n), whiteFrac: round3(white / n), brownFrac: round3(brown / n) };
    if (res.darkFrac > 0.12) {
      const sd = Math.sqrt(Math.max(0, dSq / dn - (dSum / dn) * (dSum / dn)));
      // the pill is a flat tint (+ white caption); a bar-less portrait shows raw artwork instead
      res.occluded = true;
      res.kind = (sd > 26 && res.whiteFrac < 0.03) ? 'no-bar' : 'dark-overlay';
      return res;
    }
    if (res.whiteFrac > 0.80 && res.brownFrac < 0.03) { res.occluded = true; res.kind = 'light-overlay'; return res; }
    const c = comb === undefined ? bestComb(rgba, W, H, box, null) : comb;
    if (!c || combQuality(c) <= 0) {
      res.occluded = true;
      res.kind = res.whiteFrac > 0.30 ? 'light-overlay' : 'no-bar';
    }
    return res;
  }

  function bestComb(rgba, W, H, box, layout) {
    const s = sampleStrip(rgba, W, H, box);
    let best = null;
    for (let li = 0; li < LAYOUTS.length; li++) {
      if (layout && LAYOUTS[li].name !== layout) continue;
      const c = registerComb(s, li);
      if (!best || c.score > best.score) best = c;
      if (best.q > 0.86 && best.mn > 0.70) break; // sharp unambiguous match: skip the other geometry
    }
    return best;
  }
  function combQuality(c) { return clamp01((c.q - 0.28) / 0.45) * clamp01((c.mn - 0.08) / 0.25); }

  // =========================================================================
  // 3. LvXX reader (only used as a consistency check / lower bound for LB)
  // =========================================================================
  const DIGITS = {
    '0': '1258aaa85200159ba9aba62028ba7569b9405ab72115bb718ca410039c82ad8200019ca4bd7100018da4bd7100018db5be7100018db5be8100019db5be930001aeb49eb51003bea36cd82126cd812aec756bec5016cfeeefe820126acdca7310112466642100',
    '1': '00014894100001369ab52000137accc52100159bbcd5211015876ad6211012235bd6200011114cd6200001014cd6200001114ce7200010014ce6200011014ce6200011014df6200010014df7200010015ef7200011015de72100000128941110000013410111',
    '2': '2236888864202379a999985125ab9778aa8237b943348ba3369601116cb3234301127ca111111115ac8111101139ca501111127cc720111126bd931011127bda51001137bca52100137bec74222126cefc8777634afffeddddc548bbbbabbba4246666666652',
    '3': '1368aa98631036abaaaba7305ab96679ba606b9411259c80586111138c9023201137bc801112779bcb501113cdddda301113bccdda3011014348cd80232011249eb0686111028ec19db42225aeb17dea546aee904affeddeeb40248bcddb8510113567753100',
    '4': '1111115874001111038ba500111117bdb50011114bddb6001112adddb6001127dbacb600115bd88bc600149da46bc60028ed636cc7116cec769dda538efecceffdc88ccccceffdb8477777aeeb641111116dd7101111106de700111110388400111110233200',
    '5': '37999999985049bbbbbbba605aca777776405ab7222211106bb6233210007bca9aaa74107cdcbbbcb8408cdb8779cc717bb71113ada3344200018dc5222100017dc6576200018ec58cb62225beb36cec767bed8127dfeeefe9301369bccb8410112356643100',
    'v': '122221100000122111101101111111111001111111100112113531000245126a7200149a125ba31027c9113ac62139c62128c8315ba41016cb438ca21113bd88bb7011118dbbda4022114cded81174111aefc611c61108dfa310840114786210320111332100',
  };
  const DW = 12, DH = 17;
  const LV_POS = {
    list: { x: 0.753, y: 0.868, cw: 0.0075, ch: 0.0052, ones: 0.098 },
    deck: { x: 0.744, y: 0.884, cw: 0.0071, ch: 0.0051, ones: 0.092 },
  };
  let digitBank = null;
  function getDigitBank() {
    if (digitBank) return digitBank;
    digitBank = Object.keys(DIGITS).map((ch) => {
      const v = new Float32Array(DW * DH);
      let m = 0;
      for (let i = 0; i < v.length; i++) { v[i] = parseInt(DIGITS[ch][i], 16); m += v[i]; }
      m /= v.length;
      let sq = 0;
      for (let i = 0; i < v.length; i++) { v[i] -= m; sq += v[i] * v[i]; }
      const inv = 1 / Math.sqrt(sq);
      for (let i = 0; i < v.length; i++) v[i] *= inv;
      return { ch, v };
    });
    return digitBank;
  }

  /** readLevel(...) -> { level: 1..50 | null, tens, ones, ncc } — digits 6-9 are not in the templates and give null/lower values */
  function readLevel(rgba, W, H, box, layout) {
    const P = LV_POS[layout || 'list'];
    const PAD = 4;
    const bank = getDigitBank();
    const cols = DW + PAD * 2, rows = DH + PAD * 2;
    const cell = [0, 1].map((k) => {
      const x0 = P.x + k * P.ones - PAD * P.cw, y0 = P.y - PAD * P.ch;
      const z = sampleRegion(rgba, W, H, box, x0, y0, x0 + cols * P.cw, y0 + rows * P.ch, cols, rows);
      const ink = new Float32Array(cols * rows);
      for (let i = 0; i < ink.length; i++) ink[i] = z.ok[i] ? 255 - (z.r[i] + z.g[i] + z.b[i]) / 3 : 0;
      return ink;
    });
    const evalShift = (sx, sy) => {
      const picks = [];
      for (let k = 0; k < 2; k++) {
        const ink = cell[k], n = DW * DH;
        let m = 0, sq = 0;
        for (let y = 0; y < DH; y++) for (let x = 0; x < DW; x++) { const v = ink[(y + sy) * cols + x + sx]; m += v; sq += v * v; }
        m /= n;
        const norm = Math.sqrt(Math.max(1e-6, sq - n * m * m));
        let a = { ch: '?', s: -1 }, b = { ch: '?', s: -1 };
        for (let t = 0; t < bank.length; t++) {
          if (bank[t].ch === (k ? 'v' : '0')) continue; // "Lv5x": tens is never 0, ones is never 'v'
          const tv = bank[t].v;
          let dot = 0;
          for (let y = 0; y < DH; y++) { const o = (y + sy) * cols + sx, q = y * DW; for (let x = 0; x < DW; x++) dot += ink[o + x] * tv[q + x]; }
          const c = dot / norm;
          if (c > a.s) { b = a; a = { ch: bank[t].ch, s: c }; } else if (c > b.s) b = { ch: bank[t].ch, s: c };
        }
        picks.push({ a, b, norm: norm / Math.sqrt(n) });
      }
      return { score: picks[0].a.s + picks[1].a.s, picks, sx, sy };
    };
    let best = null; // coarse 2-cell lattice, then +-1 refinement
    for (let sy = 0; sy <= PAD * 2; sy += 2) for (let sx = 0; sx <= PAD * 2; sx += 2) { const e = evalShift(sx, sy); if (!best || e.score > best.score) best = e; }
    const cx = best.sx, cy = best.sy;
    for (let sy = Math.max(0, cy - 1); sy <= Math.min(PAD * 2, cy + 1); sy++) {
      for (let sx = Math.max(0, cx - 1); sx <= Math.min(PAD * 2, cx + 1); sx++) {
        if (sx === cx && sy === cy) continue;
        const e = evalShift(sx, sy);
        if (e.score > best.score) best = e;
      }
    }
    const [t, o] = best.picks;
    const ncc = Math.min(t.a.s, o.a.s);
    const out = { level: null, tens: t.a.ch, ones: o.a.ch, ncc: round3(ncc), margin: round3(Math.min(t.a.s - t.b.s, o.a.s - o.b.s)) };
    // sharp captures reach .93~.99; blurred stream frames only .72~.88, so there a clear runner-up gap is required instead
    const okLv = (ncc >= 0.80 && out.margin >= 0.04) || (ncc >= 0.66 && out.margin >= 0.08);
    if (!okLv || Math.min(t.norm, o.norm) < 4) return out;
    const lv = (t.a.ch === 'v' ? 0 : Number(t.a.ch) * 10) + Number(o.a.ch);
    if (lv >= 1 && lv <= 50) out.level = lv;
    return out;
  }

  /** Smallest LB that allows this level for this rarity (Lv <= base + 5*LB). null when unknown. */
  function minLbForLevel(level, rarity) {
    const base = LV_CAP_BASE[rarity];
    if (!level || base === undefined) return null;
    const n = Math.ceil((level - base) / 5);
    return n > 4 ? null : Math.max(0, n);
  }

  // =========================================================================
  // 4. detectLimitBreak + screenshot-level consensus
  // =========================================================================
  /**
   * detectLimitBreak(rgba, W, H, box [, opts]) ->
   *   { lb: 0..4 | null, lbDetected, lbConfidence, layout, slotValues, reason, occlusion, level, lvConsistent }
   *   opts.layout : force 'list' | 'deck'      opts.rarity : 'SSR'|'SR'|'R' (from the matched card id) enables the Lv check
   *   lb is null whenever it was not actually measured. Never store a guessed number as if it was detected.
   */
  function detectLimitBreak(rgba, W, H, box, opts) {
    opts = opts || {};
    const comb = opts.comb !== undefined ? opts.comb : bestComb(rgba, W, H, box, opts.layout);
    const occ = detectBottomOcclusion(rgba, W, H, box, comb);
    const out = {
      lb: null, lbDetected: false, lbConfidence: 0, layout: comb ? LAYOUTS[comb.li].name : null,
      slotValues: comb ? comb.slots.map(Math.round) : null, reason: occ.kind || 'no-bar',
      occlusion: occ, level: null, lbMin: null, lvConsistent: null,
    };
    if (!comb || occ.occluded) return out;
    const d = decodeSlots(comb.slots);
    let conf = (0.15 + 0.85 * combQuality(comb)) * (0.35 + 0.65 * d.margin) * (d.monotone ? 1 : 0.45);
    if (combQuality(comb) <= 0) conf = 0;

    if (opts.rarity && !opts.skipLevel) {
      const lv = readLevel(rgba, W, H, box, out.layout);
      out.level = lv.level;
      out.lbMin = minLbForLevel(lv.level, opts.rarity);
      if (out.lbMin !== null) {
        out.lvConsistent = d.lb >= out.lbMin;
        // Lv exactly at the cap of the decoded LB is independent confirmation; a level above the cap is a contradiction
        if (d.lb === out.lbMin && lv.level > 1) conf = 1 - (1 - conf) * 0.35;
        else if (!out.lvConsistent) {
          // Contradiction: LvXX is impossible at the decoded LB. Trust the level's lower bound, but always ask the user.
          out.lvRepaired = true;
          d.lb = out.lbMin;
          conf = Math.min(conf, 0.45);
        }
      }
    }
    out.combScore = round3(comb.q);
    out.combMin = round3(comb.mn);
    out.reg = { dx: comb.dx, dy: comb.dy, sc: comb.sc };
    out.lbConfidence = round3(conf);
    out.lbDetected = conf >= 0.30;
    if (out.lbDetected) { out.lb = d.lb; out.reason = out.lvRepaired ? 'lv-repaired' : 'ok'; } else out.reason = 'uncertain';
    return out;
  }

  /**
   * analyzeScreenshot(rgba, W, H, boxes [, rarities]) -> [{ limitBreak, rarity, type, favorite }]
   * Convenience wrapper: white balance once, then every detector. This is the call an app should use.
   */
  function analyzeScreenshot(rgba, W, H, boxes, rarities) {
    const bx = whiteBalance(rgba, W, H, boxes);
    const rar = bx.map((b) => detectRarityHint(rgba, W, H, b));
    const lbs = detectLimitBreakBatch(rgba, W, H, bx, rarities || rar.map((r) => r.name || undefined));
    return bx.map((b, i) => ({
      limitBreak: lbs[i], rarity: rar[i], type: detectTypeHint(rgba, W, H, b), favorite: detectFavorite(rgba, W, H, b),
    }));
  }

  /**
   * One call per screenshot: all cards of a screenshot share one bar geometry, so vote for it first and then decode.
   * rarities[i] (optional) is the rarity of the matched card id.
   */
  function detectLimitBreakBatch(rgba, W, H, boxes, rarities) {
    const strips = boxes.map((b) => sampleStrip(rgba, W, H, b));
    const maps = strips.map((s) => [computeSlotMaps(s, KERNELS[0]), null]);
    const combs = strips.map((s, i) => [registerComb(s, 0, maps[i][0]), null]);
    let win = 0;
    // The "deck" geometry is only evaluated when the "list" geometry does not already fit sharply
    const sharp = combs.filter((c) => c[0].q > 0.86 && c[0].mn > 0.70).length;
    if (sharp < Math.max(1, boxes.length * 0.4)) {
      strips.forEach((s, i) => { maps[i][1] = computeSlotMaps(s, KERNELS[1]); combs[i][1] = registerComb(s, 1, maps[i][1]); });
      const vote = [0, 1].map((li) => combs.reduce((a, c) => a + Math.max(0, c[li].score), 0));
      win = vote[1] > vote[0] ? 1 : 0;
    }
    // Median registration of the tiles that really carry a bar. It only re-ranks weak (blurred) tiles.
    const good = combs.map((t) => t[win]).filter((c) => combQuality(c) > 0);
    const med = (f) => { const a = good.map(f).sort((p, q) => p - q); return a[a.length >> 1]; };
    const hint = good.length >= 3 ? { dx: med((c) => c.dx), dy: med((c) => c.dy), sc: med((c) => c.sc) } : null;
    return boxes.map((b, i) => {
      let comb = combs[i][win];
      if (hint && comb.q < 0.80) comb = registerComb(strips[i], win, maps[i][win], hint);
      return detectLimitBreak(rgba, W, H, b, { comb, rarity: rarities ? rarities[i] : undefined });
    });
  }

  // =========================================================================
  // 5. Rarity from the frame (left / right / bottom edges only -> the top-left carrot cannot interfere)
  // =========================================================================
  // Frame colour stops measured on real tiles: [position, r, g, b]
  const FRAME = {
    SSR: {
      right: [[0.25, 105, 219, 241], [0.40, 121, 233, 224], [0.55, 153, 239, 194], [0.70, 188, 242, 156], [0.82, 213, 243, 126]],
      left: [[0.25, 233, 136, 228], [0.40, 216, 103, 230], [0.55, 197, 90, 230], [0.70, 174, 127, 236], [0.82, 146, 167, 239]],
      bottom: [[0.12, 101, 233, 241], [0.30, 131, 243, 219], [0.50, 169, 248, 184], [0.70, 207, 249, 145], [0.88, 223, 249, 123]],
    },
    SR: {
      right: [[0.25, 251, 235, 172], [0.40, 249, 228, 140], [0.55, 249, 220, 110], [0.70, 240, 206, 86], [0.82, 235, 193, 67]],
      left: [[0.25, 249, 234, 170], [0.40, 248, 228, 140], [0.55, 247, 218, 113], [0.70, 239, 204, 90], [0.82, 229, 191, 74]],
      bottom: [[0.12, 224, 182, 56], [0.30, 223, 180, 60], [0.50, 222, 181, 64], [0.70, 218, 179, 68], [0.88, 215, 179, 72]],
    },
    R: {
      right: [[0.25, 236, 237, 243], [0.40, 220, 221, 225], [0.55, 200, 205, 213], [0.70, 181, 187, 204], [0.82, 162, 171, 186]],
      left: [[0.25, 229, 231, 241], [0.40, 208, 213, 223], [0.55, 200, 201, 212], [0.70, 178, 186, 198], [0.82, 154, 172, 184]],
      bottom: [[0.12, 166, 183, 190], [0.30, 172, 184, 200], [0.50, 178, 190, 198], [0.70, 185, 192, 206], [0.88, 188, 200, 212]],
    },
  };
  // Rarity badge, right part only (x >= .215): the carrot covers x < .20
  const BADGE_ZONE = [0.215, 0.020, 0.335, 0.188];
  const BADGES = [
    'deecdecdecdecdfcdfcdfbceddeeffdeebcdcdecdecdebcecdedefcdeabcbdebdecdebcecdebde8ababdbcdbcdbcebce9bcbdeace9ac9bc9bcabdacd68a68a68a68a79b89b9ac9bd78b68a78b79b89c8ac8ac79b89c79b79a79a78a679557678',
    'fd8fd8fd8fd8fd8fd8fd8dc9fecffdfecfecfebec8fd7ec8ffdeebcb7eebffdec8ec5ec6fedfedeecffdedaca4eb5eb5feced9ca4febfebdb5db4eb5cb6ca4b82ba4cb6ca5da3db4b91c91ca2ca2ca2ca3db4c93da3da3ca3ca3b93a83983864',
    'ccfbbfbbfbcfbcfbcfccfabedefbdedefdefdefdefcdf9bdbcebbeeffcdeaaddefeef9adeefccefffeefdefeefbce8adeefedefefcaea9cedfdce9aeb9d98cbada8d88ca9cbad88d9bdabeabd9ce9ce9ce9ce7adcdfceebdeace8cd7bd6ab68a',
  ]; // R, SR, SSR
  function lerpStops(st, t) {
    if (t <= st[0][0]) return st[0];
    for (let i = 1; i < st.length; i++) {
      if (t <= st[i][0]) {
        const a = st[i - 1], b = st[i], f = (t - a[0]) / (b[0] - a[0]);
        return [t, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
      }
    }
    return st[st.length - 1];
  }

  /**
   * detectRarityHint(rgba, W, H, box) -> { code: 0|1|2|-1, name: 'R'|'SR'|'SSR'|null, score, margin, scores }
   * For every position on 3 edges look +-4% across the edge for the pixel closest to each rarity's expected frame colour.
   */
  function detectRarityHint(rgba, W, H, box, opts) {
    const useBottom = !(opts && opts.bottomOccluded);
    const N = 20, D = 9;
    const right = sampleRegion(rgba, W, H, box, 0.945, 0.22, 1.030, 0.82, D, N);
    const left = sampleRegion(rgba, W, H, box, -0.030, 0.22, 0.055, 0.82, D, N);
    const bottom = sampleRegion(rgba, W, H, box, 0.12, 0.955, 0.88, 1.020, N, D);
    const hue = [0, 0, 0];
    const scores = RARITY_NAMES.map((name, ni) => {
      let sum = 0, wSum = 0, hSum = 0;
      const edge = (z, stops, vertical) => {
        for (let i = 0; i < N; i++) {
          const t = vertical ? 0.22 + ((i + 0.5) / N) * 0.60 : 0.12 + ((i + 0.5) / N) * 0.76;
          const c = lerpStops(stops, t);
          const cl = (c[1] + c[2] + c[3]) / 3, c0 = c[1] - cl, c1 = c[2] - cl, c2 = c[3] - cl;
          const cn = Math.sqrt(c0 * c0 + c1 * c1 + c2 * c2);
          let bestV = 0, any = 0, hit = 0;
          for (let k = 0; k < D; k++) {
            const p = vertical ? i * D + k : k * N + i;
            if (!z.ok[p]) continue;
            any = 1;
            const dr = z.r[p] - c[1], dg = z.g[p] - c[2], db = z.b[p] - c[3];
            const v = Math.exp(-(dr * dr + dg * dg + db * db) / 1100);
            if (v > bestV) bestV = v;
            // hue direction: survives the desaturation of blurred / re-encoded captures
            const l = (z.r[p] + z.g[p] + z.b[p]) / 3, a0 = z.r[p] - l, a1 = z.g[p] - l, a2 = z.b[p] - l;
            const an = Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2);
            if (an > 24 && (a0 * c0 + a1 * c1 + a2 * c2) > 0.88 * an * cn) hit = 1;
          }
          if (any) { sum += bestV; hSum += hit; wSum++; }
        }
      };
      edge(right, FRAME[name].right, true);
      edge(left, FRAME[name].left, true);
      if (useBottom) edge(bottom, FRAME[name].bottom, false);
      hue[ni] = wSum ? hSum / wSum : 0;
      return wSum ? sum / wSum : 0;
    });
    // R = silver, i.e. an almost achromatic frame: a neutral page background must not count when a coloured frame is present
    scores[0] *= 1 - Math.max(hue[1], hue[2]);
    scores[1] = 0.5 * scores[1] + 0.5 * hue[1];
    scores[2] = 0.5 * scores[2] + 0.5 * hue[2];
    const frame = scores.map(round3);
    const bd = matchTemplates8(rgba, W, H, box, BADGE_ZONE, hexBank('badge', BADGES), 1.2);
    for (let i = 0; i < 3; i++) {
      const bs = bd[i] > 1e8 ? scores[i] : Math.exp(-(bd[i] * bd[i]) / (2 * 26 * 26));
      scores[i] = 0.4 * scores[i] + 0.6 * bs;
    }
    let a = -1, b = -1;
    for (let i = 0; i < 3; i++) {
      if (a < 0 || scores[i] > scores[a]) { b = a; a = i; } else if (b < 0 || scores[i] > scores[b]) b = i;
    }
    const margin = scores[a] - scores[b];
    const okHint = scores[a] >= 0.34 && margin >= 0.08;
    return {
      code: okHint ? a : -1, name: okHint ? RARITY_NAMES[a] : null,
      score: round3(scores[a]), margin: round3(margin), scores: scores.map(round3),
      frameScores: frame, badgeDist: Array.from(bd, round3),
    };
  }

  // =========================================================================
  // 6. Type icon (8x8 RGB templates; shape + colour, so 力量/友人 with near-identical hue stay separable)
  // =========================================================================
  const ICONS = [
    '4bf4bf4bf4bf4be4bf4bf4bf3bf3bf3bf7cecefadf7ce4bf3bf3bf3bf8ceadeadeadf4be3bf6be7bedfffffdff8ce3bf7cecefefffffffffff7ce3bf7cf9ce8ce9cebdecef4be2af3af4ae6be8ce8ce7ce3af2af2af2af2af2af3ae3af2af2ae',
    'f87f87f87f87f87f87f87f87f87e98ea9e88e98ea9f87f86e87fedffefddfeeffffccf87f87feefffffffffffffdde76f76fbbffefffffffeeea9f76f76e76fbbffffeeea9f76f76f75f65e76faae99f75f75f75f65f65f65f65f65f65f65e65',
    'fa1fa1fb2fc5fb4fa1fa1fa2fa1fa2fdaffefdafa2fa1fa1fa1fb4fdbec8fb4fa1fa1fa1fa2ec8fecea3fa2fa2fa2fa1f92febfedea4fc9fdbeb7f92ea3ffefedec9ffeffffece93fa4fecfedfdbfedfedfdbe92f92e93e93e93e93e93f92e92',
    'f8af8af8ae9bf8af8af8af8af8af8af8afdee9bf8af8af8af7af8aeacfefecdfacf7af8af7ae9bfeffffffffeee8af7af7aebdfeffefffffffe9bf7af6aebcedeeacebcfefe8af6af6ae7afcde7ae9bfcdf69f6af69f69e69f69f9be7af69f69',
    '2c92c92c92c92c92c92c92c92c94ca8dcceebed7db4ca2c95dbdfeeffffffffeffbee3c92c88dbbddbddbddaed7db2b81b8cfeeffeffcee6ca6db3c92b8cfeefffffbedbed8db2c81b83b86ca9dc6caaed7db0b80b70b70b70b70b72b81b81b7',
    'ffdffefebfd8fd9fecffeffdffefd9fb3fb2fb2fb4febffdffdeb4fc4fb3fb3fc4fc6ffdfecfb2fc4eb2fb3fb3fb4ffdffdfb3fc4eb4fc5fb3fc5ffdffdfd8eb3fc5fb4fb3feaffdffeffdfc5fa1fb2fd8ffdffdffdfeceb3fb1fa2ec6ffdffd',
    'ffeffecea9d69d7dfcffeffeefccea6c35d15d27d4dfbefdae69d57d36d27d46c2ae6be7ae49e56c27d37d36c1ae5ad4ae5ae67d46d26c28d4ae5be7be79d59d55c15c1ae69d4ce9ad6ae57c35c15c18d4ae5be8efcdfb9d69d68d6ad7efdefc',
  ];
  const ICON_ZONE = [0.775, 0.020, 0.973, 0.165];
  const bankCache = {};
  function hexBank(key, hex) {
    if (!bankCache[key]) bankCache[key] = hex.map((h) => Float32Array.from(h, (c) => parseInt(c, 16) * 17));
    return bankCache[key];
  }
  /** Mean absolute RGB distance of an 8x8 window to every template, minimised over +-3 cells of shift. */
  function matchTemplates8(rgba, W, H, box, zone, bank, shiftCost) {
    const best = new Float32Array(bank.length).fill(1e9);
    const cw = (zone[2] - zone[0]) / 8, ch = (zone[3] - zone[1]) / 8, PAD = 3, G = 8 + PAD * 2;
    const z = sampleRegion(rgba, W, H, box, zone[0] - PAD * cw, zone[1] - PAD * ch, zone[2] + PAD * cw, zone[3] + PAD * ch, G, G);
    for (let sy = 0; sy <= PAD * 2; sy++) {
      for (let sx = 0; sx <= PAD * 2; sx++) {
        const pen = shiftCost * (Math.abs(sx - PAD) + Math.abs(sy - PAD));
        for (let t = 0; t < bank.length; t++) {
          const T = bank[t];
          let d = 0, n = 0;
          for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
              const p = (y + sy) * G + x + sx;
              if (!z.ok[p]) continue;
              const q = (y * 8 + x) * 3;
              d += Math.abs(z.r[p] - T[q]) + Math.abs(z.g[p] - T[q + 1]) + Math.abs(z.b[p] - T[q + 2]);
              n++;
            }
          }
          if (n < 40) continue;
          d = d / (n * 3) + pen;
          if (d < best[t]) best[t] = d;
        }
      }
    }
    return best;
  }
  /** detectTypeHint(rgba, W, H, box) -> { code: 0..6 | -1, name, dist, margin } */
  function detectTypeHint(rgba, W, H, box) {
    const best = matchTemplates8(rgba, W, H, box, ICON_ZONE, hexBank('icon', ICONS), 1.2);
    let a = 0, b = -1;
    for (let t = 1; t < best.length; t++) {
      if (best[t] < best[a]) { b = a; a = t; } else if (b < 0 || best[t] < best[b]) b = t;
    }
    const margin = best[b] - best[a];
    const okHint = best[a] < 48 && margin > 5;
    return { code: okHint ? a : -1, name: okHint ? TYPE_NAMES[a] : null, dist: round3(best[a]), margin: round3(margin) };
  }

  // =========================================================================
  // 7. Favorite carrot
  // =========================================================================
  /** Orange body inside the corner AND green leaves sticking out above the frame. */
  function detectFavorite(rgba, W, H, box) {
    const body = sampleRegion(rgba, W, H, box, 0.005, 0.035, 0.105, 0.125, 10, 12);
    const leaf = sampleRegion(rgba, W, H, box, 0.055, -0.045, 0.155, 0.025, 10, 9);
    let o = 0, on = 0, l = 0, ln = 0;
    for (let i = 0; i < body.r.length; i++) {
      if (!body.ok[i]) continue;
      on++;
      const r = body.r[i], g = body.g[i], b = body.b[i];
      if (r > 215 && g > 85 && g < 185 && b < 115 && r - g > 55) o++;
    }
    for (let i = 0; i < leaf.r.length; i++) {
      if (!leaf.ok[i]) continue;
      ln++;
      const r = leaf.r[i], g = leaf.g[i], b = leaf.b[i];
      if (g > 150 && g - r > 40 && g - b > 90) l++;
    }
    const orange = on ? o / on : 0, green = ln >= 30 ? l / ln : null;
    const fav = green === null ? orange > 0.55 : (orange > 0.40 && green > 0.25);
    return { favorite: fav, orange: round3(orange), green: green === null ? null : round3(green) };
  }

  // =========================================================================
  // 8. Cross-screenshot merge
  // =========================================================================
  /**
   * mergeBatchDetections(dets [, opts]) -> { entries, stats }
   *   det  : { cardId, confidence, tier, lb, lbDetected, lbConfidence, lbReason, lvConsistent, isBorrowedHint, rarityHint,
   *            typeHint, shot, box, candidates }
   *   opts : { cardById: Map|object (id -> {rarity,type}), existingLb: id => 0..4|undefined }
   * Rules
   *   1. LB only ever comes from lbDetected=true, non-borrowed measurements. An occluded tile can add a card, never an LB.
   *   2. Several measured LBs: weighted vote by lbConfidence, tie -> latest screenshot; disagreement => lbConflict + review.
   *   3. Identity fields (confidence/tier/candidates) come from the most confident sighting.
   *   4. A card list shows each card once: same id twice in ONE screenshot => the weaker one is kept as its own review entry.
   *   5. Seen only as borrowed => kept but unticked.
   */
  function mergeBatchDetections(dets, opts) {
    opts = opts || {};
    const lookup = opts.cardById
      ? (id) => (typeof opts.cardById.get === 'function' ? opts.cardById.get(id) : opts.cardById[id])
      : () => null;
    const groups = new Map();
    const extra = [];
    const seenInShot = new Map();
    dets.forEach((raw, order) => {
      const d = Object.assign({ order }, raw);
      const key = d.isBorrowedHint ? `B:${d.cardId}` : String(d.cardId);
      if (!d.isBorrowedHint && d.shot !== undefined) {
        const sk = `${d.shot}|${d.cardId}`;
        const prev = seenInShot.get(sk);
        if (prev) {
          const weaker = (d.confidence || 0) > (prev.confidence || 0) ? prev : d;
          weaker.dupInShot = true;
          extra.push(weaker);
          if (weaker === prev) {
            const g = groups.get(key);
            g.splice(g.indexOf(prev), 1, d);
            seenInShot.set(sk, d);
          }
          return;
        }
        seenInShot.set(sk, d);
      }
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(d);
    });
    // Borrowed sighting of a card the user also owns adds nothing
    for (const key of Array.from(groups.keys())) if (key.startsWith('B:') && groups.has(key.slice(2))) groups.delete(key);

    const build = (list, forced) => {
      const top = list.reduce((a, b) => ((b.confidence || 0) > (a.confidence || 0) ? b : a));
      const measured = list.filter((d) => d.lbDetected && d.lb !== null && d.lb !== undefined);
      const w = [0, 0, 0, 0, 0], last = [-1, -1, -1, -1, -1];
      measured.forEach((d) => { w[d.lb] += d.lbConfidence === undefined ? 0.5 : d.lbConfidence; last[d.lb] = Math.max(last[d.lb], d.order); });
      let lb = null, n = 0;
      for (let k = 0; k < 5; k++) {
        if (last[k] < 0) continue;
        n++;
        if (lb === null || w[k] > w[lb] + 1e-6 || (Math.abs(w[k] - w[lb]) <= 1e-6 && last[k] > last[lb])) lb = k;
      }
      const card = lookup(top.cardId);
      const reasons = [];
      if (forced) reasons.push(forced);
      if (top.tier && top.tier !== 'high') reasons.push('id-uncertain');
      if (card && top.rarityHint && card.rarity !== top.rarityHint) reasons.push('rarity-mismatch');
      if (card && top.typeHint && card.type !== top.typeHint) reasons.push('type-mismatch');
      if (lb === null) reasons.push('lb-missing');
      if (n > 1) reasons.push('lb-conflict');
      const src = measured.filter((d) => d.lb === lb);
      const lbConfidence = src.length ? Math.max.apply(null, src.map((d) => (d.lbConfidence === undefined ? 0.5 : d.lbConfidence))) : 0;
      if (lb !== null && lbConfidence < 0.65) reasons.push('lb-uncertain');
      const existing = opts.existingLb ? opts.existingLb(top.cardId) : undefined;
      return {
        cardId: top.cardId, rarity: card ? card.rarity : (top.rarityHint || null), type: card ? card.type : (top.typeHint || null),
        lb, lbDetected: lb !== null, lbConfidence, lbConflict: n > 1,
        lbSuggested: lb !== null ? lb : (existing !== undefined ? existing : null), // display only, needs a user tap when !lbDetected
        confidence: top.confidence, tier: top.tier, candidates: top.candidates || [],
        isBorrowedHint: Boolean(top.isBorrowedHint), favorite: list.some((d) => d.favorite),
        seen: list.length, shots: Array.from(new Set(list.map((d) => d.shot))), order: list[0].order,
        needsReview: reasons.length > 0, reviewReasons: reasons,
        checked: !top.isBorrowedHint && !forced,
      };
    };
    const entries = Array.from(groups.values()).map((l) => build(l, null)).concat(extra.map((d) => build([d], 'dup-in-shot')));
    entries.sort((a, b) => a.order - b.order);
    const count = (f) => entries.filter(f).length;
    return {
      entries,
      stats: {
        tiles: dets.length, unique: groups.size, duplicatesMerged: dets.length - entries.length,
        SSR: count((e) => e.rarity === 'SSR'), SR: count((e) => e.rarity === 'SR'), R: count((e) => e.rarity === 'R'),
        needsReview: count((e) => e.needsReview), lbMissing: count((e) => !e.lbDetected), lbConflict: count((e) => e.lbConflict),
      },
    };
  }

  /** Glue: scanner detection + analyzeScreenshot() item -> flat record for mergeBatchDetections() */
  function toBatchDetection(det, a, shot) {
    const lb = a.limitBreak;
    return Object.assign({}, det, {
      shot, lb: lb.lb, lbDetected: lb.lbDetected, lbConfidence: lb.lbConfidence, lbReason: lb.reason,
      bottomOccluded: lb.occlusion.occluded, level: lb.level,
      rarityHint: a.rarity.name, typeHint: a.type.name, favorite: a.favorite.favorite,
    });
  }

  const api = {
    TYPE_NAMES, RARITY_NAMES, LV_CAP_BASE, sampleRegion, whiteBalance, analyzeScreenshot,
    detectLimitBreak, detectLimitBreakBatch, detectBottomOcclusion, readLevel, minLbForLevel,
    detectRarityHint, detectTypeHint, detectFavorite, mergeBatchDetections, toBatchDetection,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.UmaCardVision = api;
})(typeof window !== 'undefined' ? window : globalThis);

// =============================================================================
// Self-test (Node only):  node cv_claude_lb_rarity.js
// Needs, in the same folder: real14_gt_sample.json, real14_meta.json + real14_*.rgba, scanner_meta.json + tmp_0/1.rgba
// =============================================================================
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  const fs = require('fs'), path = require('path');
  const V = module.exports;
  const at = (f) => path.join(__dirname, f);
  const { tiles } = JSON.parse(fs.readFileSync(at('real14_gt_sample.json'), 'utf8'));
  const images = {};
  for (const m of JSON.parse(fs.readFileSync(at('real14_meta.json'), 'utf8'))) images[m.name] = m;
  const old = JSON.parse(fs.readFileSync(at('scanner_meta.json'), 'utf8'));
  images.IMG3 = old[0]; images.IMG2 = old[1];
  const load = (m) => new Uint8Array(fs.readFileSync(at(path.basename(m.rawPath.replace(/\\/g, '/')))));
  const by = {};
  for (const t of tiles) (by[t.image] = by[t.image] || []).push(t);

  const inc = (o, k, ok) => { o[k] = o[k] || [0, 0]; o[k][1]++; if (ok) o[k][0]++; };
  const fmt = (o) => Object.keys(o).map((k) => `${k} ${o[k][0]}/${o[k][1]}`).join('  ');
  const S = { lb: {}, lbRar: {}, core: {}, occ: {}, occFalse: 0, rar: {}, type: {}, fav: {}, lv: {} };
  const conf = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0, 0]);
  const fails = [], dets = [], times = [];
  for (const k of Object.keys(by)) {
    const m = images[k], d = load(m), L = by[k];
    const t0 = performance.now();
    const A = V.analyzeScreenshot(d, m.w, m.h, L.map((t) => t.box), L.map((t) => t.rarity));
    const ms = performance.now() - t0;
    if (L.length === 25) times.push(ms);
    const row = { lb: [0, 0], occ: [0, 0] };
    L.forEach((t, i) => {
      const r = A[i].limitBreak, where = `${k} r${t.row}c${t.col}`;
      if (t.bottomOccluded) {
        const ok = !r.lbDetected;
        inc(S.occ, 'Row5', ok); row.occ[1]++; if (ok) row.occ[0]++; else fails.push(`${where} occluded tile leaked LB${r.lb}`);
      } else if (k === 'IMG2') {
        if (r.lbDetected) fails.push('IMG2 has no bar but an LB was reported');
      } else {
        const ok = r.lbDetected && r.lb === t.lb;
        inc(S.lb, k === 'IMG3' ? 'IMG3' : 'list14', ok); inc(S.lbRar, t.rarity, ok); inc(S.lv, 'Lv', r.level === t.lv);
        if (t.core) inc(S.core, 'core', ok);
        conf[t.lb][r.lbDetected ? r.lb : 5]++;
        row.lb[1]++; if (ok) row.lb[0]++; else fails.push(`${where} LB gt=${t.lb} got=${r.lb} (${r.reason}, conf ${r.lbConfidence})`);
        if (r.occlusion.occluded) S.occFalse++;
      }
      const rn = A[i].rarity.name, tn = A[i].type.name, fv = A[i].favorite.favorite;
      inc(S.rar, t.rarity, rn === t.rarity); if (rn !== t.rarity) fails.push(`${where} rarity gt=${t.rarity} got=${rn}`);
      inc(S.type, t.type, tn === t.type); if (tn !== t.type) fails.push(`${where} type gt=${t.type} got=${tn}`);
      inc(S.fav, t.favorite ? 'carrot' : 'plain', fv === t.favorite); if (fv !== t.favorite) fails.push(`${where} favorite gt=${t.favorite}`);
      if (k.startsWith('img')) dets.push(V.toBatchDetection({ cardId: t.cardId, confidence: 95, tier: 'high' }, A[i], k));
    });
    console.log(`${k}  LB ${row.lb[0]}/${row.lb[1]}  occluded flagged ${row.occ[0]}/${row.occ[1]}  ${ms.toFixed(1)} ms`);
  }
  console.log(`\nLB exact      ${fmt(S.lb)}   by rarity: ${fmt(S.lbRar)}   required core subset: ${fmt(S.core)}`);
  console.log('LB confusion  rows = truth 0..4, cols = predicted 0..4 / not-detected');
  conf.forEach((r, i) => console.log(`  ${i}破  ${r.map((v) => String(v).padStart(4)).join('')}`));
  console.log(`LvXX reader   ${fmt(S.lv)}`);
  console.log(`Occlusion     ${fmt(S.occ)}   false alarms on rows 1-4 + IMG3: ${S.occFalse}`);
  console.log(`Rarity        ${fmt(S.rar)}\nType          ${fmt(S.type)}\nCarrot        ${fmt(S.fav)}`);

  // --- merge ---
  const truth = {};
  for (const t of tiles) if (t.image.startsWith('img') && t.lb !== null) truth[t.cardId] = t.lb;
  for (const [name, list] of [['row5-first', dets], ['row1-first', dets.slice().reverse()]]) {
    const m = V.mergeBatchDetections(list);
    const pairs = m.entries.filter((e) => e.seen === 2);
    const good = pairs.filter((e) => e.lbDetected && e.lb === truth[e.cardId]).length;
    const bad = m.entries.filter((e) => e.lbDetected && e.lb !== truth[e.cardId]).length;
    console.log(`Merge ${name}: ${m.stats.tiles} tiles -> ${m.entries.length} cards, overlap pairs taking the un-occluded LB ${good}/${pairs.length}, wrong LB ${bad}, LB missing ${m.stats.lbMissing}`);
    if (good !== 65 || pairs.length !== 65 || bad || m.entries.length !== 285) fails.push('merge ' + name);
  }
  const mk = (o) => Object.assign({ cardId: 'x', confidence: 90, tier: 'high', lbDetected: true, lbConfidence: 0.9, shot: 'a' }, o);
  const check = (n, c) => { if (!c) fails.push('merge rule: ' + n); };
  let e = V.mergeBatchDetections([mk({ lb: 2, shot: 'a' }), mk({ lb: null, lbDetected: false, confidence: 99, shot: 'b' })]).entries;
  check('undetected never overwrites', e.length === 1 && e[0].lb === 2 && e[0].confidence === 99);
  e = V.mergeBatchDetections([mk({ lb: 2, shot: 'a' }), mk({ lb: 3, shot: 'b' })]).entries;
  check('conflict -> latest + review', e[0].lb === 3 && e[0].lbConflict && e[0].needsReview);
  e = V.mergeBatchDetections([mk({ lb: 4, isBorrowedHint: true }), mk({ lb: 1, shot: 'b' })]).entries;
  check('borrowed never overrides own', e.length === 1 && e[0].lb === 1 && e[0].checked);
  e = V.mergeBatchDetections([mk({ lb: 4, isBorrowedHint: true })]).entries;
  check('borrowed only -> unticked', e.length === 1 && !e[0].checked);
  e = V.mergeBatchDetections([mk({ lb: 4 }), mk({ lb: 1, confidence: 70 })]).entries;
  check('same id twice in one shot -> kept for review', e.length === 2 && e[0].lb === 4 && e[1].reviewReasons.includes('dup-in-shot'));

  times.sort((a, b) => a - b);
  console.log(`Time          median ${times[times.length >> 1].toFixed(1)} ms, max ${times[times.length - 1].toFixed(1)} ms per 25-card screenshot`);
  console.log(fails.length ? `\nFAILED (${fails.length})\n` + fails.slice(0, 30).join('\n') : '\nALL CHECKS PASSED');
  process.exitCode = fails.length ? 1 : 0;
}
