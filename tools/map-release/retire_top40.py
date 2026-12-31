"""One-time checked inventory migration. No new map bytes or revision changes."""
from pathlib import Path
from release import HERE, active_keys, guard, LIVE, GOOD, PREV, catalog, read, need, digest, encode
import re

# Both guards must verify the identical new inventory in this migration.
OLD_GUARD = 'fb27cfde819a640dca4edf1d10a96b4e163b8f05e03afe993a475be7ea7299b0'
NEW_GUARD = 'f9a185d3538641ba42589af17c985ee25888a03d863d05a526425803734f4f61'
PUSH_GUARD = Path('.github/workflows/map-guard.yml')
EXPECTED_BASE = '360f3ad52b38625b301de8b7c407726536ba5241'

def retire(snapshot):
    entries=read(snapshot)
    removed=read((HERE/'retired-top40.json').read_bytes())
    keys=set(active_keys())
    need(len(removed)==14 and set(entries)==keys | removed.keys(),'unexpected source inventory')
    for k,name in removed.items():
        need(re.fullmatch("SET_Lobo's Top 40 (Winners Round [1-5]|Losers Round [1-8]|Final) Map",name)
             and entries[k]['name']==name,'unexpected tournament title '+k)
    retained={k:m for k,m in entries.items() if k in keys}
    need(catalog(encode(retained))==retained,'bad active inventory')
    return retained

def prepare(base,menu,additions,new_guard):
    need(base==EXPECTED_BASE,'production moved, review again')
    guard()
    need(LIVE.read_bytes()==GOOD.read_bytes(),'catalog differs from approval')
    current=retire(LIVE.read_bytes())
    previous=retire(PREV.read_bytes())
    extra=set(read(additions))
    items=read(menu)['items']
    need(not current.keys() & extra and len(items)==len(current)+len(extra)
         and current.keys() | extra == {x['key'] for x in items},'menu inventory changed')
    need(digest(PUSH_GUARD.read_bytes())==OLD_GUARD and digest(new_guard)==NEW_GUARD,
         'unexpected guard contents')
    # Remove only the old mutable SET aliases. Immutable commits remain accessible.
    deletes=[]
    for k,name in read((HERE/'retired-top40.json').read_bytes()).items():
        p=LIVE.parent/(k+'.json')
        need(not p.is_symlink() and p.is_file(),'missing SET alias '+k)
        o=read(p.read_bytes())
        need(o['GUID']==k and o['Nickname']==name and o['Name']=='Bag','unexpected alias '+k)
        deletes.append(p)
    return {LIVE:encode(current),GOOD:encode(current),PREV:encode(previous),
            PUSH_GUARD:new_guard},deletes
