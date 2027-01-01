#!/usr/bin/env python3
"""Prints the hourly table. Finish times are estimates: the planned hours of the work left, at the pace so far."""
import json,datetime as d,sys
import off
from paths import PROGRESS
J="--json" in sys.argv;rows=[]
_p=print
def print(*a):
    if not J:_p(*a)
T=d.datetime;f=T.fromisoformat
j=json.load(open(PROGRESS));P=j['parts'];fin={*off.DONE,*off.OFF,off.ON};LIMIT=off.BIG_LIMIT
EST={x['id']:x['hours'] for x in j['stages']}
NAME={x['id']:x['name'] for x in j['stages']}
n=T.now()
def dur(a,b):
    m=max(0,int((b-a).total_seconds()//60));return f"{m//60} h {m%60:02d} min" if m>=60 else f"{m} min"
def st(p):return f(p.get('started') or p['updated'])
def when(t):return t.strftime('%a %d %b, %H:%M')
BY={p['id']:p for p in P};R={p['id']:off.result(p,BY) for p in P}
def bad(q):return sum(1 for p in q if R[p['id']] and not R[p['id']]['ok'])
def faulty(q):return sum(p['status']==off.ON for p in q)
def nw(q):
    w=[f'{bad(q)} not working']*bool(bad(q))+[f'{faulty(q)} on with known faults']*bool(faulty(q))
    return f" ({', '.join(w)})" if w else ''
def outcome(p):
    r=R[p['id']];t=r['label'][0].lower()+r['label'][1:]
    if not r['ok']:t+=f" ({p['status'].replace('-',' ')}"+(f", {r['note'][0].lower()+r['note'][1:]}" if r['note'] else '')+')'
    return f"{p['id']} {p['name']}: {t}"
def reps(p):
    s,b,u=off.repairs(p);k=s+b+(u or 0)
    if not k:return ''
    w=[f'{s} small']*bool(s)+[f'{b} big'+(f', over the limit of {LIMIT}' if b>LIMIT else '')]*bool(b)+[f'{u} with kind not recorded' if s+b else 'kind not recorded']*bool(u)
    if u is None:return f", {', '.join(w)} recorded, earlier repairs not counted"
    return f", {k} repair{'s' if k>1 else ''} ({', '.join(w)})"
F=sum(p['status'] in fin for p in P)
ok=F-bad(P)-faulty(P)
counts=[f'{ok} successful']+[f'{bad(P)} not working']*bool(bad(P))+[f'{faulty(P)} on in develop with known faults']*bool(faulty(P))
print(f"Now {when(n)}. Finished {F} of {len(P)} parts"+(': '+', '.join(counts) if len(counts)>1 else ', all successful' if F else '')+".\n")
print('| Stage | Finished | Time running | Estimated finish | Comments |\n|---|---|---|---|---|')
over=bool(P) and all(p['status'] in fin for p in P)
if over:n=max(f(p.get('finished') or p['updated']) for p in P)
prev=n
# A finished part counts whole and a part in progress counts half. The pace is the time used per planned hour of finished
# work; two hours at the planned pace are added, so that one quick or slow part at the start does not decide it.
def share(s):
    q=[p for p in P if p['stage']==s];return sum(1 if p['status'] in fin else .5 if p['status']!='waiting' else 0 for p in q)/len(q) if q else 0
earned=sum(EST[s]*share(s) for s in EST);pace=((n-f(j['started'])).total_seconds()/3600+2)/(earned+2)
for s in EST:
    q=[p for p in P if p['stage']==s];act=[p for p in q if p['status']!='waiting'];done=[p for p in q if p['status'] in fin]
    h=d.timedelta(hours=EST[s])
    if q and len(done)==len(q):
        a=min(map(st,act));b=max(f(p.get('finished') or p['updated']) for p in q);run=dur(a,b);eta='Finished '+when(b);com='; '.join(outcome(p)+reps(p) for p in q if p['status'] in (*off.OFF,off.ON)) or 'All done'
    else:
        if act:
            a=min(map(st,act));run=dur(a,n);e=prev+h*(1-share(s))*pace
            com='; '.join(f"{p['id']} {p['name']}: {p['status']}"+(f" ({p['note']})" if p['note'] else '')+reps(p) for p in act if p['status'] not in fin) or 'Between parts'
        else:run='-';e=prev+h*pace;com='Waiting'
        prev=max(prev,e);eta='~'+when(e)
    rows.append({'id':s,'name':NAME[s],'finished':len(done),'not_working':bad(q),'with_faults':faulty(q),'total':len(q),'state':'finished' if q and len(done)==len(q) else 'running' if act else 'waiting','running':run,'eta':when(b if q and len(done)==len(q) else e),'parts':[{**p,'result':R[p['id']],'had_spike':off.had_spike(p,P),'rounds':p.get('rounds'),**dict(zip(('small','big','no_kind'),off.repairs(p))),'running':dur(st(p),f(p['finished']) if p.get('finished') else f(p['updated']) if p['status'] in fin else n) if p['status']!='waiting' else ''} for p in q]})
    print(f"| {s}. {NAME[s]} | {len(done)} of {len(q)}{nw(q)} | {run} | {eta} | {com} |")
print(f"| **Total** | **{sum(p['status'] in fin for p in P)} of {len(P)}{nw(P)}** | **{dur(f(j['started']),n)}** | **~{when(prev)}** | Spent ${j['spent_usd']:.2f} of ${j['budget_usd']} |")
print('\nBlocked:',j['blocked'] or 'nothing')
print(f'More than {LIMIT} big repairs:',', '.join(f"{p['id']} ({off.repairs(p)[1]})" for p in P if off.repairs(p)[1]>LIMIT) or 'none')
print('Running parts with a repair of a kind not recorded:',', '.join(f"{p['id']} ({off.repairs(p)[2]})" for p in P if p['status'] not in fin|{'waiting'} and off.repairs(p)[2]) or 'none')
print('Finished but not described on /done or /off:',', '.join(off.missing()) or 'none')
print('Off without a spike:',', '.join(off.no_spike(P)) or 'none')
print('Finished but without a changelog post:',', '.join(off.unposted()) or 'none')
print('Off or left out, but with a post:',', '.join(p['id'] for p in P if p['status'] in off.OFF and p.get('post')) or 'none')
print('\nRunning parts (raw):')
for p in P:
    if p['status'] not in fin|{'waiting'}:print(' ',p['id'],p['lane'],p['name'],'|',p['status'],'| running',dur(st(p),n),'| last update',p['updated'],'| PR',p['pr'])
if J:_p(json.dumps({'now':when(T.now()),'finished':sum(p['status'] in fin for p in P),'successful':ok,'not_working':bad(P),'with_faults':faulty(P),'total':len(P),'running':dur(f(j['started']),n),'eta':when(prev),'pace':round(pace,2),'eta_ms':int(prev.timestamp()*1000),'spent':j['spent_usd'],'budget':j['budget_usd'],'blocked':j['blocked'],'no_spike':off.no_spike(P),'big_limit':LIMIT,'stages':rows}))
