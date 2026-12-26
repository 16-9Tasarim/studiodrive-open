"""Bounded video thumbnails, compatible proxies and HTTP byte-range streaming."""
import hashlib, threading, subprocess, json, re, mimetypes,secrets,time
import cache_store,local_tools
from pathlib import Path
BASE=Path(__file__).parent
CACHE=BASE/'.cache';CACHE.mkdir(exist_ok=True)
VIDEO={'.mp4','.m4v','.mov','.webm','.mkv','.avi','.wmv','.mpg','.mpeg','.mxf','.mts','.m2ts','.ts','.flv','.3gp','.ogv','.hevc','.h265'}
LOCK=threading.RLock();LIMIT=threading.Semaphore(2);PROXIES={};DOWNLOAD_LOCKS={}
PORT=8765;INPUTS={}
def source_url(s,p):
    with LOCK:
        for k,v in list(INPUTS.items()):
            if v['expires']<time.time():INPUTS.pop(k,None)
        ticket=secrets.token_urlsafe(30);INPUTS[ticket]={'source':s,'path':p,'expires':time.time()+8*3600}
    return f'http://127.0.0.1:{PORT}/api/media-source?ticket={ticket}'
def serve_source(handler,ticket,head=False):
    d=INPUTS.get(ticket)
    if not d or d['expires']<time.time():raise ValueError('Medya kaynağı süresi doldu.')
    return stream_remote(handler,d['source'],d['path'],head=head)
def ffmpeg():
    exe=local_tools.ffmpeg()
    if not exe:raise ValueError('Video motoru henüz hazır değil.')
    return exe
def local_file(s,p):
    import server
    if s['type']=='local':return Path(p)
    # Remote cache is keyed by source modification metadata to avoid stale previews.
    meta=json.loads(server.run(['rclone','lsjson',str(p),'--stat']))
    key=hashlib.sha256((str(p)+str(meta.get('ModTime'))+str(meta.get('Size'))).encode()).hexdigest()
    local=CACHE/(key+Path(str(p)).suffix)
    with LOCK:lock=DOWNLOAD_LOCKS.setdefault(key,threading.Lock())
    with lock:
        if not local.exists():
            temp=local.with_suffix(local.suffix+'.download')
            size=int(meta['Size'])
            with cache_store.reserve(temp,size) as reservation:
                proc=None
                try:
                    server.credentials.activate();proc=subprocess.Popen(['rclone','cat',str(p)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,creationflags=local_tools.NO_WINDOW);written=0
                    with temp.open('wb') as out:
                        while True:
                            block=proc.stdout.read(1024*1024)
                            if not block:break
                            if written+len(block)>size:raise ValueError('Uzak dosya aktarım sırasında değişti; yeniden deneyin.')
                            out.write(block);written+=len(block)
                    if proc.wait(timeout=20) or written!=size:raise ValueError('Uzak dosya tamamen indirilemedi.')
                    reservation.commit(local)
                finally:
                    if proc and proc.poll() is None:proc.terminate();proc.wait(timeout=10)
                    temp.unlink(missing_ok=True)
        cache_store.touch(local)
    return local
def cache_key(p):return hashlib.sha256((str(p)+str(p.stat().st_mtime_ns)+str(p.stat().st_size)).encode()).hexdigest()
def process(args,timeout):
    with LIMIT:
        p=subprocess.run([ffmpeg(),'-hide_banner','-loglevel','error','-nostdin',*args],capture_output=True,timeout=timeout,creationflags=local_tools.NO_WINDOW)
    if p.returncode:raise ValueError('Video önizlemesi oluşturulamadı. Dosya bozuk, codec desteklenmiyor veya disk alanı yetersiz olabilir.')
def thumbnail(p):
    thumb=CACHE/(cache_key(p)+'-video.jpg')
    with LOCK:lock=DOWNLOAD_LOCKS.setdefault(str(thumb),threading.Lock())
    with lock:
        if not thumb.exists():
            with cache_store.pin(p),cache_store.reserve(thumb,2_000_000):
                try:
                    for seek in ('2','0'):
                        try:process(['-protocol_whitelist','file,pipe,crypto,data','-ss',seek,'-i',str(p),'-frames:v','1','-vf','scale=640:-2','-q:v','3','-fs','2000000','-y',str(thumb)],90)
                        except ValueError:
                            if seek=='0':raise
                            continue
                        if thumb.exists() and thumb.stat().st_size:break
                    if not thumb.exists() or not thumb.stat().st_size:raise ValueError('Videodan kare okunamadı.')
                except Exception:thumb.unlink(missing_ok=True);raise
        cache_store.touch(thumb)
    return thumb
def remote_thumbnail(s,p):
    out=CACHE/(source_key(s,p)+'-video.jpg')
    with LOCK:lock=DOWNLOAD_LOCKS.setdefault(str(out),threading.Lock())
    with lock:
        if not out.exists():
            url=source_url(s,p)
            with cache_store.reserve(out,2_000_000):
                try:
                    process(['-protocol_whitelist','http,tcp','-ss','0','-i',url,'-frames:v','1','-vf','scale=640:-2','-q:v','3','-fs','2000000','-y',str(out)],120)
                    if not out.exists() or not out.stat().st_size:raise ValueError('Video karesi okunamadı.')
                except Exception:out.unlink(missing_ok=True);raise
        cache_store.touch(out)
    return out
def source_key(s,p):
    import server
    if s['type']=='local':stamp=cache_key(Path(p))
    else:
        meta=json.loads(server.run(['rclone','lsjson',str(p),'--stat']));stamp=str(meta.get('ModTime'))+str(meta.get('Size'))
    return hashlib.sha256((s['path']+'|'+str(p)+'|'+stamp).encode()).hexdigest()
def proxy_state(s,p):
    import features
    key=source_key(s,p)
    with LOCK:
        old=PROXIES.get(key)
        if old and old.get('status')=='done' and not Path(old.get('file','')).is_file():PROXIES.pop(key,None);old=None
        if old:return {k:v for k,v in old.items() if k!='file'}
        state={'status':'queued'};PROXIES[key]=state
    def work(j):
        try:
            state['status']='running';remote=s['type']=='rclone';local=source_url(s,p) if remote else Path(p);whitelist='http,tcp' if remote else 'file,pipe,crypto,data';out=CACHE/((key if remote else cache_key(local))+'-proxy.mp4');temp=out.with_suffix('.part.mp4')
            if not out.exists():
                probe=subprocess.run([ffmpeg(),'-hide_banner','-protocol_whitelist',whitelist,'-i',str(local)],capture_output=True,timeout=45,creationflags=local_tools.NO_WINDOW)
                duration=re.search(r'Duration: (\d+):(\d+):(\d+(?:\.\d+)?)',probe.stderr.decode(errors='replace'))
                seconds=sum(float(v)*m for v,m in zip(duration.groups(),(3600,60,1))) if duration else 900
                budget=max(32_000_000,int(seconds*450_000+5_000_000))
                with cache_store.pin(local),cache_store.reserve(temp,budget) as reservation:
                    try:
                        process(['-protocol_whitelist',whitelist,'-i',str(local),'-map','0:v:0','-map','0:a:0?','-vf','scale=w=min(1280\\,iw):h=-2','-c:v','libx264','-preset','veryfast','-crf','26','-maxrate','3M','-bufsize','6M','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart','-fs',str(budget-2_000_000),'-y',str(temp)],7200)
                        if temp.stat().st_size>=budget-2_000_000:raise ValueError('Video önizlemesi önbellek bütçesine sığmadı; orijinal dosyayı indirin.')
                        reservation.commit(out)
                    finally:temp.unlink(missing_ok=True)
            cache_store.touch(out)
            state.update(status='done',file=str(out))
        except Exception as e:state.update(status='error',error=str(e));raise
    job=features.queue('Uyumlu video önizlemesi oluştur',work);state['job']=job['id'];return {k:v for k,v in state.items() if k!='file'}
def proxy_file(s,p):
    key=source_key(s,p);state=PROXIES.get(key,{})
    if state.get('status')!='done':raise ValueError('Video önizlemesi henüz hazır değil.')
    return Path(state['file'])
def stream(handler,p,mime=None,head=False):
    cache_store.lease(p)
    total=p.stat().st_size;start=0;end=total-1;partial=False
    requested=handler.headers.get('Range')
    if requested:
        m=re.fullmatch(r'bytes=(\d*)-(\d*)',requested.strip())
        if not m or not (m[1] or m[2]):valid=False
        else:
            if not m[1]:start=max(0,total-int(m[2]));end=total-1
            else:start=int(m[1]);end=min(int(m[2]),total-1) if m[2] else total-1
            valid=0<=start<=end<total
        if not valid:
            handler.send_response(416);handler.send_header('Content-Range',f'bytes */{total}');handler.send_header('Content-Length','0');handler.end_headers();return
        partial=True
    handler.send_response(206 if partial else 200);handler.send_header('Content-Type',mime or mimetypes.guess_type(p.name)[0] or 'application/octet-stream');handler.send_header('Accept-Ranges','bytes');handler.send_header('Content-Length',str(max(0,end-start+1)));handler.send_header('Content-Disposition','inline');handler.send_header('X-Content-Type-Options','nosniff');handler.send_header('Cache-Control','private, no-cache')
    if partial:handler.send_header('Content-Range',f'bytes {start}-{end}/{total}')
    handler.end_headers()
    if head:return
    try:
        with cache_store.pin(p),p.open('rb') as f:
            f.seek(start);left=end-start+1
            while left>0:
                block=f.read(min(left,1024*1024))
                if not block:break
                handler.wfile.write(block);left-=len(block)
    except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
def download_remote(handler,s,p,name):
    import server
    from urllib.parse import quote
    meta=json.loads(server.run(['rclone','lsjson',str(p),'--stat']));server.credentials.activate()
    proc=subprocess.Popen(['rclone','cat',str(p)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,creationflags=local_tools.NO_WINDOW)
    try:
        handler.send_response(200);handler.send_header('Content-Type',mimetypes.guess_type(name)[0] or 'application/octet-stream');handler.send_header('Content-Length',str(meta['Size']));handler.send_header('Content-Disposition',"attachment; filename*=UTF-8''"+quote(name));handler.end_headers()
        while True:
            block=proc.stdout.read(1024*1024)
            if not block:break
            handler.wfile.write(block)
    except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
    finally:
        if proc.poll() is None:proc.terminate()
        proc.wait(timeout=20)
def stream_remote(handler,s,p,head=False):
    import server
    meta=json.loads(server.run(['rclone','lsjson',str(p),'--stat']));total=int(meta['Size']);start=0;end=total-1;partial=False
    requested=handler.headers.get('Range')
    if requested:
        m=re.fullmatch(r'bytes=(\d*)-(\d*)',requested.strip())
        valid=bool(m and (m[1] or m[2]))
        if valid:
            start=int(m[1]) if m[1] else max(0,total-int(m[2]));end=min(int(m[2]),total-1) if m[1] and m[2] else total-1;valid=0<=start<=end<total
        if not valid:handler.send_response(416);handler.send_header('Content-Range',f'bytes */{total}');handler.send_header('Content-Length','0');handler.end_headers();return
        partial=True
    handler.send_response(206 if partial else 200);handler.send_header('Content-Type',mimetypes.guess_type(str(p))[0] or 'video/mp4');handler.send_header('Accept-Ranges','bytes');handler.send_header('Content-Length',str(max(0,end-start+1)));handler.send_header('Cache-Control','private, no-cache')
    if partial:handler.send_header('Content-Range',f'bytes {start}-{end}/{total}')
    handler.end_headers()
    if head:return
    server.credentials.activate();proc=subprocess.Popen(['rclone','cat',str(p),'--offset',str(start),'--count',str(max(0,end-start+1)),'--timeout','60s','--contimeout','15s'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,creationflags=local_tools.NO_WINDOW)
    try:
        left=end-start+1
        while left>0:
            block=proc.stdout.read(min(left,1024*1024))
            if not block:break
            handler.wfile.write(block);left-=len(block)
    except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
    finally:
        if proc.poll() is None:proc.terminate()
        proc.wait(timeout=20)
