"""Isolated API contract simulation; no network, no refs, no manifest writes."""
import hashlib,json,base64,unittest
from unittest.mock import patch
import build_reviewed as b
class TestDetached(unittest.TestCase):
 def test_exact_tree_no_ref(self):
  calls=[];tree=[];payloads=[b'first',b'second',b'third',b'fourth'];tree_sha='1'*40;commit_sha='2'*40
  def api(method,path,value=None):
   calls.append((method,path))
   if method=='POST' and path.endswith('/blobs'):
    raw=base64.b64decode(value['content']);self.assertIn(raw,payloads)
    return {'sha':hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\x00'+raw).hexdigest()}
   if method=='POST' and path.endswith('/trees'):
    tree.extend(value['tree']);self.assertEqual(len(tree),4);return {'sha':tree_sha}
   if method=='POST' and path.endswith('/commits'):
    self.assertEqual(value['tree'],tree_sha);self.assertEqual(value['parents'],[])
    return {'sha':commit_sha}
   if path.endswith('/commits/'+commit_sha):return {'tree':{'sha':tree_sha}}
   if path.endswith('/trees/'+tree_sha+'?recursive=1'):return {'truncated':False,'tree':tree}
   self.fail('unexpected API path '+path)
  with patch.object(b,'gh',api):
   self.assertEqual(b.upload_detached(payloads),commit_sha)
  self.assertEqual(len(calls),8)
  self.assertFalse(any('/refs' in p or 'release.json' in p for _,p in calls))
 def test_blob_mismatch_fail_closed(self):
  calls=[]
  def api(method,path,value=None):
   calls.append(path);return {'sha':'0'*40}
  with patch.object(b,'gh',api):
   with self.assertRaisesRegex(ValueError,'remote blob SHA mismatch'):b.upload_detached([b'x']*4)
  self.assertEqual(len(calls),1)
if __name__=='__main__':unittest.main()
