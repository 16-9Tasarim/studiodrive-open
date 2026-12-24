#!/usr/bin/env python3
"""StudioDrive AI PC yardımcı araçları (ai_agent.py tarafından ayrı süreç olarak çağrılır).

Her araç kendi Python ortamında çalışır; iş bitince bellek tamamen boşalır.
  tts    Türkçe seslendirme: Piper (hızlı, tek ses) ya da Chatterbox Multilingual (doğal ses, izinli ses klonlama)
  stt    Ses / video → metin + SRT altyazı (mlx-whisper, Apple Silicon)
  rmbg   Arka plan silme (rembg + BiRefNet) → saydam PNG

Girdi: tek JSON (stdin). Çıktı: tek satır JSON (stdout). Hatalar {"error": "..."} olarak döner.
"""
import json, os, subprocess, sys, tempfile, time

# Ajan bu betiği `python -I` (yalıtılmış) ile çalıştırır: betiğin klasörü sys.path'e girmez ve tr_norm bulunamazdı
# (Türkçe sayı/tarih okunuşu sessizce devre dışı kalıyordu). Kendi klasörümüzü açıkça ekliyoruz.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
TOOLS_DIR = os.environ.get('STUDIO_TOOLS_DIR', '/Volumes/StudioAI/AI/Tools')
# mlx_whisper ve bazı kitaplıklar ffmpeg'i PATH'ten arar; arka plan uygulamasında PATH dar olduğundan Tools/bin başa eklenir.
os.environ['PATH'] = os.pathsep.join([os.path.join(TOOLS_DIR, 'bin'), '/opt/homebrew/bin', '/usr/local/bin', os.environ.get('PATH', '')])
PIPER_VOICES = os.path.join(TOOLS_DIR, 'piper-voices')
WHISPER_REPO = os.environ.get('STUDIO_WHISPER', 'mlx-community/whisper-large-v3-turbo')


def out(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def ffmpeg():
    for p in ('/Volumes/StudioAI/AI/Tools/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'):
        if os.path.isfile(p):
            return p
    try:   # araç ortamındaki imageio-ffmpeg'in hazır ffmpeg'i
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def to_m4a(wav_path):
    """WAV'ı AAC (m4a) yapar; ffmpeg yoksa WAV kalır."""
    ff = ffmpeg()
    if not ff:
        return wav_path
    dst = wav_path[:-4] + '.m4a'
    r = subprocess.run([ff, '-y', '-loglevel', 'error', '-i', wav_path, '-af', 'loudnorm=I=-18:TP=-1.5:LRA=11', '-ar', '44100', '-c:a', 'aac', '-b:a', '160k', dst], capture_output=True)
    return dst if r.returncode == 0 and os.path.getsize(dst) > 0 else wav_path


def split_text(text, limit=280):
    """Uzun metni cümle sınırlarından parçalar (modeller uzun girdide kayar)."""
    import re
    parts, cur = [], ''
    for s in re.split(r'(?<=[.!?…])\s+|\n+', text.strip()):
        s = s.strip()
        if not s:
            continue
        if len(cur) + len(s) + 1 <= limit:
            cur = (cur + ' ' + s).strip()
        else:
            if cur:
                parts.append(cur)
            while len(s) > limit:
                cut = s.rfind(',', 0, limit)
                cut = cut if cut > limit // 2 else limit
                parts.append(s[:cut + 1].strip())
                s = s[cut + 1:].strip()
            cur = s
    if cur:
        parts.append(cur)
    return parts


def tts_piper(text, dest_wav, speed, voice_name=''):
    import wave
    from piper import PiperVoice
    models = sorted(f for f in os.listdir(PIPER_VOICES) if f.startswith('tr_TR') and f.endswith('.onnx'))
    if not models:
        raise RuntimeError('Piper Türkçe sesi kurulu değil (install-ai-models.sh).')
    # Seçilen ses kuruluysa o; değilse dfki, o da yoksa bulunan ilk Türkçe ses.
    pick = next((m for m in models if voice_name and voice_name in m), None) or next((m for m in models if 'dfki' in m), models[-1])
    voice = PiperVoice.load(os.path.join(PIPER_VOICES, pick))
    with wave.open(dest_wav, 'wb') as wf:
        try:  # piper-tts 1.3+
            from piper import SynthesisConfig
            voice.synthesize_wav(text, wf, syn_config=SynthesisConfig(length_scale=1.0 / max(0.5, min(2.0, speed))))
        except ImportError:
            voice.synthesize(text, wf, length_scale=1.0 / max(0.5, min(2.0, speed)))
    return 'Piper · ' + pick.replace('.onnx', '')


def tts_chatterbox(text, dest_wav, ref_path, exaggeration):
    import torch, torchaudio
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    model = ChatterboxMultilingualTTS.from_pretrained(device=device)
    chunks = []
    for part in split_text(text):
        kw = {'language_id': 'tr', 'exaggeration': exaggeration}
        if ref_path:
            kw['audio_prompt_path'] = ref_path
        chunks.append(model.generate(part, **kw).cpu())
        chunks.append(torch.zeros(1, int(model.sr * 0.25)))  # cümle arası kısa sessizlik
    torchaudio.save(dest_wav, torch.cat(chunks, dim=1), model.sr)
    return 'Chatterbox Multilingual' + (' · klon' if ref_path else '')


def tts_freya(text, dest_wav):
    """FreyaTTS-small (Apache-2.0, Türkçe; MLX portu erayack/freya-tts-mlx). Yan cümle sınırı 296 karakter."""
    import numpy as np
    from freya_mlx.tts import FreyaMLX, write_wav
    tts = FreyaMLX()
    pieces = []
    for part in split_text(text, 110):
        while len(part) > 250:      # tek cümle çok uzunsa virgül / boşluktan böl
            cut = max(part.rfind(',', 0, 250), part.rfind(' ', 0, 250))
            cut = cut if cut > 60 else 250
            pieces.append(part[:cut + 1].strip()); part = part[cut + 1:].strip()
        if part:
            pieces.append(part)
    chunks = []
    for part in pieces:
        w = np.asarray(tts.synthesize(part).wav).reshape(-1)
        chunks.append(w)
        chunks.append(np.zeros(int(48000 * 0.22), dtype=w.dtype))
    write_wav(dest_wav, np.concatenate(chunks))
    return 'FreyaTTS-small'


def _transcribe_ref(wav):
    """Örnek sesin dökümü (OmniVoice ref_text ister). Whisper ana araç ortamında kurulu; oradan ayrı süreçle çağrılır."""
    py = os.path.join(TOOLS_DIR, 'venv/bin/python')
    try:
        r = subprocess.run([py, '-I', os.path.abspath(__file__)], input=json.dumps({'tool': 'stt', 'src': wav, 'language': 'tr'}),
                           capture_output=True, text=True, timeout=600)
        return (json.loads(r.stdout.strip().splitlines()[-1]).get('text') or '').strip()
    except Exception:
        return ''


def tts_omnivoice(text, dest_wav, ref_path, ref_text, speed):
    """OmniVoice (k2-fsa; 600+ dil, örnek sesten klonlama). generate() → list[np.ndarray], 24 kHz. Ortam: Tools/omnivoice."""
    os.environ.setdefault('HF_HOME', os.path.join(TOOLS_DIR, 'hf-cache'))
    import numpy as np, soundfile as sf, torch
    from omnivoice import OmniVoice
    tmp = []
    try:
        ref = None
        if ref_path:
            ref = tempfile.mktemp(suffix='.wav'); tmp.append(ref)
            subprocess.run([ffmpeg(), '-y', '-v', 'error', '-i', ref_path, '-t', '15', '-ac', '1', '-ar', '24000', ref], check=True, capture_output=True)
            ref_text = (ref_text or '').strip() or _transcribe_ref(ref)
            if not ref_text:
                raise RuntimeError('Örnek sesteki konuşma çözülemedi; daha net, 5–15 saniyelik bir kayıt deneyin.')
        device = 'mps' if torch.backends.mps.is_available() else 'cpu'
        model = OmniVoice.from_pretrained('k2-fsa/OmniVoice', device_map=device, dtype=torch.float32)
        kw = {'language': 'tr'}
        if ref:
            kw.update(ref_audio=ref, ref_text=ref_text)
        if speed and abs(float(speed) - 1.0) > 0.01:
            kw['speed'] = max(0.5, min(2.0, float(speed)))
        chunks = []
        for part in split_text(text):
            w = np.asarray(model.generate(text=part, **kw)[0], dtype='float32').reshape(-1)
            chunks.append(w)
            chunks.append(np.zeros(int(24000 * 0.25), dtype='float32'))
            if 'ref_audio' not in kw and len(w) > 24000 * 2:
                # Örnek ses verilmediyse model her parçada başka ses seçer: ilk parçayı sonrakilere örnek yap (tek ses kalsın).
                first = tempfile.mktemp(suffix='.wav'); tmp.append(first)
                sf.write(first, w[:24000 * 15], 24000)
                kw.update(ref_audio=first, ref_text=part)
        sf.write(dest_wav, np.concatenate(chunks), 24000)
        return 'OmniVoice' + (' · klon' if ref else '')
    finally:
        for p in tmp:
            try:
                os.unlink(p)
            except OSError:
                pass


def srt_time(t):
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f'{h:02d}:{m:02d}:{s:02d},{ms:03d}'


def do_stt(src, language):
    import mlx_whisper
    kw = {'path_or_hf_repo': WHISPER_REPO}
    if language and language != 'auto':
        kw['language'] = language
    r = mlx_whisper.transcribe(src, **kw)
    segs = [s for s in r.get('segments', []) if (s.get('text') or '').strip()]
    srt = '\n'.join(f"{i}\n{srt_time(s['start'])} --> {srt_time(s['end'])}\n{s['text'].strip()}\n" for i, s in enumerate(segs, 1))
    return {'text': (r.get('text') or '').strip(), 'srt': srt, 'language': r.get('language') or language or '',
            'duration': round(segs[-1]['end'], 1) if segs else 0, 'segments': len(segs)}


def do_rmbg(src, dest_png, model):
    from rembg import new_session, remove
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    with Image.open(src) as im:
        res = remove(im.convert('RGBA'), session=new_session(model), post_process_mask=True)
    res.save(dest_png, 'PNG', optimize=True)
    return res.size


def do_prep3d(items, model):
    """Çok açılı 3D için her açıyı hazırlar: arka plan silinir, nesne kırpılıp beyaz kare zeminde ortalanır (1024 px)."""
    from rembg import new_session, remove
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    session = new_session(model)
    done = []
    for it in items:
        with Image.open(it['src']) as im:
            rgba = im.convert('RGBA')
        # Zaten saydam arka planlı PNG ise yeniden dekupe etme.
        if rgba.getchannel('A').getextrema()[0] > 250:
            rgba = remove(rgba, session=session, post_process_mask=True)
        box = rgba.getchannel('A').point(lambda v: 255 if v > 16 else 0).getbbox()
        if box:
            rgba = rgba.crop(box)
        side = int(max(rgba.size) * 1.18) or 1
        canvas = Image.new('RGBA', (side, side), (255, 255, 255, 255))
        canvas.alpha_composite(rgba, ((side - rgba.width) // 2, (side - rgba.height) // 2))
        canvas.convert('RGB').resize((1024, 1024), Image.LANCZOS).save(it['dest'], 'PNG')
        done.append(it['dest'])
    return done


def main():
    try:
        job = json.loads(sys.stdin.read() or '{}')
    except Exception:
        return out({'error': 'Geçersiz girdi.'})
    tool = job.get('tool')
    t0 = time.monotonic()
    try:
        if tool == 'tts':
            text = (job.get('text') or '').strip()
            if not text:
                return out({'error': 'Metin boş.'})
            dest = job['dest']
            try:  # Sayı / tarih / para / kısaltmaları okunuşa çevir (Türkçe telaffuz kalitesinin en büyük kaybı buradaydı)
                from tr_norm import tr_normalize
                norm = tr_normalize(text)
                if norm:
                    text = norm
            except Exception:
                pass
            if job.get('engine') == 'freya':
                label = tts_freya(text, dest)
            elif job.get('engine') == 'omnivoice':
                label = tts_omnivoice(text, dest, job.get('ref') or None, job.get('ref_text') or '', float(job.get('speed') or 1.0))
            elif job.get('engine') == 'chatterbox':
                label = tts_chatterbox(text, dest, job.get('ref') or None, float(job.get('emotion') or 0.5))
            else:
                label = tts_piper(text, dest, float(job.get('speed') or 1.0), str(job.get('voice') or ''))
            final = to_m4a(dest)
            if final != dest:
                os.unlink(dest)
            return out({'file': final, 'label': label, 'sec': round(time.monotonic() - t0, 1)})
        if tool == 'stt':
            r = do_stt(job['src'], job.get('language') or 'tr')
            r['sec'] = round(time.monotonic() - t0, 1)
            return out(r)
        if tool == 'rmbg':
            w, h = do_rmbg(job['src'], job['dest'], job.get('model') or 'birefnet-general')
            return out({'file': job['dest'], 'width': w, 'height': h, 'sec': round(time.monotonic() - t0, 1)})
        if tool == 'prep3d':
            files = do_prep3d(job.get('items') or [], job.get('model') or 'birefnet-general')
            return out({'files': files, 'sec': round(time.monotonic() - t0, 1)})
        if tool == 'probe':
            found = {}
            for mod in ('piper', 'mlx_whisper', 'rembg', 'chatterbox'):
                try:
                    __import__(mod)
                    found[mod] = True
                except Exception:
                    found[mod] = False
            return out(found)
        out({'error': 'Bilinmeyen araç: ' + str(tool)})
    except ModuleNotFoundError as e:
        out({'error': f'Gerekli paket kurulu değil ({e.name}). AI PC’de install-ai-models.sh --voice çalıştırın.'})
    except Exception as e:
        out({'error': str(e)[:400]})


if __name__ == '__main__':
    main()
