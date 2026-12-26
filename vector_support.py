"""Bounded, SAFER Ghostscript rendering for EPS and legacy AI."""
from pathlib import Path
import subprocess,tempfile,local_tools
from PIL import Image
def eps_image(path):
    exe=local_tools.ghostscript()
    if not exe:raise ValueError('EPS dönüştürme motoru bulunamadı.')
    import features
    with tempfile.TemporaryDirectory(dir=features.STAGING) as td:
        out=Path(td)/'preview.png'
        args=[exe,'-dSAFER','-dBATCH','-dNOPAUSE','-dFirstPage=1','-dLastPage=1','-sDEVICE=pngalpha','-dEPSFitPage','-dFIXEDMEDIA','-g1000x1000','-r96','-dTextAlphaBits=4','-dGraphicsAlphaBits=4','-sOutputFile='+str(out),'-f',str(path)]
        p=subprocess.run(args,capture_output=True,timeout=60,creationflags=local_tools.NO_WINDOW)
        if p.returncode or not out.exists():raise ValueError('Bu EPS/AI dosyasının önizlemesi oluşturulamadı.')
        with Image.open(out) as im:return im.copy()
