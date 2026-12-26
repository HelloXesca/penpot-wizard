import json,sys
for f in sys.argv[1:]:
  d=json.load(open(f));print('==',f,'median ms',sorted(x['ms'] for x in d)[len(d)//2])
  for k in('overlap','unreadable','clash','broken'):
    pos=[x['p'] for x in d if x['k']==k and x['variant']==k];cl=[x['p'] for x in d if x['k']==k and x['variant']=='clean'];neg=[x['p'] for x in d if x['k']==k and x['variant']!=k]
    auc=sum((a>b)+.5*(a==b) for a in pos for b in cl)/len(pos)/len(cl)
    gap=[round(a-b,2) for a,b in zip(pos,cl)]
    print(k,'defect',[round(p,2) for p in pos],'clean',[round(p,2) for p in cl],'AUC vs clean',round(auc,2),'caught>=.8',sum(p>=.8 for p in pos),'false alarm clean>=.8',sum(p>=.8 for p in cl),'paired gap',gap)
