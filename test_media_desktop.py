import unittest,tempfile,io,time,hashlib,subprocess
from pathlib import Path
from unittest.mock import patch
import server,features,media_support as media,desktop_support as desktop,cache_store,local_tools

def immediate(title,fn):
    j={'id':'test','title':title,'bytes':0,'status':'running'}
    try:fn(j);j['status']='done'
    except Exception as e:j.update(status='error',error=str(e))
    return j
class DesktopTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);self.dest=self.root/'drive';self.dest.mkdir();self.state=self.root/'state';self.state.mkdir()
        self.patches=[patch.object(features,'STATE',self.state),patch.object(server,'sources',return_value=[{'name':'QA','path':str(self.dest),'type':'local'}]),patch.object(features,'queue',side_effect=immediate)]
        for p in self.patches:p.start()
        self.pair=desktop.pair('QA Windows');self.device=desktop.authenticate('Bearer '+self.pair['token'])
    def tearDown(self):
        for p in reversed(self.patches):p.stop()
        self.tmp.cleanup()
    def receipt(self):
        r=desktop.begin(self.device,{'source':0,'path':'Projeler','name':'video.mp4','directory':False,'clientKey':'a'*64});p=self.dest/'Projeler/video.mp4';p.parent.mkdir();p.write_bytes(b'original-video')
        desktop.record_upload(self.device,r['id'],'Projeler/video.mp4',p.stat().st_size,desktop.checksum(p));desktop.finish(self.device,r['id']);return r,p
    def test_device_scope_and_revoke(self):
        self.assertNotIn(self.pair['token'],(self.state/'devices.json').read_text());self.assertIsNone(desktop.authenticate('Bearer wrong'));desktop.revoke(self.device['id']);self.assertIsNone(desktop.authenticate('Bearer '+self.pair['token']))
    def test_receipt_path_boundaries(self):
        r=desktop.begin(self.device,{'source':0,'path':'P','name':'a.txt','directory':False,'clientKey':'b'*64})
        desktop.upload_allowed(self.device,r['id'],0,'P/a.txt')
        with self.assertRaises(ValueError):desktop.upload_allowed(self.device,r['id'],0,'P/other.txt')
        with self.assertRaises(ValueError):desktop.begin(self.device,{'source':0,'path':'../','name':'a.txt','clientKey':'b'*64})
    def test_empty_folder_tree(self):
        r=desktop.begin(self.device,{'source':0,'path':'Projeler','name':'Boş Klasör','directory':True,'clientKey':'c'*64})
        with self.assertRaises(ValueError):desktop.finish(self.device,r['id'],['../escape'])
        self.assertFalse((self.dest/'Projeler/Boş Klasör').exists())
        desktop.finish(self.device,r['id'],['Alt klasör/İç'])
        self.assertTrue((self.dest/'Projeler/Boş Klasör/Alt klasör/İç').is_dir())
        self.assertEqual(features.read('receipts.json',[])[0]['status'],'done')

    def test_remove_restore(self):
        r,p=self.receipt();j=desktop.remove(self.device,{'clientKey':'a'*64});self.assertEqual(j['status'],'done');self.assertFalse(p.exists());trash=features.read('trash.json',[]);self.assertEqual(len(trash),1)
        j=desktop.restore(trash[0]['id']);self.assertEqual(j['status'],'done');self.assertEqual(p.read_bytes(),b'original-video')
    def test_modified_copy_is_preserved(self):
        r,p=self.receipt();p.write_bytes(b'changed-in-drive');j=desktop.remove(self.device,{'clientKey':'a'*64});self.assertEqual(j['status'],'error');self.assertTrue(p.exists());self.assertEqual(features.read('trash.json',[]),[])

class StreamTests(unittest.TestCase):
    def test_byte_ranges(self):
        class Fake:
            def __init__(self,r):self.headers={'Range':r};self.wfile=io.BytesIO();self.out={}
            def send_response(self,s):self.status=s
            def send_header(self,k,v):self.out[k]=v
            def end_headers(self):pass
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)/'a.mp4';p.write_bytes(b'0123456789')
            for request,expected in [('bytes=2-5',b'2345'),('bytes=-3',b'789'),('bytes=8-',b'89')]:
                h=Fake(request);media.stream(h,p);self.assertEqual(h.status,206);self.assertEqual(h.wfile.getvalue(),expected)
            h=Fake('bytes=20-30');media.stream(h,p);self.assertEqual(h.status,416)
    @unittest.skipUnless(local_tools.ffmpeg(),'ffmpeg kurulu değil')
    def test_real_thumbnail_and_transcode(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);p=root/'sample.mkv'
            subprocess.run([media.ffmpeg(),'-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=0x8b75ef:s=320x180:r=12','-f','lavfi','-i','anullsrc=r=44100:cl=stereo','-t','1.2','-c:v','mpeg4','-c:a','aac','-y',str(p)],check=True,timeout=30)
            with patch.object(media,'CACHE',root),patch.object(cache_store,'ROOT',root),patch.object(features,'queue',side_effect=immediate):
                thumb=media.thumbnail(p);self.assertGreater(thumb.stat().st_size,100)
                s={'type':'local','path':str(root)};state=media.proxy_state(s,p);self.assertEqual(state['status'],'done',state);out=media.proxy_file(s,p);self.assertGreater(out.stat().st_size,100)

if __name__=='__main__':unittest.main()
