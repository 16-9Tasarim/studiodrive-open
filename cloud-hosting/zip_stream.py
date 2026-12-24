"""Stream ZIP64 to HTTP through PHP without creating a second disk copy."""
import sys,json,zipfile,os,re
from pathlib import Path
SKIP={'.studio-state','studio-config.php','cloud-api.php','cloud-ui.js','.StudioDrive-Trash'}
# cloud-api.php protectedHostedPath() ile aynı ad kuralı: .htaccess, .env, *.php, web.config … ZIP'e girmez.
SCRIPT=re.compile(r'\.(?:php\d*|phtml|phar|pht|phps|cgi|shtml?|asp|aspx|jsp)(?:\.|$)|^(?:php\.ini|web\.config)$',re.I)
def hidden(n,full=False):return n in SKIP or (not full and ((n.startswith('.') and n!='.well-known') or bool(SCRIPT.search(n))))
skipped=[]
items=json.load(sys.stdin)
class Stream:
    def __init__(self):self.pos=0
    def write(self,b):self.pos+=len(b);return sys.stdout.buffer.write(b)
    def tell(self):return self.pos
    def flush(self):sys.stdout.buffer.flush()
with zipfile.ZipFile(Stream(),'w',compression=zipfile.ZIP_DEFLATED,allowZip64=True) as z:
    seen=set()
    for row in items:
        p=Path(row['path']);name=row['name'];full=row.get('all') is True  # yönetici: sunucu kodu da ZIP'e girer
        if p.is_dir():
            for root,dirs,files in os.walk(p,followlinks=False):
                folder=Path(root);rel=Path(name)/folder.relative_to(p)
                skipped+=[(rel/n).as_posix() for n in dirs+files if hidden(n,full) and n not in SKIP]
                dirs[:]=[d for d in dirs if not hidden(d,full) and not (folder/d).is_symlink()]
                if not dirs and not files:z.writestr(rel.as_posix()+'/',b'')
                for n in files:
                    f=folder/n;arc=(rel/n).as_posix()
                    if hidden(n,full) or f.is_symlink() or arc in seen:continue
                    seen.add(arc);z.write(f,arc)
        elif p.is_file() and name not in seen:
            seen.add(name);z.write(p,name)
    if skipped:z.writestr('_ZIPE_ALINMAYANLAR.txt',('Güvenlik nedeniyle bu ZIP dosyasına alınmadı (sunucu kodu / gizli dosya):\r\n'+'\r\n'.join(skipped)+'\r\n').encode('utf-8-sig'))
