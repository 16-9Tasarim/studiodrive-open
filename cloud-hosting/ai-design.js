// StudioDrive AI Studio — Grafik Tasarım sekmesi (2.14.58)
// Afiş / grafik tasarım: başlık, slogan, tarih, saat, mekân, iletişim yazıları + arka plan + (isteğe bağlı) konu görseli.
// Her şey vektör çıkar: arka plan ve desenler geometri olarak, konu görseli otomatik vektöre çevrilerek, yazılar yazı tipinden
// ana hatlara (path) dönüştürülerek çizilir. Çıktı SVG / PDF / EPS / DXF; dışa aktarım ai-vector.js içindeki yazıcıları kullanır.
// Yazı ana hatları için opentype.js ve yazı tipleri jsDelivr'den (Fontsource, açık lisans) tarayıcıda yüklenir.
(() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const I = (n, z = 16) => (window.AIIcon ? window.AIIcon(n, z) : '');
 const say = m => (typeof window.toast === 'function' ? window.toast(m) : console.log(m));
 const V = () => window.AIVector;

 // ---------------------------------------------------------------- veri tabloları
 const SIZES = {
  a3p: ['A3 dikey (297×420 mm)', 297, 420], a4p: ['A4 dikey (210×297 mm)', 210, 297], a2p: ['A2 dikey (420×594 mm)', 420, 594],
  p50: ['50×70 cm dikey', 500, 700], a4l: ['A4 yatay (297×210 mm)', 297, 210], a3l: ['A3 yatay (420×297 mm)', 420, 297],
  ig: ['Instagram kare (1080×1080 px)', 0, 0, 1080, 1080], story: ['Hikâye / Reels (1080×1920 px)', 0, 0, 1080, 1920],
  yt: ['Yatay 16:9 (1920×1080 px)', 0, 0, 1920, 1080], custom: ['Özel ölçü (mm)', 0, 0],
 };
 const PALS = [
  ['Gece mavisi', '#0b1d3a', '#1b4f9c', '#ffc928', '#ffffff'], ['Siyah & sarı', '#111111', '#2b2b2b', '#ffd400', '#ffffff'],
  ['Gün batımı', '#ff6b35', '#f7931e', '#fff1c1', '#1d1d1d'], ['Krem retro', '#f4e7cf', '#e8d3a9', '#c8452d', '#2a2118'],
  ['Orman', '#0f3d2e', '#1d6b4f', '#f2c94c', '#fdf6e3'], ['Mor & pembe', '#3a0ca3', '#f72585', '#ffe66d', '#ffffff'],
  ['Beyaz minimal', '#ffffff', '#efefef', '#e63946', '#111111'], ['Tek renk (lazer)', '#ffffff', '#ffffff', '#000000', '#000000'],
 ];
 const BGS = [['solid', 'Düz renk'], ['grad_v', 'Dikey geçiş'], ['grad_r', 'Dairesel geçiş'], ['dots', 'Noktalar'], ['stripes', 'Çizgiler'], ['diag', 'Çapraz çizgi'],
  ['grid', 'Izgara'], ['rings', 'Halkalar'], ['sunburst', 'Güneş ışınları'], ['waves', 'Dalgalar'], ['tri', 'Üçgen mozaik'], ['checker', 'Dama']];
 // Yazı tipi anahtarı → [Fontsource kimliği, ağırlık, görünen ad]
 const FONTS = {
  anton: ['anton', 400, 'Anton (kalın)'], bebas: ['bebas-neue', 400, 'Bebas Neue'], oswald: ['oswald', 600, 'Oswald'], montserrat: ['montserrat', 700, 'Montserrat'],
  playfair: ['playfair-display', 700, 'Playfair (klasik)'], slab: ['roboto-slab', 700, 'Roboto Slab'], abril: ['abril-fatface', 400, 'Abril Fatface'],
  pacifico: ['pacifico', 400, 'Pacifico (el yazısı)'], archivo: ['archivo-black', 400, 'Archivo Black'], inter: ['inter', 600, 'Inter'],
 };
 const FSETS = { modern: ['anton', 'montserrat', 'Modern'], bebas: ['bebas', 'oswald', 'Keskin'], classic: ['playfair', 'slab', 'Klasik'], retro: ['abril', 'slab', 'Retro'], script: ['pacifico', 'montserrat', 'El yazısı'], heavy: ['archivo', 'inter', 'Ağır'] };
 const KINDS = {
  event: { n: 'Etkinlik / konser', l: { title: 'Başlık', slogan: 'Slogan / alt başlık', date: 'Tarih', time: 'Saat', place: 'Mekân', contact: 'Bilet / iletişim', note: 'Ek not' } },
  sale: { n: 'Satılık / kiralık / kampanya', l: { title: 'Başlık', slogan: 'Slogan', date: 'Fiyat / indirim', time: 'Süre / özellik', place: 'Adres', contact: 'Telefon / web', note: 'Ek not' } },
  open: { n: 'Açılış / duyuru', l: { title: 'Başlık', slogan: 'Slogan', date: 'Tarih', time: 'Saat', place: 'Adres', contact: 'Telefon / web', note: 'Ek not' } },
  expo: { n: 'Sergi / festival', l: { title: 'Sergi adı', slogan: 'Alt başlık', date: 'Tarihler', time: 'Açılış saatleri', place: 'Salon / adres', contact: 'Web / giriş bilgisi', note: 'Sanatçı / destekçi' } },
  generic: { n: 'Genel afiş', l: { title: 'Başlık', slogan: 'Alt başlık', date: 'Satır 3', time: 'Satır 4', place: 'Satır 5', contact: 'Satır 6', note: 'Satır 7' } },
 };
 const FIELDS = ['title', 'slogan', 'date', 'time', 'place', 'contact', 'note'];
 // Yerleşimler: alan → [dikey merkez %, boyut (genişliğin %'si), hizalama, yazı tipi rolü, BÜYÜK harf]
 const LAYOUTS = {
  center: { n: 'Ortalı klasik', subj: [48, 46], f: { title: [16, 11, 'c', 't', 1], slogan: [28, 3.8, 'c', 'b', 0], date: [79, 5.4, 'c', 't', 1], time: [85, 3.6, 'c', 'b', 0], place: [90, 3.2, 'c', 'b', 0], contact: [95, 2.6, 'c', 'b', 0], note: [71, 2.6, 'c', 'b', 0] } },
  left: { n: 'Sol hizalı büyük başlık', subj: [58, 52], f: { title: [10, 14, 'l', 't', 1], slogan: [24, 4, 'l', 'b', 0], date: [82, 5.4, 'l', 't', 1], time: [87, 3.6, 'l', 'b', 0], place: [91, 3.2, 'l', 'b', 0], contact: [95, 2.6, 'l', 'b', 0], note: [76, 2.6, 'l', 'b', 0] } },
  bottom: { n: 'Altta başlık, üstte görsel', subj: [34, 50], f: { title: [70, 12, 'c', 't', 1], slogan: [80, 3.8, 'c', 'b', 0], date: [88, 4.6, 'c', 't', 1], time: [92, 3.2, 'c', 'b', 0], place: [95.5, 2.8, 'c', 'b', 0], contact: [98.5, 2.4, 'c', 'b', 0], note: [6, 2.6, 'c', 'b', 0] } },
 };
 const SUBJ = {
  flat: ['Düz renkli illüstrasyon', 'flat vector illustration, solid flat colors, bold clean shapes, sharp edges, no gradients, no shading, no texture, no text, isolated on a plain pure white background, centered subject', { type: 'color', detail: 'mid', colors: 6, bg: false }],
  retro: ['Retro serigrafi', 'vintage screen print illustration, limited palette of 4 flat colors, bold shapes, no gradients, no text, isolated on a plain pure white background, centered subject', { type: 'color', detail: 'mid', colors: 4, bg: false }],
  sil: ['Siluet (tek renk)', 'solid black silhouette on pure white background, one bold simple shape, no interior details, no gradients, no text, centered subject', { type: 'bw', detail: 'simple', speck: 2, noHoles: true }],
  line: ['Çizgi çizim (tek renk)', 'black and white line art, clean bold uniform outlines, no shading, no gray tones, no fill, no text, pure white background, centered subject', { type: 'bw', detail: 'fine', speck: 0.6 }],
 };

 const D = {
  kind: 'event', size: 'a3p', cw: 297, ch: 420, pal: 0, c: PALS[0].slice(1), bg: 'grad_v', dens: 5, layout: 'center', fset: 'modern',
  txt: {}, ov: {}, subjStyle: 'flat', subjScale: 100, subjDy: 0, sub: null, subjName: '', R: null, busy: false, online: false, fontsOk: null,
 };
 const hexMix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
 const r2 = v => Math.round(v * 100) / 100;

 // ---------------------------------------------------------------- geometri
 const rect = (x, y, w, h) => ['M', r2(x), r2(y), 'L', r2(x + w), r2(y), 'L', r2(x + w), r2(y + h), 'L', r2(x), r2(y + h), 'Z'];
 const poly = pts => ['M', ...pts[0].map(r2), ...pts.slice(1).flatMap(p => ['L', ...p.map(r2)]), 'Z'];
 function circle(cx, cy, r) {
  const o = ['M', r2(cx + r), r2(cy)], k = r / Math.cos(Math.PI / 8);
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4, b = (i + 1) * Math.PI / 4; o.push('Q', r2(cx + k * Math.cos(a)), r2(cy + k * Math.sin(a)), r2(cx + r * Math.cos(b)), r2(cy + r * Math.sin(b))); }
  o.push('Z'); return o;
 }
 function place(path, s, ox, oy) { let isX = true; return path.map(v => { if (typeof v === 'string') { isX = true; return v; } const o = r2(v * s + (isX ? ox : oy)); isX = !isX; return o; }); }

 function background(W, H) {
  const [c1, c2, ca] = D.c, L = [], n = D.dens, add = (fill, paths) => L.push({ fill, paths });
  const unit = W / 20; // desen birimi
  if (D.bg === 'solid') add(c1, [rect(0, 0, W, H)]);
  else if (D.bg === 'grad_v') { const N = 28; for (let i = 0; i < N; i++) add(hexMix(c1, c2, i / (N - 1)), [rect(0, i * H / N, W, H / N + 1.2)]); }
  else if (D.bg === 'grad_r') {
   const N = 22, R = Math.hypot(W, H) * 0.62; add(c2, [rect(0, 0, W, H)]);
   for (let i = 0; i < N; i++) add(hexMix(c2, c1, (i + 1) / N), [circle(W / 2, H * 0.45, R * (1 - i / N))]);
  } else {
   add(c1, [rect(0, 0, W, H)]);
   const P = [], step = unit * (11 - n) * 0.8 + unit * 0.6;
   if (D.bg === 'dots') { for (let y = step / 2, r = 0; y < H + step; y += step, r++) for (let x = (r % 2 ? step : step / 2); x < W + step; x += step) P.push(circle(x, y, step * 0.22)); add(ca, P); }
   else if (D.bg === 'stripes') { for (let x = 0; x < W; x += step) P.push(rect(x, 0, step / 2, H)); add(c2, P); }
   else if (D.bg === 'diag') { for (let k = -H; k < W + H; k += step) P.push(poly([[k, 0], [k + step / 2, 0], [k + step / 2 + H, H], [k + H, H]])); add(c2, P); }
   else if (D.bg === 'grid') { const t = Math.max(2, step * 0.05); for (let x = 0; x <= W; x += step) P.push(rect(x - t / 2, 0, t, H)); for (let y = 0; y <= H; y += step) P.push(rect(0, y - t / 2, W, t)); add(c2, P); }
   else if (D.bg === 'rings') { const N = 4 + n * 2, R = Math.hypot(W, H) * 0.7; for (let i = N; i >= 1; i--) add(i % 2 ? c2 : c1, [circle(W / 2, H / 2, R * i / N)]); }
   else if (D.bg === 'sunburst') { const N = 8 + n * 3, R = Math.hypot(W, H), cx = W / 2, cy = H * 0.45; for (let i = 0; i < N; i++) { const a = i * 2 * Math.PI / N, b = a + Math.PI / N; P.push(poly([[cx, cy], [cx + R * Math.cos(a), cy + R * Math.sin(a)], [cx + R * Math.cos(b), cy + R * Math.sin(b)]])); } add(c2, P); }
   else if (D.bg === 'waves') {
    const amp = step * 0.35, N = Math.ceil(H / step) + 1;
    for (let i = 0; i < N; i++) { const y0 = i * step, seg = 24, pts = [[0, y0 + step]]; for (let s = 0; s <= seg; s++) { const x = W * s / seg; pts.push([x, y0 + amp * Math.sin(s / seg * Math.PI * 6 + i)]); } pts.push([W, H + step], [0, H + step]); if (i % 2 === 0) P.push(poly(pts)); }
    add(c2, P);
   } else if (D.bg === 'tri') {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, cols = [c2, ca, hexMix(c1, c2, 0.5)];
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) { const a = rnd() > 0.5, i = Math.floor(rnd() * 3); if (rnd() > 0.55) continue; L.push({ fill: cols[i], paths: [poly(a ? [[x, y], [x + step, y], [x, y + step]] : [[x + step, y], [x + step, y + step], [x, y + step]])] }); }
   } else if (D.bg === 'checker') { for (let y = 0, r = 0; y < H; y += step, r++) for (let x = (r % 2) * step, i = 0; x < W; x += step * 2) P.push(rect(x, y, step, step)); add(c2, P); }
  }
  return L;
 }

 // ---------------------------------------------------------------- yazı → ana hat
 const LIBS = { ot: null, fonts: {} };
 const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Betik yüklenemedi')); document.head.append(s); });
 async function loadFont(key) {
  if (LIBS.fonts[key]) return LIBS.fonts[key];
  if (!window.opentype) await loadScript('https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.min.js');
  const [id, w] = FONTS[key], get = async sub => { try { const r = await fetch(`https://cdn.jsdelivr.net/npm/@fontsource/${id}/files/${id}-${sub}-${w}-normal.woff`); if (!r.ok) return null; return window.opentype.parse(await r.arrayBuffer()); } catch { return null; } };
  LIBS.fonts[key] = (async () => { const [a, b] = await Promise.all([get('latin'), get('latin-ext')]); if (!a && !b) throw new Error('Yazı tipi yüklenemedi: ' + FONTS[key][2]); return [a, b].filter(Boolean); })();
  return LIBS.fonts[key];
 }
 const hasG = (f, ch) => f.charToGlyphIndex(ch) > 0;
 // Metni ana hatlara çevirir; başlangıç noktası (0,0) = satırın sol tabanı. Genişliği de döndürür.
 function lineGeom(fonts, str, size, track) {
  const paths = []; let x = 0;
  for (const ch of str) {
   const f = fonts.find(f => hasG(f, ch)) || (ch === ' ' ? fonts[0] : null);
   if (!f) { x += size * 0.3; continue; }
   const g = f.charToGlyph(ch), sc = size / f.unitsPerEm; let cur = null;
   for (const c of g.getPath(x, 0, size).commands) {
    if (c.type === 'M') { cur = ['M', r2(c.x), r2(c.y)]; paths.push(cur); }
    else if (c.type === 'L') cur.push('L', r2(c.x), r2(c.y));
    else if (c.type === 'C') cur.push('C', r2(c.x1), r2(c.y1), r2(c.x2), r2(c.y2), r2(c.x), r2(c.y));
    else if (c.type === 'Q') cur.push('Q', r2(c.x1), r2(c.y1), r2(c.x), r2(c.y));
    else if (c.type === 'Z') cur.push('Z');
   }
   x += g.advanceWidth * sc + track;
  }
  return { paths, width: x - track };
 }
 const fieldCfg = k => {
  const base = LAYOUTS[D.layout].f[k], o = D.ov[k] || {}, fs = FSETS[D.fset];
  return { y: o.y ?? base[0], size: o.size ?? base[1], align: o.align ?? base[2], font: o.font ?? (base[3] === 't' ? fs[0] : fs[1]), upper: o.upper ?? !!base[4], color: o.color ?? D.c[3], band: !!o.band };
 };

 async function textLayers(W, H) {
  const out = []; let fail = 0;
  for (const k of FIELDS) {
   const raw = (D.txt[k] || '').trim(); if (!raw) continue;
   const cfg = fieldCfg(k); let fonts;
   try { fonts = await loadFont(cfg.font); } catch { fail++; continue; }
   const lines = (cfg.upper ? raw.toLocaleUpperCase('tr-TR') : raw).split(/\n+/);
   const margin = W * 0.07, maxW = W - 2 * margin;
   let fs = W * cfg.size / 100;
   const track = () => fs * (cfg.upper ? 0.04 : 0.01);
   let geos = lines.map(l => lineGeom(fonts, l, fs, track()));
   const wmax = Math.max(...geos.map(g => g.width));
   if (wmax > maxW) { const f = maxW / wmax; fs *= f; geos = lines.map(l => lineGeom(fonts, l, fs, track())); }
   const lh = fs * 1.12, total = lh * lines.length, top = H * cfg.y / 100 - total / 2, paths = [];
   geos.forEach((g, i) => {
    const ox = cfg.align === 'c' ? (W - g.width) / 2 : cfg.align === 'r' ? W - margin - g.width : margin, oy = top + i * lh + fs * 0.8;
    g.paths.forEach(p => paths.push(place(p, 1, ox, oy)));
   });
   if (cfg.band) out.push({ fill: D.c[2], paths: [rect(0, top - fs * 0.35, W, total + fs * 0.7)] });
   out.push({ fill: cfg.band ? D.c[0] : cfg.color, paths, text: k });
  }
  D.fontsOk = fail === 0;
  return out;
 }

 // ---------------------------------------------------------------- derleme
 let seq = 0;
 async function build() {
  const my = ++seq, W = 2000, H = Math.round(2000 * D.ch / D.cw), layers = [];
  layers.push(...background(W, H));
  if (D.sub) {
   const S = D.sub, [sy, ss] = LAYOUTS[D.layout].subj, box = W * ss / 100 * D.subjScale / 100, sc = Math.min(box / S.w, box / S.h);
   const ox = (W - S.w * sc) / 2, oy = H * sy / 100 + H * D.subjDy / 100 - S.h * sc / 2;
   S.layers.forEach(l => layers.push({ ...l, paths: l.paths.map(p => place(p, sc, ox, oy)) }));
  }
  const tl = await textLayers(W, H); if (my !== seq) return;
  layers.push(...tl);
  let pieces = 0, nodes = 0; layers.forEach(l => { pieces += l.paths.length; l.paths.forEach(p => { nodes += p.filter(v => typeof v === 'string').length; }); });
  D.R = { w: W, h: H, mm: D.cw && D.ch && D.size !== 'ig' && !SIZES[D.size][3] ? D.cw : 0, layers, nodes, pieces };
  show();
 }
 let timer = 0;
 const rebuild = (wait = 160) => { clearTimeout(timer); $('adPrev')?.classList.add('busy'); timer = setTimeout(() => build().catch(e => say('Tasarım çizilemedi: ' + e.message)).finally(() => $('adPrev')?.classList.remove('busy')), wait); };
 function show() {
  const R = D.R, p = $('adPrev'); if (!R || !p) return;
  p.innerHTML = V() ? V()._svg(R, true) : '';
  const kb = V() ? V()._svg(R).length / 1024 : 0;
  $('adStats').innerHTML = `<b>${R.pieces}</b> parça · <b>${R.nodes}</b> düğüm · SVG <b>${kb < 100 ? kb.toFixed(1) : Math.round(kb)} KB</b> · ${R.mm ? `${R.mm} × ${r2(R.mm * R.h / R.w)} mm` : (SIZES[D.size][3] ? `${SIZES[D.size][3]} × ${SIZES[D.size][4]} px` : '')}`;
  const w = $('adWarn'); w.hidden = D.fontsOk !== false; w.textContent = 'Bazı yazı tipleri yüklenemedi (internet / jsDelivr erişimi); o alanların yazısı tasarıma eklenmedi. Başka bir yazı tipi seçin ya da yeniden deneyin.';
 }

 // ---------------------------------------------------------------- konu görseli
 async function useImage(src, name) {
  const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Görsel açılamadı.')); i.src = src; });
  const st = SUBJ[D.subjStyle], over = { ...st[2], line: D.c[3], smooth: true, noHoles: st[2].noHoles || false };
  if (!V()) throw new Error('Vektör modülü yüklenmedi.');
  const R = V()._traceWith(im, over); D.sub = R; D.subjName = name || ''; paint(); rebuild(0);
 }
 async function genSubject() {
  const prompt = $('adSubj').value.trim(), run = window.AIMediaStudio?.runImageJob;
  if (!prompt || D.busy || !run) return say(run ? 'Önce konuyu yazın.' : 'Görsel üretim modülü hazır değil.');
  if (!D.online) return say('AI PC çevrimdışı: konu görseli üretilemez; kendi görselinizi ekleyebilirsiniz.');
  D.busy = true; paint();
  try {
   const st = SUBJ[D.subjStyle];
   const res = await run({ histPrompt: prompt, mode: 't2i', prompt, images: [], style: 'free', era: 'modern', detail: st[1], quality: 'draft', estq: 'draft', engine: 'auto', width: 1024, height: 1024, seed: Math.floor(Math.random() * 900000000) + 10000000 }, $('adQueue'), `Afiş konusu · ${esc(st[0])}`);
   if (res?.image) await useImage(res.image, prompt.slice(0, 40));
  } catch (e) { say('Konu görseli üretilemedi: ' + e.message); }
  D.busy = false; paint();
 }

 // ---------------------------------------------------------------- dışa aktarım
 const fname = () => ((D.txt.title || 'afis').replace(/\s+/g, '-').replace(/[^\wığüşöçİĞÜŞÖÇ-]+/g, '').slice(0, 40) || 'afis');
 function save(text, ext, mime) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type: mime }));
  a.href = u; a.download = fname() + '.' + ext; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
 }
 async function exportAs(k) {
  const R = D.R, v = V(); if (!R || !v) return;
  if (k === 'svg') save(v._svg(R), 'svg', 'image/svg+xml');
  else if (k === 'pdf') save(v._pdf(R), 'pdf', 'application/pdf');
  else if (k === 'eps') save(v._eps(R), 'eps', 'application/postscript');
  else if (k === 'dxf') save(v._dxf(R), 'dxf', 'application/dxf');
  else if (k === 'gal') {
   if (!D.online) return say('AI PC çevrimdışı: galeriye kaydedilemedi, SVG olarak indirebilirsiniz.');
   const d = new Date(), p2 = n => String(n).padStart(2, '0'), filename = `Afis-${fname()}-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.svg`;
   try {
    const r = await fetch('/ai-api.php?route=save-local', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename, content: v._svg(R), path: '' }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Sunucu hatası');
    say('Afiş galeriye kaydedildi: ' + filename); setTimeout(() => window.StudioAI?.refreshStatus?.(), 2500);
   } catch (e) { say('Galeriye kaydedilemedi: ' + e.message); }
  }
 }

 // ---------------------------------------------------------------- arayüz
 const seg = (id, items, cur) => `<div class="ams-seg" id="${id}">${items.map(([k, l]) => `<button type="button" data-k="${k}" class="${k === cur ? 'active' : ''}">${esc(l)}</button>`).join('')}</div>`;
 const sel = (id, items, cur) => `<select class="ams-sel" id="${id}" style="width:100%">${items.map(([k, l]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
 const inStyle = 'background:var(--k-panel2);border:1px solid var(--k-line2);border-radius:9px;color:var(--k-txt);padding:8px 10px;font:inherit;font-size:13px;width:100%;box-sizing:border-box';

 function fieldsHTML() {
  const L = KINDS[D.kind].l;
  return FIELDS.map(k => {
   const c = fieldCfg(k), multi = k === 'title' || k === 'slogan' || k === 'note';
   return `<div class="ad-f" data-f="${k}"><span class="ams-lbl">${esc(L[k])}</span>
    ${multi ? `<textarea class="ams-ta" data-t="${k}" rows="${k === 'title' ? 2 : 1}" style="min-height:0;height:${k === 'title' ? 54 : 38}px" placeholder="${esc(L[k])}">${esc(D.txt[k] || '')}</textarea>` : `<input data-t="${k}" style="${inStyle}" placeholder="${esc(L[k])}" value="${esc(D.txt[k] || '')}">`}
    <details class="ad-adv"><summary>Yazı ayarı</summary>
     <div class="av-row" style="margin-top:6px"><select data-o="font" class="ams-sel" style="flex:1;min-width:0">${Object.entries(FONTS).map(([fk, f]) => `<option value="${fk}"${fk === c.font ? ' selected' : ''}>${esc(f[2])}</option>`).join('')}</select><input type="color" data-o="color" value="${c.color}" title="Yazı rengi" style="width:38px;height:34px;padding:0;border:0;background:none"></div>
     <div class="av-row" style="margin-top:6px"><small style="width:46px">Boyut</small><input type="range" data-o="size" min="1.5" max="20" step="0.1" value="${c.size}"><b>${r2(c.size)}</b></div>
     <div class="av-row"><small style="width:46px">Konum</small><input type="range" data-o="y" min="2" max="98" step="0.5" value="${c.y}"><b>${r2(c.y)}</b></div>
     <div class="av-row" style="margin-top:4px">${seg('adAl_' + k, [['l', 'Sol'], ['c', 'Orta'], ['r', 'Sağ']], c.align)}</div>
     <label class="av-chk"><input type="checkbox" data-o="upper"${c.upper ? ' checked' : ''}>BÜYÜK HARF</label>
     <label class="av-chk"><input type="checkbox" data-o="band"${c.band ? ' checked' : ''}>Arkasına renkli şerit</label>
    </details></div>`;
  }).join('');
 }

 function mount(panel) {
  const st = document.createElement('style');
  st.textContent = `#adPrev{position:relative;border:1px solid var(--k-line);border-radius:14px;overflow:hidden;min-height:340px;display:flex;align-items:center;justify-content:center;background:#555}
#adPrev svg{display:block;max-width:100%;max-height:78vh;width:auto;height:auto;box-shadow:0 6px 28px rgba(0,0,0,.45)}
#adPrev.busy::after{content:'Çiziliyor…';position:absolute;right:10px;top:10px;background:rgba(0,0,0,.72);color:#fff;font-size:11.5px;padding:4px 9px;border-radius:7px}
#adBar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}#adStats{font-size:12px;color:var(--k-mut);margin-right:auto;line-height:1.5}#adStats b{color:var(--k-txt);font-weight:600}
.ad-f{margin-top:10px}.ad-adv{margin-top:4px;font-size:12px;color:var(--k-mut)}.ad-adv summary{cursor:pointer;user-select:none}
.ad-pal{display:flex;flex-wrap:wrap;gap:6px}.ad-pal button{display:flex;gap:0;border:2px solid transparent;border-radius:8px;overflow:hidden;padding:0;cursor:pointer;background:none}.ad-pal button.active{border-color:var(--k-acc,#38bdf8)}.ad-pal i{display:block;width:16px;height:22px}
.ad-cols{display:flex;gap:8px;margin-top:8px}.ad-cols label{flex:1;font-size:11px;color:var(--k-mut);display:grid;gap:3px}.ad-cols input{width:100%;height:32px;padding:0;border:0;background:none}`;
  document.head.append(st);
  panel.innerHTML = `<div class="ams" id="amsDes">
  <div class="ams-head"><div class="ams-h"><div class="ams-h-ic">${I('type', 19)}</div><div><h3>Grafik Tasarım</h3><p>Afiş, davetiye, kampanya görseli: başlık, slogan, tarih gibi yazıları girin; arka planı ve konuyu seçin. Yazılar dahil her şey vektör çıkar — SVG, PDF, EPS, DXF. Çizim tarayıcınızda yapılır. Hazır bir görseli vektöre çevirmek için <b>Vektör</b> sekmesine gidin.</p></div></div></div>
  <div class="ams-grid">
   <div class="ams-side"><div class="ams-side-scroll">
    <div class="ams-card"><h4>Afiş türü ve ölçü</h4>${sel('adKind', Object.entries(KINDS).map(([k, v]) => [k, v.n]), D.kind)}
     <span class="ams-lbl">Ölçü</span>${sel('adSize', Object.entries(SIZES).map(([k, v]) => [k, v[0]]), D.size)}
     <div class="av-row" id="adCustom" style="margin-top:8px" hidden><input id="adCw" inputmode="decimal" placeholder="Genişlik mm" style="${inStyle}" value="${D.cw}"><b style="min-width:12px">×</b><input id="adCh" inputmode="decimal" placeholder="Yükseklik mm" style="${inStyle}" value="${D.ch}"></div>
     <span class="ams-lbl">Yerleşim</span>${sel('adLayout', Object.entries(LAYOUTS).map(([k, v]) => [k, v.n]), D.layout)}
     <span class="ams-lbl">Yazı karakteri takımı</span>${sel('adFset', Object.entries(FSETS).map(([k, v]) => [k, v[2]]), D.fset)}</div>
    <div class="ams-card"><h4>Yazılar</h4><div id="adFields">${fieldsHTML()}</div>
     <p style="margin:10px 0 0;color:var(--k-dim);font-size:11.5px;line-height:1.5">Boş bırakılan alan afişe girmez. Satır atlamak için Enter'a basın. Sığmayan yazı otomatik küçülür.</p></div>
    <div class="ams-card"><h4>Arka plan ve renkler</h4>${sel('adBg', BGS, D.bg)}
     <span class="ams-lbl">Desen sıklığı</span><div class="av-row"><input type="range" id="adDens" min="1" max="10" step="1" value="${D.dens}"><b id="adDensV">${D.dens}</b></div>
     <span class="ams-lbl">Renk paleti</span><div class="ad-pal" id="adPal">${PALS.map((p, i) => `<button type="button" data-k="${i}" title="${esc(p[0])}" class="${i === D.pal ? 'active' : ''}">${p.slice(1).map(c => `<i style="background:${c}"></i>`).join('')}</button>`).join('')}</div>
     <div class="ad-cols"><label>Zemin 1<input type="color" id="adC0" value="${D.c[0]}"></label><label>Zemin 2<input type="color" id="adC1" value="${D.c[1]}"></label><label>Vurgu<input type="color" id="adC2" value="${D.c[2]}"></label><label>Yazı<input type="color" id="adC3" value="${D.c[3]}"></label></div></div>
    <div class="ams-card"><h4>Konu görseli <small>isteğe bağlı · vektöre çevrilir</small></h4>
     <textarea class="ams-ta" id="adSubj" maxlength="800" placeholder="Afişin konusu: örn. gitar çalan bir rock grubu silueti, kahve fincanı, dağ manzarası, spor ayakkabı…"></textarea>
     <span class="ams-lbl">Çizim tarzı</span>${sel('adSStyle', Object.entries(SUBJ).map(([k, v]) => [k, v[0]]), D.subjStyle)}
     <button type="button" class="ams-go" id="adGen" style="margin-top:12px"><span>Konuyu üret ve vektöre çevir</span>${I('sparkles', 17)}</button>
     <button type="button" class="ams-btn" id="adUp" style="margin-top:8px;width:100%">${I('imagePlus', 14)} Kendi görselimi ekle</button><input type="file" id="adFile" accept="image/*" hidden>
     <div id="adQueue" style="display:grid;gap:8px;margin-top:10px"></div>
     <div id="adSubjCtl" hidden><span class="ams-lbl">Konu boyutu</span><div class="av-row"><input type="range" id="adSc" min="30" max="160" step="1" value="${D.subjScale}"><b id="adScV">${D.subjScale}%</b></div>
      <span class="ams-lbl">Konu dikey kaydırma</span><div class="av-row"><input type="range" id="adDy" min="-30" max="30" step="1" value="${D.subjDy}"><b id="adDyV">${D.subjDy}</b></div>
      <button type="button" class="ams-btn" id="adNoSub" style="margin-top:8px">Konuyu kaldır</button></div></div>
   </div></div>
   <div>
    <div id="adBar"><div id="adStats">Çiziliyor…</div></div>
    <div id="adPrev"></div>
    <div id="adBar2" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
     <button type="button" class="ams-btn acc" data-x="svg">${I('download', 14)} SVG</button><button type="button" class="ams-btn" data-x="pdf">${I('download', 14)} PDF</button><button type="button" class="ams-btn" data-x="eps">${I('download', 14)} EPS</button><button type="button" class="ams-btn" data-x="dxf" title="Lazer kesim / CNC / AutoCAD">${I('download', 14)} DXF</button><button type="button" class="ams-btn" data-x="gal">${I('hdd', 14)} Galeriye kaydet</button>
    </div>
    <p id="adWarn" style="margin:10px 0 0;color:#fcd34d;font-size:12px;line-height:1.5" hidden></p>
    <p style="margin:10px 0 0;color:var(--k-dim);font-size:11.5px;line-height:1.5">Yazılar yazı tipinden ana hatlara çevrilir; dosya başka bilgisayarda yazı tipi kurulu olmadan da aynı görünür. Dikey geçişler ve dairesel geçişler vektörde kademeli bantlar olarak çizilir.</p>
   </div>
  </div></div>`;

  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  const resize = () => { const s = SIZES[D.size]; if (D.size === 'custom') { D.cw = parseFloat(String($('adCw').value).replace(',', '.')) || 297; D.ch = parseFloat(String($('adCh').value).replace(',', '.')) || 420; } else if (s[3]) { D.cw = s[3]; D.ch = s[4]; } else { D.cw = s[1]; D.ch = s[2]; } $('adCustom').hidden = D.size !== 'custom'; };
  on('adKind', 'change', e => { D.kind = e.target.value; $('adFields').innerHTML = fieldsHTML(); });
  on('adSize', 'change', e => { D.size = e.target.value; resize(); rebuild(0); });
  on('adCw', 'input', () => { resize(); rebuild(); }); on('adCh', 'input', () => { resize(); rebuild(); });
  on('adLayout', 'change', e => { D.layout = e.target.value; D.ov = {}; $('adFields').innerHTML = fieldsHTML(); rebuild(0); });
  on('adFset', 'change', e => { D.fset = e.target.value; D.ov = {}; $('adFields').innerHTML = fieldsHTML(); rebuild(0); });
  on('adBg', 'change', e => { D.bg = e.target.value; rebuild(0); });
  on('adDens', 'input', e => { D.dens = +e.target.value; $('adDensV').textContent = D.dens; rebuild(); });
  const syncCols = () => [0, 1, 2, 3].forEach(i => { $('adC' + i).value = D.c[i]; });
  on('adPal', 'click', e => { const b = e.target.closest('[data-k]'); if (!b) return; D.pal = +b.dataset.k; D.c = PALS[D.pal].slice(1); D.ov = Object.fromEntries(Object.entries(D.ov).map(([k, o]) => { const { color, ...rest } = o; return [k, rest]; })); [...$('adPal').children].forEach(x => x.classList.toggle('active', x === b)); syncCols(); $('adFields').innerHTML = fieldsHTML(); rebuild(0); });
  [0, 1, 2, 3].forEach(i => on('adC' + i, 'input', e => { D.c[i] = e.target.value; if (i === 3) { D.ov = Object.fromEntries(Object.entries(D.ov).map(([k, o]) => { const { color, ...rest } = o; return [k, rest]; })); } rebuild(); }));
  // yazı alanları (olay devri)
  on('adFields', 'input', e => {
   const t = e.target, f = t.closest('.ad-f')?.dataset.f; if (!f) return;
   if (t.dataset.t) D.txt[f] = t.value;
   else if (t.dataset.o) {
    const o = D.ov[f] = D.ov[f] || {}, k = t.dataset.o;
    o[k] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value;
    if (t.type === 'range') t.nextElementSibling.textContent = r2(+t.value);
   }
   rebuild();
  });
  on('adFields', 'click', e => { const b = e.target.closest('[data-k]'), f = e.target.closest('.ad-f')?.dataset.f; if (!b || !f) return; (D.ov[f] = D.ov[f] || {}).align = b.dataset.k; [...b.parentNode.children].forEach(x => x.classList.toggle('active', x === b)); rebuild(0); });
  on('adSStyle', 'change', e => { D.subjStyle = e.target.value; });
  on('adGen', 'click', genSubject);
  on('adUp', 'click', () => $('adFile').click());
  on('adFile', 'change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f || !/^image\//.test(f.type)) return; try { await useImage(URL.createObjectURL(f), f.name); } catch (er) { say(er.message); } });
  on('adSc', 'input', e => { D.subjScale = +e.target.value; $('adScV').textContent = D.subjScale + '%'; rebuild(); });
  on('adDy', 'input', e => { D.subjDy = +e.target.value; $('adDyV').textContent = D.subjDy; rebuild(); });
  on('adNoSub', 'click', () => { D.sub = null; paint(); rebuild(0); });
  on('adBar2', 'click', e => { const b = e.target.closest('[data-x]'); if (b) exportAs(b.dataset.x); });
  resize(); paint(); rebuild(0);
 }
 function paint() {
  if (!$('adGen')) return;
  $('adGen').disabled = D.busy; $('adGen').style.opacity = D.busy ? 0.6 : 1;
  $('adSubjCtl').hidden = !D.sub;
 }
 window.addEventListener('studio-ai-status', e => { D.online = !!e.detail?.online; });
 window.AIDesign = { build: () => build(), _state: D };
 let mounted = false;
 function tryMount() { const p = $('aiDesignPanel'); if (!p || mounted || !V()) return mounted; mounted = true; mount(p); const s = window.StudioAI?.getState?.(); if (s) D.online = !!s.online; return true; }
 if (!tryMount()) { const t = setInterval(() => { if (tryMount()) clearInterval(t); }, 400); }
})();
