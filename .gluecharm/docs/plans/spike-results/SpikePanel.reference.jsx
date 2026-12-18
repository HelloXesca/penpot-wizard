/* eslint-disable react-hooks/purity */
/**
 * SPIKE (SRS-3) — throwaway panel, shown when the UI is opened with ?spike=1.
 * Compares:
 *   Baseline : N individual DRAW_SHAPE bridge calls (what each LLM tool call costs, minus the LLM)
 *   Option B : one script evaluated inside the plugin realm against the raw penpot API
 *   Option A : one script in QuickJS-WASM (UI iframe) calling host functions -> existing bridge
 */
import { useState } from 'react';
import { newQuickJSWASMModule, shouldInterruptAfterDeadline } from 'quickjs-emscripten';
import variant from '@jitl/quickjs-singlefile-mjs-release-sync';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { ClientQueryType } from '@/types/types';

const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'];

// Raw Penpot API script (Option B). Runs inside the plugin realm.
const scriptB = (n) => `
const board = penpot.createBoard();
board.name = 'SPIKE-B';
board.resize(800, 800);
const ids = [];
for (let i = 0; i < ${n}; i++) {
  const r = penpot.createRectangle();
  r.name = 'b-' + i;
  r.resize(30, 30);
  r.x = board.x + (i % 20) * 38;
  r.y = board.y + Math.floor(i / 20) * 38;
  r.fills = [{ fillColor: ${JSON.stringify(COLORS)}[i % 5] }];
  board.appendChild(r);
  ids.push(r.id);
}
console.log('created', ids.length);
return { boardId: board.id, count: ids.length };
`;

// Facade script (Option A). Runs in QuickJS; only has the host functions we inject.
const scriptA = (n) => `
const board = await drawShape('board', { name: 'SPIKE-A', width: 800, height: 800 });
const ids = [];
for (let i = 0; i < ${n}; i++) {
  const r = await drawShape('rectangle', {
    name: 'a-' + i, width: 30, height: 30,
    x: (i % 20) * 38, y: Math.floor(i / 20) * 38,
    parentId: board.id,
    fills: [{ fillColor: ${JSON.stringify(COLORS)}[i % 5] }],
  });
  ids.push(r.id);
}
console.log('created', ids.length);
({ boardId: board.id, count: ids.length })
`;

let quickjsModulePromise;
const getModule = () => {
  quickjsModulePromise ??= newQuickJSWASMModule(variant);
  return quickjsModulePromise;
};

async function runQuickJs(code, { timeoutMs = 60000, memoryMb = 64 } = {}) {
  const tLoad = performance.now();
  const mod = await getModule();
  const loadMs = Math.round(performance.now() - tLoad);

  const runtime = mod.newRuntime();
  runtime.setMemoryLimit(memoryMb * 1024 * 1024);
  runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + timeoutMs));
  const vm = runtime.newContext();
  const logs = [];
  let hostCalls = 0;

  const consoleObj = vm.newObject();
  const logFn = vm.newFunction('log', (...args) => {
    logs.push(args.map((a) => String(vm.dump(a))).join(' '));
  });
  vm.setProp(consoleObj, 'log', logFn);
  vm.setProp(vm.global, 'console', consoleObj);
  logFn.dispose();
  consoleObj.dispose();

  // NOTE: asyncify build crashes when host calls happen inside JS `await` (verified in Node).
  // Pattern that works: sync build + host function returns a QuickJS promise.
  const drawFn = vm.newFunction('drawShape', (typeH, paramsH) => {
    hostCalls += 1;
    const shapeType = vm.getString(typeH);
    const params = vm.dump(paramsH);
    const deferred = vm.newPromise();
    sendMessageToPlugin(ClientQueryType.DRAW_SHAPE, { shapeType, params })
      .then((res) => {
        if (!res.success) throw new Error(res.message);
        const h = vm.evalCode(`(${JSON.stringify({ id: res.payload.shape.id })})`).unwrap();
        deferred.resolve(h);
        h.dispose();
      })
      .catch((e) => {
        const eh = vm.newError(String(e?.message ?? e));
        deferred.reject(eh);
        eh.dispose();
      })
      .finally(() => {
        deferred.dispose();
        runtime.executePendingJobs();
      });
    return deferred.handle;
  });
  vm.setProp(vm.global, 'drawShape', drawFn);
  drawFn.dispose();

  const t0 = performance.now();
  let result;
  let error;
  try {
    const wrapped = `(async () => { ${code.replace(/\n\(\{/, '\nreturn ({')} })()`;
    const promiseHandle = vm.unwrapResult(vm.evalCode(wrapped));
    const settled = vm.resolvePromise(promiseHandle);
    runtime.executePendingJobs();
    const r = await settled;
    const valueHandle = vm.unwrapResult(r);
    result = vm.dump(valueHandle);
    valueHandle.dispose();
    promiseHandle.dispose();
  } catch (e) {
    error = e?.message ?? JSON.stringify(e);
  }
  const runMs = Math.round(performance.now() - t0);
  vm.dispose();
  runtime.dispose();
  return { loadMs, runMs, hostCalls, logs, result, error };
}

const SUITE_SERVER = 'http://localhost:5175';

// Runs a suite fetched from the scratch server; each step is sent to the plugin realm.
async function runSuite(name, onLine) {
  const steps = await (await fetch(`${SUITE_SERVER}/suite/${name}`)).json();
  const results = [];
  for (const step of steps) {
    const t0 = performance.now();
    let res;
    try {
      if (step.type === 'harden') res = await sendMessageToPlugin(ClientQueryType.SPIKE_HARDEN, step.opts || {});
      else if (step.type === 'uiProbe') res = { payload: { ok: true, result: await uiProbe(step.what) } };
      else res = await sendMessageToPlugin(ClientQueryType.SPIKE_EXEC, step);
    } catch (e) {
      res = { payload: { ok: false, error: { message: 'bridge: ' + String(e?.message ?? e) } } };
    }
    const p = res?.payload ?? res;
    const line = `${step.name}: ${p?.ok === false ? 'FAIL ' + (p?.error?.message ?? JSON.stringify(p?.error)) : 'OK ' + JSON.stringify(p?.result ?? p).slice(0, 140)} (${Math.round(performance.now() - t0)}ms)`;
    onLine(line);
    results.push({ name: step.name, rtMs: Math.round(performance.now() - t0), res });
  }
  await fetch(`${SUITE_SERVER}/result/${name}`, { method: 'POST', body: JSON.stringify(results) });
  return results.length;
}

// messages received by the UI iframe that did not come from our bridge (side-channel check)
const strayMessages = [];
window.addEventListener('message', (ev) => {
  const d = ev.data;
  if (d && d.source !== 'penpotWizardPlugin' && !d.messageId) strayMessages.push(JSON.stringify(d).slice(0, 200));
});
async function uiProbe(what) {
  if (what === 'stray') return { strayMessages: strayMessages.slice(-10), origin: window.location.origin };
  return null;
}

export default function SpikePanel() {
  const [n, setN] = useState(50);
  const [strategy, setStrategy] = useState('newFunction');
  const [out, setOut] = useState([]);
  const [busy, setBusy] = useState(false);
  const [suite, setSuite] = useState('smoke');
  const [lines, setLines] = useState([]);
  const runSuiteBtn = async () => {
    setBusy(true);
    setLines([]);
    try {
      const n = await runSuite(suite, (l) => setLines((x) => [...x, l]));
      setLines((x) => [...x, `== ${suite} done (${n} steps) ==`]);
    } catch (e) {
      setLines((x) => [...x, 'SUITE ERROR ' + String(e?.message ?? e)]);
    } finally {
      setBusy(false);
    }
  };

  const log = (title, data) =>
    setOut((o) => [{ title, data, at: new Date().toLocaleTimeString() }, ...o]);

  const wrap = (title, fn) => async () => {
    setBusy(true);
    try {
      log(title, await fn());
    } catch (e) {
      log(title + ' (EXCEPTION)', String(e?.stack ?? e));
    } finally {
      setBusy(false);
    }
  };

  const probe = wrap('B: probe plugin realm', () => sendMessageToPlugin(ClientQueryType.SPIKE_PROBE, {}));

  const runB = wrap(`B: script in plugin realm (${strategy}, ${n} shapes)`, async () => {
    const t0 = performance.now();
    const res = await sendMessageToPlugin(ClientQueryType.SPIKE_RUN, {
      code: scriptB(n),
      strategy,
    });
    return { roundTripMs: Math.round(performance.now() - t0), res };
  });

  const baseline = wrap(`Baseline: ${n} sequential DRAW_SHAPE bridge calls`, async () => {
    const t0 = performance.now();
    const board = await sendMessageToPlugin(ClientQueryType.DRAW_SHAPE, {
      shapeType: 'board',
      params: { name: 'SPIKE-BASE', width: 800, height: 800 },
    });
    const parentId = board.payload?.shape?.id;
    let failures = 0;
    for (let i = 0; i < n; i++) {
      const r = await sendMessageToPlugin(ClientQueryType.DRAW_SHAPE, {
        shapeType: 'rectangle',
        params: {
          name: 'base-' + i, width: 30, height: 30,
          x: (i % 20) * 38, y: Math.floor(i / 20) * 38,
          parentId,
          fills: [{ fillColor: COLORS[i % 5] }],
        },
      });
      if (!r.success) failures += 1;
    }
    return { totalMs: Math.round(performance.now() - t0), failures };
  });

  const runA = wrap(`A: QuickJS-WASM script (${n} shapes)`, () => runQuickJs(scriptA(n)));

  const sandboxEscape = wrap('A: QuickJS sandbox escape attempts', async () => {
    const mod = await getModule();
    const runtime = mod.newRuntime();
    runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 1500));
    const vm = runtime.newContext();
    const probes = {
      fetch: 'typeof fetch',
      window: 'typeof window',
      document: 'typeof document',
      localStorage: 'typeof localStorage',
      globalThisKeys: 'Object.getOwnPropertyNames(globalThis).slice(0,40).join(",")',
      infiniteLoop: 'while(true){}',
    };
    const results = {};
    for (const [k, code] of Object.entries(probes)) {
      const r = vm.evalCode(code);
      results[k] = r.error ? 'ERROR: ' + JSON.stringify(vm.dump(r.error)) : vm.dump(r.value);
      (r.error ?? r.value).dispose();
    }
    vm.dispose();
    runtime.dispose();
    return results;
  });

  const cleanup = wrap('cleanup: delete SPIKE boards', () =>
    sendMessageToPlugin(ClientQueryType.SPIKE_RUN, {
      strategy: 'asyncFunction',
      useUndoBlock: true,
      code: `
        const root = penpot.root;
        const del = [];
        for (const s of root.children) if (s.name && s.name.startsWith('SPIKE-')) del.push(s);
        del.forEach((s) => s.remove());
        return { removed: del.length };
      `,
    })
  );

  return (
    <div style={{ padding: 12, fontFamily: 'monospace', fontSize: 12, overflow: 'auto', height: '100vh', color: '#111', background: '#fff' }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <input value={suite} onChange={(e) => setSuite(e.target.value)} style={{ width: 160 }} />
        <button disabled={busy} onClick={runSuiteBtn}>RUN SUITE</button>
      </div>
      {lines.length > 0 && <pre style={{ whiteSpace: 'pre-wrap', margin: '0 0 8px', fontSize: 11 }}>{lines.join('\n')}</pre>}
      <h3>SRS-3 spike (throwaway)</h3>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <label>
          shapes{' '}
          <input type="number" value={n} min={1} max={500} onChange={(e) => setN(+e.target.value)} style={{ width: 60 }} />
        </label>
        <label>
          B strategy{' '}
          <select value={strategy} onChange={(e) => setStrategy(e.target.value)}>
            <option>asyncFunction</option>
            <option>newFunction</option>
            <option>eval</option>
          </select>
        </label>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button disabled={busy} onClick={probe}>1. Probe B</button>
        <button disabled={busy} onClick={runB}>2. Run B</button>
        <button disabled={busy} onClick={baseline}>3. Baseline</button>
        <button disabled={busy} onClick={runA}>4. Run A (QuickJS)</button>
        <button disabled={busy} onClick={sandboxEscape}>5. A escape tests</button>
        <button disabled={busy} onClick={cleanup}>Cleanup</button>
        <button onClick={() => setOut([])}>Clear</button>
      </div>
      {busy && <p>running…</p>}
      {out.map((o, i) => (
        <div key={i} style={{ marginTop: 10 }}>
          <b>[{o.at}] {o.title}</b>
          <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{typeof o.data === 'string' ? o.data : JSON.stringify(o.data, null, 2)}</pre>
        </div>
      ))}
    </div>
  );
}
