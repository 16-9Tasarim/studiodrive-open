"""Windows DPAPI credential storage scoped to this Windows user.

Other systems have no DPAPI: secrets stay in memory and are never written in plain text.
"""
import ctypes,json,os
from ctypes import wintypes
from pathlib import Path
MEMORY={}
FILE=Path(__file__).parent/'runtime'/'credentials.dpapi'
class Blob(ctypes.Structure):
    _fields_=[('size',wintypes.DWORD),('data',ctypes.POINTER(ctypes.c_ubyte))]
def crypt(data,decrypt=False):
    buf=ctypes.create_string_buffer(data);inp=Blob(len(data),ctypes.cast(buf,ctypes.POINTER(ctypes.c_ubyte)));out=Blob()
    if decrypt:ok=ctypes.windll.crypt32.CryptUnprotectData(ctypes.byref(inp),None,None,None,None,0,ctypes.byref(out))
    else:ok=ctypes.windll.crypt32.CryptProtectData(ctypes.byref(inp),'StudioDrive',None,None,None,0,ctypes.byref(out))
    if not ok:raise ctypes.WinError()
    try:return ctypes.string_at(out.data,out.size)
    finally:ctypes.windll.kernel32.LocalFree(out.data)
def load():
    if os.name!='nt':return dict(MEMORY)
    return json.loads(crypt(FILE.read_bytes(),True)) if FILE.exists() else {}
def save(data):
    if os.name!='nt':MEMORY.clear();MEMORY.update(data);return
    FILE.parent.mkdir(exist_ok=True);FILE.write_bytes(crypt(json.dumps(data).encode()))
def activate():
    for k,v in load().items():os.environ[k]=v
