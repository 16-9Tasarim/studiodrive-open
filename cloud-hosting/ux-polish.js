// Kullanım kolaylığı paketi (2.9.3):
//  · Seyrek kullanılan hızlı araçlar "Araçlar" menüsüne taşınır; araç satırı sadeleşir
//  · Seçim çubuğu yalnız kullanılabilir eylemleri gösterir; seçim yokken boş düğmeler gizlenir
//  · Ana dizinlerde boş "Hızlı Başlat" / "Son 10 işlem" bölümleri gizlenir; geliştirici notu kaldırılır
//  · Küçük resim boyutu kaydırıcısı (ızgara görünümleri), dosya adları iki satır
//  · Drive / NAS klasörlerinin üzerine gelince içerik önceden yüklenir
//  · Önizlemede ← → (ve ekrandaki oklar) ile aynı klasördeki önceki / sonraki dosya
(function () {
  const $ = id => document.getElementById(id);
  const css = document.createElement('style');
  css.id = 'studio-ux-polish';
  css.textContent = `
.selection-toolbar button:disabled{display:none!important}
.selection-toolbar.no-selection .selection-count{opacity:.0;width:0;overflow:hidden}
#grid:not(.list)[data-size]{grid-template-columns:repeat(auto-fill,minmax(var(--card-min,180px),1fr))!important}
#grid:not(.list) .card .name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal!important;overflow:hidden;text-overflow:clip;line-height:1.3;word-break:break-word}
.ux-size{display:inline-flex;align-items:center;gap:6px;margin:0 6px;color:#9aa5b4;font-size:11px}
.ux-size input{width:96px;accent-color:#7fa7d6}
#grid.list ~ * .ux-size,.ux-size.off{opacity:.35;pointer-events:none}
.ux-nav{position:absolute;top:50%;transform:translateY(-50%);width:42px;height:64px;border-radius:12px;border:1px solid #ffffff24;background:#0d1118cc;color:#e8edf3;display:flex;align-items:center;justify-content:center;font-size:26px;cursor:pointer;z-index:5;opacity:.75}
.ux-nav:hover{opacity:1;border-color:#7fa7d6}
.ux-nav.prev{left:8px}.ux-nav.next{right:8px}
#viewer{position:relative}
#viewer .ux-pos{position:absolute;bottom:14px;right:22px;font-size:11px;color:#8d98a8}
`;
  document.head.append(css);

  // 1) Hızlı araçları Araçlar menüsüne taşı
  function moveQuickTools() {
    const quick = document.querySelector('.quick-tools'), menu = document.querySelector('.tools-more > div');
    if (!quick || !menu) return false;
    [...quick.querySelectorAll('button')].forEach(b => menu.append(b));
    quick.remove();
    return true;
  }

  // 2) Seçim çubuğu
  function watchSelection() {
    const bar = document.querySelector('.selection-toolbar'), count = $('selectionCount');
    if (!bar || !count) return false;
    const paint = () => bar.classList.toggle('no-selection', /öğe seç/i.test(count.textContent || ''));
    new MutationObserver(paint).observe(count, { childList: true, characterData: true, subtree: true }); paint();
    return true;
  }

  // 3) Boş ana sayfa bölümleri + geliştirici notu
  function tidyHome() {
    const panel = $('homeOverview');
    if (panel) panel.querySelectorAll('.home-section').forEach(sec => { sec.hidden = !sec.querySelector('.home-entry'); });
    document.querySelectorAll('main > p.hint').forEach(p => { if (/hosting sürümü/i.test(p.textContent || '')) p.hidden = true; });
  }
  new MutationObserver(() => tidyHome()).observe(document.body, { childList: true, subtree: true });

  // 4) Küçük resim boyutu
  function addSizeSlider() {
    const va = document.querySelector('.view-actions'), g = $('grid');
    if (!va || !g || va.querySelector('.ux-size')) return !!va;
    const box = document.createElement('label');
    box.className = 'ux-size'; box.title = 'Küçük resim boyutu (ızgara görünümlerinde)';
    box.innerHTML = '<span>Boyut</span><input type="range" min="120" max="420" step="10" aria-label="Küçük resim boyutu">';
    const input = box.querySelector('input');
    const apply = v => { if (v) { g.dataset.size = '1'; g.style.setProperty('--card-min', v + 'px'); } else { delete g.dataset.size; g.style.removeProperty('--card-min'); } };
    let saved = 0; try { saved = +localStorage.getItem('studio-card-size') || 0; } catch {}
    input.value = saved || 200; apply(saved);
    input.addEventListener('input', () => { apply(+input.value); try { localStorage.setItem('studio-card-size', input.value); } catch {} });
    box.addEventListener('dblclick', () => { apply(0); try { localStorage.removeItem('studio-card-size'); } catch {} });
    const toggle = va.querySelector('.view-toggle'); (toggle || va).before(box);
    const paint = () => box.classList.toggle('off', g.classList.contains('list'));
    new MutationObserver(paint).observe(g, { attributes: true, attributeFilter: ['class'] }); paint();
    return true;
  }

  // 5) Klasör üzerine gelince ön yükleme (Drive / NAS)
  const warmed = new Set();
  function folderPathOf(card) {
    const name = card.dataset.folder; if (!name) return null;
    try { return (typeof path === 'string' && path ? path + '/' : '') + name; } catch { return null; }
  }
  document.addEventListener('pointerover', e => {
    const card = e.target.closest && e.target.closest('#grid .card[data-is-dir="true"]'); if (!card) return;
    let source, prov;
    try { source = selected; prov = src[source]?.provider || src[source]?.type; } catch { return; }
    if (!['google', 'nasbridge', 'pcbridge'].includes(prov)) return;
    const p = folderPathOf(card); if (p == null) return;
    const key = source + '|' + p; if (warmed.has(key)) return;
    clearTimeout(card._uxWarm);
    card._uxWarm = setTimeout(() => { warmed.add(key); setTimeout(() => warmed.delete(key), 25000); fetch('/api/list?source=' + source + '&path=' + encodeURIComponent(p), { credentials: 'same-origin' }).catch(() => {}); }, 160);
  });
  document.addEventListener('pointerout', e => { const card = e.target.closest && e.target.closest('#grid .card'); if (card) clearTimeout(card._uxWarm); });

  // 6) Önizlemede önceki / sonraki
  let current = null;
  document.addEventListener('click', e => {
    const card = e.target.closest && e.target.closest('#grid .card');
    if (card && card.dataset.isDir !== 'true') current = card;
  }, true);
  function fileCards() { return [...document.querySelectorAll('#grid .card')].filter(c => c.dataset.isDir !== 'true'); }
  function step(dir) {
    const v = $('viewer'); if (!v || !v.open) return;
    const list = fileCards(); if (!list.length) return;
    let i = current ? list.indexOf(current) : -1;
    if (i < 0) return;
    const next = list[(i + dir + list.length) % list.length]; if (!next || next === current) return;
    v.close(); current = next;
    next.scrollIntoView({ block: 'nearest' });
    setTimeout(() => next.click(), 0);
  }
  function decorateViewer() {
    const v = $('viewer'); if (!v || v.querySelector('.ux-nav')) return !!v;
    for (const [cls, ch, d, t] of [['prev', '‹', -1, 'Önceki · ←'], ['next', '›', 1, 'Sonraki · →']]) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ux-nav ' + cls; b.textContent = ch; b.title = t; b.setAttribute('aria-label', t);
      b.addEventListener('click', ev => { ev.stopPropagation(); step(d); }); v.append(b);
    }
    const pos = document.createElement('span'); pos.className = 'ux-pos'; v.append(pos);
    new MutationObserver(() => { if (!v.open) return; const list = fileCards(), i = current ? list.indexOf(current) : -1; pos.textContent = i >= 0 ? `${i + 1} / ${list.length}` : ''; v.querySelectorAll('.ux-nav').forEach(b => b.hidden = list.length < 2 || i < 0); }).observe(v, { attributes: true, attributeFilter: ['open'] });
    return true;
  }
  document.addEventListener('keydown', e => {
    const v = $('viewer'); if (!v || !v.open) return;
    if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  });

  // Modüller DOM'u sonradan kurduğu için birkaç kez dener.
  let tries = 0; const done = { q: false, s: false, z: false, v: false };
  (function boot() {
    done.q = done.q || moveQuickTools(); done.s = done.s || watchSelection(); done.z = done.z || addSizeSlider(); done.v = done.v || decorateViewer(); tidyHome();
    if (!(done.q && done.s && done.z && done.v) && ++tries < 40) setTimeout(boot, 250);
  })();
})();
