#!/usr/bin/env python3
"""StudioDrive bilgisayar paylaşım ajanı (macOS ve Windows).

Seçtiğiniz disk ve klasörleri StudioDrive sunucunuzdaki “Bilgisayarlar” bölümünde yerinde, canlı gösterir.
Port açmaz; yalnız dışarı doğru HTTPS ile sunucuyu yoklar. Bilgisayar kapalıyken paylaşımlar sitede görünmez.

Kullanım:
  python3 pc_share_agent.py pair            # yöneticinin sitede ürettiği anahtarı girin (bir kez)
  python3 pc_share_agent.py disks           # takılı diskleri listeler
  python3 pc_share_agent.py add <yol> [ad]  # disk ya da klasör paylaş
  python3 pc_share_agent.py remove <ad>     # paylaşımı kaldır (dosyalara dokunmaz)
  python3 pc_share_agent.py list            # paylaşımlar ve doluluk
  python3 pc_share_agent.py run             # ajanı çalıştır (kurulum betiği arka planda başlatır)
"""
import base64, json, mimetypes, os, platform, re, shutil, subprocess, sys, tempfile, time, unicodedata, urllib.request
from pathlib import Path

VERSION = '2.11.0'
SERVER = os.environ.get('STUDIODRIVE_SERVER', 'https://drive.example.com')
IS_MAC = sys.platform == 'darwin'
IS_WIN = os.name == 'nt'
if IS_MAC:
    CONF = Path.home() / 'Library/Application Support/StudioDrive-PC'
elif IS_WIN:
    CONF = Path(os.environ.get('APPDATA', str(Path.home()))) / 'StudioDrive-PC'
else:
    CONF = Path.home() / '.config/studiodrive-pc'
KEYCHAIN = 'StudioDrive-PC'
HIDDEN = {'System Volume Information', '$RECYCLE.BIN', '$Recycle.Bin', '.Spotlight-V100', '.fseventsd', '.Trashes',
          '.TemporaryItems', '.DocumentRevisions-V100', '.DS_Store', 'desktop.ini', 'Thumbs.db', '.localized'}
CHUNK = 2 * 1024 * 1024


def log(*a):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), *a, flush=True)


# ---------------------------------------------------------------- ayarlar ve anahtar
def load_cfg():
    try:
        d = json.loads((CONF / 'config.json').read_text('utf-8'))
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}


def save_cfg(cfg):
    CONF.mkdir(parents=True, exist_ok=True)
    tmp = CONF / 'config.json.tmp'
    tmp.write_text(json.dumps(cfg, ensure_ascii=False, indent=1), 'utf-8')
    os.replace(tmp, CONF / 'config.json')


def load_key():
    if IS_MAC:
        r = subprocess.run(['/usr/bin/security', 'find-generic-password', '-s', KEYCHAIN, '-a', 'agent', '-w'], capture_output=True, text=True)
        return r.stdout.strip() if r.returncode == 0 else ''
    try:
        raw = (CONF / 'key.bin').read_bytes()
        if IS_WIN:
            return _dpapi(raw, decrypt=True).decode()
        return raw.decode().strip()
    except Exception:
        return ''


def save_key(key):
    if IS_MAC:
        subprocess.run(['/usr/bin/security', 'delete-generic-password', '-s', KEYCHAIN, '-a', 'agent'], capture_output=True)
        r = subprocess.run(['/usr/bin/security', 'add-generic-password', '-s', KEYCHAIN, '-a', 'agent', '-w', key], capture_output=True)
        if r.returncode != 0:
            raise SystemExit('Anahtar Keychain’e kaydedilemedi.')
        return
    CONF.mkdir(parents=True, exist_ok=True)
    data = _dpapi(key.encode(), decrypt=False) if IS_WIN else key.encode()
    (CONF / 'key.bin').write_bytes(data)
    if not IS_WIN:
        os.chmod(CONF / 'key.bin', 0o600)


def _dpapi(data, decrypt):
    """Windows: anahtar yalnız bu kullanıcı hesabıyla çözülebilir biçimde saklanır."""
    import ctypes
    from ctypes import wintypes

    class BLOB(ctypes.Structure):
        _fields_ = [('cbData', wintypes.DWORD), ('pbData', ctypes.POINTER(ctypes.c_char))]
    buf = ctypes.create_string_buffer(data, len(data))
    src, dst = BLOB(len(data), buf), BLOB()
    fn = ctypes.windll.crypt32.CryptUnprotectData if decrypt else ctypes.windll.crypt32.CryptProtectData
    if not fn(ctypes.byref(src), None, None, None, None, 0, ctypes.byref(dst)):
        raise OSError('Windows anahtar koruması başarısız.')
    out = ctypes.string_at(dst.pbData, dst.cbData)
    ctypes.windll.kernel32.LocalFree(dst.pbData)
    return out


# ---------------------------------------------------------------- paylaşımlar
def shares():
    return [s for s in load_cfg().get('shares', []) if isinstance(s, dict) and s.get('name') and s.get('path')]


def is_disk_root(p):
    p = Path(p)
    if IS_WIN:
        return len(str(p).rstrip('\\')) <= 2
    if IS_MAC:
        return p.parent == Path('/Volumes') or str(p) == '/'
    return os.path.ismount(p)


USAGE = {}


def share_report():
    out = []
    for s in shares():
        p = Path(s['path'])
        item = {'name': s['name'], 'kind': 'disk' if is_disk_root(p) else 'folder', 'online': p.is_dir()}
        if item['online']:
            cached = USAGE.get(s['path'])
            if not cached or time.time() - cached[0] > 30:
                try:
                    u = shutil.disk_usage(p)
                    cached = (time.time(), {'total': u.total, 'used': u.used, 'free': u.free,
                                            'readonly': not os.access(p, os.W_OK), 'mtime': int(p.stat().st_mtime)})
                except OSError:
                    cached = (time.time(), {})
                USAGE[s['path']] = cached
            item.update(cached[1])
        out.append(item)
    return out


def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFKD', s.casefold().replace('ı', 'i')) if c.isalnum())


def resolve(rel, internal=False):
    """'Paylaşım/klasör/dosya' → gerçek yol; paylaşımın dışına, bağlantılara ve sistem klasörlerine erişim yok."""
    parts = [x for x in str(rel).replace('\\', '/').split('/') if x]
    if not parts:
        raise ValueError('Bir paylaşım seçin.')
    share = next((s for s in shares() if s['name'].casefold() == parts[0].casefold()), None)
    if not share:
        raise ValueError('Paylaşım bulunamadı: ' + parts[0])
    root = Path(share['path'])
    if not root.is_dir():
        raise ValueError(share['name'] + ' şu an takılı değil.')
    rest = parts[1:]
    if any(x in ('.', '..') or '\x00' in x or (IS_WIN and ':' in x) for x in rest):
        raise ValueError('Geçersiz yol.')
    if not internal and any(x.startswith('.StudioDrive-') for x in rest):
        raise ValueError('Sistem klasörü korunuyor.')
    p = root.joinpath(*rest)
    q = p
    while q != root:
        if q.is_symlink() or (IS_WIN and getattr(q, 'is_junction', lambda: False)()):
            raise ValueError('Kısayol / bağlantılar işleme alınmaz.')
        q = q.parent
    rp, rr = p.resolve(), root.resolve()
    if rp != rr and rr not in rp.parents:
        raise ValueError('Paylaşımın dışına erişim yok.')
    return root, p, share['name']


def rel_of(f):
    f = Path(f)
    for s in shares():
        try:
            return (s['name'] + '/' + f.relative_to(Path(s['path'])).as_posix()).rstrip('/')
        except ValueError:
            continue
    raise ValueError('Paylaşım dışı.')


def visible(name):
    return not (name in HIDDEN or name.startswith('.StudioDrive-') or name.startswith('._') or name.startswith('~$'))


def thumb(p):
    tmp = Path(tempfile.gettempdir()) / ('sdpc-' + os.urandom(6).hex() + '.jpg')
    try:
        try:
            from PIL import Image, ImageOps
            Image.MAX_IMAGE_PIXELS = None
            with Image.open(p) as im:
                try:
                    im.draft('RGB', (640, 640))
                except Exception:
                    pass
                im = ImageOps.exif_transpose(im)
                im.thumbnail((480, 480))
                im.convert('RGB').save(tmp, 'JPEG', quality=78)
        except ImportError:
            if not IS_MAC:
                raise ValueError('Önizleme için Pillow gerekli (pip install pillow).')
            r = subprocess.run(['/usr/bin/sips', '-Z', '480', '-s', 'format', 'jpeg', str(p), '--out', str(tmp)], capture_output=True, timeout=25)
            if r.returncode != 0:
                raise ValueError('Önizleme üretilemedi.')
        data = tmp.read_bytes()
        return {'data': base64.b64encode(data).decode(), 'mime': 'image/jpeg'}
    finally:
        tmp.unlink(missing_ok=True)


def execute(action, a):
    if action == 'search':
        q = norm(a.get('q', ''))
        out, count, start = [], 0, time.monotonic()
        for s in shares():
            root = Path(s['path'])
            if not root.is_dir() or not q:
                continue
            for current, dirs, files in os.walk(root, followlinks=False):
                dirs[:] = [d for d in dirs if visible(d) and not (Path(current) / d).is_symlink()]
                for n in dirs + files:
                    count += 1
                    if visible(n) and q in norm(n):
                        f = Path(current) / n
                        try:
                            st = f.stat()
                            out.append({'name': n, 'path': rel_of(f), 'dir': f.is_dir(), 'size': st.st_size if f.is_file() else 0, 'similar': False})
                        except OSError:
                            pass
                if count > 40000 or time.monotonic() - start > 8 or len(out) >= 100:
                    break
            if count > 40000 or time.monotonic() - start > 8 or len(out) >= 100:
                break
        return {'results': out[:100], 'count': len(out), 'states': [{'status': 'done', 'indexed': count}]}

    root, p, share = resolve(a.get('path', ''))
    if action == 'list':
        out = []
        for child in p.iterdir():
            if not visible(child.name) or child.is_symlink():
                continue
            try:
                st = child.stat()
            except OSError:
                continue
            out.append({'name': child.name, 'dir': child.is_dir(), 'size': st.st_size if child.is_file() else 0,
                        'modified': time.strftime('%d.%m.%Y %H:%M', time.localtime(st.st_mtime)), 'modified_ts': st.st_mtime})
        return out
    if action == 'stat':
        return {'size': p.stat().st_size, 'mime': mimetypes.guess_type(p.name)[0] or 'application/octet-stream'}
    if action == 'read':
        with p.open('rb') as f:
            f.seek(max(0, int(a.get('offset', 0))))
            data = f.read(min(CHUNK, max(0, int(a.get('count', 0)))))
        return {'data': base64.b64encode(data).decode()}
    if action == 'thumb':
        return thumb(p)
    if action == 'mkdir':
        p.mkdir(exist_ok=False)
        return {'ok': True}
    if action == 'upload':
        if p == root:
            raise ValueError('Dosya yolu gerekli.')
        if not re.fullmatch('[a-f0-9]{32}', str(a.get('id', ''))):
            raise ValueError('Geçersiz aktarım.')
        staging = root / '.StudioDrive-Uploads'
        staging.mkdir(exist_ok=True)
        temp, meta = staging / a['id'], staging / (a['id'] + '.json')
        if not meta.exists():
            if int(a.get('offset', 0)) != 0:
                raise ValueError('Aktarım başlangıcı yok.')
            meta.write_text(json.dumps({'path': a['path']}), 'utf-8')
        if json.loads(meta.read_text('utf-8'))['path'] != a['path']:
            raise ValueError('Hedef değişti.')
        if (temp.stat().st_size if temp.exists() else 0) != int(a.get('offset', 0)):
            raise ValueError('Aktarım konumu uyuşmuyor.')
        data = base64.b64decode(a.get('data', ''), validate=True)
        with temp.open('ab') as f:
            f.write(data)
        if a.get('final'):
            if p.exists():
                raise ValueError('Aynı adlı dosya var; üzerine yazılmadı.')
            p.parent.mkdir(parents=True, exist_ok=True)
            os.replace(temp, p) if not IS_WIN else temp.rename(p)
            meta.unlink(missing_ok=True)
        return {'ok': True}
    if action in ('trash', 'copy', 'move', 'rename', 'restore', 'purge'):
        if p == root:
            raise ValueError('Paylaşılan disk ya da klasörün kendisi değiştirilemez.')
        if action == 'purge':
            if '/.StudioDrive-Trash/' not in '/' + str(a.get('trash', '')):
                raise ValueError('Çöp yolu gerekli.')
            _, t, _ = resolve(a['trash'], internal=True)
            if t.exists():
                shutil.rmtree(t) if t.is_dir() else t.unlink()
            return {'ok': True}
        src = p
        if action == 'restore':
            _, src, _ = resolve(a['trash'], internal=True)
            _, dest, _ = resolve(a.get('target', a['path']))
        elif action == 'trash':
            _, dest, tshare = resolve(a['trash'], internal=True)
            if tshare != share:
                raise ValueError('Çöp aynı paylaşımda olmalı.')
        else:
            _, dest, _ = resolve(a.get('target', ''))
        if dest.exists():
            raise ValueError('Aynı adlı öğe var; üzerine yazılmadı.')
        if src == dest or src in dest.parents:
            raise ValueError('Klasör kendi içine taşınamaz.')
        dest.parent.mkdir(parents=True, exist_ok=True)
        if action == 'copy':
            if src.is_dir():
                shutil.copytree(src, dest, symlinks=False)
            else:
                with src.open('rb') as i, dest.open('xb') as o:
                    shutil.copyfileobj(i, o)
        else:
            try:
                src.rename(dest)
            except OSError:
                if dest.exists():
                    raise
                shutil.move(str(src), str(dest))  # farklı disk
        return {'ok': True}
    raise ValueError('Desteklenmeyen işlem.')


# ---------------------------------------------------------------- tek kopya + döngü
def single_instance():
    CONF.mkdir(parents=True, exist_ok=True)
    f = open(CONF / 'agent.lock', 'w')
    try:
        if IS_WIN:
            import msvcrt
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        log('Başka bir paylaşım ajanı zaten çalışıyor; bu kopya kapanıyor.')
        sys.exit(0)
    return f


def run():
    lock = single_instance()  # noqa: F841 (kilit süreç boyunca açık kalmalı)
    key = load_key()
    if not re.fullmatch('[a-f0-9]{64}', key or ''):
        raise SystemExit('Önce eşleştirin: pc_share_agent.py pair')
    server = load_cfg().get('server') or SERVER
    osname = ('macOS ' + platform.mac_ver()[0]) if IS_MAC else (platform.system() + ' ' + platform.release())
    ua = 'StudioDrive-PC/' + VERSION
    receipts = {}

    def call(d, timeout=30):
        r = urllib.request.Request(server.rstrip('/') + '/pc-bridge.php', data=json.dumps(d).encode(),
                                   headers={'Content-Type': 'application/json', 'X-Studio-Agent': key, 'User-Agent': ua})
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return json.load(resp)

    log('StudioDrive paylaşım ajanı', VERSION, 'başladı →', server, '·', len(shares()), 'paylaşım')
    backoff = 1
    while True:
        try:
            jobs = call({'action': 'poll', 'shares': share_report(), 'os': osname, 'agent': VERSION}).get('requests', [])
            backoff = 1
            for job in jobs:
                jid = str(job.get('id', ''))
                if not re.fullmatch('[a-f0-9]{32}', jid) or time.time() - job.get('created', 0) > 45:
                    continue
                if jid not in receipts:
                    try:
                        receipts[jid] = {'result': execute(job.get('action'), job.get('args') or {})}
                    except Exception as e:
                        receipts[jid] = {'error': str(e)[:300]}
                call({'action': 'result', 'id': jid, **receipts[jid]}, timeout=60)
            if len(receipts) > 200:
                receipts.clear()
            time.sleep(0.15 if jobs else 1)
        except urllib.error.HTTPError as e:
            if e.code == 401:
                log('Anahtar reddedildi (401). Sitede bu bilgisayarın eşleştirmesi kaldırılmış olabilir.')
                time.sleep(60)
            else:
                time.sleep(min(30, backoff)); backoff *= 2
        except Exception as e:
            log('Bağlantı hatası:', str(e)[:160])
            time.sleep(min(30, backoff)); backoff *= 2


# ---------------------------------------------------------------- komut satırı
def human(n):
    if n is None:
        return '?'
    for u in ('B', 'KB', 'MB', 'GB', 'TB'):
        if n < 1024 or u == 'TB':
            return f'{n:.1f} {u}' if u != 'B' else f'{n} B'
        n /= 1024


def list_disks():
    if IS_MAC:
        cands = [p for p in Path('/Volumes').iterdir() if p.is_dir() and not p.is_symlink()]
    elif IS_WIN:
        cands = [Path(f'{c}:\\') for c in 'CDEFGHIJKLMNOPQRSTUVWXYZ' if Path(f'{c}:\\').exists()]
    else:
        cands = [Path('/')]
    for p in cands:
        try:
            u = shutil.disk_usage(p)
            print(f'  {p}   {human(u.used)} / {human(u.total)} dolu · {human(u.free)} boş' + ('' if os.access(p, os.W_OK) else ' · salt okunur'))
        except OSError:
            pass


def main(argv):
    cmd = argv[1] if len(argv) > 1 else 'help'
    cfg = load_cfg()
    if cmd == 'pair':
        print('Sitede: Diğer araçlar → Bilgisayar bağla → bu bilgisayara ad verip anahtarı kopyalayın.')
        print('Anahtarı yapıştırıp Enter’a basın. Güvenlik için yapıştırılan anahtar ekranda GÖRÜNMEZ; bu normaldir.')
        import getpass
        key = ''
        for attempt in range(3):
            raw = getpass.getpass('Anahtar: ')
            key = re.sub(r'[^a-f0-9]', '', raw.lower())   # boşluk, tırnak, satır sonu gibi kopyalama artıklarını at
            if re.fullmatch('[a-f0-9]{64}', key):
                print(f'✓ Anahtar alındı (…{key[-4:]}). Sitedeki anahtarın son 4 hanesiyle aynı olmalı.')
                break
            print(f'✗ Anahtar eksik ya da hatalı ({len(key)}/64 karakter). Sitede anahtarın tamamını kopyalayıp tekrar yapıştırın.')
        else:
            raise SystemExit('Eşleştirme yapılamadı. Sitede yeni anahtar alıp tekrar deneyin.')
        save_key(key)
        cfg.setdefault('server', SERVER)
        cfg.setdefault('shares', [])
        save_cfg(cfg)
        print('Eşleştirildi. Şimdi paylaşım ekleyin: pc_share_agent.py add <yol>')
    elif cmd == 'disks':
        print('Takılı diskler:')
        list_disks()
    elif cmd == 'add':
        if len(argv) < 3:
            raise SystemExit('Kullanım: add <yol> [ad]')
        p = Path(argv[2]).expanduser().resolve()
        if not p.is_dir():
            raise SystemExit('Klasör ya da disk bulunamadı: ' + str(p))
        name = (argv[3] if len(argv) > 3 else (p.name or str(p).rstrip(':\\/') + ' diski')).strip()
        name = re.sub(r'[\\/\x00-\x1f]+', '', name)[:80] or 'Disk'
        rows = [s for s in cfg.get('shares', []) if s.get('name', '').casefold() != name.casefold()]
        if any(Path(s['path']) == p for s in rows):
            raise SystemExit('Bu yol zaten paylaşılıyor.')
        rows.append({'name': name, 'path': str(p)})
        cfg['shares'] = rows
        save_cfg(cfg)
        print(f'Paylaşıldı: “{name}” → {p}  (sitede birkaç saniye içinde görünür)')
    elif cmd == 'remove':
        if len(argv) < 3:
            raise SystemExit('Kullanım: remove <ad>')
        before = len(cfg.get('shares', []))
        cfg['shares'] = [s for s in cfg.get('shares', []) if s.get('name', '').casefold() != argv[2].casefold()]
        save_cfg(cfg)
        print('Kaldırıldı.' if len(cfg['shares']) < before else 'Bu adla paylaşım yok.')
    elif cmd == 'list':
        rows = share_report()
        if not rows:
            print('Henüz paylaşım yok. Ekleyin: pc_share_agent.py add <yol>')
        for s, r in zip(shares(), rows):
            state = ('takılı değil' if not r['online'] else f"{human(r.get('used'))} / {human(r.get('total'))} dolu" + (' · salt okunur' if r.get('readonly') else ''))
            print(f"  {s['name']:<28} {s['path']}  —  {state}")
    elif cmd == 'run':
        run()
    else:
        print(__doc__)


if __name__ == '__main__':
    main(sys.argv)
