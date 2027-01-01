#!/usr/bin/env python3
"""update.py PART STATUS [--pr N] [--note TEXT] [--text FILE] [--repair PART] [--spike PART] [--owner TEXT] [--rounds N] [--kind small|big] [--small N] [--big N] [--by reviewer|tester] [--post SLUG] | update.py --spend USD | update.py --block TEXT | update.py --unblock TEXT
STATUS: waiting, trial, planning, coding, review, checks, penpot-test, merged, done, switched-off, left-out, on-with-faults
FILE is the JSON text of a finished part for the page /done or /off.
--repair names the part that will repair a part that is off; it is then counted in the block "Off or left out" as having a repair part.
--spike names the spike that looks for the cause of a part that is off. A part that is switched off or left out gets one
by itself: a new waiting part in its stage, unless its problem has a spike already.
--owner says what the product owner has to decide before a part that is off can go on; '' removes it.
--rounds sets the repair rounds of a part. A part that starts counts them itself: +1 each time it goes from review,
checks or penpot-test back to coding.
--kind says whether that repair is small or big: give it with the move back to coding, or later for a repair counted
without one. --small and --big set the numbers by hand. All three need --by: the reviewer or tester who found the
problem decides, never the coder.
on-with-faults: switched on in develop with known faults. It needs no spike, card on /done or changelog post; its faults
need a text for /off (--text).
--post records the changelog post of a part that is merged or done."""
import json,sys,math,fcntl,datetime,argparse,os,re
import off
from paths import STATE as D, POSTS
S="waiting trial planning coding review checks penpot-test merged done switched-off left-out on-with-faults".split()
p=argparse.ArgumentParser();p.add_argument('part',nargs='?');p.add_argument('status',nargs='?',choices=S);p.add_argument('--pr');p.add_argument('--note');p.add_argument('--spend',type=float,help='USD to ADD');p.add_argument('--block');p.add_argument('--unblock');p.add_argument('--text');p.add_argument('--repair');p.add_argument('--spike');p.add_argument('--owner');p.add_argument('--rounds',type=int);p.add_argument('--kind',choices=['small','big']);p.add_argument('--by');p.add_argument('--small',type=int);p.add_argument('--big',type=int)
p.add_argument('--post')
a=p.parse_args()
if a.post is not None and not a.part:sys.exit('--post needs a part')
if a.spend and not math.isfinite(a.spend):sys.exit('spend must be a number')
kinds=a.kind is not None or a.small is not None or a.big is not None
if a.by=='coder':sys.exit('The coder never decides the kind of a repair. The reviewer or tester who found the problem decides: use --by reviewer or --by tester.')
if a.by is not None and a.by not in ('reviewer','tester'):sys.exit('--by must be reviewer or tester')
if kinds and a.by is None:sys.exit('--kind, --small and --big need --by reviewer or --by tester: the one who found the problem decides, never the coder')
if a.by is not None and not kinds:sys.exit('--by needs --kind small or --kind big')
if a.kind and (a.rounds is not None or a.small is not None or a.big is not None):sys.exit('--kind counts one repair; --rounds, --small and --big set numbers. Use separate commands')
if (a.small or 0)<0 or (a.big or 0)<0:sys.exit('small and big must be 0 or more')
if (a.text or a.repair or a.spike is not None or a.owner is not None or a.rounds is not None or kinds) and not a.part:sys.exit('--text, --repair, --spike, --owner, --rounds, --kind, --small and --big need a part')
if a.rounds is not None and a.rounds<0:sys.exit('rounds must be 0 or more')
say=[]
def spike(j,r):
    """A part that has just gone off gets its spike: the one of the part it repairs, or a new one."""
    P=j['parts'];ids={x['id'] for x in P};same=off.problem(r,P)
    old=[x for x in P if x['id'] in same and x.get('spike') in ids]
    if old:
        r['spike']=old[0]['spike'];say.append(f"{r['id']}: shares spike {r['spike']} with {old[0]['id']} (once per problem).");return
    at=[i for i,x in enumerate(P) if x['stage']==r['stage']]
    nums=[int(m.group(1)) for m in (re.fullmatch(re.escape(r['stage'])+r'\.(\d+)',x['id']) for x in P) if m]
    new={'id':f"{r['stage']}.{max(nums,default=0)+1}",'stage':r['stage'],'lane':r.get('lane'),'name':f"Spike: why {r['name']} is off",'status':'waiting','updated':None,'pr':None,'note':'','is_spike':True}
    P.insert(at[-1]+1,new)
    for x in j['stages']:
        if x['id']==r['stage']:x['hours']=round(x['hours']*(len(at)+1)/len(at),4)
    # The other parts of the problem that are off have the same cause to find.
    spk=off.spikes(P)
    for x in [r]+[x for x in P if x['id'] in same and x['status'] in off.OFF and not x.get('spike') and x['id'] not in spk and not x.get('is_spike')]:x['spike']=new['id']
    say.append(f"{r['id']}: spike {new['id']} created. The orchestrator starts it next.")
def drop_spike(j,r,old):
    """A spike that nobody started and no part names any more leaves the plan, with its hours."""
    P=j['parts'];o=next((x for x in P if x['id']==old),None)
    if not o or not o.get('is_spike') or o['status']!='waiting' or o.get('started') or any(old in (x.get('spike'),x.get('repair')) for x in P):return
    k=sum(x['stage']==o['stage'] for x in P)
    for x in j['stages']:
        if x['id']==o['stage']:x['hours']=round(x['hours']*(k-1)/k,4)
    P.remove(o);say.append(f"{r['id']}: spike {old} removed, no part needs it any more.")
with open(D+'/.lock','w') as l:
    fcntl.flock(l,fcntl.LOCK_EX);f=D+'/progress.json';j=json.load(open(f))
    if a.part:
        r=[x for x in j['parts'] if x['id']==a.part]
        if not r: sys.exit('unknown part')
        r=r[0];old=r['status']
        if a.status:r['status']=a.status
        if a.pr:r['pr']=a.pr
        if a.post is not None:
            if r['status'] not in off.DONE:sys.exit(f'part {a.part} is not merged or done, so it gets no changelog post')
            if a.post not in off.posts():sys.exit(f'no changelog post {a.post} in {POSTS}')
            other=[x['id'] for x in j['parts'] if x['id']!=a.part and x.get('post')==a.post]
            if other:sys.exit(f'the post {a.post} already belongs to part {other[0]}')
            r['post']=a.post
        if a.repair:
            if a.repair==a.part or a.repair not in [x['id'] for x in j['parts']]:sys.exit('unknown repair part')
            r['repair']=a.repair
        if a.owner:r['owner']=a.owner
        elif a.owner=='':r.pop('owner',None)
        if a.spike is not None:
            t=next((x for x in j['parts'] if x['id']==a.spike),None)
            if a.spike==a.part or t is None:sys.exit('unknown spike part')
            spk=off.spikes(j['parts'])
            if r.get('is_spike') or a.part in spk:sys.exit(f'part {a.part} is a spike itself: a spike gets no spike')
            if t['status'] in off.OFF and a.spike not in spk:sys.exit(f'part {a.spike} is off, so it cannot be the spike: name a spike part')
            was=r.get('spike');r['spike']=a.spike
            if was and was!=a.spike:drop_spike(j,r,was)
        if a.note is not None:r['note']=a.note
        n=lambda k:r.get(k) or 0
        back=old in ('review','checks','penpot-test') and r['status']=='coding'
        if a.rounds is not None:r['rounds']=a.rounds
        elif back and r.get('rounds') is not None:r['rounds']+=1
        elif old=='waiting' and r['status'] in S[1:S.index('merged')] and not r.get('started') and r.get('rounds') is None:r['rounds']=0
        if a.small is not None:r['small']=a.small
        if a.big is not None:r['big']=a.big
        if a.kind:
            if r['status']=='waiting':sys.exit(f'part {a.part} is waiting: it has no repair yet')
            if not back and r.get('rounds') is not None and r['rounds']-n('small')-n('big')<1:sys.exit(f'part {a.part} has no repair without a kind. --kind counts a new repair only when the part goes from review, checks or penpot-test back to coding. To correct a number, use --small N or --big N.')
            r[a.kind]=n(a.kind)+1
        if (a.rounds is not None or kinds) and r.get('rounds') is not None and r['rounds']<n('small')+n('big'):sys.exit(f"the repairs do not add up: {n('small')} small + {n('big')} big is more than {r['rounds']} in total. Set them together, for example: update.py {a.part} --rounds N --small N --big N --by reviewer")
        # Once per problem. Asked before a spike is added below, so that this command does not count its own.
        twice=off.had_spike(r,j['parts'])
        then='. This problem already has its spike, so add no second one: the product owner decides (update.py PART --owner TEXT).' if twice else '. update.py then adds a spike by itself; one repair part follows when the spike finds a solution.'
        # A part whose repair is merged already is not a problem any more.
        if old not in off.OFF and r['status'] in off.OFF and not r.get('spike') and r['id'] not in off.spikes(j['parts']) and not off.result(r,{x['id']:x for x in j['parts']})['ok']:spike(j,r)
        end=' Try no further repair: switch the part off or leave it out and record the reason'+then
        if a.kind=='small':say.append(f"{a.part}: small repair {n('small')} recorded (small repairs have no limit).")
        elif a.kind=='big':
            b,L=n('big'),off.BIG_LIMIT
            if b<L:say.append(f'{a.part}: big repair {b} of {L} recorded.')
            elif b==L:say.append(f'{a.part}: big repair {b} of {L} recorded. This is the last big repair. If the part still fails after it: switch it off or leave it out and record the reason'+then)
            else:say.append(f'{a.part}: big repair {b} recorded. That is over the limit of {L}, and the page shows it.'+end)
        elif back and a.rounds is None and not kinds:
            ask=f'update.py {a.part} --kind small|big --by reviewer|tester'
            say.append(f'{a.part}: repair counted, kind not recorded. The reviewer or tester who found the problem decides: {ask}' if r.get('rounds') is not None else f'{a.part}: this repair is not counted, because nobody counted this part. To record it: {ask}')
        r['updated']=datetime.datetime.now().strftime('%Y-%m-%dT%H:%M')
        if r['status']!='waiting':r.setdefault('started',r['updated'])
        if r['status'] in (*off.DONE,*off.OFF,off.ON):r.setdefault('finished',r['updated'])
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
for line in say:print(line)
m=off.no_spike(off.every())
if m:print('Off without a spike:',', '.join(m)+'. Link one with: update.py PART --spike SPIKE_PART')
m=off.missing()
if m:print('Not described yet:',', '.join(m)+'. Write the text of each and save it with: update.py PART --text FILE (see README.md)')
m=off.unposted()
if m:print('No changelog post yet:',', '.join(m)+'. Write each as a draft on the website and record it with: update.py PART --post SLUG (see README.md)')
