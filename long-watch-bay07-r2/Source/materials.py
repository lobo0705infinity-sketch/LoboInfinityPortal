from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps
import numpy as np, math, json, random
R=Path(__file__).resolve().parents[1]; A=R/'assets'; W=R/'work'; REF=R/'refs'
TILES={}; N=3072
MON='/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
BOLD='/usr/share/fonts/truetype/open-sans/OpenSans-CondBold.ttf'
def font(size,b=False):return ImageFont.truetype(BOLD if b else MON,int(size))
def build():
    gen=R.parent/'generated_images'; trim=Image.open(next(gen.glob('exec-55a9*'))).convert('RGB')
    alien=Image.open(next(gen.glob('exec-87a9*'))).convert('RGB')
    r1=Image.open(REF/'r1-shipyard.jpg').convert('RGB')
    plate=Image.open(REF/'steel.jpg').convert('RGB');checker=Image.open(REF/'chequer.jpg').convert('RGB')
    tex=Image.new('RGB',(N,N),(53,61,64))
    def put(name,cx,cy,cols,rows,im):
        box=(cx*256,cy*256,(cx+cols)*256,(cy+rows)*256)
        im=im.convert('RGB').resize((box[2]-box[0],box[3]-box[1]),Image.Resampling.LANCZOS)
        tex.paste(im,box[:2]);TILES[name]=[box[0]+3,box[1]+3,box[2]-3,box[3]-3]
    def tinted(im,col,contrast=1):
        g=np.asarray(ImageOps.grayscale(im),np.float32);g=np.clip((g-np.percentile(g,50))*contrast,-90,90)
        return Image.fromarray(np.uint8(np.clip(np.array(col)[None,None,:]+g[...,None],0,255)))
    def tech(c,r):
        w,h=trim.size;return trim.crop((c*w//2+2,r*h//2+2,(c+1)*w//2-2,(r+1)*h//2-2))
    for n,c,r,k in [('relay',0,0,0),('pipes',1,0,3),('pressure',0,1,6),('instrument',1,1,9)]:put(n,k,0,3,3,tech(c,r))
    put('coat',0,3,3,3,alien);put('deepcoat',3,3,2,2,tinted(alien,(61,51,84),.7))
    put('tread',5,3,2,2,tinted(checker,(112,119,118),.63))
    put('deck',7,3,2,2,tinted(plate,(108,119,118),.64))
    put('zinc',9,3,2,2,tinted(plate,(157,166,162),.66))
    put('hull',0,6,2,2,tinted(plate,(122,137,137),.52))
    put('bone',2,6,2,2,tinted(plate,(182,182,158),.48))
    put('gun',4,6,2,2,tinted(plate,(57,65,68),.46))
    put('blue',6,6,2,2,tinted(plate,(44,77,89),.46))
    put('orange',8,6,2,2,tinted(plate,(189,99,45),.68))
    put('ochre',10,6,2,2,tinted(plate,(193,151,67),.7))
    for n,c,r,source in [('rubber',11,3,(516,260,764,508)),('mesh',11,4,(516,516,764,764)),('copper',3,5,(0,260,252,506)),('cyan',4,5,(512,771,764,1016)),('lamp',5,5,(768,770,1022,1018)),('char',6,5,(260,4,508,252)),('glass',7,5,(512,768,764,1016)),('olive',8,5,(0,768,252,1018)),('weave',9,5,(260,768,508,1018)),('gasket',10,5,(515,265,760,500)),('black',11,5,(515,265,760,500))]:
        im=r1.crop(source)
        if n=='copper':im=tinted(plate,(142,100,73),.65)
        if n=='cyan':im=tinted(im,(100,198,206),.27)
        if n=='glass':im=tinted(im,(39,79,88),.27)
        if n=='black':im=tinted(im,(35,38,40),.27)
        put(n,c,r,1,1,im)
    def label(n,x,y,c,w,h,title,subtitle=None,bg=(32,52,61),fg=(228,224,199)):
        im=tinted(plate,bg,.32).resize((w,h));dr=ImageDraw.Draw(im)
        dr.rounded_rectangle((4,4,w-5,h-5),7,outline=tuple(min(255,v+46) for v in bg),width=3)
        for xx in (12,w-13):
            for yy in (13,h-14):
                dr.ellipse((xx-3,yy-3,xx+3,yy+3),fill=(130,133,123));dr.line((xx-2,yy+1,xx+2,yy-1),fill=(65,67,65),width=1)
        size=int(h*(.58 if subtitle else .69))
        while dr.textlength(title,font=font(size,True))>w-54:size-=1
        dr.text((w/2,h*(.38 if subtitle else .48)),title,font=font(size,True),anchor='mm',fill=fg,stroke_width=0)
        if subtitle:dr.text((w/2,h*.77),subtitle,font=font(max(9,int(h*.12))),anchor='mm',fill=fg)
        put(n,x,y,c,1,im)
    label('dockmark',0,8,4,780,125,'07   /   TRANSFER BAY','UNSC LONG WATCH     •     FRAME 072')
    label('gallerymark',4,8,4,780,125,'TRANSFER CONTROL','PRESSURE DECK 07   /   ACCESS GALLERY')
    label('numbers',8,8,2,500,130,'FR  072','STRUCTURAL FRAME')
    label('liftsign',10,8,2,480,125,'LIFT  04','8 T    /    TRAVEL LIMIT',(138,93,40))
    label('reelsign',0,9,2,450,120,'SHORE POWER','240 V    •    SERVICE REEL')
    label('doorlabel',2,9,2,450,118,'PRESSURE DOOR','LOCAL RELEASE   /   07C',(112,65,53))
    label('archive',4,9,3,575,118,'DATA ARCHIVE','CARTRIDGE TRANSFER   /   DECK 07')
    label('tugtag',7,9,2,450,118,'TUG  17','DECK SERVICE',(133,93,43))
    label('carttag',9,9,3,575,118,'CORE CASSETTE','SHIPBOARD RECORDS   /   SECURE IN TRANSIT')
    put('poster',0,10,2,2,r1.crop((824,1048,1474,1890)))
    put('helmet',2,10,1,2,r1.crop((1538,1026,1790,1406)))
    put('caddies',3,10,2,2,r1.crop((1538,1410,2046,1646)))
    put('vents',5,10,2,2,r1.crop((512,512,764,764)))
    put('mapstripe',7,10,2,2,r1.crop((260,3,510,252)))
    put('amber',9,10,1,1,Image.new('RGB',(100,100),(252,185,78)))
    put('strip',10,10,1,1,Image.new('RGB',(100,100),(205,227,221)))
    put('violetlight',11,10,1,1,Image.new('RGB',(100,100),(184,127,221)))
    put('red',9,11,1,1,tinted(plate,(150,62,47),.58))
    put('screen',10,11,2,1,tech(1,1).crop((70,35,540,255)))
    tex.save(A/'drydock-trim.jpg',quality=85,subsampling=0,optimize=True)
    g=np.asarray(tex.convert('L').filter(ImageFilter.GaussianBlur(.72)),np.float32)/255
    dy,dx=np.gradient(g);strength=.95
    vec=np.stack((-dx*strength,dy*strength,np.ones_like(g)),axis=2);vec/=np.linalg.norm(vec,axis=2)[:,:,None]
    Image.fromarray(np.uint8((vec*.5+.5)*255)).save(A/'drydock-normal.jpg',quality=82,subsampling=0)
    (W/'uv.json').write_text(json.dumps(TILES))
def deck_texture():
    rng=np.random.default_rng(7207);rd=random.Random(7207)
    sx,sy=2688,2072; board=(-14,-11,14,10.6)
    def xy(x,y):return ((x+14)/28*sx,(10.6-y)/21.6*sy)
    def pts(q):return [xy(*v) for v in q]
    base=Image.new('RGB',(sx,sy),(53,62,63));dr=ImageDraw.Draw(base)
    def poly(q,fill):dr.polygon(pts(q),fill)
    def line(q,c,w):dr.line(pts(q),fill=c,width=max(1,round(w*sx/28)),joint='curve')
    def circle(x,y,rad,c,outline=None,w=1):
        x0,y0=xy(x-rad,y+rad);x1,y1=xy(x+rad,y-rad);dr.ellipse((x0,y0,x1,y1),fill=c,outline=outline,width=w)
    for i in range(8):
        y=-11.5+i*3.15
        for j in range(-1,9):
            x=-14+j*4.1+(.66 if i%2 else -.36);x0=x+.022;x1=x+4.085;y0=y+.022;y1=y+3.13
            c=.23 if (i+j)%3==0 else .105;k=rd.randrange(-10,10);col=(86+k,98+k,100+k)
            poly([(x0+c,y0),(x1-c,y0),(x1,y0+c),(x1,y1-c),(x1-c,y1),(x0+c,y1),(x0,y1-c),(x0,y0+c)],col)
            line([(x0+c,y1-.017),(x1-c,y1-.017),(x1-.018,y1-c)],(135+k,145+k,141+k),.014)
            for xx in (x0+.19,x1-.19):
                for yy in (y0+.19,y1-.19):
                    circle(xx,yy,.037,(64,69,69),(135,141,131),1)
    # Section-specific deck paint follows the working paths and frames.
    for x in (-13.3,13.2):line([(x,-9.9),(x,7.3)],(155,158,141),.055)
    for ss in (-1,1):
        line([(1.4+ss*2.5,9.4),(1.4+ss*2.5,6.5),(1.4+ss*3.25,5.3)],(213,161,63),.10)
        for j in range(8):
            x=1.4+ss*(2.83+.05*j);y=5.68+j*.44
            poly([(x-.18,y-.08),(x+.18,y+.10),(x+.18,y+.23),(x-.18,y+.05)],(215,160,67))
    # Cargo lift guide rails and worn locator paint.
    for y in (.09,3.4):
        line([(-10.5,y),(1.35,y),(2.15,y-.48),(5.2,y-.48)],(189,158,82),.065)
    for x in np.arange(-10.4,4,.8):
        line([(x,.16),(x,.30 if int(abs(x)*10)%3 else .41)],(183,152,86),.032)
    def stencil(x,y,s,cap,c):
        a,b=xy(x,y);dr.text((a,b),s,font=font(int(cap*sx/28),True),fill=c,anchor='mm')
    stencil(1.35,4.55,'07',1.23,(203,180,123));stencil(7.1,.5,'DECK SERVICE',.37,(185,189,171));stencil(-8.45,4.3,'LIFT 04',.51,(189,182,149))
    stencil(-5.8,-8.8,'LONG WATCH  /  07',.32,(177,186,171))
    for x,y in [(-10,-5),(-3.6,5.1),(3.4,-8.7),(11,2.9),(-11.6,3.7),(8.7,6.2)]:
        for i in range(2):
            for j in range(2):
                px=x+i*.63;py=y+j*.66
                circle(px,py,.106,(74,78,75),(145,148,133),2);line([(px-.070,py),(px+.07,py)],(39,47,45),.036)
    # Recessed cable-chase covers connect the gallery and utility manifold. Use real chequer plate,
    # along with perimeter flanges, quarter-turn fasteners and two local lifts for each service panel.
    checker=Image.open(REF/'chequer.jpg').convert('L')
    for idx,(xlo,ylo,xhi,yhi) in enumerate([(9.62,-5.84,10.24,3.25),(-11.32,-6.12,-10.62,.13),(-7.6,-8.25,-2.57,-7.64),(5.03,6.49,9.87,7.03)]):
        x1,y1=xy(xlo,yhi);x2,y2=xy(xhi,ylo)
        x1,y1,x2,y2=map(round,(x1,y1,x2,y2));ww=x2-x1;hh=y2-y1
        dr.rounded_rectangle((x1-3,y1-3,x2+3,y2+3),radius=6,fill=(46,53,54),outline=(130,137,132),width=2)
        tile=ImageOps.colorize(ImageOps.autocontrast(checker.resize((244,244))), (42,51,53),(115,124,119))
        patch=Image.new('RGB',(ww,hh))
        for i in range(0,ww,244):
            for j in range(0,hh,244):patch.paste(tile,(i,j))
        base.paste(patch,(x1,y1))
        if hh>ww:
            for local in range(6,hh-7,84):dr.line((x1,y1+local,x2,y1+local),fill=(41,48,50),width=3)
        else:
            for local in range(6,ww-7,84):dr.line((x1+local,y1,x1+local,y2),fill=(41,48,50),width=3)
    # A fore-aft blue-grey passage stripe and service sockets tie the empty foredeck to the same ship.
    for y in (-6.47,-6.32):line([(-12,y),(-8.1,y),(-6.71,y-.62),(7.78,y-.62),(9.65,y)],(97,130,141),.078)
    for x in (-8.60,-8.18,4.96,5.38):
        poly([(x,-6.88),(x+.20,-6.88),(x+.40,-7.20),(x+.20,-7.20)],(167,151,110))
    stencil(-4.9,-9.53,'UNSC  //  AUXILIARY TRANSFER',.38,(172,178,161))
    field=np.asarray(base,dtype=float)
    tile=Image.open(REF/'steel.jpg').convert('L');tile=ImageOps.autocontrast(tile).resize((680,680));grain=np.tile(np.array(tile,float),(4,5))[:sy,:sx]
    signed=(grain-np.mean(grain))*.23 + rng.normal(0,2.3,(sy,sx))
    # Parallel tyre wear curves terminate where the tug and sled are parked.
    marks=Image.new('L',(sx,sy),0);md=ImageDraw.Draw(marks)
    for s in (-.55,.55):
        pp=pts([(6.2+3.6*t-2.7*t*t,1.6+s-4.4*t) for t in np.linspace(0,1,100)]);md.line(pp,fill=88,width=14)
    signed-=np.asarray(marks.filter(ImageFilter.GaussianBlur(3)),float)*.20
    color=np.uint8(np.clip(field+signed[...,None],0,255));Image.fromarray(color).save(A/'flight-deck.jpg',quality=86,optimize=True)
    grey=np.mean(color,axis=2)/255;dy,dx=np.gradient(grey);vec=np.stack((-dx*.72,dy*.72,np.ones_like(grey)),axis=2);vec/=np.linalg.norm(vec,axis=2)[:,:,None]
    Image.fromarray(np.uint8((vec*.5+.5)*255)).save(A/'flight-deck-normal.jpg',quality=76,optimize=True)
if __name__=='__main__':build();deck_texture()
