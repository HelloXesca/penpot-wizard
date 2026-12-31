#!/usr/bin/env python3
"""update.py PART STATUS [--pr N] [--note TEXT] [--text FILE] [--repair PART] [--owner TEXT] [--rounds N] | update.py --spend USD | update.py --block TEXT | update.py --unblock TEXT
STATUS: waiting, trial, planning, coding, review, checks, penpot-test, merged, done, switched-off, left-out
FILE is the JSON text of a finished part for the page /done or /off.
--repair names the part that will repair a part that is off; it then leaves the block "Off or left out".
--owner says what the product owner has to decide before a part that is off can go on; '' removes it.
--rounds sets the repair rounds of a part. A part that starts counts them itself: +1 each time it goes from review,
checks or penpot-test back to coding."""
import json,sys,math,fcntl,datetime,argparse,os
import off
from paths import STATE as D
S="waiting trial planning coding review checks penpot-test merged done switched-off left-out".split()
p=argparse.ArgumentParser();p.add_argument('part',nargs='?');p.add_argument('status',nargs='?',choices=S);p.add_argument('--pr');p.add_argument('--note');p.add_argument('--spend',type=float,help='USD to ADD');p.add_argument('--block');p.add_argument('--unblock');p.add_argument('--text');p.add_argument('--repair');p.add_argument('--owner');p.add_argument('--rounds',type=int)
a=p.parse_args()
if a.spend and not math.isfinite(a.spend):sys.exit('spend must be a number')
if (a.text or a.repair or a.owner is not None or a.rounds is not None) and not a.part:sys.exit('--text, --repair, --owner and --rounds need a part')
if a.rounds is not None and a.rounds<0:sys.exit('rounds must be 0 or more')
with open(D+'/.lock','w') as l:
    fcntl.flock(l,fcntl.LOCK_EX);f=D+'/progress.json';j=json.load(open(f))
    if a.part:
        r=[x for x in j['parts'] if x['id']==a.part]
        if not r: sys.exit('unknown part')
        r=r[0];old=r['status']
        if a.status:r['status']=a.status
        if a.pr:r['pr']=a.pr
        if a.repair:
            if a.repair==a.part or a.repair not in [x['id'] for x in j['parts']]:sys.exit('unknown repair part')
            r['repair']=a.repair
        if a.owner:r['owner']=a.owner
        elif a.owner=='':r.pop('owner',None)
        if a.note is not None:r['note']=a.note
        if a.rounds is not None:r['rounds']=a.rounds
        elif old in ('review','checks','penpot-test') and r['status']=='coding' and r.get('rounds') is not None:r['rounds']+=1
        elif old=='waiting' and r['status'] in S[1:S.index('merged')] and not r.get('started') and r.get('rounds') is None:r['rounds']=0
        r['updated']=datetime.datetime.now().strftime('%Y-%m-%dT%H:%M')
        if r['status']!='waiting':r.setdefault('started',r['updated'])
        if r['status'] in ('merged','done','switched-off','left-out'):r.setdefault('finished',r['updated'])
        else:r.pop('finished',None)
    if a.text:
        try:
            with open(a.text,encoding='utf-8') as t:off.describe(a.part,r['status'],json.load(t))
        except (OSError,ValueError) as e:sys.exit(f'text not saved, nothing changed: {e}')
    if a.spend:j['spent_usd']=round(j['spent_usd']+a.spend,4)
    if a.block:j['blocked'].append(a.block)
    if a.unblock and a.unblock in j['blocked']:j['blocked'].remove(a.unblock)
    json.dump(j,open(f+'.tmp','w'),indent=1);os.replace(f+'.tmp',f)
print('ok, spent',j['spent_usd'])
m=off.missing()
if m:print('Not described yet:',', '.join(m)+'. Write the text of each and save it with: update.py PART --text FILE (see README.md)')
