// StudioDrive AI Studio — Vektör sekmesi (2.14.0; 2.14.58: yalnız görselden vektör, afiş tasarımı Grafik Tasarım sekmesine taşındı)
// Görseli tarayıcıda vektöre çevirir (sunucuya ya da AI PC'ye yük bindirmez): renkli düz alanlar, gri tonlar,
// siyah-beyaz dolgu, yalnız kontur (lazer kesim / plotter) ve fotoğraftan kenar çizimi. Çıktı: SVG, PDF, EPS, DXF.
// Metinden vektör: AI PC'de vektöre uygun (düz renkli / çizgisel / siluet) bir görsel üretilir, sonra aynı çizici çalışır.
(() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const I = (n, z = 16) => (window.AIIcon ? window.AIIcon(n, z) : '');
 const say = m => (typeof window.toast === 'function' ? window.toast(m) : console.log(m));

 const X = {
  mode: 'img', img: null, name: 'vektor', type: 'color', detail: 'mid', colors: 6, thr: -1, invert: false, smooth: true,
  speck: 1, noHoles: false, bg: false, line: '#000000', bridge: false, bridgeW: 0.8, bridgeDir: 'auto', mm: '', view: 'vec', tstyle: 'flat', result: null, busy: false, online: false,
 };
 const TYPES = [
  ['color', 'Renkli', 'Düz renk alanları'], ['gray', 'Gri tonlu', 'Siyah-beyaz tonlar'], ['bw', 'Siyah dolgu', 'Tek renk siluet / çizim'],
  ['outline', 'Kontur', 'Yalnız çizgi · lazer kesim'], ['edge', 'Kenar çizimi', 'Fotoğraftan çizgi'], ['center', 'Tek hat', 'Çizginin ortasından · plotter / gravür'],
 ];
 // Çizim hep yüksek çözünürlükte yapılır (küçük görsel büyütülür): düz çizgiler düz, köşeler keskin kalır.
 // “Sade” çözünürlüğü düşürmez; yalnız küçük parçaları atar ve düğümleri azaltır.
 const DETAIL = { simple: { edge: 1300, blur: 0.6, eps: 1.2, area: 0.0009, maj: 4 }, mid: { edge: 1500, blur: 0.4, eps: 0.9, area: 0.00022, maj: 3 }, fine: { edge: 1800, blur: 0, eps: 0.6, area: 0.00004, maj: 2 } };
 const PRESETS = {
  logo: { label: 'Logo / düz renk', set: { type: 'color', detail: 'mid', colors: 6, smooth: true, speck: 1, bg: false, noHoles: false } },
  poster: { label: 'Afiş / Grafik', set: { type: 'color', detail: 'fine', colors: 8, smooth: true, speck: 0.8, bg: false, noHoles: false } },
  vintage: { label: 'Vintage Afiş', set: { type: 'color', detail: 'mid', colors: 5, smooth: true, speck: 1.2, bg: false, noHoles: false } },
  bauhaus: { label: 'Bauhaus', set: { type: 'color', detail: 'simple', colors: 4, smooth: true, speck: 1.5, bg: false, noHoles: false } },
  center: { label: 'Tek hat (plotter)', set: { type: 'center', detail: 'mid', smooth: true, speck: 1, invert: false, thr: -1, line: '#000000' } },
  line: { label: 'Çizgi çizim', set: { type: 'bw', detail: 'fine', smooth: true, speck: 0.6, noHoles: false, invert: false, thr: -1 } },
  sil: { label: 'Siluet', set: { type: 'bw', detail: 'simple', smooth: true, speck: 2, noHoles: true, invert: false, thr: -1 } },
  laser: { label: 'Lazer kesim', set: { type: 'outline', detail: 'simple', smooth: true, speck: 2, noHoles: false, line: '#ff0000', invert: false, thr: -1 } },
 };
 // Metinden vektör: üretilecek görselin vektöre temiz çevrilebilmesi için tarife eklenen İngilizce stil tarifi.
 const TSTYLES = {
  flat: ['Düz renkli illüstrasyon', 'flat vector illustration, solid flat colors, bold clean shapes, sharp edges, no gradients, no shading, no texture, no text, plain white background, centered subject', 'logo'],
  icon: ['İkon / amblem', 'minimal flat icon, simple geometric shapes, two or three solid colors, thick shapes, no gradients, no shadows, no text, plain white background, centered', 'logo'],
  emblem: ['Arma / Rozet / Damga', 'vintage emblem badge design, circular vector crest, bold linework, symmetrical, clean stamp aesthetic, isolated white background', 'logo'],
  line: ['Çizgisel (siyah kontur)', 'black and white line art, clean bold uniform black outlines, no shading, no gray tones, no fill, coloring book style, no text, pure white background, centered subject', 'line'],
  sil: ['Siluet', 'solid black silhouette on pure white background, one single connected shape, simple bold stencil design, no interior details, no gradients, no text, high contrast, centered subject', 'sil'],
  laser: ['Lazer kesim şablonu', 'simple laser cut stencil design, solid black shapes on pure white background, thick connected shapes, very few large pieces, no thin lines, no small details, no gradients, no text, high contrast, centered subject', 'laser'],
 };

 // ------------------------------------------------------------------ çizici
 function prepare(img, edge, blur) {
  const s = Math.min(4, edge / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(8, Math.round(img.naturalWidth * s)), h = Math.max(8, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  if (blur > 0 && 'filter' in x) x.filter = `blur(${blur}px)`;
  x.drawImage(img, 0, 0, w, h);
  return { w, h, data: x.getImageData(0, 0, w, h).data };
 }
 function otsu(hist, total) {
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 127;
  for (let i = 0; i < 256; i++) {
   wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break;
   sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
   if (v > best) { best = v; thr = i; }
  }
  return thr;
 }
 function grayOf(d, n) { const g = new Uint8Array(n); for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = (d[p] * 299 + d[p + 1] * 587 + d[p + 2] * 114) / 1000; return g; }
 function maskBW(P, thr, invert) {
  const n = P.w * P.h, g = grayOf(P.data, n), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[g[i]]++;
  const t = thr < 0 ? otsu(hist, n) : thr, m = new Uint8Array(n);
  for (let i = 0; i < n; i++) m[i] = (g[i] <= t) !== invert ? 1 : 0;
  return { mask: m, thr: t };
 }
 function maskEdge(P, thr) {
  const { w, h } = P, n = w * h, g = grayOf(P.data, n), mag = new Uint8Array(n), hist = new Uint32Array(256);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
   const i = y * w + x;
   const gx = -g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1] + g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1];
   const gy = -g[i - w - 1] - 2 * g[i - w] - g[i - w + 1] + g[i + w - 1] + 2 * g[i + w] + g[i + w + 1];
   const v = Math.min(255, Math.sqrt(gx * gx + gy * gy) / 3); mag[i] = v; hist[v | 0]++;
  }
  const t = thr < 0 ? Math.max(18, otsu(hist, n) * 0.85) : Math.max(6, 255 - thr), m = new Uint8Array(n);
  for (let i = 0; i < n; i++) m[i] = mag[i] >= t ? 1 : 0;
  // Çizgiyi bir piksel kalınlaştır: ince kenarlar parçalanmasın.
  const o = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; o[i] = m[i] | m[i - 1] | m[i + 1] | m[i - w] | m[i + w]; }
  return { mask: o, thr: t };
 }
 function quantize(P, k, gray, maj) {
  const { w, h, data: d } = P, n = w * h;
  if (gray) for (let p = 0; p < n * 4; p += 4) { const g = (d[p] * 299 + d[p + 1] * 587 + d[p + 2] * 114) / 1000; d[p] = d[p + 1] = d[p + 2] = g; }
  const step = Math.max(1, Math.floor(n / 24000)), S = [];
  for (let i = 0; i < n; i += step) S.push(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const sn = S.length / 3, C = [];
  let mr = 0, mg = 0, mb = 0; for (let i = 0; i < sn; i++) { mr += S[i * 3]; mg += S[i * 3 + 1]; mb += S[i * 3 + 2]; }
  C.push([mr / sn, mg / sn, mb / sn]);
  const dist = new Float64Array(sn).fill(Infinity);
  while (C.length < k) {
   const c = C[C.length - 1]; let bi = 0, bd = -1;
   for (let i = 0; i < sn; i++) { const a = S[i * 3] - c[0], b = S[i * 3 + 1] - c[1], e = S[i * 3 + 2] - c[2], v = a * a + b * b + e * e; if (v < dist[i]) dist[i] = v; if (dist[i] > bd) { bd = dist[i]; bi = i; } }
   if (bd < 40) break;
   C.push([S[bi * 3], S[bi * 3 + 1], S[bi * 3 + 2]]);
  }
  const near = (r, g, b) => { let bi = 0, bd = Infinity; for (let j = 0; j < C.length; j++) { const a = r - C[j][0], q = g - C[j][1], e = b - C[j][2], v = a * a + q * q + e * e; if (v < bd) { bd = v; bi = j; } } return bi; };
  for (let it = 0; it < 10; it++) {
   const acc = C.map(() => [0, 0, 0, 0]);
   for (let i = 0; i < sn; i++) { const j = near(S[i * 3], S[i * 3 + 1], S[i * 3 + 2]), a = acc[j]; a[0] += S[i * 3]; a[1] += S[i * 3 + 1]; a[2] += S[i * 3 + 2]; a[3]++; }
   for (let j = 0; j < C.length; j++) if (acc[j][3]) C[j] = [acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]];
  }
  const idx = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) idx[i] = near(d[p], d[p + 1], d[p + 2]);
  // Saçak renkleri: yalnız kenar yumuşatmasından doğan (ince şerit hâlindeki) ara renkler paletten atılır, pikselleri
  // en yakın gerçek renge verilir — yoksa her biçimin çevresinde ince, ayrı renkli halkalar oluşur.
  {
   const tot = new Uint32Array(C.length), core = new Uint32Array(C.length);
   for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, c = idx[i]; tot[c]++; if (idx[i - 1] === c && idx[i + 1] === c && idx[i - w] === c && idx[i + w] === c && idx[i - w - 1] === c && idx[i + w + 1] === c) core[c]++; }
   const thin = C.map((_, j) => tot[j] > 0 && core[j] < tot[j] * 0.3);
   if (thin.some(Boolean) && thin.filter(v => !v).length >= 2) {
    const map = C.map((c, j) => { if (!thin[j]) return j; let bi = j, bd = Infinity; for (let q = 0; q < C.length; q++) { if (thin[q] || !tot[q]) continue; const v = (c[0] - C[q][0]) ** 2 + (c[1] - C[q][1]) ** 2 + (c[2] - C[q][2]) ** 2; if (v < bd) { bd = v; bi = q; } } return bi; });
    for (let i = 0; i < n; i++) idx[i] = map[idx[i]];
   }
  }
  // Kenar temizliği: iki rengin sınırındaki yumuşatma pikselleri üçüncü bir renge (çoğu kez paletteki koyu tona)
  // düşer ve her biçimin çevresinde ince ikinci bir çizgi, şerit ve kıymıklar oluşturur. Her bölge 'maj' piksel
  // aşındırılır (ince şeritler tümüyle yok olur), sonra kalan çekirdekler boşalan yere eşit hızda geri büyütülür:
  // sınır iki komşu rengin tam ortasına oturur, araya başka renk girmez.
  if (maj > 0) {
   let core = new Uint8Array(n).fill(1);
   for (let pass = 0; pass < maj; pass++) {
    const nx = new Uint8Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
     const i = y * w + x, c = idx[i];
     if (core[i] && core[i - 1] && core[i + 1] && core[i - w] && core[i + w] && idx[i - 1] === c && idx[i + 1] === c && idx[i - w] === c && idx[i + w] === c) nx[i] = 1;
    }
    // Görselin kenar çizgisi aşınmasın: kenar pikseli, içteki komşusu çekirdekse çekirdek sayılır.
    for (let x = 0; x < w; x++) { if (nx[w + x] && idx[x] === idx[w + x]) nx[x] = 1; if (nx[(h - 2) * w + x] && idx[(h - 1) * w + x] === idx[(h - 2) * w + x]) nx[(h - 1) * w + x] = 1; }
    for (let y = 0; y < h; y++) { if (nx[y * w + 1] && idx[y * w] === idx[y * w + 1]) nx[y * w] = 1; if (nx[y * w + w - 2] && idx[y * w + w - 1] === idx[y * w + w - 2]) nx[y * w + w - 1] = 1; }
    core = nx;
   }
   const q = new Int32Array(n); let qt = 0, qh = 0;
   for (let i = 0; i < n; i++) if (core[i]) q[qt++] = i;
   if (qt > 0 && qt < n) {
    while (qh < qt) {
     const i = q[qh++], x = i % w, c = idx[i];
     if (x > 0 && !core[i - 1]) { core[i - 1] = 1; idx[i - 1] = c; q[qt++] = i - 1; }
     if (x < w - 1 && !core[i + 1]) { core[i + 1] = 1; idx[i + 1] = c; q[qt++] = i + 1; }
     if (i >= w && !core[i - w]) { core[i - w] = 1; idx[i - w] = c; q[qt++] = i - w; }
     if (i < n - w && !core[i + w]) { core[i + w] = 1; idx[i + w] = c; q[qt++] = i + w; }
    }
   }
  }
  const total = new Uint32Array(C.length), border = new Uint32Array(C.length);
  for (let i = 0; i < n; i++) total[idx[i]]++;
  for (let x = 0; x < w; x++) { border[idx[x]]++; border[idx[(h - 1) * w + x]]++; }
  for (let y = 0; y < h; y++) { border[idx[y * w]]++; border[idx[y * w + w - 1]]++; }
  let bg = 0; for (let j = 1; j < C.length; j++) if (border[j] > border[bg]) bg = j;
  const order = C.map((_, j) => j).filter(j => total[j] > 0 && j !== bg).sort((a, b) => total[b] - total[a]);
  order.unshift(bg);
  const rank = new Uint8Array(C.length).fill(255); order.forEach((j, r) => { rank[j] = r; });
  return { idx, rank, colors: order.map(j => C[j].map(v => Math.max(0, Math.min(255, Math.round(v))))) };
 }
 // Stencil köprüsü: çizimin içinde kapalı kalan boş adalar (b, o, A harflerinin içi, halkanın ortası) kesimde düşer.
 // Her ada, çizimin içinden geçen en kısa yoldan dışarıdaki boşluğa ince bir köprüyle bağlanır.
 const DIRS = { auto: [[0, 1], [-1, 0], [1, 0], [0, -1]], down: [[0, 1]], left: [[-1, 0]], right: [[1, 0]], up: [[0, -1]] };
 function bridges(mask, w, h, bw, minIsl, dir) {
  const n = w * h, r = Math.max(1, Math.round(bw / 2));
  for (let round = 0; round < 4; round++) {
   const lab = new Int32Array(n), st = new Int32Array(n); let cur = 0; const outside = [false], size = [0];
   for (let s0 = 0; s0 < n; s0++) {
    if (mask[s0] || lab[s0]) continue;
    cur++; let sp = 0, out = false, cnt = 0; st[sp++] = s0; lab[s0] = cur;
    while (sp) {
     const i = st[--sp], x = i % w, y = (i - x) / w; cnt++;
     if (x === 0 || y === 0 || x === w - 1 || y === h - 1) out = true;
     if (x > 0 && !mask[i - 1] && !lab[i - 1]) { lab[i - 1] = cur; st[sp++] = i - 1; }
     if (x < w - 1 && !mask[i + 1] && !lab[i + 1]) { lab[i + 1] = cur; st[sp++] = i + 1; }
     if (y > 0 && !mask[i - w] && !lab[i - w]) { lab[i - w] = cur; st[sp++] = i - w; }
     if (y < h - 1 && !mask[i + w] && !lab[i + w]) { lab[i + w] = cur; st[sp++] = i + w; }
    }
    outside.push(out); size.push(cnt);
   }
   const isl = []; for (let c = 1; c <= cur; c++) if (!outside[c] && size[c] >= minIsl) isl.push(c);
   if (!isl.length) break;
   const par = new Int32Array(n), seen = new Int32Array(n); let stamp = 0;
   for (const c of isl.slice(0, 300)) {
    stamp++; let q = [], hit = -1, sx = 0, sy = 0;
    for (let i = 0; i < n; i++) if (lab[i] === c) { seen[i] = stamp; par[i] = -1; q.push(i); sx += i % w; sy += (i / w) | 0; }
    // Köprü adanın merkezinden geçer: merkezden dört yöne bakılır, çizimi en kısa yoldan aşan düz hat seçilir.
    const mx = Math.round(sx / q.length), my = Math.round(sy / q.length); let best = null;
    for (const [dx, dy] of (DIRS[dir] || DIRS.auto)) {
     let x = mx, y = my, inIsl = lab[my * w + mx] === c, a = -1, len = 0, ok = false;
     for (;;) {
      x += dx; y += dy; if (x < 0 || y < 0 || x >= w || y >= h) break;
      const i = y * w + x;
      if (lab[i] === c) { if (a >= 0) break; inIsl = true; continue; }
      if (!inIsl) continue;
      if (mask[i]) { if (a < 0) a = i; len++; continue; }
      if (a >= 0) ok = true; break;
     }
     if (ok && (!best || len < best.len)) best = { a, len, dx, dy };
    }
    if (best) {
     let x = best.a % w, y = (best.a - x) / w;
     for (let k = -r; k < best.len + r; k++) { const X1 = x + best.dx * k, Y1 = y + best.dy * k; for (let t = -r; t <= r; t++) { const X2 = X1 + best.dy * t, Y2 = Y1 + best.dx * t; if (X2 >= 0 && Y2 >= 0 && X2 < w && Y2 < h) mask[Y2 * w + X2] = 0; } }
     continue;
    }
    for (let qi = 0; qi < q.length && hit < 0; qi++) {
     const i = q[qi], x = i % w, y = (i - x) / w;
     for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
      if (j < 0 || seen[j] === stamp) continue;
      seen[j] = stamp; par[j] = i;
      if (!mask[j] && lab[j] !== c) { hit = j; break; }
      if (mask[j]) q.push(j);
     }
    }
    const path = []; for (let i = hit; i >= 0; i = par[i]) path.push(i);
    for (const i of path) {
     const x = i % w, y = (i - x) / w;
     for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X2 = x + dx, Y2 = y + dy; if (dx * dx + dy * dy <= r * r && X2 >= 0 && Y2 >= 0 && X2 < w && Y2 < h) mask[Y2 * w + X2] = 0; }
    }
   }
  }
 }
 // Maskenin sınırlarını piksel kenarları boyunca izler; iç bölge hep sağda kalır (dış hat saat yönünde, delikler ters).
 function loops(mask, w, h) {
  const W = w + 1, E = new Uint8Array(W * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
   const i = y * w + x; if (!mask[i]) continue;
   if (y === 0 || !mask[i - w]) E[y * W + x] |= 1;
   if (x === w - 1 || !mask[i + 1]) E[y * W + x + 1] |= 2;
   if (y === h - 1 || !mask[i + w]) E[(y + 1) * W + x + 1] |= 4;
   if (x === 0 || !mask[i - 1]) E[(y + 1) * W + x] |= 8;
  }
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], out = [];
  for (let v = 0; v < E.length; v++) {
   while (E[v]) {
    let dir = E[v] & 1 ? 0 : E[v] & 2 ? 1 : E[v] & 4 ? 2 : 3, cur = v; const pts = [];
    for (;;) {
     E[cur] &= ~(1 << dir);
     const cx = cur % W, cy = (cur - cx) / W;
     pts.push(cx + DX[dir] / 2, cy + DY[dir] / 2);
     cur = (cy + DY[dir]) * W + cx + DX[dir];
     if (cur === v) break;
     const e = E[cur], r = (dir + 1) & 3, l = (dir + 3) & 3;
     if (e & (1 << r)) dir = r; else if (e & (1 << dir)) { /* düz */ } else if (e & (1 << l)) dir = l; else break;
    }
    if (pts.length >= 8) out.push(pts);
   }
  }
  return out;
 }
 const area = p => { let a = 0; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; };
 function rdpOpen(p, a, b, eps, keep) {
  const st = [[a, b]];
  while (st.length) {
   const [s, e] = st.pop(); if (e - s < 2) continue;
   const x1 = p[s * 2], y1 = p[s * 2 + 1], dx = p[e * 2] - x1, dy = p[e * 2 + 1] - y1, len = Math.hypot(dx, dy) || 1e-9;
   let bi = -1, bd = eps;
   for (let i = s + 1; i < e; i++) { const dd = Math.abs((p[i * 2] - x1) * dy - (p[i * 2 + 1] - y1) * dx) / len; if (dd > bd) { bd = dd; bi = i; } }
   if (bi >= 0) { keep[bi] = 1; st.push([s, bi], [bi, e]); }
  }
 }
 function simplify(p, eps) {
  const n = p.length / 2; if (n < 5) return p;
  let far = 0, fd = -1; for (let i = 1; i < n; i++) { const v = (p[i * 2] - p[0]) ** 2 + (p[i * 2 + 1] - p[1]) ** 2; if (v > fd) { fd = v; far = i; } }
  const q = p.concat([p[0], p[1]]), keep = new Uint8Array(n + 1); keep[0] = keep[far] = keep[n] = 1;
  rdpOpen(q, 0, far, eps, keep); rdpOpen(q, far, n, eps, keep);
  const o = [], ids = []; for (let i = 0; i < n; i++) if (keep[i]) { o.push(q[i * 2], q[i * 2 + 1]); ids.push(i); }
  o.corner = refine(p, o, ids, eps);
  return o;
 }
 // Geometrik düzeltme: iki köşe arasındaki piksel noktaları gerçekten düz bir çizgi oluşturuyorsa o kenara en küçük
 // kareler doğrusu oturtulur; iki düz kenarın buluştuğu köşe, doğruların kesişimine taşınır. Böylece kare, üçgen ve
 // harf kenarları tam düz, köşeler keskin çıkar (piksel basamağı ve kenar yumuşatması köşeyi yuvarlar/eğer).
 function refine(p, o, ids, eps) {
  const N = p.length / 2, n = ids.length, fits = new Array(n), corner = new Uint8Array(n);
  for (let j = 0; j < n; j++) {
   const s0 = ids[j], e0 = ids[(j + 1) % n], m = ((e0 - s0 + N) % N) + 1;
   if (m < 7) continue;
   const t = Math.max(1, Math.floor(m * 0.15)); let cx = 0, cy = 0, c = 0;
   for (let k = t; k < m - t; k++) { const i = (s0 + k) % N; cx += p[i * 2]; cy += p[i * 2 + 1]; c++; }
   cx /= c; cy /= c; let sxx = 0, syy = 0, sxy = 0;
   for (let k = t; k < m - t; k++) { const i = (s0 + k) % N, dx = p[i * 2] - cx, dy = p[i * 2 + 1] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
   const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dx = Math.cos(th), dy = Math.sin(th);
   let r = 0; for (let k = t; k < m - t; k++) { const i = (s0 + k) % N, d = (p[i * 2] - cx) * dy - (p[i * 2 + 1] - cy) * dx; r += d * d; }
   if (Math.sqrt(r / c) < 0.55) fits[j] = [cx, cy, dx, dy];
  }
  for (let j = 0; j < n; j++) {
   const A = fits[(j + n - 1) % n], B = fits[j]; if (!A || !B) continue;
   const den = A[2] * B[3] - A[3] * B[2]; if (Math.abs(den) < 0.2) continue;       // ~12°'den küçük açı: köşe değil
   const u = ((B[0] - A[0]) * B[3] - (B[1] - A[1]) * B[2]) / den, x = A[0] + A[2] * u, y = A[1] + A[3] * u;
   if (Math.hypot(x - o[j * 2], y - o[j * 2 + 1]) > 5) continue;
   // Eğriyi yaklaşık çizen kısa kirişler de “düz” görünür; onlarda kiriş boyu × dönüş açısı ≈ 8·eps olur.
   // Gerçek köşede bu çarpım çok daha büyüktür — yalnız onlar köşe sayılır, eğriler yuvarlak kalır.
   const a = (j + n - 1) % n, b = (j + 1) % n, la = Math.hypot(o[j * 2] - o[a * 2], o[j * 2 + 1] - o[a * 2 + 1]), lb = Math.hypot(o[b * 2] - o[j * 2], o[b * 2 + 1] - o[j * 2 + 1]);
   if (Math.min(la, lb) * Math.asin(Math.min(1, Math.abs(den))) < 22 * eps) continue;
   o[j * 2] = x; o[j * 2 + 1] = y; corner[j] = 1;
  }
  // Düz kenarın iki ucu da köşe değilse (ör. düz kenar eğriye bağlanıyor) uçları doğrunun üzerine çek.
  for (let j = 0; j < n; j++) {
   const F = fits[j]; if (!F) continue;
   if (!corner[j] && !corner[(j + 1) % n]) continue;
   for (const v of [j, (j + 1) % n]) { if (corner[v]) continue; const d = (o[v * 2] - F[0]) * F[2] + (o[v * 2 + 1] - F[1]) * F[3]; o[v * 2] = F[0] + F[2] * d; o[v * 2 + 1] = F[1] + F[3] * d; }
  }
  return corner;
 }
 // Çokgeni komutlara çevirir. smooth: keskin köşeler korunur, diğer köşeler ikinci derece eğriyle yuvarlanır; uzun düz
 // kenarlar düz kalır (yuvarlama yarıçapı sınırlı) — geometrik biçimler bozulmaz, organik hatlar pürüzsüz olur.
 function toPath(p, k, smooth, rad) {
  const n = p.length / 2, f = v => Math.round(v * k * 100) / 100, c = [];
  if (!smooth || n < 4) { for (let i = 0; i < n; i++) c.push(i ? 'L' : 'M', f(p[i * 2]), f(p[i * 2 + 1])); c.push('Z'); return c; }
  const seg = [];
  for (let i = 0; i < n; i++) {
   const a = (i + n - 1) % n, b = (i + 1) % n, px = p[i * 2], py = p[i * 2 + 1];
   const ux = px - p[a * 2], uy = py - p[a * 2 + 1], vx = p[b * 2] - px, vy = p[b * 2 + 1] - py, lu = Math.hypot(ux, uy) || 1e-9, lv = Math.hypot(vx, vy) || 1e-9;
   const cos = (ux * vx + uy * vy) / (lu * lv);
   if (cos < 0.5 || (p.corner && p.corner[i])) { seg.push(null, [px, py]); continue; }           // 60°'den keskin dönüş: köşe
   const ta = Math.min(0.5, rad / lu), tb = Math.min(0.5, rad / lv);
   seg.push([px - ux * ta, py - uy * ta], [px, py], [px + vx * tb, py + vy * tb]);
   seg.push('q');
  }
  let first = true;
  for (let i = 0; i < seg.length;) {
   if (seg[i] === null) { const P = seg[i + 1]; c.push(first ? 'M' : 'L', f(P[0]), f(P[1])); first = false; i += 2; }
   else { const A = seg[i], P = seg[i + 1], B = seg[i + 2]; c.push(first ? 'M' : 'L', f(A[0]), f(A[1]), 'Q', f(P[0]), f(P[1]), f(B[0]), f(B[1])); first = false; i += 4; }
  }
  c.push('Z'); return c;
 }
 // Tek hat (merkez çizgi): Zhang–Suen inceltme ile çizgiler 1 piksel iskelete indirilir, iskelet uç/kavşak
 // noktaları arasında açık yollar olarak izlenir. Kalem çizici, gravür ve tek geçişli lazer için.
 function thin(m, w, h) {
  let list = []; for (let i = 0; i < m.length; i++) if (m[i]) { const x = i % w, y = (i / w) | 0; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) m[i] = 0; else list.push(i); }
  const N = i => [m[i - w], m[i - w + 1], m[i + 1], m[i + w + 1], m[i + w], m[i + w - 1], m[i - 1], m[i - w - 1]];
  for (let it = 0; it < 400; it++) {
   let changed = false;
   for (let ph = 0; ph < 2; ph++) {
    const del = [];
    for (const i of list) {
     if (!m[i]) continue; const p = N(i); let b = 0, a = 0;
     for (let k = 0; k < 8; k++) { b += p[k]; if (!p[k] && p[(k + 1) & 7]) a++; }
     if (b < 2 || b > 6 || a !== 1) continue;
     if (ph === 0 ? (p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) : (p[0] * p[2] * p[6] || p[0] * p[4] * p[6])) continue;
     del.push(i);
    }
    if (del.length) { changed = true; for (const i of del) m[i] = 0; }
   }
   list = list.filter(i => m[i]);
   if (!changed) break;
  }
  return list;
 }
 function centerlines(mask, P, o, k) {
  const w = P.w, h = P.h, D = DETAIL[o.detail], m = mask.slice(), px = thin(m, w, h);
  const off = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  // 4-komşu varken çapraz komşu sayılmaz (basamaklarda sahte kavşak oluşmasın).
  const nb = i => { const r = []; for (let d = 0; d < 8; d++) { const j = i + off[d]; if (!m[j]) continue; if (d & 1) { if (m[i + off[(d + 7) & 7]] || m[i + off[(d + 1) & 7]]) continue; } r.push(j); } return r; };
  const deg = new Map(); for (const i of px) deg.set(i, nb(i).length);
  const used = new Uint8Array(m.length), edges = new Set(), polys = [];
  const walkFrom = (a, b) => {
   const pts = [a, b]; let prev = a, cur = b;
   while (deg.get(cur) === 2 && !used[cur]) { used[cur] = 1; const n2 = nb(cur), nx = n2[0] === prev ? n2[1] : n2[0]; if (nx === undefined) break; prev = cur; cur = nx; pts.push(cur); if (pts.length > 200000) break; }
   return pts;
  };
  for (const i of px) {
   if (deg.get(i) === 2) continue;
   for (const j of nb(i)) {
    if (deg.get(j) === 2) { if (used[j]) continue; polys.push(walkFrom(i, j)); }
    else { const key = Math.min(i, j) + ':' + Math.max(i, j); if (edges.has(key)) continue; edges.add(key); polys.push([i, j]); }
   }
  }
  for (const i of px) if (deg.get(i) === 2 && !used[i]) { used[i] = 1; const n2 = nb(i); const pts = walkFrom(i, n2[0]); pts.closed = true; polys.push(pts); }
  const minLen = Math.max(3, Math.sqrt(D.area * w * h) * o.speck * 1.5), f = v => Math.round(v * k * 100) / 100, res = []; let nodes = 0;
  for (const pl of polys) {
   if (pl.length < minLen && !pl.closed) { const a = deg.get(pl[0]), b = deg.get(pl[pl.length - 1]); if (a === 1 || b === 1 || pl.length < 3) continue; }   // kısa kıl / toz
   const q = []; for (const i of pl) q.push(i % w + 0.5, ((i / w) | 0) + 0.5);
   const n = q.length / 2, keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
   if (pl.closed && n > 8) { let far = 1, fd = -1; for (let i = 1; i < n - 1; i++) { const v = (q[i * 2] - q[0]) ** 2 + (q[i * 2 + 1] - q[1]) ** 2; if (v > fd) { fd = v; far = i; } } keep[far] = 1; rdpOpen(q, 0, far, D.eps * 0.9, keep); rdpOpen(q, far, n - 1, D.eps * 0.9, keep); }
   else rdpOpen(q, 0, n - 1, D.eps * 0.9, keep);
   const s = []; for (let i = 0; i < n; i++) if (keep[i]) s.push([q[i * 2], q[i * 2 + 1]]);
   if (s.length < 2) continue;
   const c = ['M', f(s[0][0]), f(s[0][1])];
   if (!o.smooth || s.length < 3) for (let i = 1; i < s.length; i++) c.push('L', f(s[i][0]), f(s[i][1]));
   else {
    // Orta noktalardan geçen ikinci derece eğriler: köşeler yumuşar, uçlar yerinde kalır.
    for (let i = 1; i < s.length - 1; i++) { const A = s[i], B = s[i + 1], last = i === s.length - 2; c.push('Q', f(A[0]), f(A[1]), f(last ? B[0] : (A[0] + B[0]) / 2), f(last ? B[1] : (A[1] + B[1]) / 2)); }
   }
   if (pl.closed) c.push('Z');
   nodes += s.length; res.push(c);
  }
  return { paths: res, nodes };
 }
 function traceMask(mask, P, o, k) {
  const D = DETAIL[o.detail], minA = Math.max(4, D.area * P.w * P.h * o.speck), res = [];
  let nodes = 0;
  for (const lp of loops(mask, P.w, P.h)) {
   const a = area(lp);
   // İç boşluklar (harf içleri, halkalar) biçimin anlamını taşır: toz sayılmaları için çok daha küçük olmaları gerekir.
   if (a < 0 ? -a < Math.max(4, minA / 8) : a < minA) continue;
   if (o.noHoles && a < 0) continue;
   const s = simplify(lp, D.eps); if (s.length < 6) continue;
   nodes += s.length / 2; res.push(toPath(s, k, o.smooth, D.eps * 7));
  }
  return { paths: res, nodes };
 }
 function trace(img, o) {
  const D = DETAIL[o.detail], P = prepare(img, o.type === 'center' ? Math.min(D.edge, 1100) : D.edge, o.type === 'edge' ? Math.max(1.2, D.blur) : D.blur);
  const ow = img.naturalWidth, oh = img.naturalHeight, k = ow / P.w, layers = [];
  let nodes = 0, pieces = 0, thr = null;
  if (o.type === 'color' || o.type === 'gray') {
   const Q = quantize(P, Math.max(2, Math.min(16, o.colors)), o.type === 'gray', D.maj), n = P.w * P.h, m = new Uint8Array(n);
   const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
   if (o.bg) layers.push({ fill: hex(Q.colors[0]), paths: [['M', 0, 0, 'L', ow, 0, 'L', ow, oh, 'L', 0, oh, 'Z']] });
   else {
    // Saydam arka plan: yalnız görselin kenarına bağlı arka plan saydam olur. Biçimin içinde kalan aynı renkli
    // bölgeler (dişler, göz akı, yazı içleri) silinmez; en altta arka plan renginde tek bir taban katmanı olarak çizilir.
    const w = P.w, h = P.h, out = new Uint8Array(n), st = new Int32Array(n); let sp = 0;
    const push = i => { if (!out[i] && Q.rank[Q.idx[i]] === 0) { out[i] = 1; st[sp++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (sp) { const i = st[--sp], x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < n - w) push(i + w); }
    let inner = 0; for (let i = 0; i < n; i++) { m[i] = out[i] ? 0 : 1; if (!out[i] && Q.rank[Q.idx[i]] === 0) inner++; }
    if (inner > 0) { const t = traceMask(m, P, { ...o, noHoles: false }, k); if (t.paths.length) { layers.push({ fill: hex(Q.colors[0]), paths: t.paths }); nodes += t.nodes; pieces += t.paths.length; } }
   }
   for (let r = 1; r < Q.colors.length; r++) {
    for (let i = 0; i < n; i++) m[i] = Q.rank[Q.idx[i]] >= r && Q.rank[Q.idx[i]] !== 255 ? 1 : 0;
    const t = traceMask(m, P, { ...o, noHoles: false }, k);
    if (t.paths.length) { layers.push({ fill: hex(Q.colors[r]), paths: t.paths }); nodes += t.nodes; pieces += t.paths.length; }
   }
  } else {
   const M = o.type === 'edge' ? maskEdge(P, o.thr) : maskBW(P, o.thr, o.invert); thr = M.thr;
   if (o.bridge && o.type !== 'edge' && o.type !== 'center') bridges(M.mask, P.w, P.h, Math.max(2, o.bridgeW / 100 * Math.max(P.w, P.h)), Math.max(4, D.area * P.w * P.h * o.speck / 8), o.bridgeDir);
   const t = o.type === 'center' ? centerlines(M.mask, P, o, k) : traceMask(M.mask, P, o, k); nodes = t.nodes; pieces = t.paths.length;
   layers.push(o.type === 'center' ? { stroke: o.line, open: true, paths: t.paths } : o.type === 'outline' ? { stroke: o.line, paths: t.paths } : { fill: o.line, paths: t.paths });
  }
  return { w: ow, h: oh, layers, nodes, pieces, thr };
 }

 // ------------------------------------------------------------------ dışa aktarım
 const dOf = paths => paths.map(c => c.map(v => v).join(' ')).join(' ');
 const mmW = R => { const v = parseFloat(String(R && R.mm != null ? R.mm : X.mm).replace(',', '.')); return v > 0 ? v : 0; };
 function toSVG(R, preview) {
  const mm = mmW(R), sw = mm ? (0.1 * R.w / mm) : Math.max(R.w, R.h) / 900;
  const size = mm && !preview ? ` width="${+mm.toFixed(2)}mm" height="${+(mm * R.h / R.w).toFixed(2)}mm"` : preview ? '' : ` width="${R.w}" height="${R.h}"`;
  const body = R.layers.map(L => L.stroke
   ? `<path d="${dOf(L.paths)}" fill="none" stroke="${L.stroke}" stroke-width="${+(sw * (L.open && preview ? 2.2 : 1)).toFixed(3)}" stroke-linejoin="round" stroke-linecap="round"/>`
   : `<path d="${dOf(L.paths)}" fill="${L.fill}" fill-rule="evenodd"/>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg"${size} viewBox="0 0 ${R.w} ${R.h}">\n${body}\n</svg>`;
 }
 const rgb = h => [1, 3, 5].map(i => +(parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3));
 const n3 = v => +v.toFixed(2);
 // Yol komutlarını üçüncü derece eğrilere çevirerek gezer (PDF ve PostScript yalnız kübik eğri tanır).
 function walk(c, M, L, C, Z) {
  let x = 0, y = 0;
  for (let i = 0; i < c.length;) {
   const t = c[i];
   if (t === 'M') { x = c[i + 1]; y = c[i + 2]; M(x, y); i += 3; }
   else if (t === 'L') { x = c[i + 1]; y = c[i + 2]; L(x, y); i += 3; }
   else if (t === 'Q') { const qx = c[i + 1], qy = c[i + 2], ex = c[i + 3], ey = c[i + 4]; C(x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), ex + 2 / 3 * (qx - ex), ey + 2 / 3 * (qy - ey), ex, ey); x = ex; y = ey; i += 5; }
   else if (t === 'C') { C(c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6]); x = c[i + 5]; y = c[i + 6]; i += 7; }
   else { Z(); i++; }
  }
 }
 const ptScale = R => { const mm = mmW(R); return mm ? mm * 72 / 25.4 / R.w : 0.75; };
 function toPDF(R) {
  const s = ptScale(R), W = n3(R.w * s), H = n3(R.h * s), o = [`${n3(s)} 0 0 ${n3(-s)} 0 ${H} cm`, '1 j'];
  for (const L of R.layers) {
   const col = rgb(L.stroke || L.fill).join(' ');
   o.push(L.stroke ? `${col} RG ${n3(0.25 / s)} w` : `${col} rg`);
   for (const c of L.paths) walk(c, (x, y) => o.push(`${x} ${y} m`), (x, y) => o.push(`${x} ${y} l`), (a, b, e, f, x, y) => o.push(`${n3(a)} ${n3(b)} ${n3(e)} ${n3(f)} ${x} ${y} c`), () => o.push('h'));
   o.push(L.stroke ? 'S' : 'f*');
  }
  const stream = o.join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << >> >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let pdf = '%PDF-1.4\n'; const off = [];
  objs.forEach((b, i) => { off.push(pdf.length); pdf += `${i + 1} 0 obj\n${b}\nendobj\n`; });
  const xr = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF\n`;
  return pdf;
 }
 function toEPS(R) {
  const s = ptScale(R), W = R.w * s, H = R.h * s;
  const o = ['%!PS-Adobe-3.0 EPSF-3.0', '%%Creator: StudioDrive AI Studio', `%%BoundingBox: 0 0 ${Math.ceil(W)} ${Math.ceil(H)}`, `%%HiResBoundingBox: 0 0 ${n3(W)} ${n3(H)}`, '%%LanguageLevel: 2', '%%EndComments', 'gsave', `0 ${n3(H)} translate ${n3(s)} ${n3(-s)} scale`, '1 setlinejoin'];
  for (const L of R.layers) {
   o.push('newpath');
   for (const c of L.paths) walk(c, (x, y) => o.push(`${x} ${y} moveto`), (x, y) => o.push(`${x} ${y} lineto`), (a, b, e, f, x, y) => o.push(`${n3(a)} ${n3(b)} ${n3(e)} ${n3(f)} ${x} ${y} curveto`), () => o.push('closepath'));
   o.push(rgb(L.stroke || L.fill).join(' ') + ' setrgbcolor', L.stroke ? `${n3(0.25 / s)} setlinewidth stroke` : 'eofill');
  }
  o.push('grestore', 'showpage', '%%EOF');
  return o.join('\n') + '\n';
 }
 // DXF (R12, milimetre): eğriler kısa doğru parçalarına açılır; lazer / CNC yazılımlarının tamamı okur.
 function toDXF(R) {
  const mm = mmW(R), s = mm ? mm / R.w : 25.4 / 96, o = ['0', 'SECTION', '2', 'ENTITIES'];
  R.layers.forEach((L, li) => {
   const layer = R.layers.length > 1 ? 'RENK_' + (li + 1) : 'KESIM';
   for (const c of L.paths) {
    const pts = []; let px = 0, py = 0;
    walk(c, (x, y) => { pts.push([x, y]); px = x; py = y; }, (x, y) => { pts.push([x, y]); px = x; py = y; }, (a, b, e, f, x, y) => {
     for (let t = 1; t <= 6; t++) { const u = t / 6, v = 1 - u; pts.push([v * v * v * px + 3 * v * v * u * a + 3 * v * u * u * e + u * u * u * x, v * v * v * py + 3 * v * v * u * b + 3 * v * u * u * f + u * u * u * y]); }
     px = x; py = y;
    }, () => {});
    o.push('0', 'POLYLINE', '8', layer, '66', '1', '70', L.open && c[c.length - 1] !== 'Z' ? '0' : '1');
    for (const [x, y] of pts) o.push('0', 'VERTEX', '8', layer, '10', (x * s).toFixed(3), '20', ((R.h - y) * s).toFixed(3));
    o.push('0', 'SEQEND');
   }
  });
  o.push('0', 'ENDSEC', '0', 'EOF');
  return o.join('\r\n') + '\r\n';
 }
 function save(text, ext, mime) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type: mime }));
  a.href = u; a.download = (X.name || 'vektor').replace(/\.[a-z0-9]+$/i, '').replace(/[^\wığüşöçİĞÜŞÖÇ -]+/g, '_').slice(0, 60) + '.' + ext;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
 }

 // ------------------------------------------------------------------ arayüz
 const seg = (id, items, cur) => `<div class="ams-seg" id="${id}">${items.map(([k, l, d]) => `<button type="button" data-k="${k}" class="${k === cur ? 'active' : ''}"${d ? ` title="${esc(d)}"` : ''}>${esc(l)}${d ? `<small>${esc(d)}</small>` : ''}</button>`).join('')}</div>`;
 function mount(panel) {
  const st = document.createElement('style');
  st.textContent = `#avPrev{position:relative;border:1px solid var(--k-line);border-radius:14px;overflow:hidden;min-height:340px;display:flex;align-items:center;justify-content:center;background:#fff;background-image:linear-gradient(45deg,#e9e9ee 25%,transparent 25%,transparent 75%,#e9e9ee 75%),linear-gradient(45deg,#e9e9ee 25%,transparent 25%,transparent 75%,#e9e9ee 75%);background-size:22px 22px;background-position:0 0,11px 11px}
#avPrev svg,#avPrev img{display:block;max-width:100%;max-height:72vh;width:auto;height:auto}
#avPrev svg path[fill=none]{vector-effect:non-scaling-stroke;stroke-width:1.4px}
#avPrev.busy::after{content:'Çiziliyor…';position:absolute;right:10px;top:10px;background:rgba(0,0,0,.72);color:#fff;font-size:11.5px;padding:4px 9px;border-radius:7px}
#avBar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
#avStats{font-size:12px;color:var(--k-mut);margin-right:auto;line-height:1.5}
#avStats b{color:var(--k-txt);font-weight:600}
.av-row{display:flex;gap:8px;align-items:center}.av-row input[type=range]{flex:1;min-width:0}.av-row b{font-size:11.5px;color:var(--k-txt);min-width:44px;text-align:right;font-weight:600}
.av-chk{display:flex;gap:8px;align-items:center;font-size:12.5px;color:var(--k-txt);cursor:pointer;margin-top:9px}
#avTypes{display:grid;grid-template-columns:repeat(2,1fr)}#avTypes button:last-child{grid-column:1/-1}
#avPresets{display:flex;flex-wrap:wrap;gap:6px}`;
  document.head.append(st);
  panel.innerHTML = `<div class="ams" id="amsVec">
  <div class="ams-head"><div class="ams-h"><div class="ams-h-ic">${I('pen', 19)}</div><div><h3>Vektör Stüdyosu</h3><p>Görseli otomatik olarak ölçeklenebilir vektöre çevirin: renkli düz alanlar, çizgisel, siluet ya da lazer kesim için kontur. İsterseniz tarif yazıp önce görsel ürettirebilirsiniz. SVG, PDF, EPS ve DXF olarak indirilir. Çevirme tarayıcınızda yapılır — sıra beklemez. Afiş / yazılı tasarım için <b>Grafik Tasarım</b> sekmesini kullanın.</p></div></div></div>
  <div class="ams-grid">
   <div class="ams-side"><div class="ams-side-scroll">
    <div class="ams-card" id="avImgCard"><h4>Görsel</h4><div class="ams-slot" id="avSlot" style="aspect-ratio:auto;min-height:120px"><input type="file" accept="image/*" hidden><div class="ams-slot-empty"><b>${I('imagePlus', 20)}</b><span>Görsel ekle</span><small>PNG · JPG · WebP — tıkla, sürükle ya da yapıştır</small></div></div></div>
    <div class="ams-card" id="avTxtCard"><h4>Tariften görsel üret <small>isteğe bağlı</small></h4>
     <textarea class="ams-ta" id="avPrompt" maxlength="1500" placeholder="Örn: kanatlarını açmış bir kartal, bir kahve fincanı logosu, çınar yaprağı…"></textarea>
     <span class="ams-lbl">Çizim türü</span><select class="ams-sel" id="avTStyle" style="width:100%">${Object.entries(TSTYLES).map(([k, v]) => `<option value="${k}">${esc(v[0])}</option>`).join('')}</select>
     <button type="button" class="ams-go" id="avGen" style="margin-top:12px"><span>Üret ve vektöre çevir</span>${I('sparkles', 17)}<small id="avGenSub"></small></button>
     <div id="avQueue" style="display:grid;gap:8px;margin-top:10px"></div>
    </div>
    <div class="ams-card"><h4>Hazır ayar</h4><div id="avPresets">${Object.entries(PRESETS).map(([k, p]) => `<button type="button" class="ams-chip" data-p="${k}">${esc(p.label)}</button>`).join('')}</div></div>
    <div class="ams-card"><h4>Vektör türü</h4>${seg('avTypes', TYPES, X.type)}
     <span class="ams-lbl">Ayrıntı</span>${seg('avDetail', [['simple', 'Sade', 'Az parça'], ['mid', 'Orta', ''], ['fine', 'Detaylı', 'Çok parça']], X.detail)}
     <div id="avColorsW"><span class="ams-lbl">Renk / ton sayısı</span><div class="av-row"><input type="range" id="avColors" min="2" max="16" step="1"><b id="avColorsV"></b></div>
      <label class="av-chk"><input type="checkbox" id="avBg">Saydam arka plan (içteki beyazlar — diş, göz — korunur)</label></div>
     <div id="avThrW"><span class="ams-lbl">Eşik (koyu / açık ayrımı)</span><div class="av-row"><input type="range" id="avThr" min="-1" max="254" step="1"><b id="avThrV"></b></div>
      <label class="av-chk" id="avInvW"><input type="checkbox" id="avInv">Ters çevir (açık bölgeleri çiz)</label>
      <label class="av-chk" id="avHolesW"><input type="checkbox" id="avHoles">Yalnız dış hat (iç boşlukları doldur)</label>
      <div id="avBridgeW0"><label class="av-chk" title="Harf içleri, halka ortaları gibi kapalı parçalar kesimde düşmesin diye ince köprülerle ana malzemeye bağlanır"><input type="checkbox" id="avBridge">Stencil köprüsü (iç parçalar düşmesin)</label>
       <div class="av-row" id="avBridgeR" style="margin-top:6px"><input type="range" id="avBridgeW" min="0.3" max="4" step="0.1"><b id="avBridgeV"></b></div>
       <div id="avBridgeD0" style="margin-top:6px">${seg('avBridgeDir', [['auto', 'Otomatik'], ['down', 'Alt'], ['left', 'Sol'], ['right', 'Sağ'], ['up', 'Üst']], X.bridgeDir)}<small style="display:block;color:var(--k-dim);font-size:11px;margin-top:5px;line-height:1.45">Köprü, iç parçanın merkezinden seçilen yöne düz çizilir. Otomatik: en kısa yol.</small></div></div>
      <span class="ams-lbl">Çizgi / dolgu rengi</span>${seg('avLine', [['#000000', 'Siyah'], ['#ff0000', 'Kırmızı (kesim)'], ['#0000ff', 'Mavi (kazıma)']], X.line)}</div>
     <span class="ams-lbl">Küçük parçaları at</span><div class="av-row"><input type="range" id="avSpeck" min="0" max="8" step="0.2"><b id="avSpeckV"></b></div>
     <label class="av-chk"><input type="checkbox" id="avSmooth">Eğrileri yumuşat (kapalıysa köşeli, düz çizgiler)</label>
    </div>
    <div class="ams-card"><h4>Ölçü <small>isteğe bağlı</small></h4><div class="av-row"><input class="ams-in" id="avMm" inputmode="decimal" placeholder="Genişlik" style="flex:1;min-width:0;background:var(--k-panel2);border:1px solid var(--k-line2);border-radius:9px;color:var(--k-txt);padding:8px 10px;font:inherit;font-size:13px"><b style="min-width:0">mm</b></div>
     <p style="margin:8px 0 0;color:var(--k-dim);font-size:11.5px;line-height:1.5">Lazer / CNC için gerçek genişliği yazın; SVG, PDF, EPS ve DXF bu ölçüyle kaydedilir. Boş bırakılırsa piksel ölçüsü kullanılır.</p></div>
   </div></div>
   <div>
    <div id="avBar"><div id="avStats">Henüz vektör yok.</div>${seg('avView', [['vec', 'Vektör'], ['src', 'Özgün']], X.view)}</div>
    <div id="avPrev"><div class="ams-empty" style="margin:18px;background:#0c0c0f">${I('pen', 28)}<b>Henüz vektör yok</b>Soldan bir görsel ekleyin ya da “Metinden vektör” ile tarif yazın.</div></div>
    <div id="avBar2" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px" hidden>
     <button type="button" class="ams-btn acc" data-x="svg">${I('download', 14)} SVG</button><button type="button" class="ams-btn" data-x="pdf">${I('download', 14)} PDF</button><button type="button" class="ams-btn" data-x="eps">${I('download', 14)} EPS</button><button type="button" class="ams-btn" data-x="dxf" title="Lazer kesim / CNC / AutoCAD">${I('download', 14)} DXF</button><button type="button" class="ams-btn" data-x="copy" title="SVG kodunu panoya kopyala">${I('copy', 14)} SVG kodu</button><button type="button" class="ams-btn" data-x="gal" title="Vektörü (SVG) AI PC’deki Medya Galerisi’ne kaydeder">${I('hdd', 14)} Galeriye kaydet</button>
    </div>
    <p id="avWarn" style="margin:10px 0 0;color:#fcd34d;font-size:12px;line-height:1.5" hidden></p>
   </div>
  </div></div>`;

  const click = (id, fn) => $(id).addEventListener('click', e => { const b = e.target.closest('[data-k],[data-p],[data-x]'); if (b) fn(b); });
  click('avTypes', b => { X.type = b.dataset.k; paint(); retrace(); });
  click('avDetail', b => { X.detail = b.dataset.k; paint(); retrace(); });
  click('avLine', b => { X.line = b.dataset.k; paint(); retrace(); });
  click('avBridgeDir', b => { X.bridgeDir = b.dataset.k; paint(); retrace(); });
  click('avView', b => { X.view = b.dataset.k; paint(); show(); });
  click('avPresets', b => { Object.assign(X, PRESETS[b.dataset.p].set); paint(); retrace(); });
  click('avBar2', b => exportAs(b.dataset.x));
  const inp = (id, fn) => $(id).addEventListener('input', e => { fn(e.target); paint(); retrace(); });
  inp('avColors', t => { X.colors = +t.value; }); inp('avThr', t => { X.thr = +t.value; }); inp('avSpeck', t => { X.speck = +t.value; });
  inp('avBridge', t => { X.bridge = t.checked; if (t.checked) X.noHoles = false; }); inp('avBridgeW', t => { X.bridgeW = +t.value; }); inp('avBg', t => { X.bg = !t.checked; }); inp('avInv', t => { X.invert = t.checked; }); inp('avHoles', t => { X.noHoles = t.checked; }); inp('avSmooth', t => { X.smooth = t.checked; });
  $('avMm').addEventListener('input', e => { X.mm = e.target.value; stats(); });
  $('avTStyle').onchange = e => { X.tstyle = e.target.value; };
  $('avPrompt').addEventListener('input', paint);
  $('avGen').onclick = generate;
  const slot = $('avSlot'), file = slot.querySelector('input');
  slot.addEventListener('click', () => file.click());
  file.addEventListener('change', () => { if (file.files[0]) take(file.files[0]); file.value = ''; });
  slot.addEventListener('dragover', e => { e.preventDefault(); slot.classList.add('drag'); });
  slot.addEventListener('dragleave', () => slot.classList.remove('drag'));
  slot.addEventListener('drop', e => { e.preventDefault(); slot.classList.remove('drag'); take(e.dataTransfer.files[0]); });
  document.addEventListener('paste', e => { if (!panel.classList.contains('active')) return; const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); take(f); } });
  paint();
 }
 function paint() {
  if (!$('amsVec')) return;
  const act = (id, cur) => document.querySelectorAll(`#${id} [data-k]`).forEach(b => b.classList.toggle('active', b.dataset.k === String(cur)));
  act('avTypes', X.type); act('avDetail', X.detail); act('avLine', X.line); act('avView', X.view); act('avBridgeDir', X.bridgeDir);
  const col = X.type === 'color' || X.type === 'gray';
  $('avColorsW').hidden = !col; $('avThrW').hidden = col;
  $('avInvW').hidden = X.type === 'edge'; $('avHolesW').hidden = X.type === 'edge' || X.type === 'center';
  $('avColors').value = X.colors; $('avColorsV').textContent = X.colors;
  $('avThr').value = X.thr; $('avThrV').textContent = X.thr < 0 ? 'Otomatik' : X.thr;
  $('avSpeck').value = X.speck; $('avSpeckV').textContent = X.speck === 0 ? 'Kapalı' : X.speck.toFixed(1) + '×';
  $('avBridgeW0').hidden = X.type === 'edge' || X.type === 'center'; $('avBridge').checked = X.bridge; $('avBridgeR').hidden = !X.bridge; $('avBridgeD0').hidden = !X.bridge; $('avBridgeW').value = X.bridgeW; $('avBridgeV').textContent = '%' + X.bridgeW.toFixed(1);
  $('avBg').checked = !X.bg; $('avInv').checked = X.invert; $('avHoles').checked = X.noHoles; $('avSmooth').checked = X.smooth;
  const go = $('avGen'), err = !X.online ? 'AI PC çevrimdışı — görsel ekleyerek çevirebilirsiniz' : !$('avPrompt').value.trim() ? 'Tarif yazın' : '';
  go.disabled = !!err || X.busy; $('avGenSub').textContent = X.busy ? 'Üretiliyor…' : err || 'AI PC · ücretsiz · yaklaşık 30 sn, sonra otomatik çevrilir';
 }
 async function take(f) {
  if (!f || !/^image\//.test(f.type)) return say('Lütfen bir görsel dosyası seçin.');
  const u = URL.createObjectURL(f);
  try { await setImage(u, f.name); } catch (e) { say(e.message); }
 }
 function setImage(src, name) {
  return new Promise((ok, no) => {
   const im = new Image();
   im.onload = () => {
    X.img = im; X.name = name || 'vektor';
    $('avSlot').classList.add('filled'); $('avSlot').querySelector('.ams-slot-empty')?.remove(); $('avSlot').querySelector('img')?.remove();
    const t = document.createElement('img'); t.src = src; t.style.cssText = 'object-fit:contain;max-height:180px;background:#fff'; $('avSlot').append(t);
    retrace(0); ok();
   };
   im.onerror = () => no(new Error('Görsel açılamadı.'));
   im.src = src;
  });
 }
 let timer = 0;
 function retrace(wait = 220) {
  if (!X.img) return;
  clearTimeout(timer); $('avPrev').classList.add('busy');
  timer = setTimeout(() => {
   try { X.result = trace(X.img, X); } catch (e) { X.result = null; say('Vektöre çevrilemedi: ' + e.message); }
   $('avPrev').classList.remove('busy'); show();
  }, wait);
 }
 function show() {
  const p = $('avPrev'), R = X.result;
  if (!X.img) return;
  if (X.view === 'src' || !R) { p.innerHTML = ''; const i = document.createElement('img'); i.src = X.img.src; p.append(i); }
  else p.innerHTML = toSVG(R, true);
  $('avBar2').hidden = !R; stats();
 }
 function stats() {
  const R = X.result; if (!R) return;
  const kb = toSVG(R).length / 1024, mm = mmW(R);
  $('avStats').innerHTML = `<b>${R.pieces}</b> parça · <b>${R.nodes}</b> düğüm · SVG <b>${kb < 100 ? kb.toFixed(1) : Math.round(kb)} KB</b> · ${mm ? `${+mm.toFixed(1)} × ${+(mm * R.h / R.w).toFixed(1)} mm` : `${R.w} × ${R.h} px`}${R.thr != null && X.thr < 0 ? ` · eşik ${Math.round(R.thr)}` : ''}`;
  const w = $('avWarn'), many = (X.type === 'outline' || X.type === 'bw') && R.pieces > 60;
  w.hidden = !(many || !R.pieces);
  w.textContent = !R.pieces ? 'Çizilecek biçim bulunamadı: eşiği değiştirin, “Ters çevir”i deneyin ya da “Küçük parçaları at”ı azaltın.' : 'Çok parçalı bir çizim oldu. Lazer kesim için Ayrıntı: Sade seçin ya da “Küçük parçaları at” değerini artırın.';
 }
 async function exportAs(k) {
  const R = X.result; if (!R) return;
  if (k === 'svg') save(toSVG(R), 'svg', 'image/svg+xml');
  else if (k === 'pdf') save(toPDF(R), 'pdf', 'application/pdf');
  else if (k === 'eps') save(toEPS(R), 'eps', 'application/postscript');
  else if (k === 'dxf') save(toDXF(R), 'dxf', 'application/dxf');
  else if (k === 'gal') await saveToGallery(false);
  else if (k === 'copy') { try { await navigator.clipboard.writeText(toSVG(R)); say('SVG kodu panoya kopyalandı.'); } catch { say('Panoya kopyalanamadı.'); } }
 }
 // Vektörü SVG olarak AI PC'deki Medya Galerisi'ne kaydeder (galeride üretilen PNG'nin yanında vektör hâli de durur).
 async function saveToGallery(quiet) {
  const R = X.result; if (!R) return;
  if (!X.online) { if (!quiet) say('AI PC çevrimdışı: galeriye kaydedilemedi, SVG olarak indirebilirsiniz.'); return; }
  const d = new Date(), p2 = v => String(v).padStart(2, '0');
  const base = (X.name || 'vektor').replace(/\.[a-z0-9]+$/i, '').replace(/[^\wığüşöçİĞÜŞÖÇ-]+/g, '_').slice(0, 40) || 'vektor';
  const filename = `Vektor-${base}-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.svg`;
  try {
   const r = await fetch('/ai-api.php?route=save-local', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename, content: toSVG(R), path: '' }) });
   const j = await r.json().catch(() => ({}));
   if (!r.ok) throw new Error(j.error || 'Sunucu hatası');
   say(`Vektör galeriye kaydedildi: ${filename}`); setTimeout(() => window.StudioAI?.refreshStatus?.(), 2500);
  } catch (e) { if (!quiet) say('Galeriye kaydedilemedi: ' + e.message); }
 }
 async function generate() {
  const prompt = $('avPrompt').value.trim(), run = window.AIMediaStudio?.runImageJob;
  if (!prompt || X.busy || !run) return;
  const ts = TSTYLES[X.tstyle] || TSTYLES.flat;
  X.busy = true; paint();
  try {
   const res = await run({ histPrompt: prompt, mode: 't2i', prompt, images: [], style: 'free', era: 'modern', detail: ts[1], quality: 'draft', estq: 'draft', engine: 'auto', width: 1024, height: 1024, seed: Math.floor(Math.random() * 900000000) + 10000000 }, $('avQueue'), `Vektör için görsel · ${esc(ts[0])}`);
   if (res?.image) { Object.assign(X, PRESETS[ts[2]].set); X.view = 'vec'; paint(); await setImage(res.image, prompt.slice(0, 40)); setTimeout(() => saveToGallery(true), 1500); }
  } catch (e) { say('Görsel üretilemedi: ' + e.message); }
  X.busy = false; paint();
 }

 window.addEventListener('studio-ai-status', e => { X.online = !!e.detail?.online; paint(); });
 window.AIVector = { fromImage: (src, name) => { document.querySelector('.ai-nav-tab[data-tab="vector"]')?.click(); paint(); return setImage(src, name); }, _trace: trace, _traceWith: (img, over) => trace(img, Object.assign({}, X, over || {})), _flags: { gallerySave: true }, _svg: toSVG, _pdf: toPDF, _eps: toEPS, _dxf: toDXF };
 let mounted = false;
 function tryMount() { const p = $('aiVectorPanel'); if (!p || mounted) return mounted; mounted = true; mount(p); const s = window.StudioAI?.getState?.(); if (s) { X.online = !!s.online; paint(); } return true; }
 if (!tryMount()) { const t = setInterval(() => { if (tryMount()) clearInterval(t); }, 400); }
})();
