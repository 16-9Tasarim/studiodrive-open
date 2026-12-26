import unittest,tempfile,json
from pathlib import Path
from unittest.mock import patch
import server,nas_discovery as nas

class NasTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);self.config=self.root/'connections.json';self.share=self.root/'Projeler';self.share.mkdir()
        self.config.write_text(json.dumps([{'name':'PC','path':str(self.root),'type':'local'}]))
        for p in (patch.object(server,'CONFIG',self.config),patch.dict(nas.STATUS)):p.start();self.addCleanup(p.stop)
        self.addCleanup(self.tmp.cleanup)
    def names(self):return [s['name'] for s in json.loads(self.config.read_text('utf-8'))]
    def windows(self,drives):
        # Only the module's view of the OS changes; pathlib keeps the real one.
        fake=type('os',(),{'name':'nt'})
        for p in (patch.object(nas,'os',fake),patch.object(nas,'network_drives',return_value=drives)):p.start();self.addCleanup(p.stop)
    def test_adds_new_drive_once_and_keeps_order(self):
        self.windows([('Z:\\',str(self.share))])
        self.assertEqual(len(nas.scan()['added']),1);self.assertEqual(self.names()[0],'PC');self.assertEqual(len(self.names()),2)
        self.assertEqual(nas.scan()['added'],[]);self.assertEqual(len(self.names()),2);self.assertEqual(len(nas.STATUS['shares']),1)
    def test_startup_check_does_not_change_storage_list(self):
        self.windows([('Z:\\',str(self.share))]);d=nas.scan(add=False)
        self.assertEqual(len(d['shares']),1);self.assertEqual(self.names(),['PC'])
    def test_known_drive_letter_is_not_duplicated(self):
        self.config.write_text(json.dumps([{'name':'NAS','path':'z:/','type':'local'}]))
        self.windows([('Z:\\',str(self.share))]);self.assertEqual(nas.scan()['added'],[]);self.assertEqual(self.names(),['NAS'])
    def test_unreachable_drive_is_reported(self):
        self.windows([('Z:\\',str(self.root/'kapali'))]);d=nas.scan()
        self.assertEqual((len(d['errors']),d['added'],d['checked']),(1,[],1));self.assertEqual(self.names(),['PC'])
    def test_other_systems_explain_instead_of_failing(self):
        with patch.object(nas,'os',type('os',(),{'name':'posix'})):d=nas.scan()
        self.assertEqual(len(d['errors']),1);self.assertEqual(self.names(),['PC'])

if __name__=='__main__':unittest.main()
