"""Scoped Windows clients, upload receipts, reversible removal and restore."""
import secrets,hashlib,time,hmac,re,threading,shutil,uuid
from pathlib import Path
import features
LOCK=threading.RLock()
def pair(label):
    token=secrets.token_urlsafe(40);device={'id':uuid.uuid4().hex,'label':str(label)[:100] or 'Windows','hash':hashlib.sha256(token.encode()).hexdigest(),'created':time.time()}
    with LOCK:
        devices=features.read('devices.json',[]);devices.append(device);features.save('devices.json',devices)
    return {'token':token,'device':device['id']}
def authenticate(header):
    if not header.startswith('Bearer '):return None
    digest=hashlib.sha256(header[7:].encode()).hexdigest()
    return next((d for d in features.read('devices.json',[]) if hmac.compare_digest(d['hash'],digest)),None)
def revoke(did):
    with LOCK:features.save('devices.json',[d for d in features.read('devices.json',[]) if d['id']!=did])
    return {'ok':True}
def begin(device,d):
    import server
    key=d['clientKey']
    if not re.fullmatch('[a-f0-9]{64}',key):raise ValueError('Geçersiz istemci kaydı')
    source=int(d['source']);folder=d.get('path','').strip('/');name=features.safe_name(d['name']);s,p=features.destination(source,folder)
    prefix=(folder+'/' if folder else '')+name
    # Never register the storage root as an owned upload.
    features.destination(source,prefix)
    r={'id':uuid.uuid4().hex,'device':device['id'],'clientKey':key,'source':source,'sourcePath':s['path'],'prefix':prefix,'directory':bool(d.get('directory')),'files':[],'status':'uploading','created':time.time()}
    with LOCK:
        rows=features.read('receipts.json',[]);rows.append(r);features.save('receipts.json',rows)
    return r
def receipt(device,rid):
    r=next((r for r in features.read('receipts.json',[]) if r['id']==rid and r['device']==device['id']),None)
    if not r:raise ValueError('Yükleme kaydı bulunamadı')
    import server
    if server.sources()[r['source']]['path']!=r['sourcePath']:raise ValueError('Depolama yapılandırması değişti')
    return r
def upload_allowed(device,rid,source,path):
    r=receipt(device,rid)
    if r['status']!='uploading' or source!=r['source'] or not(path==r['prefix'] or r['directory'] and path.startswith(r['prefix']+'/')):raise ValueError('Bu dosya için yükleme yetkisi yok')
    return r
def record_upload(device,rid,path,size,digest):
    with LOCK:
        rows=features.read('receipts.json',[])
        for r in rows:
            if r['id']==rid and r['device']==device['id']:r['files'].append({'path':path,'size':size,'sha256':digest})
        features.save('receipts.json',rows)
def finish(device,rid,directories=None):
    r=receipt(device,rid)
    if r['status']!='uploading':raise ValueError('Yükleme kaydı açık değil')
    if r['directory']:
        import server
        directories=directories or []
        if not isinstance(directories,list) or len(directories)>10000:raise ValueError('Geçersiz klasör listesi')
        paths=[r['prefix']]
        for relative in directories:
            if not isinstance(relative,str) or not relative or relative.startswith('/') or '\\' in relative:raise ValueError('Geçersiz alt klasör')
            parts=relative.split('/')
            if any(part in ('','.','..') for part in parts):raise ValueError('Geçersiz alt klasör')
            for part in parts:features.safe_name(part)
            paths.append(r['prefix']+'/'+relative)
        for path in dict.fromkeys(paths):
            s,p=features.destination(r['source'],path)
            if s['type']=='local':p.mkdir(parents=True,exist_ok=True)
            else:server.run(['rclone','mkdir',str(p)])
        import search_support
        search_support.invalidate(r['source'])
    with LOCK:
        rows=features.read('receipts.json',[])
        for r in rows:
            if r['id']==rid:r['status']='done'
        features.save('receipts.json',rows)
    return {'ok':True}
def checksum(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def remove(device,d):
    rows=[r for r in features.read('receipts.json',[]) if r['device']==device['id'] and r['clientKey']==d['clientKey'] and r['status'] in ('done','uploading','partial')]
    if not rows:raise ValueError('Bu bilgisayar ve dosya için eklentiyle yapılmış bir yükleme bulunamadı.')
    def work(job):
        import server,media_support
        errors=[]
        for rec in rows:
            r=receipt(device,rec['id']);trash_id=uuid.uuid4().hex
            for entry in r['files']:
                if entry.get('removed'):continue
                try:
                    s,p=features.destination(r['source'],entry['path']);local=media_support.local_file(s,p)
                    if local.stat().st_size!=entry['size'] or checksum(local)!=entry['sha256']:raise ValueError('Drive kopyası değişmiş; korumak için çıkarılmadı: '+entry['path'])
                    dest='.StudioDrive-Trash/'+trash_id+'/'+entry['path'];_,tp=features.destination(r['source'],dest)
                    if s['type']=='local':tp.parent.mkdir(parents=True,exist_ok=True);shutil.move(str(p),str(tp))
                    else:server.run(['rclone','moveto',str(p),str(tp)])
                    item={'id':uuid.uuid4().hex,'source':r['source'],'sourcePath':s['path'],'path':entry['path'],'trash':dest,'time':time.time()}
                    with LOCK:
                        trash=features.read('trash.json',[]);trash.append(item);features.save('trash.json',trash)
                    entry['removed']=True
                except Exception as e:errors.append(str(e))
            if r['directory']:
                s,p=features.destination(r['source'],r['prefix'])
                if s['type']=='local' and p.is_dir():
                    for child in sorted(p.rglob('*'),key=lambda x:len(x.parts),reverse=True):
                        if child.is_dir() and not child.is_symlink():
                            try:child.rmdir()
                            except OSError:pass
                    try:p.rmdir()
                    except OSError:pass
            r['status']='partial' if any(not e.get('removed') for e in r['files']) else 'removed'
            with LOCK:
                allrows=features.read('receipts.json',[])
                for i,row in enumerate(allrows):
                    if row['id']==r['id']:allrows[i]=r
                features.save('receipts.json',allrows)
        if errors:raise ValueError('; '.join(errors)[:500])
    return features.queue('Windows: Drive kopyasını çöp kutusuna taşı',work)
def restore(tid):
    import server
    item=next((r for r in features.read('trash.json',[]) if r['id']==tid),None)
    if not item:raise ValueError('Çöp kutusu kaydı yok')
    if server.sources()[item['source']]['path']!=item['sourcePath']:raise ValueError('Depolama yapılandırması değişti')
    def work(j):
        import media_support
        s,p=features.destination(item['source'],item['trash'])
        if item.get('dir'):
            import file_operations
            _,dp=features.destination(item['source'],item['path'])
            if file_operations.exists(s,dp):raise ValueError('Aynı adlı klasör var; üzerine yazılmadı.')
            if s['type']=='local':dp.parent.mkdir(parents=True,exist_ok=True);shutil.copytree(p,dp)
            else:server.run(['rclone','copy',str(p),str(dp),'--immutable','--create-empty-src-dirs'])
        else:local=media_support.local_file(s,p);features.put(local,item['source'],item['path'])
        # Hidden restored backups still participate in the 30-day retention.
        with LOCK:
            rows=features.read('trash.json',[])
            for r in rows:
                if r['id']==tid:r['restored']=True
            features.save('trash.json',rows)
    return features.queue('Çöp kutusundan geri yükle',work)
