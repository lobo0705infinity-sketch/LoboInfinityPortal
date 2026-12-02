from mesh import *
def hull_y(x):return 8.65+1.52*math.cos((x-.65)*math.pi/30)
def foot():
    pts=[(-14,-8.96),(-12.60,-10.50),(-6.9,-11),(9.6,-11),(13.65,-9.81),(14,-8.40),(14,hull_y(14)+.30)]
    pts+=[(x,hull_y(x)+.3) for x in np.arange(13,-14,-1)];pts.append((-14,hull_y(-14)+.3));return pts
def deck():
    m=Mesh('continuous-deck',(0,-8,0),'deck');q=foot()
    for i in range(1,len(q)-1):
        pts=[(x,y,0) for x,y in [q[0],q[i],q[i+1]]];m.face(pts,'whole',[((x+14)/28,(y+11)/21.6) for x,y,z in pts],aim=(0,0,1))
    # Several simple convex deck segments, contacting at seams, produce a continuous collision surface.
    for i in range(1,len(q)-1):
        ring=[q[0],q[i],q[i+1]]
        if abs(np.cross(np.subtract(ring[1],ring[0]),np.subtract(ring[2],ring[0])))>.001:m.collide(ring,-.17,0)
    return m
def girder(m,a,b,w,h):
    for z in (0,h-.085):m.beam((a[0],a[1],a[2]+z),(b[0],b[1],b[2]+z),w,.085,'zinc')
    m.beam((a[0],a[1],a[2]+h/2-.045),(b[0],b[1],b[2]+h/2-.045),w*.24,h-.10,'gun')
def skeleton(aft=False):
    m=Mesh('aft-keel' if aft else 'armored-keel',(0,-2,-1.3));q=foot();basez=-2.85
    for j in range(len(q)):
        if (j>=12)!=aft:continue
        a=np.array(q[j]);b=np.array(q[(j+1)%len(q)]);l=np.linalg.norm(b-a);mid=(a+b)/2
        angle=math.degrees(math.atan2((b-a)[1],(b-a)[0]));exposed=(j in (0,1,2,3,4) or j==len(q)-1)
        with m.at(*mid,0,angle):
            # The cut side exposes pressure plates, two deck beams and the pipe space between.
            m.box(0,.145,-.20,l+.025,.44,.20,'gun','hull',.025,.025,col=True)
            m.box(0,.18,-.39,l+.025,.53,.17,'bone','zinc',.024,.018)
            m.box(0,.19,-2.58,l+.06,.58,.21,'gun','zinc',.04,.02)
            m.box(0,.31,-2.80,l,.58,.24,'blue','gun',.04,.022,col=True)
            m.box(0,.72,-2.39,l,.17,2.0,'char','gun',.04,.025)
            n=max(1,int(l/2.65+.35));span=l/n
            for k in range(n):
                xx=-l/2+span*(k+.5)
                if exposed and span>1.1:
                    m.decal(xx,.622,-2.17,span*.85,1.53,'pipes' if (k+j)%3 else 'relay')
                    for z,off,mat,rad in [(-.95,.43,'copper',.066),(-1.13,.44,'gun',.11),(-1.86,.45,'zinc',.085)]:
                        m.rod((xx-span*.48,off,z),(xx+span*.48,off,z),rad,mat,9)
                    m.beam((xx-span*.44,.04,-2.39),(xx+span*.44,.04,-.44),.11,.14,'hull')
                m.box(xx-span*.47,.12,-2.45,.15,.51,2.1,'hull','zinc',.03,.013)
                for z in (-.51,-2.30):
                    m.rod((xx-span*.47,-.13,z),(xx-span*.47,-.17,z),.070,'zinc',6)
            if l>7:
                m.decal(l*.32,-.133,-2.31,2.17,.61,'numbers')
    return m
def hatchframe(m,cx,cy,base,innerW,innerH,yaw=0,depth=.60,wall='.'):
    with m.at(cx,cy,base,yaw):
        xx=innerW/2;cut=min(.54,xx*.30);h=innerH
        inner=[(-xx,0),(-xx,h-cut),(-xx+cut,h),(xx-cut,h),(xx,h-cut),(xx,0)]
        outer=[(-xx-.30,0),(-xx-.30,h-cut+.14),(-xx+cut-.13,h+.32),(xx-cut+.13,h+.32),(xx+.30,h-cut+.14),(xx+.30,0)]
        for i in range(5):
            poly=[inner[i],inner[i+1],outer[i+1],outer[i]];m.xz(poly,-depth/2,depth/2,'gun',True)
            for yy in (-depth/2-.04,depth/2+.04):
                a,b=inner[i],inner[i+1];m.beam((a[0],yy,a[1]),(b[0],yy,b[1]),.10,.095,'zinc')
        for s in (-1,1):
            m.box(s*(xx+.18),-depth*.55,.61,.23,.14,.45,'ochre','zinc',.045,.026)
            m.box(s*(xx+.18),-depth*.55,h-.70,.25,.16,.32,'gun',b=.04)
            m.decal(s*(xx+.18),-depth*.55-.09,h-.65,.12,.15,'amber')
        m.box(0,-depth*.55,h+.08,min(innerW*.54,1.32),.14,.15,'gun',b=.04)
        m.decal(0,-depth*.55-.074,h+.105,min(innerW*.46,1.2),.075,'strip')
def hull_bays():
    m=Mesh('pressure-hull',(0,8.7,0));ranges=[(-14,-10.4),(-10.4,-6.4),(-6.4,-2.0),(4.6,8.4),(8.4,11.5),(11.5,14)]
    for k,(x0,x1) in enumerate(ranges):
        y0,y1=hull_y(x0),hull_y(x1);l=math.hypot(x1-x0,y1-y0);mid=(x1+x0)/2
        h=[3.54,4.03,4.48,4.56,4.22,3.67][k]
        with m.at(mid,(y0+y1)/2,0,math.degrees(math.atan2(y1-y0,x1-x0))):
            # Sidewalls are built in four angled strips with the feet and crowns raked inboard.
            layer=[(-.27,0),(-.06,.56),(.17,2.58),(-.17,h-.36),(-.43,h)]
            for j in range(len(layer)-1):
                (y,z),(by,bz)=layer[j:j+2]
                aa=[(-l/2,y,z),(l/2,y,z),(l/2,by,bz),(-l/2,by,bz)]
                bb=[(x,t+.42,w) for x,t,w in aa];m.col(aa,bb)
                m.face(aa,['blue','hull','bone','gun'][j],aim=(0,-1,0));m.face(bb,'gun',aim=(0,1,0))
                for n in (0,1,2,3):m.face([aa[n],bb[n],bb[(n+1)%4],aa[(n+1)%4]],'zinc',aim=(0,0,1) if n==2 else None)
            m.box(0,-.16,.51,l-.08,.21,.20,'blue',b=.045)
            m.box(0,-.19,h-.20,l+.025,.46,.16,'gun','zinc',.03,.02)
            m.box(0,-.14,2.18,l-.21,.07,.13,'blue',b=.01)
            # Functional panels are inset between actual ribs, with 3D pipes, collars and dog handles.
            mat=['relay','pipes','relay','instrument','pipes','relay'][k]
            wid=l-.83
            m.box(0,-.13,.66,wid+.10,.18,1.49,'gun','hull',.10,.035)
            m.decal(0,-.23,.69,wid-.08,1.4,mat)
            for xx in (-wid*.46,wid*.46):
                for z0 in (.74,1.99):m.rod((xx,-.225,z0),(xx,-.286,z0),.046,'zinc',6)
            if k in (1,4):
                for r,z1 in enumerate((.88,1.12,1.87)):
                    m.squig([(-l*.43,-.38,z1),(-l*.24,-.42,z1),(.04,-.46,z1+.15),(l*.20,-.46,z1+.18),(l*.39,-.40,z1+.01)],.050 if r!=1 else .077,'copper' if r==0 else 'zinc' if r==2 else 'rubber',7)
            m.decal(0,-.20,h-.91,min(2.1,wid*.81),.49,'numbers' if k%2==0 else 'dockmark')
            # Exterior armor shows in the vessel-side view and at the cuts to the superstructure.
            m.box(0,.39,1.02,l-.27,.28,1.32,'blue','gun',.09,.06)
            for r in (-1,1):
                m.rod((r*l*.24,.56,1.24),(r*l*.24,.60,1.24),.12,'zinc',7)
            # An undulating transverse rib frames each compartment.
            for side in ([-1,1] if k in (0,2,3,5) else [-1]):
                xx=side*(l*.5-.13)
                pts=[(xx,-.57,.04),(xx,-.31,.66),(xx,-.09,2.55),(xx,-.43,h-.33),(xx,-.76,h+.03)]
                for a,b in zip(pts[:-1],pts[1:]):
                    m.beam(a,b,.31,.27,'gun',True)
                    aa=(a[0]-.12,a[1]-.12,a[2]);bb=(b[0]-.12,b[1]-.12,b[2]);m.beam(aa,bb,.083,.11,'zinc')
                m.box(xx,-.54,.02,.57,.66,.12,'gun','tread',.11,.02)
    return m
def docking_port():
    m=Mesh('docking-collar',(1.3,8.65,0))
    with m.at(1.3,9.58):
        # Human square-shouldered flange, with the curved seal of the craft visible behind it.
        hatchframe(m,0,-.18,0,4.28,3.06,0,.77)
        for s in (-1,1):
            outline=[(s*2.47,0),(s*3.35,0),(s*3.37,4.20),(s*2.89,4.40),(s*2.31,3.64),(s*2.45,2.9)]
            if s==-1:outline.reverse()
            m.xz(outline,-.28,.73,'hull',True)
            m.box(s*2.78,-.22,.09,.77,1.0,.44,'gun','tread',.14,.045,col=True)
            for z in (1.02,2.31): 
                m.box(s*2.75,-.48,z,.62,.62,.53,'ochre','zinc',.085,.065,col=True)
                m.rod((s*2.72,-.68,z+.26),(s*2.72,-.95,z+.26),.174,'gun',12)
                m.rod((s*2.72,-.94,z+.26),(s*2.72,-.99,z+.26),.107,'amber',12)
            for j in range(2):
                x=s*(3.03+j*.135);m.squig([(x,.04,.35),(x,-.18,.86),(x,-.18,2.93),(x,-.07,3.41)],.048,'zinc' if j else 'copper',8)
        # Roof of pressure seal and label face span the full collar, with lit threshold.
        m.box(0,.13,3.42,5.76,.98,.37,'blue','hull',.18,.07,col=True)
        m.decal(0,-.374,3.47,2.96,.27,'dockmark')
        arch=[(-2.16,.03),(-2.16,2.28),(-1.52,3.0),(1.52,3.0),(2.16,2.28),(2.16,.03)]
        for i in range(10):
            y=.20+i*.23
            for j in range(5):
                a,b=arch[j],arch[j+1];m.beam((a[0],y,a[1]),(b[0],y,b[1]),.13,.16,'rubber' if i%3 else 'zinc')
        for side in (-1,1):
            m.box(side*2.18,1.16,.06,.19,2.23,2.17,'gun','deepcoat',.05,.025,col=True)
        m.box(0,1.16,2.90,3.10,2.26,.15,'gun','deepcoat',.05,.02,col=True)
        for xx in (-1.82,1.82):
            for i in range(4):
                yy=.30+i*.49
                m.box(xx,yy,.52,.105,.33,.045,'amber',b=.018,edge=.008)
                m.box(xx,yy,2.04,.12,.25,.12,'strip',b=.025,edge=.012)
        m.box(0,.45,2.83,1.87,.29,.063,'strip',b=.05,edge=.015)
        # The short lip on the human deck is an articulated ramp, pitched into the hatch.
        for j in range(8):
            y=-2.01+j*.28;hh=.035+.064*j
            m.box(0,y,0,3.48+j*.055,.29,hh,'gun','tread',.025,.009,col=True)
            m.box(0,y-.10,hh,.91,.035,.014,'ochre',b=.005,edge=0)
        for s in (-1,1):
            m.beam((s*1.70,-2.10,.055),(s*1.96,.20,.53),.12,.09,'zinc')
        m.box(0,1.04,.08,3.96,2.27,.431,'gun','tread',.08,.025,col=True)
    return m

def aft_skeleton():return skeleton(True)
