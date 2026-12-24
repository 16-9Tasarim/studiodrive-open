// StudioDrive sayfasındaki sürüklemeleri izler. Sayfa kendi sürükleme verisini
// ('application/x-studiodrive') yazdıktan sonra buraya düşer; uygulama içi taşıma aynen çalışır.
// Ek olarak sürüklemeye benzersiz bir bağlantı eklenir: Explorer bunu bırakılan klasöre küçük bir
// kısayol olarak yazar, ana süreç o kısayolu bulup dosyaları tam o klasöre indirir.
const { ipcRenderer } = require('electron');

let activeId = null;

window.addEventListener('dragstart', (e) => {
  activeId = null;
  let raw = '';
  try { raw = e.dataTransfer.getData('application/x-studiodrive'); } catch { return; }
  if (!raw) return;
  let items;
  try { items = JSON.parse(raw).items; } catch { return; }
  if (!Array.isArray(items) || !items.length) return;
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  try {
    e.dataTransfer.clearData('DownloadURL');
    e.dataTransfer.setData('text/uri-list', location.origin + '/?studiodrive-birak=' + id);
    e.dataTransfer.effectAllowed = 'all';
  } catch { return; }
  activeId = id;
  ipcRenderer.send('sd-drag-start', {
    id,
    items: items.map((x) => ({ source: Number(x.source) || 0, path: String(x.path || ''), name: String(x.name || ''), dir: !!x.dir })),
  });
});

window.addEventListener('dragend', () => {
  if (!activeId) return;
  ipcRenderer.send('sd-drag-end', { id: activeId });
  activeId = null;
});
