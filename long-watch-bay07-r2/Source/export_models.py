import argparse, json, importlib
from mesh import R
groups={'hull':('structure',['deck','skeleton','aft_skeleton','hull_bays','docking_port']),'craft':('craft',['make_craft','clamps']),'compartments':('compartments',['archive','coolant']),'fittings':('fittings',['gallery','lift','tractor','sled','power'])}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('group',choices=groups);name=p.parse_args().group
    module,funcs=groups[name];m=importlib.import_module(module);out=[]
    for f in funcs:
        item=getattr(m,f)().files();out.append(item);print(item,flush=True)
    (R/'work'/(name+'.json')).write_text(json.dumps(out))
