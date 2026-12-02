from pathlib import Path
import numpy as np
import math,json
from contextlib import contextmanager
from collections import defaultdict
from scipy.interpolate import make_interp_spline
R=Path(__file__).resolve().parents[1];A=R/'assets';W=R/'work'
S=json.loads((W/'uv.json').read_text());N=3072
def unit(x):
    n=np.linalg.norm(x);return x/n if n>1e-12 else np.asarray(x)
def tidy(p,n=5):return tuple(round(float(t),n) for t in p)
def square(x,y,w,d,b=.0):
    xa,xb=x-w/2,x+w/2;ya,yb=y-d/2,y+d/2;b=min(b,w*.44,d*.44)
    return [(xa+b,ya),(xb-b,ya),(xb,ya+b),(xb,yb-b),(xb-b,yb),(xa+b,yb),(xa,yb-b),(xa,ya+b)] if b>.00001 else [(xa,ya),(xb,ya),(xb,yb),(xa,yb)]
def circle(x,y,r,n=20):return [(x+r*math.cos(math.tau*i/n),y+r*math.sin(math.tau*i/n)) for i in range(n)]
def uv(mat,xy):
    if mat=='whole':return xy
    l,t,r,b=S[mat];return [((l+i*(r-l))/N,1-(b-j*(b-t))/N) for i,j in xy]
class Mesh:
    def __init__(self,name,origin=(0,0,0),mat='trim'):
        self.name=name;self.origin=np.array(origin,float);self.material=mat;self.V={};self.U={};self.N={};self.F=[];self.C=[];self.M=np.eye(4)
    def world(self,p):return (self.M[:3,:3]@p)+self.M[:3,3]
    @contextmanager
    def at(self,x=0,y=0,z=0,yaw=0):
        c=math.cos(math.radians(yaw));s=math.sin(math.radians(yaw));old=self.M
        self.M=old@np.array([[c,-s,0,x],[s,c,0,y],[0,0,1,z],[0,0,0,1.]])
        try:yield self
        finally:self.M=old
    def face(self,pts,mat,uvs=None,norms=None,aim=None):
        ps=np.array(pts,dtype=float)
        if len(ps)<3:return
        normal=unit(np.sum(np.cross(ps-ps[0],np.roll(ps,-1,axis=0)-ps[0]),axis=0))
        if np.linalg.norm(normal)<.55:return
        if uvs is None:
            i=np.argmax(np.abs(normal));xy=ps[:,[0,1] if i==2 else ([0,2] if i==1 else [1,2])]
            low=xy.min(axis=0);span=xy.max(axis=0)-low
            uvs=(xy-low)/np.maximum(span,.12)
        us=uv(mat,uvs); ns=np.array(norms if norms is not None else [normal]*len(ps))
        outline=list(range(len(ps)))
        if aim is not None and np.dot(normal,aim)<0:
            outline=outline[::-1]
            if norms is None: ns=-ns
        indices=[]
        for i in outline:
            v=tidy(self.world(ps[i])-self.origin);u=tidy(us[i],6);n=tidy(unit(self.M[:3,:3]@ns[i]),4)
            indices.append((self.V.setdefault(v,len(self.V)+1),self.U.setdefault(u,len(self.U)+1),self.N.setdefault(n,len(self.N)+1)))
        for i in range(1,len(indices)-1):
            if len({indices[0][0],indices[i][0],indices[i+1][0]})==3:self.F.append([indices[0],indices[i],indices[i+1]])
    def col(self,p,q):
        self.C.append(([tidy(self.world(np.array(v))-self.origin) for v in p],[tidy(self.world(np.array(v))-self.origin) for v in q]))
    def collide(self,q,lo,hi):
        self.col([(a,d,lo) for a,d in q],[(a,d,hi) for a,d in q])
    def slab(self,q,lo,hi,mat,top=None,col=False,bev=0):
        q=np.array(q,float);n=len(q);cent=q.mean(0);maxb=min(np.ptp(q[:,0]),np.ptp(q[:,1]))*.36
        b=min(bev,(hi-lo)*.39,maxb)
        if b>0:
            span=np.ptp(q,axis=0);inner=(q-cent)*(1-2*b/np.maximum(span,.01))+cent
            rings=[(inner,lo),(q,lo+b),(q,hi-b),(inner,hi)]
        else:rings=[(q,lo),(q,hi)]
        layered=[[(x,y,h) for x,y in ring] for ring,h in rings]
        self.face(layered[0],mat,aim=(0,0,-1));self.face(layered[-1],top or mat,aim=(0,0,1))
        for j in range(len(layered)-1):
            for i in range(n):
                k=(i+1)%n;aa=(q[i]+q[k])*.5-cent
                self.face([layered[j][i],layered[j][k],layered[j+1][k],layered[j+1][i]],mat,aim=(*aa,0))
        if col:self.collide(q,lo,hi)
    def box(self,x,y,z,w,d,h,mat='hull',top=None,b=.04,edge=.018,col=False):
        self.slab(square(x,y,w,d,b),z,z+h,mat,top,col,edge)
    def xz(self,outline,y1,y2,mat,col=False):
        a=[(x,y1,z) for x,z in outline];b=[(x,y2,z) for x,z in outline];n=len(a)
        self.face(a,mat,aim=(0,-1,0));self.face(b,mat,aim=(0,1,0));cen=np.mean([*a,*b],axis=0)
        for i in range(n):
            k=(i+1)%n;f=[a[i],b[i],b[k],a[k]];self.face(f,mat,aim=np.mean(f,axis=0)-cen)
        if col:self.col(a,b)
    def decal(self,x,y,z,w,h,mat,yaw=0):
        with self.at(x,y,z,yaw):
            self.face([(-w/2,0,0),(w/2,0,0),(w/2,0,h),(-w/2,0,h)],mat,[(0,0),(1,0),(1,1),(0,1)])
    def squig(self,points,r,mat,n=8,smooth=True):
        pp=np.array(points,float)
        if smooth and len(pp)>2:
            distance=[0.0]+list(np.cumsum(np.linalg.norm(pp[1:]-pp[:-1],axis=1)))
            if min(np.diff(distance))>1e-5:pp=make_interp_spline(distance,pp,k=min(3,len(pp)-1))(np.linspace(0,distance[-1],max(len(pp)*4,8)))
        self.tube(pp,r,mat,n)
    def tube(self,points,r,mat,n=8,radii=None):
        pts=np.array(points,float)
        if len(pts)<2:return
        tangent=np.array([unit(v) for v in np.gradient(pts,axis=0)]);ref=np.array([0.,0.,1.]) if abs(tangent[0,2])<.92 else np.array([0.,1.,0.])
        prev=unit(np.cross(tangent[0],ref));rings=[];ns=[];rs=radii if radii is not None else [r]*len(pts)
        for center,t,rr in zip(pts,tangent,rs):
            u=unit(prev-t*prev.dot(t));v=np.cross(t,u)
            directions=[u*math.cos(math.tau*i/n)+v*math.sin(math.tau*i/n) for i in range(n)]
            rings.append([center+rr*q for q in directions]);ns.append(directions);prev=u
        self.face(rings[0],mat,aim=-tangent[0]);self.face(rings[-1],mat,aim=tangent[-1])
        for j in range(len(rings)-1):
            for i in range(n):
                k=(i+1)%n;self.face([rings[j][i],rings[j][k],rings[j+1][k],rings[j+1][i]],mat,
                    [(i/n,j/(len(rings)-1)),((i+1)/n,j/(len(rings)-1)),((i+1)/n,(j+1)/(len(rings)-1)),(i/n,(j+1)/(len(rings)-1))],
                    [ns[j][i],ns[j][k],ns[j+1][k],ns[j+1][i]],ns[j][i])
    def rod(self,a,b,r,mat,n=10,r2=None):self.tube([a,b],r,mat,n,[r,r if r2 is None else r2])
    def beam(self,a,b,w,d,mat,col=False):
        a,b=np.array(a,float),np.array(b,float);t=unit(b-a);ref=np.array((0.,0.,1.)) if abs(t[2])<.92 else np.array((0.,1.,0.));u=unit(np.cross(t,ref))*w/2;v=unit(np.cross(t,u))*d/2
        offs=[-u-v,u-v,u+v,-u+v];aa=[a+o for o in offs];bb=[b+o for o in offs]
        self.face(aa,mat,aim=-t);self.face(bb,mat,aim=t)
        for i in range(4):
            j=(i+1)%4;self.face([aa[i],aa[j],bb[j],bb[i]],mat,aim=offs[i]+offs[j])
        if col:self.col(aa,bb)
    def ring(self,x,y,z,inner,outer,depth,mat,n=32):
        for i in range(n):
            a,b=i*math.tau/n,(i+1)*math.tau/n
            q=[(x+rr*math.cos(tt),y+rr*math.sin(tt)) for tt,rr in [(a,inner),(a,outer),(b,outer),(b,inner)]]
            self.slab(q,z,z+depth,mat)
    def files(self):
        def num(x):return f'{x:.5f}'.rstrip('0').rstrip('.') if abs(x)>.000005 else '0'
        def fmt(a):return ' '.join(num(x) for x in a)
        def axis(a):return (-a[1],a[2],-a[0])
        with (A/(self.name+'.obj')).open('w') as f:
            f.write('o '+self.name+'\n')
            for p in self.V:f.write('v '+fmt(axis(p))+'\n')
            for u in self.U:f.write('vt '+fmt(u)+'\n')
            for n in self.N:f.write('vn '+fmt(axis(n))+'\n')
            for face in self.F:f.write('f '+' '.join('/'.join(map(str,p)) for p in face)+'\n')
        if self.C:
            with (A/(self.name+'-collider.obj')).open('w') as f:
                index=1
                for k,(a,b) in enumerate(self.C):
                    n=len(a);cen=np.mean(a+b,axis=0);pp=a+b;f.write(f'o shell_{k:03d}\n')
                    for v in pp:f.write('v '+fmt(axis(v))+'\n')
                    faces=[list(range(n)),list(range(n,2*n))]+[[j,(j+1)%n,(j+1)%n+n,j+n] for j in range(n)]
                    for face in faces:
                        fp=np.array([pp[j] for j in face]);normal=np.sum(np.cross(fp-fp[0],np.roll(fp,-1,axis=0)-fp[0]),axis=0)
                        if np.dot(normal,fp.mean(0)-cen)<0:face=face[::-1]
                        for j in range(1,len(face)-1):f.write(f'f {face[0]+index} {face[j]+index} {face[j+1]+index}\n')
                    index+=2*n
        return dict(model=self.name,origin=self.origin.tolist(),material=self.material,vertices=len(self.V),faces=len(self.F),colliders=len(self.C))
