import os, json, secrets, hashlib, shutil, subprocess, tempfile, mimetypes, sys
if __name__=='__main__': sys.modules['server']=sys.modules[__name__]
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, quote
from datetime import datetime

BASE=Path(__file__).parent
for exe in (BASE/'tools').glob('**/rclone.exe'):
    os.environ['PATH']=str(exe.parent)+os.pathsep+os.environ['PATH']
DATA=BASE/'Dosyalar'; DATA.mkdir(exist_ok=True)
CACHE=BASE/'.cache'; CACHE.mkdir(exist_ok=True)
CONFIG=BASE/'connections.json'
TOKEN=secrets.token_urlsafe(32)
import nas_discovery, local_tools
import features, credentials, media_support, desktop_support, cache_store, search_support, file_operations, archive_support, trash_lifecycle, html_preview, vector_support
credentials.activate()
if os.environ.get('STUDIO_ACCESS_TOKEN'):TOKEN=os.environ['STUDIO_ACCESS_TOKEN']
else:
    settings=credentials.load();settings['STUDIO_ACCESS_TOKEN']=TOKEN;credentials.save(settings)
def sources():
    return json.loads(CONFIG.read_text('utf-8')) if CONFIG.exists() else [{'name':'Bilgisayarım','path':str(DATA),'type':'local'}]
def modified_stamp(value):
    try:return datetime.fromisoformat(value.replace('Z','+00:00')).timestamp()
    except (ValueError,OSError,OverflowError):return 0
def run(args):
    if args and args[0]=='rclone':credentials.activate()
    timeout=45 if len(args)>1 and args[1] in ('lsjson','lsd','size') else 14400
    p=subprocess.run(args,capture_output=True,timeout=timeout,creationflags=local_tools.NO_WINDOW)
    if p.returncode: raise ValueError(p.stderr.decode(errors='replace')[-600:])
    return p.stdout
def target(q):
    s=sources()[int(q.get('source',['0'])[0])]; rel=q.get('path',[''])[0].replace('\\','/').strip('/')
    if any(p in ('..','.') for p in rel.split('/')): raise ValueError('Geçersiz yol')
    if s['type']=='rclone': return s,s['path'].rstrip('/')+('/'+rel if rel else '')
    root=Path(s['path']).resolve(); p=(root/rel).resolve()
    if not p.is_relative_to(root): raise ValueError('Geçersiz yol')
    return s,p
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def send(self,data,status=200,mime='application/json; charset=utf-8'):
        if not isinstance(data,bytes): data=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status); self.send_header('Content-Type',mime); self.send_header('Content-Length',str(len(data))); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('X-Frame-Options','SAMEORIGIN'); self.send_header('Referrer-Policy','no-referrer'); self.end_headers(); self.wfile.write(data)
    def auth(self):
        self.device=None
        if ('studio='+TOKEN) in self.headers.get('Cookie','').split('; '):return True
        self.device=desktop_support.authenticate(self.headers.get('Authorization',''))
        allowed={'/api/desktop-sources','/api/desktop-begin','/api/desktop-finish','/api/desktop-remove','/api/desktop-revoke','/api/upload'}
        return bool(self.device and urlparse(self.path).path in allowed)
    def do_HEAD(self):
        if urlparse(self.path).path not in ('/api/video-stream','/api/media-source'):
            self.send_response(405);self.send_header('Content-Length','0');self.end_headers();return
        self.head_only=True;self.do_GET()
    def do_GET(self):
        u=urlparse(self.path); q=parse_qs(u.query,keep_blank_values=True)
        try:
            if u.path=='/':
                if q.get('loggedout',[''])[0]=='1':
                    page='<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StudioDrive · Oturum kapatıldı</title><body style="margin:0;background:#0d1017;color:#edf0f8;font:16px Segoe UI,system-ui;display:grid;min-height:100vh;place-items:center"><main style="max-width:520px;padding:36px;background:#151a24;border:1px solid #293244;border-radius:18px"><h1>Oturum kapatıldı</h1><p>Bu tarayıcıdaki yerel StudioDrive oturumu sona erdi.</p><p>Yeniden açmak için bilgisayarınızdaki StudioDrive kısayolunu kullanın.</p><a style="color:#b4a7ff" href="/">Online StudioDrive girişine git</a></main></body></html>'
                    self.send(page.encode('utf-8'),mime='text/html; charset=utf-8');return
                key=q.get('key',[''])[0]
                if not self.auth() and not secrets.compare_digest(key,TOKEN): return self.send({'error':'Başlatma bağlantısını kullanın.'},401)
                b=(BASE/'index.html').read_bytes(); self.send_response(200); self.send_header('Set-Cookie','studio='+TOKEN+'; HttpOnly; SameSite=Strict; Path=/'); self.send_header('Content-Type','text/html; charset=utf-8'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('X-Frame-Options','SAMEORIGIN'); self.send_header('Referrer-Policy','no-referrer'); self.end_headers(); self.wfile.write(b); return
            if u.path in ('/api/html-preview','/api/html-asset'):return html_preview.serve(self,q.get('token',[''])[0],q.get('path',[None])[0])
            if u.path=='/api/media-source':return media_support.serve_source(self,q.get('ticket',[''])[0],head=getattr(self,'head_only',False))
            if not self.auth(): return self.send({'error':'Oturum gerekli'},401)
            if u.path=='/assets/logo.png':return self.send((BASE/'assets'/'logo.png').read_bytes(),mime='image/png')
            if u.path=='/downloads/StudioDrive-Windows.zip':
                data=(BASE/'downloads'/'StudioDrive-Windows.zip').read_bytes()
                self.send_response(200);self.send_header('Content-Type','application/zip');self.send_header('Content-Disposition','attachment; filename="StudioDrive-Windows.zip"');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
            if u.path=='/api/desktop-sources':return self.send([{'id':i,'name':s['name']} for i,s in enumerate(sources())])
            if u.path=='/api/trash':return self.send([r for r in features.read('trash.json',[]) if not r.get('restored')])
            if u.path=='/api/archive':return archive_support.download(self,q.get('ticket',[''])[0])
            if u.path=='/api/desktop-devices':return self.send([{k:v for k,v in d.items() if k!='hash'} for d in features.read('devices.json',[])])
            if u.path=='/studio-media.js':return self.send((BASE/'studio-media.js').read_bytes(),mime='text/javascript; charset=utf-8')
            if u.path=='/search-ui.js':return self.send((BASE/'search-ui.js').read_bytes(),mime='text/javascript; charset=utf-8')
            if u.path=='/explorer-ui.js':return self.send((BASE/'explorer-ui.js').read_bytes(),mime='text/javascript; charset=utf-8')
            if u.path=='/scope-ui.js':return self.send((BASE/'scope-ui.js').read_bytes(),mime='text/javascript; charset=utf-8')
            if u.path=='/cloud-connect.js':return self.send((BASE/'cloud-connect.js').read_bytes(),mime='text/javascript; charset=utf-8')
            if u.path=='/home-ui.js':return self.send((BASE/'home-ui.js').read_bytes(),mime='text/javascript; charset=utf-8')
            if u.path=='/neutral-theme.js':return self.send((BASE/'neutral-theme.js').read_bytes(),mime='text/javascript; charset=utf-8')
            if u.path=='/workspace-ui.js':return self.send((BASE/'workspace-ui.js').read_bytes(),mime='text/javascript; charset=utf-8')
            if u.path=='/api/search':return self.send(search_support.search(q.get('q',[''])[0],int(q['source'][0]) if q.get('source') else None,q.get('root',[''])[0],int(q['priority'][0]) if q.get('priority') else None,q.get('priority_root',[''])[0]))
            if u.path=='/api/nas-discovery': return self.send(nas_discovery.STATUS)
            if u.path=='/api/sources': return self.send(sources())
            if u.path=='/api/status': return self.send(features.status())
            if u.path=='/api/cache':return self.send(cache_store.status())
            if u.path=='/enhancements.js': return self.send((BASE/'enhancements.js').read_bytes(),mime='text/javascript; charset=utf-8')
            if u.path=='/api/mobile':
                import socket
                sock=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
                try: sock.connect(('10.255.255.255',1)); address=sock.getsockname()[0]
                finally:sock.close()
                remote=(BASE/'.remote-url').read_text('utf-8-sig').strip() if (BASE/'.remote-url').exists() else None
                return self.send({'url':f'http://{address}:{self.server.server_port}/?key={TOKEN}','remote':remote})
            s,p=target(q)
            if u.path=='/api/video-stream':
                if Path(str(p)).suffix.lower() not in media_support.VIDEO:raise ValueError('Bu dosya video değil')
                if q.get('proxy',['0'])[0]=='1':local=media_support.proxy_file(s,p);mime='video/mp4'
                elif s['type']=='rclone':return media_support.stream_remote(self,s,p,head=getattr(self,'head_only',False))
                else:local=Path(p);mime=mimetypes.guess_type(str(p))[0] or 'video/mp4'
                return media_support.stream(self,local,mime,head=getattr(self,'head_only',False))
            if u.path=='/api/list':
                if s['type']=='rclone':
                    entries=json.loads(run(['rclone','lsjson',str(p)])); rows=[{'name':e['Name'],'dir':e['IsDir'],'size':e['Size'],'modified':e['ModTime'][:10],'modified_ts':modified_stamp(e['ModTime'])} for e in entries]
                else:
                    rows=[]
                    for e in p.iterdir():
                        try: st=e.stat(); rows.append({'name':e.name,'dir':e.is_dir(),'size':st.st_size,'modified':datetime.fromtimestamp(st.st_mtime).strftime('%d.%m.%Y'),'modified_ts':st.st_mtime})
                        except OSError: pass
                return self.send(sorted(rows,key=lambda e:(not e['dir'],e['name'].casefold())))
            if u.path in ('/api/file','/api/thumb'):
                displayname=Path(str(p)).name
                if s['type']=='rclone' and u.path=='/api/file':return media_support.download_remote(self,s,p,displayname)
                if s['type']=='rclone' and u.path=='/api/thumb' and Path(str(p)).suffix.lower() in media_support.VIDEO:return self.send(media_support.remote_thumbnail(s,p).read_bytes(),mime='image/jpeg')
                if s['type']=='rclone':
                    p=media_support.local_file(s,p)
                if u.path=='/api/file':
                    self.send_response(200); self.send_header('Content-Type',mimetypes.guess_type(displayname)[0] or 'application/octet-stream'); self.send_header('Content-Length',str(p.stat().st_size)); self.send_header('Content-Disposition',"attachment; filename*=UTF-8''"+quote(displayname)); self.end_headers()
                    with p.open('rb') as f: shutil.copyfileobj(f,self.wfile)
                    return
                if p.suffix.lower() in media_support.VIDEO:return self.send(media_support.thumbnail(p).read_bytes(),mime='image/jpeg')
                key=hashlib.sha256((str(p)+str(p.stat().st_mtime_ns)).encode()).hexdigest(); thumb=CACHE/(key+'.jpg')
                if not thumb.exists():
                    from PIL import Image
                    ext=p.suffix.lower()
                    if ext in ('.pdf','.ai','.svg'):
                        import pymupdf
                        try:
                            with pymupdf.open(p) as doc:
                                page=doc[0];scale=min(1,1000/max(page.rect.width,page.rect.height,1));alpha=ext=='.svg'
                                pix=page.get_pixmap(matrix=pymupdf.Matrix(scale,scale),alpha=alpha); im=Image.frombytes('RGBA' if alpha else 'RGB',[pix.width,pix.height],pix.samples)
                        except Exception:
                            if ext!='.ai':raise
                            im=vector_support.eps_image(p)
                    elif ext=='.eps':im=vector_support.eps_image(p)
                    elif ext in ('.psd','.psb'):
                        from psd_tools import PSDImage
                        im=PSDImage.open(p).composite()
                    else: im=Image.open(p); im.load()
                    im.thumbnail((1000,1000)); bg=Image.new('RGB',im.size,'white')
                    if im.mode=='RGBA':
                        from PIL import ImageDraw
                        draw=ImageDraw.Draw(bg)
                        for y in range(0,im.height,16):
                            for x in range(0,im.width,16):draw.rectangle((x,y,x+15,y+15),fill='#8e96a4' if (x//16+y//16)%2 else '#b2b9c5')
                        bg.paste(im,mask=im.getchannel('A'))
                    else: bg.paste(im.convert('RGB'))
                    with cache_store.reserve(thumb,2_000_000):bg.save(thumb,quality=85)
                with cache_store.pin(thumb):return self.send(thumb.read_bytes(),mime='image/jpeg')
            self.send({'error':'Bulunamadı'},404)
        except Exception as e: self.send({'error':str(e)},400)
    def do_POST(self):
        try:
            if not self.auth(): return self.send({'error':'Oturum gerekli'},401)
            if self.headers.get('Origin'):
                origin=urlparse(self.headers['Origin'])
                if origin.scheme not in ('http','https') or origin.netloc!=self.headers.get('Host',''):return self.send({'error':'Origin reddedildi'},403)
            u=urlparse(self.path); q=parse_qs(u.query,keep_blank_values=True)
            if u.path=='/api/logout':
                raw=json.dumps({'ok':True}).encode();self.send_response(200);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(raw)));self.send_header('Set-Cookie','studio=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(raw);return
            if u.path=='/api/google-start':
                cloud=credentials.load().get('STUDIO_CLOUD_ACCESS_TOKEN')
                if not cloud:raise ValueError('Online Google bağlantısı kurulumu henüz tamamlanmadı.')
                return self.send({'url':os.environ.get('STUDIODRIVE_SERVER','https://drive.example.com')+'/?key='+cloud+'&connect=google','online':True})
            if u.path=='/api/cache-clear':return self.send(cache_store.clear())
            if u.path=='/api/html-prepare':
                d=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))) or b'{}');return self.send(html_preview.prepare(int(d['source']),d['path']))
            if u.path=='/api/trash-empty':return self.send(trash_lifecycle.purge(),202)
            if u.path=='/api/archive-prepare':
                d=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))) or b'{}');return self.send(archive_support.prepare(d['items']))
            if u.path=='/api/file-operation':
                d=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))) or b'{}');return self.send(file_operations.operate(d),202)
            if u.path in ('/api/desktop-pair','/api/desktop-begin','/api/desktop-finish','/api/desktop-remove','/api/desktop-revoke','/api/trash-restore','/api/video-prepare'):
                d=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))) or b'{}')
                if u.path=='/api/desktop-pair':return self.send(desktop_support.pair(d.get('label','Windows')))
                if u.path=='/api/desktop-revoke':return self.send(desktop_support.revoke(self.device['id'] if self.device else d['id']))
                if u.path=='/api/desktop-begin':return self.send(desktop_support.begin(self.device,d))
                if u.path=='/api/desktop-finish':return self.send(desktop_support.finish(self.device,d['receipt'],d.get('directories')))
                if u.path=='/api/desktop-remove':return self.send(desktop_support.remove(self.device,d),202)
                if u.path=='/api/trash-restore':return self.send(desktop_support.restore(d['id']),202)
                s,p=target(q)
                if Path(str(p)).suffix.lower() not in media_support.VIDEO:raise ValueError('Bu dosya video değil')
                return self.send(media_support.proxy_state(s,p))
            if u.path in ('/api/url-import','/api/transfer','/api/watch','/api/watch-toggle','/api/health'):
                d=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))) or b'{}')
                if u.path=='/api/url-import':return self.send(features.url_job(d),202)
                if u.path=='/api/transfer':return self.send(features.transfer(d),202)
                if u.path=='/api/watch':return self.send(features.watch_add(d))
                if u.path=='/api/health':return self.send(features.queue('Disk sağlığı kontrolü',lambda j:features.health()),202)
                rows=features.read('watches.json',[])
                for w in rows:
                    if w['id']==d['id']:w['enabled']=bool(d['enabled'])
                features.save('watches.json',rows);return self.send({'ok':True})
            if u.path=='/api/sources':
                d=json.loads(self.rfile.read(int(self.headers['Content-Length']))); name=d['name'].strip(); path=d['path'].strip(); kind=d['type']
                if kind not in ('local','rclone') or not name or not path: raise ValueError('Alanları doldurun')
                if kind=='local' and not Path(path).is_dir(): raise ValueError('Klasöre erişilemiyor. Windows ağ bağlantısını kontrol edin.')
                if kind=='rclone': run(['rclone','lsjson',path,'--dirs-only','--max-depth','1'])
                rows=sources(); rows.append({'name':name,'path':path,'type':kind}); CONFIG.write_text(json.dumps(rows,ensure_ascii=False,indent=2),'utf-8'); return self.send({'ok':True})
            if u.path=='/api/nas-rescan':return self.send(nas_discovery.scan())
            s,p=target(q)
            if u.path=='/api/upload':
                receipt_id=q.get('receipt',[''])[0]
                if self.device:desktop_support.upload_allowed(self.device,receipt_id,int(q.get('source',['0'])[0]),q.get('path',[''])[0])
                n=int(self.headers['Content-Length'])
                if s['type']=='local' and p.exists(): raise ValueError('Aynı isimde dosya var; üzerine yazılmadı.')
                with tempfile.NamedTemporaryFile(delete=False,dir=features.STAGING) as f:
                    temp=Path(f.name)
                    while n:
                        chunk=self.rfile.read(min(n,1024*1024))
                        if not chunk: raise ValueError('Yükleme tamamlanmadı')
                        f.write(chunk); n-=len(chunk)
                try:
                    if self.device:digest=desktop_support.checksum(temp);uploaded_size=temp.stat().st_size
                    if s['type']=='rclone': run(['rclone','copyto',str(temp),str(p),'--immutable'])
                    else:
                        p.parent.mkdir(parents=True,exist_ok=True)
                        with p.open('xb') as out, temp.open('rb') as inp: shutil.copyfileobj(inp,out)
                    if self.device:desktop_support.record_upload(self.device,receipt_id,q['path'][0],uploaded_size,digest)
                finally: temp.unlink(missing_ok=True)
                return self.send({'ok':True})
            if u.path=='/api/mkdir':
                if s['type']=='rclone': run(['rclone','mkdir',str(p)])
                else: p.mkdir()
                return self.send({'ok':True})
            self.send({'error':'Bulunamadı'},404)
        except Exception as e: self.send({'error':str(e)},400)
if __name__=='__main__':
    import webbrowser, socket
    port=int(os.environ.get('STUDIO_PORT','8765'))
    media_support.PORT=port
    class Server(ThreadingHTTPServer):
        # Windows would let two panels share the port; elsewhere this only allows a quick restart.
        allow_reuse_address=os.name!='nt'
    http=Server(('0.0.0.0',port),Handler)
    url=f'http://localhost:{port}/?key={TOKEN}'
    (BASE/'.session-url').write_text(url)
    print('StudioDrive başladı. Tarayıcı bağlantısı .session-url dosyasında.',flush=True)
    if not os.environ.get('STUDIO_NO_BROWSER'):webbrowser.open(url)
    nas_discovery.start()
    features.start()
    cache_store.start()
    trash_lifecycle.start()
    http.serve_forever()
