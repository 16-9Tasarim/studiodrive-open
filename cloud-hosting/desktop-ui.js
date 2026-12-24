(() => {
 const dialog = document.getElementById('desktopDialog');
 const style=document.createElement('style');style.textContent='#desktopDialog input[hidden]{display:none!important}';document.head.append(style);
 if (!dialog) return;
 dialog.querySelector('ol').innerHTML = '<li>Windows paketini indirip ZIP’i bir klasöre çıkarın.</li><li>Aşağıdaki <b>Eşleştirme kodu oluştur</b> düğmesine basın.</li><li><b>Kur.cmd</b> dosyasını çalıştırıp kodu yapıştırın. Kod 10 dakika geçerlidir ve bir kez kullanılır.</li>';
 const notes = dialog.querySelectorAll('p.hint');
 notes[notes.length - 1].textContent = 'Online sunucu ve Google Drive için Tailscale gerekmez. Cihaz izni 90 gün geçerlidir; bu panelden iptal edebilirsiniz. Çıkar işlemi yalnızca bu cihazın yüklediği ve değişmediği doğrulanan dosyaları çöp kutusuna taşır; boş klasörleri korur.';
 const button = document.getElementById('copySetupLink');
 button.textContent = 'Eşleştirme kodu oluştur';
 const code = document.createElement('input'); code.readOnly = true; code.hidden = true; code.setAttribute('aria-label','Tek kullanımlık Windows eşleştirme kodu'); code.style.cssText = 'width:100%;box-sizing:border-box;font-family:monospace;font-size:14px;margin-top:12px';
 const status = document.createElement('p'); status.className = 'hint'; status.setAttribute('role','status');
 button.parentElement.after(code, status);
 button.onclick = async () => {
  button.disabled = true;
  try { const result = await api('/api/desktop-issue',{method:'POST',body:'{}'}); code.hidden = false; code.value = result.code; code.focus(); code.select();
    try { await navigator.clipboard.writeText(result.code); status.textContent = 'Kod kopyalandı. Kur.cmd penceresine yapıştırın; 10 dakika geçerlidir.'; }
    catch { status.textContent = 'Kodu seçip kopyalayın; Kur.cmd penceresine yapıştırın. 10 dakika geçerlidir.'; }
  } catch(e) { status.textContent = e.message; } finally { button.disabled = false; }
 };
 dialog.addEventListener('close', () => { code.value = ''; code.hidden = true; status.textContent = ''; });
 document.getElementById('desktopButton').disabled = false;
})();
