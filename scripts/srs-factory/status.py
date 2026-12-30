#!/usr/bin/env python3
"""Prints the hourly table. Finish times are estimates: hours per stage in progress.json, moved later when a stage overruns."""
import json,datetime as d,sys
from paths import PROGRESS
J="--json" in sys.argv;rows=[]
_p=print
def print(*a):
    if not J:_p(*a)
T=d.datetime;f=T.fromisoformat
j=json.load(open(PROGRESS));P=j['parts'];fin={'merged','done','switched-off','left-out'}
EST={x['id']:x['hours'] for x in j['stages']}
NAME={x['id']:x['name'] for x in j['stages']}
n=T.now()
def dur(a,b):
    m=max(0,int((b-a).total_seconds()//60));return f"{m//60} h {m%60:02d} min" if m>=60 else f"{m} min"
def st(p):return f(p.get('started') or p['updated'])
def when(t):return t.strftime('%a %d %b, %H:%M')
print(f"Now {when(n)}. Finished {sum(p['status'] in fin for p in P)} of {len(P)} parts.\n")
print('| Stage | Finished | Time running | Estimated finish | Comments |\n|---|---|---|---|---|')
over=bool(P) and all(p['status'] in fin for p in P)
if over:n=max(f(p.get('finished') or p['updated']) for p in P)
prev=n
for s in EST:
    q=[p for p in P if p['stage']==s];act=[p for p in q if p['status']!='waiting'];done=[p for p in q if p['status'] in fin]
    h=d.timedelta(hours=EST[s])
    if q and len(done)==len(q):
        a=min(map(st,act));b=max(f(p.get('finished') or p['updated']) for p in q);run=dur(a,b);eta='Finished '+when(b);com='; '.join(f"{p['name']}: {p['status']}" for p in q if p['status'] in('switched-off','left-out')) or 'All done'
    else:
        if act:
            a=min(map(st,act));run=dur(a,n);e=max(a+h,n+h*(1-len(done)/max(1,len(q)))*0.5)
            com='; '.join(f"{p['name']}: {p['status']}"+(f" ({p['note']})" if p['note'] else '') for p in act if p['status'] not in fin) or 'Between parts'
        else:run='-';e=prev+h;com='Waiting'
        prev=max(prev,e);eta='~'+when(e)
    rows.append({'id':s,'name':NAME[s],'finished':len(done),'total':len(q),'state':'finished' if q and len(done)==len(q) else 'running' if act else 'waiting','running':run,'eta':when(b if q and len(done)==len(q) else e),'parts':[{**p,'running':dur(st(p),f(p['finished']) if p.get('finished') else f(p['updated']) if p['status'] in fin else n) if p['status']!='waiting' else ''} for p in q]})
    print(f"| {s}. {NAME[s]} | {len(done)} of {len(q)} | {run} | {eta} | {com} |")
print(f"| **Total** | **{sum(p['status'] in fin for p in P)} of {len(P)}** | **{dur(f(j['started']),n)}** | **~{when(prev)}** | Spent ${j['spent_usd']:.2f} of ${j['budget_usd']} |")
print('\nBlocked:',j['blocked'] or 'nothing')
print('\nRunning parts (raw):')
for p in P:
    if p['status'] not in fin|{'waiting'}:print(' ',p['id'],p['lane'],p['name'],'|',p['status'],'| running',dur(st(p),n),'| last update',p['updated'],'| PR',p['pr'])
if J:_p(json.dumps({'now':when(T.now()),'finished':sum(p['status'] in fin for p in P),'total':len(P),'running':dur(f(j['started']),n),'eta':when(prev),'eta_ms':int(prev.timestamp()*1000),'spent':j['spent_usd'],'budget':j['budget_usd'],'blocked':j['blocked'],'stages':rows}))
