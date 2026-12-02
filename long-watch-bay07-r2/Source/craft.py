from mesh import *
from scipy.interpolate import PchipInterpolator
# Axial sections give the boarding launch a flattened keel, full shoulder and separate drive end.
xs=np.array([-10.2,-9.93,-9.3,-8.13,-6.85,-5.2,-2.4,1.0,4.4,6.65,8.5,9.63,10.17,10.42])
ys=[.37,.97,1.62,1.82,2.17,2.45,2.53,2.57,2.49,2.23,2.06,1.83,1.30,.52]
zs=[.37,.82,1.25,1.39,1.78,1.97,2.0,1.98,1.92,1.83,1.70,1.42,.97,.37]
cy=[13.63,13.65,13.67,13.72,13.72,13.76,13.81,13.81,13.77,13.69,13.58,13.55,13.53,13.53]
cz=[2.30,2.31,2.35,2.48,2.50,2.48,2.45,2.47,2.47,2.47,2.39,2.26,2.21,2.23]
fun=[PchipInterpolator(xs,v,extrapolate=True) for v in (ys,zs,cy,cz)]
def pos(x,t,offset=0):
    a=math.radians(t);ry,rz,y,z=[float(f(x)) for f in fun]
    s,c=math.sin(a),math.cos(a)
    # Slightly boxier cross section, characteristic of an armored troop capsule.
    def sp(k,p):return math.copysign(abs(k)**p,k) if abs(k)>1e-8 else 0.0
    return np.array((x,y+(ry+offset)*sp(s,.80),z+(rz+offset)*sp(c,.82)))
def norm(x,t):
    n=unit(np.cross(pos(x+.008,t)-pos(x-.008,t),pos(x,t+.13)-pos(x,t-.13)))
    radial=pos(x,t)-np.array((x,fun[2](x),fun[3](x)))
    return n if np.dot(n,radial)>0 else -n
def patch(m,x0,x1,t0,t1,r,mat,nx=6,nt=7):
    px=np.linspace(x0,x1,nx+1);ta=np.linspace(t0,t1,nt+1)
    p=[[pos(x,t,r) for t in ta] for x in px];nn=[[norm(x,t) for t in ta] for x in px]
    for i in range(nx):
        for j in range(nt):
            k=[(i,j),(i+1,j),(i+1,j+1),(i,j+1)]
            uv=[(.04+.92*i0/nx,.04+.92*j0/nt) for i0,j0 in k]
            m.face([p[a][b] for a,b in k],mat,uv,[nn[a][b] for a,b in k],nn[i][j])
def raceline(m,x0,x1,t,mat,r=.033,scale=.06):
    m.tube([pos(x,t,scale) for x in np.linspace(x0,x1,18)],r,mat,6)
def arc(m,x,t0,t1,r,mat,ofs=0,n=16):m.tube([pos(x,t,ofs) for t in np.linspace(t0,t1,n)],r,mat,7)
def make_craft():
    m=Mesh('boarding-launch',(0,13.8,2.25))
    # Base surfaces are completely present except for the physical side airlock.
    sections=[-10.19,-9.3,-8.13,-6.85,-4.9,-2.15,-.98,3.59,5.0,6.65,8.5,9.65,10.4]
    angles=[-180,-150,-105,-63,-46,-12,20,58,96,135,180]
    for i,(a,b) in enumerate(zip(sections[:-1],sections[1:])):
        for l,u in zip(angles[:-1],angles[1:]):
            if a==-.98 and l>=-150 and u<=-63:continue
            patch(m,a,b,l,u,.0,'deepcoat' if l<-150 or l>=135 else 'coat',1 if b-a<.5 else 3,4)
    # Independent ceramic shell segments have a dark reveal and a rolled metal return at each seam.
    plates=[(-8.38,-6.87,-59,-5),(-6.72,-4.58,-65,-5),(-4.42,-1.02,-59,-5),(-.85,3.34,-53,-5),(3.51,6.32,-59,-5),(6.52,9.12,-61,-5),
      (-8.20,-6.20,9,66),(-6.10,-2.85,9,64),(-2.74,.52,9,64),(.65,4.22,9,66),(4.36,7.12,9,66),(7.24,9.32,9,66),
      (-6.65,-3.65,77,115),(-3.51,.60,77,115),(.73,4.55,77,115),(4.72,7.87,77,115),(-7.69,-5.31,-131,-75),(-5.14,-1.14,-131,-75),(3.78,6.12,-131,-75),(6.28,8.91,-129,-75)]
    for i,(a,b,l,u) in enumerate(plates):
        patch(m,a,b,l,u,.060,'coat' if i%4 else 'deepcoat',5,5)
        for x in (a,b):arc(m,x,l,u,.030,'gun',.047,7)
    # Recessed dorsal heat-exchanger spine and individually formed fins.
    patch(m,-8.80,8.05,-5,8,.073,'rubber',26,4)
    for x in np.arange(-8.60,7.98,.43):
        m.beam(pos(x,-3.7,.091),pos(x,6.8,.091),.076,.048,'gun')
    for t in (-5.4,8.25):raceline(m,-8.8,8.05,t,'deepcoat',.054,.095)
    for t in (69.8,72.2):raceline(m,-6.80,8.52,t,'deepcoat',.073,.115)
    for a,b in [(-6.55,-4.72),(-2.55,.12),(1.87,4.28),(6.33,7.72)]:
        raceline(m,a,b,70,'violetlight',.036,.14)
    # Two independent propulsion/blister pods flank a mechanical aft collar.
    for side in (-1,1):
        pts=[(-9.63,13.72+side*1.11,2.10),(-9.04,13.72+side*1.56,2.22),(-7.85,13.72+side*1.94,2.33),(-6.72,13.72+side*2.06,2.42)]
        m.tube(pts,.5,'deepcoat',16,[.40,.63,.60,.28])
        for i in range(6):
            x=-9.45+i*.30;y=13.72+side*(1.34+.16*i)
            m.beam((x,y,1.88),(x+.15,y+side*.22,2.40),.092,.07,'zinc')
    # The truncated armored end reads across the table as a hull cap rather than a sphere.
    for x,t,mat in [(-10.13,0,'gun'),(10.37,1,'deepcoat')]:
        ring=[pos(x,a,.005) for a in np.arange(-180,180,8)]
        m.face(ring,mat,aim=(-1,0,0) if x<0 else (1,0,0))
    for x,rs,r2,mat in [(-10.18,.45,.54,'gun'),(-10.33,.55,.48,'zinc'),(-10.41,.44,.39,'rubber'),(-10.49,.31,.28,'cyan')]:
        m.rod((x,13.63,2.3),(x-.093,13.63,2.3),rs,mat,24,r2)
    # Angular forward pressure plug sits proud of the rounded nose.
    for x0,x1,a,b,mat in [(9.75,10.04,1.32,1.30,'deepcoat'),(10.04,10.39,1.30,1.22,'coat'),(10.39,10.50,1.22,1.17,'gun'),(10.50,10.57,.76,.72,'zinc'),(10.57,10.61,.59,.58,'deepcoat')]:
        m.rod((x0,13.53,2.22),(x1,13.53,2.22),a,mat,10,b)
    for ss in (-1,1):
        m.rod((10.613,13.53+ss*.22,2.29),(10.625,13.53+ss*.22,2.29),.095,'rubber',10)
    # Prominent ribbed drive shroud and paired vent recesses.
    for x in (-8.68,-8.51,-7.55):arc(m,x,-174,174,.080,'deepcoat' if x<-8.53 else 'gun',.071,42)
    for x in (6.55,7.00,7.46,7.92):
        arc(m,x,-116,-82,.044,'gun',.12,9)
    # Tall armored aft drive collar and segmented fins stand proud of the slim forward body.
    for lo,hi,ofs,mt in [(-9.70,-9.39,.17,'gun'),(-9.39,-8.97,.36,'deepcoat'),(-8.97,-8.24,.45,'coat'),(-8.24,-7.95,.27,'gun')]:
        for t in range(-160,165,40):patch(m,lo,hi,t,t+38,ofs,mt,2,4)
    for side in (-1,1):
        for x in (-9.40,-9.04,-8.69,-8.33):
            yy=13.72+side*1.46
            m.beam((x,yy,1.85),(x-.30,yy+side*1.12,1.32),.25,.26,'deepcoat')
            m.beam((x-.30,yy+side*1.12,1.32),(x-.67,yy+side*1.28,1.28),.21,.16,'gun')
    # The dorsal duct narrows into a raised aft fairing; the rest of the upper surface reads as smooth armor.
    pp=[(-8.10,13.73,4.02),(-7.65,13.75,4.36),(-6.12,13.76,4.59),(-4.58,13.78,4.59),(-2.75,13.80,4.46)]
    m.tube(pp,.40,'deepcoat',16,[.32,.49,.56,.39,.11])
    for side in (-1,1):
        m.squig([(-8.10,13.73+side*.23,4.18),(-7.60,13.75+side*.44,4.55),(-6.12,13.76+side*.54,4.72),(-4.71,13.78+side*.35,4.71),(-2.88,13.80+side*.08,4.5)],.068,'gun',8)
    # Interior aperture and flexible joint: end-on stripes give the portal physical thickness.
    for x in (-.98,3.59):arc(m,x,-150,-63,.112,'gun',.025,17)
    for theta in (-150,-63):raceline(m,-.98,3.59,theta,'gun',.095,.020)
    floor=.495
    m.box(1.30,12.92,floor-.13,4.52,2.82,.13,'rubber','deepcoat',.10,.015,col=True)
    m.box(1.30,14.52,floor,4.55,.16,2.89,'deepcoat','gun',.12,.05,col=True)
    for s in (-1,1):
        m.box(1.30+s*1.08,14.31,.76,1.96,.26,2.19,'deepcoat','gun',.19,.07)
        for z in (.97,1.12,2.45):m.beam((1.30+s*.37,14.156,z),(1.30+s*1.59,14.156,z+.09),.042,.042,'violetlight')
    for ss in (-1,1):
        m.beam((1.3+ss*1.69,14.14,.92),(1.3+ss*1.69,14.14,2.04),.10,.08,'violetlight')
        m.beam((1.3+ss*1.69,14.14,2.04),(1.3+ss*1.33,14.14,2.47),.10,.08,'violetlight')
    # Collision envelopes keep the threshold and inner walking floor independent.
    for a,b in [(-10.20,-7.0),(-7,-3.3),(-3.3,-1.0),(3.60,6.6),(6.6,9.4),(9.4,10.3)]:
        mid=(a+b)/2;rad=float(fun[0](mid))*.86
        m.collide(square(mid,float(fun[2](mid)),b-a,2*rad,.29),.56,float(fun[3](mid)+fun[1](mid))-.09)
    m.collide(square(1.30,15.37,4.56,1.2,.20),.57,3.60)
    m.collide(square(1.30,12.58,4.58,2.90,.20),3.48,4.30)
    return m
def clamps():
    m=Mesh('capture-clamps',(1,10.6,1.8))
    for side,x in [(-1,-4.58),(1,6.84)]:
        # Inboard yellow hinge body and a double-link hydraulic jaw reaching the alien flank.
        m.box(x,9.75,.14,1.76,1.50,.39,'gun','zinc',.20,.08,col=True)
        m.box(x,10.21,.52,1.12,.83,1.28,'ochre','gun',.18,.08,col=True)
        p0=(x,10.06,1.5);p1=(x+side*.24,11.22,2.45);p2=(x+side*.12,11.96,1.99)
        for dx in (-.32,.32):
            a=(p0[0]+dx,p0[1],p0[2]);b=(p1[0]+dx,p1[1],p1[2]);c=(p2[0]+dx,p2[1],p2[2])
            m.beam(a,b,.19,.33,'ochre',True);m.beam(b,c,.16,.26,'gun')
        for pos_,mat,r in [(p0,'zinc',.24),(p1,'zinc',.20),(p2,'rubber',.22)]:
            m.rod((pos_[0]-.48,pos_[1],pos_[2]),(pos_[0]+.48,pos_[1],pos_[2]),r,mat,16)
        m.rod((x,9.91,.71),(x+side*.12,10.78,1.79),.16,'gun',12)
        m.rod((x+side*.12,10.78,1.79),p1,.083,'zinc',12)
        m.squig([(x-.42,9.26,.48),(x-.47,9.17,1.31),(x-.43,9.65,1.77),(x-.38,10.05,1.64)],.065,'rubber')
    return m
