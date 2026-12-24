// 2.11: “Bilgisayarlar” kaynağı — yönetici için bilgisayar eşleştirme penceresi ve disk doluluk paneli.
(() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const bytes = n => { if (n == null) return '?'; const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']; let i = 0; while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; } return n.toLocaleString('tr-TR', { maximumFractionDigits: i > 1 ? 1 : 0 }) + ' ' + u[i]; };
 const say = m => (typeof window.toast === 'function' ? window.toast(m) : alert(m));
 const call = (route, body) => (typeof api === 'function' ? api('/api/' + route, body ? { method: 'POST', body: JSON.stringify(body) } : undefined) : Promise.reject(new Error('Uygulama yüklenmedi.')));
 const bar = s => { const pct = s.total ? Math.min(100, (s.used || 0) / s.total * 100) : null; const tone = pct >= 95 ? '#f87171' : pct >= 85 ? '#f5c451' : '#63baa0';
  return `<div class="pcs-share"><div class="pcs-row"><b>${esc(s.name)}</b><small>${s.kind === 'disk' ? 'Disk' : 'Klasör'}${s.readonly ? ' · salt okunur' : ''}${s.online === false ? ' · takılı değil' : ''}</small></div>${pct == null ? '' : `<div class="pcs-bar"><i style="width:${pct.toFixed(1)}%;background:${tone}"></i></div><small>${bytes(s.used)} / ${bytes(s.total)} dolu · ${bytes(s.free ?? (s.total - s.used))} boş</small>`}</div>`; };

 const css = document.createElement('style');
 css.textContent = `#pcDialog{max-width:620px;width:calc(100vw - 32px)}#pcDialog h2{margin-top:0}#pcDialog .pcs-dev{border:1px solid #ffffff1a;border-radius:10px;padding:10px 12px;margin:8px 0}
#pcDialog .pcs-head{display:flex;align-items:center;gap:8px;justify-content:space-between}#pcDialog .pcs-dot{width:8px;height:8px;border-radius:50%;display:inline-block;margin-right:6px;background:#6b7280}#pcDialog .pcs-dot.on{background:#4ade80}
.pcs-share{margin:8px 0 0}.pcs-row{display:flex;justify-content:space-between;gap:8px;align-items:baseline}.pcs-row small,.pcs-share>small{color:#8f9db1;font-size:11px}.pcs-bar{height:6px;border-radius:4px;background:#303b49;overflow:hidden;margin:4px 0 2px}.pcs-bar i{display:block;height:100%}
#pcDialog code{display:block;white-space:pre-wrap;word-break:break-all;background:#0b0d12;border:1px solid #ffffff1a;border-radius:8px;padding:8px 10px;font-size:12px;margin:6px 0;user-select:all}
#pcDialog .pcs-key{font-family:ui-monospace,monospace;font-size:13px;width:100%;box-sizing:border-box}#pcDialog .pcs-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
#pcStorage{margin:0 0 12px;padding:0 0 10px;border-bottom:1px solid #ffffff15;font-size:11px}#pcStorage strong{font-size:11px;color:#d7dfe9}#pcStorage .pcs-dev-t{color:#c0ccd9;margin-top:8px;font-weight:600}#pcStorage[hidden]{display:none!important}`;
 document.head.append(css);

 // ---------------------------------------------------------------- doluluk paneli (sol alt, Bilgisayarlar seçiliyken)
 const panel = document.createElement('section'); panel.id = 'pcStorage'; panel.hidden = true;
 panel.title = 'Bilgisayarların paylaştığı disklerin doluluğu. Kapalı bilgisayarlar listelenmez.';
 document.querySelector('.aside-bottom')?.prepend(panel);
 let lastPaint = 0;
 async function showStorage(force) {
  const s = typeof src !== 'undefined' ? src[selected] : null;
  const on = !window.isHomeView && s?.provider === 'pcbridge'; panel.hidden = !on; if (!on) return;
  if (!force && Date.now() - lastPaint < 20000) return;
  try {
   const d = await (typeof api === 'function' ? api('/api/storage?source=' + selected) : Promise.reject());
   const by = {}; for (const r of d.shares || []) (by[r.device] ||= []).push(r);
   panel.innerHTML = '<strong>Bilgisayar diskleri</strong>' + (Object.keys(by).length ? Object.entries(by).map(([dev, rows]) => `<div class="pcs-dev-t">${esc(dev)}</div>` + rows.filter(r => r.total != null).map(bar).join('')).join('') : '<p style="color:#8f9db1;margin:4px 0">Şu an açık bilgisayar yok.</p>');
   lastPaint = Date.now();
  } catch { panel.innerHTML = '<strong>Bilgisayar diskleri</strong><p style="color:#8f9db1;margin:4px 0">Doluluk okunamadı.</p>'; }
 }
 if (typeof load === 'function') { const prev = load; load = async function (...a) { void showStorage(true); return prev.apply(this, a); }; }
 setInterval(() => { if (!document.hidden) void showStorage(false); }, 30000);

 // ---------------------------------------------------------------- eşleştirme penceresi (yönetici)
 const dlg = document.createElement('dialog'); dlg.id = 'pcDialog';
 dlg.innerHTML = `<button type="button" class="pcs-close" style="float:right" aria-label="Kapat">×</button><h2>Bilgisayar bağla</h2>
 <p class="hint">Bağlanan bilgisayar seçtiğiniz disk ve klasörleri <b>Bilgisayarlar</b> bölümünde yerinde, canlı paylaşır; doluluk görünür. Bilgisayar kapalıyken listede görünmez. Her bilgisayarın kendi anahtarı vardır; kaldırınca bağlantısı hemen kesilir.</p>
 <div id="pcList"></div>
 <h3 style="margin-bottom:4px">Yeni bilgisayar</h3>
 <div class="pcs-actions"><input id="pcName" placeholder="Ad (ör. AI PC, Ofis-PC1)" maxlength="40" style="flex:1;min-width:180px"><button type="button" id="pcPairBtn">Anahtar üret</button></div>
 <div id="pcKeyBox" hidden></div>`;
 document.body.append(dlg);
 dlg.querySelector('.pcs-close').onclick = () => dlg.close();
 dlg.addEventListener('close', () => { $('pcKeyBox').hidden = true; $('pcKeyBox').innerHTML = ''; });

 async function renderDevices() {
  const box = $('pcList'); box.innerHTML = '<p class="hint">Yükleniyor…</p>';
  try {
   const rows = await call('pc-devices');
   box.innerHTML = rows.length ? rows.map(d => `<div class="pcs-dev"><div class="pcs-head"><div><span class="pcs-dot ${d.online ? 'on' : ''}"></span><b>${esc(d.name)}</b> <small style="color:#8f9db1">${d.online ? 'açık' : 'kapalı'}${d.os ? ' · ' + esc(d.os) : ''}${d.seen && !d.online ? ' · son görülme ' + new Date(d.seen * 1000).toLocaleString('tr-TR') : ''}</small></div><button type="button" data-rm="${esc(d.id)}" data-nm="${esc(d.name)}">Kaldır</button></div>${d.shares.length ? d.shares.map(bar).join('') : '<p class="hint" style="margin:6px 0 0">Henüz paylaşım eklenmemiş.</p>'}</div>`).join('') : '<p class="hint">Henüz bağlı bilgisayar yok.</p>';
   box.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => {
    const ok = window.studioConfirm ? await window.studioConfirm(`“${b.dataset.nm}” bağlantısı kaldırılsın mı? Dosyalara dokunulmaz; bilgisayar sitede görünmez olur.`) : confirm('Kaldırılsın mı?');
    if (!ok) return; try { await call('pc-unpair', { id: b.dataset.rm }); say('Bilgisayar bağlantısı kaldırıldı.'); renderDevices(); } catch (e) { say(e.message); }
   });
  } catch (e) { box.innerHTML = `<p class="hint">${esc(e.message)}</p>`; }
 }
 $('pcPairBtn').onclick = async () => {
  const name = $('pcName').value.trim(); if (!name) return say('Bilgisayara bir ad verin.');
  const b = $('pcPairBtn'); b.disabled = true;
  try {
   const r = await call('pc-pair', { name });
   const box = $('pcKeyBox'); box.hidden = false;
   box.innerHTML = `<p><b>${esc(r.name)}</b> için anahtar (yalnız şimdi gösterilir):</p><input class="pcs-key" readonly value="${esc(r.key)}">
    <div class="pcs-actions"><button type="button" id="pcCopy">Anahtarı kopyala</button></div>
    <p style="margin-bottom:2px"><b>AI PC (Mac)</b> — StudioDrive klasöründe Terminal:</p><code>cd /Volumes/StudioAI/AI/StudioDrive && zsh scripts/macos/install-pc-share.sh</code><p class="hint" style="margin-top:0">Yol sorulunca örn. <b>/Volumes/StudioAI</b> yazın (ya da diski Finder’dan Terminal’e sürükleyin); bitirmek için boş Enter.</p>
    <p style="margin-bottom:2px"><b>Windows</b> — <i>windows-pc-share</i> klasöründe <b>Kur.cmd</b>’yi çalıştırın.</p>
    <p class="hint">Kurulum anahtarı sorar: kopyaladığınız anahtarı <b>⌘V / Ctrl+V</b> ile yapıştırıp <b>Enter</b>’a basın. Güvenlik için yapıştırılan anahtar ekranda <b>görünmez</b>; bu normaldir. Doğru alınınca son 4 hanesi (<b>…${esc(r.key.slice(-4))}</b>) gösterilir. Sonra paylaşmak istediğiniz diskleri / klasörleri seçin. Klasörü Windows’ta <b>Paylas.cmd</b> üzerine sürükleyerek de ekleyebilirsiniz.</p>`;
   $('pcCopy').onclick = async () => { try { await navigator.clipboard.writeText(r.key); say('Anahtar kopyalandı.'); } catch { box.querySelector('.pcs-key').select(); say('Anahtarı seçip kopyalayın.'); } };
   $('pcName').value = ''; renderDevices();
  } catch (e) { say(e.message); } finally { b.disabled = false; }
 };

 // “Diğer araçlar” menüsüne düğme: yalnız yöneticilerde görünür.
 const menu = document.querySelector('.tools-more>div');
 if (menu) {
  const btn = document.createElement('button'); btn.type = 'button'; btn.hidden = true;
  btn.innerHTML = (typeof svgIcon === 'function' ? svgIcon('folder') : '') + ' Bilgisayar bağla';
  btn.onclick = () => { dlg.showModal(); renderDevices(); };
  menu.prepend(btn);
  call('pc-devices').then(() => { btn.hidden = false; }).catch(() => {});
 }
 // Sol menüde “Depolama bağla”nın altında da görünür (yalnız yöneticiler).
 const store = document.querySelector('aside button[onclick="connection.showModal()"]');
 if (store) {
  const side = store.cloneNode(false); side.removeAttribute('onclick'); side.removeAttribute('id'); side.type = 'button'; side.hidden = true;
  side.style.marginTop = '6px';
  side.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg> Bilgisayar bağla';
  side.title = 'Bir bilgisayarın disklerini ya da klasörlerini siteye bağla (anahtar al)';
  side.onclick = () => { dlg.showModal(); renderDevices(); };
  store.after(side);
  call('pc-devices').then(() => { side.hidden = false; }).catch(() => {});
 }
})();
