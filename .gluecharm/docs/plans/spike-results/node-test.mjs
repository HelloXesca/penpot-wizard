import { instrument, makeBudget } from './instrument.mjs';

const cases = {
  whileTrue: 'while(true){}',
  forEver: 'for(;;){}',
  forEverNoBlock: 'let i=0; for(;;) i++;',
  doWhile: 'do {} while(true)',
  recursion: 'function f(n){ return f(n+1) + 1 } return f(0)',
  arrowRecursion: 'const f = (n) => f(n+1); return f(0)',
  hugeFor: 'let s=0; for (let i=0;i<1e10;i++){ s+=i } return s',
  forOfGen: 'function* g(){ let i=0; while(true) yield i++ } let s=0; for (const x of g()) s+=x; return s',
  catchAndContinue: 'let n=0; while(true){ try { while(true){} } catch(e){ n++ } } return n',
  catchInFinally: 'try { while(true){} } catch(e) {} finally { for(;;){} }',
  arrayCallbacks: 'return Array.from({length: 5e6}, (_, i) => i).map(x => x*2).length',
  smallOk: 'let s=0; for (let i=0;i<1000;i++) s+=i; const o = [1,2,3].map(x => ({v:x})); return {s, o}',
  awaitLoop: 'let n=0; while(n<10){ await null; n++ } return n',
  labelled: 'outer: for (let i=0;i<3;i++) for (let j=0;j<3;j++) { if (j==1) continue outer; } return "ok"',
  // rejected by pre-scan
  rejFunctionCtor: 'return (()=>{}).constructor("while(true){}")()',
  rejComputedCtor: 'return (()=>{})["constructor"]("return 1")()',
  rejGlobalThis: 'return globalThis.fetch',
  rejImport: 'await import("https://x")',
  rejReserved: '__pwChk = () => {}',
  rejSyntax: 'for (let i=0; i<; i++) {}',
  // known gaps (pass the scan but are not stopped by counters)
  gapNativeRepeat: 'return "x".repeat(2**28).length',
};

for (const [name, code] of Object.entries(cases)) {
  const t0 = Date.now();
  let out;
  try {
    const inst = instrument(code);
    const b = makeBudget({ maxIter: 1_000_000, deadlineMs: 3000 });
    const fn = new Function('penpot', 'console', '__pwChk', `"use strict"; return (async () => { ${inst.code}\n})()`);
    const r = await fn({}, console, b.chk);
    out = `OK ${JSON.stringify(r)?.slice(0, 60)} count=${b.state.count}`;
  } catch (e) {
    out = `THROW ${e.name}: ${e.message.slice(0, 120)}`;
  }
  console.log(`${name.padEnd(18)} ${String(Date.now() - t0).padStart(5)}ms  ${out}`);
}

// show the instrumented text for one sample
console.log('\nSample:\n' + instrument('for (const s of shapes) s.x += 1;\nconst f = (a) => a*2;\nwhile (i < 3) { i++ }').code);
