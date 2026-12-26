import sys,json,time,numpy as np,onnxruntime as ort
from PIL import Image
S=sys.argv[1];which=sys.argv[2]
cfg={'siglip':(S+'/models/onnx-community/siglip2-base-patch16-384-ONNX/onnx/vision_model_q4.onnx',384,[.5]*3,[.5]*3),'dino':(S+'/models/onnx-community/dinov3-vits16-pretrain-lvd1689m-ONNX/onnx/model_q4.onnx',448,[.485,.456,.406],[.229,.224,.225])}[which]
so=ort.SessionOptions();so.intra_op_num_threads=4;s=ort.InferenceSession(cfg[0],so);print([(o.name,o.shape) for o in s.get_outputs()])
def go(man,out):
  F=[];T=[]
  for m in man:
    im=np.asarray(Image.open(m['f']).convert('RGB').resize((cfg[1],cfg[1]),Image.BILINEAR),np.float32)/255
    x=((im-np.array(cfg[2],np.float32))/np.array(cfg[3],np.float32)).transpose(2,0,1)[None].astype(np.float32)
    t=time.time();o=dict(zip([a.name for a in s.get_outputs()],s.run(None,{s.get_inputs()[0].name:x})));T.append(time.time()-t)
    h=o['last_hidden_state'][0]
    if which=='dino':h=h[5:]
    F.append(np.concatenate([o['pooler_output'][0],h.mean(0),h.std(0),h.max(0)]))
  np.save(out,np.array(F));print(out,np.array(F).shape,'median ms',round(1000*float(np.median(T))))
go(json.load(open('man.json')),which+'-orig.npy');go(json.load(open('data/man.json')),which+'-gen.npy')
