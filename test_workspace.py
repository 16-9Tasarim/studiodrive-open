import unittest,tempfile,os,time,io,json,zipfile
from pathlib import Path
from unittest.mock import patch
import server,features,cache_store as cache,file_operations as ops,archive_support as archive,trash_lifecycle as trash,html_preview as html,search_support as search,vector_support,local_tools
from test_media_desktop import immediate

class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);self.drive=self.root/'drive';self.other=self.root/'other';self.state=self.root/'state';self.cache=self.root/'cache'
        for p in (self.drive,self.other,self.state,self.cache):p.mkdir()
        self.patches=[patch.object(server,'sources',return_value=[{'name':'PC','path':str(self.drive),'type':'local'},{'name':'NAS','path':str(self.other),'type':'local'},{'name':'Online','path':'remote:','type':'rclone'}]),patch.object(features,'STATE',self.state),patch.object(features,'STAGING',self.state),patch.object(features,'queue',side_effect=immediate),patch.object(cache,'ROOT',self.cache),patch.object(cache,'MAX_BYTES',1000)]
        for p in self.patches:p.start()
    def tearDown(self):
        for p in reversed(self.patches):p.stop()
        self.tmp.cleanup()
    def test_cache_oldest_and_protected_clear(self):
        for i in range(3):
            p=self.cache/str(i);p.write_bytes(b'x'*400);os.utime(p,(i+1,i+1))
        cache.trim();self.assertFalse((self.cache/'0').exists());self.assertEqual(cache.usage(),800)
        with cache.pin(self.cache/'1'):
            result=cache.clear();self.assertEqual(result['kept'],400);self.assertTrue((self.cache/'1').exists())
        with cache.reserve(self.cache/'new',500):(self.cache/'new').write_bytes(b'x'*500)
        self.assertLessEqual(cache.usage(),1000)
        with self.assertRaises(ValueError):
            with cache.reserve(self.cache/'huge',1001):pass
    def test_copy_cut_folder_and_restore_record(self):
        p=self.drive/'İşler';p.mkdir();(p/'a.txt').write_text('work')
        job=ops.operate({'operation':'copy','source':0,'path':'','items':[{'source':0,'path':'İşler','dir':True}]});self.assertEqual(job['status'],'done',job);self.assertTrue((self.drive/'İşler (kopya)'/'a.txt').exists())
        job=ops.operate({'operation':'move','source':1,'path':'','items':[{'source':0,'path':'İşler','dir':True}]});self.assertEqual(job['status'],'done',job);self.assertFalse(p.exists());self.assertTrue((self.other/'İşler/a.txt').exists());self.assertEqual(len(features.read('trash.json',[])),1)
    def test_retention_30_days_and_safe_boundary(self):
        (self.drive/'old.txt').write_text('old');old=ops.trash_one(0,'old.txt',False)
        (self.drive/'young.txt').write_text('young');young=ops.trash_one(0,'young.txt',False)
        rows=features.read('trash.json',[]);rows[0]['time']=time.time()-31*86400;features.save('trash.json',rows);job=trash.purge(True);self.assertEqual(job['status'],'done');self.assertEqual(len(features.read('trash.json',[])),1)
        with self.assertRaises(ValueError):trash.delete_item({**young,'trash':'young.txt'})
    def test_search_normalization_and_scope(self):
        self.assertEqual(search.normalize('MÜŞTERİ_İŞLERİ'),search.normalize('musteri isleri'));self.assertGreater(search.score('Ayşe_Yılmaz.png','ayseyilmaz'),.9)
        calls=[]
        def ensure(i,r):calls.append((i,r));return {'entries':[],'status':'done','time':time.time(),'source':i,'errors':0,'limited':False}
        with patch.object(search,'ensure',side_effect=ensure):
            search.search('test');self.assertEqual({x[0] for x in calls},{0,1});calls.clear();search.search('test',2,'site');self.assertEqual(calls,[(2,'site')])
    def test_static_html_removes_active_content(self):
        p=self.drive/'index.html';p.write_text('<html><head><link rel="stylesheet" href="style.css"></head><body><script>window.parent.pwn=1</script><h1 onclick="bad()">Merhaba</h1><img src="https://third-party.invalid/pixel"></body></html>')
        d=html.prepare(0,'index.html');token=d['url'].split('=')[1];parser=html.StaticParser(html.session(token),token);parser.feed(p.read_text());out=''.join(parser.out);self.assertNotIn('<script',out);self.assertNotIn('onclick',out);self.assertNotIn('third-party',out);self.assertIn('/api/html-asset',out)
    def test_stream_zip_folder_and_multi(self):
        folder=self.drive/'Klasör';folder.mkdir();(folder/'a.txt').write_text('a');(self.drive/'b.txt').write_text('b')
        class Unseekable:
            def __init__(self):self.buffer=io.BytesIO()
            def write(self,data):return self.buffer.write(data)
            def flush(self):pass
            def tell(self):raise OSError('unseekable')
        class Handler:
            def __init__(self):self.wfile=Unseekable();self.headers={}
            def send_response(self,status):self.status=status
            def send_header(self,k,v):self.headers[k]=v
            def end_headers(self):pass
        ticket=archive.prepare([{'source':0,'path':'Klasör','dir':True},{'source':0,'path':'b.txt','dir':False}]);h=Handler();archive.download(h,ticket['url'].split('=')[1]);self.assertEqual(h.status,200)
        with zipfile.ZipFile(io.BytesIO(h.wfile.buffer.getvalue())) as z:self.assertEqual(z.read('Klasör/a.txt'),b'a');self.assertEqual(z.read('b.txt'),b'b')
    @unittest.skipUnless(local_tools.ghostscript(),'Ghostscript kurulu değil')
    def test_eps_real_render(self):
        p=self.drive/'test.eps';p.write_text('%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 100 60\n1 0 0 setrgbcolor\n0 0 100 60 rectfill\nshowpage\n%%EOF')
        im=vector_support.eps_image(p);self.assertEqual(im.size,(1000,1000))

if __name__=='__main__':unittest.main()
