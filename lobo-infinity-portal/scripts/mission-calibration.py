import sys
# Pass a directory of mission-rescore output for the fixed 7.4 reference cohort.
import glob,json,collections,gzip,base64
aa=sorted([json.load(open(f)) for f in glob.glob(sys.argv[1]+'/*.json')],key=lambda x:x['id'])
R=[r for a in aa for r in a['rows']]
H=[r for a in aa for r in a['h']]
print(len(aa),len(R),len(H),[(a['id'],a['errors']) for a in aa if a['errors']])
names=aa[0]['names'];plans=aa[0]['plans']
def values(r):return dict(zip(['Capability','All Comers']+names+plans,[r['c'],r['avg']]+r['v']+r['b']))
def cents(x):return int(x*100+.50000001)
def dist(rs):
 d=collections.defaultdict(list)
 for x in rs:
  for k,v in values(x).items():d[k].append(cents(v))
 return {k:sorted(v) for k,v in d.items()}
if __name__=='__main__':
 assert len(aa)==45 and len(R)==12609 and len(set(r['code'] for r in R))==12609 and not any(a['errors'] for a in aa)
 open('bot/llr/reference.b64','w').write(base64.b64encode(gzip.compress(json.dumps(dist(R),separators=(',',':')).encode(),mtime=0)).decode())
 priors={}
 for a in aa:
  elite=sorted(a['rows'],key=lambda r:r['avg'],reverse=True)[:20]+sorted(a['rows'],key=lambda r:r['c'],reverse=True)[:20]
  synth=collections.Counter(i for r in elite for i in set(r['units']))
  hist=collections.Counter(i for r in a['h'] if r['avg']>=76 or r['c']>=75 for i in set(r['units']))
  priors[a['id']]=[i for i,n in sorted(synth.items(),key=lambda x:-(x[1]+(min(18,6*hist[x[0]]) if hist[x[0]]>=2 else 0)))[:16]]
 json.dump(priors,open('bot/llr/search-priors.json','w'))
