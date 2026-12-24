// StudioDrive · Aktarım merkezi (FileZilla benzeri oturum günlüğü).
// Bu oturumda ne aktarıldığını gösterir: Kuyruktakiler / Aktarılamayanlar / Aktarılanlar.
// Kaynaklar: (1) tarayıcıdan yüklemeler (/api/upload-chunk istekleri izlenir), (2) sunucu işleri
// (/api/status yanıtındaki jobs: depolar arası aktarım, bağlantıdan yükleme, otomatik aktarım),
// (3) masaüstü uygulamasının bildirdiği indirmeler (window.StudioTransfers.report).
// Mevcut dosyalara dokunmaz; yalnız fetch ve uploadFiles sarmalanır. Liste sekme oturumu boyunca saklanır.
(() => {
  'use strict';
  if (window.StudioTransfers) return;
  const KEY = 'sd-transfers-v1', MAX = 600;
  const items = new Map();
  let tab = 'queue', paintTimer = 0, baselineDone = false;
  const baselineJobs = new Set();
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => { n = Number(n) || 0; return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB'; };
  const clock = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0'); };
  const srcName = (i) => { try { return (typeof src !== 'undefined' && src[i] && src[i].name) || 'Depolama'; } catch { return 'Depolama'; } };
  const FINAL = { done: 1, failed: 1, skipped: 1 };

  function load() {
    try {
      for (const it of JSON.parse(sessionStorage.getItem(KEY) || '[]')) {
        // Sayfa yenilendiyse yarım kalan tarayıcı yüklemeleri sürmüyordur.
        if (!FINAL[it.status] && it.dir !== 'srv') { it.status = 'failed'; it.error = it.error || 'Sayfa yenilendi; aktarım yarıda kaldı'; }
        items.set(it.id, it);
      }
    } catch { /* bozuk kayıt: boş başla */ }
  }
  function save() {
    try {
      let list = [...items.values()];
      if (list.length > MAX) { list = list.slice(list.length - MAX); items.clear(); for (const it of list) items.set(it.id, it); }
      sessionStorage.setItem(KEY, JSON.stringify(list));
    } catch { /* depolama kapalı / dolu: yalnız bellekte tut */ }
  }
  function upsert(id, patch) {
    let it = items.get(id);
    if (!it) { it = { id, name: '', dir: 'up', target: '', size: 0, done: 0, status: 'queued', error: '', t: Date.now() }; items.set(id, it); }
    const was = it.status;
    Object.assign(it, patch);
    if (it.status !== was) { it.t = Date.now(); if (it.status === 'active' && !it.t0) { it.t0 = Date.now(); it.b0 = it.done || 0; } }
    schedule();
    return it;
  }
  function schedule() { if (!paintTimer) paintTimer = setTimeout(() => { paintTimer = 0; save(); paint(); }, 150); }

  // ---------- Arayüz ----------
  const DIR = { up: ['↑', 'Yükleme'], down: ['↓', 'İndirme'], srv: ['⇄', 'Sunucu işi'] };
  const STATUS = { queued: 'Sırada', active: 'Aktarılıyor', done: 'Aktarıldı', failed: 'Aktarılamadı', skipped: 'Atlandı' };
  let root = null;
  function mount() {
    if (root) return true;
    const ops = document.getElementById('operations');
    if (!ops) return false;
    const style = document.createElement('style');
    style.textContent = `
#sdTx{margin:10px 0 6px;font-size:12px}
#sdTx .tx-tabs{display:flex;gap:4px;align-items:center;flex-wrap:wrap;border-bottom:1px solid rgba(128,140,160,.28);margin-bottom:0}
#sdTx .tx-tab{appearance:none;background:none;border:1px solid transparent;border-bottom:0;border-radius:7px 7px 0 0;padding:7px 12px;font:inherit;font-size:12px;color:inherit;opacity:.72;cursor:pointer;margin:0}
#sdTx .tx-tab[aria-selected="true"]{opacity:1;font-weight:700;border-color:rgba(128,140,160,.28);background:rgba(128,140,160,.12)}
#sdTx .tx-tab b{font-weight:600;opacity:.8;margin-left:4px}
#sdTx .tx-tab.bad b{color:#f87171;opacity:1}
#sdTx .tx-clear{margin-left:auto;appearance:none;background:none;border:1px solid rgba(128,140,160,.28);border-radius:6px;padding:4px 9px;font:inherit;font-size:11.5px;color:inherit;cursor:pointer;opacity:.8}
#sdTx .tx-wrap{max-height:300px;overflow:auto;border:1px solid rgba(128,140,160,.28);border-top:0;border-radius:0 0 8px 8px}
#sdTx table{width:100%;border-collapse:collapse;table-layout:fixed}
#sdTx th{position:sticky;top:0;text-align:left;font-weight:600;font-size:11.5px;padding:6px 8px;background:rgba(24,28,36,.96);color:#c9d3e0;border-bottom:1px solid rgba(128,140,160,.28);white-space:nowrap}
#sdTx td{padding:6px 8px;border-bottom:1px solid rgba(128,140,160,.14);vertical-align:top;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sdTx tr:last-child td{border-bottom:0}
#sdTx td.tx-name{font-weight:600}
#sdTx td.tx-num{text-align:right;font-variant-numeric:tabular-nums}
#sdTx .tx-err{display:block;white-space:normal;color:#f87171;font-weight:400;font-size:11.5px;margin-top:2px;overflow-wrap:anywhere}
#sdTx .tx-bar{display:block;height:4px;border-radius:3px;background:rgba(128,140,160,.25);margin-top:4px;overflow:hidden}
#sdTx .tx-bar i{display:block;height:100%;background:#3b82f6;border-radius:3px}
#sdTx .tx-empty{padding:16px;text-align:center;opacity:.6}
#sdTx .st-done{color:#4ade80}#sdTx .st-failed{color:#f87171}#sdTx .st-skipped{opacity:.7}
#sdTxSum{opacity:.85;font-weight:400}
#operations .queue-row:not(:has(button)){display:none}
@media(max-width:760px){#sdTx .tx-c-target,#sdTx .tx-c-time{display:none}}`;
    document.head.append(style);
    root = document.createElement('div'); root.id = 'sdTx';
    root.innerHTML = `<div class="tx-tabs" role="tablist" aria-label="Aktarım listeleri">
 <button type="button" class="tx-tab" role="tab" data-tab="queue">Kuyruktakiler<b data-n="queue">0</b></button>
 <button type="button" class="tx-tab" role="tab" data-tab="failed">Aktarılamayanlar<b data-n="failed">0</b></button>
 <button type="button" class="tx-tab" role="tab" data-tab="done">Aktarılanlar<b data-n="done">0</b></button>
 <button type="button" class="tx-clear" title="Bu sekmedeki bitmiş kayıtları listeden kaldırır (dosyalara dokunmaz)">Listeyi temizle</button>
</div><div class="tx-wrap" role="tabpanel"><table><colgroup><col><col style="width:92px"><col class="tx-c-target" style="width:26%"><col style="width:84px"><col style="width:150px"><col class="tx-c-time" style="width:70px"></colgroup>
<thead><tr><th>Dosya</th><th>Yön</th><th class="tx-c-target">Hedef</th><th style="text-align:right">Boyut</th><th>Durum</th><th class="tx-c-time">Saat</th></tr></thead><tbody></tbody></table></div>`;
    ops.before(root);
    root.querySelector('.tx-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) { tab = b.dataset.tab; paint(); return; }
      if (e.target.closest('.tx-clear')) { for (const [id, it] of items) if (FINAL[it.status] && bucket(it) === tab) items.delete(id); save(); paint(); }
    });
    const jc = document.getElementById('jobCount');
    if (jc && !document.getElementById('sdTxSum')) { const s = document.createElement('span'); s.id = 'sdTxSum'; jc.after(s); }
    return true;
  }
  const bucket = (it) => (it.status === 'done' ? 'done' : it.status === 'failed' || it.status === 'skipped' ? 'failed' : 'queue');
  function statusCell(it) {
    if (it.status === 'active') {
      const pct = it.size > 0 ? Math.min(100, Math.round(100 * (it.done || 0) / it.size)) : -1;
      let speed = '';
      if (it.t0 && it.done > (it.b0 || 0)) { const s = (Date.now() - it.t0) / 1000; if (s > 1) speed = ' · ' + fmt((it.done - (it.b0 || 0)) / s) + '/sn'; }
      return `<span>${pct >= 0 ? '%' + pct : 'Aktarılıyor'}${esc(speed)}</span>${pct >= 0 ? `<span class="tx-bar"><i style="width:${pct}%"></i></span>` : ''}`;
    }
    return `<span class="st-${it.status}">${STATUS[it.status] || esc(it.status)}</span>`;
  }
  function paint() {
    if (!mount()) return;
    const all = [...items.values()], n = { queue: 0, failed: 0, done: 0 };
    for (const it of all) n[bucket(it)]++;
    for (const b of root.querySelectorAll('[data-tab]')) { b.setAttribute('aria-selected', String(b.dataset.tab === tab)); b.classList.toggle('bad', b.dataset.tab === 'failed' && n.failed > 0); }
    for (const b of root.querySelectorAll('[data-n]')) b.textContent = n[b.dataset.n];
    const rows = all.filter((it) => bucket(it) === tab).sort((a, b) => (tab === 'queue' ? (a.status === 'active' ? -1 : 0) - (b.status === 'active' ? -1 : 0) || a.t - b.t : b.t - a.t));
    const body = root.querySelector('tbody');
    body.innerHTML = rows.length ? rows.map((it) => {
      const d = DIR[it.dir] || DIR.up;
      return `<tr><td class="tx-name" title="${esc(it.name)}">${esc(it.name)}${it.error ? `<span class="tx-err">${esc(it.error)}</span>` : ''}</td><td title="${d[1]}">${d[0]} ${d[1]}</td><td class="tx-c-target" title="${esc(it.target)}">${esc(it.target)}</td><td class="tx-num">${it.size ? fmt(it.size) : it.done ? fmt(it.done) : '—'}</td><td>${statusCell(it)}</td><td class="tx-c-time">${clock(it.t)}</td></tr>`;
    }).join('') : `<tr><td colspan="6" class="tx-empty">${tab === 'queue' ? 'Bekleyen ya da süren aktarım yok.' : tab === 'failed' ? 'Bu oturumda aktarılamayan dosya yok.' : 'Bu oturumda henüz aktarılan dosya yok.'}</td></tr>`;
    const sum = document.getElementById('sdTxSum');
    if (sum) { const act = all.filter((it) => it.status === 'active').length; sum.textContent = ' · bu oturum: ' + (act ? act + ' aktarılıyor, ' : '') + n.done + ' aktarıldı' + (n.failed ? ', ' + n.failed + ' aktarılamadı' : ''); }
  }

  // ---------- Yüklemeler: uploadFiles + /api/upload-chunk ----------
  let batchSeq = 0;
  const findUpload = (source, relPath, uid) => {
    const byUid = items.get('u:' + uid); if (byUid) return byUid;
    let hit = null; const base = relPath.split('/').pop();
    for (const it of items.values()) {
      if (it.dir !== 'up' || it.status !== 'queued' || it.source !== source) continue;
      if (it.rel === relPath) return it;
      if (!hit && it.rel && it.rel.split('/').pop() === base) hit = it;   // çakışmada “farklı adla kaydet” klasör yolunu korur
    }
    return hit;
  };
  function wrapUpload() {
    if (typeof uploadFiles !== 'function' || uploadFiles.__sdTx) return;
    const inner = uploadFiles;
    const wrapped = function (list, source, folder) {
      const s = source === undefined ? (typeof selected !== 'undefined' ? selected : 0) : source;
      const f = folder === undefined ? (typeof path !== 'undefined' ? path : '') : folder;
      const batch = ++batchSeq, ids = [];
      let files = []; try { files = Array.from(list); } catch { /* liste değil */ }
      for (const file of files) {
        const rel = (f ? f + '/' : '') + (file.webkitRelativePath || file.name), id = 'q:' + Date.now().toString(36) + ':' + batch + ':' + ids.length;
        ids.push(id);
        upsert(id, { name: file.name, dir: 'up', source: Number(s), rel, target: srcName(s) + (f ? ' / ' + f : ''), size: file.size || 0, done: 0, status: 'queued' });
      }
      const settle = () => { for (const id of ids) { const it = items.get(id); if (!it) continue; if (it.status === 'queued') upsert(id, { status: 'skipped', error: 'Yüklenmedi (atlandı ya da vazgeçildi)' }); else if (it.status === 'active') upsert(id, { status: 'failed', error: it.error || 'Aktarım tamamlanmadı' }); } };
      let out;
      try { out = inner.call(this, list, source, folder); } catch (e) { settle(); throw e; }
      if (out && typeof out.then === 'function') out.then(settle, settle); else settle();
      return out;
    };
    wrapped.__sdTx = true;
    uploadFiles = wrapped;   // eslint-disable-line no-global-assign
  }
  async function trackChunk(u, init, run) {
    const source = Number(u.searchParams.get('source')) || 0, rel = u.searchParams.get('path') || '', uid = u.searchParams.get('id') || rel;
    const offset = Number(u.searchParams.get('offset')) || 0, final = u.searchParams.get('final') === '1';
    const chunk = init && init.body && typeof init.body.size === 'number' ? init.body.size : 0;
    let it = findUpload(source, rel, uid);
    if (it && it.id !== 'u:' + uid) { items.delete(it.id); it.id = 'u:' + uid; items.set(it.id, it); }
    const folder = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
    it = upsert('u:' + uid, { name: rel.split('/').pop(), dir: 'up', source, rel, target: srcName(source) + (folder ? ' / ' + folder : ''), status: 'active', done: offset, error: '' });
    try {
      const r = await run();
      if (r.ok) upsert(it.id, final ? { status: 'done', done: offset + chunk, size: Math.max(it.size || 0, offset + chunk) } : { done: offset + chunk });
      else { let m = 'HTTP ' + r.status; try { m = (await r.clone().json()).error || m; } catch { /* gövde JSON değil */ } upsert(it.id, { status: 'failed', error: m }); }
      return r;
    } catch (e) { upsert(it.id, { status: 'failed', error: 'Bağlantı kesildi' + (e && e.message ? ': ' + e.message : '') }); throw e; }
  }

  // ---------- Sunucu işleri: /api/status ----------
  const JOB = { running: 'active', queued: 'queued', done: 'done', error: 'failed', interrupted: 'failed' };
  function takeJobs(d) {
    if (!d || !Array.isArray(d.jobs)) return;
    for (const j of d.jobs) {
      if (!j || j.id == null) continue;
      const st = JOB[j.status] || 'queued', id = 'j:' + j.id;
      if (!baselineDone) { if (FINAL[st]) baselineJobs.add(id); }    // oturumdan önce bitmiş işler listeye girmez
      if (baselineJobs.has(id) && !items.has(id)) continue;
      const cur = items.get(id), patch = { name: String(j.title || 'Sunucu işi'), dir: 'srv', target: 'Sunucuda', status: st, error: j.error ? String(j.error) : (j.status === 'interrupted' ? 'Kesildi' : '') };
      if (st === 'done') patch.size = Number(j.bytes) || (cur && cur.size) || 0; else patch.done = Number(j.bytes) || 0;
      if (!cur || cur.status !== patch.status || cur.done !== patch.done || cur.error !== patch.error) upsert(id, patch);
    }
    baselineDone = true;
  }

  // ---------- fetch sarmalayıcı ----------
  const nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    let u = null;
    try { u = new URL(typeof input === 'string' ? input : input && input.url, location.href); } catch { /* adres okunamadı */ }
    if (!u || u.origin !== location.origin) return nativeFetch.apply(this, arguments);
    if (u.pathname === '/api/upload-chunk') return trackChunk(u, init, () => nativeFetch.apply(this, arguments));
    if (u.pathname === '/api/status') {
      return nativeFetch.apply(this, arguments).then((r) => { if (r.ok) r.clone().json().then(takeJobs).catch(() => {}); return r; });
    }
    return nativeFetch.apply(this, arguments);
  };

  // ---------- Dış arayüz (masaüstü uygulaması indirmeleri buradan bildirir) ----------
  window.StudioTransfers = {
    report(x) {
      if (!x || x.id == null) return;
      const p = {};
      for (const k of ['name', 'target', 'error']) if (typeof x[k] === 'string') p[k] = x[k].slice(0, 400);
      for (const k of ['size', 'done']) if (Number.isFinite(Number(x[k]))) p[k] = Math.max(0, Number(x[k]));
      if (['up', 'down', 'srv'].includes(x.dir)) p.dir = x.dir;
      if (STATUS[x.status]) p.status = x.status;
      upsert('d:' + String(x.id).slice(0, 80), p);
    },
    list: () => [...items.values()].map((it) => ({ ...it })),
    show(name) { if (['queue', 'failed', 'done'].includes(name)) tab = name; const d = root && root.closest('details'); if (d) d.open = true; paint(); },
  };

  load();
  const start = () => { wrapUpload(); paint(); };
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
  // Sonradan yüklenen betikler uploadFiles'ı yeniden tanımlarsa sarmalayıcıyı koru; hız göstergesini tazele.
  setInterval(() => { wrapUpload(); if ([...items.values()].some((it) => it.status === 'active')) paint(); }, 1500);
})();
