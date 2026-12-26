const http=require('http');const {chromium}=require('playwright');
const child=`<script>(async()=>{const o={};o.gpu=!!navigator.gpu;try{const a=await navigator.gpu?.requestAdapter();o.adapter=a?{vendor:a.info?.vendor,arch:a.info?.architecture,f16:a.features.has('shader-f16'),maxBuf:a.limits.maxBufferSize,maxBind:a.limits.maxStorageBufferBindingSize}:null}catch(e){o.adapterErr=String(e)}
o.LanguageModel=typeof LanguageModel;try{if(typeof LanguageModel!=='undefined')o.lmAvail=await LanguageModel.availability()}catch(e){o.lmErr=String(e)}
o.coi=crossOriginIsolated;o.sab=typeof SharedArrayBuffer;const fp=document.permissionsPolicy||document.featurePolicy;o.features=fp?{lm:fp.features().includes('language-model'),lmAllowed:fp.allowsFeature('language-model'),webgpuListed:fp.features().filter(x=>/gpu/i.test(x))}:null;
try{const c=await caches.open('x');await c.put('/k',new Response('v'));o.cache=!!(await c.match('/k'))}catch(e){o.cacheErr=String(e)}
try{await navigator.storage.getDirectory();o.opfs=true}catch(e){o.opfsErr=String(e)}
const e=await navigator.storage.estimate();o.quotaGB=(e.quota/1e9).toFixed(1);
try{o.persist=await navigator.storage.persist()}catch(e){o.persistErr=String(e)}
parent.postMessage(o,'*')})()</script>`;
const parent=p=>`<script>onmessage=e=>{window.r=e.data};const i=document.createElement('iframe');i.src='http://localhost:${p}/';i.allow=location.hash.slice(1);i.sandbox.add('allow-scripts','allow-forms','allow-modals','allow-popups','allow-popups-to-escape-sandbox','allow-storage-access-by-user-activation','allow-same-origin');document.documentElement.append(i)</script>`;
(async()=>{const h=b=>(q,s)=>{s.setHeader('content-type','text/html');s.end(b)};
const c=http.createServer(h(child)).listen(8101),p=http.createServer(h(parent(8101))).listen(8100);
const b=await chromium.launch({args:['--enable-unsafe-webgpu','--enable-unsafe-swiftshader','--enable-features=Vulkan,AIPromptAPI,AIPromptAPIMultimodalInput','--use-vulkan=swiftshader','--use-webgpu-adapter=swiftshader']});console.log(b.version());
for(const hash of ['','language-model']){const pg=await b.newPage();await pg.goto('http://127.0.0.1:8100/#'+hash);await pg.waitForFunction('window.r',null,{timeout:20000});console.log(JSON.stringify(hash),JSON.stringify(await pg.evaluate('window.r'),null,1));await pg.close()}
await b.close();c.close();p.close()})().catch(e=>{console.error(e);process.exit(1)});
