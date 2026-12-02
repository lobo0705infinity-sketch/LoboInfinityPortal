from mesh import *
from PIL import Image
x,y,z=-1.55,5.03,.01
m=Mesh('deck-crew',(x,y,z),'figure')
im=Image.open(W/'figure-orig.png').convert('RGB')
base=Image.new('RGB',(im.width,im.height+32),(43,45,46));base.paste(im,(0,0))
base.save(A/'crew-suit.jpg',quality=94)
f=im.height/base.height
with m.at(x,y,z,22):
    for t in json.loads((W/'figure-faces.json').read_text()):
        m.face([vv[0] for vv in t],'whole',[(vv[1][0],(1-f)+vv[1][1]*f) for vv in t],[vv[2] for vv in t])
    rings=[(.466,0),(.492126,.023),(.492126,.041),(.464,.085)]
    for (r,z0),(rr,z1) in zip(rings[:-1],rings[1:]):
        for i in range(40):
            a,b=math.tau*i/40,math.tau*(i+1)/40
            m.face([(r*math.cos(a),r*math.sin(a),z0),(r*math.cos(b),r*math.sin(b),z0),(rr*math.cos(b),rr*math.sin(b),z1),(rr*math.cos(a),rr*math.sin(a),z1)],'whole',[(.2,.01),(.4,.01),(.4,.016),(.2,.016)],aim=(math.cos(a),math.sin(a),.2))
    for rad,h,s in [(rings[0][0],0,-1),(rings[-1][0],.085,1)]:
        q=[(a,b,h) for a,b in circle(0,0,rad,40)];m.face(q,'whole',[(.25,.017)]*40,aim=(0,0,s))
    m.collide(circle(0,0,.492126,20),0,.085)
    m.collide(circle(0,0,.24,12),.084,1.33)
(W/'figure.json').write_text(json.dumps([m.files()]))
