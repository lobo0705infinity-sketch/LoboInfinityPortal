from mesh import *
from structure import hatchframe
def flank(m,x,sgn):
    # Look along the human deck through successive pressure frames. Each knee follows the hull.
    with m.at(x,-.05,0,0):
        path=[(-7.88,.03),(-7.92,2.62),(-7.60,4.24),(-6.65,5.68),(-5.58,6.23),(5.10,6.23),(6.23,5.93),(7.56,4.47),(8.33,2.65),(8.40,.05)]
        for k,(a,b) in enumerate(zip(path[:-1],path[1:])):
            m.beam((0,*a),(0,*b),.48,.37,'gun',True)
            for u in (-.24,.24):m.beam((u,*a),(u,*b),.067,.44,'hull')
            if k in (2,3,4,5,6):
                m.beam((sgn*.275,a[0],a[1]-.04),(sgn*.275,b[0],b[1]-.04),.071,.10,'bone')
        # Cable tray sunk into one side of the frame and fastened at the changes of direction.
        for dx,mat in ((.33,'copper'),(.42,'gun')):
            for a,b in zip(path[1:-1],path[2:]):
                m.rod((dx*sgn,a[0],a[1]+.09),(dx*sgn,b[0],b[1]+.09),.064,mat,8)
        for y in (-6.92,-2.12,2.03,6.12):
            zz=6.01 if abs(y)<4 else 5.67
            m.box(0,y,zz-.10,.76,.40,.15,'gun','hull',.07,.018)
            m.box(sgn*.12,y,zz-.13,.42,.24,.05,'lamp',b=.033,edge=.012)
    # Side face of adjoining bay, with open pressure hatch, two battered equipment wings and narrow canopy.
    cy=.37 if sgn>0 else 1.37
    with m.at(x-.28*sgn,cy,0,90 if sgn>0 else -90):
        hatchframe(m,0,0,0,2.88,2.98,depth=.65)
        for s in (-1,1):
            outline=[(1.74*s,0),(4.15*s,0),(4.52*s,1.31),(4.10*s,4.15),(2.81*s,4.51),(1.74*s,3.22)]
            m.xz(outline,-.26,.28,'blue',True)
            m.box(s*2.89,-.31,.12,2.14,.37,.32,'gun','zinc',.10,.035,col=True)
            m.box(s*2.85,-.30,.58,1.75,.16,1.81,'gun','hull',.08,.03)
            m.decal(s*2.85,-.40,.65,1.65,1.61,'pipes' if sgn*s>0 else 'instrument')
            m.box(s*2.82,-.2,2.59,1.82,.19,.44,'bone','gun',.07,.02)
            for xx in (-.60,.60):m.rod((s*2.85+xx,-.39,1.34),(s*2.85+xx,-.48,1.34),.086,'zinc',8)
        m.box(0,0,3.29,3.64,.68,.36,'hull','gun',.13,.05,col=True)
        m.decal(0,-.35,3.36,1.90,.20,'archive' if sgn<0 else 'doorlabel')
        # Visible segmented overhead with angled panel edges, leaving the centre open from above.
        for j in range(4):
            a=-4.06+2.04*j
            m.box(a+.96,-.02,4.00,1.90,1.08,.18,'gun','hull',.16,.06)
def archive():
    m=Mesh('archive-bulkhead',(-10.55,-6.49,0))
    flank(m,-12.38,1)
    # A walk-in, angled service recess rather than a freestanding rectangular cabin.
    points=[(-13.44,-7.88),(-11.85,-9.57),(-8.98,-9.93),(-7.73,-8.99),(-7.08,-7.92)]
    for i,(p,q) in enumerate(zip(points[:-1],points[1:])):
        p,q=np.array(p),np.array(q);mid=(p+q)/2;l=np.linalg.norm(q-p);angle=math.degrees(math.atan2((q-p)[1],(q-p)[0]))
        with m.at(*mid,0,angle):
            h=[2.70,3.70,3.46,2.45][i]
            m.box(0,.01,0,l+.06,.38,h,'blue','gun',.09,.05,col=True)
            m.box(0,0,h-.17,l+.14,.64,.20,'gun','hull',.09,.04)
            m.decal(0,.206,.49,l-.26,1.56,'instrument' if i==1 else 'relay' if i==2 else 'pipes',180)
            m.decal(0,-.204,.37,l-.27,1.60,'pressure' if i==1 else 'relay')
            m.box(0,0,.12,l+.1,.66,.26,'gun','zinc',.07,.035,col=True)
            if i==1:
                m.decal(0,-.21,2.33,2.23,.47,'archive')
                m.decal(0,.21,2.33,2.23,.47,'archive',180)
                m.box(0,.43,.79,2.44,.60,.16,'gun','zinc',.08,.026,col=True)
                for t in (-.70,.55):
                    m.box(t,.46,.94,.74,.27,.46,'gun','blue',.038,.024)
                    m.decal(t,.608,1.012,.63,.31,'screen',180)
            for s in (-1,1):
                m.beam((s*(l*.5-.06),.25,.30),(s*(l*.5-.06),.23,h-.30),.12,.16,'zinc')
    return m
def coolant():
    m=Mesh('coolant-manifold',(11.72,-5.47,0));flank(m,11.88,-1)
    # Aft damage-control recess, combining cylinder bins, valves and deck-to-gallery pipe trunks.
    with m.at(11.40,-7.76,0,-32):
        m.box(0,.26,.02,3.38,1.41,.22,'gun','tread',.23,.05,col=True)
        m.box(0,.73,.20,3.39,.27,2.74,'blue','hull',.15,.056,col=True)
        m.decal(0,.884,.42,3.02,1.70,'pipes',180)
        m.box(0,.65,2.87,3.55,.53,.18,'gun','hull',.10,.035,col=True)
        for xx in (-.92,0,.92):
            for az,bz,ra,rb,mat in [(.22,.34,.21,.34,'gun'),(.34,.55,.34,.39,'olive'),(.55,2.00,.39,.39,'olive'),(2.0,2.23,.39,.25,'olive'),(2.23,2.37,.25,.12,'olive'),(2.37,2.52,.12,.12,'zinc')]:
                m.rod((xx,.03,az),(xx,.03,bz),ra,mat,15,rb)
            for h in (.56,1.76):
                m.rod((xx,.03,h),(xx,.03,h+.075),.403,'zinc',15)
            m.box(xx,.08,2.52,.31,.22,.13,'red',b=.05)
            m.squig([(xx,.12,2.53),(xx,.15,2.70),(xx,.36,2.78),(xx,.49,2.64)],.056,'copper',7)
            m.collide(square(xx,.03,.73,.76,.13),.20,2.19)
        for s in (-1,1):m.beam((s*1.54,-.46,.2),(s*1.54,.57,2.58),.15,.14,'ochre',True)
        m.rod((-1.49,.44,2.60),(1.49,.44,2.60),.097,'copper',10)
    return m
