// StudioDrive masaüstü uygulaması: web sürümünü (STUDIODRIVE_SERVER adresi) kendi penceresinde açar.
// Tarayıcıdan farkı: indirmelerde klasör sorar, "Bilgisayara kaydet…" Masaüstü gibi
// korumalı klasörlere de yazabilir, oturum uygulamada kalıcıdır.
const { app, BrowserWindow, Menu, shell, session, dialog, ipcMain, screen, net } = require('electron');
const { execFile, spawn } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { fileURLToPath } = require('url');

const SITE = process.env.STUDIODRIVE_SERVER || require('./package.json').studiodriveServer || 'https://drive.example.com';
const SITE_HOST = new URL(SITE).host;
// Google Drive bağlama akışı uygulama içinde kalabilsin diye izin verilen dış adresler.
const AUTH_HOSTS = [/(^|\.)google\.com$/, /(^|\.)googleusercontent\.com$/, /(^|\.)gstatic\.com$/];

const isSite = (u) => { try { return new URL(u).host === SITE_HOST; } catch { return false; } };
const isAuth = (u) => { try { const h = new URL(u).hostname; return AUTH_HOSTS.some((r) => r.test(h)); } catch { return false; } };
const isBlank = (u) => !u || u === 'about:blank';

// --- küçük ayar dosyası (son indirme klasörü, pencere boyutu) ---
const settingsFile = () => path.join(app.getPath('userData'), 'ayarlar.json');
let settings = {};
function loadSettings() { try { settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { settings = {}; } }
function saveSettings() { try { fs.writeFileSync(settingsFile(), JSON.stringify(settings)); } catch { /* yazılamazsa önemli değil */ } }

let win = null;

// --- Giriş: Google, uygulama içi pencerelerde oturum açmayı engelliyor. Bu yüzden giriş
// varsayılan tarayıcıda yapılır; site tek kullanımlık bir biletle studiodrive://login adresine
// döner, uygulama bileti (yalnız kendisinin bildiği doğrulayıcıyla) oturuma çevirir.
const PROTOCOL = 'studiodrive';
let loginVerifier = null;
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function startDesktopLogin() {
  loginVerifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(loginVerifier).digest());
  shell.openExternal(SITE + '/api/desktop-login-start?challenge=' + challenge);
  if (win && !win.isDestroyed()) win.loadFile(path.join(__dirname, 'login.html'));
}

function handleDeepLink(link) {
  let u;
  try { u = new URL(link); } catch { return; }
  if (u.protocol !== PROTOCOL + ':' || u.hostname !== 'login') return;
  const ticket = u.searchParams.get('ticket') || '';
  if (!/^[a-f0-9]{40}$/.test(ticket) || !loginVerifier || !win || win.isDestroyed()) return;
  const body = 'ticket=' + ticket + '&verifier=' + loginVerifier;
  loginVerifier = null;
  win.loadURL(SITE + '/api/desktop-login', {
    postData: [{ type: 'rawData', bytes: Buffer.from(body) }],
    extraHeaders: 'Content-Type: application/x-www-form-urlencoded',
  });
  if (win.isMinimized()) win.restore();
  win.focus();
}

// --- Sürükle-bırak ile bilgisayara indirme ---
// Sayfadan Explorer'a (Masaüstü dahil) sürüklenen öğeler bırakıldıkları klasöre indirilir.
// Explorer bırakma anında oraya küçük bir .url kısayolu yazar (preload.js bağlantıyı ekler);
// kısayol bulunursa silinir ve dosyalar o klasöre, klasör yapısı korunarak indirilir.
const pendingDrags = new Map();
let dragBusy = false;
const badName = /[<>:"\/\\|?*\x00-\x1f]/g;
const fixName = (n) => (String(n).replace(badName, '_').replace(/[. ]+$/, '') || '_');
const pageToast = (msg) => { if (win && !win.isDestroyed()) win.webContents.executeJavaScript('typeof toast==="function"&&toast(' + JSON.stringify(String(msg)) + ')').catch(() => {}); };

// Sitedeki Aktarım merkezine (transfer-center.js) indirme durumunu bildirir; panel yoksa sessizce geçer.
let txSeq = 0;
const txId = () => 'm' + Date.now().toString(36) + '-' + (++txSeq);
const txReport = (o) => { if (win && !win.isDestroyed()) win.webContents.executeJavaScript('window.StudioTransfers&&window.StudioTransfers.report(' + JSON.stringify(o) + ')').catch(() => {}); };

function freePath(dir, name, isFile) {
  if (!fs.existsSync(path.join(dir, name))) return path.join(dir, name);
  const dot = isFile ? name.lastIndexOf('.') : -1;
  const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; i < 10000; i++) { const p = path.join(dir, base + ' (' + i + ')' + ext); if (!fs.existsSync(p)) return p; }
  throw new Error('Uygun ad bulunamadı: ' + name);
}

// macOS: Finder bırakılan bağlantıyı .webloc dosyası olarak yazar. Masaüstü ve açık Finder
// pencerelerinin klasörlerinde (bir alt düzeyle birlikte) aranır. Finder pencerelerini okumak için
// macOS ilk seferde "StudioDrive, Finder'ı denetlemek istiyor" iznini sorar.
function findDropMarkerMac(id) {
  const script = 'set out to ""\ntell application "Finder"\nrepeat with w in (get every Finder window)\ntry\nset out to out & POSIX path of ((target of w) as alias) & linefeed\nend try\nend repeat\nend tell\nreturn out';
  return new Promise((resolve) => {
    execFile('/usr/bin/osascript', ['-e', script], { timeout: 15000, encoding: 'utf8' }, (err, stdout) => {
      const dirs = [app.getPath('desktop')].concat(err ? [] : String(stdout).split('\n').map((s) => s.trim()).filter(Boolean));
      const since = Date.now() - 120000, seen = new Set();
      const scan = (dir, deep) => {
        const key = path.resolve(dir);
        if (seen.has(key)) return '';
        seen.add(key);
        let entries = [];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return ''; }
        for (const e of entries) {
          if (!e.isFile() || !/\.(webloc|inetloc|url)$/i.test(e.name)) continue;
          const f = path.join(dir, e.name);
          try { const st = fs.statSync(f); if (st.mtimeMs > since && st.size < 65536 && fs.readFileSync(f, 'latin1').includes(id)) return f; } catch { /* okunamadı */ }
        }
        if (deep) for (const e of entries) { if (e.isDirectory() && !e.name.startsWith('.') && !/\.app$/i.test(e.name)) { const hit = scan(path.join(dir, e.name), false); if (hit) return hit; } }
        return '';
      };
      for (const d of dirs) { const hit = scan(d, true); if (hit) return resolve(hit); }
      resolve('');
    });
  });
}

function findDropMarker(id) {
  if (process.platform === 'darwin') return findDropMarkerMac(id);
  // Masaüstü ve açık Explorer pencerelerinin klasörlerinde (bir alt düzeyle birlikte) işaret kısayolunu arar.
  const script = [
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8",
    "$id='" + id + "'",
    "$dirs=@([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('CommonDesktopDirectory'))",
    "try{$sh=New-Object -ComObject Shell.Application;foreach($w in $sh.Windows()){try{$p=$w.Document.Folder.Self.Path;if($p -and (Test-Path -LiteralPath $p -PathType Container)){$dirs+=$p}}catch{}}}catch{}",
    "$since=(Get-Date).AddMinutes(-2)",
    "foreach($d in ($dirs|Select-Object -Unique)){",
    " $c=@(Get-ChildItem -LiteralPath $d -Filter *.url -File -ErrorAction SilentlyContinue)",
    " $c+=@(Get-ChildItem -LiteralPath $d -Directory -ErrorAction SilentlyContinue|ForEach-Object{Get-ChildItem -LiteralPath $_.FullName -Filter *.url -File -ErrorAction SilentlyContinue})",
    " foreach($f in $c){if($f.LastWriteTime -gt $since){try{if((Get-Content -LiteralPath $f.FullName -Raw) -like ('*'+$id+'*')){Write-Output $f.FullName;exit}}catch{}}}",
    "}",
  ].join('\n');
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, timeout: 15000, encoding: 'utf8' },
      (err, stdout) => resolve(err ? '' : String(stdout).trim().split(/\r?\n/)[0] || ''));
  });
}

async function siteJson(ses, url) {
  const r = await ses.fetch(SITE + url);
  if (!r.ok) { let m = 'HTTP ' + r.status; try { m = (await r.json()).error || m; } catch { /* gövde JSON değil */ } throw new Error(m); }
  return r.json();
}

async function downloadItems(items, destDir) {
  const ses = session.fromPartition('persist:studiodrive');
  const tasks = [], failed = [];
  let last = 0;
  const say = (m, force) => { const n = Date.now(); if (force || n - last > 800) { last = n; pageToast(m); } };
  async function walk(source, rel, dir) {
    const rows = await siteJson(ses, '/api/list?source=' + source + '&path=' + encodeURIComponent(rel));
    for (const r of rows || []) {
      const child = rel ? rel + '/' + r.name : r.name;
      if (r.dir) { const sub = path.join(dir, fixName(r.name)); fs.mkdirSync(sub, { recursive: true }); await walk(source, child, sub); }
      else tasks.push({ source, path: child, name: r.name, dir });
      if (tasks.length > 20000) throw new Error('Çok fazla dosya var (en fazla 20.000).');
      say('Klasörler taranıyor… ' + tasks.length + ' dosya');
    }
  }
  for (const it of items) {
    try {
      if (it.dir) { const sub = freePath(destDir, fixName(it.name), false); fs.mkdirSync(sub, { recursive: true }); await walk(it.source, it.path, sub); }
      else tasks.push({ source: it.source, path: it.path, name: it.name, dir: destDir });
    } catch (e) { failed.push(it.name + ' — ' + e.message); }
  }
  let done = 0, next = 0;
  const total = tasks.length;
  // İlk 600 dosya panelde "Kuyruktakiler"e düşer; fazlası sırası gelince görünür.
  tasks.forEach((t, i) => { t.tx = txId(); if (i < 600) txReport({ id: t.tx, name: t.name, dir: 'down', target: t.dir, status: 'queued' }); });
  async function copy(t) {
    const target = freePath(t.dir, fixName(t.name), true), part = target + '.sdindiriliyor';
    const r = await ses.fetch(SITE + '/api/file?source=' + t.source + '&path=' + encodeURIComponent(t.path));
    t.size = Number(r.headers.get('content-length')) || 0;
    txReport({ id: t.tx, name: t.name, dir: 'down', target: t.dir, size: t.size, done: 0, status: 'active' });
    if (!r.ok || !r.body) { let m = 'HTTP ' + r.status; try { m = (await r.json()).error || m; } catch { /* gövde JSON değil */ } throw new Error(m); }
    try { await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(part)); fs.renameSync(part, target); }
    catch (e) { try { fs.unlinkSync(part); } catch { /* yok */ } throw e; }
  }
  const worker = async () => {
    while (next < tasks.length) {
      const t = tasks[next++];
      try {
        await copy(t);
        txReport({ id: t.tx, name: t.name, dir: 'down', target: t.dir, size: t.size || 0, done: t.size || 0, status: 'done' });
      } catch (e) {
        failed.push(t.path + ' — ' + e.message);
        txReport({ id: t.tx, name: t.name, dir: 'down', target: t.dir, status: 'failed', error: String(e.message || e) });
      }
      done++;
      if (win && !win.isDestroyed()) win.setProgressBar(total ? done / total : -1);
      say('Bilgisayara indiriliyor… ' + done + ' / ' + total);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (win && !win.isDestroyed()) win.setProgressBar(-1);
  const where = '“' + path.basename(destDir) + '”';
  if (failed.length) say((total - Math.min(total, failed.length)) + ' dosya ' + where + ' klasörüne indirildi, ' + failed.length + ' öğe indirilemedi: ' + failed.slice(0, 3).join(' · ') + (failed.length > 3 ? ' …' : ''), true);
  else say(total + ' dosya ' + where + ' klasörüne indirildi', true);
}

function validItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 1000) return null;
  const out = [];
  for (const x of items) {
    const source = Number(x && x.source), p = String((x && x.path) || ''), name = String((x && x.name) || '');
    if (!Number.isInteger(source) || source < 0 || !p || !name) return null;
    if (p.split(/[\\/]/).some((s) => s === '..' || s === '.')) return null;
    out.push({ source, path: p, name, dir: !!(x && x.dir) });
  }
  return out;
}

async function finishDrag(id) {
  const drag = pendingDrags.get(id);
  pendingDrags.delete(id);
  if (!drag || !win || win.isDestroyed()) return;
  const cur = screen.getCursorScreenPoint(), b = win.getContentBounds();
  const inside = cur.x >= b.x && cur.x < b.x + b.width && cur.y >= b.y && cur.y < b.y + b.height;
  let marker = '';
  for (let i = 0; i < (inside ? 1 : 4) && !marker; i++) { if (i) await new Promise((r) => setTimeout(r, 500)); marker = await findDropMarker(id); }
  let destDir = '';
  if (marker) { destDir = path.dirname(marker); try { fs.unlinkSync(marker); } catch { /* silinemezse kısayol kalır */ } }
  else if (!inside) {
    // Bırakılan yer algılanamadı (Explorer dışı bir pencere ya da gezinti bölmesi): klasörü sor.
    const start = settings.downloadDir && fs.existsSync(settings.downloadDir) ? settings.downloadDir : app.getPath('desktop');
    const r = await dialog.showOpenDialog(win, { title: 'Bırakılan klasör algılanamadı · nereye indirilsin?', defaultPath: start, properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return;
    destDir = r.filePaths[0];
  } else return; // uygulama içine bırakıldı: sayfanın kendi taşıma/kopyalama işlemi
  if (dragBusy) { pageToast('Önceki indirme sürüyor'); return; }
  dragBusy = true;
  settings.downloadDir = destDir; saveSettings();
  try { await downloadItems(drag.items, destDir); } catch (e) { pageToast('İndirme başarısız: ' + e.message); } finally { dragBusy = false; }
}

function setupDragOut() {
  const fromApp = (e) => win && !win.isDestroyed() && e.sender === win.webContents && isSite(e.senderFrame ? e.senderFrame.url : '');
  ipcMain.on('sd-drag-start', (e, d) => {
    if (!fromApp(e) || !d || !/^[a-f0-9]{32}$/.test(String(d.id))) return;
    const items = validItems(d.items);
    pendingDrags.clear();
    if (items) pendingDrags.set(d.id, { items });
  });
  ipcMain.on('sd-drag-end', (e, d) => { if (fromApp(e) && d && pendingDrags.has(d.id)) finishDrag(d.id); });
}

// --- Sağ tık / Dock ile StudioDrive'a yükleme ---
// Windows: kurulum, dosya ve klasörlerin sağ tık menüsüne "StudioDrive'a yükle" ekler (--upload=<yol>).
// macOS: Finder'da "Birlikte Aç → StudioDrive" ya da öğeyi Dock simgesine bırakmak (open-file olayı).
// Öğeler uygulamada o an açık olan klasöre, sitenin kendi yükleme akışıyla (çakışma penceresi dahil) yüklenir.
const UPLOAD_ARG = '--upload=';
const MAX_UPLOAD_FILES = 5000;
let pendingUploads = [];
let uploadTimer = null;
let uploadAsking = false;

const uploadArgs = (argv) => argv.filter((a) => typeof a === 'string' && a.startsWith(UPLOAD_ARG)).map((a) => a.slice(UPLOAD_ARG.length).replace(/^"|"$/g, ''));

function queueUpload(paths) {
  for (const p of paths) { try { if (p && path.isAbsolute(p) && fs.existsSync(p)) pendingUploads.push(path.resolve(p)); } catch { /* geçersiz yol */ } }
  if (!pendingUploads.length) return;
  clearTimeout(uploadTimer);
  // Explorer çoklu seçimde her öğe için ayrı çağrı yapar; kısa süre bekleyip hepsini tek yüklemede topla.
  uploadTimer = setTimeout(runUpload, 900);
}

function collectUploadFiles(roots) {
  const out = [];
  const add = (abs, rel) => { if (out.length >= MAX_UPLOAD_FILES) throw new Error('Çok fazla dosya var (en fazla ' + MAX_UPLOAD_FILES + ').'); out.push({ abs, rel }); };
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.DS_Store' || e.name === 'Thumbs.db' || e.name === 'desktop.ini') continue;
      const abs = path.join(dir, e.name), r = rel + '/' + e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(abs, r); else if (e.isFile()) add(abs, r);
    }
  };
  for (const root of [...new Set(roots)]) {
    const st = fs.lstatSync(root);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) walk(root, path.basename(root)); else if (st.isFile()) add(root, path.basename(root));
  }
  return out;
}

const pageUploadState = () => win.webContents.executeJavaScript(
  '(()=>{try{if(typeof uploadFiles!=="function"||typeof src==="undefined"||!location.pathname)return null;' +
  'const s=src[selected]||{};return{home:!!window.isHomeView,source:selected,name:String(s.name||s.label||""),path:typeof path==="string"?path:""}}catch(e){return null}})()'
).catch(() => null);

async function runUpload() {
  if (uploadAsking) { uploadTimer = setTimeout(runUpload, 1500); return; }
  if (!win || win.isDestroyed() || win.webContents.isLoading()) { uploadTimer = setTimeout(runUpload, 1500); return; }
  const roots = pendingUploads; pendingUploads = [];
  if (!roots.length) return;
  uploadAsking = true;
  try {
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
    let list;
    try { list = collectUploadFiles(roots); } catch (e) { await dialog.showMessageBox(win, { type: 'warning', message: 'Yükleme başlatılamadı', detail: e.message }); return; }
    if (!list.length) { await dialog.showMessageBox(win, { type: 'info', message: 'Yüklenecek dosya bulunamadı', detail: 'Seçilen klasör boş.' }); return; }
    const total = list.reduce((n, f) => { try { return n + fs.statSync(f.abs).size; } catch { return n; } }, 0);
    const sizeText = total >= 1073741824 ? (total / 1073741824).toFixed(2) + ' GB' : (total / 1048576).toFixed(1) + ' MB';
    const what = roots.length === 1 ? '“' + path.basename(roots[0]) + '”' : roots.length + ' öğe';
    // Kullanıcı giriş yapana ve bir klasör açana kadar bekler (pencere kullanılabilir kalır), sonra onay sorar.
    const waitState = async (ok, hint) => {
      const until = Date.now() + 5 * 60 * 1000;
      let lastHint = 0;
      while (Date.now() < until) {
        if (!win || win.isDestroyed()) return null;
        const st = await pageUploadState();
        if (st && ok(st)) return st;
        if (st && Date.now() - lastHint > 6000) { lastHint = Date.now(); pageToast(hint); }
        await new Promise((r) => setTimeout(r, 1000));
      }
      return null;
    };
    let target = null, avoid = null;
    for (;;) {
      const st = await waitState((s) => !s.home && !(avoid && s.source === avoid.source && s.path === avoid.path),
        what + ' yüklenmeyi bekliyor · ' + (avoid ? 'başka bir hedef klasör açın' : 'hedef klasörü açın'));
      if (!st) { if (win && !win.isDestroyed()) pageToast('Yükleme iptal edildi: hedef klasör açılmadı'); return; }
      const where = (st.name || 'Depo') + ' / ' + (st.path || '(ana klasör)');
      const r = await dialog.showMessageBox(win, { type: 'question', title: 'StudioDrive', message: what + ' yüklensin mi?', detail: list.length + ' dosya · ' + sizeText + '\nHedef: ' + where, buttons: ['Yükle', 'Hedefi değiştir', 'İptal'], defaultId: 0, cancelId: 2 });
      if (r.response === 2) return;
      if (r.response === 1) { avoid = st; continue; }
      target = st; break;
    }
    // Dosyalar sayfaya gizli bir dosya girdisi üzerinden verilir; yüklemeyi sitenin kendi kodu yapar.
    const wc = win.webContents, dbg = wc.debugger;
    let attached = false;
    try {
      if (!dbg.isAttached()) { dbg.attach('1.3'); attached = true; }
      await wc.executeJavaScript('(()=>{const i=document.createElement("input");i.type="file";i.multiple=true;window.__sdUploadInput=i;})()');
      const ev = await dbg.sendCommand('Runtime.evaluate', { expression: 'window.__sdUploadInput' });
      await dbg.sendCommand('DOM.setFileInputFiles', { files: list.map((f) => f.abs), objectId: ev.result.objectId });
    } finally { if (attached) { try { dbg.detach(); } catch { /* zaten ayrılmış */ } } }
    const res = await wc.executeJavaScript(
      '(()=>{const rels=' + JSON.stringify(list.map((f) => f.rel)) + ';const inp=window.__sdUploadInput;delete window.__sdUploadInput;' +
      'const fl=Array.from((inp&&inp.files)||[]);if(fl.length!==rels.length)return "count:"+fl.length;' +
      'fl.forEach((f,i)=>{if(rels[i].includes("/"))Object.defineProperty(f,"webkitRelativePath",{value:rels[i]});});' +
      'void uploadFiles(fl,' + Number(target.source) + ',' + JSON.stringify(target.path) + ');return "ok";})()');
    if (res !== 'ok') throw new Error('Dosyalar sayfaya aktarılamadı (' + res + ').');
  } catch (e) {
    if (win && !win.isDestroyed()) dialog.showMessageBox(win, { type: 'warning', message: 'Yükleme başlatılamadı', detail: String(e && e.message || e) });
  } finally { uploadAsking = false; }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAsDefaultProtocolClient(PROTOCOL);
  queueUpload(uploadArgs(process.argv));
  app.on('open-file', (event, p) => { event.preventDefault(); queueUpload([p]); });
  app.on('second-instance', (event, argv) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    const link = argv.find((a) => a.startsWith(PROTOCOL + '://'));
    if (link) handleDeepLink(link);
    queueUpload(uploadArgs(argv));
  });
  // macOS'ta studiodrive:// bağlantısı komut satırıyla değil bu olayla gelir.
  app.on('open-url', (event, link) => { event.preventDefault(); handleDeepLink(link); });
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
}

function setupSession(ses) {
  // Google, gömülü tarayıcı imzası taşıyan uygulamalarda girişi reddedebiliyor; imzayı sadeleştir.
  ses.setUserAgent(ses.getUserAgent().replace(/\s(Electron|studiodrive-desktop|StudioDrive)\/\S+/gi, ''));

  // İzinler yalnız StudioDrive sitesine verilir.
  const allowed = new Set(['fileSystem', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen', 'media', 'window-management']);
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(isSite(details?.requestingUrl || wc?.getURL() || '') && allowed.has(permission));
  });
  ses.setPermissionCheckHandler((wc, permission, origin) => isSite(origin || wc?.getURL() || '') && allowed.has(permission));

  // Tarayıcının korumalı saydığı klasörler (Masaüstü, Belgeler, İndirilenler) uygulamada seçilebilir.
  ses.on('file-system-access-restricted', (event, details, callback) => {
    callback(isSite(details.origin) ? 'allow' : 'deny');
  });

  // İndirmeler: her seferinde nereye kaydedileceğini sor, son klasörü hatırla.
  ses.on('will-download', (event, item) => {
    const dir = settings.downloadDir && fs.existsSync(settings.downloadDir) ? settings.downloadDir : app.getPath('desktop');
    item.setSaveDialogOptions({ title: 'Nereye kaydedilsin?', defaultPath: path.join(dir, item.getFilename()) });
    const tx = txId();
    let txLast = 0;
    const txSend = (status, extra) => {
      const saved = item.getSavePath();
      txReport({ id: tx, name: saved ? path.basename(saved) : item.getFilename(), dir: 'down', target: saved ? path.dirname(saved) : '', size: item.getTotalBytes() || 0, done: item.getReceivedBytes() || 0, status, ...(extra || {}) });
    };
    item.once('done', (e, state) => {
      if (state === 'completed') txSend('done');
      else if (state === 'cancelled') txSend('skipped', { error: 'İptal edildi' });
      else txSend('failed', { error: 'İndirme tamamlanamadı' });
      const saved = item.getSavePath();
      if (state === 'completed' && saved) {
        settings.downloadDir = path.dirname(saved);
        saveSettings();
        if (win && !win.isDestroyed()) win.setProgressBar(-1);
      } else if (state === 'interrupted') {
        dialog.showMessageBox(win, { type: 'warning', message: 'İndirme tamamlanamadı', detail: item.getFilename() });
      }
    });
    item.on('updated', () => {
      if (item.getSavePath() && Date.now() - txLast > 700) { txLast = Date.now(); txSend('active'); }
      const total = item.getTotalBytes();
      if (win && !win.isDestroyed()) win.setProgressBar(total > 0 ? item.getReceivedBytes() / total : 2);
    });
  });
}

function guard(contents, isPopup) {
  // Yeni pencere istekleri: site ve Google bağlama uygulama içinde, gerisi varsayılan tarayıcıda.
  contents.setWindowOpenHandler(({ url }) => {
    if (isBlank(url) || isSite(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#101318', webPreferences: { partition: 'persist:studiodrive', sandbox: true, contextIsolation: true, nodeIntegration: false } } };
    }
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('did-create-window', (child) => guard(child.webContents, true));
  const onNav = (event, url) => {
    // Sürükleme işaret bağlantısı uygulamanın içine bırakılırsa sayfa yeniden yüklenmesin.
    if (url.includes('studiodrive-birak=')) { event.preventDefault(); return; }
    if (isSite(url)) {
      // Giriş sayfasındaki "tarayıcıyı yeniden aç" bağlantısı.
      if (!isPopup && new URL(url).pathname === '/__desktop-login') { event.preventDefault(); startDesktopLogin(); }
      return;
    }
    if (isBlank(url)) return;
    // Yalnız uygulamanın kendi sayfaları (giriş/çevrimdışı) dosyadan açılır; pencereye bırakılan dosya açılmaz.
    if (url.startsWith('file:')) { let own = false; try { own = path.dirname(fileURLToPath(url)) === __dirname; } catch { /* geçersiz yol */ } if (!own) event.preventDefault(); return; }
    event.preventDefault();
    if (isAuth(url)) {
      // Google sayfaları uygulama içinde açılmaz: ana pencerede bu "giriş gerekli" demektir,
      // açılır pencerede (Google Drive bağlama) adres varsayılan tarayıcıya devredilir.
      if (isPopup) { shell.openExternal(url); const w = BrowserWindow.fromWebContents(contents); if (w) w.close(); }
      else startDesktopLogin();
      return;
    }
    if (/^https?:/i.test(url)) shell.openExternal(url);
  };
  contents.on('will-navigate', onNav);
  contents.on('will-redirect', onNav);
  if (!isPopup) {
    contents.on('did-fail-load', (event, code, desc, url, isMainFrame) => {
      if (isMainFrame && code !== -3) win.loadFile(path.join(__dirname, 'offline.html'));
    });
  }
}

// --- Otomatik güncelleme ---
// Site kökündeki desktop-update.json okunur: { "version": "1.3.2", "win": { "url", "sha256" },
// "mac_arm64": {…}, "mac_x64": {…} }. Yeni sürüm varsa kurulum dosyası arka planda indirilir,
// SHA-256 özeti doğrulanır, kullanıcıya sorulur; "Sonra" denirse uygulama kapanırken kurulur.
// Güvenlik: bildirim ve kurulum dosyası yalnız https + StudioDrive sitesinden kabul edilir.
const UPDATE_URL = SITE + '/desktop-update.json';
const UPDATE_EVERY = 6 * 3600 * 1000;
let updateReady = null, updateBusy = false, updateApplied = false;
const verCmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; };
const updateKey = () => (process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? (process.arch === 'arm64' ? 'mac_arm64' : 'mac_x64') : null);
const macBundle = () => path.resolve(process.execPath, '..', '..', '..');
function updateLog(m) { try { fs.appendFileSync(path.join(app.getPath('userData'), 'guncelleme.log'), new Date().toISOString() + ' ' + m + '\n'); } catch { /* önemli değil */ } }

async function checkForUpdate(manual) {
  const tell = (message, detail) => { if (manual && win && !win.isDestroyed()) dialog.showMessageBox(win, { type: 'info', message, detail: detail || '' }); };
  const key = updateKey();
  if (!app.isPackaged || !key) { tell('Güncelleme denetimi yalnız kurulu uygulamada çalışır.'); return; }
  if (updateReady) { promptUpdate(); return; }
  if (updateBusy) { tell('Güncelleme indiriliyor…'); return; }
  updateBusy = true;
  try {
    const r = await net.fetch(UPDATE_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('Güncelleme bilgisi alınamadı (HTTP ' + r.status + ')');
    const info = await r.json();
    const version = String(info.version || ''), entry = info[key];
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Güncelleme bilgisi geçersiz');
    if (verCmp(version, app.getVersion()) <= 0) { tell('StudioDrive güncel', 'Kurulu sürüm: ' + app.getVersion()); return; }
    if (!entry || !/^[0-9a-f]{64}$/i.test(String(entry.sha256 || ''))) throw new Error('Bu bilgisayar için kurulum dosyası tanımlı değil');
    const u = new URL(String(entry.url || ''), SITE);
    if (u.protocol !== 'https:' || u.host !== SITE_HOST) throw new Error('Kurulum adresi güvenilir değil');
    if (process.platform === 'darwin') {
      const b = macBundle();
      if (!b.endsWith('.app') || b.includes('/AppTranslocation/') || b.startsWith('/Volumes/')) throw new Error('Uygulama Uygulamalar klasöründen çalışmıyor; otomatik güncellenemez');
      fs.accessSync(path.dirname(b), fs.constants.W_OK);
    }
    const dir = path.join(app.getPath('userData'), 'guncelleme');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, process.platform === 'win32' ? 'StudioDrive-Kurulum-' + version + '.exe' : 'StudioDrive-' + version + '.dmg');
    updateLog('indiriliyor ' + version + ' ' + u.href);
    const d = await net.fetch(u.href, { cache: 'no-store' });
    if (!d.ok || !d.body) throw new Error('Kurulum dosyası indirilemedi (HTTP ' + d.status + ')');
    const hash = crypto.createHash('sha256');
    const src = Readable.fromWeb(d.body);
    src.on('data', (c) => hash.update(c));
    await pipeline(src, fs.createWriteStream(file));
    const got = hash.digest('hex');
    if (got !== String(entry.sha256).toLowerCase()) { fs.rmSync(file, { force: true }); throw new Error('Kurulum dosyası doğrulanamadı (özet uyuşmuyor)'); }
    updateReady = { version, file };
    updateLog('hazır ' + version);
    promptUpdate();
  } catch (e) {
    updateLog('hata: ' + e.message);
    tell('Güncelleme denetlenemedi', e.message);
  } finally { updateBusy = false; }
}

function promptUpdate() {
  if (!updateReady || !win || win.isDestroyed()) return;
  dialog.showMessageBox(win, {
    type: 'info', buttons: ['Şimdi güncelle', 'Sonra'], defaultId: 0, cancelId: 1,
    message: 'StudioDrive ' + updateReady.version + ' hazır',
    detail: 'Kurulu sürüm ' + app.getVersion() + '. Uygulama kapanıp yeni sürümle yeniden açılır. “Sonra” derseniz uygulamayı kapattığınızda kurulur. Süren aktarım varsa önce bitmesini bekleyin.',
  }).then((r) => { if (r.response === 0) { applyUpdate(true); app.quit(); } });
}

// Kurulumu ayrı bir süreçte başlatır; uygulama kapandıktan sonra çalışır.
function applyUpdate(relaunch) {
  if (!updateReady || updateApplied || !fs.existsSync(updateReady.file)) return;
  updateApplied = true;
  updateLog('kuruluyor ' + updateReady.version + (relaunch ? ' (yeniden aç)' : ''));
  try {
    if (process.platform === 'win32') {
      spawn(updateReady.file, relaunch ? ['/S', '--force-run'] : ['/S'], { detached: true, stdio: 'ignore' }).unref();
    } else {
      const sh = path.join(path.dirname(updateReady.file), 'kur.sh');
      fs.writeFileSync(sh, [
        '#!/bin/sh',
        'PID="$1"; DMG="$2"; APP="$3"; RUN="$4"',
        'i=0; while kill -0 "$PID" 2>/dev/null && [ $i -lt 200 ]; do sleep 0.3; i=$((i+1)); done',
        'MP=$(/usr/bin/hdiutil attach -nobrowse -readonly "$DMG" | tail -1 | awk -F"\\t" \'{print $NF}\')',
        'if [ -d "$MP/StudioDrive.app" ]; then',
        '  rm -rf "$APP.eski"',
        '  if mv "$APP" "$APP.eski" && /usr/bin/ditto "$MP/StudioDrive.app" "$APP"; then rm -rf "$APP.eski"; else rm -rf "$APP"; mv "$APP.eski" "$APP"; fi',
        'fi',
        '[ -n "$MP" ] && /usr/bin/hdiutil detach "$MP" -quiet',
        '[ "$RUN" = "1" ] && /usr/bin/open "$APP"',
        'exit 0', ''].join('\n'), { mode: 0o700 });
      spawn('/bin/sh', [sh, String(process.pid), updateReady.file, macBundle(), relaunch ? '1' : '0'], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (e) { updateApplied = false; updateLog('kurulum başlatılamadı: ' + e.message); }
}

function setupUpdater() {
  app.on('will-quit', () => applyUpdate(false));
  setTimeout(() => checkForUpdate(false), 20000);
  setInterval(() => checkForUpdate(false), UPDATE_EVERY);
}

function buildMenu() {
  const template = [
    { label: 'StudioDrive', submenu: [
      { label: 'Ana sayfa', accelerator: 'Alt+Home', click: () => win.loadURL(SITE + '/') },
      { label: 'Yenile', accelerator: 'F5', click: () => win.webContents.reload() },
      { label: 'Önbelleği atlayarak yenile', accelerator: 'CmdOrCtrl+Shift+R', click: () => win.webContents.reloadIgnoringCache() },
      { type: 'separator' },
      { label: 'İndirme klasörünü aç', click: () => shell.openPath(settings.downloadDir || app.getPath('desktop')) },
      { label: 'Web sürümünü tarayıcıda aç', click: () => shell.openExternal(SITE + '/') },
      { label: 'Güncellemeleri denetle (sürüm ' + app.getVersion() + ')', click: () => checkForUpdate(true) },
      { type: 'separator' },
      { label: 'Çıkış', role: 'quit' },
    ] },
    { label: 'Düzen', submenu: [
      { label: 'Geri al', role: 'undo' }, { label: 'Yinele', role: 'redo' }, { type: 'separator' },
      { label: 'Kes', role: 'cut' }, { label: 'Kopyala', role: 'copy' }, { label: 'Yapıştır', role: 'paste' }, { label: 'Tümünü seç', role: 'selectAll' },
    ] },
    { label: 'Görünüm', submenu: [
      { label: 'Yakınlaştır', role: 'zoomIn', accelerator: 'CmdOrCtrl+=' }, { label: 'Uzaklaştır', role: 'zoomOut' }, { label: 'Gerçek boyut', role: 'resetZoom' },
      { type: 'separator' }, { label: 'Tam ekran', role: 'togglefullscreen' },
      { label: 'Geliştirici araçları', accelerator: 'F12', click: () => win.webContents.toggleDevTools() },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function start() {
  loadSettings();
  app.setAppUserModelId('org.studiodrive.desktop');
  const ses = session.fromPartition('persist:studiodrive');
  setupSession(ses);

  const b = settings.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1360, height: b.height || 860, x: b.x, y: b.y,
    minWidth: 900, minHeight: 600,
    backgroundColor: '#101318',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    title: 'StudioDrive',
    webPreferences: { partition: 'persist:studiodrive', sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, preload: path.join(__dirname, 'preload.js') },
  });
  setupDragOut();
  if (settings.maximized) win.maximize();
  win.on('close', () => {
    settings.maximized = win.isMaximized();
    if (!settings.maximized && !win.isMinimized()) settings.bounds = win.getBounds();
    saveSettings();
  });
  win.on('closed', () => { win = null; });

  guard(win.webContents, false);
  buildMenu();
  setupUpdater();
  win.loadURL(SITE + '/');
}
