"""Run standard persistence, rotation and renderer scenarios against catalog bags."""
import sys, runpy
from pathlib import Path
from release import HERE,read,need
import runtime
root=HERE.parents[1]/'tts-map-controls-standard'
def main():
    directory=Path(sys.argv[1])
    keys=sorted(p.stem for p in directory.glob('*.json'))
    need(keys==(HERE/'keys.txt').read_text().split(),'Map inventory mismatch')
    # Keep Nereid in the lifted-deck slot of the original Workshop regression.
    keys.remove('f5452f')
    keys.insert(69,'f5452f')
    for name in ['output','audit']:(root/name).mkdir(exist_ok=True)
    out=root/'output/Workshop-Save.json'
    with out.open('xb') as f:
        f.write(b'{"ObjectStates":[')
        for i,k in enumerate(keys):
            data=(directory/(k+'.json')).read_bytes()
            need(read(data)['GUID']==k,k+' GUID mismatch')
            if i:f.write(b',')
            f.write(data)
        f.write(b']}')
    for test in ['test_all_parallel.py','test_persistence.py','test_lifted_rotation.py']:
        runpy.run_path(str(root/test),run_name='__main__')
if __name__=='__main__':main()
