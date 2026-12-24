"""Validate lifted/segmented vector lines instead of equating logical and rendered counts."""
import math
from test_zones import check_render as normal,py,PALETTE

def check_render(w):
    script=w.primary['LuaScript']
    if 'local projected={}' not in script or 'local function publish()' not in script:
        return normal(w)
    source=w.source();rendered=w.lines.get(w.mat,[])
    l,g=w.run[w.primary['GUID']];mat=g.getObjectFromGUID(w.mat)
    colors=w.tables[w.mat]['LoboZoneColorsR1']
    idx=0
    def world(p):
        v=py(mat.positionToWorld(l.table_from(p)));return (v['x'],v['y'],v['z'])
    for line in source:
        kind=line.get('loboZoneKind')
        if not kind:
            assert rendered[idx]==line
            idx+=1;continue
        expected=[]
        for p in line['points']:
            x,y,z=world(p)
            if expected:
                a,c=expected[-1];n=max(1,math.ceil(math.hypot(x-a,z-c)/.5))
                expected.extend((a+(x-a)*j/n,c+(z-c)*j/n) for j in range(1,n+1))
            else:expected.append((x,z))
        rgb=[.015,.015,.015] if line['loboZoneEdge'] else ([.92,.94,1] if kind=='scoring' else PALETTE[colors[kind]-1])
        observed=[]
        while len(observed)<len(expected):
            assert idx<len(rendered),('missing lifted vector segments',kind)
            piece=rendered[idx];idx+=1
            assert piece['color']==rgb and piece['thickness']==line['thickness'],('incorrect segment colors or thickness',piece['color'],rgb)
            assert len(piece['points'])>=2
            points=[world(p) for p in piece['points']]
            for x,y,z in points:assert y>=w.floor+.0349,('buried guide',x,y,z)
            observed.extend((x,z) for x,y,z in points)
        assert len(observed)==len(expected)
        assert all(math.hypot(x-a,z-b)<.0001 for (x,z),(a,b) in zip(observed,expected)),('projected path moved',kind)
    assert idx==len(rendered),('unexpected extra vector segments',idx,len(rendered))
    return source
