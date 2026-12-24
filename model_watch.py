# -*- coding: utf-8 -*-
"""StudioDrive AI ajanı — yüklü yapay zekâ modelleri için haftalık güncelleme denetimi (2.14.58).
Hiçbir şey indirmez ya da değiştirmez; yalnız “yeni sürüm var mı” bakar. Sonuç ajanın yoklamasıyla siteye gider
(caps['updates']); sitede yalnızca site sahibine tek bir bildirim şeridi çıkar, kapatılan sürüm bir daha gösterilmez.
Güncellemeyi yalnızca kullanıcı isteyince Claude yapar; ardından `python3 model_watch.py --accept <Ad>` ile yeni sürüm “kurulu” sayılır.

Kayıt: model_watch.json (aşağıdaki varsayılanlar + kullanıcının eklediği/etkisizleştirdiği satırlar). Tür:
  hf      {name, repo, path?, files?}  Hugging Face deposu (dosya listesi parmak izi; files = düzenli ifade)
  github  {name, repo}                 GitHub son sürüm etiketi (yoksa son commit)
  ollama  {name, model}                Ollama kayıt defteri (ör. qwen2.5:3b); kurulu Ollama modelleri otomatik izlenir
  civitai {name, id}                   Civitai model numarası (en yeni sürüm kimliği)
  url     {name, url}                  Herhangi bir adres (ETag / Last-Modified / boyut)
Her satırda "enabled": false denetimi kapatır; yüklü ama sitede kapalı modeller de burada izlenir.
Ölçüt: ilk denetimde bulunan sürüm “kurulu” kabul edilir (taban); sonra değişirse güncelleme vardır."""
import hashlib, json, os, re, sys, threading, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
REG = os.path.join(HERE, 'model_watch.json')
STATE = os.path.join(HERE, 'model_watch_state.json')
UA = 'StudioDrive-ModelWatch/1.0'
WEEK = 7 * 24 * 3600

DEFAULTS = [
    {'name': 'Z-Image-Turbo', 'type': 'hf', 'repo': 'Tongyi-MAI/Z-Image-Turbo'},
    {'name': 'Qwen-Image-Edit-2511', 'type': 'hf', 'repo': 'Qwen/Qwen-Image-Edit-2511'},
    {'name': 'Hunyuan3D-2mv', 'type': 'hf', 'repo': 'tencent/Hunyuan3D-2mv'},
    {'name': 'Wan2.2-TI2V-5B', 'type': 'hf', 'repo': 'Wan-AI/Wan2.2-TI2V-5B'},
    {'name': 'SeedVR2', 'type': 'hf', 'repo': 'numz/SeedVR2_comfyUI'},
    {'name': 'Chatterbox', 'type': 'hf', 'repo': 'ResembleAI/chatterbox'},
    {'name': 'Piper-Turkce', 'type': 'hf', 'repo': 'rhasspy/piper-voices', 'path': 'tr'},
    {'name': 'ComfyUI', 'type': 'github', 'repo': 'comfyanonymous/ComfyUI'},
    {'name': 'ComfyUI-GGUF', 'type': 'github', 'repo': 'city96/ComfyUI-GGUF'},
    {'name': 'ComfyUI-SeedVR2', 'type': 'github', 'repo': 'numz/ComfyUI-SeedVR2_VideoUpscaler'},
]

_S = {'items': '', 'running': False, 'last': 0}


def _get(url, timeout=20, headers=None, head=False):
    req = urllib.request.Request(url, headers=dict({'User-Agent': UA}, **(headers or {})), method='HEAD' if head else 'GET')
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read() if not head else b'', dict(r.headers)


def _json(url, **kw):
    body, _ = _get(url, **kw)
    return json.loads(body.decode('utf-8', 'replace'))


def _load(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return default


def _save(path, data):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def safe_name(s):
    return re.sub(r'[^A-Za-z0-9._-]+', '-', str(s)).strip('-')[:40] or 'model'


def fingerprint(it):
    t = it.get('type')
    if t == 'hf':
        repo, path = it['repo'], (it.get('path') or '').strip('/')
        url = 'https://huggingface.co/api/models/%s/tree/main%s?recursive=1' % (repo, ('/' + urllib.parse.quote(path)) if path else '')
        rows = _json(url)
        rx = re.compile(it['files']) if it.get('files') else None
        parts = sorted('%s:%s' % (f['path'], (f.get('lfs') or {}).get('oid') or f.get('oid')) for f in rows if f.get('type') == 'file' and (not rx or rx.search(f['path'])))
        if not parts:
            raise RuntimeError('dosya listesi boş')
        return hashlib.sha1('|'.join(parts).encode()).hexdigest()[:8]
    if t == 'github':
        try:
            return safe_name(_json('https://api.github.com/repos/%s/releases/latest' % it['repo']).get('tag_name') or '')[:12]
        except Exception:
            rows = _json('https://api.github.com/repos/%s/commits?per_page=1' % it['repo'])
            return rows[0]['sha'][:8]
    if t == 'ollama':
        name, _, tag = str(it['model']).partition(':')
        body, _ = _get('https://registry.ollama.ai/v2/library/%s/manifests/%s' % (name, tag or 'latest'), headers={'Accept': 'application/vnd.docker.distribution.manifest.v2+json'})
        return hashlib.sha1(body).hexdigest()[:8]
    if t == 'civitai':
        j = _json('https://civitai.com/api/v1/models/%s' % int(it['id']))
        return str((j.get('modelVersions') or [{}])[0].get('id') or '')[:12]
    if t == 'url':
        _, h = _get(it['url'], head=True)
        return hashlib.sha1(('%s|%s|%s' % (h.get('ETag'), h.get('Last-Modified'), h.get('Content-Length'))).encode()).hexdigest()[:8]
    raise RuntimeError('bilinmeyen tür')


def watch_list(ollama_models=()):
    """Varsayılanlar + kullanıcı kaydı + kurulu Ollama modelleri (kayıttaki aynı ad ezer)."""
    reg = _load(REG, None)
    if reg is None:
        reg = {'items': []}
        try:
            _save(REG, reg)
        except Exception:
            pass
    user = reg.get('items') if isinstance(reg.get('items'), list) else []
    out = {safe_name(i['name']): dict(i) for i in DEFAULTS}
    for m in ollama_models:
        if '/' not in m and not m.startswith('hf.co'):
            out.setdefault(safe_name('Ollama-' + m), {'name': 'Ollama-' + m, 'type': 'ollama', 'model': m})
    for i in user:
        if isinstance(i, dict) and i.get('name'):
            out[safe_name(i['name'])] = i
    return [v for v in out.values() if v.get('enabled', True)]


def check(ollama_models=(), log=print):
    st = _load(STATE, {})
    found = []
    for it in watch_list(ollama_models):
        key = safe_name(it['name'])
        try:
            fp = fingerprint(it)
        except Exception as e:
            log('Model denetimi atlandı:', key, str(e)[:80])
            continue
        rec = st.setdefault(key, {})
        rec['seen'] = fp
        rec.setdefault('base', fp)  # ilk görülen sürüm “kurulu” sayılır
        if fp and rec['base'] != fp:
            found.append('%s:%s' % (key, fp))
    st['_last'] = int(time.time())
    try:
        _save(STATE, st)
    except Exception as e:
        log('Model denetim durumu yazılamadı:', e)
    _S['items'] = '|'.join(found)[:600]
    _S['last'] = st['_last']
    log('Model güncelleme denetimi:', len(found), 'güncelleme var' + (' → ' + _S['items'] if found else ''))
    return found


def summary():
    return _S['items']


def start(get_ollama_models, log=print):
    """Arka plan iş parçacığı: açılışta, sonra saatte bir bakar; son denetim 7 günden eskiyse denetler."""
    if _S['running']:
        return
    _S['running'] = True
    st = _load(STATE, {})
    _S['items'] = '|'.join('%s:%s' % (k, v['seen']) for k, v in st.items() if isinstance(v, dict) and v.get('seen') and v.get('base') != v.get('seen'))[:600]

    def loop():
        time.sleep(90)
        while True:
            try:
                last = int(_load(STATE, {}).get('_last') or 0)
                if time.time() - last > WEEK:
                    check(get_ollama_models(), log)
            except Exception as e:
                log('Model denetimi hatası:', str(e)[:120])
            time.sleep(3600)
    threading.Thread(target=loop, daemon=True, name='model-watch').start()


def accept(name):
    st = _load(STATE, {})
    key = safe_name(name)
    if key in st and st[key].get('seen'):
        st[key]['base'] = st[key]['seen']
        _save(STATE, st)
        return True
    return False


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[:1] == ['--accept']:
        print('tamam' if accept(' '.join(a[1:])) else 'bulunamadı')
    elif a[:1] == ['--now']:
        print(check([], print))
    else:
        print(json.dumps(_load(STATE, {}), ensure_ascii=False, indent=1))
