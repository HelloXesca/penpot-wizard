// SRS-20 AC-12 (FR-11.1 to FR-11.4, FR-11.7, FR-4.4, NFR-8): the pure settings logic of guardrails.v2.
import '@/stores/__tests__/beautyMemoryStorage'; // FIRST: Node 26 hides jsdom's localStorage
import { describe, it, expect } from 'vitest';
import {
  emptyGuardrailsV2, decodeGuardrailsV2, normaliseGuardrailsV2, typeOn, levelSwitch, withTypeOn, withLevelSwitch,
  migrateGuardrails, GUARDRAILS_V2_KEY,
} from '../guardrailSettings';
import { routeDraw } from '../guardrailRouting';
import { GUARDRAIL_RULES, LEVELS, COLUMNS, isLocked } from '../guardrailRules';

const s = await import('@/stores/settingsStore');
const old = (patch = {}) => s.decodeGuardrails(JSON.stringify({ ...s.GUARDRAILS_DEFAULTS, rules: {}, ...patch }));
const mig = (patch, provider = 'openai') => migrateGuardrails(old(patch), { primaryProvider: provider });
const sw = (m, id, level, col) => levelSwitch(m.v2, id, level, col);

describe('SRS-20 AC-12 decode and readers', () => {
  it('SRS-20 AC-12 FR-11.7: a fresh install reads the registry defaults, both types on', () => {
    const e = emptyGuardrailsV2();
    expect(typeOn(e, 'lint')).toBe(true);
    expect(typeOn(e, 'opinion')).toBe(true);
    expect(typeOn(e, 'nope')).toBe(false);
    for (const r of GUARDRAIL_RULES) for (const l of LEVELS) for (const c of COLUMNS) {
      expect(levelSwitch(e, r.id, l, c)).toBe(isLocked(r.id, l, c) ? false : r.defaults[l][c]);
    }
    expect([sw({ v2: e }, 'B-1', 'warning', 'show'), sw({ v2: e }, 'B-1', 'warning', 'send')]).toEqual([true, true]);
    expect([sw({ v2: e }, 'B-7', 'hint', 'show'), sw({ v2: e }, 'B-7', 'hint', 'send')]).toEqual([false, false]);
    expect([sw({ v2: e }, 'B-7', 'warning', 'show'), sw({ v2: e }, 'B-7', 'warning', 'send')]).toEqual([false, true]);
    expect([sw({ v2: e }, 'J:overlap', 'issue', 'show'), sw({ v2: e }, 'J:overlap', 'issue', 'send')]).toEqual([false, true]);
  });

  it('SRS-20 AC-12 FR-11.1: the decoder ignores unknown types, rules, levels and fields, and non-boolean values', () => {
    const raw = JSON.stringify({
      v: 2,
      types: { lint: { on: 'no' }, other: { on: false }, opinion: { on: false } },
      rules: {
        'X-1': { warning: { send: false } },
        'B-2': { critical: { send: false }, warning: { colour: false } },
        'B-1': { warning: { send: false, end: 0 } },
      },
    });
    expect(decodeGuardrailsV2(raw)).toEqual({ v: 2, types: { opinion: { on: false } }, rules: { 'B-1': { warning: { send: false } } } });
  });

  it('SRS-20 AC-12 FR-11.1: only deltas are kept; a stored value equal to the default is dropped', () => {
    const v = normaliseGuardrailsV2({
      types: { lint: { on: true } },
      rules: { 'B-1': { warning: { show: true } }, 'J:overlap': { issue: { show: true } }, 'B-7': { warning: { show: true } } },
    });
    expect(v).toEqual(emptyGuardrailsV2());
    expect(levelSwitch(v, 'J:overlap', 'issue', 'show')).toBe(false);
    expect(levelSwitch(v, 'B-7', 'warning', 'show')).toBe(false);
  });

  it('SRS-20 AC-12 FR-4.4: values of levels a rule does not report are kept and decoded', () => {
    const v = decodeGuardrailsV2(JSON.stringify({ rules: { 'B-1': { hint: { send: true } } } }));
    expect(v.rules['B-1'].hint.send).toBe(true);
    const again = decodeGuardrailsV2(JSON.stringify(v));
    expect(again).toEqual(v);
    expect(levelSwitch(again, 'B-1', 'hint', 'send')).toBe(true);
  });

  it('SRS-20 AC-12 NFR-8: bad JSON and wrong shapes give the defaults and never throw', () => {
    const bad = ['{nope', '', 'null', '[]', '5', '"x"', '{"types":[],"rules":"x"}',
      '{"v":3,"rules":{"__proto__":{"warning":{"send":false}}}}', undefined];
    for (const raw of bad) expect(decodeGuardrailsV2(raw)).toEqual(emptyGuardrailsV2());
    expect({}.send).toBeUndefined();
    expect(Object.prototype.warning).toBeUndefined();
    expect(emptyGuardrailsV2()).not.toBe(emptyGuardrailsV2());
    expect(GUARDRAILS_V2_KEY).toBe('guardrails.v2');
  });
});

describe('SRS-20 AC-12 writers', () => {
  it('SRS-20 AC-12 FR-11.1: writers store deltas and drop a value set back to its default', () => {
    const e = emptyGuardrailsV2();
    const a = withLevelSwitch(e, 'B-1', 'warning', 'send', false);
    expect(a).toEqual({ v: 2, types: {}, rules: { 'B-1': { warning: { send: false } } } });
    expect(e).toEqual(emptyGuardrailsV2());
    expect(withLevelSwitch(a, 'B-1', 'warning', 'send', true)).toEqual(emptyGuardrailsV2());
    const t = withTypeOn(e, 'opinion', false);
    expect(t.types).toEqual({ opinion: { on: false } });
    expect(withTypeOn(t, 'opinion', true)).toEqual(emptyGuardrailsV2());
    const x = withLevelSwitch(withLevelSwitch(e, 'Q-1', 'hint', 'show', false), 'B-1', 'warning', 'send', false);
    const y = withLevelSwitch(withLevelSwitch(e, 'B-1', 'warning', 'send', false), 'Q-1', 'hint', 'show', false);
    expect(JSON.stringify(x)).toBe(JSON.stringify(y));
  });

  it('SRS-20 AC-12 FR-3.6, FR-4.4: writers refuse locked switches, unreported levels and unknown ids', () => {
    const e = emptyGuardrailsV2();
    expect(withLevelSwitch(e, 'J:overlap', 'issue', 'show', true)).toBe(e);
    expect(withLevelSwitch(e, 'B-7', 'warning', 'show', true)).toBe(e);
    expect(withLevelSwitch(e, 'B-1', 'hint', 'send', true)).toBe(e);
    expect(withLevelSwitch(e, 'nope', 'warning', 'send', false)).toBe(e);
    expect(withLevelSwitch(e, 'B-1', 'critical', 'send', false)).toBe(e);
    expect(withLevelSwitch(e, 'B-1', 'warning', 'colour', false)).toBe(e);
    expect(withLevelSwitch(e, 'B-1', 'warning', 'send', 'no')).toBe(e);
    expect(withTypeOn(e, 'nope', false)).toBe(e);
    expect(withTypeOn(e, 'lint', 'no')).toBe(e);
    expect(withLevelSwitch(e, 'B-7', 'warning', 'send', false).rules['B-7'].warning.send).toBe(false);
  });
});

describe('SRS-20 AC-12 FR-11.2 migration', () => {
  it('SRS-20 AC-12 FR-11.2: old defaults migrate to "Opinion off" and nothing else', () => {
    const m = mig({});
    expect(m.v2).toEqual({ v: 2, types: { opinion: { on: false } }, rules: {} });
    expect(m.decisionModel).toBe('luna');
    expect('showDecisionModelNote' in m).toBe(false);
  });

  it('SRS-20 AC-12 FR-11.2: everything off', () => {
    const m = mig({ suggest: false, showRow: false, judge: false });
    expect(typeOn(m.v2, 'lint')).toBe(false);
    expect(typeOn(m.v2, 'opinion')).toBe(false);
    for (const r of GUARDRAIL_RULES.filter((x) => x.type === 'lint')) for (const l of r.reports) for (const c of COLUMNS) {
      expect(sw(m, r.id, l, c), `${r.id} ${l} ${c}`).toBe(false);
    }
    expect(sw(m, 'J:overlap', 'issue', 'send')).toBe(true);
    expect(sw(m, 'J:structure', 'warning', 'send')).toBe(true);
  });

  it('SRS-20 AC-12 FR-11.2: hints on', () => {
    const on = mig({ includeHints: true });
    expect(sw(on, 'B-6', 'hint', 'send')).toBe(true);
    expect(sw(on, 'B-10T', 'hint', 'send')).toBe(false);
    expect(sw(on, 'B-7', 'hint', 'send')).toBe(true);
    expect(sw(on, 'B-7', 'hint', 'show')).toBe(false);
    const noShow = mig({ showHints: false });
    expect(sw(noShow, 'B-6', 'hint', 'show')).toBe(false);
    expect(sw(noShow, 'B-6', 'warning', 'show')).toBe(true);
    const noUnsure = mig({ judgeIncludeUnsure: false });
    expect(sw(noUnsure, 'J:overlap', 'hint', 'send')).toBe(false);
    expect(sw(noUnsure, 'J:overlap', 'issue', 'send')).toBe(true);
  });

  it('SRS-20 AC-12 FR-11.2: review on', () => {
    const m = mig({ reviewAfterTurn: true });
    expect(sw(m, 'B-1', 'warning', 'end')).toBe(true);
    expect(sw(m, 'B-6', 'hint', 'end')).toBe(false);
    expect(sw(mig({ reviewAfterTurn: true, includeHints: true }), 'B-6', 'hint', 'end')).toBe(true);
    expect(sw(mig({ reviewAfterTurn: true, judge: true }), 'J:structure', 'warning', 'end')).toBe(true);
  });

  it('SRS-20 AC-12 FR-11.2: old per-rule overrides', () => {
    const m = mig({ rules: { 'B-1': { show: false }, 'B-2': { suggest: false }, 'B-10T': { show: true, suggest: true }, 'X-9': { show: false } } });
    expect(sw(m, 'B-1', 'warning', 'show')).toBe(false);
    expect(sw(m, 'B-1', 'warning', 'send')).toBe(true);
    expect(sw(m, 'B-2', 'warning', 'send')).toBe(false);
    expect(sw(m, 'B-10T', 'hint', 'show')).toBe(true);
    expect(JSON.stringify(m.v2)).not.toContain('X-9');
  });

  it('SRS-20 AC-12 FR-11.2: judge on, with Jev, on each provider', () => {
    const p = { judge: true, judgeModel: 'jev' };
    const or = mig(p, 'openrouter');
    expect(or.decisionModel).toBe('jev');
    const oa = mig(p, 'openai');
    expect(oa.decisionModel).toBe('luna');
    const none = mig(p, '');
    expect(none.decisionModel).toBe('luna');
    for (const m of [or, oa, none]) {
      expect(typeOn(m.v2, 'opinion')).toBe(true);
      expect(m.v2).toEqual({ v: 2, types: {}, rules: {} });
    }
  });

  it('SRS-20 AC-12 FR-11.4: Jev stays only with OpenRouter, otherwise Luna', () => {
    for (const provider of ['openai', 'openrouter']) {
      const m = mig({ judge: true, judgeModel: 'luna' }, provider);
      expect(m.decisionModel).toBe('luna');
    }
    const none = mig({ judge: true, judgeModel: 'jev' }, '');
    expect(none.decisionModel).toBe('luna');
  });

  it('SRS-20 AC-12 FR-11.2 D-19: "Judge in the review" off turns End of turn off for opinions and confirmed Warnings only', () => {
    const base = { judge: true, reviewAfterTurn: true };
    const off = mig({ ...base, judgeInReview: false });
    for (const id of ['B-5', 'B-7', 'B-8', 'B-10']) expect(sw(off, id, 'warning', 'end')).toBe(false);
    for (const r of GUARDRAIL_RULES.filter((x) => x.type === 'opinion')) for (const l of r.reports) expect(sw(off, r.id, l, 'end')).toBe(false);
    expect(sw(off, 'B-1', 'warning', 'end')).toBe(true);
    expect(sw(off, 'B-7', 'warning', 'send')).toBe(true);
    const on = mig({ ...base, judgeInReview: true });
    for (const id of ['B-5', 'B-7', 'B-8', 'B-10']) expect(sw(on, id, 'warning', 'end')).toBe(true);
    expect(sw(on, 'J:overlap', 'issue', 'end')).toBe(true);
  });

  it('SRS-20 AC-12 FR-11.2: a corrupt old value migrates like the old defaults', () => {
    expect(migrateGuardrails(s.decodeGuardrails('{nope'), { primaryProvider: 'openai' })).toEqual(mig({}));
  });

  it('SRS-20 AC-12 FR-11.1: a migrated value survives encode and decode unchanged', () => {
    const samples = [mig({}), mig({ suggest: false, showRow: false }), mig({ includeHints: true, reviewAfterTurn: true, judge: true }),
      mig({ rules: { 'B-1': { show: false } }, showHints: false })];
    for (const m of samples) expect(decodeGuardrailsV2(JSON.stringify(m.v2))).toEqual(m.v2);
  });
});

describe('SRS-28 AC-8 saved settings and the two card guardrails', () => {
  const NEW = ['Q-11', 'Q-12']
  const reads = (v2, id) => COLUMNS.map((c) => levelSwitch(v2, id, 'warning', c))

  it('SRS-28 AC-8 FR-7.2: a stored guardrails.v2 from before SRS-28 gives the new rules their defaults', () => {
    const v = decodeGuardrailsV2(JSON.stringify({ v: 2, types: {}, rules: { 'B-1': { warning: { show: false } } } }))
    for (const id of NEW) {
      expect(reads(v, id)).toEqual([true, true, false])
      expect(v.rules[id]).toBeUndefined()
      expect(routeDraw(v, id, 'warning')).toBe(true)
      expect(routeDraw(withTypeOn(v, 'lint', false), id, 'warning')).toBe(false)
    }
  })

  it('SRS-28 AC-8 FR-7.2: pre-v2 settings follow the old global switches, like every warning rule', () => {
    const fresh = migrateGuardrails(s.decodeGuardrails(null), { primaryProvider: 'openai' })
    for (const id of NEW) {
      expect(fresh.v2.rules[id]).toBeUndefined()
      expect(reads(fresh.v2, id)).toEqual([true, true, false])
      expect(sw(mig({ suggest: false }), id, 'warning', 'send')).toBe(false)
      expect(mig({ rules: { 'B-1': { show: false } } }).v2.rules[id]).toBeUndefined()
    }
  })
})
