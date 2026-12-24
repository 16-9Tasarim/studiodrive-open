#!/usr/bin/env python3
"""TopView MCP bağlantısı (https://mcp.topview.ai/mcp): OAuth 2.1 + PKCE ile yetkilendirme ve araç listesini okuma.
Yalnız standart kitaplık (Python 3.9). Belirteç yalnız bu bilgisayarda, 0600 izinli dosyada saklanır; kayda YAZILMAZ.
Kullanım:  topview_mcp.py login   → tarayıcıda izin sayfasını açar, belirteci kaydeder
           topview_mcp.py tools   → araç listesini (ad, açıklama, girdi şeması) JSON olarak yazar
"""
import base64, hashlib, json, os, secrets, subprocess, sys, time, urllib.error, urllib.parse, urllib.request
import http.server as hs

MCP = 'https://mcp.topview.ai/mcp'
HOME = os.path.expanduser('~/Library/Application Support/StudioDrive-AI')
TOK = os.path.join(HOME, 'topview-mcp.json')
PORT = 43917
REDIRECT = 'http://127.0.0.1:%d/callback' % PORT
UA = {'User-Agent': 'StudioDrive-AI/1.0'}
RES = {'v': MCP}   # belirtecin bağlanacağı kaynak adı: sunucunun kendi bildirdiği değer kullanılır


def say(*a):
    print(*a, flush=True)


def http(url, data=None, headers=None, method=None, form=False):
    h = dict(UA); h.update(headers or {})
    body = None
    if data is not None:
        if form:
            body = urllib.parse.urlencode(data).encode(); h['Content-Type'] = 'application/x-www-form-urlencoded'
        else:
            body = json.dumps(data).encode(); h.setdefault('Content-Type', 'application/json')
    req = urllib.request.Request(url, data=body, headers=h, method=method or ('POST' if body is not None else 'GET'))
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, dict(r.headers), r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode('utf-8', 'replace')


def discover():
    """Yetkilendirme sunucusunun uç noktalarını bulur (RFC 9728 → RFC 8414)."""
    base = urllib.parse.urlsplit(MCP)
    origin = '%s://%s' % (base.scheme, base.netloc)
    issuers = []
    st, hd, _ = http(MCP, {'jsonrpc': '2.0', 'id': 0, 'method': 'ping'}, {'Accept': 'application/json, text/event-stream'})
    wa = hd.get('WWW-Authenticate') or hd.get('www-authenticate') or ''
    say('yetkisiz istek durumu:', st, '| WWW-Authenticate var mı:', bool(wa))
    prm = ''
    if 'resource_metadata=' in wa:
        prm = wa.split('resource_metadata=')[1].split(',')[0].strip().strip('"')
    for u in [prm, origin + '/.well-known/oauth-protected-resource/mcp', origin + '/.well-known/oauth-protected-resource']:
        if not u:
            continue
        s, _, b = http(u)
        if s == 200:
            try:
                pj = json.loads(b)
                issuers += pj.get('authorization_servers') or []
                if pj.get('resource'):
                    RES['v'] = str(pj['resource'])
                say('kaynak bilgisi:', u, '| kaynak adı:', RES['v']); break
            except Exception:
                pass
    issuers.append(origin)
    for iss in issuers:
        p = urllib.parse.urlsplit(iss); o = '%s://%s' % (p.scheme, p.netloc); path = p.path.rstrip('/')
        for u in [o + '/.well-known/oauth-authorization-server' + path, o + '/.well-known/openid-configuration' + path, iss.rstrip('/') + '/.well-known/openid-configuration']:
            s, _, b = http(u)
            if s == 200:
                try:
                    m = json.loads(b)
                    if m.get('authorization_endpoint') and m.get('token_endpoint'):
                        say('yetkilendirme sunucusu:', m.get('issuer') or iss); return m
                except Exception:
                    pass
    raise SystemExit('HATA: yetkilendirme sunucusu bilgisi bulunamadı')


def load():
    try:
        with open(TOK) as f:
            return json.load(f)
    except Exception:
        return {}


def save(d):
    os.makedirs(HOME, exist_ok=True)
    fd = os.open(TOK, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        json.dump(d, f)


def login():
    meta = discover()
    st = load()
    if not st.get('client_id'):
        reg = meta.get('registration_endpoint')
        if not reg:
            raise SystemExit('HATA: sunucu istemci kaydı uç noktası vermiyor (elle kayıt gerekir)')
        s, _, b = http(reg, {'client_name': 'StudioDrive AI', 'redirect_uris': [REDIRECT], 'grant_types': ['authorization_code', 'refresh_token'],
                             'response_types': ['code'], 'token_endpoint_auth_method': 'none'})
        if s not in (200, 201):
            raise SystemExit('HATA: istemci kaydı reddedildi (%s) %s' % (s, b[:200]))
        r = json.loads(b); st = {'client_id': r['client_id'], 'client_secret': r.get('client_secret') or ''}
        say('istemci kaydedildi')
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
    state = secrets.token_urlsafe(24)
    q = {'response_type': 'code', 'client_id': st['client_id'], 'redirect_uri': REDIRECT, 'code_challenge': challenge,
         'code_challenge_method': 'S256', 'state': state, 'resource': RES['v']}
    if meta.get('scopes_supported'):
        q['scope'] = ' '.join(meta['scopes_supported'])
    url = meta['authorization_endpoint'] + ('&' if '?' in meta['authorization_endpoint'] else '?') + urllib.parse.urlencode(q)
    got = {}

    class H(hs.BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            p = urllib.parse.urlsplit(self.path); qs = urllib.parse.parse_qs(p.query)
            if p.path == '/callback':
                got.update({k: v[0] for k, v in qs.items()})
                ok = got.get('state') == state and 'code' in got
                self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.end_headers()
                self.wfile.write(('<h2 style="font-family:sans-serif">%s</h2>' % ('StudioDrive: TopView bağlantısı tamamlandı. Bu sekmeyi kapatabilirsiniz.' if ok else 'Bağlantı tamamlanamadı.')).encode('utf-8'))
            else:
                self.send_response(404); self.end_headers()

    srv = hs.HTTPServer(('127.0.0.1', PORT), H); srv.timeout = 2
    subprocess.run(['/usr/bin/open', '-a', 'Google Chrome', url]) if os.path.isdir('/Applications/Google Chrome.app') else subprocess.run(['/usr/bin/open', url])
    say('TARAYICIDA İZİN SAYFASI AÇILDI — onay bekleniyor (en çok 10 dk)…')
    t0 = time.time()
    while 'code' not in got and 'error' not in got and time.time() - t0 < 600:
        srv.handle_request()
    srv.server_close()
    if got.get('error'):
        raise SystemExit('HATA: izin verilmedi (%s)' % got.get('error'))
    if got.get('state') != state or 'code' not in got:
        raise SystemExit('HATA: onay gelmedi (süre doldu)')
    form = {'grant_type': 'authorization_code', 'code': got['code'], 'redirect_uri': REDIRECT, 'client_id': st['client_id'], 'code_verifier': verifier, 'resource': RES['v']}
    if st.get('client_secret'):
        form['client_secret'] = st['client_secret']
    s, _, b = http(meta['token_endpoint'], form, form=True)
    if s != 200:
        raise SystemExit('HATA: belirteç alınamadı (%s)' % s)
    t = json.loads(b)
    st.update({'access_token': t['access_token'], 'refresh_token': t.get('refresh_token') or '', 'expires_at': time.time() + float(t.get('expires_in') or 3600),
               'token_endpoint': meta['token_endpoint'], 'resource': RES['v']})
    save(st)
    say('GİRİŞ TAMAM (belirteç kaydedildi; süre %s sn, yenileme belirteci %s)' % (t.get('expires_in'), 'var' if t.get('refresh_token') else 'yok'))


def token():
    st = load()
    RES['v'] = st.get('resource') or MCP
    if not st.get('access_token'):
        raise SystemExit('HATA: önce giriş yapılmalı (login)')
    if st.get('refresh_token') and time.time() > st.get('expires_at', 0) - 60:
        form = {'grant_type': 'refresh_token', 'refresh_token': st['refresh_token'], 'client_id': st['client_id'], 'resource': RES['v']}
        if st.get('client_secret'):
            form['client_secret'] = st['client_secret']
        s, _, b = http(st['token_endpoint'], form, form=True)
        if s == 200:
            t = json.loads(b)
            st.update({'access_token': t['access_token'], 'refresh_token': t.get('refresh_token') or st['refresh_token'], 'expires_at': time.time() + float(t.get('expires_in') or 3600)})
            save(st)
    return st['access_token']


class Mcp:
    def __init__(self):
        self.h = {'Authorization': 'Bearer ' + token(), 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18'}
        self.n = 0
        r, hd = self.call('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 'StudioDrive AI', 'version': '1.0'}}, True)
        sid = hd.get('Mcp-Session-Id') or hd.get('mcp-session-id')
        if sid:
            self.h['Mcp-Session-Id'] = sid
        self.info = r
        http(MCP, {'jsonrpc': '2.0', 'method': 'notifications/initialized'}, self.h)

    def call(self, method, params=None, want_headers=False):
        self.n += 1
        s, hd, b = http(MCP, {'jsonrpc': '2.0', 'id': self.n, 'method': method, 'params': params or {}}, self.h)
        if s >= 400:
            raise SystemExit('HATA: MCP %s → HTTP %s %s' % (method, s, b[:200]))
        msg = None
        if 'text/event-stream' in (hd.get('Content-Type') or hd.get('content-type') or ''):
            for line in b.splitlines():
                if line.startswith('data:'):
                    try:
                        j = json.loads(line[5:].strip())
                        if j.get('id') == self.n:
                            msg = j
                    except Exception:
                        pass
        else:
            msg = json.loads(b)
        if not msg:
            raise SystemExit('HATA: MCP %s yanıtı çözülemedi' % method)
        if msg.get('error'):
            raise SystemExit('HATA: MCP %s → %s' % (method, json.dumps(msg['error'], ensure_ascii=False)[:300]))
        return (msg.get('result'), hd) if want_headers else msg.get('result')


def tools(out_path):
    m = Mcp()
    si = (m.info or {}).get('serverInfo') or {}
    say('sunucu:', si.get('name'), si.get('version'), '| protokol:', (m.info or {}).get('protocolVersion'))
    lst, cur = [], None
    for _ in range(20):
        r = m.call('tools/list', {'cursor': cur} if cur else {})
        lst += r.get('tools') or []
        cur = r.get('nextCursor')
        if not cur:
            break
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump({'server': si, 'instructions': (m.info or {}).get('instructions'), 'tools': lst}, f, ensure_ascii=False, indent=1)
    say('ARAÇ SAYISI:', len(lst), '→', out_path)
    for t in lst:
        say(' -', t.get('name'), '|', (t.get('description') or '').replace('\n', ' ')[:110])


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[:1] == ['login']:
        login()
    elif a[:1] == ['call'] and len(a) >= 3:
        # call <araç> <json-argüman> [çıktı dosyası] — sonucu JSON olarak yazar (belirteç içermez)
        r = Mcp().call('tools/call', {'name': a[1], 'arguments': json.loads(a[2])})
        txt = json.dumps(r, ensure_ascii=False, indent=1)
        if len(a) > 3:
            with open(a[3], 'w', encoding='utf-8') as f:
                f.write(txt)
            say('yazıldı:', a[3], len(txt), 'karakter', '| isError:', (r or {}).get('isError'))
        else:
            say(txt)
    elif a[:1] == ['tools']:
        tools(a[1] if len(a) > 1 else '/Volumes/StudioAI/AI/logs/topview-araclar.json')
    else:
        print(__doc__)
