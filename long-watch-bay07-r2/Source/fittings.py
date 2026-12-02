from mesh import *
from structure import girder

def rail(m,a,b,z,plate=False):
    x,y=a;u,v=b;l=math.hypot(u-x,v-y);ang=math.degrees(math.atan2(v-y,u-x))
    with m.at((x+u)/2,(y+v)/2,z,ang):
        count=max(1,math.ceil(l/1.92))
        for j in range(count+1):
            px=l*(j/count-.5);m.box(px,0,.01,.13,.17,.09,'gun','zinc',.022,.011)
            m.beam((px,0,.08),(px,0,1.07),.066,.068,'zinc')
        for h,r in ((.61,.039),(1.07,.06)):
            m.rod((-l/2,0,h),(l/2,0,h),r,'ochre' if h>1 else 'zinc',8)
            m.collide(square(0,0,l,2*r),h-r,h+r)
        if plate:
            for i in range(count):
                xx=l*((i+.5)/count-.5);wid=l/count-.16
                m.box(xx,0,.12,wid,.09,.48,'blue','gun',.07,.025,col=True)
        m.box(0,0,.01,l,.10,.10,'gun','zinc',.015,.01)
def gallery():
    m=Mesh('watch-gallery',(5.8,-3.5,0))
    q=[(-3.25,-4.85),(3.1,-4.85),(4.18,-5.69),(9.70,-5.69),(10.95,-4.27),(12.62,-4.27),(13.30,-3.62),(13.30,-1.61),(12.15,-.68),(6.10,-.68),(4.33,-1.88),(-1.92,-1.88),(-3.25,-2.37)]
    # Triangulate the concave gallery, with the same physical surface under every triangle.
    import sys
    sys.path.append(str(R/'work'/'deps'))
    from shapely.geometry import Polygon
    from shapely.ops import triangulate
    shape=Polygon(q)
    for tri in triangulate(shape):
        if shape.covers(tri.representative_point()):
            pts=list(tri.exterior.coords)[:3];m.slab(pts,2.88,3.08,'gun','tread',True)
    for i in range(len(q)):
        a=q[i];b=q[(i+1)%len(q)]
        m.beam((*a,2.9),(*b,2.9),.16,.25,'blue',True)
        m.beam((*a,3.045),(*b,3.045),.15,.036,'zinc')
    for x,y in [(-2.63,-3.0),(1.05,-3.6),(5.22,-3.62),(9.2,-2.20),(12.6,-2.72)]:
        m.box(x,y,.015,.83,.78,.15,'gun','zinc',.13,.03,col=True)
        m.box(x,y,.15,.40,.44,2.36,'blue','gun',.075,.025,col=True)
        for s in (-1,1):
            m.beam((x,y,1.86),(x+s*.73,y,2.79),.19,.21,'gun',True)
            m.box(x+s*.29,y-.21,.067,.11,.12,.09,'zinc',b=.018)
        m.box(x,y,2.72,1.79,.61,.20,'gun','zinc',.07,.02)
    girder(m,(-2.9,-3.26,2.53),(12.83,-3.26,2.53),.28,.34)
    for j in range(3):
        m.rod((-2.61,-3.73+j*.17,2.53),(12.84,-3.73+j*.17,2.53),.060 if j else .10,'copper' if j==1 else 'gun',8)
    for k in (0,1,2,3,4,5,6,7,9,10,11):
        rail(m,q[k],q[(k+1)%len(q)],3.08,plate=k in (0,2,3,9))
    # The ship-side cut has no space to stand. The ladder opens onto the lift aisle and a matching rail break.
    rail(m,q[8],(9.54,-.68),3.08)
    rail(m,(8.06,-.68),q[9],3.08)
    for x in (8.10,9.50):
        m.rod((x,-.48,.06),(x,-.48,3.92),.064,'ochre',10)
        for z in (.30,1.56,2.72):m.beam((x,-.71,z),(x,-.48,z),.085,.09,'gun')
    for z in np.arange(.30,3.10,.36):m.rod((8.10,-.48,z),(9.50,-.48,z),.049,'zinc',8)
    # An open-width industrial stair with continuous stringers. Stepped colliders allow standing on treads.
    sy=-3.56;n=11;rise=3.08/n;run=.447;start=-3.25-n*run
    for i in range(n):
        x=start+i*run;z=(i+1)*rise
        m.box(x+run*.5,sy,z-.125,run+.012,1.78,.125,'gun','tread',.016,.009,col=True)
        m.box(x+.027,sy,z-.020,.052,1.78,.032,'ochre',b=.008,edge=.004)
    for s in (-1,1):
        y=sy+s*.94
        m.beam((start,y,.06),(-3.18,y,2.99),.15,.16,'gun',True)
        m.beam((start+.1,y,1.04),(-3.25,y,4.10),.08,.085,'ochre',True)
        m.beam((start+.1,y,.65),(-3.25,y,3.68),.063,.067,'zinc')
        for i in [0,3,6,9,10]:
            x=start+(i+.45)*run;z=(i+1)*rise;m.beam((x,y,z-.03),(x,y,z+.91),.061,.063,'zinc')
    # A watch station follows the cant of the gallery. The glazing consists of narrow sills and clear sight openings.
    with m.at(7.48,-4.86,3.08):
        for x in (-3.14,0,2.48):
            m.beam((x,.30,.02),(x,-.12,2.49),.23,.27,'hull',True)
            m.beam((x,-.12,2.48),(x,.40,2.70),.23,.21,'gun')
        m.beam((-3.16,-.13,2.52),(2.51,-.13,2.52),.39,.29,'gun',True)
        for a,b,mat in [(-3.03,-.15,'instrument'),(.16,2.34,'relay')]:
            cx=(a+b)/2;w=b-a
            m.box(cx,.09,0,w,.23,.83,'blue','gun',.12,.04,col=True)
            m.box(cx,.05,.82,w+.08,.35,.14,'gun','zinc',.055,.025)
            m.box(cx,-.02,1.98,w,.22,.40,'hull','gun',.05,.025)
            m.decal(cx,-.147,2.03,w-.18,.24,'gallerymark')
            m.decal(cx,-.036,.16,w-.14,.50,mat)
        m.box(.48,.91,.67,2.25,.59,.16,'gun','zinc',.13,.04,col=True)
        for x in (-.34,1.26):m.box(x,.93,.02,.16,.28,.66,'blue',b=.05,col=True)
        for xx in (.00,.80):
            m.box(xx,.79,.81,.58,.23,.48,'gun','hull',.036,.023)
            m.decal(xx,.926,.862,.49,.345,'screen',180)
        # Port watch's fold-down seat, fixed to floor.
        m.rod((.5,1.69,.01),(.5,1.69,.53),.13,'zinc',12)
        m.box(.5,1.69,.48,.69,.57,.14,'olive','weave',.13,.055,col=True)
        m.box(.5,1.91,.59,.67,.14,.50,'gun','olive',.10,.044)
    # Crew damage-control locker beneath the mezzanine. One recessed framed print faces the working aisle.
    with m.at(7.30,-2.23,0):
        m.box(0,0,.02,3.78,.77,2.10,'blue','gun',.17,.060,col=True)
        m.box(0,.40,.12,3.45,.08,1.78,'gun','zinc',.06,.025)
        m.decal(.79,.454,.22,1.52,1.58,'pressure',180)
        m.decal(-.91,.455,.29,.96,1.48,'poster',180)
        m.box(0,.50,1.98,2.10,.23,.11,'gun','lamp',.04,.025)
        m.decal(0,.63,1.995,1.60,.06,'strip',180)
    m.decal(1.60,-4.95,2.77,2.2,.22,'gallerymark')
    return m

def lift():
    m=Mesh('transfer-lift',(-4.5,1.70,0))
    with m.at(-4.45,1.70):
        m.slab(circle(0,0,3.08,32),.005,.073,'gun','deck',True,.015)
        m.ring(0,0,.074,2.84,2.99,.015,'zinc',32)
        m.ring(0,0,.084,2.68,2.75,.014,'ochre',32)
        for i in range(12):
            a=math.tau*i/12
            with m.at(2.88*math.cos(a),2.88*math.sin(a),.094,math.degrees(a)):
                m.box(0,0,0,.17,.33,.025,'gun','rubber',.045,.006)
        for y in (-1.18,1.18):m.box(0,y,.074,4.6,.135,.035,'gun','zinc',.03,.009)
    # One overhead runway, carried by two bolted A-legs, with a suspended chain block.
    for x in (-9.13,-.02):
        y=3.46
        for s in (-1,1):
            yy=y+s*.66
            m.box(x,yy,.01,.77,.66,.14,'gun','zinc',.10,.025,col=True)
            m.beam((x,yy,.13),(x,y+s*.13,4.11),.25,.24,'ochre',True)
            m.beam((x+.12,yy,.19),(x+.12,y+s*.14,3.72),.07,.08,'zinc')
        m.box(x,y,4.07,.61,1.05,.25,'gun','zinc',.08,.04,col=True)
        m.box(x,y-.55,.20,.48,.46,.72,'gun','ochre',.08,.03,col=True)
        m.decal(x,y-.79,.38,.33,.36,'instrument')
    girder(m,(-9.48,3.46,4.32),(.32,3.46,4.32),.44,.48)
    m.box(-4.58,3.38,4.48,7.65,.21,.20,'ochre',b=.04)
    m.decal(-4.6,3.262,4.49,1.88,.16,'liftsign')
    m.box(-4.47,3.46,4.09,.82,.85,.23,'ochre','gun',.10,.045)
    m.rod((-4.72,3.46,4.07),(-4.20,3.46,4.07),.21,'gun',12)
    for xx in (-4.54,-4.40):m.rod((xx,3.43,4.03),(xx,3.43,2.87),.025,'zinc',7)
    m.squig([(-4.47,3.43,2.93),(-4.48,3.43,2.79),(-4.61,3.43,2.69),(-4.65,3.43,2.54),(-4.53,3.43,2.47),(-4.41,3.43,2.56)],.066,'zinc',8)
    return m
def wheel(m,x,y,z,r,depth):
    s=1 if y>0 else -1
    m.rod((x,y-s*depth/2,z),(x,y+s*depth/2,z),r,'rubber',18)
    m.rod((x,y+s*depth*.47,z),(x,y+s*depth*.58,z),r*.72,'gun',16)
    m.rod((x,y+s*depth*.57,z),(x,y+s*depth*.65,z),r*.48,'zinc',12)
    for k in range(6):
        a=k*math.tau/6
        m.rod((x+r*.32*math.cos(a),y+s*depth*.64,z+r*.32*math.sin(a)),(x+r*.32*math.cos(a),y+s*depth*.69,z+r*.32*math.sin(a)),r*.075,'gun',6)
def tractor():
    m=Mesh('tug-seventeen',(2.05,1.52,0))
    with m.at(2.05,1.52):
        for x in (-1.30,1.28):
            for y in (-.71,.71):wheel(m,x,y,.48,.46,.35)
        shell=[(-1.78,.34),(-1.84,.86),(-1.62,1.13),(-.62,1.15),(-.43,.84),(.47,.81),(.64,1.17),(1.52,1.11),(1.87,.84),(1.96,.49),(1.73,.37)]
        m.xz(shell,-.685,.685,'ochre',True)
        m.box(0,0,.28,3.49,1.30,.25,'gun',b=.18,col=True)
        for s in (-1,1):
            yy=s*.82
            for x in (-1.31,1.30):
                out=[(x-.61,.46),(x-.60,.74),(x-.36,.99),(x+.32,.99),(x+.57,.75),(x+.62,.46),(x+.47,.46),(x+.40,.69),(x+.24,.80),(x-.25,.80),(x-.42,.67),(x-.46,.46)]
                for ix in range(5):m.xz([out[ix],out[ix+1],out[-ix-2],out[-ix-1]],yy-.10,yy+.10,'ochre')
            m.decal(-1.04,s*.696,.92,.85,.17,'tugtag',180 if s>0 else 0)
            m.box(.03,s*.75,.44,.86,.22,.12,'gun','tread',.04,.022)
        m.box(-1.18,0,1.10,1.17,1.24,.14,'gun','vents',.15,.045)
        m.box(-.40,0,.82,.53,.76,.14,'gun','rubber',.08,.032)
        m.box(-.48,0,.95,.55,.74,.14,'rubber','weave',.13,.054)
        m.box(-.72,0,1.04,.17,.76,.50,'gun','weave',.07,.067)
        for side in (-1,1):
            yy=side*.62
            m.squig([(-.94,yy,1.17),(-.93,yy,1.50),(-.94,yy,2.04),(-.82,yy,2.16),(.30,yy,2.15),(.57,yy,2.02),(.75,yy,1.12)],.058,'gun',8)
            m.rod((.76,yy,1.11),(.55,yy,1.99),.022,'zinc',6)
        m.slab(square(-.12,0,1.58,1.43,.21),2.11,2.22,'ochre','ochre',False,.027)
        m.box(-.62,.39,2.21,.15,.22,.08,'gun',b=.03)
        m.rod((-.62,.39,2.27),(-.62,.39,2.42),.082,'amber',10)
        m.rod((.34,0,.95),(.14,0,1.36),.052,'zinc',10)
        rim=[(.14+.11*math.cos(t),.225*math.sin(t),1.36+.19*math.cos(t)) for t in np.linspace(0,math.tau,17)]
        m.tube(rim,.035,'rubber',6)
        for v in (0,6,11):m.rod((.14,0,1.36),rim[v],.022,'zinc',6)
        m.box(.41,0,1.05,.30,1.03,.25,'blue','instrument',.08,.04)
        for y in (-.45,.45):
            m.rod((1.78,y,.81),(1.92,y,.81),.123,'gun',12)
            m.rod((1.91,y,.81),(1.95,y,.81),.094,'lamp',12)
            m.box(-1.80,y,.75,.11,.25,.12,'red',b=.055)
        m.box(1.85,0,.36,.27,1.55,.21,'rubber',b=.09,col=True)
        m.box(-1.87,0,.36,.38,.41,.16,'gun','zinc',.07,.025,col=True)
        m.rod((-1.96,0,.34),(-1.96,0,.60),.08,'zinc',8)
    return m
def sled():
    m=Mesh('telemetry-sled',(-3.38,1.52,0))
    with m.at(-3.38,1.52):
        for x in (-1.52,1.46):
            for y in (-.77,.77):wheel(m,x,y,.33,.30,.22)
        m.box(0,0,.31,4.12,1.76,.25,'gun','tread',.22,.06,col=True)
        for s in (-1,1):
            m.box(0,s*.81,.52,3.80,.13,.16,'ochre','zinc',.05,.023)
            m.beam((1.78,s*.65,.45),(3.47,0,.47),.11,.12,'zinc',True)
        m.ring(3.46,0,.446,.079,.15,.047,'gun',12)
        for x in (-1.23,1.20):
            m.box(x,0,.55,.36,1.51,.19,'olive','rubber',.08,.04)
        # The data coffin being transferred is suspended in real padded saddles and bears two cargo straps.
        profile=[(-1.75,.83),(-1.48,.63),(1.44,.63),(1.72,.83),(1.72,1.34),(1.40,1.61),(-1.49,1.61),(-1.75,1.37)]
        m.xz(profile,-.67,.67,'olive',True)
        m.box(0,0,1.54,2.94,1.22,.15,'gun','relay',.18,.041)
        for s in (-1,1):
            yy=s*.68
            m.decal(-.03,yy+s*.012,.83,1.45,.45,'carttag',180 if s>0 else 0)
            for xx in (-1.42,1.39):
                m.box(xx,yy,.82,.39,.10,.48,'gun','hull',.055,.022)
        for x in (-.98,.98):
            m.box(x,0,1.67,.15,1.23,.052,'orange','orange',.025,.011)
            for s in (-1,1):
                path=[(x,s*.60,1.68),(x,s*.704,1.55),(x,s*.707,.82),(x,s*.82,.59)]
                for a,b in zip(path[:-1],path[1:]):m.beam(a,b,.13,.052,'orange')
                m.box(x,s*.713,1.02,.19,.08,.19,'zinc','gun',.027,.011)
    return m
def power():
    m=Mesh('shore-power-winch',(-4.64,7.46,0))
    with m.at(-4.64,7.46):
        m.box(0,0,.01,1.91,1.20,.19,'gun','tread',.18,.044,col=True)
        for s in (-1,1):
            m.xz([(-.80,.17),(.80,.17),(.35,.93),(.12,1.14),(-.17,1.14),(-.33,.98)],s*.41-.08,s*.41+.08,'ochre',True)
        m.rod((0,-.71,1.04),(0,.71,1.04),.13,'zinc',12)
        for s in (-1,1):
            # Structural cheek plate and flanged spool edge with visible openings.
            yy=s*.32
            ps=[(.72*math.cos(t),yy,1.04+.72*math.sin(t)) for t in np.linspace(0,math.tau,27)]
            m.tube(ps,.066,'orange',7)
            for i in range(6):
                t=math.tau*i/6;m.beam((.10*math.cos(t),yy,1.04+.10*math.sin(t)),(.71*math.cos(t),yy,1.04+.71*math.sin(t)),.067,.06,'orange')
        m.rod((0,-.32,1.04),(0,.32,1.04),.47,'rubber',18)
        helix=[(.49*math.cos(t),-.28+.56*t/(14*math.pi),1.04+.49*math.sin(t)) for t in np.linspace(0,14*math.pi,110)]
        m.tube(helix,.052,'rubber',6)
        m.box(-.85,0,.22,.49,.72,.75,'blue','zinc',.09,.045,col=True)
        m.decal(-.85,-.38,.30,.39,.45,'reelsign')
    m.squig([(-4.16,7.76,1.00),(-3.88,7.79,.72),(-3.73,7.78,.19),(-3.47,7.83,.075),(-2.80,8.10,.080),(-2.07,8.20,.075),(-1.63,8.29,.10),(-1.45,8.42,.31),(-1.43,8.50,.72),(-1.43,8.61,1.27)],.080,'rubber',10)
    for y,z in [(8.54,.87),(8.62,1.24)]:m.rod((-1.43,y-.075,z),(-1.43,y+.10,z),.132,'ochre',12)
    m.box(-1.43,8.78,1.04,.42,.34,.45,'gun','zinc',.064,.044,col=True)
    return m
