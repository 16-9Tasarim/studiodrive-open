"""Permanent purge is confined to registered trash paths; 30 day retention."""
import time,shutil,subprocess
from pathlib import Path
import features,desktop_support,local_tools
RETENTION=30*24*3600
def delete_item(item):
    import server
    if server.sources()[item['source']]['path']!=item['sourcePath']:raise ValueError('Depolama değişti; çöp kaydı korunuyor.')
    rel=item['trash'].replace('\\','/');parts=rel.split('/')
    if len(parts)<3 or parts[0]!='.StudioDrive-Trash' or '..' in parts:raise ValueError('Geçersiz çöp kutusu yolu')
    s,p=features.destination(item['source'],rel)
    if s['type']=='local':
        root=Path(s['path']).resolve()
        if not root.is_dir():raise ValueError('Depolama erişilemiyor.')
        literal=Path(s['path'])
        for part in parts:
            literal=literal/part
            if literal.is_symlink() or literal.is_junction():raise ValueError('Çöp kutusunda bağlantı yolu silinemez.')
        trash_root=(root/'.StudioDrive-Trash').resolve()
        if not p.is_relative_to(trash_root) or p==trash_root:raise ValueError('Çöp kutusu sınırı dışında')
        if p.is_dir():shutil.rmtree(p)
        else:p.unlink(missing_ok=True)
    else:
        server.credentials.activate();command='purge' if item.get('dir') else 'deletefile'
        r=subprocess.run(['rclone',command,str(p)],capture_output=True,timeout=3600,creationflags=local_tools.NO_WINDOW)
        if r.returncode not in (0,3,4):raise ValueError('Uzak çöp kutusu öğesi silinemedi.')
    with desktop_support.LOCK:features.save('trash.json',[r for r in features.read('trash.json',[]) if r['id']!=item['id']])
def purge(expired_only=False):
    rows=features.read('trash.json',[])
    if expired_only:rows=[r for r in rows if r.get('time',time.time())<=time.time()-RETENTION]
    if not rows:return {'ok':True,'count':0}
    def work(j):
        errors=[];j['completed']=0
        for item in rows:
            try:delete_item(item);j['completed']+=1
            except Exception as e:errors.append(str(e))
        if errors:raise ValueError('; '.join(errors)[:500])
    return features.queue(('30 günü geçen çöpleri sil' if expired_only else 'Çöp kutusunu boşalt')+' · '+str(len(rows))+' öğe',work)
def start():
    import threading
    def loop():
        while True:
            try:purge(True)
            except Exception:pass
            time.sleep(3600)
    threading.Thread(target=loop,daemon=True).start()
