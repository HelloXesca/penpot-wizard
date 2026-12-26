// @covers SRS-24 AC-12, AC-17, AC-27
// SRS-24 FR-7.1, FR-7.4, FR-4.6, FR-9.7: what the follow-up found in the judgements block. Pure: RunResults are made
// by hand (judgeBlockFixtures.js), no store, no network.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { collectJudgements, formatJudgementsBlock, mergeProblems, JUDGE_DETAIL_LINE_MAX, JUDGE_TEXT_MAX_CHARS } from '../judgeBlock';
import { rng } from '@/plugin/__tests__/beautyFixtures';
import { noNetwork } from './judgeCascadeFixtures';
import { judged, breakerRow, pairRow, runOf, collectOpts, SCREEN } from './judgeBlockFixtures';

let fetchStub;
beforeEach(() => { fetchStub = noNetwork(vi); });
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

const block = (run, over = {}, channel = 'B') => {
  const { items } = collectJudgements(run, collectOpts({ channel, ...over }));
  return { items, ...formatJudgementsBlock(items, { run, screenName: SCREEN.name, channel }) };
};
const linesOf = (b) => b.split('\n').filter((l) => l.startsWith('- ['));
const jsonOf = (line) => JSON.parse(line.slice(line.indexOf('{"ids"')));
const firstLine = (out) => linesOf(out.block)[0];
const PLACE = { id: 'p1', name: 'Pro', path: ['Plans', 'Pro'] };
const detail = (over = {}) => ({ cause: null, place: null, whole: false, impact: null, sharper: false, ...over });
const look = (id, over = {}) => ({
  id, type: 'noul', judge0: 'flags', judge: 'flags', answered: true, outcome: 'perceptual', answer: { type: 'noul', p: 0.9 }, ...over,
});

describe('SRS-24 AC-17 FR-7.1 the line of a judgement with what the follow-up found', () => {
  const run = (d) => runOf({ pairs: [{ ...pairRow('structure', 0.1, 0.9), ...(d ? { detail: d } : {}) }] });

  it('SRS-24 AC-17 FR-7.1: path, cause, impact, advice, and the place first in the ids', () => {
    const out = block(run(detail({ cause: 'no_groups', place: PLACE, impact: 'high' })));
    const line = firstLine(out);
    expect(line).toContain('Home \u203a Plans \u203a Pro: ');
    expect(line).toContain(' Cause: it is not clear what belongs together.');
    expect(line).toContain(' Impact: High, one of the first things you see.');
    expect(line).toContain(' Try: Group related parts and separate the groups. {"ids"');
    expect(jsonOf(line)).toMatchObject({ ids: ['p1', 'screen'], place: 'p1' });
    expect(out.given[0].ids).toEqual(['p1', 'screen']);
  });

  it('SRS-24 AC-17: without a detail the block is the block of a run without the field; the key is the same', () => {
    const plain = block(run(null));
    const same = block(run(detail()));
    expect(same.block).toBe(plain.block);
    expect(block(run(detail({ cause: 'no_groups' }))).given.map((i) => i.key)).toEqual(plain.given.map((i) => i.key));
  });

  it('SRS-24 AC-17: a layer name is cleaned in the path', () => {
    const line = firstLine(block(run(detail({ place: { id: 'p1', name: 'x', path: ['<a "b"\nc>'] } }))));
    expect(line.slice(0, line.indexOf('{"ids"'))).not.toMatch(/[<>]/);
  });

  it('SRS-24 AC-17 FR-7.4: a long line loses the advice first, then the long impact; the ids stay whole', () => {
    const at = (n) => firstLine(block(run(detail({ cause: 'no_groups', impact: 'high', place: { id: 'p1', name: 'n', path: Array.from({ length: Math.ceil(n / 20) }, (_, i) => 'x'.repeat(Math.min(20, n - 20 * i))) } }))));
    expect(at(10)).toContain(' Try: ');
    const forms = [];
    for (let n = 10; n < 400; n += 1) {
      const line = at(n);
      expect(jsonOf(line).ids).toEqual(line.includes('"place"') ? ['p1', 'screen'] : ['screen']);
      expect(line.length).toBeLessThanOrEqual(JUDGE_DETAIL_LINE_MAX);
      forms.push(`${line.includes(' Try: ')}|${line.includes(' Impact: High, one')}|${line.includes(' Impact: High.')}`);
    }
    expect([...new Set(forms)]).toEqual(['true|true|false', 'false|true|false', 'false|false|true', 'false|false|false']);
  });

  it('SRS-24 NFR-1: the requests of J-5 are counted in the header only', () => {
    const b = block({ ...run(detail({ cause: 'no_groups' })), requests: 6, followSent: 2 });
    expect(b.block).toContain('requests="6"');
  });

  it('SRS-24 NFR-1: with a full block the requests of J-5 push no line out', () => {
    // at this size a header one character longer would push a line out
    const two = Array.from({ length: 2 }, (_, i) => judged({ over: { key: `kh${i}`, message: `${'m'.repeat(i === 0 ? 91 : 140)}.` } }));
    const tight = { ...runOf({ entries: two, pairs: ['structure', 'engagement', 'colour', 'proximity', 'similarity', 'figure_ground', 'pragnanz', 'focal_point'].map((id) => pairRow(id, 0.1, 0.9)) }), requests: 8 };
    expect(block({ ...tight, requests: 10 }).given.length).toBeLessThan(block(tight).given.length); // the size is the one meant
    expect(block({ ...tight, requests: 10, followSent: 2 }).given.map((i) => i.key)).toEqual(block(tight).given.map((i) => i.key));
    for (let pad = 0; pad < 120; pad += 1) {
      const entries = Array.from({ length: 9 }, (_, i) => judged({ over: { key: `kh${i}`, message: `${'m'.repeat(150 + (i === 0 ? pad : 140))}.` } }));
      const plain = { ...runOf({ entries, pairs: [pairRow('structure', 0.1, 0.9), pairRow('colour', 0.1, 0.9)] }), requests: 8 };
      const a = block(plain);
      const b = block({ ...plain, requests: 10, followSent: 2 });
      expect(b.given.length, `pad ${pad}`).toBe(a.given.length);
      expect(b.more, `pad ${pad}`).toBe(a.more);
    }
  });
});

describe('SRS-24 AC-17 FR-7.4 the size of a block with details', () => {
  it('SRS-24 AC-17 FR-7.4: a block full of details stays within 4,000 characters and loses no line', () => {
    const IDS = ['structure', 'engagement', 'colour', 'proximity', 'similarity', 'figure_ground', 'pragnanz', 'focal_point'];
    const place = (id) => ({ id: `p${id}`, name: 'n', path: ['Section of the plans', 'Professional plan ca', 'Row of the features'] });
    const looks = ['uneven', 'placeholder', 'cut_off', 'stray', 'distorted', 'main_action'];
    const plain = runOf({
      pairs: IDS.map((id) => pairRow(id, 0.1, 0.9)),
      findingQuestions: looks.map((id) => ({ ...look(id), ...(id === 'main_action' ? { option: 'hard_to_find' } : {}) })),
    });
    const add = (row) => ({ ...row, detail: detail({ impact: 'high', place: place(row.id), ...(row.id === 'structure' ? { cause: 'no_groups' } : {}) }) });
    const full = { ...plain, pairs: plain.pairs.map(add), findingQuestions: plain.findingQuestions.map(add) };
    const a = block(plain);
    const b = block(full);
    expect(b.block.length).toBeLessThanOrEqual(JUDGE_TEXT_MAX_CHARS);
    expect(b.given).toHaveLength(a.given.length);
    expect(b.more).toBe(a.more);
    // one of them alone has room for its details
    expect(block(runOf({ pairs: [full.pairs[0]] })).block).toContain('Impact: High, one');
  });
});

describe('SRS-24 AC-12 FR-4.6 the details never change what is given', () => {
  const IDS = ['structure', 'engagement', 'colour', 'proximity', 'similarity', 'figure_ground', 'pragnanz', 'focal_point'];

  it('SRS-24 AC-12 AC-17 NFR-1: 600 seeded runs: the same keys, levels, more and older lines; High first in its group only', () => {
    let detailed = 0;
    let dropped = 0;
    let moved = 0;
    for (const channel of ['A', 'B']) {
      for (let seed = 1; seed <= 300; seed += 1) {
        const rnd = rng(seed);
        const one = (l) => l[Math.floor(rnd() * l.length)];
        const entries = Array.from({ length: Math.floor(rnd() * 8) }, (_, i) => judged({ over: { key: `kf${seed}x${i}`, message: `${'m'.repeat(20 + Math.floor(rnd() * 200))}.` } }));
        const pairs = IDS.filter(() => rnd() < 0.5).map((id) => pairRow(id, 0.1, 0.9));
        const breakers = rnd() < 0.3 ? [breakerRow('overlap', 0.93)] : [];
        const plain = runOf({ entries, pairs, breakers });
        const add = (row) => ({ ...row, detail: detail({ impact: one([null, 'high', 'medium', 'low']), cause: one([null, 'no_groups']), place: one([null, { id: `p${row.id}`, name: 'n', path: ['n'.repeat(Math.floor(rnd() * 120))] }]) }) });
        const run = { ...plain, pairs: pairs.map(add), breakers: breakers.map(add) };
        const a = block(plain, {}, channel);
        const b = block(run, {}, channel);
        const where = `${channel} ${seed}`;
        const list = (x) => (x.given ?? []).map((i) => `${i.outcome}|${i.level}|${i.key}`).sort();
        expect(list(b), where).toEqual(list(a));
        expect((b.absorbed ?? []).map((i) => i.key), where).toEqual((a.absorbed ?? []).map((i) => i.key));
        expect(b.more, where).toBe(a.more);
        if (!a.block) continue;
        expect(b.block.length, where).toBeLessThanOrEqual(JUDGE_TEXT_MAX_CHARS);
        const groups = (x) => x.given.map((i) => `${i.outcome}|${i.level}`);
        expect(groups(b), where).toEqual(groups(a));
        const high = (i) => i.own && i.detail?.impact === 'high';
        for (const g of new Set(groups(b))) {
          const flags = b.given.filter((i) => `${i.outcome}|${i.level}` === g).map(high);
          expect([...flags].sort((x, y) => y - x), where).toEqual(flags);
        }
        if (b.block.includes(' Cause: ')) detailed += 1;
        else if (b.given.some((i) => i.detail?.cause)) dropped += 1;
        if (a.given.map((i) => i.key).join() !== b.given.map((i) => i.key).join()) moved += 1;
      }
    }
    expect(detailed).toBeGreaterThan(50);
    expect(moved).toBeGreaterThan(10);
    expect(dropped).toBeGreaterThan(0);
  });
});

describe('SRS-24 AC-27 FR-9.7 one fault is told once, in the cases that need a place or a cause', () => {
  const uneven = (d) => look('uneven', d ? { detail: detail(d) } : {});
  const stray = (d) => look('stray', d ? { detail: detail(d) } : {});
  const given = (over) => block(runOf(over)).given.map((i) => i.question).sort();

  it('SRS-24 AC-27: stray and placeholder go into uneven only at the same known place', () => {
    for (const id of ['stray', 'placeholder']) {
      const other = (d) => look(id, d ? { detail: detail(d) } : {});
      const same = block(runOf({ findingQuestions: [uneven({ place: PLACE }), other({ place: PLACE })] }));
      expect(same.given.map((i) => i.question)).toEqual(['uneven']);
      expect(same.block).toContain('; also ');
      expect(given({ findingQuestions: [uneven({ place: PLACE }), other({ place: { ...PLACE, id: 'p2' } })] })).toEqual([id, 'uneven']);
      expect(given({ findingQuestions: [uneven({ place: PLACE }), other(null)] })).toEqual([id, 'uneven']);
      expect(given({ findingQuestions: [uneven({ whole: true }), other({ whole: true })] })).toEqual([id, 'uneven']);
    }
  });

  it('SRS-24 AC-27: pragnanz goes into stray only when its cause is stray parts', () => {
    const pragnanz = (cause) => ({ ...pairRow('pragnanz', 0.1, 0.9), detail: detail({ cause }) });
    expect(given({ findingQuestions: [stray()], pairs: [pragnanz('stray_parts')] })).toEqual(['stray']);
    expect(given({ findingQuestions: [stray()], pairs: [pragnanz('no_order')] })).toEqual(['pragnanz', 'stray']);
    expect(given({ findingQuestions: [stray()], pairs: [pragnanz(null)] })).toEqual(['pragnanz', 'stray']);
    expect(given({ findingQuestions: [stray()], pairs: [pragnanz('stray_parts')], breakers: [breakerRow('overlap', 0.93)] })).toEqual(['overlap']);
  });

  it('SRS-24 AC-27: main_action adds its words to focal_point only while its cause is unclear', () => {
    const action = look('main_action', { type: 'choice', option: 'hard_to_find' });
    const focal = (d) => ({ ...pairRow('focal_point', 0.1, 0.9), ...(d ? { detail: detail(d) } : {}) });
    expect(block(runOf({ pairs: [focal()], findingQuestions: [action] })).block).toContain('; also ');
    const known = block(runOf({ pairs: [focal({ cause: 'texts' })], findingQuestions: [action] }));
    expect(known.block).not.toContain('; also ');
    expect(known.block).toContain('Cause: several texts are equally strong');
    expect(known.given.map((i) => i.question)).toEqual(['focal_point']);
  });

  it('SRS-24 FR-9.7: a host that is itself merged hands on; an unsure host takes nothing', () => {
    const items = (list) => list.map(([q, outcome, d]) => ({ q, outcome, detail: d }));
    const run = (list) => mergeProblems(items(list), (i) => i.q, (i) => i.outcome === 'perceptual')
      .merged.map((m) => `${m.dropped.q}>${m.host.q}`);
    expect(run([['pragnanz', 'perceptual', { cause: 'stray_parts' }], ['stray', 'perceptual'], ['overlap', 'perceptual']]))
      .toEqual(['stray>overlap', 'pragnanz>overlap']);
    expect(run([['pragnanz', 'perceptual', { cause: 'stray_parts' }], ['stray', 'unsureItem']])).toEqual([]);
  });
});
