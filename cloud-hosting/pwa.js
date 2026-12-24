(() => {
  let promptEvent;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); promptEvent = event; update(); });
  window.addEventListener('appinstalled', () => { promptEvent = null; update(true); });
  function update(installed = false) {
    document.querySelectorAll('[data-pwa-install]').forEach(button => {
      button.textContent = installed || standalone() ? 'Uygulama ve kısayollar' : 'Uygulamayı yükle';
    });
    const native = document.getElementById('pwaNativeInstall');
    if (native) native.hidden = !promptEvent || standalone();
  }
  function showHelp() {
    let dialog = document.getElementById('pwaInstallDialog');
    if (!dialog) {
      dialog = document.createElement('dialog'); dialog.id = 'pwaInstallDialog';
      dialog.innerHTML = '<button type="button" class="pwa-close" aria-label="Kapat">×</button><h2>StudioDrive uygulaması</h2><p>StudioDrive’ı ayrı pencerede açmak için bu siteyi uygulama olarak yükleyin. Sağ tık Windows eklentisi ayrı bir kurulumdur.</p><div id="desktopAppBox" hidden><h3>Masaüstü uygulaması</h3><div id="desktopAppLinks"></div><p class="pwa-note">İndirilen dosyanın SHA-256 özeti burada yazanla aynı olmalı.</p></div><button id="pwaNativeInstall" type="button">Bilgisayara / telefona yükle</button><p id="pwaInstallStatus" role="status"></p><h3>Windows · Edge veya Chrome</h3><ol><li>Yükleme düğmesini veya adres çubuğundaki uygulama yükleme simgesini kullanın.</li><li>Düğme görünmezse Edge’de <b>⋯ → Diğer araçlar → Uygulamalar → Bu siteyi uygulama olarak yükle</b>; Chrome’da <b>⋮ → Yayınla, kaydet ve paylaş → Sayfayı uygulama olarak yükle</b> yolunu kullanın.</li><li>Kurulumdan sonra uygulamayı açın. Windows görev çubuğundaki StudioDrive simgesine sağ tıklayıp <b>Görev çubuğuna sabitle</b> seçin.</li><li>Masaüstü kısayolu için Edge’de <b>edge://apps</b> veya Chrome’da <b>chrome://apps</b> ekranından StudioDrive’ın kısayol seçeneklerini açın.</li></ol><h3>iPhone / iPad ve Android</h3><p>Safari: <b>Paylaş → Ana Ekrana Ekle → Web Uygulaması Olarak Aç</b>. Android Chrome: <b>⋮ → Uygulamayı yükle / Ana ekrana ekle</b>.</p><p>Kurulum ve görev çubuğu onayını tarayıcı/Windows verir. Dosyalar çevrimiçi çalışır; uygulama kurulması NAS köprüsünü bilgisayar kapalıyken çalıştırmaz.</p>';
      dialog.querySelector('.pwa-close').onclick = () => dialog.close();
      dialog.querySelector('#pwaNativeInstall').onclick = async () => {
        if (!promptEvent) return;
        const pending = promptEvent; promptEvent = null; update();
        try { await pending.prompt(); const result = await pending.userChoice;
          document.getElementById('pwaInstallStatus').textContent = result.outcome === 'accepted' ? 'Tarayıcı kurulum isteğini kabul etti. Açılan uygulamayı görev çubuğuna sabitleyebilirsiniz.' : 'Kurulum iptal edildi. Tarayıcı menüsünden tekrar yükleyebilirsiniz.';
        } catch { document.getElementById('pwaInstallStatus').textContent = 'Tarayıcı menüsündeki uygulama yükleme seçeneğini kullanın.'; }
      };
      document.body.append(dialog);
    }
    update(); dialog.showModal(); loadDesktopApps();
  }
  // 2.17.5: masaüstü uygulaması kurulum dosyaları (yalnız giriş yapmış kullanıcıya; dosyası olmayan sistem gizli)
  async function loadDesktopApps() {
    const box = document.getElementById('desktopAppBox'), links = document.getElementById('desktopAppLinks'); if (!box || !links) return;
    try {
      const r = await fetch('/api/app-download-info', { credentials: 'same-origin', cache: 'no-store' }); if (!r.ok) { box.hidden = true; return; }
      const info = await r.json(); const names = { win: 'Windows için indir (.exe)', mac_arm64: 'Mac için indir · Apple Silicon (M1 ve sonrası)', mac_x64: 'Mac için indir · Intel', mac: 'Mac için indir (.dmg)' };
      const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const rows = ['win', 'mac_arm64', 'mac_x64', 'mac'].filter(os => info && info[os]).map(os => { const e = info[os];
        return '<div class="pwa-app"><a class="pwa-download" href="/api/app-download?os=' + os + '" download="' + esc(e.file) + '">' + names[os] + '</a><small>' + esc(e.file) + (e.version ? ' · sürüm ' + esc(e.version) : '') + ' · ' + (e.size / 1048576).toFixed(1).replace('.', ',') + ' MB' + (e.sha256 ? '<br>SHA-256: <code>' + esc(e.sha256) + '</code>' : '') + '</small></div>'; });
      links.innerHTML = rows.join(''); box.hidden = !rows.length;
    } catch { box.hidden = true; }
  }
  function init() {
    const style = document.createElement('style');
    style.textContent = '#pwaInstallDialog{width:min(560px,calc(100vw - 28px));max-height:85vh;overflow:auto;background:#171d27;color:#e0e5ee;border:1px solid #3d4655;border-radius:14px;padding:24px;font:13px/1.65 system-ui}#pwaInstallDialog::backdrop{background:#080b11aa}#pwaInstallDialog button{width:auto;background:#303b49;color:#eef2f7;border:1px solid #596779;border-radius:8px;padding:8px 12px;cursor:pointer}#pwaInstallDialog .pwa-close{float:right;width:32px;height:32px;padding:0;font-size:22px;line-height:1;margin:0}#pwaInstallDialog h2{font-size:20px;margin:0 40px 14px 0}#pwaInstallDialog h3{font-size:14px;margin:18px 0 6px}#pwaInstallDialog li{margin:8px 0}#pwaInstallDialog [hidden]{display:none!important}#pwaInstallDialog .pwa-app{margin:8px 0 12px}#pwaInstallDialog .pwa-download{display:inline-block;background:#2f63c9;color:#fff;border:1px solid #3a6fd8;border-radius:8px;padding:8px 14px;text-decoration:none;margin-bottom:4px}#pwaInstallDialog .pwa-app small{display:block;color:#9aa5b5;font-size:11px}#pwaInstallDialog code{overflow-wrap:anywhere;font-size:10.5px}#pwaInstallDialog .pwa-note{color:#9aa5b5;font-size:11.5px}[data-pwa-install]{display:block;width:100%;text-align:left;font-size:11px;padding:8px 10px;margin:8px 0;background:#202833;color:#e0e5ee;border:1px solid #3c4758;border-radius:8px;cursor:pointer}';
    document.head.append(style);
    const button = document.createElement('button'); button.type = 'button'; button.dataset.pwaInstall = ''; button.onclick = showHelp;
    const sidebar = document.querySelector('aside');
    if (sidebar) sidebar.insertBefore(button, sidebar.querySelector('.account-bar') || sidebar.querySelector('.aside-bottom'));
    else document.querySelector('.box')?.append(button);
    update();
    if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js', {scope:'/',updateViaCache:'none'}).catch(() => {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true}); else init();
})();
