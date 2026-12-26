import json,numpy as np
from sklearn.pipeline import make_pipeline;from sklearn.preprocessing import StandardScaler;from sklearn.linear_model import LogisticRegression;from sklearn.metrics import roc_auc_score
G=json.load(open('data/man.json'));O=json.load(open('man.json'))
skip={'overlap':{'broken'},'unreadable':{'clash','overlap'},'clash':set(),'broken':{'overlap'}}
gv=np.array([m['variant'] for m in G]);fam=np.array([m['fam'] for m in G]);ov=np.array([m['variant'] for m in O])
import sys
for w in sys.argv[1:]:
  X=np.load(w+'-gen.npy');Y=np.load(w+'-orig.npy');print('==',w,X.shape)
  for k in skip:
    use=~np.isin(gv,list(skip[k]));y=(gv==k).astype(int);mk=lambda:make_pipeline(StandardScaler(),LogisticRegression(C=.003,max_iter=3000,class_weight='balanced'))
    aucs=[];hit=[];fa=[];fb=[]
    for f in range(6):
      tr=use&(fam!=f);te=use&(fam==f);m=mk().fit(X[tr],y[tr]);p=m.predict_proba(X[te])[:,1];aucs.append(roc_auc_score(y[te],p));v=gv[te];hit+=list(p[v==k]>=.8);fa+=list(p[v=='clean']>=.8);fb+=list(p[v!=k]>=.8)
    m=mk().fit(X[use],y[use]);p=m.predict_proba(Y)[:,1]
    print(f'{k:11s} unseen layout: AUC {np.mean(aucs):.3f} (min {min(aucs):.3f}) caught@.8 {np.mean(hit):.0%} false alarms clean {np.mean(fa):.0%} all-negatives {np.mean(fb):.0%} | original 15 screens: defect {p[ov==k].round(2)} clean {p[ov=="clean"].round(2)}')
