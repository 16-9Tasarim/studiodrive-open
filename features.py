"""Transfer queue, safe URL imports, folder watches and daily health checks."""
import json, os, time, threading, uuid, shutil, subprocess, tempfile, socket, ipaddress, local_tools
from pathlib import Path
from urllib.parse import urlparse, unquote, parse_qs, urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler
from concurrent.futures import ThreadPoolExecutor

BASE=Path(__file__).parent
STATE=BASE/'runtime'; STATE.mkdir(exist_ok=True)
STAGING=STATE/'transfers';STAGING.mkdir(exist_ok=True)
LOCK=threading.RLock(); POOL=ThreadPoolExecutor(max_workers=2)
def read(name,default):
    try:return json.loads((STATE/name).read_text('utf-8'))
    except (OSError,ValueError):return default
def save(name,data):
    with LOCK:
        p=STATE/(name+'.tmp');p.write_text(json.dumps(data,ensure_ascii=False,indent=2),'utf-8');os.replace(p,STATE/name)
JOBS=read('jobs.json',[])
def queue(title,fn):
    j={'id':uuid.uuid4().hex,'title':title,'status':'queued','time':time.time(),'bytes':0}
    with LOCK:JOBS.append(j);del JOBS[:-150];save('jobs.json',JOBS)
    def work():
        j['status']='running';save('jobs.json',JOBS)
        try:fn(j);j['status']='done'
        except Exception as e:j.update(status='error',error=str(e)[:500])
        save('jobs.json',JOBS)
    POOL.submit(work);return j
def public_url(url):
    u=urlparse(url)
    if u.scheme not in ('http','https') or not u.hostname or u.username or u.password:raise ValueError('Yalnızca HTTP/HTTPS indirme bağlantısı kullanın.')
    addresses=socket.getaddrinfo(u.hostname,u.port or (443 if u.scheme=='https' else 80),type=socket.SOCK_STREAM)
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):raise ValueError('Yerel/özel ağ adreslerinden bağlantı indirme kapalı.')
    return url
class Redirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        public_url(newurl);return super().redirect_request(req,fp,code,msg,headers,newurl)
def safe_name(name):
    if not name or name in ('.','..') or any(c in name for c in '\\/:*?"<>|') or name.endswith(('.',' ')):raise ValueError('Geçersiz dosya adı')
    return name
def destination(source,path):
    import server
    return server.target({'source':[str(source)],'path':[path]})
def put(local,source,path,replace=False):
    import server
    s,p=destination(source,path)
    if s['type']=='rclone':
        args=['rclone','copyto',str(local),str(p)]
        if replace:args+=['--backup-dir',s['path'].rstrip('/')+'/.StudioDrive-Versions/'+str(time.time_ns())]
        else:args+=['--immutable']
        server.run(args)
    else:
        p.parent.mkdir(parents=True,exist_ok=True)
        if replace and p.exists():
            versions=Path(s['path'])/'.StudioDrive-Versions'/str(time.time_ns());versions.mkdir(parents=True);shutil.copy2(p,versions/p.name)
        with p.open('wb' if replace else 'xb') as out,Path(local).open('rb') as inp:shutil.copyfileobj(inp,out)
def url_job(d):
    link=public_url(d['url'].strip());u=urlparse(link)
    if u.hostname in ('drive.google.com','www.drive.google.com'):
        ident=parse_qs(u.query).get('id',[''])[0]
        if '/d/' in u.path:ident=u.path.split('/d/')[1].split('/')[0]
        if ident:link='https://drive.google.com/uc?'+urlencode({'export':'download','id':ident})
    source=int(d['source']);folder=d.get('path','');destination(source,folder)
    supplied=d.get('name','').strip()
    if supplied:safe_name(supplied)
    def work(j):
        op=build_opener(Redirect());tmp=None
        try:
            with op.open(Request(link,headers={'User-Agent':'StudioDrive/2'}),timeout=60) as r:
                if 'text/html' in r.headers.get('Content-Type',''):raise ValueError('Bağlantı dosya yerine web/giriş sayfası döndürdü. Herkese açık doğrudan indirme bağlantısı gerekli; Drive onay ekranları desteklenmiyor.')
                from email.message import Message
                m=Message();m['content-disposition']=r.headers.get('Content-Disposition','')
                name=safe_name(supplied or m.get_filename() or unquote(urlparse(r.url).path.rsplit('/',1)[-1]) or 'indirilen-dosya')
                with tempfile.NamedTemporaryFile(delete=False,dir=STAGING) as f:
                    tmp=Path(f.name)
                    while True:
                        chunk=r.read(1024*1024)
                        if not chunk:break
                        f.write(chunk);j['bytes']+=len(chunk)
                        if j['bytes']>20*1024**3:raise ValueError('Tek bağlantı indirme sınırı 20 GB.')
                put(tmp,source,(folder+'/' if folder else '')+name);j['name']=name
        finally:
            if tmp:tmp.unlink(missing_ok=True)
    return queue('Bağlantıdan indir',work)
def transfer(d):
    import server
    origin=int(d['fromSource']);rel=d['fromPath'];dest=int(d['source']);folder=d.get('path','')
    s,p=destination(origin,rel);name=safe_name(rel.replace('\\','/').rstrip('/').split('/')[-1]);destination(dest,folder)
    target=(folder+'/' if folder else '')+name
    if origin==dest and (target==rel or target.startswith(rel.rstrip('/')+'/')):raise ValueError('Aynı klasöre veya kendi altına kopyalanamaz.')
    def work(j):
        if s['type']=='local' and Path(p).is_dir():raise ValueError('Klasör aktarımı için otomatik aktarım kuralı ekleyin; tek dosya kopyalayabilirsiniz.')
        local=p;tmp=None
        try:
            if s['type']=='rclone':
                fd,tmp=tempfile.mkstemp(dir=STATE);os.close(fd);server.run(['rclone','copyto',str(p),tmp]);local=tmp
            put(local,dest,target);j['bytes']=Path(local).stat().st_size
        finally:
            if tmp:Path(tmp).unlink(missing_ok=True)
    return queue('Dosya kopyala: '+name,work)
def watch_add(d):
    root=Path(d['local']).resolve()
    if not root.is_dir() or str(root).startswith('\\\\'):raise ValueError('Bu PC üzerinde var olan bir çalışma klasörü seçin.')
    if BASE.is_relative_to(root) or root.is_relative_to(BASE):raise ValueError('Program klasörü veya onu kapsayan klasör izlenemez; ayrı çalışma klasörü seçin.')
    s,p=destination(int(d['source']),d.get('path',''))
    if s['type']=='local' and (Path(p).is_relative_to(root) or root.is_relative_to(Path(p))):raise ValueError('Kaynak ve hedef iç içe olamaz.')
    rows=read('watches.json',[]);w={'id':uuid.uuid4().hex,'local':str(root),'source':int(d['source']),'path':d.get('path',''),'enabled':True,'files':{},'status':'İlk tarama bekleniyor'};rows.append(w);save('watches.json',rows);return w
def scan_watches():
    rows=read('watches.json',[])
    for w in rows:
        if not w['enabled']:continue
        try:
            root=Path(w['local'])
            if not root.is_dir():raise ValueError('Çalışma klasörü erişilemiyor')
            count=0
            for p in root.rglob('*'):
                if p.is_symlink() or p.is_dir() or any(x in ('.git','.StudioDrive-Versions') for x in p.parts):continue
                if not p.resolve().is_relative_to(root):continue
                st=p.stat()
                if time.time()-st.st_mtime<10:continue
                rel=p.relative_to(root).as_posix();stamp=[st.st_mtime_ns,st.st_size]
                if w['files'].get(rel)==stamp:continue
                put(p,w['source'],(w['path']+'/' if w['path'] else '')+rel,replace=True)
                if [p.stat().st_mtime_ns,p.stat().st_size]!=stamp:continue
                w['files'][rel]=stamp;count+=1
            w.update(status='Güncel',last=time.time(),error=None)
        except Exception as e:w.update(status='Hata',error=str(e)[:400],last=time.time())
    # Keep changes made by UI while a scan was running.
    latest=read('watches.json',[]);byid={w['id']:w for w in rows}
    for w in latest:
        if w['id'] in byid:
            data=byid[w['id']];data['enabled']=w['enabled'];w.update(data)
    save('watches.json',latest)
def health():
    import server
    report={'time':time.time(),'disks':[],'alerts':[]}
    try:
        cmd='Get-PhysicalDisk | Select-Object FriendlyName,HealthStatus,OperationalStatus | ConvertTo-Json -Compress'
        p=subprocess.run(['powershell','-NoProfile','-Command',"[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; "+cmd],capture_output=True,timeout=60)
        if p.returncode:raise ValueError('Windows disk verisi okunamadı')
        disks=json.loads(p.stdout.decode('utf-8-sig',errors='replace'))
        for x in (disks if isinstance(disks,list) else [disks]):
            report['disks'].append(x)
            if x['HealthStatus']!='Healthy':report['alerts'].append('Windows disk uyarısı: '+x['FriendlyName']+' / '+x['HealthStatus'])
    except Exception as e:report['alerts'].append('PC disk sağlığı bilinmiyor: '+str(e))
    for s in server.sources():
        if s['type']!='local':continue
        try:
            usage=shutil.disk_usage(s['path']);free=round(100*usage.free/usage.total,1)
            report['disks'].append({'FriendlyName':s['name'],'FreePercent':free,'HealthStatus':'SMART okunmuyor' if s['path'].startswith('\\\\') else 'Kapasite bilgisi'})
            if free<10:report['alerts'].append(s['name']+': boş alan %'+str(free))
            if s['path'].startswith('\\\\'):report['alerts'].append(s['name']+': NAS fiziksel disk SMART verisi SMB üzerinden okunamıyor. NAS yönetiminde SMART izlemesi gerekli.')
        except OSError:report['alerts'].append(s['name']+': depolama erişilemiyor')
    save('health.json',report)
    if report['alerts'] and os.name=='nt':
        # Desktop warning is independent of the browser, while the user is logged in.
        message='StudioDrive: '+str(len(report['alerts']))+' disk uyarısı. Ayrıntılar için paneli açın.'
        script="Add-Type -AssemblyName System.Windows.Forms; $n=New-Object System.Windows.Forms.NotifyIcon; $n.Icon=[System.Drawing.SystemIcons]::Warning; $n.Visible=$true; $n.ShowBalloonTip(15000,'StudioDrive disk kontrolü','"+message+"',[System.Windows.Forms.ToolTipIcon]::Warning); Start-Sleep -Seconds 16; $n.Dispose()"
        subprocess.Popen(['powershell','-NoProfile','-WindowStyle','Hidden','-Command',script],creationflags=local_tools.NO_WINDOW)
    return report
def status():
    return {'jobs':JOBS[-30:],'watches':[{k:v for k,v in w.items() if k!='files'} for w in read('watches.json',[])],'health':read('health.json',{'alerts':['İlk disk kontrolü bekleniyor']}),'sources':len(__import__('server').sources())}
def start():
    for j in JOBS:
        if j['status'] in ('queued','running'):j.update(status='interrupted',error='Sunucu yeniden başladı; işlemi yeniden başlatın.')
    save('jobs.json',JOBS)
    def loop():
        while True:
            try:
                if time.time()-read('health.json',{}).get('time',0)>86400:health()
                scan_watches()
            except Exception:pass
            time.sleep(30)
    threading.Thread(target=loop,daemon=True).start()
