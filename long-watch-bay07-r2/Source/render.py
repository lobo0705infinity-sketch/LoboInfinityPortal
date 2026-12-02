"""Inspect the released TTS meshes, with no decorative geometry added to the section."""
import bpy, math, json, sys, os
from pathlib import Path
from mathutils import Vector
r=Path(__file__).resolve().parents[1];a=r/'assets';w=r/'work';o=r/'out'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=12;scene.cycles.use_denoising=False;scene.cycles.max_bounces=4;scene.cycles.transparent_max_bounces=2
scene.render.threads_mode='FIXED';scene.render.threads=10;scene.render.resolution_percentage=100
scene.world=bpy.data.worlds.new('Ambient light');scene.world.use_nodes=True
world=scene.world.node_tree
base=world.nodes.get('Background');base.inputs[0].default_value=(.48,.56,.68,1);base.inputs[1].default_value=.48
back=world.nodes.new('ShaderNodeBackground');back.inputs[0].default_value=(.048,.065,.082,1);back.inputs[1].default_value=.65
mix=world.nodes.new('ShaderNodeMixShader');rp=world.nodes.new('ShaderNodeLightPath');world.links.new(rp.outputs['Is Camera Ray'],mix.inputs[0]);world.links.new(base.outputs[0],mix.inputs[1]);world.links.new(back.outputs[0],mix.inputs[2]);world.links.new(mix.outputs[0],world.nodes.get('World Output').inputs['Surface'])
def mat(name,tex,norm=None,metal=.15,rough=.50):
    m=bpy.data.materials.new(name);m.use_nodes=True;net=m.node_tree;bs=net.nodes.get('Principled BSDF')
    bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
    im=net.nodes.new('ShaderNodeTexImage');im.image=bpy.data.images.load(str(tex),check_existing=True);net.links.new(im.outputs['Color'],bs.inputs['Base Color'])
    if norm:
        n=net.nodes.new('ShaderNodeTexImage');n.image=bpy.data.images.load(str(norm),check_existing=True);n.image.colorspace_settings.name='Non-Color';g=net.nodes.new('ShaderNodeNormalMap');g.inputs['Strength'].default_value=.47;net.links.new(n.outputs['Color'],g.inputs['Color']);net.links.new(g.outputs['Normal'],bs.inputs['Normal'])
    return m
mats={'trim':mat('Transfer bay steel and ceramic',a/'drydock-trim.jpg',a/'drydock-normal.jpg',.23,.42),'deck':mat('Ship deck plates',a/'flight-deck.jpg',a/'flight-deck-normal.jpg',.18,.57),'figure':mat('Crew suit',a/'crew-suit.jpg',metal=.04,rough=.63),'console':mat('Micro Art Studio | MiG',w/'native-console.jpg',metal=.13)}
def import_obj(path,item):
    vs=[];ns=[];uv=[];faces=[];ls=[]
    for line in path.open():
        words=line.split()
        if not words:continue
        if words[0] in ('v','vn'):
            x,y,z=map(float,words[1:4]);(vs if words[0]=='v' else ns).append((-z,-x,y))
        elif words[0]=='vt':uv.append(tuple(map(float,words[1:3])))
        elif words[0]=='f':
            ff=[tuple(int(q)-1 if q else -1 for q in v.split('/')) for v in words[1:]]
            faces.append([t[0] for t in ff]);ls.extend(ff)
    m=bpy.data.meshes.new(item['model']);m.from_pydata(vs,[],faces);m.update()
    ob=bpy.data.objects.new(item['model'],m);bpy.context.collection.objects.link(ob);ob.location=item['origin'];m.materials.append(mats[item['material']])
    uvset=m.uv_layers.new();uvset.data.foreach_set('uv',[z for q in ls for z in (uv[q[1]] if len(q)>1 and q[1]>=0 else (0,0))])
    if ns and all(len(q)>2 and q[2]>=0 for q in ls):
        for p in m.polygons:p.use_smooth=True
        m.normals_split_custom_set([ns[q[2]] for q in ls])
    print('Loaded',item['model'],len(faces),flush=True)
for grp in ['hull','craft','fittings','compartments','figure']:
    for item in json.loads((w/(grp+'.json')).read_text()):import_obj(a/(item['model']+'.obj'),item)
import_obj(w/'native-console.obj',dict(model='Approved console',origin=(0,-8,0),material='console'))
def orient(ob,target):ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
def light(name,location,target,power,size,color):
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;data.color=color;ob=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(ob);ob.location=location;orient(ob,target)
light('Overhead light',(-9,-9,19),(0,2,0),5700,15,(1,.90,.78));light('High dock light',(10,9,13),(0,5,1),4150,12,(.71,.83,1));light('Side fill',(-15,11,8),(0,9,2),1650,8,(.84,.90,1))
sun=bpy.data.lights.new('Shipyard high bays','SUN');sun.energy=.92;sun.angle=.3;ob=bpy.data.objects.new('Shipyard high bays',sun);bpy.context.collection.objects.link(ob);ob.rotation_euler=(.42,-.44,-.6)
cam=bpy.data.objects.new('Review camera',bpy.data.cameras.new('Review camera'));bpy.context.collection.objects.link(cam);scene.camera=cam
scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=-.18
scene.render.image_settings.file_format='JPEG';scene.render.image_settings.quality=94
shots={
 'Table':((-4.9,-25,37),(0,2.66,.6),'ORTHO',39.5,(1560,1330)),
 'Deck':((-5.60,3.78,1.53),(1.21,9.34,2.06),'PERSP',21,(1560,920)),
 'Gallery':((7.84,6.83,1.53),(2.3,-1.09,2.05),'PERSP',19,(1560,920)),
 'Dock':((16.4,24.8,11.1),(0.8,10.9,2.03),'PERSP',28,(1560,920))}
names=os.environ.get('SHOTS','Table,Deck,Gallery,Dock').split(',');test=os.environ.get('PROBE')=='1'
space=world.nodes.new('ShaderNodeTexEnvironment');space.image=bpy.data.images.load(str(a/'dock-day.jpg'))
for name in names:
    if name=='Table':
        if back.inputs[0].is_linked: world.links.remove(back.inputs[0].links[0])
        back.inputs[0].default_value=(.05,.069,.078,1);back.inputs[1].default_value=.71
    else:
        world.links.new(space.outputs['Color'],back.inputs[0]);back.inputs[1].default_value=1.25
    loc,dest,ct,lens,(width,height)=shots[name];cam.location=loc;orient(cam,dest);cam.data.type=ct;cam.data.lens=lens;cam.data.ortho_scale=lens;cam.data.clip_start=.04
    scene.render.resolution_x=int(width*(.47 if test else 1));scene.render.resolution_y=int(height*(.47 if test else 1));scene.cycles.samples=4 if test else 140
    scene.render.filepath=str((w if test else o)/(('probe-' if test else 'Bay-07-')+name+'.jpg'));bpy.ops.render.render(write_still=True)
