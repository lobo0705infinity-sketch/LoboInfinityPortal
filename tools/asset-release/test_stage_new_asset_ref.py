import base64, copy, os, pathlib, subprocess, tempfile, unittest
from contextlib import contextmanager
from stage_new_asset_ref import stage, guard_bytes, guard, Refused, validate_tree, GUARD, prepare_local, local_tree

S="a"*40
T="b"*40
U="c"*40
V="d"*40
H="e"*40
G="f"*40
B="assets/fixture-qa"
P="fixture/texture.jpg"

class Fake:
    def __init__(self, existing_guard=None, exists=False, app=False, mutate=False):
        self.exists=exists
        self.calls=[]
        self.cfg=existing_guard
        self.mutate=mutate
        self.old=[{"path":P,"type":"blob","mode":"100644","sha":H}]
        if existing_guard is not None:
            self.old.append({"path":GUARD,"type":"blob","mode":"100644","sha":G})
        if app:
            self.old.append({"path":"lobo-infinity-portal/package.json","type":"blob","mode":"100644","sha":H})
        self.new=copy.deepcopy(self.old)
        self.created=False
        self.new_guard=existing_guard
    def __call__(self, method, path, data=None, allow_missing=False):
        self.calls.append((method,path,data))
        if "/ref/heads/" in path:
            return {"object":{"sha":getattr(self, "commit", V)}} if self.exists or self.created else None
        if method=="GET" and path.endswith("commits/"+S):
            return {"tree":{"sha":T}}
        if method=="GET" and path.endswith("commits/"+V):
            return {"tree":{"sha":U}}
        if method=="GET" and path.endswith("trees/"+T+"?recursive=1"):
            return {"truncated":False,"tree":self.old}
        if method=="GET" and path.endswith("trees/"+U+"?recursive=1"):
            if self.mutate:
                self.new[0]["sha"]="1"*40
            return {"truncated":False,"tree":self.new}
        if method=="GET" and "/blobs/" in path:
            value=self.new_guard if path.endswith("1"*40) else self.cfg
            return {"encoding":"base64","content":base64.b64encode(value.encode()).decode()}
        if method=="POST" and path.endswith("/trees"):
            self.new_guard=data["tree"][0]["content"]
            self.new=[r for r in self.new if r["path"]!=GUARD]+[{"path":GUARD,"type":"blob","mode":"100644","sha":"1"*40}]
            return {"sha":U}
        if method=="POST" and path.endswith("/commits"):
            return {"sha":V}
        if method=="POST" and path.endswith("/refs"):
            assert data["sha"] in (S,V)
            self.created=True
            self.commit=data["sha"]
            return {"object":{"sha":data["sha"]}}
        raise AssertionError((method,path,data))

class Tests(unittest.TestCase):
    def test_read_only_default(self):
        f=Fake()
        self.assertFalse(stage(S,B,api=f)["published"])
        self.assertTrue(all(m=="GET" for m,_,_ in f.calls))
    def test_ref_published_last(self):
        f=Fake()
        self.assertTrue(stage(S,B,True,api=f)["published"])
        writes=[p.rsplit("/",1)[1] for m,p,d in f.calls if m=="POST"]
        self.assertEqual(writes,["trees","commits","refs"])
        self.assertEqual(f.new_guard,guard_bytes(B))
    def test_replace_only_recognized_old_guard(self):
        f=Fake(guard_bytes("assets/old"))
        stage(S,B,True,api=f)
        self.assertEqual(f.new_guard,guard_bytes(B))
    def test_exact_guard_reuses_detached_commit(self):
        f=Fake(guard_bytes(B))
        result=stage(S,B,True,api=f)
        self.assertEqual(result["commit"],S)
        writes=[p.rsplit("/",1)[1] for m,p,d in f.calls if m=="POST"]
        self.assertEqual(writes,["refs"])
    def test_real_app_refused(self):
        f=Fake(app=True)
        with self.assertRaises(Refused):stage(S,B,True,api=f)
        self.assertFalse(any(m=="POST" for m,_,_ in f.calls))
    def test_incompatible_vercel_refused(self):
        f=Fake('{"buildCommand":"npm run build"}')
        with self.assertRaises(Refused):stage(S,B,True,api=f)
        self.assertFalse(any(m=="POST" for m,_,_ in f.calls))
    def test_existing_ref_refused(self):
        f=Fake(exists=True)
        with self.assertRaises(Refused):stage(S,B,True,api=f)
        self.assertFalse(any(m=="POST" for m,_,_ in f.calls))
    def test_changed_blob_refused(self):
        f=Fake(mutate=True)
        with self.assertRaises(Refused):stage(S,B,True,api=f)
        self.assertFalse(f.created)
    def test_truncated_refused(self):
        with self.assertRaises(Refused):validate_tree({"truncated":True,"tree":[]})
    def test_main_refused(self):
        with self.assertRaises(Refused):stage(S,"main",True,api=Fake())

class LocalTests(unittest.TestCase):
    @contextmanager
    def repo(self, has_app=False, old_guard=None):
        original=os.getcwd()
        with tempfile.TemporaryDirectory() as work:
            os.chdir(work)
            try:
                for cmd in [["init","-q"],["config","user.name","fixture"],["config","user.email","fixture@example.invalid"]]:
                    subprocess.run(["git",*cmd],check=True)
                pathlib.Path("fixture").mkdir()
                pathlib.Path("fixture/texture.jpg").write_bytes(b"synthetic image asset bytes")
                if has_app:
                    pathlib.Path("lobo-infinity-portal").mkdir()
                    pathlib.Path("lobo-infinity-portal/package.json").write_text("{}")
                if old_guard is not None:
                    pathlib.Path(GUARD).parent.mkdir(exist_ok=True)
                    pathlib.Path(GUARD).write_text(old_guard)
                subprocess.run(["git","add","."],check=True)
                subprocess.run(["git","commit","-qm","fixture"],check=True)
                sha=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip()
                yield sha
            finally:
                os.chdir(original)
    def test_local_new_guard_preserves_asset_and_refs(self):
        with self.repo() as source:
            before=local_tree(source)
            result=prepare_local(source,B)
            self.assertEqual(subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip(),source)
            self.assertEqual(subprocess.check_output(["git","status","--porcelain"],text=True),"")
            self.assertEqual(local_tree(result["commit"])[P],before[P])
            self.assertEqual(subprocess.check_output(["git","show",result["commit"]+":"+GUARD],text=True),guard_bytes(B))
    def test_local_old_branch_guard_replaced(self):
        with self.repo(old_guard=guard_bytes("assets/old")) as source:
            result=prepare_local(source,B)
            self.assertEqual(subprocess.check_output(["git","show",result["commit"]+":"+GUARD],text=True),guard_bytes(B))
    def test_local_exact_guard_does_not_create_commit(self):
        with self.repo(old_guard=guard_bytes(B)) as source:
            self.assertEqual(prepare_local(source,B)["commit"],source)
    def test_local_application_refused(self):
        with self.repo(has_app=True) as source:
            with self.assertRaises(Refused):prepare_local(source,B)
    def test_local_incompatible_guard_refused(self):
        with self.repo(old_guard='{"buildCommand":"npm run build"}') as source:
            with self.assertRaises(Refused):prepare_local(source,B)

if __name__=="__main__":unittest.main()
