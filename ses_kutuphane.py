#!/usr/bin/env python3
"""Türkçe ses kütüphanesi: açık lisanslı konuşma veri setlerinden (FLEURS CC-BY-4.0, yedek: MediaSpeech CC-BY-4.0)
kadın/erkek örnek sesler çıkarır → /Volumes/StudioAI/AI/Tools/voices/<ad>.wav + voices.json (Chatterbox referans sesi)."""
import json, os, subprocess, sys, time, urllib.request, urllib.parse

TOOLS = '/Volumes/StudioAI/AI/Tools'
OUT = os.path.join(TOOLS, 'voices')
FF = os.path.join(TOOLS, 'bin', 'ffmpeg')
SRC = [
    ('google/fleurs', 'tr_tr', 'Google FLEURS (CC BY 4.0)'),
    ('ymoslem/MediaSpeech', 'tr', 'MediaSpeech (CC BY 4.0)'),
]


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def get(url, timeout=120):
    req = urllib.request.Request(url, headers={'User-Agent': 'StudioDrive/1.0'})
    last = None
    for i in range(6):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
            time.sleep(4 + i * 6)
    raise last


def rows(ds, cfg, split, offset, n=100):
    u = 'https://datasets-server.huggingface.co/rows?' + urllib.parse.urlencode({'dataset': ds, 'config': cfg, 'split': split, 'offset': offset, 'length': n})
    return json.loads(get(u)).get('rows', [])


def main():
    os.makedirs(OUT, exist_ok=True)
    ff = FF if os.path.isfile(FF) else 'ffmpeg'
    manifest = []
    mf = os.path.join(OUT, 'voices.json')
    if os.path.isfile(mf):
        manifest = json.load(open(mf, encoding='utf-8'))
    manifest = [m for m in manifest if not m['id'].startswith('tr-')]
    for old in os.listdir(OUT):
        if old.startswith('tr-') and old.endswith('.wav'):
            os.remove(os.path.join(OUT, old))
    for ds, cfg, lic in SRC:
        try:
            log('Veri seti deneniyor:', ds, cfg)
            cands = []
            for off in range(0, 6000, 450):
                try:
                    got = rows(ds, cfg, 'train', off, 14)
                except Exception as e:
                    log('  satır alınamadı', off, str(e)[:60])
                    break
                if not got:
                    break
                cands += got
            log('  aday satır:', len(cands))
            if not cands:
                continue
            scored = []
            import numpy as np
            for r in cands:
                row = r.get('row', {})
                au = row.get('audio')
                src = au[0].get('src') if isinstance(au, list) and au else None
                if not src:
                    continue
                try:
                    raw = get(src)
                    p = subprocess.run([ff, '-v', 'error', '-i', 'pipe:0', '-t', '12', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'], input=raw, capture_output=True)
                    x = np.frombuffer(p.stdout, dtype=np.float32)
                    if len(x) < 16000 * 6:
                        continue
                    f0s = []
                    for i in range(0, len(x) - 1600, 800):
                        fr = x[i:i + 1600] - np.mean(x[i:i + 1600])
                        if np.sqrt(np.mean(fr ** 2)) < 0.02:
                            continue
                        ac = np.correlate(fr, fr, 'full')[len(fr) - 1:]
                        lo, hi = 16000 // 400, 16000 // 70
                        k = lo + int(np.argmax(ac[lo:hi]))
                        if ac[k] > 0.35 * ac[0]:
                            f0s.append(16000.0 / k)
                    if len(f0s) < 15:
                        continue
                    scored.append((float(np.median(f0s)), src, raw))
                except Exception as e:
                    log('  aday atlandı', str(e)[:60])
            log('  puanlanan:', len(scored), [round(f) for f, _, _ in scored][:30])
            scored.sort(key=lambda t: t[0])
            fem = [t for t in scored if t[0] >= 175]
            mal = [t for t in scored if t[0] < 150]
            def spread(lst, n):
                if len(lst) <= n:
                    return lst
                return [lst[int(i * (len(lst) - 1) / (n - 1))] for i in range(n)]
            made = 0
            for key, lab, lst in (('k', 'Kadın', spread(fem, 6)), ('e', 'Erkek', spread(mal, 6))):
                for i, (f0, src, raw) in enumerate(lst, 1):
                    vid = f'tr-{key}{i}'
                    dest = os.path.join(OUT, vid + '.wav')
                    tmp = dest + '.src'
                    try:
                        open(tmp, 'wb').write(raw)
                        r = subprocess.run([ff, '-y', '-v', 'error', '-i', tmp, '-t', '10', '-ac', '1', '-ar', '24000',
                                            '-af', 'highpass=f=70,loudnorm=I=-20:TP=-2', dest], capture_output=True, text=True)
                        if r.returncode != 0 or not os.path.isfile(dest) or os.path.getsize(dest) < 20000:
                            log('  ffmpeg başarısız', vid, r.stderr[-200:])
                            continue
                        manifest.append({'id': vid, 'label': f'{lab} {i} Türkçe', 'source': lic, 'f0': round(f0)})
                        made += 1
                        log('  hazır:', vid, round(f0), 'Hz')
                    except Exception as e:
                        log('  yazılamadı', vid, e)
                    finally:
                        try:
                            os.remove(tmp)
                        except OSError:
                            pass
            if made:
                json.dump(manifest, open(mf, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
                log('Tamam:', made, 'ses —', lic)
                return
        except Exception as e:
            log('Veri seti hatası:', ds, e)
    log('Hiç ses üretilemedi.')


main()
