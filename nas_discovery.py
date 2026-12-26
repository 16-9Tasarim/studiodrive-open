"""Finds NAS shares that are already mapped as network drives on this PC.

The network is never scanned and no address is stored here: only drive letters
the user has connected in Windows are read. Startup just refreshes STATUS;
drives join the storage list only when the user presses the scan button.
"""
import json,ntpath,os,threading
from pathlib import Path
STATUS={'shares':[],'errors':[],'checked':0,'added':[]}
LOCK=threading.Lock()
DRIVE_REMOTE=4
def network_drives():
    """Return (drive root, share path) pairs, e.g. ('Z:\\\\', '\\\\\\\\server\\\\share')."""
    import ctypes
    from ctypes import wintypes
    kernel=ctypes.windll.kernel32;mask=kernel.GetLogicalDrives();drives=[]
    for i in range(26):
        letter=chr(65+i)+':'
        if not mask>>i&1 or kernel.GetDriveTypeW(letter+'\\')!=DRIVE_REMOTE:continue
        size=wintypes.DWORD(1024);buf=ctypes.create_unicode_buffer(size.value)
        failed=ctypes.windll.mpr.WNetGetConnectionW(letter,buf,ctypes.byref(size))
        drives.append((letter+'\\','' if failed else buf.value))
    return drives
def same(path):return ntpath.normcase(ntpath.normpath(path)).rstrip('\\')
def scan(add=True):
    import server
    with LOCK:
        result={'shares':[],'errors':[],'checked':0,'added':[]}
        if os.name!='nt':result['errors'].append('NAS diskleri yalnızca Windows bilgisayarda taranabilir.')
        else:
            rows=server.sources();known={same(s['path']) for s in rows if s['type']=='local'}
            for root,share in network_drives():
                result['checked']+=1;path=share or root
                name=share.rstrip('\\').rsplit('\\',1)[-1] or 'Ağ diski '+root[:2]
                if not Path(path).is_dir():
                    result['errors'].append(name+' ('+root[:2]+') diskine ulaşılamıyor.');continue
                result['shares'].append({'name':name,'path':path})
                if not add or known&{same(path),same(root)}:continue
                rows.append({'name':name,'path':path,'type':'local'});known.add(same(path));result['added'].append(name)
            if result['added']:server.CONFIG.write_text(json.dumps(rows,ensure_ascii=False,indent=2),'utf-8')
        STATUS.update(result);return result
def start():
    def work():
        try:scan(add=False)
        except Exception as e:STATUS['errors']=[str(e)]
    threading.Thread(target=work,daemon=True).start()
