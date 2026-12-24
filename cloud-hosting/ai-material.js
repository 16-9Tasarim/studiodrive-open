/* StudioDrive — Malzeme / PBR stüdyosu (tamamen tarayıcıda): fotoğraftan albedo, normal, yükseklik, pürüzlülük, metalik, AO + patina + dikişsiz doku */
(() => {
 'use strict';
 const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
 const M = { w: 0, h: 0, src: null, maps: null, seed: 1, view: 'sphere', name: 'malzeme' };
 const PATINAS = {
  none: ['Yok', null],
  verdi: ['Bakır yeşili (patina)', [0.18, 0.62, 0.52]],
  pas: ['Pas', [0.55, 0.26, 0.09]],
  yosun: ['Yosun', [0.22, 0.38, 0.1]],
  toz: ['Toz / kum', [0.62, 0.56, 0.46]],
  eskime: ['Eskime / sararma', [0.55, 0.42, 0.22]],
  kir: ['Kir / is', [0.07, 0.06, 0.05]],
  kar: ['Kar / don', [0.92, 0.95, 1.0]],
 };
 function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
 // Dikişsiz değer gürültüsü (kafes periyodik)
 function noiseField(w, h, cells, seed) {
  const r = rng(seed), cx = Math.max(2, cells), cy = Math.max(2, Math.round(cells * h / w));
  const g = new Float32Array(cx * cy); for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(w * h), sm = t => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) { const fy = y / h * cy, y0 = Math.floor(fy), ty = sm(fy - y0), ya = y0 % cy, yb = (y0 + 1) % cy;
   for (let x = 0; x < w; x++) { const fx = x / w * cx, x0 = Math.floor(fx), tx = sm(fx - x0), xa = x0 % cx, xb = (x0 + 1) % cx;
    const a = g[ya * cx + xa], b = g[ya * cx + xb], c = g[yb * cx + xa], d = g[yb * cx + xb];
    out[y * w + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty; } }
  return out;
 }
 function fbm(w, h, base, seed) { const o = new Float32Array(w * h); let amp = 0.5, tot = 0;
  for (let k = 0; k < 5; k++) { const n = noiseField(w, h, base << k, seed + k * 17); for (let i = 0; i < o.length; i++) o[i] += n[i] * amp; tot += amp; amp *= 0.5; }
  for (let i = 0; i < o.length; i++) o[i] /= tot; return o; }
 // Kutu bulanıklığı (periyodik), iki geçiş
 function blur(src, w, h, r) {
  r = Math.max(1, Math.round(r)); const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; for (let k = -r; k <= r; k++) s += src[y * w + ((k + w) % w)];
   for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; s += src[y * w + ((x + r + 1) % w)] - src[y * w + ((x - r + w * 4) % w)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let k = -r; k <= r; k++) s += tmp[((k + h) % h) * w + x];
   for (let y = 0; y < h; y++) { out[y * w + x] = s / n; s += tmp[((y + r + 1) % h) * w + x] - tmp[((y - r + h * 4) % h) * w + x]; } }
  return out;
 }
 function readImage(img, max) {
  const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(16, Math.round(img.naturalWidth * sc)), h = Math.max(16, Math.round(img.naturalHeight * sc));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
  return { w, h, d: x.getImageData(0, 0, w, h).data };
 }
 function makeTileable(p) {
  const { w, h, d } = p, o = new Uint8ClampedArray(d.length);
  for (let y = 0; y < h; y++) { const b = 0.5 - 0.5 * Math.cos(2 * Math.PI * y / h);
   for (let x = 0; x < w; x++) { const a = 0.5 - 0.5 * Math.cos(2 * Math.PI * x / w), wt = a * b, i = (y * w + x) * 4, j = (((y + (h >> 1)) % h) * w + ((x + (w >> 1)) % w)) * 4;
    for (let k = 0; k < 3; k++) o[i + k] = d[i + k] * wt + d[j + k] * (1 - wt); o[i + 3] = 255; } }
  return { w, h, d: o };
 }
 function compute(opt) {
  const p = M.src, { w, h } = p, N = w * h, d = p.d, seed = opt.seed || 1;
  const lum = new Float32Array(N), rgb = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255; rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b; lum[i] = 0.299 * r + 0.587 * g + 0.114 * b; }
  let mean = 0; for (let i = 0; i < N; i++) mean += lum[i]; mean /= N;
  // Albedo: ışık/gölge düzleştirme
  const alb = new Float32Array(rgb);
  if (opt.delight > 0) { const low = blur(lum, w, h, Math.max(4, w / 8));
   for (let i = 0; i < N; i++) { const f = clamp(mean / (low[i] + 0.04), 0.55, 1.7), k = 1 + (f - 1) * opt.delight; for (let c = 0; c < 3; c++) alb[i * 3 + c] = clamp(alb[i * 3 + c] * k); } }
  // Yükseklik
  let hgt = blur(lum, w, h, 1);
  if (opt.invert) for (let i = 0; i < N; i++) hgt[i] = 1 - hgt[i];
  const hp = new Float32Array(N), lowH = blur(hgt, w, h, Math.max(3, w / 24));
  for (let i = 0; i < N; i++) hp[i] = clamp(0.5 + (hgt[i] - lowH[i]) * 2.2);       // ince ayrıntı
  for (let i = 0; i < N; i++) hgt[i] = clamp(hgt[i] * (1 - opt.detail) + hp[i] * opt.detail);
  // Çukurluk (cavity) — patina ve AO için
  const nb = blur(hgt, w, h, Math.max(3, w / 40)), cav = new Float32Array(N);
  for (let i = 0; i < N; i++) cav[i] = clamp((nb[i] - hgt[i]) * 5);
  // Pürüzlülük + metalik
  const rough = new Float32Array(N), metal = new Float32Array(N);
  for (let i = 0; i < N; i++) { rough[i] = clamp(opt.rough + (0.5 - lum[i]) * opt.roughVar * 1.2 + cav[i] * 0.15); metal[i] = clamp(opt.metal * (0.6 + 0.4 * clamp((lum[i] - 0.25) * 2))); }
  // Patina
  const pat = PATINAS[opt.patina];
  let mask = null;
  if (pat && pat[1] && opt.patinaAmt > 0) {
   const n1 = fbm(w, h, 3 + Math.round(opt.patinaScale * 6), seed * 31), n2 = fbm(w, h, 12, seed * 57);
   mask = new Float32Array(N);
   const thr = 1 - opt.patinaAmt;
   for (let i = 0; i < N; i++) { let v = n1[i] * 0.65 + cav[i] * 0.55 + (n2[i] - 0.5) * 0.25; if (opt.patina === 'kar') v = n1[i] * 0.6 + (hgt[i] - 0.4) * 0.8; mask[i] = clamp((v - thr * 0.75 - 0.18) * 5); }
   const col = pat[1];
   for (let i = 0; i < N; i++) { const m = mask[i], t = 0.82 + 0.36 * n2[i];
    for (let c = 0; c < 3; c++) alb[i * 3 + c] = alb[i * 3 + c] * (1 - m) + clamp(col[c] * t) * m;
    rough[i] = rough[i] * (1 - m) + (opt.patina === 'kar' ? 0.55 : 0.88) * m; metal[i] *= (1 - m);
    if (opt.patina !== 'verdi' && opt.patina !== 'kir') hgt[i] = clamp(hgt[i] + m * 0.06 * (0.5 + n2[i])); }
  }
  // Normal haritası
  const nrm = new Uint8ClampedArray(N * 4), s = opt.normal * 4, H = (x, y) => hgt[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
   const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
   const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
   let nx = -dx * s / 4, ny = dy * s / 4, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
   const i = (y * w + x) * 4; nrm[i] = (nx * 0.5 + 0.5) * 255; nrm[i + 1] = (ny * 0.5 + 0.5) * 255; nrm[i + 2] = (nz * 0.5 + 0.5) * 255; nrm[i + 3] = 255; }
  // AO
  const nb2 = blur(hgt, w, h, Math.max(4, w / 30)), ao = new Float32Array(N);
  for (let i = 0; i < N; i++) ao[i] = clamp(1 - clamp((nb2[i] - hgt[i]) * 6) * opt.ao);
  const gray = a => { const u = new Uint8ClampedArray(N * 4); for (let i = 0; i < N; i++) { const v = a[i] * 255; u[i * 4] = u[i * 4 + 1] = u[i * 4 + 2] = v; u[i * 4 + 3] = 255; } return u; };
  const al = new Uint8ClampedArray(N * 4); for (let i = 0; i < N; i++) { al[i * 4] = alb[i * 3] * 255; al[i * 4 + 1] = alb[i * 3 + 1] * 255; al[i * 4 + 2] = alb[i * 3 + 2] * 255; al[i * 4 + 3] = 255; }
  return { w, h, albedo: al, normal: nrm, height: gray(hgt), roughness: gray(rough), metallic: gray(metal), ao: gray(ao), _f: { alb, rough, metal, ao, nrm } };
 }
 const toCanvas = (u, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(u, w, h), 0, 0); return c; };
 function sphere(maps, size, mode) {
  const { w, h, _f } = maps, c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size), o = im.data;
  const L = [-0.45, 0.55, 0.7], ll = Math.hypot(...L); L[0] /= ll; L[1] /= ll; L[2] /= ll;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
   const px = (i + 0.5) / size * 2 - 1, py = 1 - (j + 0.5) / size * 2, idx = (j * size + i) * 4;
   let nx, ny, nz, u, v;
   if (mode === 'sphere') { const rr = px * px + py * py; if (rr > 1) { o[idx + 3] = 0; continue; } nz = Math.sqrt(1 - rr); nx = px; ny = py; u = (Math.atan2(nx, nz) / Math.PI * 1 + 1) * 0.5 * 2; v = (Math.asin(ny) / Math.PI + 0.5) * 1.5; }
   else { nx = 0; ny = 0; nz = 1; u = (px * 0.5 + 0.5) * 2; v = (py * 0.5 + 0.5) * 2; }
   const sx = ((Math.floor((u % 1 + 1) % 1 * w)) % w), sy = ((Math.floor((v % 1 + 1) % 1 * h)) % h), t = sy * w + sx;
   const tx = _f.nrm[t * 4] / 255 * 2 - 1, ty = _f.nrm[t * 4 + 1] / 255 * 2 - 1;
   let ax = nx + tx * 0.9, ay = ny + ty * 0.9, az = nz; const al = Math.hypot(ax, ay, az); ax /= al; ay /= al; az /= al;
   const ndl = clamp(ax * L[0] + ay * L[1] + az * L[2]), hv = [L[0], L[1], L[2] + 1], hl = Math.hypot(...hv), ndh = clamp((ax * hv[0] + ay * hv[1] + az * hv[2]) / hl);
   const rg = clamp(_f.rough[t], 0.05, 1), me = _f.metal[t], ao = _f.ao[t], shin = 2 / (rg * rg + 0.001), spec = Math.pow(ndh, shin) * (1 - rg * 0.6) * ndl;
   for (let k = 0; k < 3; k++) { const a = _f.alb[t * 3 + k], f0 = 0.04 * (1 - me) + a * me, dif = a * (1 - me) * (ndl * 0.9 + 0.12) * ao, col = dif + spec * (f0 + 0.15) * 1.6 + 0.04 * ao; o[idx + k] = clamp(Math.pow(clamp(col), 1 / 2.2)) * 255; }
   o[idx + 3] = 255; }
  x.putImageData(im, 0, 0); return c;
 }
 // Basit ZIP (sıkıştırmasız)
 function crc32(u) { let c, crc = 0xFFFFFFFF; for (let n = 0; n < u.length; n++) { c = (crc ^ u[n]) & 0xFF; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xFFFFFFFF) >>> 0; }
 function zip(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const [name, data] of files) { const nm = enc.encode(name), crc = crc32(data), lh = new DataView(new ArrayBuffer(30));
   lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true);
   parts.push(new Uint8Array(lh.buffer), nm, data);
   const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
   cen.push(new Uint8Array(ch.buffer), nm); off += 30 + nm.length + data.length; }
  let cl = 0; cen.forEach(a => cl += a.length); const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cl, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(end.buffer)], { type: 'application/zip' });
 }
 const OPT0 = { delight: 0.6, detail: 0.5, invert: false, normal: 0.6, ao: 0.8, rough: 0.55, roughVar: 0.5, metal: 0, patina: 'none', patinaAmt: 0.5, patinaScale: 0.5, seed: 7, tile: false };
 let OPT = { ...OPT0 }, timer = 0, ov = null, srcImg = null;
 const MAPS = [['albedo', 'Albedo (renk)'], ['normal', 'Normal'], ['height', 'Yükseklik'], ['roughness', 'Pürüzlülük'], ['metallic', 'Metalik'], ['ao', 'AO']];
 function mapCanvas(k) { return toCanvas(M.maps[k], M.maps.w, M.maps.h); }
 function refresh() {
  if (!M.src || !ov) return;
  const t0 = performance.now(); M.maps = compute(OPT);
  const box = ov.querySelector('#amtMaps'); box.innerHTML = '';
  for (const [k, l] of MAPS) { const c = mapCanvas(k); c.style.cssText = 'width:100%;border-radius:8px;display:block'; const d = document.createElement('div'); d.innerHTML = `<div style="font-size:11px;color:#94a3b8;margin:0 0 3px">${l}</div>`; d.append(c); box.append(d); }
  const pv = ov.querySelector('#amtPrev'); pv.innerHTML = ''; const sc = sphere(M.maps, 360, M.view); sc.style.cssText = 'width:100%;max-width:360px;border-radius:12px;background:#0b0d12'; pv.append(sc);
  ov.querySelector('#amtInfo').textContent = `${M.maps.w}×${M.maps.h} · ${Math.round(performance.now() - t0)} ms`;
 }
 function schedule() { clearTimeout(timer); timer = setTimeout(refresh, 120); }
 function setSource(img, name) {
  let p = readImage(img, 1024); if (OPT.tile) p = makeTileable(p);
  M.src = p; M.name = (name || 'malzeme').replace(/\.[a-z0-9]+$/i, '').replace(/[^\wığüşöçİĞÜŞÖÇ-]+/g, '_').slice(0, 40) || 'malzeme'; srcImg = { img, name };
  ov.querySelector('#amtEmpty').hidden = true; ov.querySelector('#amtWork').hidden = false; refresh();
 }
 function loadFrom(src, name) { const im = new Image(); im.onload = () => setSource(im, name); im.onerror = () => toast('Görsel açılamadı.'); im.src = src; }
 function toast(m) { const e = ov?.querySelector('#amtMsg'); if (e) { e.textContent = m; setTimeout(() => { if (e.textContent === m) e.textContent = ''; }, 6000); } }
 function dl(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
 async function downloadAll() {
  if (!M.maps) return; const files = [];
  for (const [k] of MAPS) { const b = await new Promise(r => mapCanvas(k).toBlob(r, 'image/png')); files.push([`${M.name}_${k}.png`, new Uint8Array(await b.arrayBuffer())]); }
  dl(zip(files), `${M.name}_PBR.zip`);
 }
 async function genText() {
  const q = ov.querySelector('#amtPrompt').value.trim(); if (!q) return toast('Önce malzemeyi tarif edin (örn. eski paslı metal levha).');
  const run = window.AIMediaStudio?.runImageJob; if (!run) return toast('Görsel Stüdyosu hazır değil.');
  const btn = ov.querySelector('#amtGen'); btn.disabled = true; toast('Doku üretiliyor (AI PC)…');
  try {
   const full = `${q}, seamless tileable texture, top-down flat view, even diffuse lighting, no perspective, no objects, high detail material texture`;
   const res = await run({ histPrompt: q, mode: 't2i', prompt: full, images: [], style: 'free', era: 'modern', detail: 'high', quality: 'draft', estq: 'draft', engine: 'auto', width: 1024, height: 1024, seed: Math.floor(Math.random() * 900000000) + 10000000 }, ov.querySelector('#amtQueue'), 'Malzeme dokusu');
   if (res?.image) { OPT.tile = true; ov.querySelector('#amtTile').checked = true; loadFrom(res.image, q.slice(0, 30)); toast('Doku hazır; haritalar çıkarıldı.'); } else toast('Doku üretilemedi.');
  } catch (e) { toast('Doku üretilemedi: ' + e.message); } finally { btn.disabled = false; }
 }
 function open(src, name) {
  document.getElementById('amtOv')?.remove();
  const sl = (id, label, min, max, step, key) => `<label style="display:flex;flex-direction:column;gap:2px;font-size:12px;color:#94a3b8">${label}<input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${OPT[key]}" data-k="${key}"></label>`;
  ov = document.createElement('div'); ov.id = 'amtOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:9998;background:rgba(5,5,6,.94);display:flex;align-items:center;justify-content:center;padding:14px;color:#e5e7eb;font-family:Inter,system-ui,sans-serif';
  ov.innerHTML = `<div style="background:#12151d;border:1px solid #232a38;border-radius:14px;max-width:1180px;width:100%;max-height:94vh;overflow:auto;padding:16px;display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px" id="amtIn">
   <div style="display:flex;flex-direction:column;gap:10px"><h3 style="margin:0;font-size:16px">Malzeme / PBR stüdyosu</h3>
    <div style="font-size:12px;color:#94a3b8;line-height:1.5">Bir fotoğraftan ya da tariften malzeme haritaları çıkarır: albedo, normal, yükseklik, pürüzlülük, metalik, AO. Patina ekleyebilir, dikişsiz tekrar edecek şekilde hazırlar. Hepsi tarayıcıda hesaplanır.</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="ams-btn acc" id="amtFile">Görsel seç</button><input type="file" id="amtFileIn" accept="image/*" hidden></div>
    <textarea class="ams-ta" id="amtPrompt" rows="2" maxlength="300" placeholder="Ya da tarif et: eski paslı metal levha / meşe ahşap / granit / deri" style="width:100%"></textarea>
    <button type="button" class="ams-btn" id="amtGen">Tariften doku üret</button><div id="amtQueue"></div>
    <div id="amtWork" hidden style="display:flex;flex-direction:column;gap:9px">
     <label style="display:flex;gap:6px;font-size:12px;align-items:center"><input type="checkbox" id="amtTile"> Dikişsiz (tekrar eden) yap</label>
     <label style="display:flex;gap:6px;font-size:12px;align-items:center"><input type="checkbox" id="amtInv"> Yüksekliği ters çevir</label>
     ${sl('amtDel', 'Işık/gölge düzleştirme', 0, 1, 0.05, 'delight')}${sl('amtDet', 'İnce ayrıntı', 0, 1, 0.05, 'detail')}${sl('amtNor', 'Normal şiddeti', 0.1, 2, 0.05, 'normal')}${sl('amtAo', 'AO şiddeti', 0, 1.5, 0.05, 'ao')}${sl('amtRo', 'Pürüzlülük', 0, 1, 0.05, 'rough')}${sl('amtRv', 'Pürüzlülük değişimi', 0, 1, 0.05, 'roughVar')}${sl('amtMe', 'Metalik', 0, 1, 0.05, 'metal')}
     <label style="font-size:12px;color:#94a3b8">Patina<select class="ams-sel" id="amtPat" style="width:100%">${Object.entries(PATINAS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label>
     ${sl('amtPa', 'Patina miktarı', 0, 1, 0.05, 'patinaAmt')}${sl('amtPs', 'Patina ölçeği', 0, 1, 0.05, 'patinaScale')}
     <button type="button" class="ams-btn" id="amtSeed">Patina desenini değiştir</button>
     <div style="display:flex;gap:6px"><button type="button" class="ams-btn acc" id="amtZip" style="flex:1">Tümünü indir (ZIP)</button></div>
    </div><div id="amtMsg" style="font-size:12px;color:#fcd34d;min-height:16px"></div><button type="button" class="ams-btn" id="amtClose">Kapat</button></div>
   <div><div id="amtEmpty" style="padding:40px;text-align:center;color:#64748b;border:1px dashed #232a38;border-radius:12px">Soldan bir görsel seç ya da tarif yazıp doku üret.</div>
    <div id="amtWorkR" ><div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><b style="font-size:13px">Önizleme</b><button type="button" class="ams-btn" data-v="sphere">Küre</button><button type="button" class="ams-btn" data-v="flat">Düz (2×2 tekrar)</button><span id="amtInfo" style="font-size:11px;color:#64748b"></span></div>
     <div id="amtPrev" style="margin-bottom:12px"></div><div id="amtMaps" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px"></div></div></div></div>`;
  const st = document.createElement('style'); st.textContent = '#amtOv .ams-btn{background:#1b2130;border:1px solid #2b3446;color:#e5e7eb;border-radius:9px;padding:8px 12px;font:inherit;font-size:12.5px;cursor:pointer}#amtOv .ams-btn:hover{background:#232b3d}#amtOv .ams-btn.acc{background:#2563eb;border-color:#2563eb;color:#fff}#amtOv .ams-ta,#amtOv .ams-sel{background:#0d1017;border:1px solid #2b3446;color:#e5e7eb;border-radius:9px;padding:8px 10px;font:inherit;font-size:13px;box-sizing:border-box}#amtOv input[type=range]{width:100%}'; ov.append(st);
  document.body.append(ov);
  const q = id => ov.querySelector('#' + id);
  q('amtWork').hidden = true; q('amtClose').onclick = () => { ov.remove(); ov = null; };
  ov.addEventListener('mousedown', e => { if (e.target === ov) { ov.remove(); ov = null; } });
  q('amtFile').onclick = () => q('amtFileIn').click();
  q('amtFileIn').onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => loadFrom(r.result, f.name); r.readAsDataURL(f); };
  q('amtGen').onclick = genText;
  ov.querySelectorAll('input[type=range]').forEach(el => el.addEventListener('input', () => { OPT[el.dataset.k] = +el.value; schedule(); }));
  q('amtPat').onchange = e => { OPT.patina = e.target.value; if (OPT.patina !== 'none' && OPT.patinaAmt < 0.15) { OPT.patinaAmt = 0.5; q('amtPa').value = 0.5; } schedule(); };
  q('amtInv').onchange = e => { OPT.invert = e.target.checked; schedule(); };
  q('amtTile').onchange = e => { OPT.tile = e.target.checked; if (srcImg) setSource(srcImg.img, srcImg.name); };
  q('amtSeed').onclick = () => { OPT.seed = (OPT.seed * 7 + 13) % 9973; schedule(); };
  q('amtZip').onclick = downloadAll;
  ov.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { M.view = b.dataset.v; refresh(); });
  if (src) loadFrom(src, name);
 }
 window.AIMaterial = { open, _zip: zip, _compute: compute, _setSource: (img, n) => setSource(img, n), _state: M };
})();
