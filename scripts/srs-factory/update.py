#!/usr/bin/env python3
"""update.py PART STATUS [--pr N] [--note TEXT] | update.py --spend USD | update.py --block TEXT | update.py --unblock TEXT
STATUS: waiting, trial, planning, coding, review, checks, penpot-test, merged, done, switched-off, left-out"""
import json,sys,math,fcntl,datetime,argparse,os
from paths import STATE as D
S="waiting trial planning coding review checks penpot-test merged done switched-off left-out".split()
p=argparse.ArgumentParser();p.add_argument('part',nargs='?');p.add_argument('status',nargs='?',choices=S);p.add_argument('--pr');p.add_argument('--note');p.add_argument('--spend',type=float,help='USD to ADD');p.add_argument('--block');p.add_argument('--unblock')
a=p.parse_args()
with open(D+'/.lock','w') as l:
    fcntl.flock(l,fcntl.LOCK_EX);f=D+'/progress.json';j=json.load(open(f))
    if a.part:
        r=[x for x in j['parts'] if x['id']==a.part]
        if not r: sys.exit('unknown part')
        r=r[0]
        if a.status:r['status']=a.status
        if a.pr:r['pr']=a.pr
        if a.note is not None:r['note']=a.note
        r['updated']=datetime.datetime.now().strftime('%Y-%m-%dT%H:%M')
        if r['status']!='waiting':r.setdefault('started',r['updated'])
        if r['status'] in ('merged','done','switched-off','left-out'):r.setdefault('finished',r['updated'])
        else:r.pop('finished',None)
    if a.spend and not math.isfinite(a.spend):sys.exit('spend must be a number')
    if a.spend:j['spent_usd']=round(j['spent_usd']+a.spend,4)
    if a.block:j['blocked'].append(a.block)
    if a.unblock and a.unblock in j['blocked']:j['blocked'].remove(a.unblock)
    json.dump(j,open(f+'.tmp','w'),indent=1);os.replace(f+'.tmp',f)
print('ok, spent',j['spent_usd'])
