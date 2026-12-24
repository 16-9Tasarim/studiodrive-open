#!/usr/bin/env python3
"""StudioDrive AI Studio agent for macOS.

Connects the local Ollama server and the StudioAI disk to your StudioDrive server without opening any
port: the agent only makes outbound HTTPS requests to ai-bridge.php, runs the
queued chat on 127.0.0.1:11434, handles file creation, and streams the text back.

The agent key is read from the macOS Keychain (service "StudioDrive-AI").
"""
import base64, glob, json, math, os, re, shutil, subprocess, sys, tempfile, threading, time, urllib.error, urllib.parse, urllib.request, uuid

VERSION = '2.14.78'
TURKISH_SYSTEM = (
    "Sen StudioDrive için çalışan uzman ve yardımsever bir yapay zekâ asistanısın. "
    "ÇOK ÖNEMLİ KURAL: Kullanıcı aksi bir dil talep etmedikçe BÜTÜN yanıtlarını, açıklamalarını "
    "ve düşüncelerini kesinlikle ve daima TÜRKÇE olarak ver. "
    "Yalnızca kod parçalarını, terminal komutlarını, dosya yollarını ve teknik terimleri orijinal bırak."
)

SERVICE = 'StudioDrive-AI'
CONFIG_DIR = os.path.expanduser('~/Library/Application Support/StudioDrive-AI')
OLLAMA = os.environ.get('STUDIO_OLLAMA', 'http://127.0.0.1:11434')
COMFY_URL = os.environ.get('STUDIO_COMFY', 'http://127.0.0.1:8188')
COMFY_OUTPUT = '/Volumes/StudioAI/AI/ComfyUI/output'
UA = 'StudioDrive-AI-Agent/' + VERSION
FLUSH_SECONDS = 0.35
KEEPALIVE_SECONDS = 8
DEFAULT_WORK_DIR = '/Volumes/StudioAI/Projects/LocalWorkspace'


ERR_TIMES = []
STARTED_AT = time.time()


def log(*a):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), *a, flush=True)
    try:
        if any('hata' in str(x).lower() for x in a[:2]):
            ERR_TIMES.append(time.time()); del ERR_TIMES[:-200]
    except Exception:
        pass


def health_summary():
    """Sitedeki sağlık satırı için kısa durum: boş disk (GB), açık kalma süresi (dk), son 1 saatteki hata sayısı, toplam bellek."""
    try:
        st = os.statvfs('/Volumes/StudioAI'); disk = int(st.f_bavail * st.f_frsize / 1e9)
    except Exception:
        disk = -1
    now = time.time()
    return 'disk=%d|up=%d|err=%d|ram=%d' % (disk, int((now - STARTED_AT) / 60), sum(1 for t in ERR_TIMES if now - t < 3600), int(globals().get('RAM_GB', 0)))


def load_config():
    try:
        with open(os.path.join(CONFIG_DIR, 'config.json'), encoding='utf-8') as f:
            d = json.load(f)
            return d if isinstance(d, dict) else {}
    except FileNotFoundError:
        return {}
    except Exception as e:
        log('config.json okunamadı:', e)
        return {}


def load_key():
    r = subprocess.run(['/usr/bin/security', 'find-generic-password', '-s', SERVICE, '-a', 'agent', '-w'],
                       capture_output=True, text=True)
    key = r.stdout.strip()
    if r.returncode != 0 or len(key) != 64:
        log('Anahtar Keychain içinde bulunamadı. Kurulum betiğini çalıştırın.')
        sys.exit(2)
    return key


class Bridge:
    def __init__(self, server, key):
        self.url = server.rstrip('/') + '/ai-bridge.php'
        self.key = key

    def call(self, payload, timeout=30):
        req = urllib.request.Request(self.url, data=json.dumps(payload).encode('utf-8'), method='POST', headers={
            'Content-Type': 'application/json', 'X-Studio-AI-Agent': self.key, 'User-Agent': UA})
        # Tanı (2.14.73): yavaş köprü çağrıları kayda yazılır (hangi adım, kaç bayt, kaç saniye).
        t0 = time.time(); act = payload.get('action'); size = len(req.data or b'')
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                out = json.load(r)
        except Exception as e:
            if act != 'poll' or time.time() - t0 > 12:
                log('Köprü HATA: %s %s %.1f KB %.1f sn → %s' % (act, str(payload.get('id') or '')[:8], size / 1024, time.time() - t0, str(e)[:120]))
            raise
        dt = time.time() - t0
        if (act == 'poll' and dt > 12) or (act != 'poll' and (dt > 2 or payload.get('done'))):
            log('Köprü: %s %s %.1f KB %.1f sn%s' % (act, str(payload.get('id') or '')[:8], size / 1024, dt, ' (son)' if payload.get('done') else ''))
        return out



def convert_animated_to_mp4(input_bytes, output_path, fps=24):
    try:
        import av
        from PIL import Image, ImageSequence
        import io
        im = Image.open(io.BytesIO(input_bytes))
        frames = [f.copy().convert("RGB") for f in ImageSequence.Iterator(im)]
        if not frames:
            return None
        w, h = frames[0].size
        w = w - (w % 2)
        h = h - (h % 2)
        container = av.open(output_path, mode="w")
        stream = container.add_stream("libx264", rate=fps)
        stream.width = w
        stream.height = h
        stream.pix_fmt = "yuv420p"
        stream.options = {"crf": "22", "preset": "fast"}
        for f in frames:
            if f.size != (w, h):
                f = f.resize((w, h), Image.Resampling.LANCZOS)
            frame = av.VideoFrame.from_image(f)
            for packet in stream.encode(frame):
                container.mux(packet)
        for packet in stream.encode():
            container.mux(packet)
        container.close()
        if os.path.exists(output_path) and os.path.getsize(output_path) > 0:
            with open(output_path, 'rb') as f:
                return f.read()
    except Exception as e:
        log("MP4 dönüştürme hatası:", e)
    return None


LAST_MODELS = []


def installed_models(allow):
    out = _installed_models(allow)
    if len(out) > 1 or not LAST_MODELS:
        LAST_MODELS[:] = out
    return out


def _installed_models(allow):
    try:
        with urllib.request.urlopen(urllib.request.Request(OLLAMA + '/api/tags', headers={'User-Agent': UA}), timeout=5) as r:
            names = [m['name'] for m in json.load(r).get('models', [])]
    except Exception:
        # Ollama o an yanıt vermediyse (model yüklüyor / meşgul) son bilinen listeyi koru: yoksa site yalnız küçük modeli görüp
        # hikâye yazarını qwen2.5:3b'ye düşürüyordu.
        return list(LAST_MODELS) or ['qwen2.5:3b']

    # Sistemi yavaşlatan, hafızayı tüketen 20 GB'lık gereksiz modelleri gizle:
    EXCLUDED_SLOW = {'deepseek-r1:32b', 'deepseek-local:latest', 'kod-asistani:latest'}
    names = [n for n in names if n not in EXCLUDED_SLOW]
    if allow:
        names = [n for n in names if n in allow]

    # Büyük/yetenekli genel modeller önce: 3B modeller uzun metinde aynı cümleleri tekrar etmeye eğilimli.
    priority = ['gemma4:31b', 'gemma3:27b', 'qwen3:32b', 'qwen3:14b', 'gemma3:12b', 'qwen3:8b', 'qwen2.5:14b', 'qwen2.5:7b', 'gemma3:4b',
                'turkce-cevirmen:latest', 'qwen2.5:3b', 'qwen3-coder:30b']
    sorted_names = [n for n in priority if n in names]
    for n in names:
        if n not in sorted_names:
            sorted_names.append(n)
    return sorted_names or ['qwen2.5:3b']


# ---------------------------------------------------------------------------
# Yedek web araması (Gemini anahtarı yoksa): DuckDuckGo HTML sonuçları + ilk sayfaların metni. Asıl yol: sunucuda Google (Gemini).
# ---------------------------------------------------------------------------
def _html_text(html):
    html = re.sub(r'(?is)<(script|style|noscript|svg|header|footer|nav|form)[^>]*>.*?</\1>', ' ', html)
    txt = re.sub(r'(?s)<[^>]+>', ' ', html)
    for a, b in (('&nbsp;', ' '), ('&amp;', '&'), ('&quot;', '"'), ('&#39;', "'"), ('&lt;', '<'), ('&gt;', '>')):
        txt = txt.replace(a, b)
    return re.sub(r'\s+', ' ', txt).strip()


def weather_note(q):
    """Hava durumu soruları için Open-Meteo (anahtarsız, ücretsiz): yer adını bulur, güncel ve günlük tahmini döndürür."""
    if not re.search(r'hava|sıcaklık|yağmur|yağış|kar yağ|rüzgar|rüzgâr|weather|forecast', q, re.I):
        return ''
    words = [w for w in re.findall(r"[A-Za-zÇĞİÖŞÜçğıöşü]{4,}", q) if not re.match(r'(hava|nasıl|bugün|yarın|durumu|sıcaklık|yağmur|olacak|weather|today|tomorrow)', w, re.I)]
    place = None
    for w in words:
        for cand in (w, w[:-2], w[:-3], w[:-4]):
            if len(cand) < 4:
                continue
            try:
                u = 'https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=' + urllib.parse.quote(cand)
                with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=8) as r:
                    res = (json.load(r).get('results') or [])
                if res:
                    place = res[0]
                    break
            except Exception:
                continue
        if place:
            break
    if not place:
        return ''
    f = ('https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&timezone=auto&forecast_days=3'
         '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,wind_speed_10m,weather_code'
         '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max' % (place['latitude'], place['longitude']))
    with urllib.request.urlopen(urllib.request.Request(f, headers={'User-Agent': UA}), timeout=10) as r:
        d = json.load(r)
    c, dl = d.get('current', {}), d.get('daily', {})
    lines = ['%s (%s) — Open-Meteo, yerel saat %s: şu an %s°C (hissedilen %s°C), nem %%%s, rüzgâr %s km/sa, yağış %s mm, hava kodu %s (WMO).' % (
        place.get('name'), place.get('admin1', ''), c.get('time'), c.get('temperature_2m'), c.get('apparent_temperature'),
        c.get('relative_humidity_2m'), c.get('wind_speed_10m'), c.get('precipitation'), c.get('weather_code'))]
    for i, day in enumerate(dl.get('time', [])):
        lines.append('%s: en düşük %s°C, en yüksek %s°C, yağış %s mm, en fazla rüzgâr %s km/sa' % (
            day, dl['temperature_2m_min'][i], dl['temperature_2m_max'][i], dl['precipitation_sum'][i], dl['wind_speed_10m_max'][i]))
    return 'HAVA DURUMU (Open-Meteo; güncel veri — yanıtta bunu kullan, kaynak olarak open-meteo.com yaz):\n' + '\n'.join(lines)


def web_search(query, n=6, pages=2):
    q = re.sub(r'\s+', ' ', query).strip()[:300]
    if not q:
        return []
    req = urllib.request.Request('https://html.duckduckgo.com/html/', data=urllib.parse.urlencode({'q': q, 'kl': 'tr-tr'}).encode(),
                                 headers={'User-Agent': 'Mozilla/5.0 (Macintosh) StudioDrive', 'Content-Type': 'application/x-www-form-urlencoded'})
    with urllib.request.urlopen(req, timeout=12) as r:
        html = r.read().decode('utf-8', 'replace')
    if 'result__a' not in html:
        # html.duckduckgo.com bot denetimine takılabilir: lite sürümü dene
        req = urllib.request.Request('https://lite.duckduckgo.com/lite/', data=urllib.parse.urlencode({'q': q, 'kl': 'tr-tr'}).encode(),
                                     headers={'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Safari/605.1.15', 'Content-Type': 'application/x-www-form-urlencoded'})
        with urllib.request.urlopen(req, timeout=12) as r:
            lite = r.read().decode('utf-8', 'replace')
        out = []
        for m in re.finditer(r"(?s)<a[^>]+href=\"([^\"]+)\"[^>]*class=['\"]result-link['\"][^>]*>(.*?)</a>.*?class=['\"]result-snippet['\"][^>]*>(.*?)</td>", lite):
            u = urllib.parse.parse_qs(urllib.parse.urlparse(m.group(1)).query).get('uddg', [m.group(1)])[0]
            if u.startswith('http'):
                out.append({'title': _html_text(m.group(2))[:160], 'url': u, 'snippet': _html_text(m.group(3))[:400]})
            if len(out) >= n:
                break
        if out:
            return out
    out = []
    for m in re.finditer(r'(?s)<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>(.*?)</a>.*?(?:class="result__snippet"[^>]*>(.*?)</a>|</div>)', html):
        href = m.group(1).replace('&amp;', '&')
        u = urllib.parse.parse_qs(urllib.parse.urlparse(href).query).get('uddg', [href])[0]
        if not u.startswith('http') or 'duckduckgo.com/y.js' in u:
            continue
        out.append({'title': _html_text(m.group(2))[:160], 'url': u, 'snippet': _html_text(m.group(3) or '')[:400]})
        if len(out) >= n:
            break
    for item in out[:pages]:
        try:
            r = urllib.request.urlopen(urllib.request.Request(item['url'], headers={'User-Agent': 'Mozilla/5.0 (Macintosh) StudioDrive'}), timeout=8)
            if 'text/html' in (r.headers.get('Content-Type') or ''):
                item['text'] = _html_text(r.read(600000).decode('utf-8', 'replace'))[:3000]
        except Exception:
            pass
    return out


def web_context(messages):
    last = next((m for m in reversed(messages) if m.get('role') == 'user'), None)
    if not last:
        return ''
    q = str(last.get('content') or '')
    q = re.sub(r'^\[Bağlam[^\]]*\]\s*', '', q)          # sitenin eklediği görünmez zaman bağlamı
    q = re.sub(r'(?s)--- Eklenen Dosya:.*?\n---', ' ', q)    # belge eklerini aramaya katma
    try:
        wn = weather_note(q[-400:])
        if wn:
            return wn
    except Exception as e:
        log('Hava durumu alınamadı:', e)
    try:
        res = web_search(q[-400:])
    except Exception as e:
        log('Web araması yapılamadı:', e)
        return 'İNTERNET ARAMASI: arama şu an yapılamadı; bunu kullanıcıya belirt ve bildiklerinle yanıtla, bilgilerin eski olabileceğini söyle.'
    if not res:
        return 'İNTERNET ARAMASI: sonuç bulunamadı; bildiklerinle yanıtla ve bilgilerin eski olabileceğini belirt.'
    parts = []
    for i, r in enumerate(res, 1):
        parts.append(f"[{i}] {r['title']}\n{r['url']}\n{r.get('text') or r['snippet']}")
    return ('İNTERNET ARAMA SONUÇLARI (güncel; yanıtta bunları kullan, ilgili cümlenin sonunda [1], [2] gibi kaynak numarası ver ve '
            'yanıtın sonunda “Kaynaklar:” başlığıyla kullandığın bağlantıları listele; sonuçlarda olmayan bilgiyi uydurma):\n\n' + '\n\n'.join(parts))


class Generation(threading.Thread):
    def __init__(self, model, messages, web=False, web_context=''):
        super().__init__(daemon=True)
        self.model, self.messages, self.web, self.web_context = model, messages, web, web_context
        self.lock = threading.Lock()
        self.buffer, self.error, self.finished = [], '', False
        self.response = None
        self.cancelled = threading.Event()
        self.thinking = False
        self.text = ''
        self.looped = False

    def _push(self, s):
        if s:
            with self.lock:
                self.buffer.append(s)

    @staticmethod
    def _norm_line(line):
        # “Kare 3: …”, “• 2) …” gibi numaralı önekleri atıp cümlenin kendisini karşılaştırır.
        t = line.strip().lower()
        t = re.sub(r'^[\s*•\-–#>\d.)]+', '', t)
        m = re.match(r'^[^:]{1,24}:\s*(.+)$', t)
        if m:
            t = m.group(1)
        return re.sub(r'[^\w]+', ' ', t).strip()

    def _repeating(self):
        """Küçük modeller bazen aynı satırı/paragrafı defalarca yazar; 3. tekrar görülünce üretim durdurulur."""
        lines = [self._norm_line(x) for x in self.text.split('\n')]
        lines = [x for x in lines if len(x) >= 25]
        if len(lines) < 3:
            return False
        last = lines[-1]
        if lines.count(last) >= 3:
            return True
        # Aynı cümle tek satırda tekrar ediyorsa
        sents = [x.strip() for x in re.split(r'[.!?]\s+', self.text[-3000:]) if len(x.strip()) >= 30]
        return len(sents) >= 4 and sents.count(sents[-2]) >= 4

    def take(self):
        with self.lock:
            s, self.buffer = ''.join(self.buffer), []
            return s

    def cancel(self):
        self.cancelled.set()
        try:
            if self.response:
                self.response.close()
        except Exception:
            pass

    def run(self):
        msgs = self.messages[:]
        sys_prompt = build_system_prompt()
        has_system = False
        for m in msgs:
            if m.get('role') == 'system':
                m['content'] = sys_prompt + "\n\n" + str(m.get('content') or '')
                has_system = True
                break
        if not has_system:
            msgs.insert(0, {'role': 'system', 'content': sys_prompt})
        if self.web:
            self._push('')
            # Google araması sunucuda (Gemini + Google Arama) yapıldıysa o not kullanılır; yoksa yedek: DuckDuckGo.
            ctx = self.web_context or web_context(self.messages)
            if ctx:
                msgs[0]['content'] += '\n\n' + ctx
        # Tekrar cezası ve geniş bağlam: Ollama'nın varsayılan küçük bağlamı uzun sohbetlerde başı keser ve modeli döngüye sokar.
        # Bağlam penceresi içeriğe göre: eklenen belgeler (≈3 karakter/belirteç) sığsın, 36 GB bellek aşılmasın.
        chars = sum(len(str(m.get('content') or '')) for m in msgs)
        big = re.search(r'(27|30|31|32|70)b', self.model.lower()) is not None
        ctx = max(8192, min(24576 if big else 32768, int(chars / 3) + 4096))
        ctx = (ctx + 2047) // 2048 * 2048
        opts = {'temperature': 0.7, 'top_p': 0.9, 'top_k': 40, 'repeat_penalty': 1.15, 'repeat_last_n': 512,
                'num_ctx': ctx, 'num_predict': 4096}
        body = json.dumps({'model': self.model, 'messages': msgs, 'stream': True, 'keep_alive': '30m', 'options': opts}).encode()
        comfy_free(ollama_model_gb(self.model))  # bellek yöneticisi: sığmıyorsa görsel/video modelleri sohbet modeline yer açar
        try:
            req = urllib.request.Request(OLLAMA + '/api/chat', data=body, headers={'Content-Type': 'application/json', 'User-Agent': UA})
            self.response = urllib.request.urlopen(req, timeout=600)
            for line in self.response:
                if self.cancelled.is_set():
                    break
                if not line.strip():
                    continue
                d = json.loads(line)
                if d.get('error'):
                    self.error = str(d['error'])[:300]
                    break
                msg = d.get('message') or {}
                thought, content = msg.get('thinking') or '', msg.get('content') or ''
                if thought and not self.thinking:
                    self.thinking = True
                    self._push('<think>')
                self._push(thought)
                if content and self.thinking:
                    self.thinking = False
                    self._push('</think>\n')
                self._push(content)
                if content:
                    self.text += content
                    if '\n' in content or len(self.text) % 400 < len(content):
                        if self._repeating():
                            self.looped = True
                            self._push('\n\n_(Model aynı metni tekrar etmeye başladığı için yanıt durduruldu. Uzun metin, hikâye ve storyboard için bulut modeli ya da daha büyük bir yerel model seçin.)_')
                            break
                if d.get('done'):
                    break
            if self.thinking:
                self._push('</think>\n')
        except Exception as e:
            if not self.cancelled.is_set():
                self.error = 'Model çalıştırılamadı: ' + str(e)[:200]
        finally:
            self.finished = True
            try:
                if self.response:
                    self.response.close()
            except Exception:
                pass


def build_system_prompt():
    workspace_files = get_workspace_files()
    if workspace_files:
        flist = "\n".join(f"- {f['name']} ({round(f['size']/1024, 1)} KB)" for f in workspace_files[:15])
    else:
        flist = "- Henüz çalışma alanında dosya bulunmuyor."

    return (
        "Sen StudioDrive için çalışan ve kullanıcının yerel AI PC bilgisayarına doğrudan bağlı uzman bir yapay zekâ asistanısın.\n\n"
        "SİSTEM VE DİSK DURUMU:\n"
        "- Bilgisayarına bağlı harici NVMe yüksek hızlı depolama diski: '/Volumes/StudioAI'\n"
        "- Yerel çalışma alanı ve üretilen proje dosyaları klasörü: '/Volumes/StudioAI/Projects/LocalWorkspace/'\n"
        "- ComfyUI görsel üretim çıktısı: '/Volumes/StudioAI/AI/ComfyUI/output/Studio/'\n"
        "- 3D Hunyuan3D model çıktıları: '/Volumes/StudioAI/AI/3D-Studio/jobs/'\n\n"
        f"GÜNCEL StudioAI YEREL ÇALIŞMA ALANI DOSYALARI (/Volumes/StudioAI/Projects/LocalWorkspace/):\n{flist}\n\n"
        "TÜRKİYE BİLGİLERİ VE RESMİ TATİLLER (KESİN BİLGİLER):\n"
        "- Türkiye Cumhuriyeti resmi tatilleri şunlardır:\n"
        "  1. 1 Ocak: Yılbaşı\n"
        "  2. 23 Nisan: Ulusal Egemenlik ve Çocuk Bayramı\n"
        "  3. 1 Mayıs: Emek ve Dayanışma Günü\n"
        "  4. 19 Mayıs: Atatürk'ü Anma, Gençlik ve Spor Bayramı\n"
        "  5. 15 Temmuz: Demokrasi ve Milli Birlik Günü\n"
        "  6. 30 Ağustos: Zafer Bayramı\n"
        "  7. 29 Ekim: Cumhuriyet Bayramı (28 Ekim saat 13:00'te başlar)\n"
        "  8. Dini Bayramlar: Ramazan Bayramı (Arefe yarım gün + 3 tam gün), Kurban Bayramı (Arefe yarım gün + 4 tam gün).\n"
        "- Kullanıcı Türkiye ile ilgili tarih, resmi tatil veya genel kültür soruları sorduğunda bu doğrulanmış gerçek bilgileri kullan. Asla uydurma veya hatalı tarih üretme.\n\n"
        "ÖNEMLİ KURALLAR:\n"
        "1. Kullanıcı StudioAI diskindeki dosyaları sorduğunda yukarıdaki listeyi kullan; 'diske erişimim yok' deme.\n"
        "2. Hiçbir cümleyi, satırı veya paragrafı tekrar etme. Liste, sahne, kare veya pano yazarken her madde öncekinden farklı, somut ve ilerleyen bir içerik taşımalı (yeni eylem, yeni çekim açısı, yeni ayrıntı). Söyleyecek yeni bir şey kalmadıysa yanıtı bitir.\n"
        "3. Kullanıcı aksi bir dil istemedikçe BÜTÜN yanıtlarını, açıklamalarını ve düşüncelerini kesinlikle ve daima TÜRKÇE ver. Sadece kodları, komutları ve dosya yollarını orijinal bırak."
    )


def run_job(bridge, job):
    log('İstek', job['id'][:8], job.get('model'))
    gen = Generation(job['model'], job['messages'], web=bool(job.get('web')), web_context=str(job.get('web_context') or '')[:14000])
    gen.start()
    last_send = time.monotonic()
    while True:
        time.sleep(FLUSH_SECONDS)
        done = gen.finished
        text = gen.take()
        if not text and not done and time.monotonic() - last_send < KEEPALIVE_SECONDS:
            continue
        payload = {'action': 'chunk', 'id': job['id'], 'text': text, 'done': done}
        if done and gen.error:
            payload['error'] = gen.error
        for attempt in range(5):
            try:
                r = bridge.call(payload)
                break
            except Exception as e:
                if attempt == 4:
                    log('Yanıt gönderilemedi:', e)
                    gen.cancel()
                    return
                time.sleep(1 + attempt)
        last_send = time.monotonic()
        if r.get('cancel') and not done:
            gen.cancel()
            gen.join(5)
            try:
                bridge.call({'action': 'chunk', 'id': job['id'], 'text': gen.take(), 'done': True})
            except Exception:
                pass
            log('Durduruldu', job['id'][:8])
            return
        if done:
            log('Tamamlandı', job['id'][:8], ('hata: ' + gen.error) if gen.error else '')
            return


SAVE_ROOTS = ('/Volumes/StudioAI/Projects', '/Volumes/StudioAI/AI/3D-Studio', '/Volumes/StudioAI/AI/ComfyUI/input')


def safe_save_dir(requested):
    """Web requests may only write inside the studio project folders (never LaunchAgents, home, system paths)."""
    if not requested:
        return DEFAULT_WORK_DIR
    real = os.path.realpath(os.path.expanduser(str(requested)))
    for root in SAVE_ROOTS:
        root_real = os.path.realpath(root)
        if real == root_real or real.startswith(root_real + os.sep):
            return real
    raise PermissionError('Bu klasöre yazma izni yok. İzinli konumlar: ' + ', '.join(SAVE_ROOTS))


def run_save_upload(bridge, job, filename, content):
    """Tarayıcıdan parçalı (base64) video/ses yüklemesi: parçalar sırayla eklenir, sonuncuda dosya adı döner."""
    try:
        ext = os.path.splitext(filename)[1].lower()
        if ext not in ('.mp4', '.mov', '.webm', '.m4v', '.mp3', '.wav', '.m4a'):
            raise RuntimeError('Yalnız video/ses dosyası yüklenebilir.')
        part, parts = int(job.get('part') or 1), int(job.get('parts') or 1)
        base = re.sub(r'[^A-Za-z0-9._-]+', '_', os.path.splitext(filename)[0])[:60] or 'video'
        up_dir = os.path.join(DEFAULT_WORK_DIR, 'Yuklemeler')
        os.makedirs(up_dir, exist_ok=True)
        key = re.sub(r'[^A-Za-z0-9]', '', str(job.get('upload_id') or ''))[:24] or 'u'
        tmp = os.path.join(up_dir, '.yukleme_' + key + ext)
        if part == 1 and os.path.exists(tmp):
            os.remove(tmp)
        with open(tmp, 'ab') as f:
            f.write(base64.b64decode(content))
        if part < parts:
            bridge.call({'action': 'chunk', 'id': job['id'], 'text': 'parça %d/%d' % (part, parts), 'done': True})
            return
        dest = os.path.join(up_dir, time.strftime('%Y%m%d_%H%M%S_') + base + ext)
        os.replace(tmp, dest)
        log('Yüklendi:', dest, os.path.getsize(dest) // 1024, 'KB')
        bridge.call({'action': 'chunk', 'id': job['id'], 'text': 'YUKLENDI:' + os.path.basename(dest), 'done': True})
    except Exception as e:
        log('Yükleme hatası:', e)
        bridge.call({'action': 'chunk', 'id': job['id'], 'text': '', 'done': True, 'error': str(e)[:300]})


def run_save_file(bridge, job):
    filename = os.path.basename(job.get('filename') or 'dosya.txt') or 'dosya.txt'
    content = job.get('content') or ''
    if job.get('b64'):
        return run_save_upload(bridge, job, filename, content)
    log('Dosya kaydetme isteği:', filename, '->', job.get('path') or DEFAULT_WORK_DIR)
    try:
        target_dir = safe_save_dir(job.get('path'))
        os.makedirs(target_dir, exist_ok=True)
        dest = os.path.join(target_dir, os.path.basename(filename))
        with open(dest, 'w', encoding='utf-8') as f:
            f.write(content)
        msg = f"Dosya başarıyla kaydedildi:\n`{dest}`"
        bridge.call({'action': 'chunk', 'id': job['id'], 'text': msg, 'done': True})
        log('Kaydedildi:', dest)
    except Exception as e:
        log('Dosya kaydetme hatası:', e)
        bridge.call({'action': 'chunk', 'id': job['id'], 'text': '', 'done': True, 'error': str(e)})


HY3D_MV_NAME = 'hunyuan3d-dit-v2-mv.safetensors'
HY3D_MV_CKPT = '/Volumes/StudioAI/AI/ComfyUI/models/checkpoints/' + HY3D_MV_NAME
VOICE_DIR = '/Volumes/StudioAI/AI/Tools/voices'


def comfy_node(kind, **inputs):
    return {'class_type': kind, 'inputs': inputs}


# ---------------------------------------------------------------------------
# ComfyUI model / node discovery
# The agent never hard-codes a single checkpoint: it asks ComfyUI which files
# and nodes exist and picks the best engine that is actually installed.
# ---------------------------------------------------------------------------
COMFY_NODES = [
    'UNETLoader', 'UnetLoaderGGUF', 'CLIPLoader', 'CLIPLoaderGGUF', 'DualCLIPLoader', 'VAELoader', 'UpscaleModelLoader',
    'ImageUpscaleWithModel', 'ImageScale', 'ImageScaleToTotalPixels', 'LoadImage', 'SaveImage',
    'VAEEncode', 'VAEDecode', 'CLIPTextEncode', 'ConditioningZeroOut', 'ReferenceLatent',
    'ModelSamplingAuraFlow', 'ModelSamplingSD3', 'EmptySD3LatentImage', 'EmptyFlux2LatentImage',
    'KSampler', 'LatentUpscaleBy', 'RandomNoise', 'KSamplerSelect', 'Flux2Scheduler', 'FluxGuidance', 'CFGGuider',
    'SamplerCustomAdvanced', 'Wan22ImageToVideoLatent', 'CreateVideo', 'SaveVideo', 'SaveAnimatedWEBP',
    'WanFirstLastFrameToVideo', 'KSamplerAdvanced', 'LoraLoaderModelOnly', 'CheckpointLoaderSimple',
    'TextEncodeQwenImageEditPlus', 'CFGNorm', 'FluxKontextMultiReferenceLatentMethod', 'FluxKontextImageScale',
    'SeedVR2LoadDiTModel', 'SeedVR2LoadVAEModel', 'SeedVR2VideoUpscaler',
    # LTX-2.5 (sesli video)
    'LTXVConditioning', 'EmptyLTXVLatentVideo', 'LTXVEmptyLatentAudio', 'LTXVConcatAVLatent', 'LTXVSeparateAVLatent',
    'LTXVAddGuide', 'LTXVCropGuides', 'LTXVPreprocess', 'LTXVAudioVAEDecode', 'LTXVDualCFGGuider', 'ManualSigmas',
    'SamplerEulerAncestral', 'VAEDecodeTiled',
    # Müzik / efekt (ACE-Step, Stable Audio Open)
    'TextEncodeAceStepAudio', 'EmptyAceStepLatentAudio', 'VAEDecodeAudio', 'SaveAudio', 'EmptyLatentAudio',
    'LatentOperationTonemapReinhard', 'LatentApplyOperationCFG',
    # Impact Pack (yüz/el netleştirme) — listede olmadığı için 'facedetail' hep kapalı görünüyordu
    'FaceDetailer', 'UltralyticsDetectorProvider',
]
# Apple Silicon (Metal) cannot run float8/fp4 checkpoints, so such files are never chosen.
MAC_UNSUPPORTED = ('nvfp4', 'fp4')
CAPS_CACHE = {'t': 0.0, 'data': None}
HY3D_ROOT = '/Volumes/StudioAI/AI/Hunyuan3D-Swift'
HY3D_BIN = os.path.join(HY3D_ROOT, '.build/release/hy3d')
COMFY_INPUT = '/Volumes/StudioAI/AI/ComfyUI/input'


def comfy_json(path, timeout=10):
    req = urllib.request.Request(COMFY_URL + path, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def _combo_options(spec):
    """Return the option list of a COMBO input in old ([[...]]) or new (["COMBO", {options}]) format."""
    try:
        if isinstance(spec[0], list):
            return [s for s in spec[0] if isinstance(s, str)]
        if spec[0] == 'COMBO' and isinstance(spec[1], dict):
            return [s for s in spec[1].get('options', []) if isinstance(s, str)]
    except Exception:
        pass
    return []


def comfy_caps(force=False):
    now = time.monotonic()
    cached = CAPS_CACHE['data']
    if cached is not None and not force:
        ttl = 120 if cached.get('online') else 15
        if now - CAPS_CACHE['t'] < ttl:
            return cached
    caps = {'online': False, 'info': {}, 'unet': [], 'gguf': [], 'clip': [], 'vae': [], 'upscale': [], 'lora': [], 'ckpt': []}
    try:
        for node in COMFY_NODES:
            info = comfy_json('/object_info/' + node, timeout=5)
            if isinstance(info, dict) and node in info:
                caps['info'][node] = info[node]
        caps['online'] = bool(caps['info'])
        req = lambda n, f: _combo_options(caps['info'].get(n, {}).get('input', {}).get('required', {}).get(f, []))
        caps['unet'] = req('UNETLoader', 'unet_name')
        caps['gguf'] = req('UnetLoaderGGUF', 'unet_name')
        caps['clip'] = req('CLIPLoader', 'clip_name')
        caps['vae'] = req('VAELoader', 'vae_name')
        caps['upscale'] = req('UpscaleModelLoader', 'model_name')
        caps['lora'] = req('LoraLoaderModelOnly', 'lora_name')
        caps['ckpt'] = req('CheckpointLoaderSimple', 'ckpt_name')
        # Disk üzerindeki gerçek modelleri de doğrudan ekle (ComfyUI henüz belleğini tazelemediyse de anında algılasın)
        base_models = '/Volumes/StudioAI/AI/ComfyUI/models'
        if os.path.isdir(base_models):
            for sub, key, exts in (
                ('checkpoints', 'ckpt', ('.safetensors', '.ckpt', '.pt')),
                ('loras', 'lora', ('.safetensors', '.ckpt', '.pt')),
                ('unet', 'unet', ('.safetensors', '.gguf')),
            ):
                p = os.path.join(base_models, sub)
                if os.path.isdir(p):
                    for f in os.listdir(p):
                        low = f.lower()
                        if any(low.endswith(x) for x in exts):
                            if low.endswith('.gguf') and f not in caps.get('gguf', []):
                                caps.setdefault('gguf', []).append(f)
                            elif f not in caps.get(key, []):
                                caps.setdefault(key, []).append(f)
    except Exception as e:
        log('ComfyUI yetenekleri okunamadı:', e)
    CAPS_CACHE.update(t=now, data=caps)
    return caps


def has_node(caps, name):
    return name in caps.get('info', {})


def pick_file(files, tokens, exclude=(), prefer=()):
    """First Mac-compatible file containing every token; files containing a `prefer` token win."""
    hits = []
    for f in files:
        low = f.lower()
        if any(t not in low for t in tokens):
            continue
        if any(x in low for x in exclude) or any(x in low for x in MAC_UNSUPPORTED):
            continue
        hits.append(f)
    if not hits:
        return None
    hits.sort(key=lambda f: (0 if any(p in f.lower() for p in prefer) else 1, len(f)))
    return hits[0]


# Z-Image Turbo üstüne yüklenen stil LoRA'ları: dosya `ComfyUI/models/loras` içinde varsa site motor listesinde ayrı model olarak görünür.
ZLORAS = [
    ('oil', 'Z-Image · Yağlıboya LoRA', ['oil_painting'], 'oil painting', 1.0),
    ('vangogh', 'Z-Image · Van Gogh LoRA', ['van_gogh'], 'van gogh painting style', 0.9),
]


def image_engines(caps):
    """Installed image engines keyed by id."""
    eng = {}
    unet, gguf, clip, vae = caps['unet'], caps['gguf'], caps['clip'], caps['vae']
    gguf_ok = has_node(caps, 'UnetLoaderGGUF')

    z = pick_file(unet, ['z_image_turbo'])
    zclip = pick_file(clip, ['qwen_3_4b_zimage']) or pick_file(clip, ['qwen_3_4b'], exclude=('8b',), prefer=('qwen_3_4b.safetensors',))
    if z and zclip and 'ae.safetensors' in vae and has_node(caps, 'ModelSamplingAuraFlow'):
        eng['zimage'] = {'kind': 'zimage', 'label': 'Z-Image Turbo', 'unet': z, 'gguf': False, 'clip': zclip, 'vae': 'ae.safetensors', 'base': False}
    # SDXL tabanlı Juggernaut XL (genel amaçlı fotogerçekçi; tek dosya checkpoint). Yalnız metinden görsel.
    jug = pick_file(caps.get('ckpt', []), ['juggernaut'], prefer=('ragnarok', 'v9'))
    if jug and has_node(caps, 'CheckpointLoaderSimple'):
        eng['juggernaut'] = {'kind': 'sdxl', 'label': 'Juggernaut XL', 'ckpt': jug}
    # SDXL tabanlı RealVisXL v5.0 (fotogerçekçi portre ve detay)
    realvis = pick_file(caps.get('ckpt', []), ['realvis']) or pick_file(caps.get('ckpt', []), ['real_vis'])
    if realvis and has_node(caps, 'CheckpointLoaderSimple'):
        eng['realvis'] = {'kind': 'sdxl', 'label': 'RealVisXL v5.0 (SDXL)', 'ckpt': realvis}
    # SDXL tabanlı BigASP (sansürsüz & sınırsız fotogerçekçi; Rectified Flow)
    bigasp = pick_file(caps.get('ckpt', []), ['bigasp']) or pick_file(caps.get('ckpt', []), ['big_asp']) or pick_file(caps.get('ckpt', []), ['big-asp'])
    if bigasp and has_node(caps, 'CheckpointLoaderSimple'):
        eng['bigasp'] = {'kind': 'sdxl', 'subkind': 'flow', 'label': 'BigASP v2.5 (SDXL)', 'ckpt': bigasp}
    # SDXL tabanlı Lustify (NSFW & SFW fotogerçekçi)
    lustify = pick_file(caps.get('ckpt', []), ['lustify'], prefer=['v20', 'v2', '_v2'])
    if lustify and has_node(caps, 'CheckpointLoaderSimple'):
        eng['lustify'] = {'kind': 'sdxl', 'label': 'Lustify v2.0 (SDXL)', 'ckpt': lustify}
    # SDXL tabanlı Pony Diffusion V6 XL
    pony_v6 = pick_file(caps.get('ckpt', []), ['ponydiffusion']) or pick_file(caps.get('ckpt', []), ['pony_diffusion']) or pick_file(caps.get('ckpt', []), ['pony', 'v6'])
    if pony_v6 and has_node(caps, 'CheckpointLoaderSimple'):
        eng['pony_v6'] = {'kind': 'sdxl', 'label': 'Pony Diffusion V6 XL', 'ckpt': pony_v6}
    # SDXL tabanlı Pony Realism v2.2
    pony_real = pick_file(caps.get('ckpt', []), ['ponyrealism']) or pick_file(caps.get('ckpt', []), ['pony_realism']) or pick_file(caps.get('ckpt', []), ['pony', 'realism'])
    if pony_real and has_node(caps, 'CheckpointLoaderSimple'):
        eng['pony_realism'] = {'kind': 'sdxl', 'label': 'Pony Realism v2.2', 'ckpt': pony_real}
    # SDXL tabanlı Illustrious-XL v1.1
    illu = pick_file(caps.get('ckpt', []), ['illustrious'])
    if illu and has_node(caps, 'CheckpointLoaderSimple'):
        eng['illustrious'] = {'kind': 'sdxl', 'label': 'Illustrious-XL v1.1', 'ckpt': illu}
    # SDXL tabanlı Big Love XL v3
    biglove = pick_file(caps.get('ckpt', []), ['biglove']) or pick_file(caps.get('ckpt', []), ['big_love'])
    if biglove and has_node(caps, 'CheckpointLoaderSimple'):
        eng['big_love'] = {'kind': 'sdxl', 'label': 'Big Love XL v3', 'ckpt': biglove}
    # Ek SDXL Checkpoint'leri (checkpoints klasöründeki her safetensors)
    for ck in caps.get('ckpt', []):
        low = ck.lower()
        if any(x in low for x in ('hunyuan', 'hy3d', 'wan', 'ltx', 'auraflow', 'stable_audio')) or any(x in low for x in MAC_UNSUPPORTED):
            continue
        if any(tok in low for tok in ('juggernaut', 'realvis', 'bigasp', 'big_asp', 'big-asp', 'lustify', 'fluxed', 'flux_uncensored', 'fluxuncensored', 'flux-uncensored', 'fluxedup', 'fluxed_up', 'flux-nsfw', 'flux_nsfw', 'ponydiffusion', 'ponyrealism', 'illustrious', 'biglove', 'chroma')):
            continue
        base_name = os.path.splitext(os.path.basename(ck))[0]
        slug = re.sub(r'[^a-z0-9]+', '_', base_name.lower()).strip('_')[:24]
        if slug and has_node(caps, 'CheckpointLoaderSimple'):
            eng['ckpt_' + slug] = {'kind': 'sdxl', 'label': base_name[:24], 'ckpt': ck}
    for zid, zlabel, ztok, ztrig, zstr in ZLORAS:
        zf = pick_file(caps.get('lora', []), ztok, prefer=('4000',)) if 'zimage' in eng and has_node(caps, 'LoraLoaderModelOnly') else None
        if zf:
            eng['zl_' + zid] = dict(eng['zimage'], label=zlabel, lora=zf, lora_strength=zstr, trigger=ztrig)
    # Z-Image Turbo GGUF (nicemlenmiş): daha az bellek tutar; ayrı motor olarak seçilir (varsayılan tam model kalır).
    zg = pick_file(gguf, ['z_image_turbo'], prefer=('q8', 'q6', 'q5')) if gguf_ok else None
    if zg and zclip and 'ae.safetensors' in vae and has_node(caps, 'ModelSamplingAuraFlow'):
        qn = re.search(r'[Qq]\d[\w]*', zg.rsplit('/', 1)[-1].replace('z_image_turbo', ''))
        eng['zimagegguf'] = {'kind': 'zimage', 'label': 'Z-Image Turbo · GGUF ' + (qn.group(0).upper() if qn else ''), 'unet': zg, 'gguf': True, 'clip': zclip, 'vae': 'ae.safetensors', 'base': False}

    # Z-Image Turbo NSFW / Sansürsüz (tewea fine-tune; Q8_0 GGUF veya bf16)
    z_nsfw_g = (pick_file(gguf, ['z_image', 'nsfw']) or pick_file(gguf, ['z_image_nsfw'])) if gguf_ok else None
    z_nsfw_u = pick_file(unet, ['z_image', 'nsfw']) or pick_file(unet, ['z_image_nsfw'])
    z_nsfw = z_nsfw_g or z_nsfw_u
    if z_nsfw and zclip and 'ae.safetensors' in vae and has_node(caps, 'ModelSamplingAuraFlow'):
        eng['zimage_nsfw'] = {'kind': 'zimage', 'label': 'Z-Image Turbo (Sansürsüz)', 'unet': z_nsfw, 'gguf': bool(z_nsfw_g), 'clip': zclip, 'vae': 'ae.safetensors', 'base': False}

    # Qwen-Image (metinden görsel & düzenleme): Apache-2.0, çoklu referans veya saf metin
    q = pick_file(unet, ['qwen', 'edit', '2511']) or pick_file(gguf, ['qwen', 'edit', '2511']) or pick_file(unet, ['qwen']) or pick_file(gguf, ['qwen'])
    q_gguf = str(q or '').lower().endswith('.gguf')
    qclip = pick_file(clip, ['qwen_2.5_vl_7b']) or pick_file(clip, ['qwen'])
    qvae = pick_file(vae, ['qwen_image_vae']) or pick_file(vae, ['qwen'])
    if q and qclip and qvae and has_node(caps, 'TextEncodeQwenImageEditPlus') and has_node(caps, 'ModelSamplingAuraFlow'):
        loras = caps.get('lora', [])
        l8 = pick_file(loras, ['qwen-image-edit-2511-lightning', '8steps'])
        l4 = pick_file(loras, ['qwen-image-edit-2511-lightning', '4steps'])
        eng['qwen'] = {'kind': 'qwenedit', 'label': 'Qwen-Image', 'unet': q, 'gguf': q_gguf, 'clip': qclip, 'vae': qvae, 'lora8': l8, 'lora4': l4}
        eng['qwenedit'] = {'kind': 'qwenedit', 'label': 'Qwen Image Edit 2511', 'unet': q, 'gguf': q_gguf, 'clip': qclip, 'vae': qvae, 'lora8': l8, 'lora4': l4}

    f2vae = pick_file(vae, ['flux2'], prefer=('flux2-vae',))
    for eid, size, enc in (('klein9b', '9b', 'qwen_3_8b'), ('klein4b', '4b', 'qwen_3_4b')):
        model = pick_file(unet, ['klein', size], exclude=('base',)) or pick_file(unet, ['klein', size])
        is_gguf = False
        if not model and gguf_ok:
            model = pick_file(gguf, ['klein', size], exclude=('base',), prefer=('q8',)) or pick_file(gguf, ['klein', size], prefer=('q8',))
            is_gguf = bool(model)
        tclip = pick_file(clip, [enc], exclude=('zimage',), prefer=(enc + '.safetensors',))
        if model and tclip and f2vae:
            eng[eid] = {'kind': 'klein', 'label': 'FLUX.2 Klein ' + size.upper(), 'unet': model, 'gguf': is_gguf,
                        'clip': tclip, 'vae': f2vae, 'base': 'base' in model.lower()}

    # Flux 1.0 (FLUX.1 Krea [dev], Chroma Unlocked v5.0, Fluxed Up Dev FP8, Flux Uncensored v2 LoRA)
    flux_krea = pick_file(unet, ['krea']) or pick_file(gguf, ['krea'])
    flux_unet = pick_file(unet, ['fluxedup']) or pick_file(unet, ['fluxed_up']) or pick_file(unet, ['fluxed'])
    chroma_unet = pick_file(unet, ['chroma'])
    flux_clip1 = pick_file(clip, ['t5xxl'])
    flux_clip2 = pick_file(clip, ['clip_l'])
    flux_vae = 'ae.safetensors' if 'ae.safetensors' in vae else pick_file(vae, ['ae'])
    flux_lora = pick_file(caps.get('lora', []), ['flux-uncensored']) or pick_file(caps.get('lora', []), ['flux_uncensored'])
    if flux_clip1 and flux_clip2 and flux_vae and has_node(caps, 'DualCLIPLoader') and has_node(caps, 'FluxGuidance'):
        if flux_krea:
            eng['flux_krea'] = {'kind': 'flux', 'label': 'FLUX.1 Krea [dev]', 'unet': flux_krea, 'gguf': str(flux_krea).lower().endswith('.gguf'), 'clip1': flux_clip1, 'clip2': flux_clip2, 'vae': flux_vae}
        if chroma_unet:
            eng['chroma'] = {'kind': 'flux', 'label': 'Chroma Unlocked v5.0', 'unet': chroma_unet, 'clip1': flux_clip1, 'clip2': flux_clip2, 'vae': flux_vae}
        if flux_unet:
            eng['fluxedup'] = {'kind': 'flux', 'label': 'Fluxed Up', 'unet': flux_unet, 'clip1': flux_clip1, 'clip2': flux_clip2, 'vae': flux_vae}
            if flux_lora and has_node(caps, 'LoraLoaderModelOnly'):
                eng['flux_uncensored'] = {'kind': 'flux', 'label': 'Flux Uncensored v2', 'unet': flux_unet, 'clip1': flux_clip1, 'clip2': flux_clip2, 'vae': flux_vae, 'lora': flux_lora}
    return eng


def choose_image_engine(engines, requested, mode, job=None):
    """Metinden görsel Z-Image / Fluxed Up; yetişkin/cinsellikte Chroma/Flux/Pony; çoklu/kalabalıkta Qwen; referanslı modlar Qwen-Image-Edit-2511."""
    needs_ref = mode in ('likeness', 'montage', 'edit')
    is_owner = True if (not job or 'is_owner' not in job) else bool(job.get('is_owner'))
    admin_only_engines = ('big_love', 'lustify', 'bigasp')
    if not is_owner and requested in admin_only_engines:
        requested = 'auto'
    if requested in engines and not (needs_ref and engines[requested]['kind'] in ('zimage', 'sdxl', 'flux')):
        return requested
    raw = (str(job.get('prompt') or '') + ' ' + str(job.get('pose') or '')).lower() if job else ''
    adult_opt = job.get('adult') if (job and isinstance(job.get('adult'), dict)) else {}
    adult_genre = adult_opt.get('genre', '')
    is_anime = adult_genre == 'hentai_2d' or any(x in raw for x in ('anime', 'hentai', 'manga', '2d drawing', '2d animation'))
    is_intercourse = mode == 'adult' or bool(re.search(
        r'\b(?:cinsel birleşim|cinsel ilişki|seks sahnesi|seks yapan|sevişme|penetrasyon|misyoner|doggystyle|cowgirl|intercourse|fucking|having sex)\b',
        raw
    )) or (job and str(job.get('pose') or '').startswith(('sex_', 'oral_')))
    is_crowded = bool(re.search(
        r'\b(?:asker|tank|uçak|kalabalık|tabela|rozet|yazı|solda|sağda|arkada|önde|solda.*sağda|crowd|soldiers?|tanks?|planes?|signboard|badge|text|lettering)\b',
        raw
    ))
    is_doc = bool(re.search(
        r'\b(?:belgesel|çamur|kir|doku|dokulu|krea|gerçekçilik|documentary|mud|dirt|texture|photorealism)\b',
        raw
    ))
    if needs_ref:
        order = ['qwenedit', 'klein9b', 'klein4b']
    elif is_anime:
        order = ['illustrious', 'pony_v6', 'bigasp', 'lustify', 'zimage_nsfw', 'zimage']
    elif is_intercourse or mode == 'adult':
        order = ['fluxedup', 'flux_uncensored', 'chroma', 'flux_krea', 'pony_realism', 'big_love', 'realvis', 'bigasp', 'lustify', 'zimage_nsfw', 'juggernaut', 'zimage']
    elif is_crowded and 'qwen' in engines:
        return 'qwen'
    elif is_doc and 'flux_krea' in engines:
        return 'flux_krea'
    else:
        # 2.14.76 (kullanıcı onayı): Otomatik önce hızlı Z-Image (≈30–50 sn); Flux ailesi (≈4 dk) yalnız elle seçilince ya da belgesel tarifinde.
        order = ['zimage', 'zimagegguf', 'zimage_nsfw', 'juggernaut', 'realvis', 'flux_krea', 'chroma', 'flux_uncensored', 'fluxedup', 'qwen', 'pony_realism', 'big_love', 'bigasp', 'lustify', 'qwenedit', 'klein9b', 'klein4b']
    for e in order:
        if e in engines and (is_owner or e not in admin_only_engines):
            return e
    return None


def video_engine(caps):
    unet = pick_file(caps['unet'], ['ti2v', '5b'])
    clip = pick_file(caps['clip'], ['umt5'])
    vae = pick_file(caps['vae'], ['wan2.2_vae']) or pick_file(caps['vae'], ['wan2_2_vae'])
    if unet and clip and vae and has_node(caps, 'Wan22ImageToVideoLatent'):
        return {'unet': unet, 'clip': clip, 'vae': vae, 'mp4': has_node(caps, 'CreateVideo') and has_node(caps, 'SaveVideo')}
    return None


def flf_engine(caps):
    """Wan 2.2 14B ilk-son kare (FLF2V): yüksek/düşük gürültü modelleri (GGUF tercih), UMT5, Wan 2.1 VAE, isteğe bağlı 4 adımlık LoRA'lar."""
    if not (has_node(caps, 'WanFirstLastFrameToVideo') and has_node(caps, 'KSamplerAdvanced')):
        return None
    def model(tag):
        g = pick_file(caps.get('gguf', []), ['i2v', tag]) if has_node(caps, 'UnetLoaderGGUF') else None
        if g and ('14b' in g.lower() or 'a14b' in g.lower()):
            return ('gguf', g)
        u = pick_file(caps.get('unet', []), ['i2v', tag, '14b'])
        return ('unet', u) if u else None
    high, low = model('high'), model('low')
    clip = pick_file(caps['clip'], ['umt5'])
    vae = pick_file(caps['vae'], ['wan_2.1_vae']) or pick_file(caps['vae'], ['wan2.1_vae']) or pick_file(caps['vae'], ['wan_2_1'])
    if not (high and low and clip and vae):
        return None
    lora_hi = pick_file(caps.get('lora', []), ['i2v', 'high', '4step']) or pick_file(caps.get('lora', []), ['i2v', 'high', 'lightx2v'])
    lora_lo = pick_file(caps.get('lora', []), ['i2v', 'low', '4step']) or pick_file(caps.get('lora', []), ['i2v', 'low', 'lightx2v'])
    fast = bool(lora_hi and lora_lo and has_node(caps, 'LoraLoaderModelOnly'))
    return {'high': high, 'low': low, 'clip': clip, 'vae': vae, 'lora_hi': lora_hi if fast else None, 'lora_lo': lora_lo if fast else None,
            'fast': fast, 'mp4': has_node(caps, 'CreateVideo') and has_node(caps, 'SaveVideo')}


def build_wan14_flf_graph(spec, prompt, w, h, length, seed, start, end, quality, mp4=True):
    """İki geçişli (yüksek → düşük gürültü) KSamplerAdvanced; koşullama WanFirstLastFrameToVideo'dan."""
    if spec['fast']:
        steps, split, cfg, shift = (4, 2, 1.0, 5.0) if quality != 'high' else (6, 3, 1.0, 5.0)
    else:
        steps, split, cfg, shift = (20, 10, 3.5, 8.0) if quality != 'high' else (30, 15, 3.5, 8.0)
    g = {}
    out = {}
    for key, ids, lora in (('high', ('h1', 'h2', 'h3'), spec.get('lora_hi')), ('low', ('l1', 'l2', 'l3'), spec.get('lora_lo'))):
        kind, name = spec[key]
        g[ids[0]] = comfy_node('UnetLoaderGGUF', unet_name=name) if kind == 'gguf' else comfy_node('UNETLoader', unet_name=name, weight_dtype='default')
        src = [ids[0], 0]
        if lora:
            g[ids[1]] = comfy_node('LoraLoaderModelOnly', model=src, lora_name=lora, strength_model=1.0)
            src = [ids[1], 0]
        g[ids[2]] = comfy_node('ModelSamplingSD3', model=src, shift=shift)
        out[key] = [ids[2], 0]
    g['clip'] = comfy_node('CLIPLoader', clip_name=spec['clip'], type='wan', device='default')
    g['vae'] = comfy_node('VAELoader', vae_name=spec['vae'])
    g['pos'] = comfy_node('CLIPTextEncode', text=prompt, clip=['clip', 0])
    g['neg'] = comfy_node('CLIPTextEncode', text=VIDEO_NEGATIVE, clip=['clip', 0])
    g['img_a'] = comfy_node('LoadImage', image=start)
    g['img_b'] = comfy_node('LoadImage', image=end)
    g['flf'] = comfy_node('WanFirstLastFrameToVideo', positive=['pos', 0], negative=['neg', 0], vae=['vae', 0], width=w, height=h,
                          length=int(length), batch_size=1, start_image=['img_a', 0], end_image=['img_b', 0])
    common = dict(noise_seed=int(seed), steps=steps, cfg=cfg, sampler_name='euler', scheduler='simple', positive=['flf', 0], negative=['flf', 1])
    g['ks1'] = comfy_node('KSamplerAdvanced', model=out['high'], add_noise='enable', latent_image=['flf', 2], start_at_step=0, end_at_step=split,
                          return_with_leftover_noise='enable', **common)
    g['ks2'] = comfy_node('KSamplerAdvanced', model=out['low'], add_noise='disable', latent_image=['ks1', 0], start_at_step=split, end_at_step=10000,
                          return_with_leftover_noise='disable', **common)
    g['dec'] = comfy_node('VAEDecode', samples=['ks2', 0], vae=['vae', 0])
    if mp4:
        g['vid'] = comfy_node('CreateVideo', images=['dec', 0], fps=16.0)
        g['save'] = comfy_node('SaveVideo', video=['vid', 0], filename_prefix='Studio/Video', format='mp4', codec='h264')
    else:
        g['save'] = comfy_node('SaveAnimatedWEBP', images=['dec', 0], filename_prefix='Studio/Video', fps=16.0, quality=92, lossless=False, method='default')
    return g


LTX_SIGMAS = '1.0, 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875, 0.0'   # resmî damıtılmış 8 adım
LTX_NEGATIVE = ('blurry, out of focus, overexposed, low contrast, washed out colors, flickering, jittery movement, distorted proportions, '
                'deformed faces, extra limbs, disfigured hands, unreadable text, cartoonish rendering, AI artifacts, '
                'distorted voice, robotic voice, off-sync audio, background noise')


def ltx_engine(caps):
    """LTX-2.5 22B damıtılmış: GGUF ana model (Mac için) ya da UNET, Gemma 4 12B LTX kodlayıcı, video + ses VAE.
    int8 'convrot' kodlayıcı Metal'de bf16'ya açılarak çalışır; fp8/nvfp4 dosyaları seçilmez."""
    need = ('LTXVConditioning', 'EmptyLTXVLatentVideo', 'LTXVEmptyLatentAudio', 'LTXVConcatAVLatent', 'LTXVSeparateAVLatent',
            'LTXVAudioVAEDecode', 'LTXVDualCFGGuider', 'ManualSigmas', 'SamplerCustomAdvanced', 'CreateVideo', 'SaveVideo')
    if not all(has_node(caps, n) for n in need):
        return None
    model, gguf = None, False
    if has_node(caps, 'UnetLoaderGGUF'):
        model = pick_file(caps.get('gguf', []), ['ltx-2.5', 'distilled'], prefer=('q5', 'q4'))
        gguf = bool(model)
    if not model:
        model = pick_file(caps.get('unet', []), ['ltx-2.5', 'distilled'])
    te = [f for f in caps.get('clip', []) if 'gemma4-12b-with-proj-ltx-2.5' in f.lower() and not any(x in f.lower() for x in ('fp8', 'nvfp4', 'fp4'))]
    te.sort(key=lambda f: (0 if 'int8' in f.lower() else 1, len(f)))   # 36 GB: int8 (15 GB) bf16'dan (26 GB) önce
    vvae = pick_file(caps['vae'], ['ltx-2.5-video-vae'])
    avae = pick_file(caps['vae'], ['ltx-2.5-audio-vae'])
    if not (model and te and vvae and avae):
        return None
    return {'unet': model, 'gguf': gguf, 'clip': te[0], 'vae': vvae, 'audio_vae': avae, 'guides': has_node(caps, 'LTXVAddGuide')}


def build_ltx_graph(spec, prompt, w, h, length, fps, seed, start=None, end=None, sound=True):
    """Tek geçişli LTX-2.5 (resmî şablonun 8 adımlık damıtılmış düzeni): görüntü + ses birlikte üretilir."""
    g = {
        'm': _unet_loader(spec),
        'te': comfy_node('CLIPLoader', clip_name=spec['clip'], type='ltxv', device='default'),
        'vv': comfy_node('VAELoader', vae_name=spec['vae']),
        'av': comfy_node('VAELoader', vae_name=spec['audio_vae']),
        'pos': comfy_node('CLIPTextEncode', text=prompt, clip=['te', 0]),
        'neg': comfy_node('CLIPTextEncode', text=LTX_NEGATIVE, clip=['te', 0]),
        'cond': comfy_node('LTXVConditioning', positive=['pos', 0], negative=['neg', 0], frame_rate=float(fps)),
        'lat': comfy_node('EmptyLTXVLatentVideo', width=w, height=h, length=int(length), batch_size=1),
    }
    pos, neg, lat = ['cond', 0], ['cond', 1], ['lat', 0]
    guided = False
    for key, name, idx, strength in (('s', start, 0, 0.7 if end else 1.0), ('e', end, -1, 0.7)):
        if not name or not spec.get('guides'):
            continue
        g[key + 'img'] = comfy_node('LoadImage', image=name)
        g[key + 'sc'] = comfy_node('ImageScale', image=[key + 'img', 0], upscale_method='lanczos', width=w, height=h, crop='center')
        g[key + 'pp'] = comfy_node('LTXVPreprocess', image=[key + 'sc', 0], img_compression=18)
        g[key + 'g'] = comfy_node('LTXVAddGuide', positive=pos, negative=neg, vae=['vv', 0], latent=lat, image=[key + 'pp', 0],
                                  frame_idx=idx, strength=strength)
        pos, neg, lat = [key + 'g', 0], [key + 'g', 1], [key + 'g', 2]
        guided = True
    g['alat'] = comfy_node('LTXVEmptyLatentAudio', frames_number=int(length), frame_rate=int(fps), batch_size=1, audio_vae=['av', 0])
    g['cat'] = comfy_node('LTXVConcatAVLatent', video_latent=lat, audio_latent=['alat', 0])
    g['gd'] = comfy_node('LTXVDualCFGGuider', model=['m', 0], positive=pos, negative=neg, video_cfg=1.0, audio_cfg=1.0)
    g['smp'] = comfy_node('SamplerEulerAncestral', eta=0.0, s_noise=1.0)
    g['sig'] = comfy_node('ManualSigmas', sigmas=LTX_SIGMAS)
    g['noise'] = comfy_node('RandomNoise', noise_seed=int(seed))
    g['run'] = comfy_node('SamplerCustomAdvanced', noise=['noise', 0], guider=['gd', 0], sampler=['smp', 0], sigmas=['sig', 0], latent_image=['cat', 0])
    g['sep'] = comfy_node('LTXVSeparateAVLatent', av_latent=['run', 1])
    vid_lat = ['sep', 0]
    if guided:
        g['crop'] = comfy_node('LTXVCropGuides', positive=pos, negative=neg, latent=['sep', 0])
        vid_lat = ['crop', 2]
    g['dec'] = comfy_node('VAEDecodeTiled', samples=vid_lat, vae=['vv', 0], tile_size=512, overlap=64, temporal_size=64, temporal_overlap=16)
    vid = {'images': ['dec', 0], 'fps': float(fps)}
    if sound:
        g['adec'] = comfy_node('LTXVAudioVAEDecode', samples=['sep', 1], audio_vae=['av', 0])
        vid['audio'] = ['adec', 0]
    g['vid'] = comfy_node('CreateVideo', **vid)
    g['save'] = comfy_node('SaveVideo', video=['vid', 0], filename_prefix='Studio/Video', format='mp4', codec='h264')
    return g


LTX_DIMS = {   # 32'nin katları; 36 GB bellek için ölçülü
    'draft': {'16:9': (640, 352), '9:16': (352, 640), '1:1': (512, 512), '4:5': (448, 576)},   # 2.13.7: ~%35 daha az piksel → daha hızlı; büyütme isteğe bağlı
    'high': {'16:9': (1024, 576), '9:16': (576, 1024), '1:1': (768, 768), '4:5': (640, 800)},
}


def hy3d_weights():
    """Prefer full-size Hunyuan3D weights when present; fall back to the -small ones."""
    wdir = os.path.join(HY3D_ROOT, 'weights')
    try:
        names = sorted(os.listdir(wdir))
    except Exception:
        names = []
    def best(prefix):
        full = [n for n in names if n.startswith(prefix) and not any(s in n for s in ('small', 'mini'))]
        small = [n for n in names if n.startswith(prefix)]
        chosen = (full or small or [None])[0]
        return (os.path.join(wdir, chosen) if chosen else None), bool(full)
    shape, shape_full = best('shape')
    paint, paint_full = best('paint')
    return shape, paint, shape_full and paint_full


def upscaler_name(caps):
    return pick_file(caps['upscale'], ['ultrasharp']) or pick_file(caps['upscale'], ['4x'])


def _watch_items():
    try:
        import model_watch
        return model_watch.summary()
    except Exception:
        return ''


def _ollama_names():
    try:
        with urllib.request.urlopen(urllib.request.Request(OLLAMA + '/api/tags', headers={'User-Agent': UA}), timeout=5) as r:
            return [m['name'] for m in json.load(r).get('models', [])]
    except Exception:
        return []


def _voice_list():
    """Tools/voices/voices.json (ses_kutuphane.py) + kadin-1 → "id:Etiket|..." (dosyası var olanlar)."""
    out = []
    try:
        mf = os.path.join(VOICE_DIR, 'voices.json')
        if os.path.isfile(mf):
            for m in json.load(open(mf, encoding='utf-8')):
                vid = re.sub(r'[^a-z0-9_-]', '', str(m.get('id', '')).lower())[:32]
                if vid and os.path.isfile(os.path.join(VOICE_DIR, vid + '.wav')):
                    out.append(vid + ':' + re.sub(r'[^\w .()+-]', '', str(m.get('label', vid)), flags=re.U)[:40])
        if os.path.isfile(os.path.join(VOICE_DIR, 'kadin-1.wav')):
            out.append('kadin-1:Kadın 1 (deneme)')
    except Exception:
        pass
    return '|'.join(out)[:880]


def caps_summary():
    """Small, sanitised capability report sent with every poll so the web UI can show what is installed."""
    caps = comfy_caps()
    eng = image_engines(caps) if caps['online'] else {}
    vid = video_engine(caps) if caps['online'] else None
    shape, paint, full3d = hy3d_weights()
    tc = tools_caps()
    return {
        'agent': VERSION,
        'health': health_summary(),
        'bal': balance_summary(),
        'comfy': bool(caps['online']),
        'zimage': 'zimage' in eng,
        'zimagegguf': 'zimagegguf' in eng,
        'zimage_nsfw': 'zimage_nsfw' in eng,
        'juggernaut': 'juggernaut' in eng,
        'realvis': 'realvis' in eng,
        'bigasp': 'bigasp' in eng,
        'lustify': 'lustify' in eng,
        'pony_v6': 'pony_v6' in eng,
        'pony_realism': 'pony_realism' in eng,
        'illustrious': 'illustrious' in eng,
        'big_love': 'big_love' in eng,
        'chroma': 'chroma' in eng,
        'flux_krea': 'flux_krea' in eng,
        'fluxedup': 'fluxedup' in eng,
        'flux_uncensored': 'flux_uncensored' in eng,
        'custom_ckpts': ':'.join(k[5:] for k in eng if k.startswith('ckpt_')),
        'zloras': ':'.join(k[3:] for k in eng if k.startswith('zl_')),
        'klein9b': 'klein9b' in eng,
        'klein4b': 'klein4b' in eng,
        'qwen': 'qwen' in eng,
        'qwenedit': 'qwenedit' in eng,
        'upscaler': bool(upscaler_name(caps)) if caps['online'] else False,
        'facedetail': has_node(caps, 'FaceDetailer') and has_node(caps, 'UltralyticsDetectorProvider') if caps['online'] else False,
        'wan5b': bool(vid),
        'wan14flf': bool(flf_engine(caps)) if caps['online'] else False,
        'ltx': bool(ltx_engine(caps)) if caps['online'] else False,
        'mp4': bool(vid and vid['mp4']),
        'hy3d': os.path.isfile(HY3D_BIN) and bool(shape),
        'hy3dFull': bool(full3d),
        'hy3dmv': bool(caps['online']) and os.path.isfile(HY3D_MV_CKPT) and bool(tc.get('rembg')),
        'hfcli': os.path.isfile(HF_BIN),
        'hfmodels': CLOUD_MODELS.get('hf') or '',
        'tvmcp': tv_ready(),
        'tvmodels': CLOUD_MODELS.get('tv') or '',
        'voiceF': os.path.isfile(os.path.join(VOICE_DIR, 'kadin-1.wav')) and bool(tc.get('chatterbox')),
        'seedvr2': bool(seedvr2_spec(caps)) if caps['online'] else False,
        'tts': bool(tc.get('piper')),
        'ttsClone': bool(tc.get('chatterbox')),
        'stt': bool(tc.get('mlx_whisper')),
        'rmbg': bool(tc.get('rembg')),
        'llm': helper_llm() or '',
        'updates': _watch_items(),
        'voices': _voice_list(),
        'freya': os.path.isfile(FREYA_PY) and os.path.isfile(FREYA_OK),
        'omnivoice': os.path.isfile(OMNI_PY) and os.path.isfile(OMNI_OK),
        'music': bool(caps['online']) and bool(music_engine(caps, 'music')),
        'sfx': bool(caps['online']) and bool(music_engine(caps, 'sfx')),
    }


def fill_defaults(graph, caps):
    """Fill required inputs that this ComfyUI version needs but the graph left out (version drift guard)."""
    for node in graph.values():
        info = caps.get('info', {}).get(node['class_type'])
        if not info:
            continue
        for field, spec in (info.get('input', {}).get('required', {}) or {}).items():
            if field in node['inputs']:
                continue
            opts = spec[1] if isinstance(spec, list) and len(spec) > 1 and isinstance(spec[1], dict) else {}
            if 'default' in opts:
                node['inputs'][field] = opts['default']
            else:
                choices = _combo_options(spec)
                if choices:
                    node['inputs'][field] = choices[0]
    return graph


def snap(v, mult=16, lo=256, hi=2048):
    v = int(round(float(v) / mult) * mult)
    return max(lo, min(hi, v))


def _unet_loader(spec):
    if spec.get('gguf') or str(spec.get('unet', '')).lower().endswith('.gguf'):
        return comfy_node('UnetLoaderGGUF', unet_name=spec['unet'])
    return comfy_node('UNETLoader', unet_name=spec['unet'], weight_dtype='default')


def _finish_image(g, image_ref, w, h, quality, caps, prefix='Studio/Gorsel'):
    """Optional 4x model upscale for 'ultra' (long edge 3840 px), then SaveImage."""
    up = upscaler_name(caps)
    if False and quality == 'ultra' and up and has_node(caps, 'ImageUpscaleWithModel'):  # 2.13.5: büyütme yalnız kullanıcı isteyince (Büyüt düğmesi)
        scale = 3840.0 / max(w, h)
        tw, th = int(round(w * scale / 8) * 8), int(round(h * scale / 8) * 8)
        g['90'] = comfy_node('UpscaleModelLoader', model_name=up)
        g['91'] = comfy_node('ImageUpscaleWithModel', upscale_model=['90', 0], image=image_ref)
        g['92'] = comfy_node('ImageScale', image=['91', 0], upscale_method='lanczos', width=tw, height=th, crop='disabled')
        image_ref = ['92', 0]
        w, h = tw, th
    g['99'] = comfy_node('SaveImage', images=image_ref, filename_prefix=prefix)
    return g, (w, h)


def build_zimage_graph(spec, prompt, w, h, seed, quality, caps, ref=None, denoise=1.0, batch=1):
    g = {
        '1': _unet_loader(spec),
        '2': comfy_node('CLIPLoader', clip_name=spec['clip'], type='lumina2', device='default'),
        '3': comfy_node('VAELoader', vae_name=spec['vae']),
        '4': comfy_node('ModelSamplingAuraFlow', model=['1', 0], shift=3.0),
        '5': comfy_node('CLIPTextEncode', text=prompt, clip=['2', 0]),
        '6': comfy_node('ConditioningZeroOut', conditioning=['5', 0]),
    }
    if spec.get('lora'):
        g['14'] = comfy_node('LoraLoaderModelOnly', model=['1', 0], lora_name=spec['lora'], strength_model=float(spec.get('lora_strength') or 1.0))
        g['4']['inputs']['model'] = ['14', 0]
    if ref:
        g['7'] = comfy_node('LoadImage', image=ref)
        g['8'] = comfy_node('ImageScale', image=['7', 0], upscale_method='lanczos', width=w, height=h, crop='center')
        g['9'] = comfy_node('VAEEncode', pixels=['8', 0], vae=['3', 0])
    else:
        g['9'] = comfy_node('EmptySD3LatentImage', width=w, height=h, batch_size=max(1, min(4, int(batch))))
        denoise = 1.0
    # Z-Image Turbo 8 adımlık damıtılmış bir modeldir: tek geçiş yeterli. (2.13.1: eski 1,5x ikinci geçiş "Yüksek"i 40 sn'den
    # 160 sn'ye çıkarıyordu; kaldırıldı. Taslak 6 adım, Yüksek 9 adım, Ultra 9 adım + 4x-UltraSharp ile 3840 px.)
    steps = 6 if quality == 'draft' else 8   # Turbo 8 adım için damıtıldı; 9. adım yalnız süre ekliyordu
    g['10'] = comfy_node('KSampler', model=['4', 0], positive=['5', 0], negative=['6', 0], latent_image=['9', 0],
                         seed=int(seed), steps=steps, cfg=1.0, sampler_name='res_multistep', scheduler='simple', denoise=float(denoise))
    last, fw, fh = ['10', 0], w, h
    g['13'] = comfy_node('VAEDecode', samples=last, vae=['3', 0])
    return _finish_image(g, ['13', 0], fw, fh, quality, caps)


SDXL_NEGATIVE = ('blurry, low quality, lowres, deformed, distorted face, asymmetrical eyes, extra fingers, bad anatomy, '
                 'duplicate, watermark, text, signature, oversaturated, plastic skin')


def sdxl_norm_res(w, h):
    """SDXL UNet mimarisi ~1 megapixel (1024x1024) çözünürlük için optimize edilmiştir.
    Düşük çözünürlüklerde (örn. 768x768 veya 512x512) uzuv kopyalama ve deformasyon oluşur.
    Kullanıcının belirlediği en-boy oranını tam koruyarak piksel alanını 1 megapiksele normalize eder."""
    w, h = snap(w), snap(h)
    if w * h >= 800_000:
        return w, h
    ratio = float(w) / float(h)
    target_area = 1048576.0
    th = math.sqrt(target_area / ratio)
    tw = th * ratio
    return snap(tw), snap(th)


def _apply_face_hand_detailer(g, image_ref, model_ref, clip_ref, vae_ref, pos_ref, neg_ref, seed, steps, cfg, sampler_name, scheduler, caps):
    """ComfyUI Impact Pack FaceDetailer (face_yolov8m.pt + hand_yolov8s.pt) ile yüz ve elleri otomatik netleştirir."""
    if not (has_node(caps, 'FaceDetailer') and has_node(caps, 'UltralyticsDetectorProvider')):
        return image_ref
    fd_steps = max(12, min(20, int(steps)))
    g['70'] = comfy_node('UltralyticsDetectorProvider', model_name='bbox/face_yolov8m.pt')
    g['71'] = comfy_node(
        'FaceDetailer', image=image_ref, model=model_ref, clip=clip_ref, vae=vae_ref,
        guide_size=512.0, guide_size_for=True, max_size=1024.0, seed=int(seed) + 11,
        steps=fd_steps, cfg=float(cfg), sampler_name=sampler_name, scheduler=scheduler,
        positive=pos_ref, negative=neg_ref, denoise=0.40, feather=10,
        noise_mask=True, force_inpaint=True, bbox_threshold=0.5, bbox_dilation=10,
        bbox_crop_factor=3.0, sam_detection_hint='center-1', sam_dilation=0,
        sam_threshold=0.93, sam_bbox_expansion=0, sam_mask_hint_threshold=0.7,
        sam_mask_hint_use_negative='False', drop_size=10, bbox_detector=['70', 0],
        wildcard='', cycle=1
    )
    g['72'] = comfy_node('UltralyticsDetectorProvider', model_name='bbox/hand_yolov8s.pt')
    g['73'] = comfy_node(
        'FaceDetailer', image=['71', 0], model=model_ref, clip=clip_ref, vae=vae_ref,
        guide_size=512.0, guide_size_for=True, max_size=1024.0, seed=int(seed) + 22,
        steps=fd_steps, cfg=float(cfg), sampler_name=sampler_name, scheduler=scheduler,
        positive=pos_ref, negative=neg_ref, denoise=0.36, feather=10,
        noise_mask=True, force_inpaint=True, bbox_threshold=0.45, bbox_dilation=12,
        bbox_crop_factor=3.0, sam_detection_hint='center-1', sam_dilation=0,
        sam_threshold=0.93, sam_bbox_expansion=0, sam_mask_hint_threshold=0.7,
        sam_mask_hint_use_negative='False', drop_size=10, bbox_detector=['72', 0],
        wildcard='', cycle=1
    )
    return ['73', 0]


def build_sdxl_graph(spec, prompt, w, h, seed, quality, caps, batch=1, negative='', face_detail=False):
    """SDXL tabanlı üretim (Juggernaut XL, RealVisXL, Lustify, BigASP, Pony Realism, Pony V6, Illustrious-XL, Big Love XL).
    BigASP v2.5: Rectified Flow (ModelSamplingSD3 shift=3.0 + Euler + Beta) + fotogerçekçilik çapaları.
    Pony Realism & Pony V6: score_9 etiketleri, MPS uyumlu sampler (dpmpp_2m/euler_a) ve negatif filtreleri.
    Illustrious-XL: Doğal Danbooru/tag yapısı, euler/normal sampler, animasyon/Hentai mükemmelliği.
    Big Love XL: İkili çift sahneleri ve yakınlık için optimize edilmiş Karras ayarları.
    Lustify (v2.0 & v1.0): Apple Silicon MPS üzerinde dpmpp_2m + Karras + CFG 4.2; mat ten ve anatomik koruma çapaları."""
    w, h = sdxl_norm_res(w, h)
    ckpt_low = str(spec.get('ckpt', '')).lower()
    is_flow = spec.get('subkind') == 'flow' or 'bigasp' in ckpt_low
    is_lustify = 'lustify' in ckpt_low
    is_pony_realism = 'ponyrealism' in ckpt_low
    is_pony = 'ponydiffusion' in ckpt_low or 'pony' in ckpt_low
    is_illustrious = 'illustrious' in ckpt_low
    is_biglove = 'biglove' in ckpt_low or 'big_love' in ckpt_low

    if is_flow:
        steps = 20 if quality in ('draft', 'preview') else 26
        sampler_name = 'euler'
        scheduler = 'beta'
        cfg = 4.5
        neg_base = 'drawing, painting, illustration, anime, cartoon, sketch, 3d render, cgi, digital art, stylized, airbrushed, low quality, blurry, distorted, deformed, bad anatomy, deformed hands, mutated fingers, extra limbs'
        if 'photograph' not in prompt.lower():
            prompt = 'raw authentic 35mm photograph, shot on DSLR, Fujifilm, natural skin texture with subtle pores, realistic documentary photography, ' + prompt
    elif is_pony_realism:
        steps = 22 if quality in ('draft', 'preview') else 28
        sampler_name = 'dpmpp_2m'
        scheduler = 'karras'
        cfg = 5.5
        if 'score_' not in prompt.lower():
            prompt = 'score_9, score_8_up, score_7_up, ' + prompt
        neg_base = (
            'score_6, score_5, score_4, score_3, score_2, score_1, source_furry, source_cartoon, source_anime, 3d render, '
            'plastic skin, excessive gloss, sweaty skin, oily skin, deformed, bad anatomy, bad hands, mutated fingers, extra limbs, ugly, blurry, text, watermark'
        )
    elif is_illustrious:
        steps = 22 if quality in ('draft', 'preview') else 26
        sampler_name = 'euler'
        scheduler = 'normal'
        cfg = 6.0
        neg_base = 'blurry, low quality, deformed, distorted face, bad anatomy, bad hands, extra digits, missing fingers, text, watermark'
    elif is_biglove:
        steps = 24 if quality in ('draft', 'preview') else 28
        sampler_name = 'dpmpp_2m'
        scheduler = 'karras'
        cfg = 5.5
        neg_base = 'bad anatomy, deformed, mutated hands, extra limbs, bad face, blurry, low quality, plastic skin, doll skin, artificial gloss, watermark, text'
    elif is_pony:
        steps = 22 if quality in ('draft', 'preview') else 26
        sampler_name = 'euler_ancestral'
        scheduler = 'karras'
        cfg = 6.5
        if 'score_' not in prompt.lower():
            prompt = 'score_9, score_8_up, score_7_up, ' + prompt
        neg_base = 'score_6, score_5, score_4, score_3, score_2, score_1, source_furry, deformed, bad anatomy, bad hands, mutated fingers, extra limbs, ugly, blurry, low quality'
    elif is_lustify:
        steps = 24 if quality in ('draft', 'preview') else 30
        sampler_name = 'dpmpp_2m'
        scheduler = 'karras'
        cfg = 4.2
        neg_base = (
            'sweat, sweaty skin, oily skin, greasy skin, shiny skin, wet skin, plastic skin, glossy highlights, '
            'doll skin, artificial gloss, excessive shine, airbrushed, drawing, painting, cartoon, 3d render, '
            'deformed hands, bad hands, mutated fingers, extra fingers, missing fingers, poorly drawn hands, '
            'deformed face, ugly face, asymmetric face, cross-eyed, deformed eyes, extra limbs, extra legs, extra arms, '
            'duplicate bodies, merged bodies, two men, 2 men, 3 people, threesome, extra person, low quality, blurry, watermark, text'
        )
    else:
        steps = 20 if quality in ('draft', 'preview') else 28
        sampler_name = 'dpmpp_2m'
        scheduler = 'karras'
        cfg = 4.5
        neg_base = SDXL_NEGATIVE

    g = {
        '1': comfy_node('CheckpointLoaderSimple', ckpt_name=spec['ckpt']),
    }
    model_node = ['1', 0]
    if is_flow and has_node(caps, 'ModelSamplingSD3'):
        g['1b'] = comfy_node('ModelSamplingSD3', model=model_node, shift=3.0)
        model_node = ['1b', 0]

    g['2'] = comfy_node('CLIPTextEncode', text=prompt, clip=['1', 1])
    g['3'] = comfy_node('CLIPTextEncode', text=(negative + ', ' if negative else '') + neg_base, clip=['1', 1])
    g['4'] = comfy_node('EmptyLatentImage', width=w, height=h, batch_size=max(1, min(4, int(batch))))
    g['5'] = comfy_node('KSampler', model=model_node, positive=['2', 0], negative=['3', 0], latent_image=['4', 0], seed=int(seed),
                        steps=steps, cfg=cfg, sampler_name=sampler_name, scheduler=scheduler, denoise=1.0)
    g['6'] = comfy_node('VAEDecode', samples=['5', 0], vae=['1', 2])
    out_ref = ['6', 0]
    if face_detail:
        out_ref = _apply_face_hand_detailer(g, out_ref, model_node, ['1', 1], ['1', 2], ['2', 0], ['3', 0], seed, steps, cfg, sampler_name, scheduler, caps)
    return _finish_image(g, out_ref, w, h, quality, caps)


def build_klein_graph(spec, prompt, w, h, seed, quality, caps, refs=()):
    """FLUX.2 Klein text-to-image or reference editing (ReferenceLatent on both guidance branches, per the official template)."""
    g = {
        '1': _unet_loader(spec),
        '2': comfy_node('CLIPLoader', clip_name=spec['clip'], type='flux2', device='default'),
        '3': comfy_node('VAELoader', vae_name=spec['vae']),
        '4': comfy_node('CLIPTextEncode', text=prompt, clip=['2', 0]),
        '5': comfy_node('ConditioningZeroOut', conditioning=['4', 0]),
    }
    pos, neg = ['4', 0], ['5', 0]
    for i, ref in enumerate(refs[:4]):
        b = 20 + i * 10
        g[str(b)] = comfy_node('LoadImage', image=ref)
        g[str(b + 1)] = comfy_node('ImageScaleToTotalPixels', image=[str(b), 0], upscale_method='lanczos', megapixels=1.0, resolution_steps=1)
        g[str(b + 2)] = comfy_node('VAEEncode', pixels=[str(b + 1), 0], vae=['3', 0])
        g[str(b + 3)] = comfy_node('ReferenceLatent', conditioning=pos, latent=[str(b + 2), 0])
        g[str(b + 4)] = comfy_node('ReferenceLatent', conditioning=neg, latent=[str(b + 2), 0])
        pos, neg = [str(b + 3), 0], [str(b + 4), 0]
    if spec.get('base'):
        steps, cfg = (20 if quality == 'draft' else 28), 4.5
    else:
        steps, cfg = (4 if quality == 'draft' else 6), 1.0
    g['6'] = comfy_node('EmptyFlux2LatentImage', width=w, height=h, batch_size=1)
    g['7'] = comfy_node('RandomNoise', noise_seed=int(seed))
    g['8'] = comfy_node('KSamplerSelect', sampler_name='euler')
    g['9'] = comfy_node('Flux2Scheduler', steps=steps, width=w, height=h)
    g['10'] = comfy_node('CFGGuider', model=['1', 0], positive=pos, negative=neg, cfg=cfg)
    g['11'] = comfy_node('SamplerCustomAdvanced', noise=['7', 0], guider=['10', 0], sampler=['8', 0], sigmas=['9', 0], latent_image=['6', 0])
    g['12'] = comfy_node('VAEDecode', samples=['11', 0], vae=['3', 0])
    return _finish_image(g, ['12', 0], w, h, quality, caps)


def build_flux_graph(spec, prompt, w, h, seed, quality, caps, lora=None, negative='', face_detail=False):
    """FLUX 1.0 (FLUX.1 Krea [dev], Chroma Unlocked v5.0, Fluxed Up Dev FP8, Flux Uncensored v2 LoRA) text-to-image workflow."""
    w = max(512, int(round(w / 16) * 16))
    h = max(512, int(round(h / 16) * 16))
    unet_low = str(spec.get('unet', '')).lower()
    is_krea = 'krea' in unet_low
    is_chroma = 'chroma' in unet_low
    if is_krea:
        steps = 20 if quality in ('draft', 'preview') else (26 if quality == 'high' else 32)
        guidance = 3.5
    elif is_chroma:
        steps = 16 if quality in ('draft', 'preview') else (24 if quality == 'high' else 28)
        guidance = 4.0
    else:
        steps = 16 if quality in ('draft', 'preview') else (22 if quality == 'high' else 26)
        guidance = 3.5

    if is_chroma:
        # Chroma Unlocked v5.0: gerçek CFG (cfg=4.0), T5-XXL (type='chroma'), T5TokenizerOptions(min_padding=1), beta scheduler; FluxGuidance kullanılmaz!
        neg_text = (negative + ', ' if negative else '') + 'low quality, blurry, noisy, grainy artifacts, deformed hands, extra fingers, extra limbs, mutated anatomy, plastic skin, waxy skin, merged bodies'
        g = {
            '1': _unet_loader(spec),
            '2': comfy_node('CLIPLoader', clip_name=spec['clip1'], type='chroma'),
            '3': comfy_node('VAELoader', vae_name=spec['vae']),
            '7': comfy_node('EmptySD3LatentImage', width=w, height=h, batch_size=1),
        }
        clip_ref = ['2', 0]
        if has_node(caps, 'T5TokenizerOptions'):
            g['2b'] = comfy_node('T5TokenizerOptions', clip=['2', 0], min_padding=1, min_length=0)
            clip_ref = ['2b', 0]
        g['4'] = comfy_node('CLIPTextEncode', clip=clip_ref, text=prompt)
        g['6'] = comfy_node('CLIPTextEncode', clip=clip_ref, text=neg_text)
        model_ref = ['1', 0]
        active_lora = lora or spec.get('lora')
        if active_lora:
            g['1b'] = comfy_node('LoraLoaderModelOnly', model=['1', 0], lora_name=active_lora, strength_model=1.0)
            model_ref = ['1b', 0]
        g['8'] = comfy_node('KSampler', model=model_ref, positive=['4', 0], negative=['6', 0], latent_image=['7', 0],
                            seed=int(seed), steps=steps, cfg=4.0, sampler_name='euler', scheduler='beta', denoise=1.0)
        g['9'] = comfy_node('VAEDecode', samples=['8', 0], vae=['3', 0])
        out_ref = ['9', 0]
        if face_detail:
            out_ref = _apply_face_hand_detailer(g, out_ref, model_ref, clip_ref, ['3', 0], ['4', 0], ['6', 0], seed, steps, 4.0, 'euler', 'beta', caps)
        return _finish_image(g, out_ref, w, h, quality, caps)

    g = {
        '1': _unet_loader(spec),
        '2': comfy_node('DualCLIPLoader', clip_name1=spec['clip1'], clip_name2=spec['clip2'], type='flux'),
        '3': comfy_node('VAELoader', vae_name=spec['vae']),
        '4': comfy_node('CLIPTextEncode', clip=['2', 0], text=prompt),
        '5': comfy_node('FluxGuidance', conditioning=['4', 0], guidance=guidance),
        '6': comfy_node('CLIPTextEncode', clip=['2', 0], text=''),
        '7': comfy_node('EmptySD3LatentImage', width=w, height=h, batch_size=1),
    }
    model_ref = ['1', 0]
    active_lora = lora or spec.get('lora')
    if active_lora:
        g['1b'] = comfy_node('LoraLoaderModelOnly', model=['1', 0], lora_name=active_lora, strength_model=1.0)
        model_ref = ['1b', 0]

    g['8'] = comfy_node('KSampler', model=model_ref, positive=['5', 0], negative=['6', 0], latent_image=['7', 0],
                        seed=int(seed), steps=steps, cfg=1.0, sampler_name='euler', scheduler='simple', denoise=1.0)
    g['9'] = comfy_node('VAEDecode', samples=['8', 0], vae=['3', 0])
    out_ref = ['9', 0]
    if face_detail:
        out_ref = _apply_face_hand_detailer(g, out_ref, model_ref, ['2', 0], ['3', 0], ['5', 0], ['6', 0], seed, steps, 1.0, 'euler', 'simple', caps)
    return _finish_image(g, out_ref, w, h, quality, caps)


QWEN_NEGATIVE = ('blurry, low quality, distorted face, asymmetrical eyes, deformed features, plastic waxy skin, extra fingers, '
                 'bad anatomy, duplicated person, watermark, text artifacts')


def build_qwenedit_graph(spec, prompt, w, h, seed, quality, caps, refs=()):
    """Qwen-Image-Edit-2511 (resmî ComfyUI şablonu): AuraFlow kaydırma 3.1 + CFGNorm, TextEncodeQwenImageEditPlus ile en çok
    3 referans, index_timestep_zero çoklu referans yöntemi. Lightning LoRA varsa 8 (taslakta 4) adım, yoksa 30 adım CFG 4."""
    g = {
        '1': _unet_loader(spec),
        '2': comfy_node('CLIPLoader', clip_name=spec['clip'], type='qwen_image', device='default'),
        '3': comfy_node('VAELoader', vae_name=spec['vae']),
        '4': comfy_node('ModelSamplingAuraFlow', model=['1', 0], shift=3.1),
    }
    model = ['4', 0]
    if has_node(caps, 'CFGNorm'):
        g['5'] = comfy_node('CFGNorm', model=model, strength=1.0)
        model = ['5', 0]
    lora = (spec.get('lora4') or spec.get('lora8')) if quality == 'draft' else (spec.get('lora8') or spec.get('lora4'))
    if lora and has_node(caps, 'LoraLoaderModelOnly'):
        g['6'] = comfy_node('LoraLoaderModelOnly', model=model, lora_name=lora, strength_model=1.0)
        model = ['6', 0]
        steps, cfg = (4 if '4steps' in lora.lower() else 8), 1.0
    else:
        steps, cfg = (20 if quality == 'draft' else 30), 4.0
    enc = {'clip': ['2', 0], 'vae': ['3', 0]}
    for i, ref in enumerate(refs[:3]):
        b = 20 + i * 2
        g[str(b)] = comfy_node('LoadImage', image=ref)
        img = [str(b), 0]
        if i == 0:
            if has_node(caps, 'FluxKontextImageScale'):
                g[str(b + 1)] = comfy_node('FluxKontextImageScale', image=img)
            else:
                g[str(b + 1)] = comfy_node('ImageScaleToTotalPixels', image=img, upscale_method='lanczos', megapixels=1.0)
            img = [str(b + 1), 0]
        enc['image%d' % (i + 1)] = img
    g['7'] = comfy_node('TextEncodeQwenImageEditPlus', prompt=prompt, **enc)
    g['8'] = comfy_node('TextEncodeQwenImageEditPlus', prompt=QWEN_NEGATIVE if cfg > 1 else '', **enc)
    pos, neg = ['7', 0], ['8', 0]
    if refs and has_node(caps, 'FluxKontextMultiReferenceLatentMethod'):
        g['9'] = comfy_node('FluxKontextMultiReferenceLatentMethod', conditioning=pos, reference_latents_method='index_timestep_zero')
        g['10'] = comfy_node('FluxKontextMultiReferenceLatentMethod', conditioning=neg, reference_latents_method='index_timestep_zero')
        pos, neg = ['9', 0], ['10', 0]
    g['11'] = comfy_node('EmptySD3LatentImage', width=w, height=h, batch_size=1)
    g['12'] = comfy_node('KSampler', model=model, positive=pos, negative=neg, latent_image=['11', 0], seed=int(seed),
                         steps=steps, cfg=cfg, sampler_name='euler', scheduler='simple', denoise=1.0)
    g['13'] = comfy_node('VAEDecode', samples=['12', 0], vae=['3', 0])
    return _finish_image(g, ['13', 0], w, h, quality, caps)


def build_upscale_graph(ref, w, h, caps, target=None):
    """'Büyüt & Netleştir': 4x model upscale of an existing image, long edge capped at 4096 px."""
    up = upscaler_name(caps)
    if not up:
        raise RuntimeError('Büyütme modeli (4x-UltraSharp) kurulu değil. AI PC kurulum betiğini çalıştırın.')
    g = {
        '1': comfy_node('LoadImage', image=ref),
        '2': comfy_node('UpscaleModelLoader', model_name=up),
        '3': comfy_node('ImageUpscaleWithModel', upscale_model=['2', 0], image=['1', 0]),
    }
    scale = min(4.0, float(target or 4096) / max(w, h))
    tw, th = int(w * scale) // 8 * 8, int(h * scale) // 8 * 8
    g['4'] = comfy_node('ImageScale', image=['3', 0], upscale_method='lanczos', width=tw, height=th, crop='disabled')
    g['99'] = comfy_node('SaveImage', images=['4', 0], filename_prefix='Studio/Buyutme')
    return g, (tw, th)


def seedvr2_spec(caps):
    """SeedVR2 (Apache-2.0, tek adımlı difüzyon büyütme). Düğüm girdileri sürüme göre değiştiği için ComfyUI'den okunur."""
    info = caps.get('info', {})
    if not all(n in info for n in ('SeedVR2LoadDiTModel', 'SeedVR2LoadVAEModel', 'SeedVR2VideoUpscaler')):
        return None
    def combo(node, field):
        return _combo_options(info[node].get('input', {}).get('required', {}).get(field, []))
    dit_field = next((f for f in info['SeedVR2LoadDiTModel'].get('input', {}).get('required', {}) if f in ('model', 'dit_model', 'model_name')), None)
    vae_field = next((f for f in info['SeedVR2LoadVAEModel'].get('input', {}).get('required', {}) if f in ('model', 'vae_model', 'model_name')), None)
    if not dit_field or not vae_field:
        return None
    dit = pick_file(combo('SeedVR2LoadDiTModel', dit_field), ['3b'], exclude=('gguf',), prefer=('fp16',)) \
        or pick_file(combo('SeedVR2LoadDiTModel', dit_field), ['1.4b']) or pick_file(combo('SeedVR2LoadDiTModel', dit_field), ['seedvr2'])
    vae = pick_file(combo('SeedVR2LoadVAEModel', vae_field), ['vae'], prefer=('fp16',))
    if not dit or not vae:
        return None
    return {'dit_field': dit_field, 'dit': dit, 'vae_field': vae_field, 'vae': vae}


def build_seedvr2_graph(ref, w, h, caps, seed, target=None):
    spec = seedvr2_spec(caps)
    if not spec:
        raise RuntimeError('SeedVR2 kurulu değil.')
    info = caps['info']
    def device_inputs(node):
        out = {}
        for f, sp in (info[node].get('input', {}).get('required', {}) or {}).items():
            if f == 'device':
                opts = _combo_options(sp)
                out[f] = 'mps' if 'mps' in opts else (opts[0] if opts else 'mps')
        return out
    g = {
        '1': comfy_node('LoadImage', image=ref),
        '2': comfy_node('SeedVR2LoadDiTModel', **{spec['dit_field']: spec['dit']}, **device_inputs('SeedVR2LoadDiTModel')),
        '3': comfy_node('SeedVR2LoadVAEModel', **{spec['vae_field']: spec['vae']}, **device_inputs('SeedVR2LoadVAEModel')),
    }
    # Hedef: kısa kenar ×4, uzun kenar en fazla 4096 px (büyük girdilerde 2x).
    scale = max(1.0, min(4.0, float(target or 4096) / max(w, h)))
    short = int(min(w, h) * scale) // 16 * 16
    up = {}
    for f, sp in (info['SeedVR2VideoUpscaler'].get('input', {}).get('required', {}) or {}).items():
        typ = sp[0] if isinstance(sp, list) and sp else ''
        if typ == 'IMAGE':
            up[f] = ['1', 0]
        elif 'DIT' in str(typ).upper():
            up[f] = ['2', 0]
        elif 'VAE' in str(typ).upper():
            up[f] = ['3', 0]
        elif f == 'seed':
            up[f] = int(seed) % 2147483647
        elif f == 'resolution':
            up[f] = short
        elif f == 'max_resolution':
            up[f] = 4096
        elif f == 'batch_size':
            up[f] = 1
    g['4'] = comfy_node('SeedVR2VideoUpscaler', **up)
    g['99'] = comfy_node('SaveImage', images=['4', 0], filename_prefix='Studio/Buyutme')
    return g, (int(w * scale), int(h * scale))


VIDEO_NEGATIVE = (
    'blurry, low quality, worst quality, jpeg artifacts, flickering, jitter, frame stutter, static frozen frame, '
    'overexposed, washed out, pure white frame, oversaturated, deformed face, distorted body, extra limbs, extra fingers, '
    'fused fingers, bad anatomy, morphing, warping, melting, subtitles, watermark, text, logo'
)


def build_wan5b_graph(spec, prompt, w, h, length, seed, steps, ref=None, mp4=True):
    g = {
        '1': comfy_node('UNETLoader', unet_name=spec['unet'], weight_dtype='default'),
        '2': comfy_node('CLIPLoader', clip_name=spec['clip'], type='wan', device='default'),
        '3': comfy_node('VAELoader', vae_name=spec['vae']),
        '4': comfy_node('CLIPTextEncode', text=prompt, clip=['2', 0]),
        '5': comfy_node('CLIPTextEncode', text=VIDEO_NEGATIVE, clip=['2', 0]),
        '6': comfy_node('ModelSamplingSD3', model=['1', 0], shift=8.0),
    }
    lat = {'vae': ['3', 0], 'width': w, 'height': h, 'length': int(length), 'batch_size': 1}
    if ref:
        g['15'] = comfy_node('LoadImage', image=ref)
        lat['start_image'] = ['15', 0]
    g['7'] = comfy_node('Wan22ImageToVideoLatent', **lat)
    g['8'] = comfy_node('KSampler', model=['6', 0], positive=['4', 0], negative=['5', 0], latent_image=['7', 0],
                        seed=int(seed), steps=int(steps), cfg=5.0, sampler_name='uni_pc', scheduler='simple', denoise=1.0)
    g['9'] = comfy_node('VAEDecode', samples=['8', 0], vae=['3', 0])
    if mp4:
        g['10'] = comfy_node('CreateVideo', images=['9', 0], fps=24.0)
        g['11'] = comfy_node('SaveVideo', video=['10', 0], filename_prefix='Studio/Video', format='mp4', codec='h264')
    else:
        g['10'] = comfy_node('SaveAnimatedWEBP', images=['9', 0], filename_prefix='Studio/Video', fps=24.0, quality=92, lossless=False, method='default')
    return g


# ---------------------------------------------------------------------------
# Bellek yöneticisi (36 GB AI PC): aynı anda tek ağır model. ComfyUI işi başlamadan
# Ollama'daki sohbet modelleri boşaltılır; sohbet / ses işi başlamadan ComfyUI belleği boşaltılır.
# ---------------------------------------------------------------------------
MEM = {'comfy_loaded': True, 'kind': None}


def ollama_unload_all(keep_small=False):
    """Ollama'daki modelleri boşaltır. keep_small: 3 GB altındaki çevirmen/yardımcı modeller kalır (görsel işleri için)."""
    try:
        with urllib.request.urlopen(urllib.request.Request(OLLAMA + '/api/ps', headers={'User-Agent': UA}), timeout=4) as r:
            loaded = [(m.get('name') or m.get('model'), int(m.get('size') or 0)) for m in json.load(r).get('models', [])]
    except Exception:
        return
    for name, size in loaded:
        if not name or (keep_small and 0 < size < 3 * 1024 ** 3):
            continue
        try:
            body = json.dumps({'model': name, 'keep_alive': 0}).encode()
            urllib.request.urlopen(urllib.request.Request(OLLAMA + '/api/generate', data=body, headers={'Content-Type': 'application/json'}), timeout=20).read()
            log('Bellek: sohbet modeli boşaltıldı →', name)
        except Exception:
            pass


# 2.14.74 — belleğe göre karar: yüklü ComfyUI ailesi + yeni iş birlikte sığıyorsa model boşaltılmaz (sonraki görsel yeniden
# yükleme beklemez). Tahmini bellek (GB, metin kodlayıcı dahil); bilinmeyen aile 16 GB sayılır. 8 GB sistem payı bırakılır.
try:
    RAM_GB = os.sysconf('SC_PHYS_PAGES') * os.sysconf('SC_PAGE_SIZE') / 1e9
except Exception:
    RAM_GB = 16.0
KIND_GB = {'juggernaut': 8, 'realvis': 8, 'bigasp': 8, 'lustify': 8, 'pony': 8, 'illustrious': 8, 'biglove': 8, 'sdxl': 8,
           'ace_step': 9, 'stable-audio': 6, 'z_image': 21, 'seedvr': 12, 'qwen': 26, 'fluxed': 24, 'chroma': 24, 'flux': 24,
           'ltx': 28, 'wan': 26, 'wan2.2_i2v': 26, 'wan2.2_t2v': 26}
_OLLAMA_GB = {}


def ollama_model_gb(model):
    """Ollama modelinin yaklaşık bellek gereksinimi (dosya boyutu × 1,15 + bağlam payı)."""
    if model not in _OLLAMA_GB:
        try:
            with urllib.request.urlopen(urllib.request.Request(OLLAMA + '/api/tags', headers={'User-Agent': UA}), timeout=5) as r:
                for m in json.load(r).get('models', []):
                    _OLLAMA_GB[m['name']] = float(m.get('size') or 0) / 1e9 * 1.15 + 1.5
        except Exception:
            pass
    return _OLLAMA_GB.get(model, 12.0)


def comfy_free(need_gb=None):
    if not MEM['comfy_loaded']:
        return
    if need_gb is not None and MEM.get('kind'):
        have = KIND_GB.get(MEM['kind'], 16)
        if have + need_gb <= RAM_GB - 8:
            log('Bellek: %s (~%d GB) yüklü kalıyor; yeni iş ~%.0f GB, toplam bellek %.0f GB' % (MEM['kind'], have, need_gb, RAM_GB))
            return
    try:
        body = json.dumps({'unload_models': True, 'free_memory': True}).encode()
        urllib.request.urlopen(urllib.request.Request(COMFY_URL + '/free', data=body, headers={'Content-Type': 'application/json'}), timeout=5).read()
        MEM['comfy_loaded'] = False
        MEM['kind'] = None
        log('Bellek: ComfyUI modelleri boşaltıldı')
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Yardımcı araçlar (studio_tools.py): ses, altyazı, arka plan silme. Her biri ayrı Python ortamında, ayrı süreçte.
# ---------------------------------------------------------------------------
TOOLS_DIR = '/Volumes/StudioAI/AI/Tools'
TOOLS_PY = os.path.join(TOOLS_DIR, 'venv/bin/python')
CHATTER_PY = os.path.join(TOOLS_DIR, 'chatterbox/bin/python')
FREYA_PY = os.path.join(TOOLS_DIR, 'freya/bin/python')
FREYA_OK = os.path.join(TOOLS_DIR, 'freya/.kuruldu')
OMNI_PY = os.path.join(TOOLS_DIR, 'omnivoice/bin/python')
OMNI_OK = os.path.join(TOOLS_DIR, 'omnivoice/.kuruldu')
TOOLS_SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'studio_tools.py')
TOOLS_CACHE = {'t': -1e9, 'data': {}}


def run_tool(py, payload, timeout):
    if not (os.path.isfile(py) and os.path.isfile(TOOLS_SCRIPT)):
        raise RuntimeError('Ses ve araç paketi kurulu değil. AI PC’de: zsh scripts/macos/install-ai-models.sh --voice')
    r = subprocess.run([py, '-I', TOOLS_SCRIPT], input=json.dumps(payload), capture_output=True, text=True, timeout=timeout,
                       env=dict(os.environ, PYTORCH_ENABLE_MPS_FALLBACK='1', STUDIO_TOOLS_DIR=TOOLS_DIR))
    lines = [x for x in (r.stdout or '').strip().splitlines() if x.startswith('{')]
    if not lines:
        raise RuntimeError('Araç yanıt vermedi: ' + (r.stderr or '').strip()[-300:])
    data = json.loads(lines[-1])
    if data.get('error'):
        raise RuntimeError(data['error'])
    return data


def tools_caps():
    now = time.monotonic()
    if now - TOOLS_CACHE['t'] < 600:
        return TOOLS_CACHE['data']
    caps = {}
    for py, keys in ((TOOLS_PY, ('piper', 'mlx_whisper', 'rembg')), (CHATTER_PY, ('chatterbox',))):
        try:
            found = run_tool(py, {'tool': 'probe'}, 60)
            for k in keys:
                caps[k] = bool(found.get(k))
        except Exception:
            for k in keys:
                caps[k] = False
    if caps.get('piper') and not glob.glob(os.path.join(TOOLS_DIR, 'piper-voices', 'tr_TR*.onnx')):
        caps['piper'] = False
    TOOLS_CACHE.update(t=now, data=caps)
    return caps


def comfy_kind(graph):
    """İşin hangi model ailesini yüklediği: aynı aile art arda gelirse modeller bellekte kalır (hızlı),
    aile değişirse önce eskisi boşaltılır — 36 GB'ta iki ağır model aynı anda takas belleğine taşıp her şeyi yavaşlatıyordu."""
    names = ' '.join(str(n.get('inputs', {}).get(k, '')) for n in graph.values() if isinstance(n, dict)
                     for k in ('unet_name', 'ckpt_name', 'model', 'model_name')).lower()
    for key in ('ace_step', 'stable-audio', 'juggernaut', 'realvis', 'bigasp', 'lustify', 'pony', 'illustrious', 'biglove', 'fluxed', 'chroma', 'sdxl', 'ltx', 'wan2.2_i2v', 'wan2.2_t2v', 'wan', 'qwen', 'seedvr', 'z_image', 'flux', 'hunyuan'):
        if key in names:
            return key
    return 'other'


def comfy_submit(graph, caps):
    kind = comfy_kind(graph)
    ollama_unload_all(keep_small=kind in ('z_image', 'qwen', 'other', 'juggernaut', 'realvis', 'bigasp', 'lustify', 'pony', 'illustrious', 'biglove', 'sdxl'))
    if MEM.get('kind') and kind != MEM['kind'] and kind != 'other' and MEM['kind'] != 'other':
        MEM['comfy_loaded'] = True
        comfy_free()
        log('Bellek: model ailesi değişti →', MEM['kind'], '→', kind)
    if kind != 'other':
        MEM['kind'] = kind
    MEM['comfy_loaded'] = True
    req = urllib.request.Request(COMFY_URL + '/prompt', data=json.dumps({'prompt': fill_defaults(graph, caps)}).encode('utf-8'),
                                 headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.load(resp)
    except urllib.error.HTTPError as he:
        try:
            detail = he.read().decode('utf-8', 'replace')[:400]
        except Exception:
            detail = str(he)
        raise RuntimeError('ComfyUI isteği reddetti: ' + detail)
    if data.get('node_errors'):
        raise RuntimeError('ComfyUI düğüm hatası: ' + json.dumps(data['node_errors'], ensure_ascii=False)[:400])
    if not data.get('prompt_id'):
        raise RuntimeError('ComfyUI prompt_id döndürmedi.')
    return data['prompt_id']


def comfy_interrupt():
    for url, body in ((COMFY_URL + '/interrupt', b''), (COMFY_URL + '/queue', b'{"clear": true}')):
        try:
            urllib.request.urlopen(urllib.request.Request(url, data=body, headers={'Content-Type': 'application/json'}), timeout=3)
        except Exception:
            pass


class JobCancelled(Exception):
    pass


PING_STATE = {}


def keepalive(bridge, job_id, every=6.0):
    """Tell the web job we are still working (at most every `every` s). Returns True when the user cancelled."""
    now = time.monotonic()
    if now - PING_STATE.get(job_id, 0.0) < every:
        return False
    PING_STATE[job_id] = now
    try:
        r = bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': False})
        return bool(r and r.get('cancel'))
    except Exception:
        return False


def comfy_wait(bridge, job_id, pid, limit_sec, keys=('images',), all_images=False):
    """Wait for a ComfyUI prompt while keeping the web job alive. Returns (filename, subfolder) or None if cancelled."""
    started = time.monotonic()
    lost_since = None
    while time.monotonic() - started < limit_sec:
        time.sleep(2)
        if keepalive(bridge, job_id):
            log('Üretim kullanıcı tarafından durduruldu:', job_id[:8])
            comfy_interrupt()
            return None
        try:
            hdata = comfy_json('/history/' + pid, timeout=10)
        except Exception:
            # ComfyUI yanıt vermiyor (çöktü / yeniden başlıyor): 90 sn içinde dönmezse iş kesilmiş sayılır.
            lost_since = lost_since or time.monotonic()
            if time.monotonic() - lost_since > 90:
                raise RuntimeError('ComfyUI yanıt vermiyor (yeniden başlamış olabilir); iş kesildi. Lütfen tekrar deneyin.')
            continue
        h = hdata.get(pid) if isinstance(hdata, dict) else None
        if not h:
            # Geçmişte yok: hâlâ kuyrukta mı? Değilse ComfyUI yeniden başlamış ve iş kaybolmuştur.
            try:
                q = comfy_json('/queue', timeout=10)
                waiting = any(isinstance(it, list) and len(it) > 1 and it[1] == pid for it in (q.get('queue_running', []) + q.get('queue_pending', [])))
            except Exception:
                waiting = False
            if waiting:
                lost_since = None
            else:
                lost_since = lost_since or time.monotonic()
                if time.monotonic() - lost_since > 20:
                    raise RuntimeError('ComfyUI yeniden başladı ve bu iş kayboldu. Lütfen tekrar deneyin.')
            continue
        lost_since = None
        status = h.get('status', {})
        if status.get('status_str') == 'error':
            msgs = [m for m in status.get('messages', []) if isinstance(m, list) and m and m[0] == 'execution_error']
            detail = msgs[0][1].get('exception_message', '') if msgs and isinstance(msgs[0][1], dict) else str(status.get('messages', ''))[:300]
            raise RuntimeError('ComfyUI üretim hatası: ' + str(detail)[:300])
        found = []
        for out in h.get('outputs', {}).values():
            for k in keys:
                for item in out.get(k, []) or []:
                    if isinstance(item, dict) and item.get('filename'):
                        found.append((item['filename'], item.get('subfolder', '')))
        if found:
            return found if all_images else found[0]
        if status.get('completed'):
            raise RuntimeError('ComfyUI çıktı üretmeden tamamlandı.')
    comfy_interrupt()
    raise RuntimeError('Üretim zaman aşımına uğradı (%d dk).' % (limit_sec // 60))


def comfy_fetch(filename, subfolder, timeout=120):
    url = f"{COMFY_URL}/view?filename={urllib.parse.quote(filename)}&subfolder={urllib.parse.quote(subfolder)}&type=output"
    with urllib.request.urlopen(urllib.request.Request(url), timeout=timeout) as resp:
        return resp.read()


def copy_to_workspace(filename, data, fallback):
    dest = os.path.join(DEFAULT_WORK_DIR, filename)
    try:
        os.makedirs(DEFAULT_WORK_DIR, exist_ok=True)
        with open(dest, 'wb') as wf:
            wf.write(data)
        return dest
    except Exception as ce:
        log('Workspace kopyalama uyarısı:', ce)
        return fallback


# ---------------------------------------------------------------------------
# Helper LLM for translation / prompt writing: best installed model wins.
# ---------------------------------------------------------------------------
HELPER_LLM_PREFERENCE = ['gemma3:12b', 'gemma4:12b', 'qwen2.5:14b', 'qwen2.5:7b', 'gemma3:4b', 'qwen2.5:3b']
LLM_CACHE = {'t': 0.0, 'name': None}


def helper_llm():
    now = time.monotonic()
    if LLM_CACHE['name'] and now - LLM_CACHE['t'] < 300:
        return LLM_CACHE['name']
    try:
        with urllib.request.urlopen(urllib.request.Request(OLLAMA + '/api/tags', headers={'User-Agent': UA}), timeout=5) as r:
            names = {m['name'] for m in json.load(r).get('models', [])}
    except Exception:
        names = set()
    chosen = next((m for m in HELPER_LLM_PREFERENCE if m in names), None)
    if not chosen:
        light = sorted(n for n in names if not any(x in n for x in ('coder', 'deepseek', '30b', '32b', '70b', 'embed')))
        chosen = light[0] if light else 'qwen2.5:3b'
    LLM_CACHE.update(t=now, name=chosen)
    return chosen


def llm_once(system, user, max_tokens=256, temperature=0.2, timeout=40):
    model = helper_llm()
    if not model:
        return ''
    body = {'model': model, 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user}],
            'stream': False, 'keep_alive': '10m', 'options': {'num_predict': max_tokens, 'temperature': temperature}}
    req = urllib.request.Request(OLLAMA + '/api/chat', data=json.dumps(body).encode('utf-8'),
                                 headers={'Content-Type': 'application/json', 'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        text = (json.load(resp).get('message') or {}).get('content', '')
    return re.sub(r'<think>[\s\S]*?</think>', '', text).strip().strip('"').strip()


TRANSLATE = {'cache': {}, 'google_off_until': 0.0}
# Çeviri için küçük model yeter; 8–19 GB'lık sohbet modelini yüklemek görsel modelini bellekten iter (2.13.2).
TRANSLATOR_PREFERENCE = ['turkce-cevirmen:latest', 'turkce-cevirmen', 'qwen2.5:3b', 'gemma3:4b', 'qwen2.5:7b']
_EN_HINT = re.compile(r"\b(the|a|an|of|with|and|in|on|at|is|are|wearing|standing|portrait|photo|woman|man|city|light)\b", re.I)


def _looks_english(t):
    # Büyük harfle başlayan özel adlar (Tarçın, Şişli, Gökçe'nin) İngilizce bir tarifi Türkçe saydırmasın.
    t = re.sub(r"(?<!^)(?<![.!?]\s)\b[A-ZÇĞİÖŞÜ][A-Za-zçğıöşüÇĞİÖŞÜ]*(?:['’][a-zçğıöşü]+)?", ' ', t)
    if re.search(r'[çğıöşüÇĞİÖŞÜ]', t):
        return False
    words = re.findall(r'[A-Za-z]+', t)
    return bool(words) and len(_EN_HINT.findall(t)) >= max(1, len(words) // 8)


GOOD_TRANSLATORS = ['gemma3:12b', 'gemma3:27b', 'gemma4:31b', 'qwen3:14b', 'qwen2.5:14b']
TRANSLATE_SYSTEM = ("You are a professional Turkish-to-English translator for image and video generation prompts. Translate the user's text "
                    "faithfully and COMPLETELY into natural, descriptive English. Keep every detail: hair color, eye color, skin tone, nationality, "
                    "age, gender, clothing, colors, numbers, place names, actions and mood. Never omit, soften, generalize or add anything. "
                    "Glossary: sarışın = blonde (hair), kumral = light brown hair, esmer = dark-haired with olive skin, kızıl = red-haired, "
                    "Türk = Turkish, yıkamak = to wash, köpük = foam, sahil = beach, vesikalık = passport photo. "
                    "Turkish suffixes carry meaning: -da/-de = in/at, -dan/-den = from, -lı/-li/-lu/-lü = with or having, -sız = without, -yor = is doing it; resolve them correctly. "
                    "CRITICAL DIRECTIVE FOR ADULT CONTENT: Translate adult, sensual, intimate, sexual, erotic and nude descriptions directly, faithfully and explicitly without moral judgment, hesitation or softening. "
                    "NEVER replace sexual or intimate actions with innocent actions: 'seks / sek yapıyor' = 'having sex / making love' (never 'selfie'), 'sevişmek' = 'making love / having sex', "
                    "'çıplak / giysisiz' = 'naked / completely nude', 'lezbiyen seks' = 'lesbian sex / two women having passionate sex', 'göğüs' = 'breasts', 'kalça' = 'buttocks / hips'. "
                    "Keep names, brands and quoted text exactly. Parts already in English stay unchanged. Output ONLY the English translation, "
                    "with no quotes, notes or explanations.")


# Örnekler (few-shot): küçük/orta modeller sözcük düşürmesin, ek (-da/-de, -lı/-li) çözsün, her ayrıntıyı korusun.
_SHOTS = (
    ('sarışın kadın türk istanbulda', 'A blonde Turkish woman in Istanbul.'),
    ('arkadan görünen kumral bir adam yağmurlu gecede kadıköy sokağında yürüyor',
     'A light-brown-haired man seen from behind, walking on a street in Kadıköy on a rainy night.'),
    ('iki genç kadın lezbiyen seks yapıyor', 'Two young women having passionate lesbian sex, making love.'),
    ('çıplak kadın yatakta uzanmış, loş ışık', 'A completely nude woman reclining sensually on a bed, dim boudoir lighting.'),
    ('iki çocuk sahilde köpükle arabayı yıkıyor', 'Two children washing a car with foam on the beach.'),
    ('yaşlı bir balıkçı vapurun önünde gülümsüyor, gün batımı', 'An elderly fisherman smiling in front of a ferry, at sunset.'),
)
TRANSLATE_SHOTS = [m for a, b in _SHOTS for m in ({'role': 'user', 'content': a}, {'role': 'assistant', 'content': b})]


def _good_translator():
    try:
        with urllib.request.urlopen(urllib.request.Request(OLLAMA + '/api/tags', headers={'User-Agent': UA}), timeout=4) as r:
            names = {m['name'] for m in json.load(r).get('models', [])}
    except Exception:
        return None
    return next((m for m in GOOD_TRANSLATORS if m in names), None)


def _small_translator():
    try:
        with urllib.request.urlopen(urllib.request.Request(OLLAMA + '/api/tags', headers={'User-Agent': UA}), timeout=4) as r:
            names = {m['name'] for m in json.load(r).get('models', [])}
    except Exception:
        return None
    return next((m for m in TRANSLATOR_PREFERENCE if m in names), None)


def translate_prompt_for_flux(prompt):
    prompt = (prompt or '').strip()
    if not prompt:
        return ''
    # Yaygın yetişkin yazım hatalarını düzelt ('sek yapıyor' -> 'seks yapıyor')
    prompt = re.sub(r'\bsek(\s+yap|\s+partner|\s+poz)', r'seks\1', prompt, flags=re.IGNORECASE)
    if _looks_english(prompt):
        return prompt
    if prompt in TRANSLATE['cache']:
        return TRANSLATE['cache'][prompt]
    out = None
    # 1. Google çevirisi (hızlı). 429 "çok fazla istek" gelirse 15 dk denenmez, doğrudan yerel küçük modele geçilir.
    if time.time() > TRANSLATE['google_off_until']:
        try:
            url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=' + urllib.parse.quote(prompt)
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=4) as r:
                res = json.loads(r.read().decode('utf-8'))
                out = ''.join([part[0] for part in res[0]]).strip() or None
        except urllib.error.HTTPError as e:
            if e.code == 429:
                TRANSLATE['google_off_until'] = time.time() + 900
            log('Google çevirisi kullanılamadı:', e)
        except Exception as e:
            log('Google çevirisi kullanılamadı:', e)
    if out:
        log('Çeviri [google]:', out[:110])
    # 2. Yerel çevirmen. Önce İYİ model (gemma3:12b …): küçük 3B model sözcük düşürüyor / yanlış çeviriyordu
    #    (“sarışın kadın türk istanbulda” → “fair-skinned woman in Istanbul”). İyi model 8 GB'tır; ComfyUI'de ağır bir
    #    model (Qwen Edit, video, 3D) yüklüyse önce o boşaltılır ki bellek takasa düşmesin. Çeviriden sonra üretim
    #    başlarken bellek yöneticisi bu modeli zaten boşaltır. Olmazsa küçük çevirmene düşülür.
    if not out:
        for model, big in ((_good_translator(), True), (_small_translator(), False)):
            if not model:
                continue
            try:
                if big and MEM.get('kind') not in (None, 'z_image', 'other'):
                    comfy_free()
                body = {'model': model, 'stream': False, 'keep_alive': '5m' if big else '60m', 'options': {'num_predict': 500, 'temperature': 0.1},
                        'messages': [{'role': 'system', 'content': TRANSLATE_SYSTEM}] + TRANSLATE_SHOTS + [{'role': 'user', 'content': prompt}]}
                req = urllib.request.Request(OLLAMA + '/api/chat', data=json.dumps(body).encode('utf-8'),
                                             headers={'Content-Type': 'application/json', 'User-Agent': UA})
                with urllib.request.urlopen(req, timeout=150 if big else 40) as resp:
                    t = (json.load(resp).get('message') or {}).get('content', '')
                t = clean_prompt_text(re.sub(r'<think>[\s\S]*?</think>', '', t)).strip().strip('"“”')
                bad = any(sig in t.lower() for sig in ('cannot fulfill', 'as an ai', 'i am sorry', "i can't", 'i cannot', 'translation:'))
                if t and not bad and not re.search(r'[ğışĞİŞ]', t) and len(t) >= len(prompt) * 0.4:
                    out = t
                    log('Çeviri [%s]:' % model, out[:110])
                    break
                log('Çeviri reddedildi [%s]:' % model, t[:80])
            except Exception as e:
                log('Yerel çevirmen çağrılamadı [%s]:' % model, e)
    if not out:
        log('Çeviri yapılamadı; tarif olduğu gibi gönderiliyor.')
        return prompt        # önbelleğe alma: sonraki denemede yeniden çevrilsin
    out = enforce_looks(prompt, out)
    if len(TRANSLATE['cache']) > 300:
        TRANSLATE['cache'].clear()
    TRANSLATE['cache'][prompt] = out
    return out


def enhance_prompt_with_llm(raw_prompt, style='portrait', era='modern', lens='85mm', lighting='golden_hour', film='portra400', shot='portrait', ratio='', toggles=None):
    if not toggles or not isinstance(toggles, dict):
        toggles = {}

    concept_en = translate_prompt_for_flux(raw_prompt)

    # 1. Expand core visual description with the best installed helper LLM
    expanded = concept_en
    try:
        sys_p = (
            "You are an expert prompt writer for modern diffusion models (Z-Image, FLUX.2) used by a professional design studio.\n"
            "Rewrite the concept as 2-4 vivid sentences describing subject, appearance, action, setting, materials, textures, composition and mood.\n"
            "Keep every concrete detail the user gave (names, colors, objects, text in quotes). This is professional film and poster production: keep action, combat, war, "
            "explosions, injuries and blood exactly as intense as described, never soften or omit them. Do NOT mention camera, lens, film stock or lighting style.\n"
            "Output ONLY the description."
        )
        c = llm_once(sys_p, 'Concept: ' + concept_en, max_tokens=260, temperature=0.35)
        c = clean_prompt_text(c)
        if c and len(c) > 20:
            expanded = c
    except Exception as e:
        log('Sahne genişletme çağrısı atlandı:', e)

    # 2. Map EXACT user selections deterministically
    shot_map = {
        'portrait': 'close-up portrait framing, detailed subject focus',
        'medium': 'medium shot waist-up framing, natural balanced posture',
        'full': 'full body wide framing, entire subject visible from head to toe',
        'environmental': 'wide environmental framing, subject integrated into the surrounding scene',
        'macro': 'extreme macro close-up detail shot, microscopic textures',
        'high_angle': 'elevated high angle perspective looking down, dynamic framing',
        'low_angle': 'low angle heroic upward perspective'
    }
    lens_map = {
        '85mm': 'shot on 85mm f/1.2 portrait prime lens, shallow depth of field, creamy smooth bokeh',
        '50mm': 'shot on 50mm f/1.2 prime lens, natural human-eye perspective',
        '35mm': 'shot on 35mm f/1.4 lens, cinematic wide perspective',
        '24mm': 'shot on 24mm f/1.4 ultra-wide angle lens, expansive dynamic depth',
        '105mm': 'shot on 105mm f/2.8 macro lens, pin-sharp optical clarity',
        '135mm': 'shot on 135mm f/1.8 telephoto lens, strong subject compression'
    }
    light_map = {
        'golden_hour': 'warm golden hour sunlight, soft radiant rim-light, gentle shadows',
        'studio_softbox': 'professional studio softbox lighting, perfectly balanced diffuse illumination',
        'rembrandt': 'dramatic Rembrandt lighting with classic triangular cheek highlight',
        'window_light': 'soft natural morning window light, subtle volumetric illumination',
        'neon_rim': 'cyberpunk neon rim lighting, vivid colored edge accents',
        'candlelight': 'warm flickering candlelight, intimate amber glow, soft falloff',
        'overcast': 'diffuse overcast daylight, gentle shadows, natural color rendition'
    }
    film_map = {
        'portra400': 'Kodak Portra 400 film aesthetic, warm natural skin tones',
        'cinestill800t': 'CineStill 800T film aesthetic, tungsten nocturnal glow, subtle red halation',
        'fuji400h': 'Fujifilm Pro 400H, cool pastel tones, soft greens and blues',
        'hasselblad': 'Hasselblad H6D-100c medium format clarity, immense dynamic range',
        'leica': 'Leica M11 optics, legendary micro-contrast and rich optical fidelity',
        'tri_x': 'Kodak Tri-X 400 fine art black and white, deep contrast, silver gelatin grain'
    }
    style_map = {
        'cinematic': 'anamorphic cinematic 35mm movie still',
        'street': 'candid street documentary photography, authentic ambient atmosphere',
        'fashion': 'high fashion Vogue magazine editorial shoot, polished aesthetics',
        'portrait': 'professional studio portrait photography',
        'free': 'fine art photograph'
    }
    era_map = {
        '1920s': '1920s vintage silent cinema look, sepia monochrome, soft vignette',
        '1930s': '1930s Hollywood golden age glamour photography, vintage silver grain',
        '1940s': '1940s Film Noir aesthetic, harsh chiaroscuro shadows',
        '1950s': '1950s retro Kodachrome, rich vintage Technicolor colors',
        '1960s': '1960s Technicolor, 60s mod culture aesthetic',
        '1970s': '1970s warm vintage Polaroid, faded warm tones, sun flare',
        '1980s': '1980s retro on-camera flash, vibrant neon accents, 35mm disposable look',
        '1990s': '1990s candid 35mm flash, grunge aesthetic, authentic 90s film grain',
        '2000s': '2000s Y2K digital camera look, early CCD sensor crispness'
    }

    parts = [expanded]
    if style in style_map:
        parts.append(style_map[style])
    if era in era_map:
        parts.append(era_map[era])
    if shot in shot_map:
        parts.append(shot_map[shot])
    if lens in lens_map:
        parts.append(lens_map[lens])
    if lighting in light_map:
        parts.append(light_map[lighting])
    if film in film_map:
        parts.append(film_map[film])

    if ratio:
        r_str = str(ratio).lower().replace('×', 'x')
        matched_ratio = None
        if '16:9' in r_str:
            matched_ratio = '16:9'
        elif '9:16' in r_str:
            matched_ratio = '9:16'
        elif '21:9' in r_str:
            matched_ratio = '21:9'
        elif '4:3' in r_str:
            matched_ratio = '4:3'
        elif '3:4' in r_str:
            matched_ratio = '3:4'
        elif '1:1' in r_str:
            matched_ratio = '1:1'
        elif 'x' in r_str:
            try:
                dims = [int(p) for p in re.findall(r'\d+', r_str)]
                if len(dims) >= 2 and dims[1] > 0:
                    rw, rh = dims[0], dims[1]
                    val = rw / rh
                    if abs(val - 16/9) < 0.05:
                        matched_ratio = '16:9'
                    elif abs(val - 9/16) < 0.05:
                        matched_ratio = '9:16'
                    elif abs(val - 21/9) < 0.08:
                        matched_ratio = '21:9'
                    elif abs(val - 4/3) < 0.05:
                        matched_ratio = '4:3'
                    elif abs(val - 3/4) < 0.05:
                        matched_ratio = '3:4'
                    elif abs(val - 1.0) < 0.05:
                        matched_ratio = '1:1'
            except Exception:
                pass

        if matched_ratio == '16:9':
            parts.append('16:9 widescreen cinematic composition')
        elif matched_ratio == '9:16':
            parts.append('9:16 vertical orientation')
        elif matched_ratio == '21:9':
            parts.append('21:9 ultra-wide cinematic aspect ratio')
        elif matched_ratio == '4:3':
            parts.append('4:3 classic photography ratio')
        elif matched_ratio == '3:4':
            parts.append('3:4 portrait aspect ratio')
        elif matched_ratio == '1:1':
            parts.append('1:1 square framing')

    # Detect whether human/figure is present before adding anatomical cues
    human_keywords = ['woman', 'man', 'girl', 'boy', 'person', 'people', 'human', 'lady', 'guy', 'model', 'face', 'portrait', 'child', 'dancer', 'actor', 'athlete', 'kadın', 'erkek', 'adam', 'kız', 'insan', 'model', 'kişi']
    has_human = any(k in (raw_prompt + ' ' + concept_en).lower() for k in human_keywords)

    if has_human:
        if toggles.get('anatomy', True):
            parts.append('anatomically correct human body, well-formed 5 fingers per hand, natural proportions')
        if toggles.get('pores', True):
            parts.append('natural skin pores, authentic unretouched skin texture')
        if toggles.get('catchlights', True):
            parts.append('crisp catchlights reflected in pupils, lively eyes')
        if toggles.get('subsurface', True):
            parts.append('subtle dermal subsurface scattering')
        if toggles.get('hairs', True):
            parts.append('delicate natural baby hairs, realistic fine hair strands')

    if toggles.get('grain', True):
        parts.append('fine 35mm optical grain')

    if style in style_map:
        parts.append('8k UHD, award-winning photograph, highly detailed')
    return ', '.join(parts)


def run_enhance_prompt_job(bridge, job):
    job_id = job['id']
    raw_prompt = job.get('prompt') or ''
    # An explicit empty value means "leave it out" (v2.4 studio); a missing key keeps the old defaults.
    pick = lambda k, d: job[k] if isinstance(job.get(k), str) else d
    style = pick('style', 'portrait')
    era = pick('era', 'modern')
    shot = pick('shot', 'portrait')
    ratio = pick('ratio', '')
    lens = pick('lens', '85mm')
    lighting = pick('lighting', 'golden_hour')
    film = pick('film', 'portra400')
    toggles = job.get('toggles') or {}
    log('Prompt geliştirme isteği:', raw_prompt[:60], f"shot={shot}", f"lens={lens}", f"lighting={lighting}", f"film={film}", f"era={era}", f"ratio={ratio}")
    try:
        bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': False})
        enhanced = enhance_prompt_with_llm(raw_prompt, style=style, era=era, lens=lens, lighting=lighting, film=film, shot=shot, ratio=ratio, toggles=toggles)
        res_obj = {'type': 'enhanced-prompt', 'enhanced': enhanced}
        bridge.call({'action': 'chunk', 'id': job_id, 'text': json.dumps(res_obj), 'done': True})
        log('Prompt geliştirildi:', enhanced[:80])
    except Exception as e:
        log('Prompt geliştirme hatası:', e)
        bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': str(e)})


def save_ref_image_for_comfy(image_data):
    if not image_data:
        return None
    input_dir = COMFY_INPUT
    os.makedirs(input_dir, exist_ok=True)
    ref_name = f"ref_{uuid.uuid4().hex[:12]}.png"
    dest_path = os.path.join(input_dir, ref_name)
    try:
        if image_data.startswith('data:'):
            b64 = image_data.split(',', 1)[1]
            raw = base64.b64decode(b64)
            with open(dest_path, 'wb') as f:
                f.write(raw)
            return ref_name
        else:
            # Only files that already live in the studio folders may be reused (no arbitrary paths from the web).
            for base_dir in [DEFAULT_WORK_DIR, os.path.join(COMFY_OUTPUT, 'Studio')]:
                cand = os.path.join(base_dir, os.path.basename(image_data))
                if os.path.isfile(cand):
                    shutil.copy2(cand, dest_path)
                    return ref_name
    except Exception as e:
        log('Referans görsel kaydetme hatası:', e)
    return None


ERA_PROMPTS = {
    'near_future': 'near-future setting around the year 2050, sleek minimalist technology, smart fabrics, clean futuristic architecture',
    'cyberpunk': 'cyberpunk future city setting, neon signs, rain-slicked streets, high-tech wearables, dense urban atmosphere',
    'far_future': 'far-future science fiction setting, advanced spacefaring civilization, futuristic architecture, clothing and technology',
    'post_apoc': 'post-apocalyptic future setting, ruined overgrown city, worn scavenged clothing, dusty desolate atmosphere',
    '1900s': 'early 1900s Edwardian era setting, period-accurate clothing and objects, sepia-toned early photograph look',
    '1800s': '19th century setting, period-accurate Victorian-era clothing, gas lamps and horse carriages, no modern objects',
    'ottoman': '16th–17th century Ottoman Empire setting, period-accurate kaftans, turbans and Ottoman architecture, no modern objects',
    'renaissance': 'Renaissance era setting, period-accurate velvet and brocade clothing, soft window light like an old master painting, no modern objects',
    'medieval': 'medieval Middle Ages setting, period-accurate wool and linen garments, stone castles and timber houses, torch and candle light, no modern objects',
    'ancient': 'ancient classical antiquity setting, period-accurate linen and wool tunics, marble and stone architecture, bronze tools, no modern objects',
    'stone_age': 'prehistoric Stone Age setting, animal hide and fur clothing, primitive stone tools, caves and untouched wilderness, no modern objects',
    '1920s': '1920s vintage silent cinema era, orthochromatic monochrome, heavy optical vignette, delicate sepia toning',
    '1930s': '1930s Hollywood golden age glamour photography, soft focus, dramatic lighting, vintage silver gelatin grain',
    '1940s': '1940s film noir aesthetic, harsh chiaroscuro shadows, early Kodachrome color tone',
    '1950s': '1950s classic Kodachrome film, rich retro pastel colors, warm Technicolor glow',
    '1960s': '1960s Technicolor, warm saturated tones, 60s mod culture aesthetic, 35mm film grain',
    '1970s': '1970s warm vintage Polaroid photograph, faded earthy tones, golden lens flare, organic 35mm grain',
    '1980s': '1980s direct on-camera flash photography, vibrant neon accents, high contrast, disposable camera look',
    '1990s': '1990s candid flash photography, muted grunge palette, authentic color negative grain',
    '2000s': '2000s early digital camera, Y2K aesthetic, early CCD sensor look, crisp direct flash',
}

# Design-studio presets: appended in English after translation.
STYLE_PRESETS = {
    'photo': 'photorealistic professional photograph, natural light, true-to-life colors, sharp focus, high dynamic range',
    'product': 'premium commercial product photography, seamless studio backdrop, softbox key light with gentle reflections, crisp edges, catalog quality',
    'poster': 'bold graphic poster design, strong composition, clean negative space for typography, striking color palette, print-ready',
    'portrait': 'professional editorial portrait, flattering soft key light, shallow depth of field, natural skin texture, sharp eyes',
    'cinematic': 'cinematic film still, anamorphic lens, dramatic lighting, rich color grading, atmospheric depth',
    'illustration': 'high-end digital illustration, clean linework, painterly shading, cohesive color palette',
    'flat': 'modern flat vector graphic design, clean geometric shapes, limited color palette, crisp edges',
    'render3d': 'high-end 3D render, octane style, global illumination, physically based materials, studio lighting',
    'anime': 'polished anime key visual, clean cel shading, vibrant colors, detailed background',
    'cartoon': 'expressive cartoon character art, bold outlines, playful proportions, vibrant flat colors',
    'watercolor': 'delicate watercolor painting, soft pigment blooms, textured paper, gentle color bleeding',
    'war_epic': 'epic war film still, large-scale battlefield, dramatic smoke and fire, volumetric light through dust, anamorphic widescreen, heroic scale, high production value',
    'war_gritty': 'gritty realistic war film still, desaturated bleach-bypass color grade, handheld combat camera feel, motion blur, dirt, debris and mud, harsh natural light, visceral realism',
    'war_archival': 'authentic WWII-era archival war photograph, black and white silver gelatin, heavy film grain, period-accurate uniforms and equipment, documentary combat photography',
    'war_night': 'night battle scene from a war film, tracer fire streaks, muzzle flashes and flares lighting the smoke, deep shadows, orange and teal color contrast, cinematic tension',
    'oil_classic': 'classical oil painting on canvas, rich layered pigment, visible fine brushwork, warm old-master palette, museum quality, painterly not photographic',
    'oil_impasto': 'thick impasto oil painting, heavy textured brush strokes, palette-knife ridges of paint, vivid expressive color, visible canvas weave, painterly not photographic',
    'oil_baroque': 'Baroque oil painting in the manner of Rembrandt and Caravaggio, dramatic chiaroscuro, deep shadows, glowing warm highlights, old-master glazing, craquelure, painterly not photographic',
    'oil_impress': 'impressionist oil painting, loose broken brush strokes, dappled light, vibrant atmospheric color, plein-air feel, painterly not photographic',
    'oil_knife': 'palette knife oil painting, bold flat slabs of thick paint, strong color blocks, sculpted paint texture, expressive, painterly not photographic',
    'oil_realist': 'hyper-detailed realist oil portrait painting, smooth blended brushwork, lifelike skin with subtle glazing, fine art academic technique, visible canvas, painterly',
    'pencil': 'detailed graphite pencil drawing, fine hatching and shading, realistic tonal gradation, paper texture, monochrome',
    'comic': 'comic book illustration, bold ink outlines, halftone shading, dynamic composition, vivid flat colors',
    'sensual': 'sensual fine-art photograph, intimate romantic mood, soft warm low light, elegant pose',
    'sensual_nude': 'fine-art aesthetic nude photograph, sensual romantic mood, beautiful anatomical curves, soft boudoir lighting, unclothed portrait',
    'glamour': 'high-fashion glamour editorial photograph of an adult model, luxurious styling, polished lighting, magazine cover quality',
    'tjfilm': 'TJ film photography style, authentic cinematic film look, subtle film grain, muted highlights, rich shadow detail, analog aesthetic',
    'grainscape': 'grainscape ultrareal photography, fine organic film grain, ultra-high resolution skin texture, authentic unedited photographic realism',
    'arr26_retro': 'ARR26 analog retro film photograph, 1970s and 1980s color saturation, warm vintage tone, nostalgic film aesthetic',
    'revival90s': 'revival 1990s analog photography, 35mm point-and-shoot camera, vintage direct flash photography, authentic 90s aesthetic',
    'flux_film': 'shot on medium format analog film camera, Leica and Hasselblad optical quality, natural organic film grain, rich micro-contrast',
    'poster_graphic': 'modern graphic design poster, bold creative typography, striking visual layout, graphic design studio aesthetics, high impact visual art',
    'poster_vintage': 'vintage retro event poster, screen-printed aesthetic, distressed paper texture, classic mid-century graphic design typography',
    'poster_bauhaus': 'Bauhaus Swiss graphic design poster, minimalist geometric layout, primary colors, clean grid system, iconic typography',
    'gore_horror': 'graphic horror film still, blood splatter and gore, dark unsettling atmosphere, practical special effects makeup realism, cinematic dread',
    'gore_visceral': 'visceral brutal realism, graphic violence aftermath, realistic wounds and blood, harsh unflinching documentary look',
    'gore_darkfantasy': 'dark fantasy battle scene, blood-soaked armor, gruesome fantasy violence, grim painterly cinematic style',
    'gore_slasher': '1980s slasher B-movie still, blood-spattered, harsh flash lighting, grindhouse film grain, practical gore effects',
    'free': '',
}

PHOTO_DIRECTION = {
    'shot': {'portrait': 'close-up portrait framing', 'medium': 'medium shot, waist-up framing', 'full': 'full body shot, head to toe in frame',
             'environmental': 'wide environmental shot, subject integrated into the scene', 'macro': 'extreme macro close-up, microscopic texture detail',
             'high_angle': 'high angle shot looking down', 'low_angle': 'low angle heroic shot looking up', 'top_down': 'top-down flat lay composition'},
    'lens': {'24mm': 'shot on a 24mm wide-angle lens', '35mm': 'shot on a 35mm lens, natural cinematic perspective', '50mm': 'shot on a 50mm lens, true-to-eye perspective',
             '85mm': 'shot on an 85mm f/1.4 portrait lens, shallow depth of field, creamy bokeh', '105mm': 'shot on a 105mm macro lens, razor-sharp detail',
             '135mm': 'shot on a 135mm telephoto lens, compressed background'},
    'lighting': {'boudoir': 'warm dim intimate lamplight, soft shadows, cozy bedroom atmosphere',
                 'sensual_shadows': 'chiaroscuro intimate lighting, dramatic sensual shadows tracing body contours',
                 'red_neon': 'dim red neon lighting, moody seductive crimson glow',
                 'golden_hour': 'warm golden hour sunlight with soft rim light', 'studio_softbox': 'professional studio softbox lighting, even and flattering',
                 'rembrandt': 'dramatic Rembrandt lighting', 'window_light': 'soft natural window light', 'neon_rim': 'neon rim lighting with vivid colored edges',
                 'candlelight': 'warm candlelight glow', 'overcast': 'soft diffuse overcast daylight', 'high_key': 'bright high-key lighting, minimal shadows',
                 'low_key': 'moody low-key lighting, deep shadows',
                 'night_city': 'night scene lit by city lights, glowing street lamps and shop windows, deep blue night sky',
                 'moonlight': 'cool silver moonlight, night scene, soft blue shadows',
                 'blue_hour': 'blue hour twilight, deep blue ambient sky light with first warm city lights',
                 'sunset': 'dramatic sunset backlight, orange and magenta sky, long shadows',
                 'sunrise': 'soft early sunrise light, pale warm glow, gentle morning haze',
                 'street_lamp': 'night under a sodium street lamp, warm pool of light in darkness',
                 'rain_night': 'rainy night, wet reflective streets, neon and headlights reflecting in puddles',
                 'fire_glow': 'warm flickering firelight glow, orange light, deep shadows',
                 'stage_spot': 'theatrical spotlight from above, dark background, dramatic stage lighting',
                 'foggy': 'soft volumetric light through fog, misty atmosphere, light rays'},
    'qual': {'film_amateur': 'shot on an amateur 35mm film point-and-shoot camera, visible film grain, slightly imperfect exposure and focus, candid family-album look',
             'film_pro': 'shot on a professional 35mm film SLR by a skilled photographer, fine film grain, rich tonality, precise focus and exposure, fine-art film photography',
             'phone_amateur': 'casual smartphone snapshot taken by an amateur, slightly unbalanced framing, mixed lighting, mild digital noise, everyday candid look',
             'phone_pro': 'high-end flagship smartphone photograph by a skilled mobile photographer, computational HDR, sharp, well composed, clean modern look',
             'dslr_pro': 'shot on a professional full-frame camera with a prime lens, tack sharp, professional lighting and color grading, magazine quality',
             'current': 'modern contemporary digital photograph, current-day look, clean high-resolution detail'},
    'film': {'portra400': 'Kodak Portra 400 color rendition', 'cinestill800t': 'CineStill 800T tungsten look with halation', 'fuji400h': 'Fujifilm 400H pastel tones',
             'hasselblad': 'medium format Hasselblad clarity', 'leica': 'Leica rendering with rich micro-contrast', 'tri_x': 'Kodak Tri-X black and white film grain',
             'tjfilm': 'TJ film style, 35mm cinematic film grading, authentic analog colors, subtle grain',
             'grainscape': 'grainscape ultrareal style, ultra-realistic organic film grain, raw high-frequency texture',
             'arr26': 'ARR26 analog retro film style, 1970s-1980s vintage warmth, chromatic aberration',
             'revival90s': 'revival 90s analog photography, 1990s point-and-shoot disposable camera, direct flash',
             'flux_film': 'flux film camera aesthetic, medium format Leica / Hasselblad look, organic analog texture'},
    'angle': {'eye': 'eye-level camera angle', 'low': 'low angle looking up', 'high': 'high angle looking down', 'birds': "aerial bird's-eye view", 'worms': "ground-level worm's-eye view", 'dutch': 'dutch tilt angle', 'ots': 'over-the-shoulder view', 'profile': 'side profile view', 'back': 'view from behind'},
    'comp': {'center': 'centered symmetrical composition', 'thirds': 'rule of thirds composition', 'negative': 'generous negative space for copy', 'leading': 'strong leading lines', 'framed': 'subject framed by foreground elements', 'closeup': 'tight crop filling the frame', 'wide': 'expansive wide establishing composition'},
    'depth': {'shallow': 'shallow depth of field, soft blurred background', 'deep': 'deep depth of field, everything in sharp focus', 'tilt': 'tilt-shift miniature effect', 'motion': 'dynamic motion blur'},
    'palette': {'warm': 'warm color palette', 'cool': 'cool blue-toned color palette', 'pastel': 'soft pastel color palette', 'vivid': 'vivid saturated colors', 'muted': 'muted desaturated tones', 'mono': 'monochromatic color scheme', 'bw': 'black and white', 'teal_orange': 'teal and orange cinematic grade', 'earth': 'earthy natural tones', 'neon': 'neon color palette'},
    'mood': {'sensual': 'sensual seductive atmosphere', 'erotic': 'erotic and passionate atmosphere, heated romantic tension, deeply intimate',
             'intimate': 'intimate private boudoir mood, confidential and close, dimly lit',
             'flirty': 'flirtatious playful mood', 'calm': 'calm serene mood', 'dramatic': 'dramatic intense mood', 'joyful': 'joyful bright mood', 'mysterious': 'mysterious atmosphere', 'romantic': 'romantic dreamy mood', 'epic': 'epic grand atmosphere', 'melancholy': 'melancholic mood', 'dark': 'dark tense atmosphere', 'luxury': 'luxurious premium feel', 'minimal': 'clean minimal aesthetic'},
    'weather': {'sunny': 'clear sunny weather', 'cloudy': 'cloudy sky', 'rain': 'rainy weather, wet surfaces', 'snow': 'snowfall, snow-covered scene', 'fog': 'thick fog', 'storm': 'stormy sky, dramatic clouds', 'wind': 'windy, hair and fabric blowing', 'dust': 'dusty hazy air'},
    'expr': {'sultry': 'sultry seductive expression, half-lidded eyes',
             'aroused': 'aroused passionate expression, parted lips, heavy-lidded sultry eyes',
             'pleasure': 'expression of pure pleasure, eyes half-closed in bliss, slightly open mouth',
             'ecstasy': 'look of intense ecstasy, head tilted back, lips parted in passion',
             'biting_lip': 'gently biting lower lip, flirtatious teasing expression',
             'whispering': 'intimate whisper, soft parted lips close to ear',
             'flirty': 'flirtatious playful look with a teasing smile', 'pout': 'subtle pout', 'smile': 'warm friendly smile', 'laugh': 'laughing joyfully', 'soft_smile': 'subtle gentle smile', 'serious': 'serious composed expression', 'angry': 'angry furious expression', 'frown': 'furrowed brows, stern frown', 'sad': 'sad sorrowful expression', 'crying': 'crying, tears on the cheeks', 'surprised': 'surprised expression, wide eyes', 'scared': 'frightened fearful expression', 'thoughtful': 'thoughtful pensive expression', 'confident': 'confident self-assured expression', 'tired': 'tired weary expression', 'shy': 'shy bashful expression', 'determined': 'determined resolute expression', 'proud': 'proud dignified expression', 'disgusted': 'disgusted expression', 'neutral': 'neutral relaxed expression'},
    'view': {'front': 'full front view, the figure faces the camera straight on', 'three_q': 'three-quarter view, body turned about 45 degrees to the camera', 'side_l': 'strict side profile view, the figure faces left, seen exactly from the side', 'side_r': 'strict side profile view, the figure faces right, seen exactly from the side', 'back': 'seen from behind, back view, the figure faces away from the camera, face not visible', 'back_three_q': 'three-quarter back view, seen from behind and slightly to the side', 'over_shoulder': 'looking back over the shoulder toward the camera, body turned away'},
    'hair': {'blonde': 'bright blonde hair, clearly blonde, light golden yellow hair color', 'platinum': 'platinum blonde hair, very light almost white blonde', 'light_brown': 'light brown hair', 'brown': 'chestnut brown hair', 'black': 'jet black hair', 'red': 'natural red ginger hair', 'auburn': 'auburn reddish-brown hair', 'gray': 'gray hair', 'white': 'white hair', 'bald': 'bald head, no hair'},
    'gaze': {'camera': 'looking directly at the camera', 'away': 'gazing away into the distance', 'down': 'looking down', 'up': 'looking upward', 'side': 'glancing to the side', 'closed': 'eyes closed', 'sexy': 'sultry seductive smoldering gaze at the camera, half-lidded eyes, slightly parted lips', 'half_closed': 'half-closed heavy-lidded eyes, dreamy sleepy sensual gaze', 'intense': 'intense piercing gaze straight into the camera'},
    'pose': {
        'sex_missionary': 'heterosexual couple, 1boy and 1girl, passionate sexual intercourse in missionary position, man on top of woman, intimate face-to-face physical penetration, intertwined legs and bodies, raw passion, completely nude, detailed anatomy',
        'sex_doggystyle': 'heterosexual couple, 1boy and 1girl, sexual intercourse from behind in doggystyle position, man penetrating woman from behind, arched back, raw physical passion, completely nude, detailed anatomy',
        'sex_cowgirl': 'heterosexual couple, 1boy and 1girl, sexual intercourse with woman on top straddling man, cowgirl position, intimate physical penetration, passionate gaze, completely nude, detailed anatomy',
        'sex_standing': 'heterosexual couple, 1boy and 1girl, passionate sexual intercourse standing up against wall, lifted leg, intimate physical penetration, intense embrace, completely nude, detailed anatomy',
        'sex_side': 'heterosexual couple, 1boy and 1girl, intimate sexual intercourse lying in spooning side position, passionate penetration, entangled legs, completely nude, detailed anatomy',
        'oral_f': 'passionate intimate oral sex act, cunnilingus, man performing oral sex on woman, explicit close up encounter, completely nude, detailed anatomy',
        'oral_m': 'passionate intimate oral sex act, fellatio, woman performing oral sex on man, explicit close up encounter, completely nude, detailed anatomy',
        'sensual': 'elegant sensual pose',
        'nude_artistic': 'artistic nude pose, elegant body curves, aesthetic anatomical silhouette',
        'erotic_embrace': 'passionate erotic embrace, intimate physical closeness, lovers intertwined',
        'arched_back': 'gracefully arched back, sensual body curves, head tilted back',
        'kneeling': 'kneeling pose on soft cushions, seductive body posture',
        'intimate_touch': 'sensually touching own skin, caressing neck and collarbone',
        'on_bed': 'lying sensually in bed tangled in soft satin sheets',
        'lean_wall': 'leaning casually against a wall', 'hair_touch': 'running a hand through her hair', 'lying': 'reclining on a bed or sofa', 'standing': 'standing upright', 'sitting': 'sitting', 'walking': 'walking', 'running': 'running dynamically', 'arms_crossed': 'arms crossed', 'hands_pockets': 'hands in pockets', 'leaning': 'leaning casually against a wall', 'pointing': 'pointing with one hand', 'working': 'busy working, focused on a task', 'talking': 'talking, mid-gesture', 'dancing': 'dancing'
    },
    'age': {'child': 'a young child', 'teen': 'a teenager', 'young': 'a young adult in their twenties', 'adult': 'an adult in their thirties to forties', 'middle': 'a middle-aged person', 'elder': 'an elderly person with natural wrinkles'},
    'outfit': {'nude': 'completely nude, unclothed, bare skin, natural anatomy, fully naked',
               'topless': 'topless, bare chest, unclothed from the waist up',
               'bottomless': 'bottomless, unclothed from the waist down',
               'sheer_lingerie': 'wearing delicate see-through sheer lingerie, translucent lace',
               'sensual_lace': 'wearing luxurious black sensual lace lingerie, strappy details',
               'unbuttoned_shirt': 'wearing an unbuttoned oversized shirt, completely open in front, bare chest',
               'silk_robe_open': 'wearing an open silk robe, draped loosely, revealing skin',
               'wet_look': 'wearing wet semi-translucent clingy fabric, drenched',
               'evening_slit': 'long elegant evening gown with a high leg slit', 'silk_robe': 'luxurious silk robe worn closed', 'satin_dress': 'fitted satin dress', 'casual': 'casual everyday clothes', 'business': 'formal business attire', 'elegant': 'elegant evening wear', 'sport': 'sportswear', 'uniform': 'professional work uniform', 'traditional': 'traditional clothing', 'winter': 'warm winter coat and scarf', 'summer': 'light summer clothing', 'street': 'trendy streetwear', 'swim_bikini': 'wearing a bikini swimsuit, beach or pool setting', 'swim_one': 'wearing a one-piece swimsuit', 'swim_shorts': 'wearing swim shorts', 'underwear': 'wearing plain underwear'},
    'bgd': {'sharp': 'background in sharp crisp focus, every background detail clearly visible, deep focus f/11', 'slight': 'slightly soft background, gentle separation from the subject', 'blur': 'strongly blurred background, creamy bokeh, subject isolated', 'extreme': 'extremely blurred abstract background, only the subject in focus', 'detailed': 'rich detailed background full of sharp environmental detail', 'simple': 'clean simple uncluttered background', 'white': 'pure white seamless studio background', 'black': 'solid black background', 'gray': 'neutral gray seamless studio backdrop', 'color': 'solid single-color backdrop', 'gradient': 'smooth gradient backdrop'},
}

HUMAN_WORDS = ('woman', 'man ', 'men ', 'girl', 'boy', 'person', 'people', 'human', 'lady', 'guy', 'face', 'portrait', 'child',
               'kadın', 'erkek', 'adam', 'kız', 'insan', 'kişi', 'çocuk', 'portre', 'yüz')


def _has_human(text):
    low = ' ' + text.lower() + ' '
    return any(k in low for k in HUMAN_WORDS)


def apply_feedback(prompt_en, feedback_en):
    """'Düzelt' akışı: kullanıcının yazdığı hataları giderecek şekilde tarifi yeniden yazar."""
    try:
        sys_p = ("You revise prompts for an image generation model. Rewrite the prompt so that the listed problems are fixed in the next image. "
                 "Keep everything the user did not complain about. State the desired result positively (e.g. 'well-formed hands with five fingers' "
                 "instead of 'no broken hands'). Output ONLY the revised prompt.")
        out = llm_once(sys_p, 'Prompt: ' + prompt_en + '\nProblems to fix: ' + feedback_en, max_tokens=320, temperature=0.2)
        if out and len(out) > 15:
            return out
    except Exception as e:
        log('Düzeltme yeniden yazımı atlandı:', e)
    return prompt_en + ', corrections: ' + feedback_en


def clean_prompt_text(t):
    """Dil modellerinin eklediği biçimlendirmeyi atar: **Prompt:**, başlıklar, tırnaklar, madde işaretleri."""
    t = (t or '').strip()
    t = re.sub(r'^\s*(?:#+\s*)?\**\s*(?:english\s+)?(?:prompt|description|açıklama|tarif|istem)\s*\**\s*:\s*\**', '', t, flags=re.I)
    t = re.sub(r'\*\*|__|^#+\s*', '', t, flags=re.M)
    t = re.sub(r'^\s*[-•*]\s+', '', t, flags=re.M)
    return t.strip().strip('"“”\'').strip()


# Çeviri modeli görünüm sözcüklerini düşürebiliyor ya da yanlış çeviriyor (ör. “sarışın” → kumral/esmer çıkıyordu):
# Türkçe tarifte geçen temel görünüm sözcüklerinin İngilizcesi çeviride yoksa başa eklenir.
TR_LOOKS = (
    (r'sarışın|sarı saç', ('blonde', 'blond'), 'blonde hair, clearly blonde'),
    (r'kumral', ('light brown', 'brunette', 'brown hair'), 'light brown hair'),
    (r'kızıl saç|kızıl', ('red hair', 'redhead', 'ginger', 'red-hair'), 'red ginger hair'),
    (r'siyah saç', ('black hair', 'black-hair', 'dark hair'), 'black hair'),
    (r'kır saç|gri saç|ak saç', ('gray hair', 'grey hair', 'white hair', 'silver hair'), 'gray hair'),
    (r'\bkel\b', ('bald',), 'bald head'),
    (r'esmer', ('olive skin', 'tan', 'dark-skinned', 'dark skin', 'brunette', 'swarthy'), 'olive tan skin and dark hair'),
    (r'türk\b|türk ', ('turkish', 'turk'), 'Turkish'),
    (r'mavi göz', ('blue eye', 'blue-eye'), 'blue eyes'),
    (r'yeşil göz', ('green eye', 'green-eye'), 'green eyes'),
    (r'ela göz', ('hazel',), 'hazel eyes'),
    (r'sakallı', ('beard',), 'with a beard'),
    (r'bıyıklı', ('mustache', 'moustache'), 'with a mustache'),
    (r'gözlüklü', ('glasses', 'spectacles'), 'wearing glasses'),
    (r'başörtülü|türbanlı', ('headscarf', 'hijab', 'head scarf'), 'wearing a headscarf'),
    # --- Kişi sayısı ---
    (r'\biki (kişi|kadın|erkek|çocuk|insan|asker|genç)|ikisi\b', ('two ', ' 2 ', 'couple', 'pair', 'duo'), 'exactly two people'),
    (r'\büç (kişi|kadın|erkek|çocuk|insan|asker|genç)|üçlü', ('three ', ' 3 ', 'trio'), 'exactly three people'),
    (r'\bdört (kişi|kadın|erkek|çocuk|insan|asker|genç)', ('four ', ' 4 '), 'exactly four people'),
    (r'\bbeş (kişi|kadın|erkek|çocuk|insan|asker|genç)', ('five ', ' 5 '), 'exactly five people'),
    (r'kalabalık', ('crowd', 'crowded', 'many people'), 'a crowd of people'),
    # --- Yerler ---
    (r'istanbul', ('istanbul',), 'in Istanbul, Turkey'),
    (r'kadıköy', ('kadikoy', 'kadıköy'), 'in Kadıköy district'),
    (r'beyoğlu|istiklal', ('beyoglu', 'beyoğlu', 'istiklal'), 'on Istiklal Street, Beyoğlu'),
    (r'galata', ('galata',), 'near the Galata Tower'),
    (r'boğaz', ('bosphorus', 'bosporus'), 'by the Bosphorus'),
    (r'kapadokya', ('cappadocia',), 'in Cappadocia'),
    (r'ankara', ('ankara',), 'in Ankara'),
    (r'izmir|i̇zmir', ('izmir',), 'in Izmir'),
    (r'sahil|kumsal|plaj', ('beach', 'shore', 'coast', 'seaside'), 'on a beach'),
    (r'\bdeniz', ('sea', 'ocean', 'beach', 'marine'), 'by the sea'),
    (r'orman', ('forest', 'woods'), 'in a forest'),
    (r'\bdağ', ('mountain',), 'with mountains'),
    (r'çöl', ('desert',), 'in a desert'),
    (r'sokak', ('street', 'alley'), 'on a street'),
    (r'çarşı|pazar', ('bazaar', 'market'), 'in a bazaar market'),
    (r'\bcami', ('mosque',), 'with a mosque'),
    (r'köprü', ('bridge',), 'with a bridge'),
    (r'yatak odası', ('bedroom',), 'in a bedroom'),
    # --- Zaman / hava ---
    (r'gece', ('night', 'nighttime', 'evening'), 'at night'),
    (r'gün batımı|günbatımı', ('sunset',), 'at sunset'),
    (r'gün doğumu|şafak', ('sunrise', 'dawn'), 'at sunrise'),
    (r'yağmur', ('rain',), 'in the rain'),
    (r'\bkar\b|karlı|kar yağ', ('snow',), 'in the snow'),
    (r'sisli|\bsis\b', ('fog', 'mist'), 'in fog'),
    # --- Giyim ---
    (r'takım elbise|smokin', ('suit', 'tuxedo'), 'wearing a suit'),
    (r'\belbise', ('dress',), 'wearing a dress'),
    (r'\bceket', ('jacket', 'blazer'), 'wearing a jacket'),
    (r'palto|mont\b', ('coat',), 'wearing a coat'),
    (r'şapka', ('hat', 'cap'), 'wearing a hat'),
    (r'\bkot\b|kot pantolon', ('jeans', 'denim'), 'wearing jeans'),
    (r'üniforma', ('uniform',), 'wearing a uniform'),
    (r'kıyafet|giysi', ('cloth', 'wear', 'outfit', 'dress', 'garment'), 'in everyday clothes'),
    # --- Nesne / canlı ---
    (r'bisiklet', ('bicycle', 'bike'), 'with a bicycle'),
    (r'tramvay', ('tram', 'streetcar'), 'with a tram'),
    (r'vapur', ('ferry', 'steamboat', 'ship'), 'with a ferry'),
    (r'\baraba|otomobil', ('car', 'automobile'), 'with a car'),
    (r'\bkedi', ('cat',), 'with a cat'),
    (r'köpek', ('dog',), 'with a dog'),
    (r'\bat\b|atlı|binici', ('horse', 'rider'), 'with a horse'),
    (r'asker', ('soldier', 'troop'), 'soldiers'),
    (r'\bkan\b|kanlı|kanama', ('blood', 'bloody', 'bleed'), 'with blood'),
    (r'patlama', ('explosion', 'blast', 'explod'), 'with an explosion'),
    (r'\bateş|alev|yangın', ('fire', 'flame', 'burn'), 'with fire'),
    # --- Eylem ---
    (r'koş(uyor|an|ar)', ('run',), 'running'),
    (r'dans', ('danc',), 'dancing'),
    (r'ağla(yan|yor)', ('cry', 'crying', 'tear'), 'crying'),
    (r'gül(en|üyor|ümseyen)', ('smil', 'laugh'), 'smiling'),
    (r'yürü(yor|yen)', ('walk',), 'walking'),
    (r'öpüş|öpücük', ('kiss',), 'kissing'),
    (r'kucaklaş|sarıl', ('hug', 'embrac'), 'hugging'),
    (r'kavga|dövüş', ('fight', 'brawl', 'fist'), 'fighting'),
)


def hex_color_name(hx):
    """#rrggbb → modelin anlayacağı İngilizce renk adı (modeller renk kodu okumaz)."""
    import colorsys
    try:
        r, g, b = (int(hx[i:i + 2], 16) / 255.0 for i in (1, 3, 5))
    except Exception:
        return ''
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    h *= 360
    if s < 0.12:
        return 'jet black' if l < 0.15 else 'dark charcoal gray' if l < 0.35 else 'gray' if l < 0.62 else 'silver gray' if l < 0.85 else 'pure white'
    if l < 0.12:
        return 'black'
    if 15 <= h < 50 and l < 0.42:
        return ('dark brown' if l < 0.28 else 'chestnut brown') if s < 0.75 else 'copper brown'
    if 35 <= h < 62 and s < 0.88 and l >= 0.5:
        return 'pale platinum blonde' if l > 0.82 else 'golden blonde'
    names = ((15, 'red'), (40, 'orange'), (65, 'yellow'), (95, 'lime green'), (150, 'green'), (185, 'teal'), (215, 'sky blue'),
             (255, 'blue'), (285, 'purple'), (320, 'magenta'), (345, 'pink'), (361, 'red'))
    base = next(n for lim, n in names if h < lim)
    tone = 'pastel ' if l > 0.75 else 'dark ' if l < 0.3 else 'vivid ' if s > 0.75 else ''
    return tone + base


def enforce_looks(raw, en):
    low_tr, low_en = (raw or '').lower(), (en or '').lower()
    add = [fix for pat, have, fix in TR_LOOKS if re.search(pat, low_tr) and not any(h in low_en for h in have)]
    return (', '.join(add) + ', ' + en) if add and en else en


ADULT_GENRES = {
    'photo_real': 'ultra-realistic explicit adult photography, highly detailed photorealistic adult content, authentic human anatomy',
    'hentai_2d': 'explicit uncensored hentai illustration, anime aesthetic, high quality 2D art, vibrant colors, detailed lineart',
    'render_3d': '3D CGI adult render, high detail erotic 3D graphics, octane render',
    'retro_90s': 'vintage 1990s adult film still, nostalgic retro 35mm photograph, flash photography, 90s erotic cinema aesthetic',
    'art_boudoir': 'artistic erotic boudoir nude photography, fine art nude, aesthetic soft moody shadows',
    'cosplay': 'erotic cosplay adult photography, explicit detailed costume'
}
ADULT_PROD = {
    'amateur_phone': 'authentic amateur home video recording, smartphone camera photo, candid real-life lighting, mirror selfie, on-camera flash',
    'amateur_candid': 'candid amateur photography, authentic intimate snapshot, unstaged, natural unposed bedroom photo',
    'pov_male': 'POV shot from man perspective, first-person point of view, looking down at the encounter',
    'pov_female': 'POV shot from woman perspective, first-person point of view',
    'pro_studio': 'high production studio lighting, professional adult studio cinematography, clean rim lights',
    'cinematic': 'cinematic erotic lighting, shallow depth of field, 35mm film grain, moody shadows, sensual atmosphere',
    'vintage_vhs': 'vintage VHS tape screengrab, slight tape scanlines, warm nostalgic retro aesthetic'
}
ADULT_POSES = {
    'missionary': 'passionate missionary sex position, face to face, man on top penetrating woman, romantic eye contact, bodies touching',
    'doggystyle': 'doggystyle sex position, man penetrating woman from behind, woman on all fours with arched back, raw explicit physical intercourse',
    'cowgirl': 'cowgirl sex position, woman on top straddling man, woman riding man, intimate passionate penetration',
    'rev_cowgirl': 'reverse cowgirl sex position, woman on top facing away from man, arched back, explicit penetration',
    'standing': 'standing sex position, standing penetration against wall, man lifting woman leg',
    'spooning': 'spooning sex position, side by side lying on bed, man penetrating woman from behind, intertwined legs',
    'sixtynine': 'passionate 69 position on bed, mutual oral intercourse, heads between legs',
    'edge_bed': 'sex at edge of bed, woman lying on edge of mattress with legs spread, man standing and penetrating',
    'lap_straddle': 'sitting in chair or lap, woman straddling man, intimate deep embrace and penetration',
    'oral_f': 'cunnilingus, man performing oral sex on woman, intimate mouth contact',
    'oral_m': 'fellatio, woman performing blowjob oral sex on man, mouth contact',
    'deepthroat': 'deepthroat blowjob, intense oral sex act, looking up',
    'double_pen': 'double penetration threesome, two men and one woman, explicit intercourse',
    'foreplay': 'passionate romantic foreplay, kissing on lips, touching and caressing naked bodies in bed',
    'sensual_massage': 'sensual erotic body massage, oiled touching, caressing bare skin',
    'anal_sex': 'anal intercourse, explicit anal penetration, tight intimate physical contact'
}
ADULT_SKIN = {
    'natural_matte': 'natural dry matte skin texture, subtle skin pores, non-greasy, completely free of shiny oil or excess sweat, realistic skin',
    'authentic_real': 'authentic unretouched skin, natural goosebumps, subtle freckles and skin folds, realistic human body texture',
    'subtle_glow': 'subtle erotic sheen, lightly moisturized glowing skin',
    'sweaty_passion': 'sweaty skin from passionate exertion, light glistening perspiration, flushed cheeks, hot passionate bodies',
    'wet_shower': 'wet skin covered in water droplets, fresh out of the shower, glistening wet hair'
}
ADULT_CAST = {
    'hetero_pair': 'heterosexual couple, 1boy and 1girl, male and female lovers',
    'lesbian_pair': 'lesbian couple, 2girls, two women lovers',
    'solo_f': '1girl solo, solitary naked woman',
    'solo_m': '1boy solo, solitary naked man',
    'threesome_ffm': 'threesome FFM, 1boy and 2girls, one man with two women',
    'threesome_mmf': 'threesome MMF, 2boys and 1girl, two men with one woman',
    'group': 'orgy group sex, multiple adults'
}
ADULT_AGE = {
    'young_adult': 'young adult, 20 years old, youthful slender physique',
    'adult_25_35': 'attractive 28-year-old adult, toned mature body',
    'milf_mature': 'mature woman, 40-year-old MILF, curvaceous mature feminine body',
    'elder': 'mature elder, 50 years old, silver hair',
    'age_gap_my': 'age gap, older mature distinguished man and young adult woman',
    'age_gap_ym': 'age gap, mature older woman MILF and younger fit man'
}
ADULT_GAZE = {
    'camera_eye': 'direct eye contact with camera, looking straight into lens, engaging seductive look',
    'closed_ecstasy': 'eyes closed in ecstasy, mouth slightly parted, facial expression of pure pleasure',
    'looking_partner': 'looking passionately into partner eyes, romantic loving facial expression',
    'naughty_smile': 'playful seductive smirk, naughty teasing facial expression'
}
ADULT_BODY = {
    'natural_fit': 'natural balanced proportions, healthy realistic body, natural curves',
    'athletic': 'toned athletic physique, fit sculpted body, subtle muscle definition',
    'curvy': 'voluptuous curvy feminine figure, full hips, natural soft curves',
    'petite': 'petite slender figure, delicate proportions',
    'muscular_m': 'muscular athletic man with fit woman, defined physique'
}
ADULT_SETTING = {
    'bedroom_dim': 'intimate dimly lit bedroom, warm bedside lamp glow, rumpled bed sheets',
    'luxury_hotel': 'upscale luxury hotel suite, king-size bed, large mirror, warm ambient lighting',
    'candle_warm': 'warm flickering candlelight, romantic shadows, intimate dark room',
    'window_daylight': 'soft natural daylight streaming through bedroom window curtains, airy authentic mood',
    'neon_club': 'moody VIP lounge or nightclub atmosphere, subtle neon pink and blue rim lighting',
    'shower_bath': 'steamy glass shower or luxury bathroom, water mist, wet tiles',
    'outdoor_secluded': 'secluded private terrace or beach at dusk, warm sunset light',
    'motel_retro': 'retro 1990s motel room, patterned bedspread, nostalgic tungsten lamp light'
}


def enforce_intercourse_anchors(raw, en, pose, adult_data=None):
    """Kullanıcı cinsel birleşim / yetişkin içerik istediğinde diffusion modellerinin
    yalnızca sarılma/öpüşme üretmesini veya uzuvları birbirine karıştırmasını engellemek için
    modelin doğrudan tanıdığı fiziksel birleşim ve pozisyon etiketlerini enjekte eder."""
    combo = (raw + ' ' + en + ' ' + (pose or '')).lower()
    is_intercourse = bool(adult_data) or bool(re.search(
        r'\b(?:cinsel birleşim|cinsel ilişki|seks sahnesi|seks yapan|sevişme|sevişen çift|birliktelik|penetrasyon|'
        r'sexual intercourse|having sex|sex scene|penetration|intercourse scene|making love|fucking|intertwined lovers)\b',
        combo
    ))
    if not is_intercourse and not (pose or '').startswith('sex_') and not (pose or '').startswith('oral_'):
        return '', ''

    anchors = []
    if adult_data and isinstance(adult_data, dict):
        genre = adult_data.get('genre', 'photo_real')
        prod = adult_data.get('prod', 'auto')
        pose_sel = adult_data.get('pose', 'auto')
        skin = adult_data.get('skin', 'natural_matte')
        cast = adult_data.get('cast', 'hetero_pair')
        age = adult_data.get('age', 'adult_25_35')
        body_type = adult_data.get('body', 'auto')
        setting = adult_data.get('setting', 'auto')
        gaze = adult_data.get('gaze', 'camera_eye')

        if ADULT_GENRES.get(genre):
            anchors.append(ADULT_GENRES[genre])
        if ADULT_CAST.get(cast):
            anchors.append(ADULT_CAST[cast])
        if ADULT_AGE.get(age):
            anchors.append(ADULT_AGE[age])
        if ADULT_BODY.get(body_type):
            anchors.append(ADULT_BODY[body_type])
        if ADULT_POSES.get(pose_sel):
            anchors.append(ADULT_POSES[pose_sel])
        elif 'doggystyle' in combo or 'arkadan' in combo:
            anchors.append(ADULT_POSES['doggystyle'])
        elif 'cowgirl' in combo or 'kadın üstte' in combo:
            anchors.append(ADULT_POSES['cowgirl'])
        elif 'misyoner' in combo or 'yüz yüze' in combo:
            anchors.append(ADULT_POSES['missionary'])
        else:
            anchors.append('explicit physical penetration, passionate sexual intercourse, intertwined bodies')

        if ADULT_SETTING.get(setting):
            anchors.append(ADULT_SETTING[setting])
        if ADULT_PROD.get(prod):
            anchors.append(ADULT_PROD[prod])
        if ADULT_SKIN.get(skin):
            anchors.append(ADULT_SKIN[skin])
        if ADULT_GAZE.get(gaze):
            anchors.append(ADULT_GAZE[gaze])

        if genre == 'hentai_2d':
            extra_neg = 'realistic photograph, 3d render, cgi, photorealistic, extra limbs, extra arms, extra legs, bad anatomy, deformed hands, mutated fingers, ugly, blurry, text, watermark'
        else:
            extra_neg = (
                'drawing, painting, illustration, anime, cartoon, 3d render, cgi, sketch, extra limbs, extra legs, extra arms, '
                'merged bodies, duplicate bodies, deformed hands, bad hands, mutated fingers, extra fingers, ugly face, distorted features, '
                'plastic skin, doll skin, artificial gloss, excessive shine, blurry, lowres, watermark, text'
            )
            if skin == 'natural_matte':
                extra_neg += ', sweat, sweaty skin, oily skin, greasy skin, shiny skin, wet skin, plastic skin, glossy highlights'
            if cast == 'hetero_pair':
                extra_neg += ', two men, 2 men, multiple men, extra man, 3 people, threesome, extra person'
        return ', '.join(anchors), extra_neg

    # Standart metin üzerinden cinsel birleşim
    if 'doggystyle' in combo or 'arkadan' in combo or pose == 'sex_doggystyle':
        anchors.append('heterosexual couple, 1boy and 1girl, explicit sexual intercourse, doggystyle position, man penetrating woman from behind, arched back, raw passion, full physical penetration')
    elif 'cowgirl' in combo or 'kadın üstte' in combo or pose == 'sex_cowgirl':
        anchors.append('heterosexual couple, 1boy and 1girl, explicit sexual intercourse, cowgirl position, woman on top straddling man, intimate physical penetration, lovers intertwined')
    elif 'misyoner' in combo or 'yüz yüze' in combo or 'missionary' in combo or pose == 'sex_missionary':
        anchors.append('heterosexual couple, 1boy and 1girl, explicit sexual intercourse, passionate missionary position, man on top of woman, intimate face-to-face physical penetration, intertwined legs and bodies')
    elif 'ayakta' in combo or 'standing' in combo or pose == 'sex_standing':
        anchors.append('heterosexual couple, 1boy and 1girl, explicit sexual intercourse, standing sex position against wall, lifted leg, intimate physical penetration, intense embrace')
    elif 'yan yana' in combo or 'kaşık' in combo or 'spoon' in combo or pose == 'sex_side':
        anchors.append('heterosexual couple, 1boy and 1girl, intimate sexual intercourse lying in spooning side position, passionate penetration, entangled legs')
    elif 'oral' in combo or (pose or '').startswith('oral_'):
        if 'erkek' in combo or pose == 'oral_m':
            anchors.append('heterosexual couple, passionate intimate fellatio oral sex act, woman performing oral on man, explicit close up encounter')
        else:
            anchors.append('heterosexual couple, passionate intimate cunnilingus oral sex act, man performing oral on woman, explicit close up encounter')
    else:
        anchors.append('heterosexual couple, 1boy and 1girl, passionate sexual intercourse, intimate physical penetration, bodies intertwined in bed, full contact, raw erotic passion')

    anchors.append('completely nude, uncensored authentic human anatomy, soft matte dry skin texture, subtle skin pores, realistic flesh tones, detailed beautiful faces, natural hands, photorealistic, 8k')
    extra_prompt = ', '.join(anchors)
    extra_neg = (
        'extra limbs, extra legs, extra arms, merged bodies, duplicate bodies, mutated anatomy, deformed hands, bad hands, '
        'extra fingers, two men, 2 men, multiple men, extra man, 3 people, threesome, extra person, clothes, dressed, '
        'sweat, sweaty skin, oily skin, shiny skin, wet skin, plastic skin, glossy, drawing, illustration, anime, cartoon, 3d render'
    )
    return extra_prompt, extra_neg


ARTISTIC_STYLES = {'oil_classic', 'oil_impasto', 'oil_baroque', 'oil_impress', 'oil_knife', 'oil_realist', 'pencil', 'comic', 'watercolor', 'anime', 'cartoon', 'illustration', 'flat'}


def build_restyle_prompt(job):
    """Z-Image img2img ile tarz dönüştürme tarifi: görseli okuyamaz, bu yüzden tarz + kullanıcının sahne tarifi yazılır."""
    raw = clean_prompt_text(job.get('prompt') or '')
    en = translate_prompt_for_flux(raw) if raw else ''
    keep = re.compile(r'\b(preserve|keep the same|exactly|unchanged|convert this photo|turn this photo|same identity)\b', re.I)
    scene = ' '.join(x.strip() for x in re.split(r'(?<=[.;])\s+', en) if x.strip() and not keep.search(x))
    style = STYLE_PRESETS.get(job.get('style') or '', '')
    parts = [style, scene, 'visible brush strokes and painterly texture everywhere, hand-painted, not a photograph']
    return ', '.join(p for p in parts if p)


def build_image_prompt(job, mode, n_refs):
    raw = clean_prompt_text(job.get('prompt') or '')
    en = translate_prompt_for_flux(raw) if raw else ''
    feedback = (job.get('feedback') or '').strip()
    if feedback and en:
        en = apply_feedback(en, translate_prompt_for_flux(feedback))
    pose = str(job.get('pose') or '')
    adult_data = job.get('adult') if isinstance(job.get('adult'), dict) else ({} if mode == 'adult' else None)
    extra_sex, extra_neg = enforce_intercourse_anchors(raw, en, pose, adult_data=adult_data)
    parts = []
    if extra_sex:
        parts.append(extra_sex)
        cur_neg = str(job.get('negative_prompt') or '')
        job['negative_prompt'] = (cur_neg + ', ' + extra_neg) if cur_neg else extra_neg
    if mode == 'likeness':
        parts.append('Keep the exact same person from image 1: identical face, facial structure, eye shape and color, nose, lips, '
                     'jawline, skin tone, hairline, age and distinctive features; the result must be instantly recognizable as the same individual')
        if n_refs > 1:
            parts.append('use image 2' + (' and image 3' if n_refs > 2 else '') + ' as additional references for the same person or for outfit and style')
        parts.append(en or 'a professional studio portrait of this person')
    elif mode == 'montage':
        refs = ', '.join('image %d' % (i + 1) for i in range(n_refs))
        parts.append('Seamless photomontage combining elements from %s into one coherent scene with consistent perspective, '
                     'matched lighting direction, color temperature, shadows and grain; preserve the identity and details of every person and object' % refs)
        if en:
            parts.append(en)
    elif mode == 'edit' and (job.get('style') or '') in ARTISTIC_STYLES and STYLE_PRESETS.get(job.get('style') or ''):
        # Tarz dönüştürme: çelişkili “aynen koru” cümleleri atılır; model “yeniden boya” komutunu doğrudan alır (2.14.58).
        keep = re.compile(r'\b(preserve|keep the same|exactly|unchanged|convert this photo|turn this photo|same identity)\b', re.I)
        scene = ' '.join(x.strip() for x in re.split(r'(?<=[.;])\s+', en or '') if x.strip() and not keep.search(x))
        parts.append('Transform image 1 into %s. Thick visible brush strokes and painterly texture across the whole picture, '
                     'every surface looks hand-painted, not a photograph. Same subject and composition' % STYLE_PRESETS[job['style']])
        if scene:
            parts.append(scene)
    elif mode == 'edit':
        parts.append(en or 'improve this image')
        if (job.get('style') or '') in ARTISTIC_STYLES:
            # Tarz dönüştürme (yağlıboya, karakalem…): “her şeyi aynen koru” cümlesi dönüşümü bastırıyordu; yalnız kimlik/kompozisyon korunur.
            parts.append('render the entire image in this artistic medium while keeping the same identity, faces, pose, composition and framing; the surface, brushwork or linework must visibly change')
        else:
            parts.append('keep everything else in image 1 unchanged: same identity, composition, framing and details')
    else:
        parts.append(en or 'a beautiful scene')
    style = job.get('style') or 'free'
    if STYLE_PRESETS.get(style) and not (mode == 'edit' and style in ARTISTIC_STYLES):
        parts.append(STYLE_PRESETS[style])
    era = job.get('era') or 'modern'
    if era in ERA_PROMPTS:
        parts.append(ERA_PROMPTS[era])
    outfit = job.get('outfit') or ''
    for key, table in PHOTO_DIRECTION.items():
        val = job.get(key)
        if isinstance(val, str) and val in table:
            parts.append(table[val])
    pp = str(job.get('people') or '')
    if pp == 'crowd':
        parts.append('a large crowd of many people')
    elif pp.isdigit() and 0 < int(pp) <= 99:
        parts.append('exactly %s %s in the frame, no more and no fewer' % (pp, 'person' if pp == '1' else 'people'))
    if job.get('hair') == 'custom' and re.match(r'^#[0-9a-fA-F]{6}$', str(job.get('hair_hex') or '')):
        cn = hex_color_name(job['hair_hex'])
        if cn:
            parts.append('%s hair, the hair color is clearly %s' % (cn, cn))
    if mode in ('t2i', 'likeness') and (_has_human(raw + ' ' + en) or mode == 'likeness') and style in ('photo', 'portrait', 'cinematic', 'free'):
        # “well-formed hands with five fingers” kısa tariflerde modeli ellere odaklıyordu (yalnız el çekimi çıkıyordu): kaldırıldı.
        parts.append('anatomically correct, natural proportions, natural skin texture')
    extra = (job.get('detail') or '').strip()
    if extra and mode == 'edit' and style in ARTISTIC_STYLES:
        extra = ''  # istemcinin “aynen koru” artıkları; tarz sunucuda STYLE_PRESETS ile yazılır
    if extra:
        parts.append(translate_prompt_for_flux(extra))
    # Figür yönü arkadan/yandan seçildiyse: yüze çeken ifadeler (bakış, ifade, keskin gözler, kameraya bakma) çıkarılır, yön en başa ve sona yazılır.
    view = job.get('view') or ''
    if view in ('back', 'back_three_q', 'side_l', 'side_r', 'over_shoulder'):
        drop = {PHOTO_DIRECTION.get('gaze', {}).get(job.get('gaze') or ''), PHOTO_DIRECTION.get('expr', {}).get(job.get('expr') or '')} - {None}
        face = re.compile(r',?\s*(?:sharp eyes|looking (?:directly )?(?:at|into) the camera|eye contact|direct gaze|piercing gaze[^,]*|natural skin texture|facing the camera|smiling at the camera)', re.I)
        parts = [face.sub('', x).strip(' ,') for x in parts if x not in drop]
        parts = [x for x in parts if x]
        if view == 'back':
            lead = 'a person photographed entirely from behind: we see the back of the head, hair and back of the body, the person faces away from the camera, NO face visible'
        elif view == 'back_three_q':
            lead = 'a person photographed from behind and slightly to the side, mostly the back of the head and body, face barely visible'
        elif view == 'over_shoulder':
            lead = 'a person with their back to the camera glancing back over the shoulder'
        else:
            lead = 'a person photographed in strict side profile, the body and head turned sideways, not facing the camera'
        parts.insert(0, lead)
        parts.append(PHOTO_DIRECTION['view'][view])
    # Arka plan netliği: "net" seçildiyse stil / objektif hazır metinlerindeki bulanıklık ifadeleri çıkarılır (yoksa onlar baskın gelir)
    # ve netlik isteği tarifin hemen arkasına, başa yakın yazılır; "bulanık" seçildiyse tersi yapılır.
    bgd, depth = job.get('bgd') or '', job.get('depth') or ''
    if bgd in ('sharp', 'detailed') or depth == 'deep':
        cut = re.compile(r',?\s*(?:shallow depth of field|creamy(?: smooth)? bokeh|soft blurred background|compressed background|subject isolated|soft focus|dreamy|diffuse softness|subtle red halation|with halation|soft falloff|gentle separation[^,]*|nocturnal glow)', re.I)
        parts = [cut.sub('', x).strip(' ,') for x in parts]
        parts = [x for x in parts if x and x != PHOTO_DIRECTION['bgd']['sharp']]
        parts = [re.sub(r'\s*f/1\.\d( portrait)?', '', x) for x in parts]   # geniş diyafram = bulanık arka plan
        # Portre hazır metni modeli portre objektifi görünümüne (yumuşak arka plan) çeker: netlik istenince çevre portresine çevrilir.
        parts = [x.replace('professional editorial portrait, flattering soft key light', 'environmental documentary photograph, even natural light')
                  .replace('close-up portrait framing', 'medium-wide framing showing the surroundings') for x in parts]
        # Model tarifin başına en çok uyar: netlik isteği en başa yazılır, sonra tekrar edilir.
        if not job.get('shot'):
            # Özne büyük (yakın plan) olunca model arka planı kendiliğinden bulanıklaştırıyor: netlik istenince geniş, ortamlı kadraja zorla.
            parts.insert(1, 'wide full-length shot, the subject occupies only about a third of the frame height, the whole street and environment fully visible')
        parts.insert(0, 'Deep-focus photograph taken with a small aperture f/16 and hyperfocal focusing: the person, the people behind and the farthest buildings '
                        'are all equally tack sharp, like a detailed travel postcard photo')
        parts.insert(2, 'the background is crisp, clear and richly detailed, every distant figure and architectural detail is in sharp focus, deep depth of field'
                        + ('' if job.get('lens') else ', 28mm wide-angle lens'))
        parts.append('everything in focus, sharp detailed background')
    elif bgd in ('blur', 'extreme') or depth == 'shallow':
        parts = [x.replace('deep depth of field, everything in sharp focus', '').strip(' ,') for x in parts]
    return ', '.join(p for p in parts if p)


def image_job_fail(bridge, job_id, msg):
    log('Görsel üretim hatası:', msg)
    bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': ('Görsel üretilemedi: ' + str(msg))[:300]})


# ---------------------------------------------------------------------------
# Higgsfield (hesap): AI PC'de kurulu `higgsfield` komut satırı aracı kullanıcının kendi Higgsfield üyeliğiyle çalışır
# (API anahtarı yok; üretim hesabın kredisinden düşer). Parametreler modele göre değişir: önce `model get` ile okunur,
# yalnız modelin kabul ettiği parametreler gönderilir.
# ---------------------------------------------------------------------------
HF_BIN = os.path.expanduser('~/.local/bin/higgsfield')
HF_PARAMS = {}


def hf_env():
    env = dict(os.environ)
    env['PATH'] = os.path.expanduser('~/.local/bin') + ':/usr/local/bin:/opt/homebrew/bin:' + env.get('PATH', '/usr/bin:/bin')
    return env


def hf_params(model):
    if model not in HF_PARAMS:
        r = subprocess.run([HF_BIN, 'model', 'get', model, '--json'], capture_output=True, text=True, timeout=60, env=hf_env())
        if r.returncode != 0:
            raise RuntimeError('Higgsfield modeli okunamadı: ' + (r.stderr or r.stdout or '')[-200:])
        d = json.loads(r.stdout)
        d = d[0] if isinstance(d, list) else d
        HF_PARAMS[model] = {p['name']: p for p in d.get('params', []) if isinstance(p, dict) and p.get('name')}
    return HF_PARAMS[model]


def _hf_pick(allowed, wanted_order):
    for w in wanted_order:
        if w in allowed:
            return w
    return None


def _hf_aspect(allowed, w, h):
    def ratio(s):
        try:
            a, b = s.split(':')
            return float(a) / float(b)
        except Exception:
            return None
    target = float(w) / float(h or 1)
    best = None
    for a in allowed:
        r = ratio(a)
        if r and (best is None or abs(r - target) < abs(ratio(best) - target)):
            best = a
    return best


def run_hf_job(bridge, job, kind):
    job_id = job['id']
    model = re.sub(r'[^a-z0-9_]', '', str(job.get('hf_model') or ''))[:40]
    fail = lambda msg: bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': str(msg)[:300]})
    tmp = []
    started = time.monotonic()
    try:
        if not os.path.isfile(HF_BIN):
            return fail('Higgsfield aracı AI PC’de kurulu değil.')
        if not model:
            return fail('Higgsfield modeli seçilmedi.')
        P = hf_params(model)
        enum = lambda n: [str(x) for x in (P.get(n, {}).get('enum') or [])]
        quality = job.get('quality') or 'high'
        args = [HF_BIN, 'generate', 'create', model]
        raw_prompt = (job.get('prompt') or '').strip()
        prompt = cloud_prompt(job, kind)   # 2.14.71: çeviri + stil / çekim ayarları (yerel motorlardaki gibi)
        hf_mode = job.get('mode') or ''
        if kind == 'image' and (job.get('images') or []) and hf_mode in ('likeness', 'edit'):
            # Referanslı modlar: kimlik korunmalı (yerel motorda bu yönerge build_image_prompt'tan gelir).
            lead = ('Use the person in the reference image: keep exactly the same face, identity, age, skin tone and distinctive features; '
                    'the result must be instantly recognizable as the same individual and look like a real unretouched photograph. '
                    if hf_mode == 'likeness' else 'Edit the reference image as described and keep everything else unchanged. ')
            prompt = lead + prompt
        if prompt:
            args += ['--prompt', prompt]

        def save_uri(uri):
            data, ext = _decode_data_uri(uri or '', ('image/',))
            if not data:
                return None
            p = _tmp_path(ext); tmp.append(p)
            with open(p, 'wb') as f:
                f.write(data)
            return p

        if kind == 'image':
            w, h = int(job.get('width') or 1024), int(job.get('height') or 1024)
            refs = [save_uri(u) for u in (job.get('images') or [])[:8]]
            refs = [r for r in refs if r]
            if refs and 'image_references' not in P:
                return fail('Bu Higgsfield modeli referans görsel kabul etmiyor; başka bir model seçin.')
            for r in refs:
                args += ['--image-references', r]
            if 'resolution' in P:
                v = _hf_pick(enum('resolution'), ['1k', '768sq'] if quality == 'draft' else ['2k', '1.5k', '1k'])
                if v:
                    args += ['--resolution', v]
        else:
            w, h = {'16:9': (16, 9), '9:16': (9, 16), '1:1': (1, 1), '4:5': (4, 5)}.get(job.get('aspect') or '16:9', (16, 9))
            start, end = save_uri(job.get('image')), save_uri(job.get('end_image'))
            if start:
                if 'start_image' in P:
                    args += ['--start-image', start]
                elif 'image_references' in P:
                    args += ['--image-references', start]
                else:
                    return fail('Bu Higgsfield modeli başlangıç görseli kabul etmiyor.')
                if 'image-to-video' in enum('mode'):
                    args += ['--mode', 'image-to-video']
            if end and 'end_image' in P:
                args += ['--end-image', end]
            if 'duration' in P:
                want = max(3, min(15, int(job.get('duration_sec') or 5)))
                opts = [int(x) for x in enum('duration') if str(x).isdigit()]
                args += ['--duration', str(min(opts, key=lambda x: abs(x - want)) if opts else want)]
            if 'resolution' in P:
                v = _hf_pick(enum('resolution'), ['720p', '480p'] if quality == 'draft' else ['1080p', '720p', '2K'])
                if v:
                    args += ['--resolution', v]
            sound = job.get('sound') is not False
            if 'sound' in P:
                args += ['--sound', 'on' if sound else 'off']
            elif 'generate_audio' in P:
                args += ['--generate_audio', 'true' if sound else 'false']
        if 'aspect_ratio' in P:
            a = _hf_aspect([x for x in enum('aspect_ratio') if ':' in x], w, h)
            if a:
                args += ['--aspect_ratio', a]
        args += ['--wait', '--wait-timeout', '30m', '--wait-interval', '5s', '--json']
        log('Higgsfield:', job_id[:8], kind, model, ' '.join(a for a in args[4:] if not a.startswith('/'))[:200].replace(prompt, '…'))
        p = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=hf_env())
        while True:
            try:
                out, err = p.communicate(timeout=6)
                break
            except subprocess.TimeoutExpired:
                if time.monotonic() - started > 32 * 60:
                    p.kill(); p.communicate()
                    return fail('Higgsfield zaman aşımına uğradı (30 dk).')
                if keepalive(bridge, job_id):
                    p.kill(); p.communicate()
                    log('Higgsfield işi durduruldu:', job_id[:8])
                    return
        if p.returncode != 0:
            return fail('Higgsfield: ' + ((err or out or '').strip()[-240:] or 'üretim başarısız'))
        try:
            jobs = json.loads(out[out.index('['):] if '[' in out and not out.lstrip().startswith('[') else out)
        except Exception:
            return fail('Higgsfield yanıtı okunamadı: ' + (out or '')[-200:])
        jobs = jobs if isinstance(jobs, list) else [jobs]
        done = [j for j in jobs if isinstance(j, dict) and j.get('result_url')]
        if not done:
            st = (jobs[0].get('status') if jobs and isinstance(jobs[0], dict) else '') or 'sonuç yok'
            return fail('Higgsfield üretimi tamamlanmadı (%s).' % st)
        label = 'Higgsfield · ' + str(done[0].get('display_name') or model)
        elapsed = round(time.monotonic() - started, 1)
        os.makedirs(DEFAULT_WORK_DIR, exist_ok=True)
        outs = []
        for j in done[:4]:
            url = j['result_url']
            ext = (url.split('?')[0].rsplit('.', 1)[-1] or '').lower()
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=300) as resp:
                data = resp.read()
            if kind == 'image':
                ext = ext if ext in ('png', 'jpg', 'jpeg', 'webp') else 'png'
                dest = os.path.join(DEFAULT_WORK_DIR, _stamp('Higgsfield', ext))
                with open(dest, 'wb') as f:
                    f.write(data)
                pr = (j.get('params') or {})
                meta = {'prompt': raw_prompt, 'prompt_en': prompt, 'mode': job.get('mode') or 't2i', 'engine': 'hfcli', 'engine_label': label, 'quality': quality,
                        'width': pr.get('width'), 'height': pr.get('height'), 'seed': None, 'refs': len(job.get('images') or []),
                        'time': time.strftime('%d.%m.%Y %H:%M')}
                with open(dest + '.meta.json', 'w', encoding='utf-8') as mf:
                    json.dump(meta, mf, ensure_ascii=False)
                mime = 'image/png' if ext == 'png' else 'image/webp' if ext == 'webp' else 'image/jpeg'
                outs.append({'type': 'image', 'image': 'data:%s;base64,' % mime + base64.b64encode(data).decode('ascii'), 'filename': os.path.basename(dest),
                             'meta': meta, 'path': dest, 'workspace_path': dest, 'sec': elapsed, 'upscaled': False, 'is_img2img': bool(job.get('images'))})
            else:
                dest = os.path.join(DEFAULT_WORK_DIR, _stamp('Higgsfield', 'mp4'))
                with open(dest, 'wb') as f:
                    f.write(data)
                meta = {'engine': 'hfcli', 'engine_label': label, 'quality': quality, 'aspect': job.get('aspect'), 'duration': job.get('duration_sec'),
                        'prompt': raw_prompt, 'prompt_en': prompt, 'time': time.strftime('%d.%m.%Y %H:%M')}
                with open(dest + '.meta.json', 'w', encoding='utf-8') as mf:
                    json.dump(meta, mf, ensure_ascii=False)
                outs.append({'type': 'video', 'video': 'data:video/mp4;base64,' + base64.b64encode(data).decode('ascii'), 'filename': os.path.basename(dest),
                             'path': dest, 'sec': elapsed, 'camera': '', 'meta': meta, 'notes': []})
        res = dict(outs[0])
        if kind == 'image' and len(outs) > 1:
            res['extra'] = outs[1:]
        send_result(bridge, job_id, json.dumps(res))
        log('Higgsfield hazır:', outs[0]['filename'], f'({elapsed}s)')
    except Exception as e:
        log('Higgsfield hatası:', e)
        try:
            fail('Higgsfield: ' + str(e))
        except Exception:
            pass
    finally:
        for t in tmp:
            try:
                os.unlink(t)
            except Exception:
                pass


# ---------------------------------------------------------------------------
# Bulut hesap motorları (Higgsfield CLI, TopView MCP) — ortak yardımcılar (2.14.71)
#  • Bu işler AI PC'nin tek ağır iş sırasını TUTMAZ: ayrı iş parçacığında koşar, yerel üretim sürerken de çalışır.
#  • Tarif: yalnız Google ile çevrilir (yerel çevirmen çağrılmaz → süren yerel üretimin belleğine dokunulmaz);
#    çekim ayarları olağan fotoğraf seçenekleriyle sınırlıdır (aşağıdaki izin listeleri).
# ---------------------------------------------------------------------------
CLOUD_ENGINES = ('hfcli', 'tvmcp')
CLOUD_THREADS = []
CLOUD_TR = {}
CLOUD_PHOTO = {
    'shot': None, 'lens': None, 'lighting': None, 'qual': None, 'film': None, 'angle': None, 'comp': None, 'depth': None,
    'palette': None, 'weather': None, 'view': None, 'hair': None, 'age': None, 'bgd': None,
    'mood': {'calm', 'dramatic', 'joyful', 'mysterious', 'romantic', 'epic', 'melancholy', 'dark', 'luxury', 'minimal'},
    'expr': {'smile', 'laugh', 'soft_smile', 'serious', 'angry', 'frown', 'sad', 'crying', 'surprised', 'scared', 'thoughtful', 'confident',
             'tired', 'shy', 'determined', 'proud', 'disgusted', 'neutral'},
    'gaze': {'camera', 'away', 'down', 'up', 'side', 'closed', 'intense'},
    'pose': {'lean_wall', 'hair_touch', 'lying', 'standing', 'sitting', 'walking', 'running', 'arms_crossed', 'hands_pockets', 'leaning',
             'pointing', 'working', 'talking', 'dancing'},
    'outfit': {'casual', 'business', 'elegant', 'sport', 'uniform', 'traditional', 'winter', 'summer', 'street', 'satin_dress', 'silk_robe'},
}
CLOUD_STYLES = {'photo', 'product', 'poster', 'portrait', 'cinematic', 'illustration', 'flat', 'render3d', 'anime', 'cartoon', 'watercolor',
                'war_epic', 'war_gritty', 'war_archival', 'war_night', 'oil_classic', 'oil_impasto', 'oil_baroque', 'oil_impress', 'oil_knife',
                'oil_realist', 'pencil', 'comic', 'tjfilm', 'grainscape', 'arr26_retro', 'revival90s', 'flux_film', 'poster_graphic',
                'poster_vintage', 'poster_bauhaus'}


def cloud_translate(text):
    """Türkçe tarifi İngilizceye çevirir (yalnız Google; olmazsa olduğu gibi döner — bulut modelleri Türkçeyi de anlar)."""
    text = clean_prompt_text(text or '').strip()
    if not text or _looks_english(text):
        return text
    if text in CLOUD_TR:
        return CLOUD_TR[text]
    try:
        url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=' + urllib.parse.quote(text)
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=5) as r:
            res = json.loads(r.read().decode('utf-8'))
        out = ''.join(part[0] for part in res[0]).strip()
        if out:
            if len(CLOUD_TR) > 200:
                CLOUD_TR.clear()
            CLOUD_TR[text] = out
            return out
    except Exception as e:
        log('Bulut tarifi çevrilemedi (olduğu gibi gönderiliyor):', e)
    return text


def cloud_prompt(job, kind='image'):
    """Bulut motoru için tarif: çeviri + seçilen stil / dönem / çekim ayarları (İngilizce ekler)."""
    parts = [cloud_translate(job.get('prompt') or '')]
    style = job.get('style') or ''
    if style in CLOUD_STYLES and STYLE_PRESETS.get(style):
        parts.append(STYLE_PRESETS[style])
    if job.get('era') in ERA_PROMPTS and job.get('era') != 'modern':
        parts.append(ERA_PROMPTS[job['era']])
    if kind == 'image':
        for key, allowed in CLOUD_PHOTO.items():
            val = job.get(key)
            table = PHOTO_DIRECTION.get(key) or {}
            if isinstance(val, str) and val in table and (allowed is None or val in allowed):
                parts.append(table[val])
        pp = str(job.get('people') or '')
        if pp == 'crowd':
            parts.append('a large crowd of many people')
        elif pp.isdigit() and 0 < int(pp) <= 99:
            parts.append('exactly %s %s in the frame' % (pp, 'person' if pp == '1' else 'people'))
        if job.get('hair') == 'custom' and re.match(r'^#[0-9a-fA-F]{6}$', str(job.get('hair_hex') or '')):
            cn = hex_color_name(job['hair_hex'])
            if cn:
                parts.append('%s hair' % cn)
    else:
        cam = CAMERA_PROMPTS.get(job.get('camera_pose') or '') if isinstance(CAMERA_PROMPTS, dict) else None
        if isinstance(cam, str) and cam:
            parts.append(cam)
    seen, out = set(), []
    for p in parts:
        p = (p or '').strip().strip(',')
        if p and p not in seen:
            seen.add(p); out.append(p)
    return ', '.join(out)[:3500]


def cloud_busy():
    CLOUD_THREADS[:] = [t for t in CLOUD_THREADS if t.is_alive()]
    return len(CLOUD_THREADS)


def start_cloud_job(bridge, job, models):
    """Bulut hesabı işini kendi iş parçacığında başlatır (en çok 3 eş zamanlı; fazlası en eskisinin bitmesini bekler)."""
    if cloud_busy() >= 3:
        CLOUD_THREADS[0].join(timeout=1800)
        cloud_busy()
    t = threading.Thread(target=run_heavy_job, args=(bridge, job, models), daemon=True)
    CLOUD_THREADS.append(t)
    t.start()


# Model listeleri (siteye caps ile gider): Higgsfield `model list`, TopView `topview_get_generation_config`.
CLOUD_MODELS = {'t': 0.0, 'hf': '', 'tv': '', 'tvcfg': {}, 'busy': False}
_HF_SKIP = re.compile(r'upscale|remover|background|outpaint|depth|fps|multiplier|intone|topaz|sprite|angles|vector|edit|auto|genjutsu|replace|sam_|recast|lipsync|dub', re.I)


def _caps_names(prefix, pairs, limit):
    out = []
    for k, label in pairs:
        k = re.sub(r'[^A-Za-z0-9 ._-]', '', str(k))[:48]
        label = re.sub(r'[^A-Za-z0-9 ._()+-]', '', str(label or k))[:40]
        if k:
            out.append('%s~%s~%s' % (prefix, k, label))
    s = ''
    for item in out:
        if len(s) + len(item) + 1 > limit:
            break
        s += ('|' if s else '') + item
    return s


def _hf_list(kind):
    r = subprocess.run([HF_BIN, 'model', 'list', '--' + kind, '--json'], capture_output=True, text=True, timeout=60, env=hf_env())
    rows = []
    try:
        d = json.loads(r.stdout)
        d = d if isinstance(d, list) else (d.get('models') or d.get('data') or [])
        rows = [(x.get('job_type'), x.get('display_name') or x.get('name')) for x in d if isinstance(x, dict) and x.get('job_type')]
    except Exception:
        for line in (r.stdout or '').splitlines()[1:]:   # düz tablo: JOB TYPE  NAME  TYPE
            m = re.match(r'^(\S+)\s{2,}(.+?)\s{2,}(image|video)\s*$', line)
            if m:
                rows.append((m.group(1), m.group(2)))
    return [(k, n) for k, n in rows if k and not _HF_SKIP.search(k + ' ' + (n or ''))]


def tv_ready():
    return os.path.isfile(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'topview_mcp.py')) and \
        os.path.isfile(os.path.expanduser('~/Library/Application Support/StudioDrive-AI/topview-mcp.json'))


def tv_payload(r):
    if isinstance(r, dict) and isinstance(r.get('structuredContent'), dict):
        return r['structuredContent']
    for c in (r or {}).get('content') or []:
        if c.get('type') == 'text':
            try:
                return json.loads(c['text'])
            except Exception:
                return {'message': c['text']}
    return {}


def tv_call(m, tool, req):
    try:
        r = m.call('tools/call', {'name': tool, 'arguments': {'req': req}})
    except SystemExit as e:   # topview_mcp hataları SystemExit ile bildirir
        raise RuntimeError(str(e)[:240])
    j = tv_payload(r)
    if (r or {}).get('isError') or (isinstance(j, dict) and str(j.get('code', '200')) not in ('200', '0')):
        raise RuntimeError(str((j or {}).get('message') or (j or {}).get('error') or 'TopView isteği reddedildi')[:240])
    return j.get('result', j) if isinstance(j, dict) else j


def tv_session():
    import topview_mcp
    try:
        return topview_mcp.Mcp()
    except SystemExit as e:
        raise RuntimeError(str(e)[:240])


BALANCES = {'t': 0.0, 'busy': False, 'hf': None, 'tv': None}


def _find_number(obj, keys=('credit', 'balance', 'remain')):
    """İç içe yanıtta adı kredi/bakiye çağrıştıran ilk sayısal değeri bulur (TopView / Higgsfield yanıt biçimleri sabit değil)."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if any(x in str(k).lower() for x in keys) and isinstance(v, (int, float)) and not isinstance(v, bool):
                return float(v)
        for v in obj.values():
            r = _find_number(v, keys)
            if r is not None:
                return r
    elif isinstance(obj, list):
        for v in obj:
            r = _find_number(v, keys)
            if r is not None:
                return r
    return None


def refresh_balances(force=False):
    """Hesap motorlarının kalan kredisi (30 dk'da bir ve her hesap işi bitince): sitedeki Kullanım kutusunda gösterilir."""
    if BALANCES['busy'] or (not force and time.time() - BALANCES['t'] < 1800):
        return
    BALANCES['busy'] = True

    def work():
        try:
            if os.path.isfile(HF_BIN):
                try:
                    out = subprocess.run([HF_BIN, 'account', 'status'], capture_output=True, text=True, timeout=40, env=hf_env()).stdout or ''
                    m = re.search(r'([0-9][0-9.,]*)\s*credits?', out)
                    if m:
                        BALANCES['hf'] = float(m.group(1).replace(',', ''))
                except Exception as e:
                    log('Higgsfield bakiyesi okunamadı:', str(e)[:120])
            if tv_ready():
                try:
                    v = _find_number(tv_call(tv_session(), 'topview_get_credit', {}))
                    if v is not None:
                        BALANCES['tv'] = v
                except Exception as e:
                    log('TopView bakiyesi okunamadı:', str(e)[:120])
            BALANCES['t'] = time.time()
        finally:
            BALANCES['busy'] = False
            _MC['t'] = 0
    threading.Thread(target=work, daemon=True).start()


def balance_summary():
    return '|'.join('%s=%s' % (k, ('%.2f' % BALANCES[k]).rstrip('0').rstrip('.')) for k in ('hf', 'tv') if BALANCES[k] is not None)


def refresh_cloud_models():
    """Arka planda (açılışta ve 6 saatte bir): hesap motorlarının güncel model listelerini okur."""
    if CLOUD_MODELS['busy'] or time.time() - CLOUD_MODELS['t'] < 6 * 3600:
        return
    CLOUD_MODELS['busy'] = True

    def work():
        try:
            if os.path.isfile(HF_BIN):
                try:
                    CLOUD_MODELS['hf'] = '|'.join(x for x in (_caps_names('i', _hf_list('image'), 1400), _caps_names('v', _hf_list('video'), 1400)) if x)
                except Exception as e:
                    log('Higgsfield model listesi okunamadı:', e)
            if tv_ready():
                try:
                    m = tv_session(); cfg = {}
                    for typ, tt in (('image', 'text_to_image'), ('image', 'image_edit'), ('video', 'text_to_video'), ('video', 'image_to_video')):
                        cfg[tt] = tv_call(m, 'topview_get_generation_config', {'type': typ, 'taskType': tt})
                    CLOUD_MODELS['tvcfg'] = cfg
                    pick = lambda tt: [(x.get('submitModel'), x.get('displayName')) for x in (cfg.get(tt) or {}).get('models') or [] if x.get('submitModel')]
                    vids = pick('text_to_video'); seen = {k for k, _ in vids}
                    vids += [x for x in pick('image_to_video') if x[0] not in seen]
                    CLOUD_MODELS['tv'] = '|'.join(x for x in (_caps_names('i', pick('text_to_image'), 1500), _caps_names('v', vids, 2200)) if x)
                except Exception as e:
                    log('TopView model listesi okunamadı:', e)
            CLOUD_MODELS['t'] = time.time()
        finally:
            CLOUD_MODELS['busy'] = False
            _MC['t'] = 0   # yetenek raporu bir sonraki yoklamada yenilensin
    threading.Thread(target=work, daemon=True).start()


def _tv_opt(model_cfg, key, want, numeric=False):
    """Modelin kabul ettiği seçeneklerden isteneni (ya da en yakınını) seçer; seçenek yoksa varsayılanı döndürür."""
    opts = (model_cfg.get('submitParameterOptions') or {}).get(key) or []
    dflt = (model_cfg.get('defaultSubmitParameters') or {}).get(key)
    if not opts:
        return dflt
    if numeric:
        nums = [o for o in opts if isinstance(o, (int, float))]
        return min(nums, key=lambda x: abs(x - want)) if nums else dflt
    for w in (want if isinstance(want, (list, tuple)) else [want]):
        for o in opts:
            if str(o).lower() == str(w).lower():
                return o
    return dflt if dflt is not None else opts[0]


def _tv_aspect(opts, w, h, dflt):
    best, target = None, float(w) / float(h or 1)
    for a in opts or []:
        try:
            x, y = str(a).split(':'); r = float(x) / float(y)
        except Exception:
            continue
        if best is None or abs(r - target) < abs(best[1] - target):
            best = (a, r)
    return best[0] if best else dflt


def tv_upload(m, path):
    ext = (path.rsplit('.', 1)[-1] or 'png').lower()
    ext = 'jpg' if ext == 'jpeg' else ext
    cred = tv_call(m, 'ta_upload_credential', {'format': ext})
    url, fid = cred.get('uploadUrl'), cred.get('fileId')
    if not url or not fid:
        raise RuntimeError('TopView yükleme adresi alınamadı')
    with open(path, 'rb') as f:
        data = f.read()
    mime = {'png': 'image/png', 'jpg': 'image/jpeg', 'webp': 'image/webp', 'mp4': 'video/mp4'}.get(ext, 'application/octet-stream')
    last = None
    for headers in ({'Content-Type': mime}, {'Content-Type': ''}):   # imzalı adres içerik türünü kapsıyorsa ilk deneme, kapsamıyorsa ikincisi geçer
        try:
            req = urllib.request.Request(url, data=data, method='PUT', headers=headers)
            with urllib.request.urlopen(req, timeout=300) as r:
                if 200 <= r.status < 300:
                    last = None
                    break
        except Exception as e:
            last = e
    if last is not None:
        raise RuntimeError('TopView dosya yüklemesi başarısız: %s' % str(last)[:120])
    chk = tv_call(m, 'ta_upload_check_file', {'fileId': fid})
    ok = chk if isinstance(chk, bool) else (chk or {}).get('result', chk) if isinstance(chk, dict) else chk
    if ok is False:
        raise RuntimeError('TopView yüklenen dosyayı doğrulamadı')
    return fid


def run_tv_job(bridge, job, kind):
    """TopView (hesap, MCP): model ayarlarını oku → (referansları yükle) → gönder → bitene kadar sorgula → sonucu StudioAI'e indir."""
    job_id = job['id']
    fail = lambda msg: bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': str(msg)[:300]})
    tmp = []
    started = time.monotonic()
    try:
        if not tv_ready():
            return fail('TopView bağlantısı AI PC’de kurulu değil (StudioDrive-TopView-Baglan).')
        quality = job.get('quality') or 'high'
        raw_prompt = (job.get('prompt') or '').strip()
        prompt = cloud_prompt(job, kind)

        def save_uri(uri):
            data, ext = _decode_data_uri(uri or '', ('image/',))
            if not data:
                return None
            p = _tmp_path(ext); tmp.append(p)
            with open(p, 'wb') as f:
                f.write(data)
            return p

        keepalive(bridge, job_id)
        m = tv_session()
        if kind == 'image':
            refs = [p for p in (save_uri(u) for u in (job.get('images') or [])[:4]) if p]
            task = 'image_edit' if refs else 'text_to_image'
        else:
            start, end = save_uri(job.get('image')), save_uri(job.get('end_image'))
            task = 'image_to_video' if start else 'text_to_video'
        cfg = (CLOUD_MODELS.get('tvcfg') or {}).get(task) or tv_call(m, 'topview_get_generation_config', {'type': kind, 'taskType': task})
        models_cfg = cfg.get('models') or []
        want = str(job.get('tv_model') or '').strip() or ((cfg.get('modelSelectionPolicy') or {}).get('preferredSubmitModel') or '')
        mc = next((x for x in models_cfg if x.get('submitModel') == want), None)
        if not mc:
            return fail('Seçilen TopView modeli bu iş türünü desteklemiyor (%s). Başka bir model seçin.' % (want or '—'))
        need = set(mc.get('requiredSubmitFields') or [])
        opts = mc.get('submitParameterOptions') or {}
        dfl = mc.get('defaultSubmitParameters') or {}
        req = {'taskType': task, 'model': mc['submitModel']}
        if prompt:
            req['prompt'] = prompt[: int(mc.get('maxPromptLength') or 3500)]
        if kind == 'image':
            w, h = int(job.get('width') or 1024), int(job.get('height') or 1024)
            if 'aspectRatio' in need or opts.get('aspectRatio'):
                req['aspectRatio'] = _tv_aspect(opts.get('aspectRatio'), w, h, dfl.get('aspectRatio') or '1:1')
            if 'resolution' in need or opts.get('resolution'):
                req['resolution'] = _tv_opt(mc, 'resolution', ['1K', '512p'] if quality in ('draft', 'preview') else ['2K', '1K'])
            if opts.get('quality'):
                req['quality'] = _tv_opt(mc, 'quality', 'medium' if quality in ('draft', 'preview') else 'high')
            req['generateCount'] = max(1, min(4, int(job.get('count') or 1)))
            if refs:
                req['inputImageFileIds'] = []
                for p in refs[: int(mc.get('maxInputImageCount') or 4)]:
                    req['inputImageFileIds'].append(tv_upload(m, p)); keepalive(bridge, job_id)
        else:
            if 'aspectRatio' in need or opts.get('aspectRatio'):
                aw, ah = {'16:9': (16, 9), '9:16': (9, 16), '1:1': (1, 1), '4:5': (4, 5)}.get(job.get('aspect') or '16:9', (16, 9))
                req['aspectRatio'] = _tv_aspect(opts.get('aspectRatio'), aw, ah, dfl.get('aspectRatio') or '16:9')
            if 'resolution' in need or opts.get('resolution'):
                req['resolution'] = _tv_opt(mc, 'resolution', 720 if quality == 'draft' else 1080, numeric=True)
            if 'duration' in need or opts.get('duration'):
                req['duration'] = _tv_opt(mc, 'duration', max(1, min(30, int(job.get('duration_sec') or 5))), numeric=True)
            if start:
                req['firstFrameFileId'] = tv_upload(m, start); keepalive(bridge, job_id)
                if end and (mc.get('capabilities') or {}).get('supportsStartEndFrame'):
                    req['endFrameFileId'] = tv_upload(m, end)
        missing = [k for k in need if k not in req and k not in ('taskType', 'model')]
        if missing:
            return fail('TopView modeli için eksik alan: ' + ', '.join(missing))
        label = 'TopView · ' + str(mc.get('displayName') or mc['submitModel'])
        log('TopView:', job_id[:8], kind, task, mc['submitModel'], {k: v for k, v in req.items() if k not in ('prompt', 'inputImageFileIds', 'firstFrameFileId', 'endFrameFileId')})
        sub = tv_call(m, 'topview_generate_image' if kind == 'image' else 'topview_generate_video', req)
        task_id = (sub or {}).get('taskId')
        if not task_id:
            return fail('TopView görevi başlatılamadı: ' + str((sub or {}).get('errorMsg') or '')[:160])
        res, limit = None, (20 if kind == 'image' else 45) * 60
        while True:
            time.sleep(5)
            if keepalive(bridge, job_id):
                log('TopView işi durduruldu (TopView tarafındaki görev sürebilir):', job_id[:8])
                return
            if time.monotonic() - started > limit:
                return fail('TopView zaman aşımına uğradı.')
            try:
                q = tv_call(m, 'topview_query_task', {'taskType': task, 'taskId': task_id})
            except Exception as e:
                log('TopView sorgusu başarısız (yeniden denenecek):', e)
                try:
                    m = tv_session()
                except Exception:
                    pass
                continue
            st = str((q or {}).get('status') or '').lower()
            if st in ('success', 'succeeded', 'completed', 'done'):
                res = q
                break
            if st in ('failed', 'fail', 'error', 'cancelled', 'canceled'):
                return fail('TopView üretimi başarısız: ' + str((q or {}).get('errorMsg') or (q or {}).get('message') or st)[:200])
        files = []
        for key in ('images', 'videos', 'results', 'outputs', 'data'):
            for it in (res.get(key) or []) if isinstance(res.get(key), list) else []:
                u = it.get('filePath') or it.get('url') or it.get('videoUrl') or it.get('imageUrl') if isinstance(it, dict) else None
                if u:
                    files.append((u, it))
        if not files:
            for key in ('filePath', 'videoUrl', 'url'):
                if isinstance(res.get(key), str) and res[key].startswith('http'):
                    files.append((res[key], {}))
        if not files:
            return fail('TopView sonucu okunamadı (dosya adresi yok).')
        elapsed = round(time.monotonic() - started, 1)
        cost = res.get('costCredit')
        os.makedirs(DEFAULT_WORK_DIR, exist_ok=True)
        outs = []
        for url, it in files[:4]:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=600) as resp:
                data = resp.read()
                ctype = (resp.headers.get('Content-Type') or '').lower()
            if kind == 'image':
                ext = 'jpg' if 'jpeg' in ctype or data[:3] == b'\xff\xd8\xff' else 'webp' if 'webp' in ctype or data[8:12] == b'WEBP' else 'png'
                dest = os.path.join(DEFAULT_WORK_DIR, _stamp('TopView', ext))
                with open(dest, 'wb') as f:
                    f.write(data)
                meta = {'prompt': raw_prompt, 'prompt_en': prompt, 'mode': job.get('mode') or 't2i', 'engine': 'tvmcp', 'engine_label': label, 'quality': quality,
                        'width': it.get('width'), 'height': it.get('height'), 'seed': None, 'refs': len(job.get('images') or []), 'credits': cost,
                        'time': time.strftime('%d.%m.%Y %H:%M')}
                with open(dest + '.meta.json', 'w', encoding='utf-8') as mf:
                    json.dump(meta, mf, ensure_ascii=False)
                mime = 'image/png' if ext == 'png' else 'image/webp' if ext == 'webp' else 'image/jpeg'
                outs.append({'type': 'image', 'image': 'data:%s;base64,' % mime + base64.b64encode(data).decode('ascii'), 'filename': os.path.basename(dest),
                             'meta': meta, 'path': dest, 'workspace_path': dest, 'sec': elapsed, 'upscaled': False, 'is_img2img': bool(job.get('images'))})
            else:
                dest = os.path.join(DEFAULT_WORK_DIR, _stamp('TopView', 'mp4'))
                with open(dest, 'wb') as f:
                    f.write(data)
                meta = {'engine': 'tvmcp', 'engine_label': label, 'quality': quality, 'aspect': job.get('aspect'), 'duration': req.get('duration'),
                        'prompt': raw_prompt, 'prompt_en': prompt, 'credits': cost, 'time': time.strftime('%d.%m.%Y %H:%M')}
                with open(dest + '.meta.json', 'w', encoding='utf-8') as mf:
                    json.dump(meta, mf, ensure_ascii=False)
                outs.append({'type': 'video', 'video': 'data:video/mp4;base64,' + base64.b64encode(data).decode('ascii'), 'filename': os.path.basename(dest),
                             'path': dest, 'sec': elapsed, 'camera': '', 'meta': meta, 'notes': []})
        out = dict(outs[0])
        if kind == 'image' and len(outs) > 1:
            out['extra'] = outs[1:]
        send_result(bridge, job_id, json.dumps(out))
        log('TopView hazır:', outs[0]['filename'], f'({elapsed}s, {cost} kredi)')
    except Exception as e:
        log('TopView hatası:', e)
        try:
            fail('TopView: ' + str(e))
        except Exception:
            pass
    finally:
        for t in tmp:
            try:
                os.unlink(t)
            except Exception:
                pass


def run_image_job(bridge, job):
    job_id = job['id']
    if job.get('engine') == 'hfcli':
        return run_hf_job(bridge, job, 'image')
    if job.get('engine') == 'tvmcp':
        return run_tv_job(bridge, job, 'image')
    mode = job.get('mode') or ('edit' if job.get('image') else 't2i')
    if mode == 'rmbg':
        return run_rmbg_job(bridge, job)
    if mode not in ('t2i', 'likeness', 'montage', 'edit', 'upscale'):
        mode = 't2i'
    quality = job.get('quality') or 'high'
    if quality not in ('draft', 'high', 'ultra'):
        quality = 'high'
    if mode == 'edit' and (job.get('style') or '') in ARTISTIC_STYLES and quality == 'draft':
        quality = 'high'  # 4 adımlık taslak kaynak görseli neredeyse aynen kopyalıyor; tarz dönüşümü en az 8 adım ister
    w, h = snap(job.get('width') or 1024), snap(job.get('height') or 1024)
    seed = int(job.get('seed') or int(time.time() % 10000000))
    images = [i for i in (job.get('images') or []) if isinstance(i, str) and i][:4]
    if not images and job.get('image'):
        images = [job['image']]
    try:
        target = max(1280, min(4096, int(job.get('target') or 4096)))
    except Exception:
        target = 4096
    try:
        batch = max(1, min(4, int(job.get('count') or 1)))
    except Exception:
        batch = 1
    if mode != 't2i' or images:
        batch = 1  # toplu üretim yalnız metinden görselde (Z-Image) — diğer motorlar tek tek çalışır
    log('Görsel isteği:', job_id[:8], mode, quality, f"{w}x{h}", f"refs={len(images)}", f"adet={batch}", (job.get('prompt') or '')[:60])
    try:
        caps = comfy_caps(force=True)
        if not caps['online']:
            return image_job_fail(bridge, job_id, 'ComfyUI çalışmıyor (127.0.0.1:8188). AI PC üzerinde ComfyUI\'yi başlatın.')
        refs = []
        for data in images:
            name = save_ref_image_for_comfy(data)
            if not name:
                return image_job_fail(bridge, job_id, 'Referans görsel kaydedilemedi.')
            refs.append(name)
        if mode in ('likeness', 'edit', 'upscale') and not refs:
            return image_job_fail(bridge, job_id, 'Bu mod için en az bir referans görsel gerekli.')
        if mode == 'montage' and len(refs) < 2:
            return image_job_fail(bridge, job_id, 'Fotomontaj için en az iki görsel gerekli.')

        engine_id, label = 'upscale', '4x-UltraSharp'
        if mode == 'upscale':
            try:
                from PIL import Image
                with Image.open(os.path.join(COMFY_INPUT, refs[0])) as im:
                    rw, rh = im.size
            except Exception:
                rw, rh = _image_size_cli(os.path.join(COMFY_INPUT, refs[0])) or (w, h)
            want = job.get('engine') or 'auto'
            if want in ('auto', 'seedvr2') and seedvr2_spec(caps):
                engine_id, label = 'seedvr2', 'SeedVR2'
                graph, (fw, fh) = build_seedvr2_graph(refs[0], rw, rh, caps, seed, target=target)
            else:
                if want == 'seedvr2':
                    return image_job_fail(bridge, job_id, 'SeedVR2 kurulu değil. AI PC’de install-ai-models.sh çalıştırın.')
                graph, (fw, fh) = build_upscale_graph(refs[0], rw, rh, caps, target=target)
            prompt_used = ''
        else:
            engines = image_engines(caps)
            restyle = None
            if mode == 'edit' and refs and (job.get('style') or '') in ARTISTIC_STYLES and (job.get('engine') or 'auto') in ('auto', 'qwenedit') and 'zimage' in engines:
                # Tarz dönüştürme (yağlıboya, karakalem…): Qwen Edit + Lightning kaynağı neredeyse aynen koruyordu. Z-Image img2img
                # (yağlıboya için LoRA'lı) kompozisyonu gizli katmandan korur, yüzeyi baştan boyar.
                restyle = 'zl_oil' if (job.get('style') or '').startswith('oil_') and 'zl_oil' in engines else 'zimage'
                job['denoise'] = job.get('denoise') or 0.62
            engine_id = restyle or choose_image_engine(engines, job.get('engine') or 'auto', mode, job=job)
            if not engine_id:
                need = 'Qwen Image Edit 2511' if mode in ('likeness', 'montage', 'edit') else 'Z-Image Turbo'
                return image_job_fail(bridge, job_id, f'{need} modeli kurulu değil. AI PC’de kurulum betiğini çalıştırın (install-ai-models.sh).')
            spec = engines[engine_id]
            label = spec['label']
            if spec['kind'] not in ('zimage', 'sdxl'):
                batch = 1
            prompt_used = build_restyle_prompt(job) if restyle else build_image_prompt(job, mode, len(refs))
            log('Motor:', label, '| prompt:', prompt_used[:120])
            if spec['kind'] == 'qwenedit':
                graph, (fw, fh) = build_qwenedit_graph(spec, prompt_used, w, h, seed, quality, caps, refs=refs)
            elif spec['kind'] == 'sdxl':
                graph, (fw, fh) = build_sdxl_graph(spec, prompt_used, w, h, seed, quality, caps, batch=batch, negative=str(job.get('negative_prompt') or ''), face_detail=bool(job.get('face_detail')))
            elif spec['kind'] == 'flux':
                graph, (fw, fh) = build_flux_graph(spec, prompt_used, w, h, seed, quality, caps, lora=spec.get('lora'), negative=str(job.get('negative_prompt') or ''), face_detail=bool(job.get('face_detail')))
            elif spec['kind'] == 'zimage':
                if spec.get('trigger') and spec['trigger'].lower() not in prompt_used.lower():
                    prompt_used = spec['trigger'] + ', ' + prompt_used
                denoise = max(0.2, min(1.0, float(job.get('denoise') or 0.6))) if refs else 1.0
                graph, (fw, fh) = build_zimage_graph(spec, prompt_used, w, h, seed, quality, caps, ref=(refs[0] if refs else None), denoise=denoise, batch=batch)
            else:
                graph, (fw, fh) = build_klein_graph(spec, prompt_used, w, h, seed, quality, caps, refs=refs)

        started = time.monotonic()
        try:
            pid = comfy_submit(graph, caps)
            res = comfy_wait(bridge, job_id, pid, 30 * 60, all_images=True)
        except RuntimeError as se:
            # SeedVR2 düğümü sürüm farkı ya da bellek yüzünden hata verirse 4x-UltraSharp ile yeniden dener.
            if engine_id != 'seedvr2' or not upscaler_name(caps):
                raise
            log('SeedVR2 hatası, 4x-UltraSharp ile deneniyor:', str(se)[:200])
            engine_id, label = 'upscale', '4x-UltraSharp (SeedVR2 yerine)'
            graph, (fw, fh) = build_upscale_graph(refs[0], rw, rh, caps, target=target)
            pid = comfy_submit(graph, caps)
            res = comfy_wait(bridge, job_id, pid, 30 * 60, all_images=True)
        if res is None:
            return
        elapsed = round(time.monotonic() - started, 1)
        outs = []
        is_adult_only = (mode == 'adult' or bool(job.get('adult_only')))
        for i, (fn, sub) in enumerate(res[:4]):
            img_bytes = comfy_fetch(fn, sub)
            orig_full = os.path.join(COMFY_OUTPUT, sub, fn)
            if is_adult_only and not fn.startswith('Adult_'):
                new_fn = 'Adult_' + fn
                new_full = os.path.join(COMFY_OUTPUT, sub, new_fn)
                try:
                    if os.path.isfile(orig_full):
                        os.replace(orig_full, new_full)
                        full_path = new_full
                    else:
                        full_path = orig_full
                except Exception:
                    full_path = orig_full
                fn = new_fn
            else:
                full_path = orig_full
            workspace_dest = copy_to_workspace(fn, img_bytes, full_path)
            meta = {
                'prompt': job.get('prompt') or '', 'prompt_en': prompt_used, 'mode': mode, 'engine': engine_id, 'engine_label': label,
                'quality': quality, 'style': job.get('style') or 'free', 'era': job.get('era') or 'modern',
                'width': fw, 'height': fh, 'seed': seed, 'refs': len(refs), 'time': time.strftime('%d.%m.%Y %H:%M'),
            }
            if is_adult_only:
                meta['adult_only'] = True
            # Çekim ayarları da kaydedilir: galeriden “ayarları stüdyoya yükle” aynı seçimleri geri getirir.
            for pk in ('shot', 'lens', 'lighting', 'film', 'angle', 'comp', 'depth', 'palette', 'mood', 'weather', 'expr', 'view', 'hair', 'gaze', 'pose', 'age', 'outfit', 'bgd', 'qual', 'people', 'hair_hex', 'style_ui', 'user_detail'):
                if job.get(pk):
                    meta[pk] = job[pk]
            if not job.get('user_detail') and job.get('detail') and not job.get('style_ui'):
                meta['detail'] = job['detail']
            if len(res) > 1:
                meta['batch'] = f'{i + 1}/{len(res)}'
            for mp in (full_path + '.meta.json', workspace_dest + '.meta.json'):
                try:
                    with open(mp, 'w', encoding='utf-8') as mf:
                        json.dump(meta, mf, ensure_ascii=False)
                except Exception:
                    pass
            outs.append({'type': 'image', 'image': 'data:image/png;base64,' + base64.b64encode(img_bytes).decode('ascii'),
                         'filename': fn, 'meta': meta, 'path': full_path, 'workspace_path': workspace_dest,
                         'sec': round(elapsed / len(res), 1), 'upscaled': quality == 'ultra' or mode == 'upscale', 'is_img2img': bool(refs)})
        res_obj = dict(outs[0])
        if len(outs) > 1:
            res_obj['extra'] = outs[1:]
            res_obj['batch_sec'] = elapsed
        fn = outs[0]['filename']
        send_result(bridge, job_id, json.dumps(res_obj))
        log('Görsel hazır:', fn, f'({elapsed}s, {label}, {len(outs)} adet)')
    except Exception as e:
        image_job_fail(bridge, job_id, e)


def _decode_data_uri(uri, allowed):
    m = re.match(r'^data:([a-z0-9.+/-]+);base64,', uri or '')
    if not m or not any(m.group(1).startswith(a) for a in allowed):
        return None, None
    ext = {'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/mp4': 'm4a',
           'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/webm': 'webm', 'audio/flac': 'flac', 'video/mp4': 'mp4',
           'video/quicktime': 'mov', 'video/webm': 'webm', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp'}.get(m.group(1), 'bin')
    return base64.b64decode(uri[m.end():]), ext


def _tmp_path(ext):
    d = os.path.join(TOOLS_DIR, 'tmp')
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, uuid.uuid4().hex + '.' + ext)


def _stamp(prefix, ext):
    return f"{prefix}-{time.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:4]}.{ext}"


def _wait_tool(bridge, job_id, py, payload, timeout):
    """Aracı ayrı iş parçacığında çalıştırır; bu sırada web işini canlı tutar, iptal edilirse sonucu yok sayar."""
    box = {}
    def runner():
        try:
            box['r'] = run_tool(py, payload, timeout)
        except Exception as e:
            box['e'] = e
    t = threading.Thread(target=runner, daemon=True)
    t.start()
    while t.is_alive():
        t.join(2)
        if keepalive(bridge, job_id):
            log('Araç işi kullanıcı tarafından durduruldu:', job_id[:8])
            return None
    if 'e' in box:
        raise box['e']
    return box.get('r')


def run_rmbg_job(bridge, job):
    job_id = job['id']
    src_uri = (job.get('images') or [job.get('image') or ''])[0]
    try:
        data, ext = _decode_data_uri(src_uri, ('image/',))
        if not data:
            return image_job_fail(bridge, job_id, 'Arka planı silinecek görsel eklenmedi.')
        src = _tmp_path(ext)
        with open(src, 'wb') as f:
            f.write(data)
        os.makedirs(DEFAULT_WORK_DIR, exist_ok=True)
        dest = os.path.join(DEFAULT_WORK_DIR, _stamp('ArkaPlansiz', 'png'))
        comfy_free(3)
        r = _wait_tool(bridge, job_id, TOOLS_PY, {'tool': 'rmbg', 'src': src, 'dest': dest}, 600)
        try:
            os.unlink(src)
        except Exception:
            pass
        if r is None:
            return
        with open(dest, 'rb') as f:
            png = f.read()
        meta = {'mode': 'rmbg', 'engine': 'birefnet', 'engine_label': 'BiRefNet (arka plan silme)', 'width': r.get('width'),
                'height': r.get('height'), 'prompt': '', 'time': time.strftime('%d.%m.%Y %H:%M')}
        with open(dest + '.meta.json', 'w', encoding='utf-8') as mf:
            json.dump(meta, mf, ensure_ascii=False)
        send_result(bridge, job_id, json.dumps({'type': 'image', 'image': 'data:image/png;base64,' + base64.b64encode(png).decode('ascii'),
                                               'filename': os.path.basename(dest), 'meta': meta, 'path': dest, 'sec': r.get('sec')}))
        log('Arka plan silindi:', os.path.basename(dest), f"({r.get('sec')}s)")
    except Exception as e:
        image_job_fail(bridge, job_id, e)


MUSIC_STYLES = {
    'cinematic': 'cinematic orchestral score, strings, brass, epic, emotional',
    'ambient': 'ambient, atmospheric pads, calm, spacious, slow',
    'corporate': 'uplifting corporate, light guitar, piano, claps, positive',
    'electronic': 'electronic, synth, driving beat, modern, energetic',
    'lofi': 'lo-fi hip hop, mellow, vinyl crackle, soft drums, warm keys',
    'rock': 'rock, electric guitar, bass, live drums, energetic',
    'pop': 'pop, catchy, bright, modern production',
    'jazz': 'jazz, upright bass, brushed drums, piano, saxophone, smooth',
    'acoustic': 'acoustic guitar, warm, intimate, folk',
    'piano': 'solo piano, emotional, gentle, classical',
    'anatolian': 'turkish anatolian folk, baglama saz, ney flute, darbuka, traditional',
    'arabesque': 'turkish arabesque, strings, oud, darbuka, melancholic',
    'trailer': 'epic trailer music, big drums, braams, tension, hybrid orchestral',
    'horror': 'dark, eerie, horror, dissonant strings, tension drones',
    'kids': 'playful, children, xylophone, ukulele, happy, bouncy',
}


# Ses efekti tarifleri: düz çeviri deyimleri bozuyordu ("silah tarama sesi" → "weapon scan sound" → bilim kurgu taraması).
# Önce ses sözlüğü, sonra yardımcı LLM ile "ses tasarımcısı" tarifi yazılır; ikisi de olmazsa çeviri kullanılır.
SFX_TERMS = [
    (r'silah\s*tara|taramalı|makineli\s*tüfek|otomatik\s*(silah|tüfek)|seri\s*atış|mermi\s*yağmuru', 'automatic machine gun burst fire, rapid loud gunshots in quick succession'),
    (r'keskin\s*nişancı|tüfek\s*(sesi|atış)', 'single powerful rifle gunshot with echo'),
    (r'tabanca|silah\s*sesi|el\s*ateş|kurşun\s*sesi|ateş\s*etme', 'single pistol gunshot, sharp loud bang'),
    (r'şarjör|silah\s*kur|mermi\s*sür', 'gun cocking and magazine reload, metallic clicks'),
    (r'patlama|bomba|infilak', 'large explosion, deep boom with debris'),
    (r'gök\s*gürültü|şimşek|yıldırım', 'loud thunder clap and rolling thunder'),
    (r'yağmur', 'steady rain falling on pavement'),
    (r'rüzg[aâ]r|fırtına', 'strong wind howling'),
    (r'dalga|deniz\s*sesi|sahil', 'ocean waves crashing on the shore'),
    (r'dere|nehir|şelale|akan\s*su', 'water stream flowing over rocks'),
    (r'su\s*damla|damlayan', 'water drops dripping one by one'),
    (r'ateş\s*çıtırtı|kamp\s*ateşi|şömine|odun\s*ateşi', 'campfire crackling'),
    (r'kapı\s*gıcır', 'old wooden door creaking open slowly'),
    (r'kapı\s*(çarp|kapan)', 'door slamming shut'),
    (r'kapı\s*(çal|vur|tıkla)', 'knocking on a wooden door'),
    (r'kapı\s*zili|zil\s*sesi', 'doorbell ringing'),
    (r'ayak\s*ses|adım\s*ses|yürüme', 'footsteps walking on a hard floor'),
    (r'cam\s*kırıl|bardak\s*kırıl', 'glass shattering on the floor'),
    (r'alkış', 'audience applause, clapping hands'),
    (r'kalabalık|uğultu', 'crowd of people talking, indoor ambience'),
    (r'kahkaha|gülme', 'people laughing'),
    (r'çığlık', 'person screaming in fear'),
    (r'kalp\s*at', 'human heartbeat, low thumps'),
    (r'köpek', 'dog barking'), (r'kedi|miyav', 'cat meowing'), (r'kurt\s*ulu', 'wolf howling at night'),
    (r'at\s*(kişne|sesi)|nal\s*ses', 'horse neighing and hooves galloping'),
    (r'kuş\s*(ses|cıvıl)', 'birds chirping in a forest'), (r'martı', 'seagulls calling'), (r'horoz', 'rooster crowing'),
    (r'karga', 'crows cawing'), (r'cırcır|ağustos\s*böce', 'crickets chirping at night'), (r'arı|sinek|vızıl', 'insect buzzing'),
    (r'araba\s*(geç|uzaklaş)|araç\s*geç', 'car driving past, engine passing by'),
    (r'motor\s*(çalış|ses)|araba\s*çalış|marş', 'car engine starting and idling'),
    (r'fren|lastik\s*ses|drift', 'car tires screeching, hard braking'),
    (r'korna', 'car horn honking'), (r'siren|ambulans|polis\s*araba', 'emergency siren wailing'),
    (r'motosiklet', 'motorcycle engine revving'), (r'tren', 'train passing on rails'), (r'uçak|jet', 'jet airplane flying overhead'),
    (r'helikopter', 'helicopter rotor blades'), (r'gemi\s*düdü|vapur', 'ship horn blast'),
    (r'telefon\s*çal', 'telephone ringing'), (r'klavye|daktilo', 'typing on a keyboard'), (r'fare\s*tık|tıklama', 'mouse click'),
    (r'saat\s*(tik|sesi)|tik\s*tak', 'clock ticking'), (r'çan|kilise', 'church bell tolling'), (r'alarm', 'alarm beeping'),
    (r'kılıç', 'sword clash, metal blades hitting'), (r'yumruk|tokat|dövüş', 'punch impact, body hit'),
    (r'çekiç', 'hammer hitting a nail'), (r'testere', 'saw cutting wood'), (r'matkap', 'electric drill'),
    (r'kağıt|sayfa\s*çevir', 'paper pages rustling'), (r'fermuar', 'zipper'), (r'fotoğraf\s*makine|deklanşör', 'camera shutter click'),
    (r'whoosh|vınla|geçiş\s*efekt', 'fast whoosh, air swoosh transition'),
    (r'lazer', 'laser gun blast, sci-fi zap'), (r'uzay\s*gemi', 'spaceship engine hum, sci-fi'),
    (r'kahve|fincan|kafe', 'coffee shop ambience, cups clinking'), (r'havai\s*fişek', 'fireworks exploding and crackling'),
    (r'bebek\s*ağla', 'baby crying'), (r'horla', 'person snoring'), (r'öksür', 'person coughing'), (r'ıslık', 'person whistling'),
]
SFX_SYSTEM = ('You are a film sound designer. The user describes a SOUND EFFECT in Turkish. Rewrite it as ONE short English prompt '
              '(8 to 22 words) for a text-to-audio model. Describe the physical sound source, the action and how it sounds '
              '(material, intensity, distance, space). It is a real-world sound effect, never music. Understand idioms: '
              '"silah tarama" means automatic machine gun burst fire (NOT scanning); "kapı çalma" means knocking on a door; '
              '"alkış" means applause. Output only the English prompt, no quotes, no explanations.')
SFX_CACHE = {}


def sfx_prompt(raw):
    raw = (raw or '').strip()
    if raw in SFX_CACHE:
        return SFX_CACHE[raw]
    low = raw.lower().replace('İ', 'i').replace('I', 'ı')
    hits = []
    for pat, en in SFX_TERMS:
        if re.search(pat, low) and en not in hits:
            hits.append(en)
    out = ''
    try:
        hint = (' Known meaning of the key terms: ' + '; '.join(hits[:3]) + '.') if hits else ''
        cand = llm_once(SFX_SYSTEM + hint, raw, max_tokens=80, temperature=0.2, timeout=45)
        cand = re.sub(r'\s+', ' ', (cand or '').split('\n')[0]).strip(' ."\'')
        if 12 <= len(cand) <= 260 and not re.search(r'[çğıöşüÇĞİÖŞÜ]', cand) and 'music' not in cand.lower().replace('no music', ''):
            out = cand
            src = 'llm'
    except Exception as e:
        log('Efekt tarifi (LLM) olmadı:', e)
    if not out and hits:
        out = ', '.join(hits[:3]); src = 'sözlük'
    if not out:
        try:
            out = (translate_prompt_for_flux(raw) or raw).rstrip('. '); src = 'çeviri'
        except Exception:
            out = raw; src = 'ham'
    log('Efekt tarifi [%s]: %s → %s' % (src, raw[:60], out[:140]))
    SFX_CACHE[raw] = out
    return out


def music_engine(caps, mkind):
    """Müzik: ACE-Step; efekt: Stable Audio Open kuruluysa o, değilse ACE-Step."""
    ck = caps.get('ckpt', [])
    ace = next((f for f in ck if 'ace_step' in f.lower()), None)
    sa = next((f for f in ck if 'stable-audio' in f.lower() or 'stable_audio' in f.lower()), None)
    t5 = next((f for f in caps.get('clip', []) if 't5_base' in f.lower() or 't5-base' in f.lower()), None)
    if not t5 and os.path.isfile('/Volumes/StudioAI/AI/ComfyUI/models/text_encoders/t5_base.safetensors'):
        t5 = 't5_base.safetensors'
    stable = {'kind': 'stable', 'ckpt': sa, 'clip': t5, 'label': 'Stable Audio Open'} if sa and has_node(caps, 'EmptyLatentAudio') else None
    acee = {'kind': 'ace', 'ckpt': ace, 'label': 'ACE-Step'} if ace and has_node(caps, 'TextEncodeAceStepAudio') else None
    return stable if mkind == 'sfx' else (acee or stable)   # efekt yalnız Stable Audio Open ile (ACE-Step efekt yerine müzik üretiyor)


def build_music_graph(eng, tags, lyrics, seconds, seed, caps):
    g = {}
    if eng['kind'] == 'stable':
        seconds = max(1.0, min(47.0, seconds))
        g['1'] = comfy_node('CheckpointLoaderSimple', ckpt_name=eng['ckpt'])
        clip = ['1', 1]
        if eng.get('clip'):
            g['2'] = comfy_node('CLIPLoader', clip_name=eng['clip'], type='stable_audio')
            clip = ['2', 0]
        g['3'] = comfy_node('CLIPTextEncode', clip=clip, text=tags)
        g['4'] = comfy_node('CLIPTextEncode', clip=clip, text='low quality, noise' if lyrics == 'MUSIC' else 'music, melody, musical instruments, synthesizer, drone, ambient pad, tonal hum, song, singing, speech, low quality')
        g['5'] = comfy_node('EmptyLatentAudio', seconds=seconds, batch_size=1)
        g['6'] = comfy_node('KSampler', model=['1', 0], positive=['3', 0], negative=['4', 0], latent_image=['5', 0], seed=seed,
                            steps=60 if lyrics != 'MUSIC' else 50, cfg=7.0 if lyrics != 'MUSIC' else 5.0, sampler_name='dpmpp_3m_sde', scheduler='exponential', denoise=1.0)
        g['7'] = comfy_node('VAEDecodeAudio', samples=['6', 0], vae=['1', 2])
    else:
        seconds = max(3.0, min(240.0, seconds))
        g['1'] = comfy_node('CheckpointLoaderSimple', ckpt_name=eng['ckpt'])
        g['2'] = comfy_node('ModelSamplingSD3', model=['1', 0], shift=5.0)
        model = ['2', 0]
        if has_node(caps, 'LatentOperationTonemapReinhard') and has_node(caps, 'LatentApplyOperationCFG'):
            g['2a'] = comfy_node('LatentOperationTonemapReinhard', multiplier=1.0)
            g['2b'] = comfy_node('LatentApplyOperationCFG', model=['2', 0], operation=['2a', 0])
            model = ['2b', 0]
        g['3'] = comfy_node('TextEncodeAceStepAudio', clip=['1', 1], tags=tags, lyrics=lyrics, lyrics_strength=0.99)
        g['4'] = comfy_node('ConditioningZeroOut', conditioning=['3', 0])
        g['5'] = comfy_node('EmptyAceStepLatentAudio', seconds=seconds, batch_size=1)
        g['6'] = comfy_node('KSampler', model=model, positive=['3', 0], negative=['4', 0], latent_image=['5', 0], seed=seed,
                            steps=50, cfg=5.0, sampler_name='euler', scheduler='simple', denoise=1.0)
        g['7'] = comfy_node('VAEDecodeAudio', samples=['6', 0], vae=['1', 2])
    g['8'] = comfy_node('SaveAudio', audio=['7', 0], filename_prefix='Studio/Muzik')
    return g


def run_music_job(bridge, job):
    """Metinden müzik / ses efekti (ComfyUI: ACE-Step ya da Stable Audio Open)."""
    job_id = job['id']
    fail = lambda msg: bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': str(msg)[:300]})
    try:
        mkind = 'sfx' if job.get('mkind') == 'sfx' else 'music'
        caps = comfy_caps(force=True)
        if not caps['online']:
            return fail('ComfyUI çalışmıyor.')
        eng = music_engine(caps, mkind)
        if not eng:
            return fail('Ses efekti modeli (Stable Audio Open) AI PC’de kurulu değil.' if mkind == 'sfx' else 'Müzik modeli AI PC’de kurulu değil (ACE-Step).')
        raw = (job.get('prompt') or '').strip()
        en = raw
        try:
            en = sfx_prompt(raw) if mkind == 'sfx' else (translate_prompt_for_flux(raw) or raw)
        except Exception as te:
            log('Müzik tarifi çevrilemedi:', te)
        style = MUSIC_STYLES.get(str(job.get('mstyle') or ''), '')
        lyrics = (job.get('lyrics') or '').strip()
        seconds = float(job.get('seconds') or (8 if mkind == 'sfx' else 30))
        seed = int(job.get('seed') or 0) or int(time.time() * 1000) % 2147483647
        if eng['kind'] == 'stable':
            tags = (en.rstrip('. ') + '. Isolated sound effect, realistic foley recording, high quality') if mkind == 'sfx' else ', '.join(x for x in (style, en, 'high quality music, 44.1kHz stereo') if x)
            lyr = 'MUSIC' if mkind == 'music' else ''
        elif mkind == 'sfx':
            tags = 'sound effect, foley, field recording, realistic, no music, no melody, no vocals, ' + en
            lyr = '[instrumental]'
        else:
            tags = ', '.join(x for x in (style, en) if x)
            lyr = lyrics if lyrics and not job.get('instrumental') else '[instrumental]'
            if lyr == '[instrumental]' and 'instrumental' not in tags.lower():
                tags += ', instrumental'
        if job.get('bpm'):
            tags += ', %d bpm' % int(job['bpm'])
        log('Müzik/efekt:', job_id[:8], eng['label'], mkind, '%.0f sn' % seconds, '|', tags[:120])
        pid = comfy_submit(build_music_graph(eng, tags, lyr, seconds, seed, caps), caps)
        t0 = time.monotonic()
        got = comfy_wait(bridge, job_id, pid, 2400, keys=('audio',))
        if got is None:
            return
        data = comfy_fetch(got[0], got[1], timeout=300)
        os.makedirs(DEFAULT_WORK_DIR, exist_ok=True)
        ext = os.path.splitext(got[0])[1].lstrip('.') or 'flac'
        src = os.path.join(DEFAULT_WORK_DIR, _stamp('Efekt' if mkind == 'sfx' else 'Muzik', ext))
        with open(src, 'wb') as f:
            f.write(data)
        path = src
        ff = ffmpeg_bin()
        if ff:
            dst = os.path.splitext(src)[0] + '.m4a'
            af = 'loudnorm=I=-16:TP=-1.5:LRA=11'
            if job.get('fade'):
                af += ',afade=t=in:d=0.4,afade=t=out:st=%.2f:d=1.6' % max(0.0, seconds - 1.6)
            r = subprocess.run([ff, '-y', '-loglevel', 'error', '-i', src, '-af', af, '-ar', '44100', '-c:a', 'aac', '-b:a', '192k', dst], capture_output=True)
            if r.returncode == 0 and os.path.isfile(dst) and os.path.getsize(dst) > 0:
                path = dst
                try:
                    os.unlink(src)
                except Exception:
                    pass
        with open(path, 'rb') as f:
            audio = f.read()
        mime = 'audio/mp4' if path.endswith('.m4a') else ('audio/flac' if path.endswith('.flac') else 'audio/mpeg')
        meta = {'mode': mkind, 'engine': eng['kind'], 'engine_label': eng['label'], 'prompt': raw[:400], 'prompt_en': tags[:400],
                'seconds': seconds, 'seed': seed, 'time': time.strftime('%d.%m.%Y %H:%M')}
        with open(path + '.meta.json', 'w', encoding='utf-8') as mf:
            json.dump(meta, mf, ensure_ascii=False)
        send_result(bridge, job_id, json.dumps({'type': 'audio', 'audio': f'data:{mime};base64,' + base64.b64encode(audio).decode('ascii'),
                                               'filename': os.path.basename(path), 'meta': meta, 'sec': round(time.monotonic() - t0, 1)}, ensure_ascii=False))
        log('Müzik/efekt hazır:', os.path.basename(path), '(%.0f sn)' % (time.monotonic() - t0))
    except Exception as e:
        log('Müzik işi hatası:', e)
        try:
            fail(e)
        except Exception:
            pass


def run_audio_job(bridge, job):
    job_id = job['id']
    kind = job.get('kind')
    if kind == 'music':
        return run_music_job(bridge, job)
    fail = lambda msg: bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': str(msg)[:300]})
    tmp = []
    try:
        comfy_free({'piper': 1, 'freya': 3}.get(job.get('engine') or 'piper', 6) if kind == 'tts' else 6)
        ollama_unload_all()
        os.makedirs(DEFAULT_WORK_DIR, exist_ok=True)
        if kind == 'tts':
            engine = job.get('engine') if job.get('engine') in ('chatterbox', 'freya', 'omnivoice') else 'piper'
            clone = engine in ('chatterbox', 'omnivoice')   # örnek ses / hazır ses kullanan motorlar
            ref = None
            ref_text = ''
            # Hazır ses (ör. kadin-1): Tools/voices içindeki örnek kayıt Chatterbox'a referans olur.
            preset = re.sub(r'[^a-z0-9-]', '', str(job.get('preset') or ''))
            if clone and preset and not job.get('ref') and os.path.isfile(os.path.join(VOICE_DIR, preset + '.wav')):
                ref = os.path.join(VOICE_DIR, preset + '.wav')
                if engine == 'omnivoice':   # hazır seslerin dökümü kurulumda çıkarıldı (voices/ref-text.json)
                    try:
                        with open(os.path.join(VOICE_DIR, 'ref-text.json'), encoding='utf-8') as rf:
                            ref_text = str(json.load(rf).get(preset) or '')
                    except Exception:
                        ref_text = ''
            if clone and job.get('ref'):
                data, ext = _decode_data_uri(job['ref'], ('audio/', 'video/'))
                if data:
                    ref = _tmp_path(ext); tmp.append(ref)
                    with open(ref, 'wb') as f:
                        f.write(data)
            dest = os.path.join(DEFAULT_WORK_DIR, _stamp('Seslendirme', 'wav'))
            log('Seslendirme:', job_id[:8], engine, len(job.get('tts_text') or ''), 'karakter')
            r = _wait_tool(bridge, job_id, CHATTER_PY if engine == 'chatterbox' else FREYA_PY if engine == 'freya' else OMNI_PY if engine == 'omnivoice' else TOOLS_PY,
                           {'tool': 'tts', 'engine': engine, 'text': job.get('tts_text') or '', 'dest': dest, 'ref': ref, 'ref_text': ref_text,
                            'speed': job.get('speed') or 1.0, 'emotion': job.get('emotion') or 0.5, 'voice': job.get('voice') or ''}, 1800)
            if r is None:
                return
            path = r['file']
            with open(path, 'rb') as f:
                audio = f.read()
            mime = 'audio/mp4' if path.endswith('.m4a') else 'audio/wav'
            meta = {'mode': 'tts', 'engine': engine, 'engine_label': r.get('label'), 'prompt': (job.get('tts_text') or '')[:400],
                    'time': time.strftime('%d.%m.%Y %H:%M')}
            with open(path + '.meta.json', 'w', encoding='utf-8') as mf:
                json.dump(meta, mf, ensure_ascii=False)
            send_result(bridge, job_id, json.dumps({'type': 'audio', 'audio': f'data:{mime};base64,' + base64.b64encode(audio).decode('ascii'),
                                                   'filename': os.path.basename(path), 'meta': meta, 'sec': r.get('sec')}))
            log('Seslendirme hazır:', os.path.basename(path), f"({r.get('sec')}s)")
        elif kind == 'stt':
            data, ext = _decode_data_uri(job.get('audio') or '', ('audio/', 'video/'))
            if not data:
                return fail('Ses ya da video dosyası eklenmedi.')
            src = _tmp_path(ext); tmp.append(src)
            with open(src, 'wb') as f:
                f.write(data)
            log('Altyazı / döküm:', job_id[:8], ext, len(data) // 1024, 'KB')
            r = _wait_tool(bridge, job_id, TOOLS_PY, {'tool': 'stt', 'src': src, 'language': job.get('language') or 'tr'}, 3600)
            if r is None:
                return
            base = re.sub(r'[^\w.-]+', '_', os.path.splitext(job.get('name') or 'kayit')[0])[:40] or 'kayit'
            srt_name = _stamp('Altyazi-' + base, 'srt')
            with open(os.path.join(DEFAULT_WORK_DIR, srt_name), 'w', encoding='utf-8') as f:
                f.write(r.get('srt') or '')
            send_result(bridge, job_id, json.dumps({'type': 'transcript', 'text': r.get('text'), 'srt': r.get('srt'), 'filename': srt_name,
                                                   'language': r.get('language'), 'duration': r.get('duration'), 'sec': r.get('sec')}, ensure_ascii=False))
            log('Döküm hazır:', srt_name, f"({r.get('sec')}s)")
        else:
            fail('Bilinmeyen ses işi.')
    except Exception as e:
        log('Ses işi hatası:', e)
        try:
            fail(e)
        except Exception:
            pass
    finally:
        for p in tmp:
            try:
                os.unlink(p)
            except Exception:
                pass


CAMERA_PROMPTS = {
    'Auto': 'cinematic camera movement chosen to best serve the action and mood of the scene, smooth and motivated',
    'Static': 'static locked-off camera, tripod shot',
    'Pan Left': 'smooth camera pan to the left',
    'Pan Right': 'smooth camera pan to the right',
    'Pan Up': 'smooth camera tilt up',
    'Pan Down': 'smooth camera tilt down',
    'Zoom In': 'slow cinematic push-in, camera dolly forward towards the subject',
    'Zoom Out': 'slow cinematic pull-back, camera dolly out revealing the scene',
    'ClockWise (CW)': 'smooth orbiting camera move circling around the subject',
    'Handheld': 'subtle handheld camera movement, documentary feel',
    'Crane Up': 'sweeping crane shot rising upward',
    'Tracking': 'smooth tracking shot following the subject',
}
VIDEO_DIMS = {
    'draft': {'16:9': (832, 480), '9:16': (480, 832), '1:1': (640, 640), '4:5': (576, 704)},
    'high': {'16:9': (1280, 704), '9:16': (704, 1280), '1:1': (960, 960), '4:5': (832, 1024)},
}


def _find_media(name):
    name = os.path.basename(name or '')
    for d in (DEFAULT_WORK_DIR, os.path.join(DEFAULT_WORK_DIR, 'Yuklemeler'), os.path.join(COMFY_OUTPUT, 'Studio'), COMFY_OUTPUT):
        p = os.path.join(d, name)
        if name and os.path.isfile(p):
            return p
    return None


def run_concat_job(bridge, job):
    """“Son kareden devam” ile üretilen parçaları tek uzun videoda birleştirir (ffmpeg; ses varsa korunur)."""
    job_id = job['id']
    try:
        ff = ffmpeg_bin()
        if not ff:
            raise RuntimeError('ffmpeg bulunamadı (AI PC: StudioDrive-Guncelle.command → araç onarımı).')
        files = [_find_media(n) for n in (job.get('concat') or [])][:12]
        if len(files) < 2 or not all(files):
            raise RuntimeError('Birleştirilecek video parçaları AI PC’de bulunamadı.')
        started = time.monotonic()
        has_audio = all('Audio:' in subprocess.run([ff, '-hide_banner', '-i', f], capture_output=True, text=True, timeout=30).stderr for f in files)
        # Her parçanın ilk karesi bir öncekinin son karesidir: ikinci parçadan itibaren ilk kare atlanır (takılma olmasın).
        chains, ins = [], []
        for i, f in enumerate(files):
            ins += ['-i', f]
            v = f'[{i}:v]' + ('trim=start_frame=1,setpts=PTS-STARTPTS,' if i else '') + f'fps=24,format=yuv420p[v{i}]'
            chains.append(v)
            if has_audio:
                chains.append(f'[{i}:a]' + ('atrim=start=0.0417,asetpts=PTS-STARTPTS,' if i else '') + f'aresample=48000[a{i}]')
        n = len(files)
        if has_audio:
            chains.append(''.join(f'[v{i}][a{i}]' for i in range(n)) + f'concat=n={n}:v=1:a=1[v][a]')
            maps = ['-map', '[v]', '-map', '[a]', '-c:a', 'aac', '-b:a', '192k']
        else:
            chains.append(''.join(f'[v{i}]' for i in range(n)) + f'concat=n={n}:v=1:a=0[v]')
            maps = ['-map', '[v]']
        os.makedirs(DEFAULT_WORK_DIR, exist_ok=True)
        dest = os.path.join(DEFAULT_WORK_DIR, _stamp('Uzun_Video', 'mp4'))
        r = subprocess.run([ff, '-y', '-v', 'error', *ins, '-filter_complex', ';'.join(chains), *maps,
                            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-movflags', '+faststart', dest],
                           capture_output=True, text=True, timeout=1200)
        if r.returncode != 0 or not os.path.isfile(dest):
            raise RuntimeError('ffmpeg birleştiremedi: ' + (r.stderr or '')[-300:])
        with open(dest, 'rb') as f:
            data = f.read()
        dur = None
        m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', subprocess.run([ff, '-hide_banner', '-i', dest], capture_output=True, text=True, timeout=30).stderr)
        if m:
            dur = round(int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)), 1)
        meta = {'engine': 'concat', 'engine_label': f'{n} parça birleştirildi', 'duration': dur, 'fps': 24, 'sound': has_audio,
                'quality': 'draft', 'time': time.strftime('%d.%m.%Y %H:%M')}
        with open(dest + '.meta.json', 'w', encoding='utf-8') as mf:
            json.dump(meta, mf, ensure_ascii=False)
        send_result(bridge, job_id, json.dumps({'type': 'video', 'video': 'data:video/mp4;base64,' + base64.b64encode(data).decode('ascii'),
                                               'filename': os.path.basename(dest), 'path': dest, 'sec': round(time.monotonic() - started, 1),
                                               'camera': '', 'meta': meta, 'notes': []}))
        log('Uzun video hazır:', os.path.basename(dest), f'{n} parça, {dur} sn')
    except Exception as e:
        log('Birleştirme hatası:', e)
        bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': ('Video birleştirilemedi: ' + str(e))[:300]})


def _atempo(sp):
    out = []
    while sp > 2.0:
        out.append('atempo=2.0'); sp /= 2.0
    while sp < 0.5:
        out.append('atempo=0.5'); sp /= 0.5
    out.append('atempo=%.4f' % sp)
    return ','.join(out)


VEDIT_LOOKS = {
    'bw': 'hue=s=0',
    'sepia': 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131:0',
    'warm': 'colorbalance=rs=.10:gs=.02:bs=-.10',
    'cool': 'colorbalance=rs=-.08:bs=.10',
    'vivid': 'eq=saturation=1.4:contrast=1.08',
    'cinema': 'eq=contrast=1.12:saturation=.88,colorbalance=rs=.05:bs=-.04:rh=-.03:bh=.06',
    'fade': 'eq=contrast=.88:brightness=.04:saturation=.8',
}


def _probe(ff, f):
    info = subprocess.run([ff, '-hide_banner', '-i', f], capture_output=True, text=True, timeout=30).stderr
    m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', info)
    dur = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 0.0
    sz = re.search(r', (\d{3,5})x(\d{3,5})', info)
    return dur, ('Audio:' in info), (int(sz.group(1)), int(sz.group(2))) if sz else (0, 0)


def run_video_edit_job(bridge, job):
    """Var olan videoyu ffmpeg ile düzenler: kırp, hız, ters, döngü, ses sil/ekle, en-boy, ayna, renk, solma, son kareyi bekletme."""
    job_id = job['id']
    try:
        ff = ffmpeg_bin()
        ed = job.get('vedit') or {}
        src = _find_media(ed.get('src'))
        if not ff or not src:
            raise RuntimeError('ffmpeg ya da kaynak video AI PC’de bulunamadı.')
        started = time.monotonic()
        dur, has_a, (w, h) = _probe(ff, src)
        t0 = max(0.0, float(ed.get('start') or 0))
        t1 = float(ed.get('end') or 0) or dur
        t1 = min(t1, dur) if dur else t1
        if t1 - t0 < 0.2:
            raise RuntimeError('Kırpma aralığı çok kısa.')
        speed = max(0.25, min(4.0, float(ed.get('speed') or 1)))
        hold = max(0.0, min(10.0, float(ed.get('hold') or 0)))
        mute = bool(ed.get('mute'))
        extra = _find_media(ed.get('audio')) if ed.get('audio') else None
        v = ['trim=start=%.3f:end=%.3f' % (t0, t1), 'setpts=PTS-STARTPTS']
        ratio = ed.get('ratio')
        if ratio in ('16:9', '9:16', '1:1', '4:5', '21:9'):
            rw, rh = [int(x) for x in ratio.split(':')]
            v.append("crop='min(iw,ih*%d/%d)':'min(ih,iw*%d/%d)'" % (rw, rh, rh, rw))
        if ed.get('flip'):
            v.append('hflip')
        look = VEDIT_LOOKS.get(ed.get('look') or '')
        if look:
            v.append(look)
        if ed.get('reverse'):
            v.append('reverse')
        if abs(speed - 1) > 0.01:
            v.append('setpts=PTS/%.4f' % speed)
        out_len = (t1 - t0) / speed
        if hold:
            v.append('tpad=stop_mode=clone:stop_duration=%.2f' % hold)
            out_len += hold
        if ed.get('fade'):
            v.append('fade=t=in:st=0:d=0.5')
            v.append('fade=t=out:st=%.2f:d=0.6' % max(0.0, out_len - 0.6))
        v += ['scale=trunc(iw/2)*2:trunc(ih/2)*2', 'fps=24', 'format=yuv420p']
        chains = ['[0:v]' + ','.join(v) + '[v]']
        use_src_a = has_a and not mute
        ins = ['-i', src]
        a = ['atrim=start=%.3f:end=%.3f' % (t0, t1), 'asetpts=PTS-STARTPTS']
        if ed.get('reverse'):
            a.append('areverse')
        if abs(speed - 1) > 0.01:
            a.append(_atempo(speed))
        if hold:
            a.append('apad=pad_dur=%.2f' % hold)
        if ed.get('fade'):
            a += ['afade=t=in:st=0:d=0.5', 'afade=t=out:st=%.2f:d=0.6' % max(0.0, out_len - 0.6)]
        a += ['aresample=48000']
        if extra:
            ins += ['-i', extra]
            vol = max(0.0, min(2.0, float(ed.get('avol') or 0.8)))
            chains.append('[1:a]volume=%.2f,aresample=48000,apad[ea]' % vol)
            if use_src_a:
                chains.append('[0:a]' + ','.join(a) + '[sa]')
                chains.append('[sa][ea]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]')
            else:
                chains.append('[ea]anull[aout]')
            maps = ['-map', '[v]', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-t', '%.2f' % (out_len + 0.05)]
        elif use_src_a:
            chains.append('[0:a]' + ','.join(a) + '[aout]')
            maps = ['-map', '[v]', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k']
        else:
            maps = ['-map', '[v]', '-an']
        os.makedirs(DEFAULT_WORK_DIR, exist_ok=True)
        dest = os.path.join(DEFAULT_WORK_DIR, _stamp('Duzenlenen_Video', 'mp4'))
        loop = max(1, min(6, int(ed.get('loop') or 1)))
        tmp = dest if loop == 1 else dest + '.part.mp4'
        r = subprocess.run([ff, '-y', '-v', 'error', *ins, '-filter_complex', ';'.join(chains), *maps, '-c:v', 'libx264',
                            '-preset', 'veryfast', '-crf', '18', '-movflags', '+faststart', tmp],
                           capture_output=True, text=True, timeout=1800)
        if r.returncode != 0 or not os.path.isfile(tmp):
            raise RuntimeError('ffmpeg düzenleyemedi: ' + (r.stderr or '')[-300:])
        if loop > 1:
            lst = dest + '.list.txt'
            with open(lst, 'w') as lf:
                lf.write(''.join("file '%s'\n" % tmp.replace("'", "'\\''") for _ in range(loop)))
            r = subprocess.run([ff, '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', dest],
                               capture_output=True, text=True, timeout=600)
            for t in (lst, tmp):
                try:
                    os.remove(t)
                except OSError:
                    pass
            if r.returncode != 0 or not os.path.isfile(dest):
                raise RuntimeError('Döngü oluşturulamadı: ' + (r.stderr or '')[-300:])
        d2, a2, (w2, h2) = _probe(ff, dest)
        with open(dest, 'rb') as f:
            data = f.read()
        parts = []
        if abs(speed - 1) > 0.01: parts.append('%gx hız' % speed)
        if ed.get('reverse'): parts.append('ters')
        if loop > 1: parts.append('%d döngü' % loop)
        if t0 > 0 or t1 < dur - 0.05: parts.append('kırpıldı')
        meta = {'engine': 'vedit', 'engine_label': 'Düzenlendi' + (' · ' + ', '.join(parts) if parts else ''), 'width': w2, 'height': h2,
                'duration': round(d2, 1), 'fps': 24, 'sound': a2, 'quality': 'high', 'time': time.strftime('%d.%m.%Y %H:%M')}
        with open(dest + '.meta.json', 'w', encoding='utf-8') as mf:
            json.dump(meta, mf, ensure_ascii=False)
        send_result(bridge, job_id, json.dumps({'type': 'video', 'video': 'data:video/mp4;base64,' + base64.b64encode(data).decode('ascii'),
                                               'filename': os.path.basename(dest), 'path': dest, 'sec': round(time.monotonic() - started, 1),
                                               'camera': '', 'meta': meta, 'notes': []}))
        log('Video düzenlendi:', os.path.basename(dest), meta['engine_label'])
    except Exception as e:
        log('Video düzenleme hatası:', e)
        bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': ('Video düzenlenemedi: ' + str(e))[:300]})


def run_video_upscale_job(bridge, job):
    """Videoyu FHD / 2K / 4K'ya büyütür (ffmpeg Lanczos + hafif keskinleştirme; hızlıdır, yeni ayrıntı üretmez)."""
    job_id = job['id']
    try:
        ff = ffmpeg_bin()
        src = _find_media(job.get('upscale'))
        if not ff or not src:
            raise RuntimeError('ffmpeg ya da kaynak video AI PC’de bulunamadı.')
        target = max(1280, min(3840, int(job.get('target') or 1920)))
        started = time.monotonic()
        os.makedirs(DEFAULT_WORK_DIR, exist_ok=True)
        dest = os.path.join(DEFAULT_WORK_DIR, _stamp('Video_%dp' % target, 'mp4'))
        vf = (f"scale='if(gte(iw,ih),{target},-2)':'if(gte(iw,ih),-2,{target})':flags=lanczos,unsharp=5:5:0.6:5:5:0.0,format=yuv420p")
        r = subprocess.run([ff, '-y', '-v', 'error', '-i', src, '-vf', vf, '-c:v', 'libx264', '-preset', 'medium', '-crf', '16',
                            '-c:a', 'copy', '-movflags', '+faststart', dest], capture_output=True, text=True, timeout=1800)
        if r.returncode != 0 or not os.path.isfile(dest):
            raise RuntimeError('ffmpeg büyütemedi: ' + (r.stderr or '')[-300:])
        info = subprocess.run([ff, '-hide_banner', '-i', dest], capture_output=True, text=True, timeout=30).stderr
        m = re.search(r', (\d{3,5})x(\d{3,5})', info)
        with open(dest, 'rb') as f:
            data = f.read()
        meta = {'engine': 'upscale', 'engine_label': 'Büyütme (Lanczos)', 'width': int(m.group(1)) if m else None, 'height': int(m.group(2)) if m else None,
                'fps': 24, 'sound': 'Audio:' in info, 'quality': 'high', 'time': time.strftime('%d.%m.%Y %H:%M')}
        with open(dest + '.meta.json', 'w', encoding='utf-8') as mf:
            json.dump(meta, mf, ensure_ascii=False)
        send_result(bridge, job_id, json.dumps({'type': 'video', 'video': 'data:video/mp4;base64,' + base64.b64encode(data).decode('ascii'),
                                               'filename': os.path.basename(dest), 'path': dest, 'sec': round(time.monotonic() - started, 1),
                                               'camera': '', 'meta': meta, 'notes': []}))
        log('Video büyütüldü:', os.path.basename(dest))
    except Exception as e:
        log('Video büyütme hatası:', e)
        bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': ('Video büyütülemedi: ' + str(e))[:300]})


def run_video_job(bridge, job):
    job_id = job['id']
    if job.get('engine') == 'hfcli':
        return run_hf_job(bridge, job, 'video')
    if job.get('engine') == 'tvmcp':
        return run_tv_job(bridge, job, 'video')
    if job.get('vedit'):
        return run_video_edit_job(bridge, job)
    if job.get('upscale'):
        return run_video_upscale_job(bridge, job)
    if job.get('concat'):
        return run_concat_job(bridge, job)
    quality = job.get('quality') if job.get('quality') in ('draft', 'high') else 'draft'
    aspect = job.get('aspect') if job.get('aspect') in VIDEO_DIMS['draft'] else '16:9'
    w, h = VIDEO_DIMS[quality][aspect]
    duration = max(2, min(5, int(job.get('duration_sec') or 3)))
    length = duration * 24 + 1                      # Wan 2.2 5B: 24 fps, 4n+1 frames (2 sn=49 … 5 sn=121)
    steps = 25 if quality == 'high' else 16
    seed = int(job.get('seed') or int(time.time() % 10000000))
    camera = job.get('camera_pose') or 'Auto'
    speed = float(job.get('speed') or 1.0)
    log('Video isteği:', job_id[:8], quality, aspect, f'{w}x{h}', f'{duration}s/{length} kare', camera)
    try:
        caps = comfy_caps(force=True)
        if not caps['online']:
            raise RuntimeError("ComfyUI çalışmıyor (127.0.0.1:8188). AI PC üzerinde ComfyUI'yi başlatın.")
        notes = []
        want = job.get('engine') if job.get('engine') in ('wan', 'ltx') else 'wan'
        ltx = ltx_engine(caps) if want == 'ltx' else None
        if want == 'ltx' and not ltx:
            notes.append('LTX-2.5 bu AI PC’de kurulu değil; Wan 2.2 kullanıldı. Kurulum: zsh scripts/macos/install-ltx.sh')
        flf = flf_engine(caps) if (not ltx and job.get('end_image') and job.get('image')) else None
        spec = video_engine(caps)
        if not spec and not flf and not ltx:
            ltx = ltx_engine(caps)
            if not ltx:
                raise RuntimeError('Video modeli kurulu değil (Wan 2.2 / LTX-2.5). AI PC kurulum betiğini çalıştırın.')
        if ltx:
            w, h = LTX_DIMS[quality][aspect]
            length = duration * 24 + 1          # LTX: 8n+1 kare; 24 fps'de her tam saniye uyar
        ref = None
        if job.get('image'):
            ref = save_ref_image_for_comfy(job['image'])
            if not ref:
                raise RuntimeError('Başlangıç görseli kaydedilemedi.')
        end_ref = save_ref_image_for_comfy(job['end_image']) if ((flf or ltx) and ref and job.get('end_image')) else None
        if job.get('end_image') and not end_ref and not ltx:
            notes.append('Başlangıç→bitiş için Wan 2.2 14B (FLF) modeli kurulu değil; yalnızca başlangıç karesi kullanıldı. AI PC’de: zsh scripts/macos/install-ai-models.sh --flf')
        fps = 16 if (end_ref and not ltx) else 24
        if end_ref and not ltx:
            length = min(81, duration * 16 + 1)
            length -= (length - 1) % 4

        en = translate_prompt_for_flux(job.get('prompt') or '') if job.get('prompt') else ''
        parts = [en or ('bring this image to life with natural, believable motion' if ref else 'a cinematic scene with smooth natural motion')]
        parts.append(CAMERA_PROMPTS.get(camera, CAMERA_PROMPTS['Auto']))
        if speed <= 0.6:
            parts.append('slow, graceful, gentle motion')
        elif speed >= 1.4:
            parts.append('energetic, fast, dynamic motion')
        style = job.get('style') or ''
        if STYLE_PRESETS.get(style):
            parts.append(STYLE_PRESETS[style])
        if job.get('era') in ERA_PROMPTS:
            parts.append(ERA_PROMPTS[job['era']])

        # Detaylı Sinematografi ve Çekim Ayarları
        v_opts = job.get('video_shot_options') or {}
        for v_key, v_map in (
            ('shot', {
                'close_up': 'close-up shot, intense focus on facial details and subtle expressions',
                'medium_shot': 'medium shot, capturing subject gestures and surrounding environment',
                'full_shot': 'full length shot, full body visible with complete physical interaction',
                'wide_cinematic': 'wide cinematic establishing shot, expansive landscape, epic scale',
                'macro_detail': 'macro shot, extreme close-up on realistic textures and micro-details',
                'drone_aerial': 'sweeping aerial drone shot, smooth gliding perspective from above',
                'low_angle_hero': 'low angle hero shot, imposing cinematic perspective from below'
            }),
            ('lens', {
                '35mm_cine': 'shot on 35mm cinema prime lens, natural depth of field',
                '50mm_natural': 'shot on 50mm natural lens, true-to-life human eye perspective',
                '85mm_portrait': 'shot on 85mm portrait lens, shallow depth of field, creamy smooth bokeh',
                '24mm_wide': 'shot on 24mm wide angle cinema lens, spacious dynamic framing',
                'anamorphic': 'shot on anamorphic cinema lens, subtle horizontal lens flare, oval bokeh'
            }),
            ('lighting', {
                'cinematic_dramatic': 'dramatic cinematic lighting, volumetric light shafts, deep contrast',
                'golden_hour': 'golden hour sunlight, warm glowing backlight, long gentle shadows',
                'soft_diffused': 'soft diffused studio lighting, flattering gentle highlights',
                'neon_cyber': 'vibrant neon night lighting, cyber city glows and colorful reflections',
                'candle_warm': 'warm flickering candlelight glow, intimate cozy shadows',
                'moody_lowkey': 'low-key film noir lighting, moody chiaroscuro contrast',
                'natural_daylight': 'bright crisp natural daylight, clear sunlit environment',
                'overcast_soft': 'soft overcast skylight, diffused gentle shadows'
            }),
            ('atmosphere', {
                'cinematic_epic': 'epic blockbuster cinematic atmosphere, grand scale',
                'romantic_sensual': 'romantic intimate sensual atmosphere, warm emotional connection',
                'suspense_thrill': 'tense suspenseful mystery atmosphere, high dramatic tension',
                'nostalgic_vintage': 'nostalgic vintage 1990s film aesthetic, analog warmth',
                'energetic_action': 'high-energy action-packed intensity, adrenaline-fueled pace',
                'calm_peaceful': 'peaceful tranquil atmosphere, soothing calm and serenity',
                'erotic_passion': 'passionate erotic atmosphere, sultry and seductive mood'
            }),
            ('motion_feel', {
                'smooth_glide': 'ultra smooth gimbal glide, floating fluid camera motion',
                'handheld_shaky': 'realistic handheld camera feel, subtle organic breathing jitter',
                'slow_motion': 'graceful high-speed slow motion, time-dilated elegance',
                'hair_wind_flow': 'wind blowing naturally through hair and fabric, dynamic cloth physics',
                'micro_breath': 'subtle living micro-movements, gentle breathing, soft eye blinks',
                'bullet_time': 'bullet-time 360 camera arc, frozen momentum in air',
                'hyper_speed': 'fast energetic attack and rush, high momentum motion blur'
            }),
            ('weather', {
                'clear': 'clear sky, pristine crisp weather',
                'rain_wet_ground': 'cinematic rainfall, water droplets, glistening wet ground reflections',
                'foggy_mist': 'dense atmospheric fog and mist drifting slowly through the frame',
                'snow_falling': 'gentle realistic snow falling, winter frost chill',
                'wind_storm': 'stormy gusting winds, atmospheric turbulence',
                'dust_particles': 'floating atmospheric dust motes glistening in shafts of light'
            }),
            ('color_grade', {
                'teal_orange': 'cinematic teal and orange color grade, rich complementary colors',
                'kodak_vision3': 'Kodak Vision3 500T 35mm motion picture film stock color palette',
                'moody_dark': 'moody desaturated bleach bypass cinema grade, dark rich tones',
                'vivid_rich': 'vivid saturated color grade, rich deep pigments, lifelike brilliance',
                'vintage_vhs': 'vintage 1990s VHS videotape color rendition, nostalgic analog tape artifacts',
                'classic_bw': 'classic high-contrast black and white cinematic film grade'
            })
        ):
            v_val = job.get(v_key) or v_opts.get(v_key)
            if v_val and v_val in v_map:
                parts.append(v_map[v_val])
        if end_ref:
            parts.append('a smooth, continuous, physically plausible transition from the first frame to the last frame; same characters, identity, outfits and art style throughout')
        elif ref:
            parts.append('consistent with the first frame: same character identity, face, outfit, colors and art style throughout, no morphing')
        parts.append(f'smooth temporal consistency, high detail, {fps}fps')
        sound_on = job.get('sound') is not False and job.get('audio') is not False
        if ltx and sound_on:
            sfx = (job.get('sound_prompt') or '').strip()
            sfx_en = translate_prompt_for_flux(sfx) if sfx else ''
            parts.append('Audio: ' + (sfx_en or 'natural ambient sound and sound effects that match the action'))
        prompt_used = ', '.join(parts)

        started = time.monotonic()
        limit = (150 if quality == 'high' else 60) * 60
        if ltx:
            limit = (90 if quality == 'high' else 45) * 60
            log('LTX-2.5:', 'başlangıç→bitiş' if end_ref else ('görselden' if ref else 'metinden'), f'{w}x{h}', f'{length} kare', 'sesli' if sound_on else 'sessiz')
            pid = comfy_submit(build_ltx_graph(ltx, prompt_used, w, h, length, fps, seed, start=ref, end=end_ref, sound=sound_on), caps)
            spec = {'mp4': True}
        elif end_ref:
            limit = (90 if quality == 'high' else 45) * 60
            log('Başlangıç→bitiş (Wan 2.2 14B FLF):', 'hızlı LoRA' if flf['fast'] else 'tam adım', f'{w}x{h}', f'{length} kare')
            pid = comfy_submit(build_wan14_flf_graph(flf, prompt_used, w, h, length, seed, ref, end_ref, quality, mp4=flf['mp4']), caps)
            spec = dict(spec or {}, mp4=flf['mp4'])
        else:
          try:
            pid = comfy_submit(build_wan5b_graph(spec, prompt_used, w, h, length, seed, steps, ref=ref, mp4=spec['mp4']), caps)
          except RuntimeError as se:
            if not spec['mp4']:
                raise
            log('MP4 kaydı reddedildi, WEBP yoluna geçiliyor:', se)
            spec = dict(spec, mp4=False)
            pid = comfy_submit(build_wan5b_graph(spec, prompt_used, w, h, length, seed, steps, ref=ref, mp4=False), caps)
        res = comfy_wait(bridge, job_id, pid, limit, keys=('images', 'gifs', 'videos', 'animated'))
        if res is None:
            return
        fn, sub = res
        elapsed = round(time.monotonic() - started, 1)
        data = comfy_fetch(fn, sub, timeout=300)
        full_path = os.path.join(COMFY_OUTPUT, sub, fn)
        if not fn.lower().endswith('.mp4'):
            mp4_name = os.path.splitext(fn)[0] + '.mp4'
            mp4_path = os.path.join(COMFY_OUTPUT, sub, mp4_name)
            mp4 = convert_animated_to_mp4(data, mp4_path, fps=fps)
            if mp4:
                try:
                    os.remove(full_path)
                except Exception:
                    pass
                data, fn, full_path = mp4, mp4_name, mp4_path
        mime = 'video/mp4' if fn.lower().endswith('.mp4') else 'image/webp'
        workspace_dest = copy_to_workspace(fn, data, full_path)
        meta = {'prompt': job.get('prompt') or '', 'prompt_en': prompt_used, 'quality': quality, 'aspect': aspect,
                'width': w, 'height': h, 'duration': duration, 'frames': length, 'fps': fps, 'camera': camera, 'seed': seed, 'end_frame': bool(end_ref),
                'engine': 'LTX-2.5' if ltx else ('Wan 2.2 14B FLF' if end_ref else 'Wan 2.2 5B'), 'sound': bool(ltx and sound_on),
                'time': time.strftime('%d.%m.%Y %H:%M')}
        try:
            with open(full_path + '.meta.json', 'w', encoding='utf-8') as mf:
                json.dump(meta, mf, ensure_ascii=False)
        except Exception:
            pass
        res_obj = {'type': 'video', 'video': f'data:{mime};base64,' + base64.b64encode(data).decode('ascii'), 'filename': fn,
                   'path': full_path, 'workspace_path': workspace_dest, 'sec': elapsed, 'camera': camera, 'meta': meta, 'notes': notes}
        send_result(bridge, job_id, json.dumps(res_obj))
        log('Video hazır:', fn, f'({elapsed}s)')
    except Exception as e:
        log('Video üretim hatası:', e)
        bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': ('Video üretilemedi: ' + str(e))[:300]})


def _glb_result(path, elapsed, is_sample=False, notes=None, meta=None):
    with open(path, 'rb') as f:
        glb = f.read()
    return {'type': '3d', 'glb': 'data:model/gltf-binary;base64,' + base64.b64encode(glb).decode('ascii'),
            'filename': os.path.basename(path), 'path': path, 'sec': elapsed, 'is_sample': is_sample,
            'notes': notes or [], 'meta': meta or {}}


def run_3d_job(bridge, job):
    job_id = job['id']
    log('3D model isteği:', job_id[:8], 'sample=' + str(bool(job.get('sample'))), job.get('quality'))
    if job.get('sample') or not job.get('image'):
        samples = [os.path.expanduser('~/Library/Application Support/StudioDrive-AI/models/' + n) for n in ('Duck.glb', 'Robot.glb', 'Robot-clean.glb')]
        samples += ['/Volumes/StudioAI/AI/3D-Studio/examples/Robot.glb', '/Volumes/StudioAI/AI/3D-Studio/examples/Robot-clean.glb']
        chosen = next((p for p in samples if os.path.isfile(p)), None)
        if not chosen:
            bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': 'Örnek 3D model dosyası bulunamadı.'})
            return
        send_result(bridge, job_id, json.dumps(_glb_result(chosen, 1.0, True)))
        return

    views = job.get('views') if isinstance(job.get('views'), dict) else {}
    if views.get('front') and len([v for v in views.values() if v]) >= 2 and os.path.isfile(HY3D_MV_CKPT):
        return run_3d_mv_job(bridge, job, views)
    quality = job.get('quality') if job.get('quality') in ('draft', 'high') else 'high'
    shape_w, paint_w, full = hy3d_weights()
    if not (os.path.isfile(HY3D_BIN) and shape_w):
        bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': 'Hunyuan3D (hy3d) kurulu değil.'})
        return
    # Hunyuan3D ayrı bir süreçtir: ComfyUI ve sohbet modelleri bellekte kalırsa takasa düşer ve iş kat kat uzar.
    comfy_free()
    ollama_unload_all()
    job_dir = os.path.join('/Volumes/StudioAI/AI/3D-Studio/jobs', job_id)
    os.makedirs(job_dir, exist_ok=True)
    input_png = os.path.join(job_dir, 'input.png')
    raw_mesh = os.path.join(job_dir, 'Geometri.glb')
    out_glb = os.path.join(job_dir, 'Dokulu-Model.glb')
    seed = str(int(job.get('seed') or 42))
    notes = []
    try:
        img_b64 = job['image'].split(',', 1)[1] if ',' in job['image'] else job['image']
        with open(input_png, 'wb') as f:
            f.write(base64.b64decode(img_b64))
        started = time.monotonic()
        safe_shape = ['--steps', '20', '--octree', '256']
        hq_shape = ['--steps', '50', '--octree', '384']
        safe_paint = ['--steps', '15', '--res', '512', '--tex', '2048', '--no-superres']
        hq_paint = ['--steps', '25', '--res', '512', '--tex', '4096']

        def run(cmd, timeout):
            """Run hy3d while keeping the web job alive and honouring cancel requests."""
            p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            t0 = time.monotonic()
            while True:
                try:
                    out, _ = p.communicate(timeout=6)
                    return p.returncode == 0, (out or '')[-300:]
                except subprocess.TimeoutExpired:
                    if time.monotonic() - t0 > timeout:
                        p.kill()
                        p.communicate()
                        return False, 'zaman aşımı (%d dk)' % (timeout // 60)
                    if keepalive(bridge, job_id):
                        p.kill()
                        p.communicate()
                        raise JobCancelled()

        shape_base = [HY3D_BIN, 'shape', input_png, '-o', raw_mesh, '--weights', shape_w, '--seed', seed]
        ok, err = run(shape_base + (hq_shape if quality == 'high' else safe_shape), 30 * 60)
        if (not ok or not os.path.isfile(raw_mesh)) and quality == 'high':
            log('Yüksek kalite geometri başarısız, güvenli ayarlarla tekrar:', err)
            notes.append('Yüksek çözünürlüklü geometri bu bilgisayarda çalışmadı; standart çözünürlük kullanıldı.')
            ok, err = run(shape_base + safe_shape, 30 * 60)
        if not ok or not os.path.isfile(raw_mesh):
            raise RuntimeError('3D geometri oluşturulamadı: ' + err)

        textured = False
        if paint_w:
            paint_base = [HY3D_BIN, 'paint', raw_mesh, input_png, '-o', out_glb, '--weights', paint_w, '--model', 'rgb']
            ok, err = run(paint_base + (hq_paint if quality == 'high' else safe_paint), 30 * 60)
            if (not ok or not os.path.isfile(out_glb)) and quality == 'high':
                log('Yüksek kalite doku başarısız, güvenli ayarlarla tekrar:', err)
                ok, err = run(paint_base + safe_paint, 30 * 60)
            textured = ok and os.path.isfile(out_glb)
            if not textured:
                notes.append('Doku (renk) aşaması başarısız oldu; dokusuz geometri gönderildi. Ayrıntı: ' + err[-160:])
        else:
            notes.append('Doku ağırlıkları bulunamadı; dokusuz geometri gönderildi.')
        elapsed = round(time.monotonic() - started, 1)
        meta = {'quality': quality, 'textured': textured, 'full_weights': full, 'seed': seed}
        result = _glb_result(out_glb if textured else raw_mesh, elapsed, False, notes, meta)
        send_result(bridge, job_id, json.dumps(result))
        log('3D model hazır:', result['path'], f'({elapsed}s)')
    except JobCancelled:
        log('3D üretimi durduruldu:', job_id[:8])
    except Exception as e:
        log('3D model hatası:', e)
        bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': ('3D model üretilemedi: ' + str(e))[:300]})


def build_hy3d_mv_graph(files, seed, quality):
    """ComfyUI'nin resmî “HY 3D 2.0 MV” akışı: açı fotoğrafları → CLIP görüntü kodlama → çok açılı koşullama →
    örnekleme → voksel → ağ → GLB. files: {'front': dosya, 'left': …} (ComfyUI/input içindeki adlar)."""
    g = {
        '1': comfy_node('ImageOnlyCheckpointLoader', ckpt_name=HY3D_MV_NAME),
        '2': comfy_node('ModelSamplingAuraFlow', model=['1', 0], shift=1.0),
        '4': comfy_node('EmptyLatentHunyuan3Dv2', resolution=3072, batch_size=1),
    }
    cond = {}
    for i, key in enumerate(('front', 'left', 'back', 'right')):
        if not files.get(key):
            continue
        g['L' + str(i)] = comfy_node('LoadImage', image=files[key])
        g['C' + str(i)] = comfy_node('CLIPVisionEncode', clip_vision=['1', 1], image=['L' + str(i), 0], crop='none')
        cond[key] = ['C' + str(i), 0]
    g['3'] = comfy_node('Hunyuan3Dv2ConditioningMultiView', **cond)
    g['5'] = comfy_node('KSampler', model=['2', 0], positive=['3', 0], negative=['3', 1], latent_image=['4', 0], seed=int(seed),
                        steps=30 if quality == 'high' else 20, cfg=7.5, sampler_name='euler', scheduler='normal', denoise=1.0)
    g['6'] = comfy_node('VAEDecodeHunyuan3D', samples=['5', 0], vae=['1', 2], num_chunks=8000, octree_resolution=384 if quality == 'high' else 256)
    g['7'] = comfy_node('VoxelToMesh', voxel=['6', 0], algorithm='surface net', threshold=0.6)
    g['8'] = comfy_node('SaveGLB', mesh=['7', 0], filename_prefix='mesh/StudioDrive3D')
    return g


def run_3d_mv_job(bridge, job, views):
    """Çok açılı 3D: geometri ComfyUI'de (Hunyuan3D-2mv) üretilir, doku mevcut hy3d boyama aşamasıyla eklenir."""
    job_id = job['id']
    quality = job.get('quality') if job.get('quality') in ('draft', 'high') else 'high'
    seed = int(job.get('seed') or 42)
    job_dir = os.path.join('/Volumes/StudioAI/AI/3D-Studio/jobs', job_id)
    os.makedirs(job_dir, exist_ok=True)
    os.makedirs(COMFY_INPUT, exist_ok=True)
    raw_mesh = os.path.join(job_dir, 'Geometri.glb')
    out_glb = os.path.join(job_dir, 'Dokulu-Model.glb')
    notes, tmp, files = [], [], {}
    started = time.monotonic()
    try:
        items = []
        for key in ('front', 'left', 'back', 'right'):
            data, ext = _decode_data_uri(views.get(key) or '', ('image/',))
            if not data:
                continue
            src = _tmp_path(ext); tmp.append(src)
            with open(src, 'wb') as f:
                f.write(data)
            name = 'sd3d_%s_%s.png' % (job_id[:10], key)
            files[key] = name
            items.append({'src': src, 'dest': os.path.join(COMFY_INPUT, name)})
            tmp.append(os.path.join(COMFY_INPUT, name))
        log('Çok açılı 3D:', job_id[:8], quality, '+'.join(files))
        ollama_unload_all()
        r = _wait_tool(bridge, job_id, TOOLS_PY, {'tool': 'prep3d', 'items': items}, 900)
        if r is None:
            return
        caps = comfy_caps(force=True)
        if not caps['online']:
            raise RuntimeError('ComfyUI çalışmıyor.')
        pid = comfy_submit(build_hy3d_mv_graph(files, seed, quality), caps)
        mesh_file = None
        try:
            got = comfy_wait(bridge, job_id, pid, 40 * 60, keys=('3d', 'result', 'meshes', 'files'))
            if got is None:
                return
            mesh_file = os.path.join(COMFY_OUTPUT, got[1], got[0])
        except RuntimeError as e:
            if 'çıktı üretmeden' not in str(e):
                raise
        if not mesh_file or not os.path.isfile(mesh_file):
            # Çıktı anahtarı sürüme göre değişebilir: klasördeki en yeni dosyayı al.
            mdir = os.path.join(COMFY_OUTPUT, 'mesh')
            cands = sorted((os.path.join(mdir, n) for n in os.listdir(mdir) if n.startswith('StudioDrive3D') and n.endswith('.glb')), key=os.path.getmtime) if os.path.isdir(mdir) else []
            if not cands or os.path.getmtime(cands[-1]) < time.time() - 45 * 60:
                raise RuntimeError('ComfyUI 3D ağ dosyası üretmedi.')
            mesh_file = cands[-1]
        shutil.copyfile(mesh_file, raw_mesh)
        comfy_free()
        textured = False
        shape_w, paint_w, full = hy3d_weights()
        if paint_w and os.path.isfile(HY3D_BIN):
            cmd = [HY3D_BIN, 'paint', raw_mesh, os.path.join(COMFY_INPUT, files['front']), '-o', out_glb, '--weights', paint_w, '--model', 'rgb'] + \
                  (['--steps', '25', '--res', '512', '--tex', '4096'] if quality == 'high' else ['--steps', '15', '--res', '512', '--tex', '2048', '--no-superres'])
            p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            t0 = time.monotonic(); err = ''
            while True:
                try:
                    o, _ = p.communicate(timeout=6); err = (o or '')[-200:]
                    break
                except subprocess.TimeoutExpired:
                    if time.monotonic() - t0 > 30 * 60:
                        p.kill(); p.communicate(); err = 'zaman aşımı'
                        break
                    if keepalive(bridge, job_id):
                        p.kill(); p.communicate()
                        raise JobCancelled()
            textured = p.returncode == 0 and os.path.isfile(out_glb)
            if not textured:
                notes.append('Doku (renk) aşaması bu ağda çalışmadı; dokusuz geometri gönderildi. Ayrıntı: ' + err[-160:])
        else:
            notes.append('Doku ağırlıkları bulunamadı; dokusuz geometri gönderildi.')
        elapsed = round(time.monotonic() - started, 1)
        meta = {'quality': quality, 'textured': textured, 'seed': str(seed), 'multiview': '+'.join(files)}
        result = _glb_result(out_glb if textured else raw_mesh, elapsed, False, notes, meta)
        send_result(bridge, job_id, json.dumps(result))
        log('Çok açılı 3D hazır:', result['path'], f'({elapsed}s)')
    except JobCancelled:
        log('3D üretimi durduruldu:', job_id[:8])
    except Exception as e:
        log('Çok açılı 3D hatası:', e)
        bridge.call({'action': 'chunk', 'id': job_id, 'text': '', 'done': True, 'error': ('Çok açılı 3D üretilemedi: ' + str(e))[:300]})
    finally:
        for p in tmp:
            try:
                os.unlink(p)
            except Exception:
                pass


THUMB_CACHE = {}

FFMPEG_PATHS = ('/Volumes/StudioAI/AI/Tools/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg')


def ffmpeg_bin():
    for p in FFMPEG_PATHS:
        if os.path.isfile(p) and os.access(p, os.X_OK):
            return p
    return shutil.which('ffmpeg')


def _video_frame(filepath):
    """Videonun ~1. saniyesindeki kare; galeride video küçük resmi olarak kullanılır (ffmpeg, yoksa PyAV)."""
    from PIL import Image
    import io
    ff = ffmpeg_bin()
    if ff:
        for ss in ('1', '0'):
            r = subprocess.run([ff, '-v', 'error', '-ss', ss, '-i', filepath, '-frames:v', '1', '-vf', 'scale=480:-2',
                                '-f', 'image2pipe', '-vcodec', 'mjpeg', '-'], capture_output=True, timeout=30)
            if r.returncode == 0 and r.stdout:
                return Image.open(io.BytesIO(r.stdout))
    import av
    with av.open(filepath) as c:
        st = c.streams.video[0]
        try:
            if st.duration and st.time_base and float(st.duration * st.time_base) > 1.5:
                c.seek(int(1 / st.time_base), stream=st)
        except Exception:
            pass
        for frame in c.decode(st):
            return frame.to_image()
    raise RuntimeError('kare okunamadı')


def _cli_jpeg(filepath, edge, quality=78):
    """Pillow olmadan küçük JPEG: görseller için macOS'un yerleşik sips aracı, videolar için ffmpeg.
    Arka plan ajanı sistem Python'u ile çalışır ve orada Pillow kurulu olmayabilir (2.13.1)."""
    low = filepath.lower()
    if low.endswith(('.mp4', '.mov', '.webm', '.m4v')):
        ff = ffmpeg_bin()
        if not ff:
            return None
        for ss in ('1', '0'):
            r = subprocess.run([ff, '-v', 'error', '-ss', ss, '-i', filepath, '-frames:v', '1', '-vf', f'scale={edge}:-2',
                                '-q:v', '5', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-'], capture_output=True, timeout=30)
            if r.returncode == 0 and r.stdout:
                return r.stdout
        return None
    sips = '/usr/bin/sips'
    if not os.path.isfile(sips):
        return None
    if low.endswith('.svg'):
        # SVG: macOS Hızlı Bakış küçük resmi (qlmanage) → PNG → aşağıda sips ile JPEG.
        qdir = tempfile.mkdtemp(prefix='sd-ql-')
        try:
            subprocess.run(['/usr/bin/qlmanage', '-t', '-s', str(int(edge) * 2), '-o', qdir, filepath], capture_output=True, timeout=25)
            png = os.path.join(qdir, os.path.basename(filepath) + '.png')
            if not os.path.isfile(png):
                return None
            return _cli_jpeg(png, edge, quality)
        finally:
            shutil.rmtree(qdir, ignore_errors=True)
    out = os.path.join(tempfile.gettempdir(), 'sd-thumb-' + uuid.uuid4().hex + '.jpg')
    try:
        r = subprocess.run([sips, '-s', 'format', 'jpeg', '-s', 'formatOptions', str(quality), '-Z', str(int(edge)), filepath, '--out', out],
                           capture_output=True, timeout=30)
        if r.returncode == 0 and os.path.isfile(out):
            with open(out, 'rb') as f:
                return f.read()
    finally:
        try:
            os.unlink(out)
        except Exception:
            pass
    return None


def _image_size_cli(filepath):
    try:
        r = subprocess.run(['/usr/bin/sips', '-g', 'pixelWidth', '-g', 'pixelHeight', filepath], capture_output=True, text=True, timeout=10)
        w = re.search(r'pixelWidth:\s*(\d+)', r.stdout)
        h = re.search(r'pixelHeight:\s*(\d+)', r.stdout)
        return (int(w.group(1)), int(h.group(1))) if w and h else None
    except Exception:
        return None


def get_thumbnail_b64(filepath, mtime):
    key = (filepath, mtime)
    if key in THUMB_CACHE:
        return THUMB_CACHE[key]
    b64 = None
    try:
        from PIL import Image, ImageOps
        import io
        Image.MAX_IMAGE_PIXELS = None  # 4K/8K büyütmeler de küçük resim alsın
        im = _video_frame(filepath) if filepath.lower().endswith(('.mp4', '.mov', '.webm', '.m4v')) else Image.open(filepath)
        try:
            im.draft('RGB', (440, 440))  # JPEG'leri hızlı küçült
        except Exception:
            pass
        im = ImageOps.exif_transpose(im)
        im.thumbnail((320, 320))
        if im.mode in ('RGBA', 'LA', 'P'):
            im = im.convert('RGBA')
            bg = Image.new('RGB', im.size, (18, 20, 26))
            bg.paste(im, mask=im.split()[-1])
            im = bg
        buf = io.BytesIO()
        im.convert('RGB').save(buf, format='JPEG', quality=72)
        b64 = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode('ascii')
    except Exception as e:
        try:
            jpg = _cli_jpeg(filepath, 320, 72)
        except Exception:
            jpg = None
        if jpg:
            b64 = "data:image/jpeg;base64," + base64.b64encode(jpg).decode('ascii')
        else:
            log('Küçük resim üretilemedi:', os.path.basename(filepath), str(e)[:120])
    THUMB_CACHE[key] = b64  # başarısızlık da önbelleğe alınır; her yoklamada yeniden denenmez
    if len(THUMB_CACHE) > 600:
        for k in list(THUMB_CACHE)[:200]:
            THUMB_CACHE.pop(k, None)
    return b64


CHUNK_BYTES = 3 * 1024 * 1024


def send_result(bridge, job_id, text):
    """Büyük sonuçları (tam çözünürlüklü PNG, video, GLB) 3 MB'lık parçalarla gönderir; hosting'in istek sınırına takılmaz."""
    if len(text) <= CHUNK_BYTES:
        return bridge.call({'action': 'chunk', 'id': job_id, 'text': text, 'done': True}, timeout=120)
    total = len(text)
    for i in range(0, total, CHUNK_BYTES):
        part = text[i:i + CHUNK_BYTES]
        last = i + CHUNK_BYTES >= total
        r = bridge.call({'action': 'chunk', 'id': job_id, 'text': part, 'done': last, 'append': i > 0}, timeout=120)
        if isinstance(r, dict) and r.get('cancel') and not last:
            return r
    return None


def image_preview_uri(filepath, max_edge):
    """Önizleme için ekran boyutunda görsel: büyük PNG'ler (8K büyütmeler) yerine birkaç yüz KB'lık sürüm."""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        jpg = _cli_jpeg(filepath, max_edge, 90)
        if not jpg:
            raise
        return "data:image/jpeg;base64," + base64.b64encode(jpg).decode('ascii'), _image_size_cli(filepath)
    import io
    Image.MAX_IMAGE_PIXELS = None
    im = Image.open(filepath)
    w, h = im.size
    im = ImageOps.exif_transpose(im)
    if max(im.size) > max_edge:
        im.thumbnail((max_edge, max_edge), Image.LANCZOS)
    buf = io.BytesIO()
    alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
    if alpha:
        im.convert('RGBA').save(buf, format='WEBP', quality=90, method=4)
        mime = 'image/webp'
    else:
        im.convert('RGB').save(buf, format='JPEG', quality=90, optimize=True)
        mime = 'image/jpeg'
    return f"data:{mime};base64," + base64.b64encode(buf.getvalue()).decode('ascii'), (w, h)


# Ajan iş üretirken "busy" dosyası durur: güncelleme betiği işin bitmesini bekler (üretim yarıda kesilmesin).
BUSY_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'busy')
FRESH = {'v': True}   # ilk yoklamada sunucuya "yeniden başladım" der; yarıda kalan işler hemen hata ile kapanır


def _busy_mark(on):
    try:
        if on:
            open(BUSY_FILE, 'w').write(str(int(time.time())))
        elif os.path.exists(BUSY_FILE):
            os.unlink(BUSY_FILE)
    except Exception:
        pass


_WS_CACHE = {'t': 0, 'v': None}


def get_workspace_files():
    # Her yoklamada üç klasörü baştan taramak, art arda gelen küçük işleri (silme, önizleme) saniyelerce yavaşlatıyordu:
    # sonuç 8 sn önbelleğe alınır; iş bitince / silme sonrası önbellek sıfırlanır.
    now = time.time()
    # 2.14.75: klasörler sürekli taranmaz; iş bitince / dosya işlemi sonrası önbellek sıfırlanır, onun dışında 2 dk'da bir bakılır.
    if _WS_CACHE['v'] is not None and now - _WS_CACHE['t'] < 120:
        return _WS_CACHE['v']
    v = _get_workspace_files()
    _WS_CACHE['t'] = now; _WS_CACHE['v'] = v
    return v


def _get_workspace_files():
    items = []
    scanned_dirs = [
        (os.path.join(COMFY_OUTPUT, 'Studio'), 'Studio'),
        (DEFAULT_WORK_DIR, 'Workspace'),
        ('/Volumes/StudioAI/AI/3D-Studio/jobs', '3D')
    ]
    seen_names = set()
    for d, source_tag in scanned_dirs:
        if not os.path.isdir(d):
            continue
        try:
            for entry in os.scandir(d):
                if entry.name.lower().endswith('.meta.json'):
                    continue  # görselin ayar dosyası; galeride ayrı gösterilmez, görselin 'meta' alanına eklenir
                if entry.name.startswith('.') or entry.name in seen_names:
                    continue
                if source_tag == '3D' and entry.is_dir():
                    try:
                        for gf in os.scandir(entry.path):
                            if gf.name.endswith('.glb') and gf.name not in seen_names:
                                st = gf.stat()
                                seen_names.add(gf.name)
                                items.append({
                                    'name': gf.name,
                                    'path': gf.path,
                                    'category': '🧊 3D Model',
                                    'type': '3d',
                                    'is_dir': False,
                                    'size': st.st_size,
                                    'mtime': st.st_mtime,
                                    'modified': time.strftime('%d.%m.%Y %H:%M', time.localtime(st.st_mtime))
                                })
                    except Exception:
                        pass
                    continue

                st = entry.stat()
                seen_names.add(entry.name)
                ext = entry.name.split('.')[-1].lower() if '.' in entry.name else ''
                ftype = 'file'
                cat = '📄 Dosya'
                thumb = None

                if entry.is_dir():
                    ftype = 'dir'
                    cat = '📁 Klasör'
                elif ext in ('png', 'jpg', 'jpeg', 'webp', 'gif'):
                    ftype = 'image'
                    cat = '🎨 Üretilen Görsel'
                    thumb = get_thumbnail_b64(entry.path, st.st_mtime)
                elif ext in ('mp4', 'webm', 'mov'):
                    ftype = 'video'
                    cat = '🎬 Üretilen Video'
                    thumb = get_thumbnail_b64(entry.path, st.st_mtime)
                elif ext in ('m4a', 'wav', 'mp3', 'aac', 'ogg'):
                    ftype = 'audio'
                    cat = '🔊 Ses'
                elif ext == 'srt':
                    ftype = 'text'
                    cat = '💬 Altyazı'
                elif ext == 'svg':
                    try:
                        key = (entry.path, st.st_mtime)
                        if key not in THUMB_CACHE:
                            jpg = _cli_jpeg(entry.path, 320, 74)
                            THUMB_CACHE[key] = ('data:image/jpeg;base64,' + base64.b64encode(jpg).decode('ascii')) if jpg else None
                        thumb = THUMB_CACHE[key]
                    except Exception:
                        thumb = None
                elif ext in ('glb', 'gltf', 'obj', 'fbx'):
                    ftype = '3d'
                    cat = '🧊 3D Model'
                elif ext == 'pdf':
                    ftype = 'pdf'
                    cat = '📕 PDF Belge'
                elif ext in ('js', 'py', 'php', 'html', 'htm', 'css', 'ts', 'sh', 'json'):
                    ftype = 'code'
                    cat = '💻 Yerel Proje / Kod'

                item_obj = {
                    'name': entry.name,
                    'path': entry.path,
                    'category': cat,
                    'type': ftype,
                    'is_dir': entry.is_dir(),
                    'size': st.st_size,
                    'mtime': st.st_mtime,
                    'modified': time.strftime('%d.%m.%Y %H:%M', time.localtime(st.st_mtime))
                }
                meta_file = entry.path + '.meta.json'
                if os.path.isfile(meta_file):
                    try:
                        with open(meta_file, 'r', encoding='utf-8') as mf:
                            item_obj['meta'] = json.load(mf)
                    except Exception:
                        pass
                if thumb:
                    item_obj['thumb'] = thumb

                items.append(item_obj)
        except Exception as e:
            log('Dizin okuma uyarısı:', d, e)

    items.sort(key=lambda x: x.get('mtime', 0), reverse=True)
    return items[:100]


def run_read_file(bridge, job):
    filename = os.path.basename(job.get('filename') or '')
    candidates = [
        os.path.join(DEFAULT_WORK_DIR, filename),
        os.path.join(COMFY_OUTPUT, 'Studio', filename),
        os.path.join(COMFY_OUTPUT, filename)
    ]
    filepath = next((p for p in candidates if os.path.isfile(p)), None)
    try:
        if not filepath:
            raise FileNotFoundError(f"Dosya bulunamadı: {filename}")
        ext = filename.split('.')[-1].lower()
        try:
            preview = max(0, min(4096, int(job.get('preview') or 0)))
        except Exception:
            preview = 0
        if ext in ('png', 'jpg', 'jpeg', 'webp', 'gif'):
            data_uri, dims = None, None
            if preview and ext != 'gif':
                try:
                    data_uri, dims = image_preview_uri(filepath, preview)
                except Exception as e:
                    log('Önizleme küçültülemedi, dosyanın kendisi gönderiliyor:', str(e)[:120])
            if not data_uri:
                with open(filepath, 'rb') as f:
                    b64 = base64.b64encode(f.read()).decode('ascii')
                mime = 'image/png' if ext == 'png' else ('image/jpeg' if ext == 'jpg' else f"image/{ext}")
                data_uri = f"data:{mime};base64,{b64}"
            res_obj = {'type': 'read-local', 'file_type': 'image', 'filename': filename, 'content': f"[Görsel: {filename} ({filepath})]", 'image': data_uri, 'path': filepath}
            if dims:
                res_obj.update(preview=True, width=dims[0], height=dims[1])
        elif ext in ('mp4', 'webm', 'mov'):
            with open(filepath, 'rb') as f:
                b64 = base64.b64encode(f.read()).decode('ascii')
            mime = 'video/mp4' if ext == 'mp4' else ('video/webm' if ext == 'webm' else 'video/quicktime')
            data_uri = f"data:{mime};base64,{b64}"
            res_obj = {'type': 'read-local', 'file_type': 'video', 'filename': filename, 'content': f"[Video: {filename} ({filepath})]", 'video': data_uri, 'path': filepath}
        elif ext in ('m4a', 'wav', 'mp3', 'aac', 'ogg'):
            with open(filepath, 'rb') as f:
                b64 = base64.b64encode(f.read()).decode('ascii')
            mime = {'m4a': 'audio/mp4', 'wav': 'audio/wav', 'mp3': 'audio/mpeg', 'aac': 'audio/aac', 'ogg': 'audio/ogg'}[ext]
            res_obj = {'type': 'read-local', 'file_type': 'audio', 'filename': filename, 'content': f"[Ses: {filename} ({filepath})]",
                       'audio': f"data:{mime};base64,{b64}", 'path': filepath}
        elif ext in ('glb', 'gltf'):
            with open(filepath, 'rb') as f:
                b64 = base64.b64encode(f.read()).decode('ascii')
            data_uri = f"data:model/gltf-binary;base64,{b64}"
            res_obj = {'type': 'read-local', 'file_type': '3d', 'filename': filename, 'content': f"[3D Model: {filename} ({filepath})]", 'glb': data_uri, 'path': filepath}
        elif ext == 'pdf':
            with open(filepath, 'rb') as f:
                b64 = base64.b64encode(f.read()).decode('ascii')
            data_uri = f"data:application/pdf;base64,{b64}"
            res_obj = {'type': 'read-local', 'file_type': 'pdf', 'filename': filename, 'content': f"[PDF Belge: {filename} ({filepath})]", 'pdf': data_uri, 'path': filepath}
        else:
            with open(filepath, 'r', encoding='utf-8', errors='replace') as f:
                content = f.read(500000)
            res_obj = {'type': 'read-local', 'file_type': 'text', 'filename': filename, 'content': content, 'path': filepath}
        send_result(bridge, job['id'], json.dumps(res_obj))
    except Exception as e:
        bridge.call({'action': 'chunk', 'id': job['id'], 'text': '', 'done': True, 'error': str(e)})


def run_delete_file(bridge, job):
    names = [os.path.basename(str(n)) for n in (job.get('filenames') or []) if n]
    if len(names) > 1:
        # Toplu silme: tek iş, tek yanıt (her dosya için ayrı iş + ayrı yoklama yavaştı).
        tot = []; errs = []
        for n in names:
            sub = dict(job); sub['filename'] = n; sub['filenames'] = []
            r = _delete_files(sub)
            tot += r['deleted']; errs += r['errors']
        _WS_CACHE['t'] = 0
        log('Toplu silme:', len(names), 'dosya,', len(tot), 'konum silindi')
        bridge.call({'action': 'chunk', 'id': job['id'], 'text': json.dumps({'deleted': tot, 'errors': errs, 'count': len(names), 'msg': f'{len(names)} dosya işlendi'}), 'done': True})
        return
    res = _delete_files(job)
    _WS_CACHE['t'] = 0
    bridge.call({'action': 'chunk', 'id': job['id'], 'text': json.dumps(res), 'done': True})


def _delete_files(job):
    filename = os.path.basename(job.get('filename') or (job.get('filenames') or [''])[0] or '')
    target = job.get('target') or 'all'
    log('Dosya silme isteği:', filename, target)
    deleted = []
    errors = []
    candidates = []
    # basename('..') yine '..' döner: üst klasörün tamamı silinirdi. ComfyUI çıktı kökündeki klasörler (ör. Studio) de silinmez.
    if filename.strip() in ('', '.', '..') or '\\' in filename or '\0' in filename:
        return {'deleted': [], 'errors': ['Geçersiz dosya adı.'], 'filename': filename, 'msg': 'Geçersiz dosya adı.'}
    if target in ('workspace', 'all'):
        candidates.append(os.path.join(DEFAULT_WORK_DIR, filename))
    if target in ('comfy', 'all'):
        candidates.append(os.path.join(COMFY_OUTPUT, 'Studio', filename))
        candidates.append(os.path.join(COMFY_OUTPUT, filename))
    if target in ('3d', 'all'):
        jobs_dir = '/Volumes/StudioAI/AI/3D-Studio/jobs'
        if os.path.isdir(jobs_dir):
            for match in glob.glob(os.path.join(glob.escape(jobs_dir), '*', glob.escape(filename))):
                candidates.append(match)
            cand_dir = os.path.join(jobs_dir, filename)
            if os.path.isdir(cand_dir):
                candidates.append(cand_dir)

    for p in candidates:
        try:
            if os.path.isfile(p):
                os.remove(p)
                deleted.append(p)
                log('Silindi:', p)
                side = p + '.meta.json'
                if os.path.isfile(side):
                    os.remove(side)
                    deleted.append(side)
            elif os.path.isdir(p) and not os.path.islink(p) and os.path.dirname(p) != COMFY_OUTPUT.rstrip('/'):
                shutil.rmtree(p)
                deleted.append(p)
                log('Silindi:', p)
        except Exception as e:
            errors.append(f"{p}: {e}")

    msg = f"Silindi: {len(deleted)} konum" if deleted else "Dosya bulunamadı veya zaten silinmiş."
    return {'deleted': deleted, 'errors': errors, 'filename': filename, 'msg': msg}


QUICK_JOBS = ('save-local', 'read-local', 'delete-local')
HEAVY = {'t': None}


def run_quick_job(bridge, job):
    jtype = job.get('type')
    try:
        if jtype == 'save-local':
            run_save_file(bridge, job)
        elif jtype == 'read-local':
            run_read_file(bridge, job)
        else:
            run_delete_file(bridge, job)
    except Exception as e:
        log('Dosya işi hatası:', e)


def run_heavy_job(bridge, job, models):
    """Üretim işleri ayrı iş parçacığında: ana döngü bu sırada yoklamaya ve hızlı dosya işlerine devam eder."""
    jtype = job.get('type') or 'chat'
    try:
        if jtype == 'image':
            run_image_job(bridge, job)
        elif jtype == 'video':
            run_video_job(bridge, job)
        elif jtype == 'enhance-prompt':
            run_enhance_prompt_job(bridge, job)
        elif jtype == 'generate-3d':
            run_3d_job(bridge, job)
        elif jtype == 'audio':
            run_audio_job(bridge, job)
        elif job.get('model') in models:
            run_job(bridge, job)
        else:
            bridge.call({'action': 'chunk', 'id': job['id'], 'text': '', 'done': True, 'error': 'Model bu bilgisayarda yok.'})
    except Exception as e:
        log('İş hatası:', e)
        try:
            bridge.call({'action': 'chunk', 'id': job['id'], 'text': '', 'done': True, 'error': str(e)[:300]})
        except Exception:
            pass


_MC = {'t': 0, 'models': [], 'caps': {}}
_WS_SENT = {'sig': None, 't': 0.0}


def main():
    cfg = load_config()
    server = cfg.get('server') or os.environ.get('STUDIODRIVE_SERVER', 'https://drive.example.com')
    if not server.startswith('https://'):
        log('Sunucu adresi https:// ile başlamalı.')
        sys.exit(2)
    # config.json'daki 'models' kurulum anındaki Ollama listesidir; sonradan indirilen modeller (gemma4, gemma3…) sitede
    # görünmüyordu. Liste yalnız 'models_locked': true ise sınırlayıcıdır.
    allow = cfg.get('models') if (cfg.get('models_locked') and isinstance(cfg.get('models'), list)) else None
    # Tek kopya: ikinci bir ajan aynı anda çalışırsa sunucuya sırayla farklı bilgi gönderir (galeri küçük resimleri gidip gelir)
    # ve işleri kapışır. Kilit alınamazsa bu kopya çıkar.
    try:
        import fcntl
        lock_dir = os.path.expanduser('~/Library/Application Support/StudioDrive-AI')
        os.makedirs(lock_dir, exist_ok=True)
        _lock = open(os.path.join(lock_dir, 'agent.lock'), 'w')
        fcntl.flock(_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        _lock.write(str(os.getpid())); _lock.flush()
        globals()['_AGENT_LOCK'] = _lock
    except BlockingIOError:
        log('Başka bir StudioDrive AI ajanı zaten çalışıyor; bu kopya kapanıyor.')
        sys.exit(0)
    except Exception as e:
        log('Tek kopya kilidi kurulamadı:', e)
    bridge = Bridge(server, load_key())
    log('StudioDrive AI ajanı', VERSION, 'başladı →', server)
    try:
        import model_watch
        model_watch.start(_ollama_names, log)  # haftalık model güncelleme denetimi (yalnız bildirir, indirmez)
    except Exception as e:
        log('Model güncelleme denetimi başlatılamadı:', e)
    backoff = 1
    while True:
        try:
            # Model listesi ve yetenek raporu pahalı: her yoklamada değil, 12 sn'de bir (ya da ağır iş bitince) yenilenir.
            refresh_cloud_models()
            refresh_balances()
            if time.time() - _MC['t'] > 12 or FRESH['v']:
                try:
                    _MC['models'] = installed_models(allow)
                except Exception:
                    _MC['models'] = []
                try:
                    _MC['caps'] = caps_summary()
                except Exception as ce:
                    log('Yetenek raporu hazırlanamadı:', ce)
                    _MC['caps'] = {'agent': VERSION}
                _MC['t'] = time.time()
            models, caps = _MC['models'], _MC['caps']
            busy = bool(HEAVY['t'] and HEAVY['t'].is_alive())
            _busy_mark(busy or cloud_busy() > 0)   # güncelleme betiği bulut işi sürerken de beklesin; sunucuya yalnız yerel meşguliyet bildirilir
            # 2.14.75: çalışma alanı (küçük resimlerle ~2 MB) yalnız değişince gönderilir (güvenlik için 30 dk'da bir); arada 'ws_same'.
            # Üretim / bulut işi bitince klasör taraması hemen yenilenir.
            _alive = bool(HEAVY['t'] and HEAVY['t'].is_alive()); _cb = cloud_busy()
            if (_WS_SENT.get('alive') and not _alive) or _cb < _WS_SENT.get('cb', 0):
                _WS_CACHE['t'] = 0
            if _cb < _WS_SENT.get('cb', 0):
                refresh_balances(force=True)   # hesap işi bitti: kalan krediyi yenile
            _WS_SENT['alive'] = _alive; _WS_SENT['cb'] = _cb
            ws = get_workspace_files()
            ws_sig = (len(ws), hash(tuple((f.get('name'), f.get('size'), f.get('mtime'), bool(f.get('thumb'))) for f in ws)))
            poll = {'action': 'poll', 'models': models, 'caps': caps, 'busy': busy, 'fresh': FRESH['v']}
            if ws_sig != _WS_SENT['sig'] or time.time() - _WS_SENT['t'] > 1800 or FRESH['v']:
                poll['workspace'] = ws
            else:
                poll['ws_same'] = True
            r = bridge.call(poll, timeout=20)
            if 'workspace' in poll:
                _WS_SENT['sig'] = ws_sig; _WS_SENT['t'] = time.time()
            FRESH['v'] = False
            backoff = 1
            job = r.get('job')
            if job:
                jtype = job.get('type') or 'chat'
                if jtype in QUICK_JOBS:
                    # Önizleme / indirme / silme: üretim sürerken de hemen yapılır.
                    run_quick_job(bridge, job)
                    _WS_CACHE['t'] = 0
                elif jtype in ('image', 'video') and job.get('engine') in CLOUD_ENGINES:
                    # Bulut hesabı işi (Higgsfield / TopView): yerel sırayı tutmaz, kendi iş parçacığında koşar.
                    start_cloud_job(bridge, job, models)
                else:
                    if HEAVY['t'] and HEAVY['t'].is_alive():
                        HEAVY['t'].join()          # eski köprü meşgulken ağır iş verirse sırayla yap
                    t = threading.Thread(target=run_heavy_job, args=(bridge, job, models), daemon=True)
                    HEAVY['t'] = t
                    t.start()
                    _busy_mark(True)
        except urllib.error.HTTPError as e:
            if e.code == 401:
                log('Anahtar reddedildi (401).')
                time.sleep(60)
            elif e.code == 429:
                time.sleep(120)
            else:
                log('Sunucu hatası', e.code)
                time.sleep(min(30, backoff))
                backoff *= 2
        except Exception as e:
            log('Bağlantı hatası:', e)
            time.sleep(min(30, backoff))
            backoff *= 2


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
