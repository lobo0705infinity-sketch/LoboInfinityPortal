"""Run standard persistence, rotation and renderer scenarios against catalog bags."""
import sys, runpy
from pathlib import Path
from release import HERE,read,need,collection_keys
import runtime
root=HERE.parents[1]/'tts-map-controls-standard'
def main():
    directory=Path(sys.argv[1])
    keys=collection_keys(directory)
    # Preserve the original persistence scenarios and Nereid's lifted deck
    # slot. Use the regular Uplink Center setup in place of its event copy.
    fixtures={1:'1010b1',3:'100135',6:'1005e4',8:'1008da',44:'6cfe54',
              47:'7759f1',70:'f5452f',105:'be7400'}
    for index,key in fixtures.items():
        j=keys.index(key)
        keys[index-1],keys[j]=keys[j],keys[index-1]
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
