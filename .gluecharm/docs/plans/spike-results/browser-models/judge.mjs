import {AutoProcessor,AutoModelForImageTextToText,RawImage,LogitsProcessor,LogitsProcessorList,env} from '/ABSOLUTE/PATH/TO/SPIKE_DIR/tf/node_modules/@huggingface/transformers/dist/transformers.node.mjs';
import fs from 'fs';env.localModelPath=process.argv[3];env.allowRemoteModels=false;
const id=process.argv[2];const Q={overlap:'Do any elements overlap so that content is hidden?',unreadable:'Is any important text hard to read against its background?',clash:'Do any colours clash?',broken:'Does the layout look broken or unfinished?'};
const t0=Date.now();const proc=await AutoProcessor.from_pretrained(id);const P=(t,im)=>id.includes('LFM')?(im?proc(im,t,{add_special_tokens:false}):proc.tokenizer(t,{add_special_tokens:false})):id.includes('gemma')?(im?proc(t,im,null,{add_special_tokens:false}):proc.tokenizer(t,{add_special_tokens:false})):(im?proc(t,im):proc(t));const model=await AutoModelForImageTextToText.from_pretrained(id,{dtype:'q4',device:'cpu'});console.log('load ms',Date.now()-t0);
const tok=proc.tokenizer;const one=s=>tok.encode(s,{add_special_tokens:false});const Y=['Yes','yes',' Yes'].map(one).filter(x=>x.length==1).map(x=>x[0]),N=['No','no',' No'].map(one).filter(x=>x.length==1).map(x=>x[0]);
class Cap extends LogitsProcessor{_call(ids,l){this.d=Float32Array.from(l.data);return l}}
const out=[];for(const m of JSON.parse(fs.readFileSync('man.json'))){const im=await RawImage.read(m.f);for(const [k,q] of Object.entries(Q)){
const msg=[{role:'user',content:[{type:'image'},{type:'text',text:`Judge only the visual design. ${q} Answer only Yes or No.`}]}];
const text=proc.apply_chat_template(msg,{add_generation_prompt:true,enable_thinking:false});const inp=await P(text,im);const c=new Cap(),L=new LogitsProcessorList();L.push(c);const t=Date.now();
await model.generate({...inp,max_new_tokens:1,do_sample:false,logits_processor:L});const mx=a=>Math.max(...a.map(i=>c.d[i]));const p=1/(1+Math.exp(mx(N)-mx(Y)));
out.push({...m,k,p,ms:Date.now()-t,tokens:inp.input_ids.dims[1]});}console.log(m.f,out.slice(-4).map(o=>o.k+'='+o.p.toFixed(2)).join(' '),out.at(-1).ms+'ms',out.at(-1).tokens+'tok')}
fs.writeFileSync(process.argv[4],JSON.stringify(out));
