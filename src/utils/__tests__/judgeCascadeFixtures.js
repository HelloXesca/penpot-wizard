// Fake deps for the SRS-16 cascade tests. No store, no fetch: every request goes to a fake decide.
import { QUESTION_SET } from '@/assets/judgeQuestions';
import { createJudgeCache } from '../judgeCascade';

let seq = 0;
const MEAS = {
  'B-10': { axis: 'x', offset: 2 },
  'B-7': { axis: 'x', side: 'left' },
  'B-5': { sizes: [22, 24], ratio: 1.09, step: 1.15 },
  'B-6': { gap: 3 },
  'B-8': { hues: [10, 200] },
  'B-9': { colours: 9, radii: 2, sizes: 3, paddings: 4 },
};

/** A finding in the shape of the real lint. `over` may set level, excess, measured, stale, name, key. */
export function finding(rule, unitId = 'u1', over = {}) {
  seq += 1;
  const { name = `Unit ${unitId}`, ...rest } = over;
  return {
    rule, level: 'hint', owner: { id: unitId, name, role: 'card', path: ['Home', name] },
    measured: MEAS[rule] ?? {}, excess: 0.5, key: `k${rule}-${unitId}-${seq}`, shapes: [], message: `${rule} on ${name}`, ...rest,
  };
}

/** An answers override that leaves the key out of the answer altogether. */
export const OMIT = Symbol('omit');

export const lintOf = (findings = [], extra = {}) => ({ findings, units: [], truncated: false, dropped: 0, ...extra });

/** A picture of the right size; each shape id gets its own bytes (the cache key depends on them). */
export const pic = (shapeId = 'screen', over = {}) => ({
  ok: true, base64: `AAAA${shapeId}`, format: 'png', width: 1440, height: 900, name: 'Home', cut: false,
  shown: { width: 1440, height: 900 }, full: { width: 1440, height: 900 }, ...over,
});

const BREAKERS = new Set(QUESTION_SET.breakers.map((b) => b.id));
const MAIN = new Map(QUESTION_SET.main.map((q) => [q.id, q]));
const TWINS = new Set(QUESTION_SET.main.filter((q) => q.twin).map((q) => q.twin.id));
const CHECKS = new Map(QUESTION_SET.checks.map((c) => [c.id, c]));
// SRS-24: the finding questions and the two yes/no picture questions; the inventory answers unclear, so no line says it
const LOOKS = new Set([...QUESTION_SET.firstLook.findings.filter((q) => q.type === 'noul').map((q) => q.id), 'blank', 'wireframe']);

/** A confident "fine" answer for a question name, also for its __r1 / __r2 forms. */
export function cleanAnswer(name) {
  const base = name.replace(/__r[12]$/, '');
  if (BREAKERS.has(base)) return { type: 'noul', p: 0.02 };
  if (MAIN.has(base)) return MAIN.get(base).type === 'score' ? { type: 'score', score: 2.6, confidence: 0.9 } : { type: 'noul', p: 0.95 };
  if (TWINS.has(base)) return { type: 'noul', p: 0.03 };
  if (CHECKS.has(base)) {
    const c = CHECKS.get(base);
    if (c.type === 'choice') return { type: 'choice', value: 'balanced', confidence: 0.9, probabilities: {} };
    return { type: 'noul', p: c.yes === 'fine' ? 0.95 : 0.03 };
  }
  if (base === 'balance_applies') return { type: 'noul', p: 0.95 };
  if (LOOKS.has(base)) return { type: 'noul', p: 0.02 };
  if (base === 'main_action' || base === 'main_action_b') return { type: 'choice', value: 'one_clear', confidence: 0.9, probabilities: {} };
  if (base === 'screen_kind') return { type: 'choice', value: 'other', confidence: 0.9, probabilities: {} };
  if (base.startsWith('has_')) return { type: 'noul', p: 0.5 };
  return null;
}

/** An answer to an impact question (SRS-24 FR-4.1). cleanAnswer leaves those unanswered. */
export const score = (s, confidence = 0.9) => ({ type: 'score', score: s, confidence });

/** SRS-24: a yes-or-nothing choice answer of J-5. cleanAnswer leaves those unanswered too. */
export const choice = (value, confidence = 0.9) => ({ type: 'choice', value, confidence, probabilities: {} });

/** A visible lint tree node; `over` may set fills, children, hidden, opacity, component, textBounds. */
export const node = (id, x, y, width, height, over = {}) =>
  ({ id, name: `name of ${id}`, type: 'board', x, y, width, height, hidden: false, opacity: 1, fills: [], children: [], ...over });

export const screenTree = (screenId, children, over = {}) => node(screenId, 0, 0, 1440, 900, { children, ...over });

export const stageOf = (names) => {
  if (names.some((n) => /^(cause|place)_/.test(n))) return 'J-5';
  if (names.some((n) => /__r[12]$/.test(n))) return 'J-4';
  if (names.some((n) => BREAKERS.has(n)) || names.includes('blank')) return 'J-1';
  if (names.includes('calm')) return 'J-2';
  return 'J-3';
};

/**
 * fakeDeps({ lint, pictures, answers, failOn, enabled, manual, cache }) -> { deps, calls, lintCalls, pictureCalls, events, release, fail }
 * lint: a result or a function (screenId) -> result | Promise
 * pictures: a function ({ kind, shapeId }) -> picture | Promise, or an object shapeId -> picture / override
 * answers: name -> answer | (call) -> answer
 * failOn: (call) -> Error | null
 * enabled: boolean or a function
 * manual: decide returns a pending promise; release(i) resolves call i, fail(i, err) rejects it
 */
export function fakeDeps({ lint = lintOf(), pictures = {}, answers = {}, failOn = null, enabled = true, manual = false, cache = createJudgeCache() } = {}) {
  const calls = [];
  const lintCalls = [];
  const pictureCalls = [];
  const events = [];
  const pending = [];
  const markCalls = [];
  const respond = (call) => {
    const out = {};
    for (const name of Object.keys(call.questions)) {
      const o = Object.hasOwn(answers, name) ? answers[name] : undefined;
      if (o === OMIT) continue;
      out[name] = o === undefined ? cleanAnswer(name) : typeof o === 'function' ? o(call) : o;
    }
    return { answers: out, usage: { inputTokens: 2000, outputTokens: 10, cost: 0.0002 }, ms: 5 };
  };
  const deps = {
    lint: (screenId) => {
      lintCalls.push(screenId);
      events.push('lint');
      return Promise.resolve(typeof lint === 'function' ? lint(screenId) : lint);
    },
    picture: (arg) => {
      pictureCalls.push(arg);
      events.push(`picture:${arg.kind}`);
      const p = typeof pictures === 'function' ? pictures(arg) : pictures[arg.shapeId] ?? {};
      return Promise.resolve(p && p.ok === false ? p : pic(arg.shapeId, p ?? {}));
    },
    decide: (a) => {
      const call = { ...a, names: Object.keys(a.questions), stage: stageOf(Object.keys(a.questions)) };
      calls.push(call);
      events.push('decide');
      const err = failOn?.(call);
      if (manual) {
        return new Promise((resolve, reject) => {
          pending[calls.length - 1] = { resolve: () => (err ? reject(err) : resolve(respond(call))), reject };
        });
      }
      return err ? Promise.reject(err) : Promise.resolve(respond(call));
    },
    isEnabled: () => {
      events.push('enabled');
      return typeof enabled === 'function' ? enabled() : enabled;
    },
    now: () => 0,
    cache,
    mark: async (picture, marks) => {
      markCalls.push({ picture, marks });
      return { ...picture, base64: `${picture.base64}#m${marks.length}`, marked: true };
    },
  };
  return { deps, markCalls, calls, lintCalls, pictureCalls, events, pending, cache, release: (i) => pending[i].resolve(), fail: (i, err) => pending[i].reject(err) };
}

/** Stub fetch so a stray network call fails the test. Returns the stub. */
export const noNetwork = (vi) => {
  const f = vi.fn(() => { throw new Error('network'); });
  vi.stubGlobal('fetch', f);
  return f;
};
