// Ölçülü renk dili: nötr temayı korur, rengi yalnız anlam taşıdığı yerde kullanır.
//  · Seçim / odak / bırakma alanı → tek vurgu rengi (çelik mavisi)
//  · Durum bildirimleri → başarı yeşili, uyarı kehribarı, hata kırmızısı (sol şerit + ikon)
//  · Yıkıcı eylemler (Sil, Kalıcı sil) → kırmızı ton
//  · Depolama doluluğu → yeşil / kehribar / kırmızı
(function () {
  const css = document.createElement('style');
  css.id = 'studio-ui-accents';
  css.textContent = `
:root{--sel:#7fa7d6;--ok:#6fbf8e;--warn:#d9a54a;--bad:#e07a7a}
.card.selected{border-color:var(--sel)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--sel) 55%,transparent)!important;background:color-mix(in srgb,var(--sel) 13%,transparent)!important}
.grid:not(.list) .card.selected{border-color:color-mix(in srgb,var(--sel) 75%,transparent)!important;background:color-mix(in srgb,var(--sel) 10%,transparent)!important}
.selection-mark{background:var(--sel)!important;color:#0f1620!important}
.selection-box{border-color:var(--sel)!important;background:color-mix(in srgb,var(--sel) 14%,transparent)!important}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible{outline:2px solid var(--sel)!important;outline-offset:2px}
#drop:hover,.dropover{border-color:var(--sel)!important;background:color-mix(in srgb,var(--sel) 10%,transparent)!important;outline-color:var(--sel)!important}
#toast{border-left:4px solid #626d7c!important;padding-left:18px!important;max-width:min(560px,92vw)}
#toast.tone-ok{border-left-color:var(--ok)!important}
#toast.tone-warn{border-left-color:var(--warn)!important}
#toast.tone-bad{border-left-color:var(--bad)!important;background:#2a1f24!important}
#toast[class*=tone-]::before{display:inline-block;width:1.2em;margin-right:6px;font-weight:700}
#toast.tone-ok::before{content:'✓';color:var(--ok)}#toast.tone-warn::before{content:'!';color:var(--warn)}#toast.tone-bad::before{content:'✕';color:var(--bad)}
button.danger,.danger-item{color:#f0b4b4!important}
button.danger:hover,.danger-item:hover{background:#4a1f24!important;border-color:#a14a4a!important;color:#ffd9d9!important}
.context-menu .danger-item .ui-icon{color:var(--bad)!important}
#driveStorage progress{accent-color:var(--ok)}
#driveStorage progress.lvl-warn{accent-color:var(--warn)}
#driveStorage progress.lvl-bad{accent-color:var(--bad)}
`;
  document.head.append(css);

  // Bildirim tonunu metinden çıkarır (bildirimi üreten modüllere dokunmadan).
  const BAD = /(hata|başarısız|edilemedi|silinemedi|yüklenemedi|indirilemedi|kaydedilemedi|açılamadı|okunamadı|geçersiz|reddedildi|bulunamadı|izin yok|erişim yok|engellendi|zaman aşımı)/i;
  const WARN = /(çevrimdışı|bekleyin|sınır|uyarı|dikkat|kota|dolu|tekrar deneyin|onay bekl)/i;
  const OK = /(kaydedildi|silindi|yüklendi|tamamlandı|eklendi|indirildi|kopyalandı|taşındı|oluşturuldu|güncellendi|geri yüklendi|paylaşıldı|bağlandı|hazır)/i;
  function tone(el) {
    const t = el.textContent || '';
    el.classList.remove('tone-ok', 'tone-warn', 'tone-bad');
    const k = BAD.test(t) ? 'tone-bad' : WARN.test(t) ? 'tone-warn' : OK.test(t) ? 'tone-ok' : '';
    if (k) el.classList.add(k);
  }
  function watchToast() {
    const el = document.getElementById('toast'); if (!el) return;
    new MutationObserver(() => tone(el)).observe(el, { childList: true, characterData: true, subtree: true });
  }
  // Bağlam menüsünde silme satırlarını işaretler.
  const DEL = /^\s*(sil|kalıcı|çöpe|kaldır)/i;
  new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (!(n instanceof HTMLElement)) continue;
      const btns = n.matches?.('.context-menu') ? n.querySelectorAll('button') : n.closest?.('.context-menu') ? [n] : [];
      for (const b of btns) if (DEL.test(b.textContent || '')) b.classList.add('danger-item');
    }
  }).observe(document.body, { childList: true, subtree: true });
  // Depolama doluluğu rengi.
  function watchStorage() {
    const p = document.querySelector('#driveStorage progress'); if (!p) return false;
    const paint = () => { const v = +p.value || 0; p.classList.toggle('lvl-warn', v >= 75 && v < 90); p.classList.toggle('lvl-bad', v >= 90); };
    new MutationObserver(paint).observe(p, { attributes: true, attributeFilter: ['value'] }); paint(); return true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { watchToast(); watchStorage(); });
  else { watchToast(); if (!watchStorage()) setTimeout(watchStorage, 1500); }
})();
