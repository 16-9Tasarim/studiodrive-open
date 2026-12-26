"""Streaming ZIP downloads avoid storing a second full copy in preview cache."""
import time,secrets,threading,zipfile,subprocess,json,os,shutil
from pathlib import Path,PurePosixPath
from urllib.parse import quote
import features,local_tools
TICKETS={};LOCK=threading.RLock()
def prepare(items):
    if not items or len(items)>1000:raise ValueError('1–1000 öğe seçin.')
    for item in items:
        item['source']=int(item['source']);item['path']=item['path'].replace('\\','/').strip('/')
        if not item['path']:raise ValueError('İndirmek için bir dosya veya klasör seçin.')
        features.destination(item['source'],item['path'])
    items=[x for x in items if not any(y is not x and y['source']==x['source'] and y.get('dir') and x['path'].startswith(y['path']+'/') for y in items)]
    with LOCK:
        for key,value in list(TICKETS.items()):
            if value['expires']<time.time():TICKETS.pop(key,None)
        ticket=secrets.token_urlsafe(30);TICKETS[ticket]={'items':items,'expires':time.time()+600}
    return {'url':'/api/archive?ticket='+ticket}
def member_path(name):
    name=name.replace('\\','/');p=PurePosixPath(name)
    if p.is_absolute() or '..' in p.parts or not p.parts:raise ValueError('Geçersiz arşiv yolu')
    return str(p)
def manifest(items):
    import server
    out=[];roots=set()
    for item in items:
        s,p=features.destination(item['source'],item['path']);name=member_path(Path(item['path']).name);base=name;i=2
        while name.casefold() in roots:name=base+' ('+str(i)+')';i+=1
        roots.add(name.casefold())
        if not item.get('dir'):
            size=p.stat().st_size if s['type']=='local' else json.loads(server.run(['rclone','lsjson',str(p),'--stat']))['Size']
            out.append((s,p,name,size));continue
        out.append((None,None,name+'/',0))
        if s['type']=='local':
            for folder,dirs,files in os.walk(p,followlinks=False):
                dirs[:]=[d for d in dirs if not (Path(folder)/d).is_symlink() and not (Path(folder)/d).is_junction()]
                rel=Path(folder).relative_to(p).as_posix()
                if rel!='.':out.append((None,None,member_path(name+'/'+rel)+'/',0))
                for filename in files:
                    fp=Path(folder)/filename
                    if fp.is_symlink() or not fp.resolve().is_relative_to(p.resolve()):continue
                    arc=member_path(name+'/'+fp.relative_to(p).as_posix());out.append((s,fp,arc,fp.stat().st_size))
        else:
            entries=json.loads(server.run(['rclone','lsjson',str(p),'--recursive','--max-depth','64']))
            for e in entries:
                rel=member_path(e['Path']);arc=member_path(name+'/'+rel)
                out.append((None,None,arc+'/',0) if e['IsDir'] else (s,str(p).rstrip('/')+'/'+rel,arc,e['Size']))
    return out
def download(handler,ticket):
    import server
    with LOCK:d=TICKETS.get(ticket)
    if not d or d['expires']<time.time():raise ValueError('Arşiv bağlantısı süresi doldu. Yeniden indirin.')
    entries=manifest(d['items']);filename=(Path(d['items'][0]['path']).name if len(d['items'])==1 else 'StudioDrive-dosyalar')+'.zip'
    handler.send_response(200);handler.send_header('Content-Type','application/zip');handler.send_header('Content-Disposition',"attachment; filename*=UTF-8''"+quote(filename));handler.send_header('Cache-Control','no-store');handler.end_headers()
    errors=[]
    try:
        with zipfile.ZipFile(handler.wfile,'w',compression=zipfile.ZIP_STORED,allowZip64=True) as archive:
            for s,p,name,size in entries:
                if s is None:archive.writestr(name,b'');continue
                try:
                    info=zipfile.ZipInfo(name);info.file_size=size
                    with archive.open(info,'w',force_zip64=True) as out:
                        if s['type']=='local':
                            with p.open('rb') as inp:shutil.copyfileobj(inp,out,1024*1024)
                        else:
                            server.credentials.activate();proc=subprocess.Popen(['rclone','cat',str(p),'--timeout','60s','--contimeout','15s'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,creationflags=local_tools.NO_WINDOW)
                            try:
                                copied=0
                                while True:
                                    block=proc.stdout.read(1024*1024)
                                    if not block:break
                                    out.write(block);copied+=len(block)
                                if proc.wait(timeout=20) or copied!=size:raise ValueError('Uzak dosya eksik aktarıldı')
                            finally:
                                if proc.poll() is None:proc.terminate();proc.wait(timeout=10)
                except (BrokenPipeError,ConnectionResetError):raise
                except Exception as e:errors.append(name+': '+str(e))
            if errors:archive.writestr('_AKTARIM_HATALARI.txt','\n'.join(errors).encode('utf-8'))
    except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
