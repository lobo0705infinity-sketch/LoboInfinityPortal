import bpy
from pathlib import Path
import numpy as np,json,math
from mathutils import Vector
r=Path(__file__).resolve().parents[1];w=r/'work'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(r/'refs/scale.glb'))
bpy.context.scene.frame_set(4)
obj=next(o for o in bpy.context.scene.objects if o.type=='MESH')
im=next(i for i in bpy.data.images if i.packed_file)
(w/'figure-orig.png').write_bytes(im.packed_file.data)
dg=bpy.context.evaluated_depsgraph_get();ev=obj.evaluated_get(dg);m=ev.to_mesh();m.calc_loop_triangles()
v=np.array([tuple(ev.matrix_world@k.co) for k in m.vertices]); minimum=v.min(0);maximum=v.max(0);c=(minimum+maximum)*.5
scale=1.40/(maximum[2]-minimum[2])
v=(v-np.array([c[0],c[1],minimum[2]]))*scale+[0,0,.083]
uv=m.uv_layers.active.data
# Mapped into local design axes, with scale recorded in physical inches.
faces=[];norms=ev.matrix_world.to_3x3().inverted().transposed()
for tri in m.loop_triangles:
    faces.append([[list(v[m.loops[ix].vertex_index]),list(uv[ix].uv),list((norms@m.corner_normals[ix].vector).normalized())] for ix in tri.loops])
(w/'figure-faces.json').write_text(json.dumps(faces))
print('Figure posed',len(faces),'bounds',minimum,maximum)
