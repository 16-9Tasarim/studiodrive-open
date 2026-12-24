import unittest,tempfile,time,json,io
from pathlib import Path
from unittest.mock import patch
import features,server

class FeaturesTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);self.dest=self.root/'dest';self.dest.mkdir();self.work=self.root/'work';self.work.mkdir();self.state=self.root/'state';self.state.mkdir()
        self.patches=[patch.object(features,'STATE',self.state),patch.object(server,'sources',return_value=[{'name':'test','path':str(self.dest),'type':'local'}])]
        for p in self.patches:p.start()
    def tearDown(self):
        for p in reversed(self.patches):p.stop()
        self.tmp.cleanup()
    def test_no_overwrite_and_versions(self):
        p=self.work/'a.txt';p.write_text('one');features.put(p,0,'a.txt');p.write_text('two')
        with self.assertRaises(FileExistsError):features.put(p,0,'a.txt')
        features.put(p,0,'a.txt',replace=True)
        self.assertEqual((self.dest/'a.txt').read_text(),'two');self.assertEqual(next((self.dest/'.StudioDrive-Versions').rglob('a.txt')).read_text(),'one')
    def test_watch_changes_and_no_deletion(self):
        p=self.work/'nested';p.mkdir();p=p/'a.txt';p.write_text('first')
        import os
        os.utime(p,(time.time()-30,time.time()-30));features.watch_add({'local':str(self.work),'source':0,'path':'project'});features.scan_watches();self.assertEqual((self.dest/'project/nested/a.txt').read_text(),'first')
        p.unlink();features.scan_watches();self.assertTrue((self.dest/'project/nested/a.txt').exists())
    def test_path_and_self_copy(self):
        with self.assertRaises(ValueError):features.destination(0,'../outside')
        with self.assertRaises(ValueError):features.transfer({'fromSource':0,'fromPath':'a.txt','source':0,'path':''})
    def test_private_download_blocked(self):
        with self.assertRaises(ValueError):features.public_url('http://127.0.0.1/private')
        with self.assertRaises(ValueError):features.public_url('file:///etc/passwd')
    def test_url_stream(self):
        class Response(io.BytesIO):
            headers={'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="asset.bin"'}
            url='https://example.com/file'
        class Opener:
            def open(self,*a,**kw):return Response(b'asset bytes')
        with patch.object(features,'public_url',side_effect=lambda x:x),patch.object(features,'build_opener',return_value=Opener()),patch.object(features,'queue',side_effect=lambda title,fn:fn({'bytes':0})):
            features.url_job({'url':'https://example.com/file','source':0,'path':'links'})
        self.assertEqual((self.dest/'links/asset.bin').read_bytes(),b'asset bytes')
    def test_watch_loop_rejected(self):
        with self.assertRaises(ValueError):features.watch_add({'local':str(self.dest),'source':0,'path':'inside'})

if __name__=='__main__':unittest.main()
