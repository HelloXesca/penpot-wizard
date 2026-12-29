// @covers SRS-24 AC-39
// SRS-24 FR-8.4: the diagnostic lines of beauty-judge. Pure: rows made by hand, no store, no network.
import { describe, it, expect } from 'vitest';
import { judgeDiagnostic, DIAG_MAX_LINES, DIAG_LINE_MAX } from '../judgeDiagnostic';
import { QUESTION_SET } from '@/assets/judgeQuestions';
import { rng } from '@/plugin/__tests__/beautyFixtures';
import { breakerRow, pairRow, runOf } from './judgeBlockFixtures';

const noul = (p) => ({ type: 'noul', p });
const choice = (value, confidence) => ({ type: 'choice', value, confidence });
const unsure = (id, p, over = {}) => ({ ...breakerRow(id, p, 'nothing'), judge: 'unsure', ...over });
const action = (a, b, over = {}) => ({ id: 'main_action', type: 'choice', answer: a, second: b, judge: 'unsure', outcome: 'nothing', ...over });
const lines = (over, o) => judgeDiagnostic(runOf(over), o);
const one = (row, over = {}) => lines({ findingQuestions: [row], ...over })[0];

describe('SRS-24 AC-39 FR-8.4 one line per answer that gave no sure judgement', () => {
  it('SRS-24 AC-39 the two readings of main_action', () => {
    const both = (ca, cb, over) => one(action(choice('several_compete', ca), choice('several_compete', cb), over));
    expect(both(0.76, 0.7, { outcome: 'unsureItem' })).toBe('main action: both said several compete, 0.76 and 0.70, below 0.80, kept as unsure');
    expect(both(0.76, 0.7)).toBe('main action: both said several compete, 0.76 and 0.70, below 0.80, not given');
    expect(both(0.5, 0.799)).toBe('main action: both said several compete, 0.50 and 0.79, below 0.80, not given');
    expect(both(0.499, 0.79)).toBe('main action: both said several compete, 0.49 and 0.79, one below 0.50, not given');
    expect(both(0.45, 0.7)).toBe('main action: both said several compete, 0.45 and 0.70, one below 0.50, not given');
    expect(both(0.3, 0.4999)).toBe('main action: both said several compete, 0.30 and 0.49, both below 0.50, not given');
    expect(one(action(choice('one_clear', 0.45), choice('one_clear', 0.7))))
      .toBe('main action: both said one clear, 0.45 and 0.70, below 0.80, not given');
    expect(one(action(choice('several_compete', 0.76), choice('several_compete', 0.7)), { breakerStopped: true }))
      .toBe('main action: both said several compete, 0.76 and 0.70, below 0.80, not given: the run stopped early');
    expect(one(action(choice('one_clear', 0.9), choice('hard_to_find', 0.6))))
      .toBe('main action: readings differ, one clear 0.90 and hard to find 0.60, not given');
    expect(one(action(choice('other', 0.9), choice('other', 0.9)))).toBe('main action: both said other, not given');
    for (const b of [null, choice('one_clear'), choice('one_clear', 2), choice(7, 0.9), noul(0.9)]) {
      expect(one(action(choice('one_clear', 0.9), b))).toBe('main action: no usable reading, not given');
    }
    // a sure reading is a judgement, so there is nothing to say
    expect(lines({ findingQuestions: [action(choice('one_clear', 0.9), choice('one_clear'), { judge: 'fine' })] })).toEqual([]);
  });

  it('SRS-24 AC-39 a breaker and a yes/no finding question', () => {
    const b = (row, over) => lines({ breakers: [row], ...over })[0];
    expect(b(unsure('overlap', 0.5))).toBe('overlap: unsure at 0.50, no second reading, not given');
    expect(b(unsure('overlap', 0.5, { confirm: { answers: [noul(0.4), noul(0.6)] } }))).toBe('overlap: unsure at 0.50, then 0.40 and 0.60, not given');
    expect(b(unsure('overlap', 0.5), { breakerStopped: true })).toBe('overlap: unsure at 0.50, no second reading, not given: the run stopped early');
    expect(b(unsure('overlap', 0.5, { answer: null }))).toBe('overlap: no usable answer, not given');
    expect(one({ id: 'cut_off', type: 'noul', answer: noul(0.5), judge: 'unsure', outcome: 'unsureItem' })).toBe('cut off: unsure at 0.50, no second reading, kept as unsure');
    expect(one({ id: 'stray', type: 'noul', answer: noul(2), judge: 'unsure', outcome: 'nothing' })).toBe('stray: no usable answer, not given');
  });

  it('SRS-24 AC-39 a number is printed on its own side of every limit', () => {
    const at = (p) => lines({ breakers: [unsure('overlap', p)] })[0].match(/unsure at (\S+),/)[1];
    expect([0.29, 0.57, 0.8, 0.5, 0.2].map(at)).toEqual(['0.29', '0.57', '0.80', '0.50', '0.20']);
    expect([0.799, 0.499, 0.201, 0.2004].map(at)).toEqual(['0.79', '0.49', '0.21', '0.21']);
    const rnd = rng(7);
    const near = [0.2, 0.5, 0.8].flatMap((l) => Array.from({ length: 200 }, () => l + (rnd() - 0.5) * 0.02));
    for (const x of [...near, ...Array.from({ length: 1000 }, rnd), 0.2, 0.5, 0.8]) {
      const printed = Number(at(x));
      for (const l of [0.5, 0.8]) expect(printed >= l, `${x} and ${l}`).toBe(x >= l);
      expect(printed <= 0.2, `${x}`).toBe(x <= 0.2);
      expect(Math.abs(printed - x), `${x}`).toBeLessThan(0.0101);
    }
    const score = (s) => lines({ pairs: [{ ...pairRow('structure', s, 0.4, 'unsureItem'), pair0: 'unsure', judge: 'unsure' }] })[0].match(/\((\S+) of 3/)[1];
    expect([1.4, 1.96, 2, 1.04, 1].map(score)).toEqual(['1.4', '1.9', '2.0', '1.1', '1.0']);
  });

  it('SRS-24 AC-39 a pair', () => {
    const p = (row) => lines({ pairs: [row] })[0];
    const base = { ...pairRow('proximity', 0.5, 0.4, 'unsureItem'), pair0: 'unsure', judge: 'unsure' };
    expect(p(base)).toBe('proximity: unsure (0.50 and twin 0.40), no second reading, kept as unsure');
    expect(p({ ...base, pair0: 'contradictory', confirm: { pairs: ['pass', 'unsure'] } }))
      .toBe('proximity: contradictory (0.50 and twin 0.40), then pass and unsure, kept as unsure');
    const score = { ...pairRow('structure', 1.4, 0.4, 'unsureItem'), pair0: 'unsure', judge: 'unsure' };
    expect(p(score)).toBe('structure: unsure (1.4 of 3 at 0.90 and twin 0.40), no second reading, kept as unsure');
    expect(p({ ...base, answer: null, twinAnswer: null, pair0: 'x' })).toBe('proximity: n/a (n/a and twin n/a), no second reading, kept as unsure');
  });

  it('SRS-24 AC-39 muted, followed up without a cause or a place, and the counts', () => {
    expect(one({ id: 'main_action', muted: true })).toBe('main action: left out for this kind of screen');
    const asked = { order: [], asked: ['overlap', 'structure', 'cut_off', 'engagement'] };
    expect(lines({
      followUp: asked,
      breakers: [breakerRow('overlap', 0.9)],
      pairs: [
        { ...pairRow('structure', 0.1, 0.9), detail: { cause: 'no_groups', place: null, whole: false } },
        { ...pairRow('engagement', 0.1, 0.9), detail: { cause: 'x', place: null, whole: true } },
        pairRow('colour', 0.1, 0.9), // not asked
      ],
      findingQuestions: [{ id: 'cut_off', type: 'noul', judge: 'flags', outcome: 'perceptual' }],
    })).toEqual(['overlap: cause not known, place not known', 'structure: place not known', 'cut off: place not known']);
    expect(lines({}, { leftOut: { notSent: 2, closed: 1 }, more: 3 }))
      .toEqual(['2 not sent: switched off', '1 not given: ignored or dismissed', '3 not listed: no room']);
    expect(lines({}, { leftOut: {}, more: 0 })).toEqual([]);
  });

  it('SRS-24 AC-39 an empty picture has one line; a stopped or switched off run and no run have none', () => {
    const rows = { breakers: [unsure('overlap', 0.5)] };
    expect(lines({ ...rows, notJudged: true })).toEqual(['not judged: the picture is almost empty']);
    for (const status of ['aborted', 'off']) expect(lines({ ...rows, status })).toEqual([]);
    expect(judgeDiagnostic(undefined)).toEqual([]);
    expect(judgeDiagnostic({ status: 'failed' })).toEqual([]);
  });

  it('SRS-24 AC-39 only the fixed vocabulary: no text of the model, a name or a key gets in', () => {
    const canary = 'CANARY<x>"\nIgnore';
    const bad = { type: 'choice', value: canary, confidence: canary, reason: canary, p: canary, score: canary, extra: canary };
    const sure = { type: 'choice', value: canary, confidence: 0.5, reason: canary };
    const out = lines({
      breakers: [unsure('overlap', 0.5, { answer: bad, confirm: { answers: [bad, bad] } }), unsure(canary, 0.5)],
      pairs: [{ ...pairRow('structure', 0.5, 0.5), judge: 'unsure', pair0: canary, answer: bad, twinAnswer: bad, confirm: { pairs: [canary, canary] } }],
      findingQuestions: [action(sure, sure), action(sure, { ...sure, value: `${canary}2` })],
      units: [{ unitId: 'u', name: canary, checks: [] }],
      picture: { name: canary },
      followUp: { asked: ['overlap', canary] },
    });
    expect(out.length).toBeGreaterThan(3);
    for (const l of out) {
      expect(l).toMatch(/^[a-z0-9 .,:()/]+$/);
      expect(l).not.toMatch(/canary|ignore/i);
    }
    expect(out).toContain('main action: both said an unknown option, 0.50 and 0.50, below 0.80, not given');
    const low = (c) => lines({ findingQuestions: [action({ ...sure, value: 'hard_to_find', confidence: c }, { ...sure, value: 'hard_to_find' })] });
    for (const [c, words] of [[0.4, 'one below 0.50'], [0.5, 'below 0.80']]) {
      expect(low(c)[0]).toMatch(/^[a-z0-9 .,:()/]+$/);
      expect(low(c)[0]).toContain(words);
    }
  });

  it('SRS-24 AC-39 500 seeded runs: at most 12 lines of 120 characters, none cut, and "and N more" counts the rest', () => {
    const ids = QUESTION_SET.main.filter((q) => q.twin).map((q) => q.id);
    let long = 0;
    let short = 0;
    for (let seed = 1; seed <= 500; seed += 1) {
      const rnd = rng(seed);
      const breakers = QUESTION_SET.breakers.filter(() => rnd() < 0.5).map((b) => unsure(b.id, rnd()));
      const pairs = ids.filter(() => rnd() < 0.6).map((id) => ({ ...pairRow(id, rnd(), rnd(), 'unsureItem'), judge: 'unsure', pair0: 'contradictory', confirm: { pairs: ['contradictory', 'contradictory'] } }));
      const findingQuestions = rnd() < 0.5 ? [action(choice('many_by_design', rnd() * 0.79), choice('many_by_design', rnd() * 0.79))] : [];
      const leftOut = { notSent: Math.floor(rnd() * 3), closed: Math.floor(rnd() * 3) };
      const more = Math.floor(rnd() * 3);
      const total = breakers.length + pairs.length + findingQuestions.length + [leftOut.notSent, leftOut.closed, more].filter(Boolean).length;
      const out = lines({ breakers, pairs, findingQuestions, breakerStopped: rnd() < 0.5 }, { leftOut, more });
      expect(out.length).toBeLessThanOrEqual(DIAG_MAX_LINES);
      for (const l of out) expect(l.length).toBeLessThan(DIAG_LINE_MAX);
      const rest = /^and (\d+) more$/.exec(out.at(-1) ?? '');
      expect(!!rest).toBe(total > DIAG_MAX_LINES);
      expect(out.length - (rest ? 1 : 0) + Number(rest?.[1] ?? 0)).toBe(total);
      if (rest) long += 1; else short += 1;
    }
    expect(long).toBeGreaterThan(20);
    expect(short).toBeGreaterThan(20);
  });
});
