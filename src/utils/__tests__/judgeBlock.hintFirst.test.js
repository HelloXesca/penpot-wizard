// @covers SRS-24 AC-53
// SRS-24 D-22, FR-7.4, NFR-1: the Hint of `main_action` comes first among the Unsure lines of the agent's text, and only
// Unsure lines give way to it. `hintFirst: false` gives the text without the rule. Pure: hand-made RunResults.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  collectJudgements, formatJudgementsBlock, impactSection, opinionIgnoreKey, JUDGE_DETAIL_LINE_MAX, JUDGE_TEXT_MAX_CHARS, UNSURE_MAX,
} from '../judgeBlock';
import { judgeDiagnostic } from '../judgeDiagnostic';
import { withLevelSwitch, emptyGuardrailsV2 } from '../guardrailSettings';
import { rng } from '@/plugin/__tests__/beautyFixtures';
import { noNetwork } from './judgeCascadeFixtures';
import { judged, breakerRow, pairRow, runOf, collectOpts, SCREEN, V2 } from './judgeBlockFixtures';

let fetchStub;
beforeEach(() => { fetchStub = noNetwork(vi); });
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

const BREAKER_IDS = ['overlap', 'unreadable', 'clash', 'broken'];
const PAIR_IDS = ['structure', 'engagement', 'colour', 'craft', 'proximity', 'similarity', 'figure_ground', 'pragnanz', 'focal_point'];
const LOOK_IDS = ['uneven', 'placeholder', 'cut_off', 'stray', 'stretched'];
/** Every Opinion rule may be sent as a Hint, on request and at the end of a turn. */
const HINTS_ON = [...BREAKER_IDS, ...PAIR_IDS, ...LOOK_IDS, 'main_action']
  .reduce((v, id) => ['send', 'end'].reduce((x, c) => withLevelSwitch(x, `J:${id}`, 'hint', c, true), v), V2);

const weak = (option = 'several_compete') => ({
  id: 'main_action', type: 'choice', option, weak: true, confirm: null, judge: 'unsure', answered: true, outcome: 'unsureItem',
  answer: { type: 'choice', value: option, confidence: 0.59 }, second: { type: 'choice', value: option, confidence: 0.72 },
});
/** A Warning of `main_action`: the rule must leave it where it is. */
const sure = { id: 'main_action', type: 'choice', option: 'several_compete', judge: 'flags', answered: true, outcome: 'perceptual' };
const look = (id, over = {}) => ({
  id, type: 'noul', judge0: 'flags', judge: 'flags', answered: true, outcome: 'perceptual', answer: { type: 'noul', p: 0.9 }, ...over,
});
const unsureLook = (id, over = {}) => look(id, { outcome: 'unsureItem', judge: 'unsure', answer: { type: 'noul', p: 0.5 }, ...over });
const unsurePair = (id) => pairRow(id, 0.5, 0.5, 'unsureItem');
const detail = (over = {}) => ({ cause: null, place: null, whole: false, impact: null, sharper: false, ...over });

const linesOf = (block) => block.split('\n').filter((l) => l.startsWith('- ['));
const isUnsure = (l) => /^- \[[^\]]+\] Unsure /.test(l);
const keyOf = (l) => l.slice(3, l.indexOf(']'));
const keys = (items) => items.map((i) => i.key);
const notMore = (block) => block.split('\n').filter((l) => !/^and \d+ more not listed\.$/.test(l));
const hintOf = (items) => items.find((i) => i.question === 'main_action' && i.outcome === 'unsureItem');
const sectionFor = (run) => (listed, room) => impactSection(run, { v2: V2, listed, room });

/** The text with the rule (`a`) and without it (`b`). */
function both(run, channel, over = {}) {
  const { items } = collectJudgements(run, collectOpts({ channel, v2: emptyGuardrailsV2(), ...over }));
  const o = { run, screenName: SCREEN.name, channel, section: channel === 'A' ? sectionFor(run) : null };
  return { items, o, a: formatJudgementsBlock(items, o), b: formatJudgementsBlock(items, { ...o, hintFirst: false }) };
}

/**
 * Asserts AC-53 on one list and says which form it is: 'none' (no Hint), 'out' (the Hint stays out), 'moved' (it had a
 * line), 'added' (it got a line and none gave way) or 'gave k'.
 */
function check({ items, a, b }, where) {
  const hint = hintOf(items);
  if (!hint || !a.given.some((i) => i.key === hint.key)) {
    expect(a, where).toEqual(b);
    return hint ? 'out' : 'none';
  }
  const before = keys(b.given);
  const after = keys(a.given);
  const out = before.filter((k) => !after.includes(k));
  expect(after.filter((k) => !before.includes(k) && k !== hint.key), where).toEqual([]);
  // only Unsure lines gave way, and they are the last ones of before
  const unsureBefore = linesOf(b.block).filter(isUnsure).map(keyOf);
  expect(out, where).toEqual(unsureBefore.slice(unsureBefore.length - out.length));
  // every other line, the opening, the information lines and the closing are the same strings
  const rest = (block, drop) => notMore(block).filter((l) => !drop.some((k) => l.startsWith(`- [${k}]`)));
  expect(rest(a.block, [hint.key]), where).toEqual(rest(b.block, [...out, hint.key]));
  const unsureAfter = linesOf(a.block).filter(isUnsure);
  expect(keyOf(unsureAfter[0]), where).toBe(hint.key);
  expect(unsureAfter.length, where).toBeLessThanOrEqual(UNSURE_MAX);
  expect(a.section, where).toEqual(b.section);
  expect(a.info, where).toEqual(b.info);
  expect(keys(a.absorbed), where).toEqual(keys(b.absorbed));
  expect(a.olderMore, where).toBe(b.olderMore);
  // "and N more": what has no line and is not told by another
  const listed = new Set([...after, ...keys(a.absorbed)]);
  const folds = (list) => list.reduce((n, i) => n + i.folded.length, 0);
  const lost = items.filter((i) => !listed.has(i.key));
  expect(a.more, where).toBe(lost.length + folds(lost));
  if (a.more) expect(a.block, where).toContain(`\nand ${a.more} more not listed.\n`);
  const limit = JUDGE_TEXT_MAX_CHARS - (a.section?.text ? a.section.text.length + 1 : 0);
  expect(a.block.length, where).toBeLessThanOrEqual(limit);
  for (const line of linesOf(a.block)) expect(line.length, where).toBeLessThanOrEqual(JUDGE_DETAIL_LINE_MAX);
  for (const item of a.given) {
    const line = linesOf(a.block).find((l) => keyOf(l) === item.key);
    for (const id of item.ids) expect(line, where).toContain(JSON.stringify(id));
  }
  if (before.includes(hint.key)) return 'moved';
  return out.length ? `gave ${out.length}` : 'added';
}

describe('SRS-24 AC-53 D-22 FR-7.4 the Hint of main_action comes first among the Unsure lines', () => {
  it('SRS-24 AC-53 D-22: screen B: 7 unsure opinions and the Hint of main_action, "5 not listed: no room"', () => {
    const run = runOf({ pairs: PAIR_IDS.slice(0, 7).map(unsurePair), findingQuestions: [weak()] });
    const r = both(run, 'A');
    const { items, a, b } = r;
    const hint = hintOf(items);
    expect(b.block).not.toContain('two readings agree');
    expect(b.more).toBe(5);
    const diagnostic = judgeDiagnostic(run, { more: b.more });
    expect(diagnostic).toContain('main action: both said several compete, 0.59 and 0.72, below 0.80, kept as unsure');
    expect(diagnostic).toContain('5 not listed: no room');
    const pairs = items.filter((i) => i.kind === 'pair');
    expect(keys(b.given)).toEqual(keys(pairs.slice(0, 3)));
    expect(keys(a.given)).toEqual([hint.key, ...keys(pairs.slice(0, 2))]);
    expect(linesOf(a.block).map(keyOf)).toEqual(keys(a.given));
    expect(a.more).toBe(5);
    expect(check(r)).toBe('gave 1');
  });

  it('SRS-24 AC-53: without a Hint of main_action the text is the same', () => {
    const pairs = PAIR_IDS.slice(0, 5).map(unsurePair);
    const run = runOf({ pairs, findingQuestions: [weak()] });
    const key = hintOf(collectJudgements(run, collectOpts({ channel: 'A', v2: emptyGuardrailsV2() })).items).key;
    const cases = [
      ['not asked', runOf({ pairs }), {}],
      ['a Warning', runOf({ pairs, findingQuestions: [sure] }), {}],
      ['a Warning with a Probably intended line after it', runOf({ entries: [judged({ outcome: 'probablyIntended' })], pairs, findingQuestions: [sure] }), {}],
      ['a Warning told by focal_point', runOf({ pairs: [...pairs, pairRow('focal_point', 0.1, 0.9)], findingQuestions: [sure] }), {}],
      ['dismissed', run, { dismissed: { [key]: {} } }],
      ['ignored', run, { ignored: { [opinionIgnoreKey(SCREEN.id, 'main_action')]: true } }],
      // on request a rule with any switch on is still given, so a Hint can only be switched off for the end of a turn
      ['switched off', run, { v2: withLevelSwitch(HINTS_ON, 'J:main_action', 'hint', 'end', false) }, 'B'],
    ];
    for (const [name, r, over, channel = 'A'] of cases) {
      const { items, a, b } = both(r, channel, over);
      expect(hintOf(items), name).toBeUndefined();
      expect(b.block, name).toContain('Unsure');
      expect(a.block, name).toBe(b.block);
      expect(a, name).toEqual(b);
    }
  });

  it('SRS-24 AC-53: a Hint that already has a line only moves up', () => {
    const run = runOf({ breakers: [breakerRow('overlap', 0.93)], pairs: [unsurePair('structure')], findingQuestions: [weak()] });
    const r = both(run, 'A');
    expect(check(r)).toBe('moved');
    const [first, pair, hint] = linesOf(r.b.block);
    expect(linesOf(r.a.block)).toEqual([first, hint, pair]);
    expect(r.a.block.length).toBe(r.b.block.length);
    expect(r.a.more).toBe(r.b.more);
  });

  /** A block with no older line, so the judge's name in the opening line can fill it to any length. */
  const padded = (pad, findingQuestions) => runOf({ judge: 'j'.repeat(pad), findingQuestions });

  it('SRS-24 AC-53: with no Unsure line to give way and no room the text is the same', () => {
    const questions = [look('placeholder'), look('stretched'), weak()];
    let found = 0;
    for (let pad = 3000; pad < 4000; pad += 1) {
      const r = both(padded(pad, questions), 'B', { v2: HINTS_ON });
      if (check(r, `pad ${pad}`) !== 'out' || linesOf(r.b.block).length !== 2) continue;
      found += 1;
      expect(r.a.block).toBe(r.b.block);
      expect(r.b.more).toBe(1);
    }
    expect(found).toBeGreaterThan(0);
  });

  it('SRS-24 AC-53: with no Unsure line listed, the Hint gets a line when a longer one stopped the list', () => {
    const long = unsureLook('cut_off', { confirm: { answers: [{ type: 'noul', p: 0.5 }, { type: 'noul', p: 0.5 }] } });
    const questions = [look('placeholder'), long, weak('hard_to_find')];
    const forms = new Set();
    for (let pad = 3000; pad < 4000; pad += 1) forms.add(check(both(padded(pad, questions), 'B', { v2: HINTS_ON }), `pad ${pad}`));
    expect(forms).toContain('added');
  });

  it('SRS-24 AC-53: only the last Unsure lines give way; a Breaker, Confirmed or Looks wrong line never does', () => {
    const run = runOf({
      entries: [judged()], breakers: [breakerRow('overlap', 0.93)],
      pairs: [pairRow('structure', 0.1, 0.9), unsurePair('proximity')],
      findingQuestions: [look('placeholder'), unsureLook('stray'), unsureLook('cut_off'), weak()],
    });
    const r = both(run, 'A', { v2: HINTS_ON });
    expect(check(r)).toBe('gave 1');
    const before = linesOf(r.b.block);
    const victim = before.filter(isUnsure).at(-1);
    expect(before.filter(isUnsure)).toHaveLength(UNSURE_MAX);
    expect(r.a.block).not.toContain(victim);
    for (const l of before.filter((x) => x !== victim)) expect(linesOf(r.a.block)).toContain(l);
    for (const label of ['Breaker', 'Confirmed', 'Looks wrong']) expect(r.a.block).toContain(`] ${label} (`);
  });

  it('SRS-24 AC-53: at every size around the limit', () => {
    const forms = new Set();
    // looks only: the judge's name fills the block one character at a time; three short Unsure lines and a longer Hint
    const short = ['placeholder', 'cut_off', 'stretched'].map((id) => unsureLook(id));
    for (let pad = 3000; pad < 3800; pad += 1) forms.add(check(both(padded(pad, [look('uneven'), ...short, weak()]), 'B', { v2: HINTS_ON }), `B ${pad}`));
    // channel A with the section and information lines
    for (let pad = 0; pad < 1200; pad += 1) {
      const run = runOf({
        judge: 'j'.repeat(900 + pad), entries: [judged({ over: { key: `kh${pad}` } })], breakers: [breakerRow('overlap', 0.93)],
        findingQuestions: [look('uneven'), look('stray'), ...short, weak()],
        firstLook: { lines: ['i'.repeat(200), 'i'.repeat(90)] },
      });
      run.findings = run.findings.map((x) => ({ ...x, impact: 'high' }));
      forms.add(check(both(run, 'A', { v2: HINTS_ON }), `A ${pad}`));
    }
    for (const form of ['gave 1', 'gave 2', 'out']) expect(forms).toContain(form);
  });

  it('SRS-24 AC-53 600 seeded lists, both channels: the previous text with the Hint for its last Unsure lines, or exactly that text', () => {
    const seen = { warning: 0, none: 0, out: 0, moved: 0, added: 0, one: 0, more: 0 };
    for (const channel of ['A', 'B']) {
      for (let seed = 1; seed <= 300; seed += 1) {
        const rnd = rng(seed * 7 + (channel === 'A' ? 0 : 1));
        const one = (l) => l[Math.floor(rnd() * l.length)];
        const often = seed % 3 === 0 ? 0.9 : 0.35; // a third of the lists are full ones
        const tight = seed % 2 === 0; // half have an opening line that leaves little room
        const asked = () => ({ confirm: { answers: [{ type: 'noul', p: 0.5 }, { type: 'noul', p: 0.5 }] } });
        const det = (id) => (rnd() < 0.6 ? {} : { detail: detail({
          impact: one([null, 'high', 'medium', 'low']),
          place: one([null, { id: `p${id}`, name: 'n', path: ['n'.repeat(Math.floor(rnd() * 80))] }]),
        }) });
        const entries = Array.from({ length: Math.floor(rnd() * (tight ? 3 : 7)) }, (_, i) => judged({ over: { key: `kf${seed}x${i}`, message: `${'m'.repeat(20 + Math.floor(rnd() * 200))}.` } }));
        const breakers = BREAKER_IDS.filter(() => rnd() < 0.15).map((id) => ({ ...breakerRow(id, 0.93, rnd() < 0.5 ? 'unsureItem' : 'breaker'), ...det(id) }));
        const pairs = PAIR_IDS.filter(() => rnd() < (tight ? often / 4 : often))
          .map((id) => ({ ...pairRow(id, 0.1, 0.9, rnd() < 0.5 ? 'unsureItem' : 'perceptual'), ...det(id) }));
        const findingQuestions = LOOK_IDS.filter(() => rnd() < (tight ? 0.8 : often))
          .map((id) => ({ ...(rnd() < 0.6 ? unsureLook(id, rnd() < 0.3 ? asked() : {}) : look(id)), ...det(id) }));
        if (rnd() < 0.7) findingQuestions.push(weak(one(['several_compete', 'hard_to_find'])));
        else if (rnd() < 0.8) findingQuestions.unshift(sure); // first, so other lines stand between it and the Unsure ones
        const run = runOf({
          entries, breakers, pairs, findingQuestions, requests: 9 + Math.floor(rnd() * 3), followSent: Math.floor(rnd() * 3),
          ...(tight ? { judge: 'j'.repeat(2200 + Math.floor(rnd() * 1300)) } : {}),
          firstLook: { lines: Array.from({ length: Math.floor(rnd() * 4) }, () => 'i'.repeat(20 + Math.floor(rnd() * 200))) },
        });
        run.findings = run.findings.map((x) => ({ ...x, impact: one([null, 'high', 'low']) }));
        const form = check(both(run, channel, { v2: HINTS_ON }), `${channel} ${seed}`);
        if (form === 'none' && findingQuestions.includes(sure)) seen.warning += 1;
        if (form === 'gave 1') seen.one += 1;
        else if (form.startsWith('gave')) seen.more += 1;
        else seen[form] += 1;
      }
    }
    // 'added' (a line and none gave way) takes a few characters of room: its own test above finds it
    for (const form of ['warning', 'none', 'out', 'moved', 'one', 'more']) expect(seen[form], `${form} ${JSON.stringify(seen)}`).toBeGreaterThan(0);
  });

  it('SRS-24 AC-53: the review\'s rebuild (channel B) follows the same rule', () => {
    const run = runOf({ breakers: [breakerRow('overlap', 0.93)], pairs: PAIR_IDS.slice(0, 4).map(unsurePair), findingQuestions: [weak()] });
    const r = both(run, 'B', { v2: HINTS_ON });
    expect(check(r)).toBe('gave 1');
    // the review rebuilds from what was given and absorbed, after a switch went off
    const keep = [...r.a.given, ...r.a.absorbed].filter((i) => i.question !== 'overlap');
    const o = { run, screenName: SCREEN.name, channel: 'B' };
    const again = formatJudgementsBlock(keep, o);
    expect(keys(again.given)).toEqual(keys(r.a.given.filter((i) => i.question !== 'overlap')));
    // and from every item, resent ones too
    const resent = r.items.map((i) => ({ ...i, resent: true }));
    const form = check({ items: resent, a: formatJudgementsBlock(resent, o), b: formatJudgementsBlock(resent, { ...o, hintFirst: false }) });
    expect(form).toBe('gave 1');
  });

  it('SRS-24 AC-53: hintFirst is passed by no product code', () => {
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      if (e.isDirectory()) return e.name === '__tests__' || e.name === 'node_modules' ? [] : walk(join(dir, e.name));
      return /\.(js|jsx|ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : [];
    });
    const src = join(process.cwd(), 'src');
    const using = walk(src).filter((f) => /\bhintFirst\b/.test(readFileSync(f, 'utf8')));
    expect(using).toEqual([join(src, 'utils', 'judgeBlock.js')]);
  });
});
