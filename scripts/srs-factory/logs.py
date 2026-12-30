"""Agent activity for the progress page: what each agent says and which step it takes. Never tool output or raw commands."""
import json,glob,os,re,datetime as d,threading
from paths import LOGS,PROGRESS
B=LOGS+'/*/subagents/**/agent-*.jsonl'
KEY=re.compile(r'''\b(?:sk-|gh[pousr]_|github_pat_|glpat-|xox[a-z]-|AIza|AKIA|ASIA|Bearer\s+)[\w.\-]{6,}   # known prefixes
 |\beyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]+)?                                   # signed tokens
 |(?<=://)[^\s/:@]+:[^\s/@]+(?=@)                                        # user:password@host
 |\b[\w-]*(?:api[_-]?key|token|secret|password)["']?\s*[=:]\s*["']?[^\s"',;]{6,}''',re.X|re.I);A={};L=threading.Lock()
START=d.datetime.fromisoformat(json.load(open(PROGRESS))['started']).timestamp()
ts=lambda s:d.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
clean=lambda s,n=400:(lambda x:x[:n]+('…' if len(x)>n else ''))(KEY.sub('[key]',re.sub(r'\s+',' ',str(s))).strip())
ROLES=[('orchestrator',r'orchestrat'),('trial',r'trial|spike'),('plan',r'plan'),('code',r'code|fix|build|implement'),('review',r'review'),('test',r'test|check|penpot|browser')]
def role(name):
    """The block of the diagram an agent belongs to: by its first word, else by the first role word in its name."""
    w=name.lower()
    for r,p in ROLES:
        if re.match(rf'(?:{p})',w):return r
    return next((r for r,p in ROLES if re.search(rf'\b(?:{p})',w)),'other')
def step(n,i):
    b=os.path.basename(str(i.get('file_path','')))
    if n=='Bash':return 'cmd',clean(i.get('description') or 'Ran a command')
    if n in('Read','Edit','Write','NotebookEdit'):return ('read' if n=='Read' else 'edit'),{'Read':'Read ','Write':'Wrote '}.get(n,'Edited ')+b
    if n=='Agent':return 'agent','Started an agent: '+clean(i.get('description',''))
    if n=='SubagentHandback':return 'done','Finished and reported back'
    if n=='SendMessage':return 'agent','Sent a message: '+clean(i.get('summary') or 'to another agent')
    if n.startswith('mcp__chrome-devtools__'):return 'web','Browser: '+n.split('__')[-1].replace('_',' ')
    return 'cmd','Used '+n.split('__')[-1].replace('_',' ')
def collect():
    with L:
        for f in glob.glob(B,recursive=True):
            if os.path.getmtime(f)<START or not os.path.exists(f[:-6]+'.meta.json'):continue
            a=A.setdefault(f,{'pos':0,'ev':[],'old':None,'last':0,'end':False})
            if a['old']:continue
            with open(f,'rb') as h:
                h.seek(a['pos'])
                for l in h:
                    if not l.endswith(b'\n'):break
                    a['pos']+=len(l)
                    try:j=json.loads(l);t=ts(j['timestamp'])
                    except Exception:continue
                    if j.get('type') not in('user','assistant'):continue
                    if a['old'] is None:a['old']=t<START-60
                    if a['old']:break
                    a['last']=max(a['last'],t);c=(j.get('message') or {}).get('content')
                    if j.get('type')!='assistant' or not isinstance(c,list):continue
                    for x in c:
                        if not isinstance(x,dict):continue
                        k=None
                        if x.get('type')=='text' and str(x.get('text') or '').strip():k,v='say',clean(x['text'])
                        elif x.get('type')=='tool_use':k,v=step(x['name'],x.get('input') or {})
                        if k:
                            p=a['ev'][-1] if a['ev'] else None;a['end']=k=='done'
                            if p and v=='Ran a command' and re.fullmatch(r'Ran (a command|\d+ commands)',p[2]):
                                w=p[2].split()[1];a['ev'][-1]=(t,k,f"Ran {2 if w=='a' else int(w)+1} commands")
                            else:a['ev'].append((t,k,v))
            a['ev']=a['ev'][-120:]
        now=d.datetime.now().timestamp();ag=[];ev=[]
        for f,a in A.items():
            if a['old'] or not a['last']:continue
            try:m=json.load(open(f[:-6]+'.meta.json'))
            except (OSError,ValueError):m={}
            i=os.path.basename(f)[6:-6]
            name=clean(m.get('description','Agent'),80)
            ag.append({'id':i,'name':name,'role':role(name),'parent':m.get('parentAgentId'),'end':a['end'],'model':m.get('model',''),'last':a['last'],'active':not a['end'] and now-a['last']<900})
            ev+=[{'t':t,'a':i,'k':k,'x':v,'n':len(a['ev'])-z} for z,(t,k,v) in enumerate(a['ev'])]
        # An agent that waits for another one is quiet, but still at work.
        by={g['id']:g for g in ag}
        for g in ag:
            p=by.get(g['parent']) if g['active'] else None;seen=set()
            while p and p['id'] not in seen and not p['end']:seen.add(p['id']);p['active']=True;p=by.get(p['parent'])
        ev.sort(key=lambda e:-e['t'])
        ev=[e for z,e in enumerate(ev) if e.pop('n')<=20 or z<600]  # the newest 600, and at least 20 of every agent
        return {'agents':sorted(ag,key=lambda g:(not g['active'],-g['last'])),'events':ev}
