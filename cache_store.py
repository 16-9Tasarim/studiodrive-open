"""512 MB preview cache with oldest-first eviction, reservations and read pins."""
import threading,time,contextlib,uuid
from pathlib import Path
ROOT=Path(__file__).parent/'.cache';ROOT.mkdir(exist_ok=True)
MAX_BYTES=512 * 1024 * 1024
LOCK=threading.RLock();RESERVATIONS={};PINS={};LEASES={}
def files():
    result=[]
    for p in ROOT.iterdir():
        if p.is_file() and not p.is_symlink():
            try:result.append((p,p.stat()))
            except OSError:pass
    return result
def usage():return sum(s.st_size for _,s in files())
def protected():
    for p,expires in list(LEASES.items()):
        if expires<time.time():LEASES.pop(p,None)
    return set(PINS)|set(LEASES)|{r['path'] for r in RESERVATIONS.values()}
def lease(p,seconds=120):
    p=Path(p)
    if p.parent==ROOT:
        with LOCK:LEASES[p]=time.time()+seconds;touch(p)
def required():
    extra=0
    for r in RESERVATIONS.values():
        try:actual=r['path'].stat().st_size
        except OSError:actual=0
        extra+=max(0,r['size']-actual)
    return usage()+extra
def trim(extra=0):
    with LOCK:
        if extra>MAX_BYTES:raise ValueError('Bu önizleme 512 MB önbellek sınırını aşıyor. Orijinal dosyayı indirebilirsiniz.')
        locked=protected()
        for p,st in sorted(files(),key=lambda x:x[1].st_atime_ns):
            if required()+extra<=MAX_BYTES:break
            if p in locked:continue
            try:p.unlink()
            except OSError:pass
        if required()+extra>MAX_BYTES:raise ValueError('512 MB önbellek sınırında aktif önizlemeler var. Bir oynatıcıyı kapatıp tekrar deneyin.')
def touch(p):
    try:
        import os
        st=Path(p).stat();os.utime(p,ns=(time.time_ns(),st.st_mtime_ns))
    except OSError:pass
@contextlib.contextmanager
def pin(p):
    p=Path(p)
    if p.parent!=ROOT:
        yield;return
    with LOCK:PINS[p]=PINS.get(p,0)+1;touch(p)
    try:yield
    finally:
        with LOCK:
            PINS[p]-=1
            if not PINS[p]:del PINS[p]
def reserve(p,size):
    return Reservation(Path(p),size)
class Reservation:
    def __init__(self,path,size):self.path=path;self.size=int(size);self.id=uuid.uuid4().hex
    def __enter__(self):
        if self.path.parent!=ROOT:raise ValueError('Önbellek yolu geçersiz')
        with LOCK:
            trim(self.size);RESERVATIONS[self.id]={'path':self.path,'size':self.size}
        return self
    def commit(self,final):
        final=Path(final)
        if final.parent!=ROOT:raise ValueError('Önbellek yolu geçersiz')
        with LOCK:self.path.replace(final);self.path=final;RESERVATIONS[self.id]['path']=final
    def __exit__(self,*args):
        with LOCK:RESERVATIONS.pop(self.id,None);touch(self.path)
def status():
    with LOCK:return {'used':usage(),'limit':MAX_BYTES,'policy':'En eski kullanılan önizlemeler önce temizlenir; açık dosyalar korunur.'}
def clear():
    with LOCK:
        removed=0;kept=0;locked=protected()
        for p,st in files():
            if p in locked:kept+=st.st_size;continue
            try:p.unlink();removed+=st.st_size
            except OSError:kept+=st.st_size
        return {'removed':removed,'kept':kept,'used':usage(),'limit':MAX_BYTES}
def start():
    def loop():
        while True:
            try:trim()
            except ValueError:pass
            time.sleep(15)
    trim();threading.Thread(target=loop,daemon=True).start()
