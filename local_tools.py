"""Helper programs (ffmpeg, Ghostscript) and window flags for child processes."""
import os,shutil
from pathlib import Path
BASE=Path(__file__).parent
# CREATE_NO_WINDOW exists only on Windows; other systems reject any other value than 0.
NO_WINDOW=0x08000000 if os.name=='nt' else 0
def find(bundled,*names):
    """Prefer the copy under tools/, then an installed program on PATH."""
    exe=BASE/'tools'/bundled
    if os.name=='nt' and exe.exists():return str(exe)
    return next((found for found in map(shutil.which,names) if found),None)
def ffmpeg():return find('ffmpeg.exe','ffmpeg')
def ghostscript():return find('ghostscript/bin/gswin64c.exe','gswin64c','gs')
