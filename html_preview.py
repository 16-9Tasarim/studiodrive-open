"""Static HTML previews in a scriptless sandbox with source-scoped asset URLs."""
import secrets,time,posixpath,re,mimetypes
from pathlib import Path
from urllib.parse import urlparse,unquote,quote
from html.parser import HTMLParser
from html import escape
import features,media_support
PREVIEWS={}
ASSETS={'.css','.png','.jpg','.jpeg','.gif','.webp','.svg','.avif','.ico','.woff','.woff2','.ttf','.otf','.mp4','.webm','.mov','.mp3','.wav'}
def prepare(source,path):
    if Path(path).suffix.lower() not in ('.html','.htm'):raise ValueError('HTML dosyası gerekli.')
    features.destination(source,path);token=secrets.token_urlsafe(30)
    for k,v in list(PREVIEWS.items()):
        if v['expires']<time.time():PREVIEWS.pop(k,None)
    PREVIEWS[token]={'source':source,'path':path,'expires':time.time()+1800}
    return {'url':'/api/html-preview?token='+token}
def session(token):
    d=PREVIEWS.get(token)
    if not d or d['expires']<time.time():raise ValueError('HTML önizleme süresi doldu; yeniden açın.')
    return d
def asset_url(value,d,token,base=None):
    value=value.strip();u=urlparse(value)
    if value.startswith('data:'):return value
    if u.scheme or u.netloc or not u.path:return ''
    base=base or posixpath.dirname(d['path'])
    if u.path.startswith('/'):
        first=d['path'].split('/')[0];base=first if '.' in first else ''
    path=posixpath.normpath(posixpath.join(base,unquote(u.path).lstrip('/')))
    if path.startswith('../') or path=='..' or Path(path).suffix.lower() not in ASSETS:return ''
    return '/api/html-asset?token='+quote(token)+'&path='+quote(path,safe='')
def css(text,d,token,base=None):
    return re.sub(r'url\(\s*([\"\']?)(.*?)\1\s*\)',lambda m:'url("'+asset_url(m[2],d,token,base)+'")',text,flags=re.I)
class StaticParser(HTMLParser):
    def __init__(self,d,token):super().__init__(convert_charrefs=False);self.d=d;self.token=token;self.out=[];self.skip=0;self.style=False
    def handle_starttag(self,tag,attrs):
        if tag in ('script','iframe','object','embed'):
            if tag in ('script','iframe','object'):self.skip+=1
            return
        if self.skip:return
        if tag in ('base','meta','form'):return
        clean=[];attrdict=dict(attrs)
        for k,v in attrs:
            if k.lower().startswith('on') or k in ('srcdoc','srcset','action','formaction','target','ping','download','nonce'):continue
            if k in ('src','poster','href'):
                if k=='href' and not(tag=='link' and attrdict.get('rel','').lower()=='stylesheet'):v='#'
                else:v=asset_url(v or '',self.d,self.token)
            if k=='style':v=css(v or '',self.d,self.token)
            clean.append(k if v is None else k+'="'+escape(v,quote=True)+'"')
        self.out.append('<'+tag+(' '+' '.join(clean) if clean else '')+'>');self.style=tag=='style'
    def handle_startendtag(self,tag,attrs):self.handle_starttag(tag,attrs)
    def handle_endtag(self,tag):
        if tag in ('script','iframe','object') and self.skip:self.skip-=1;return
        if self.skip or tag in ('form','base','meta','embed'):return
        self.out.append('</'+tag+'>')
        if tag=='style':self.style=False
    def handle_data(self,data):
        if not self.skip:self.out.append(css(data,self.d,self.token) if self.style else data)
    def handle_entityref(self,name):
        if not self.skip:self.out.append('&'+name+';')
    def handle_charref(self,name):
        if not self.skip:self.out.append('&#'+name+';')
def serve(handler,token,path=None):
    d=session(token)
    if path is None:
        s,p=features.destination(d['source'],d['path']);local=media_support.local_file(s,p)
        if local.stat().st_size>5_000_000:raise ValueError('HTML önizleme sınırı 5 MB.')
        raw=local.read_text('utf-8-sig',errors='replace');parser=StaticParser(d,token);parser.feed(raw);body=('<!doctype html><meta charset="utf-8">'+''.join(parser.out)).encode()
        handler.send_response(200);handler.send_header('Content-Type','text/html; charset=utf-8')
        host=handler.headers.get('Host','localhost:8765');origin=('https://' if host.endswith('.ts.net') else 'http://')+host
        asset=origin+'/api/html-asset'
        handler.send_header('Content-Security-Policy',f"default-src 'none'; style-src 'unsafe-inline' {asset}; img-src data: {asset}; font-src data: {asset}; media-src {asset}; script-src 'none'; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox")
    else:
        if Path(path).suffix.lower() not in ASSETS:raise ValueError('Bu kaynak türü HTML önizlemesinde açılmaz.')
        s,p=features.destination(d['source'],path);local=media_support.local_file(s,p)
        if local.stat().st_size>50_000_000:raise ValueError('HTML kaynak önizlemesi sınırı 50 MB.')
        body=local.read_bytes();mime=mimetypes.guess_type(path)[0] or 'application/octet-stream'
        if Path(path).suffix.lower()=='.css':body=css(body.decode('utf-8-sig',errors='replace'),d,token,posixpath.dirname(path)).encode();mime='text/css; charset=utf-8'
        handler.send_response(200);handler.send_header('Content-Type',mime);handler.send_header('Content-Security-Policy',"default-src 'none'; sandbox")
    handler.send_header('Referrer-Policy','no-referrer');handler.send_header('Cache-Control','no-store');handler.send_header('X-Content-Type-Options','nosniff');handler.send_header('Content-Length',str(len(body)));handler.end_headers();handler.wfile.write(body)
