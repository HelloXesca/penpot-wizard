// @covers SRS-24 AC-5, AC-6, AC-20, AC-21
// SRS-24 FR-1 to FR-3, FR-5: the follow-up, pure: the problems, the parts and their tags, the questions, the reading
// of the answers and the zoom.
import { describe, it, expect } from 'vitest';
import {
  followOrder, followed, pickParts, textBoxes, placeTags, followNames, followQuestions, readFollow, followContext,
  pickZoom, zoomQuestions, mergeZoom, opinionImpactQuestions, impactName, TAG,
} from '../judgeFollowUp';
import { overlaps } from '../surfaceTree';
import { FOLLOW_UP_SET } from '@/assets/judgeQuestions';
import { rng } from '@/plugin/__tests__/beautyFixtures';
import { node, screenTree, choice } from './judgeCascadeFixtures';

const FRAME = { crop: { x: 0, y: 0, width: 1440, height: 900 }, scale: 1 };
const SIZE = { width: 1440, height: 900 };
const fill = [{ kind: 'solid', hex: '#000000', opacity: 1 }];
const problem = (id, over = {}) => ({ id, kind: 'pair', ...over });
const MARKS = [1, 2, 3].map((n) => ({ n, key: `part_${n}`, id: `p${n}`, name: `Part ${n}`, path: [`Part ${n}`], memberIds: [] }));
const ALL_WITH_CAUSE = ['overlap', 'structure', 'uneven'];

describe('SRS-24 FR-1.2, FR-1.4 which problems are asked about', () => {
  const rows = (ids, outcome = 'perceptual') => ids.map((id) => ({ id, outcome }));

  it('SRS-24 FR-1.4: breakers, uneven, the main questions, the other finding questions; three of them', () => {
    const order = followOrder({
      findingQuestions: rows(['stray', 'uneven']), pairs: rows(['proximity', 'structure']), breakers: rows(['clash'], 'breaker'),
    });
    expect(order.map((p) => p.id)).toEqual(['clash', 'uneven', 'structure', 'proximity', 'stray']);
    expect(followed(order).map((p) => p.id)).toEqual(['clash', 'uneven', 'structure']);
    expect(order[0].kind).toBe('breaker');
  });

  it('SRS-24 FR-1.2: only a problem counts; an unsure or settled row is none', () => {
    const order = followOrder({
      breakers: rows(['overlap'], 'nothing'), pairs: [{ id: 'calm', outcome: 'unsureItem' }],
      findingQuestions: [{ id: 'main_action', outcome: 'perceptual', option: 'hard_to_find' }],
    });
    expect(order).toEqual([{ id: 'main_action', kind: 'finding', option: 'hard_to_find' }]);
  });

  it('SRS-24 FR-9.7 AC-27: a problem merged into another of the run is not asked on its own', () => {
    const order = followOrder({ breakers: rows(['overlap', 'clash'], 'breaker'), findingQuestions: rows(['stray', 'cut_off']), pairs: rows(['colour']) });
    expect(order.map((p) => p.id)).toEqual(['overlap', 'clash']);
    expect(followOrder({ findingQuestions: rows(['stray']) }).map((p) => p.id)).toEqual(['stray']);
  });
});

describe('SRS-24 FR-3.1 the parts of a picture', () => {
  const three = () => screenTree('screen', [
    node('bg', 0, 0, 1440, 900, { fills: fill }),
    node('footer', 0, 700, 1440, 200, { fills: fill }),
    node('head', 0, 0, 1440, 100, { fills: fill }),
    node('tiny', 10, 500, 6, 6, { fills: fill }),
    node('hidden', 0, 300, 400, 100, { hidden: true }),
    node('body', 40, 200, 600, 400, { fills: fill }),
  ]);

  it('SRS-24 FR-3.1: top to bottom; a background, a hidden and a tiny layer are no parts', () => {
    expect(pickParts(three(), { id: 'screen' }, FRAME).map((p) => p.id)).toEqual(['head', 'body', 'footer']);
  });

  it('SRS-24 FR-3.1: one part is opened; fewer than 2 parts give none; at most 8, the largest', () => {
    const wrapped = screenTree('screen', [node('wrap', 0, 0, 1440, 900, {
      children: [node('a', 0, 0, 500, 400, { fills: fill }), node('b', 600, 0, 500, 400, { fills: fill })],
    })]);
    const parts = pickParts(wrapped, { id: 'screen' }, FRAME);
    expect(parts.map((p) => p.id)).toEqual(['a', 'b']);
    expect(parts[0].path).toEqual(['name of wrap', 'name of a']);
    expect(pickParts(screenTree('screen', [node('only', 0, 0, 100, 100, { fills: fill })]), { id: 'screen' }, FRAME)).toEqual([]);
    const many = screenTree('screen', Array.from({ length: 12 }, (_, i) => node(`n${i}`, i * 110, 100, 100, 50 + i * 10, { fills: fill })));
    const got = pickParts(many, { id: 'screen' }, FRAME).map((p) => p.id);
    expect(got).toHaveLength(8);
    expect(got).not.toContain('n0');
    expect(pickParts(many, { id: 'gone' }, FRAME)).toEqual([]);
    expect(pickParts(null, { id: 'screen' }, FRAME)).toEqual([]);
  });

  describe('SRS-24 FR-3.1 a part as large as the others together is opened', () => {
    const solid = (id, x, y, w, h, over = {}) => node(id, x, y, w, h, { fills: fill, ...over });
    const cards = () => [0, 1, 2].map((i) => solid(`card${i}`, 40 + i * 460, 200, 420, 500));
    const ids = (tree, root = { id: 'screen' }) => pickParts(tree, root, FRAME).map((p) => p.id);

    it('SRS-24 FR-3.1 AC-7: a header and a content with a row of three cards give the cards', () => {
      const tree = screenTree('screen', [solid('header', 0, 0, 1440, 80, { children: [solid('logo', 20, 20, 100, 40), solid('nav', 900, 20, 400, 40)] }),
        solid('content', 0, 80, 1440, 820, { children: [solid('title', 40, 100, 600, 60), ...cards()] })]);
      const parts = pickParts(tree, { id: 'screen' }, FRAME);
      expect(parts.length).toBeGreaterThanOrEqual(5);
      expect(parts.map((p) => p.id)).toEqual(['header', 'title', 'card0', 'card1', 'card2']);
      expect(parts.find((p) => p.id === 'card0').path).toEqual(['name of content', 'name of card0']);
      expect(parts[0].path).toEqual(['name of header']);
    });

    it('SRS-24 FR-3.1: a single wrapper inside an opened part is opened too', () => {
      const tree = screenTree('screen', [solid('header', 0, 0, 1440, 80),
        solid('content', 0, 80, 1440, 820, { children: [solid('row', 20, 150, 1400, 600, { children: cards() })] })]);
      const parts = pickParts(tree, { id: 'screen' }, FRAME);
      expect(parts.map((p) => p.id)).toEqual(['header', 'card0', 'card1', 'card2']);
      expect(parts[1].path).toEqual(['name of content', 'name of row', 'name of card0']);
    });

    it('SRS-24 FR-3.1: three equal cards stay three, and two parts where neither has parts stay two', () => {
      const withInner = cards().map((c) => ({ ...c, children: [solid(`${c.id}a`, c.x + 20, 220, 200, 80), solid(`${c.id}b`, c.x + 20, 320, 200, 80)] }));
      expect(ids(screenTree('screen', withInner))).toEqual(['card0', 'card1', 'card2']);
      expect(ids(screenTree('screen', [solid('header', 0, 0, 1440, 80), solid('content', 0, 80, 1440, 820)]))).toEqual(['header', 'content']);
    });

    it('SRS-24 FR-3.1: never more than 8 marks; a part that would pass 8 stays closed', () => {
      const tiles = (n) => Array.from({ length: n }, (_, i) => solid(`t${i}`, 20 + (i % 5) * 270, 100 + Math.floor(i / 5) * 200, 250, 180));
      const tree = (n) => screenTree('screen', [solid('header', 0, 0, 1440, 80), solid('content', 0, 80, 1440, 820, { children: tiles(n) })]);
      expect(ids(tree(7))).toHaveLength(8);
      expect(ids(tree(8))).toEqual(['header', 'content']);
    });

    it('SRS-24 FR-3.1: with 5 parts nothing is opened, however large one is', () => {
      const small = [0, 1, 2, 3].map((i) => solid(`s${i}`, 20 + i * 350, 20, 300, 60));
      const big = solid('big', 0, 120, 1440, 700, { children: [solid('l', 40, 160, 600, 600), solid('r', 700, 160, 600, 600)] });
      expect(ids(screenTree('screen', [...small, big]))).toEqual(['s0', 's1', 's2', 's3', 'big']);
      expect(ids(screenTree('screen', [...small.slice(1), big]))).toEqual(['s1', 's2', 's3', 'l', 'r']);
    });

    it('SRS-24 FR-3.1: only the part of a layer that the picture shows counts for its size', () => {
      const tree = (y) => screenTree('screen', [
        solid('hero', 0, 0, 1440, 500), solid('text', 0, 520, 1440, 160),
        solid('long', 0, y, 1440, 4000, { children: [solid('l', 40, y + 20, 600, 900), solid('r', 700, y + 20, 600, 900)] }),
      ]);
      // 200 px of the long part are in sight: less than the hero and the text together
      expect(ids(tree(700))).toEqual(['hero', 'text', 'long']);
    });

    it('SRS-24 FR-3.1: the layers on a loose card inside an opened part, and in a zoom', () => {
      const tree = screenTree('screen', [solid('header', 0, 0, 1440, 80), solid('content', 0, 80, 1440, 820, { children: [
        solid('card', 40, 120, 900, 700, { type: 'rectangle' }),
        node('one', 80, 160, 300, 60, { type: 'text' }), node('two', 80, 300, 300, 60, { type: 'text' }),
        solid('aside', 1000, 120, 300, 300),
      ] })]);
      // the header and the content give the card and the aside; the card is the largest and is opened to its layers
      expect(ids(tree)).toEqual(['header', 'aside', 'one', 'two']);
      // the zoom into the content opens the card in the same way
      expect(ids(tree, { id: 'content' })).toEqual(['aside', 'one', 'two']);
    });
  });

  it('SRS-24 FR-3.2: the text boxes of the screen; null when a text could be missed', () => {
    const tree = screenTree('screen', [node('card', 0, 0, 400, 300, { children: [node('t', 10, 10, 100, 20, { type: 'text' })] })]);
    expect(textBoxes(tree, 'screen', FRAME)).toEqual([{ x: 10, y: 10, width: 100, height: 20 }]);
    tree.children[0].cut = true;
    expect(textBoxes(tree, 'screen', FRAME)).toBeNull();
    expect(textBoxes(tree, 'gone', FRAME)).toBeNull();
    expect(placeTags(pickParts(three(), { id: 'screen' }, FRAME), { ...SIZE, texts: null })).toEqual([]);
  });

  it('SRS-24 FR-3.2: picture px for a scale other than 1 and a crop that is not at 0,0', () => {
    const tree = screenTree('screen', [node('a', 120, 90, 300, 200, { fills: fill }), node('b', 520, 90, 300, 200, { fills: fill }),
      node('t', 140, 400, 100, 40, { type: 'text' })]);
    const frame = { crop: { x: 100, y: 50, width: 1000, height: 800 }, scale: 0.5 };
    expect(pickParts(tree, { id: 'screen' }, frame).map((p) => p.px)).toEqual([
      { x: 10, y: 20, width: 150, height: 100 }, { x: 210, y: 20, width: 150, height: 100 }, { x: 20, y: 175, width: 50, height: 20 },
    ]);
    expect(textBoxes(tree, 'screen', frame)).toEqual([{ x: 20, y: 175, width: 50, height: 20 }]);
  });

  it('SRS-24 FR-3.1 AC-7: a loose card with layers on it is one part, and a stack of equal shapes keeps the top one', () => {
    const layer = (id, type, x, y, w, h) => node(id, x, y, w, h, { type, fills: type === 'text' ? [] : fill });
    const tree = screenTree('screen', [
      layer('card', 'rectangle', 100, 200, 400, 300), layer('t1', 'text', 120, 240, 200, 30), layer('t2', 'text', 120, 300, 200, 30),
      // the lower one is 1 px wider: the surface rule alone would keep it, the stack keeps the top one
      layer('under', 'rectangle', 700, 200, 401, 300), layer('over', 'rectangle', 700, 200, 400, 300),
      layer('button', 'rectangle', 100, 700, 200, 80),
    ]);
    const parts = pickParts(tree, { id: 'screen' }, FRAME);
    expect(parts.map((p) => p.id)).toEqual(['card', 'over', 'button']);
    expect(parts[0].memberIds).toEqual(['t1', 't2']);
    // the zoom into the loose card marks the layers on it
    expect(pickParts(tree, { id: 'card', memberIds: ['t1', 't2'] }, FRAME).map((p) => p.id)).toEqual(['t1', 't2']);
  });

  it('SRS-24 FR-3.2: a tag goes inside a part only when the part is at least twice the tag on both sides', () => {
    const at = (id, x, width) => ({ id, name: id, path: [id], memberIds: [], px: { x, y: 0, width, height: 300 } });
    const size = { width: 300, height: 300, texts: [] }; // no room above, below or beside either part
    expect(placeTags([at('narrow', 0, 2 * TAG - 4), at('wide', 2 * TAG - 4, 300 - 2 * TAG + 4)], size)).toEqual([]);
    expect(placeTags([at('narrow', 0, 2 * TAG), at('wide', 2 * TAG, 300 - 2 * TAG)], size)).toHaveLength(2);
  });

  it('SRS-24 FR-3.2: a single part with room for a tag is no list of marks', () => {
    const at = (id, x) => ({ id, name: id, path: [id], memberIds: [], px: { x, y: 100, width: 100, height: 100 } });
    const texts = [{ x: 260, y: 40, width: 200, height: 200 }]; // text all around the second part
    const inText = at('covered', 300);
    inText.px = { x: 300, y: 100, width: 30, height: 30 };
    expect(placeTags([at('free', 10), inText], { ...SIZE, texts })).toEqual([]);
    expect(placeTags([at('free', 10), inText], { ...SIZE, texts: [] })).toHaveLength(2);
  });

  it('SRS-24 FR-3.2 AC-6: 400 seeded layouts: a tag is in the picture and touches no text, tag or other part', () => {
    const rand = rng(24);
    let marked = 0;
    for (let k = 0; k < 400; k += 1) {
      const box = () => ({ x: Math.floor(rand() * 500), y: Math.floor(rand() * 350), width: 20 + Math.floor(rand() * 200), height: 20 + Math.floor(rand() * 150) });
      const parts = Array.from({ length: 2 + Math.floor(rand() * 6) }, (_, i) => ({ id: `p${i}`, name: `p${i}`, path: [`p${i}`], memberIds: [], px: box() }));
      const texts = Array.from({ length: Math.floor(rand() * 8) }, () => ({ ...box(), height: 14 }));
      const marks = placeTags(parts, { width: 600, height: 400, texts });
      if (marks.length) marked += 1;
      expect(marks.length === 1, `seed ${k}`).toBe(false);
      marks.forEach((m, i) => {
        const t = { x: m.tag.x, y: m.tag.y, width: TAG, height: TAG };
        expect(m.n).toBe(i + 1);
        expect(m.key).toBe(`part_${i + 1}`);
        expect(t.x >= 0 && t.y >= 0 && t.x + TAG <= 600 && t.y + TAG <= 400, `seed ${k} inside`).toBe(true);
        expect(texts.some((b) => overlaps(t, b)), `seed ${k} text`).toBe(false);
        expect(parts.some((p) => p.id !== m.id && overlaps(t, p.px)), `seed ${k} part`).toBe(false);
        expect(marks.some((o) => o !== m && overlaps(t, { x: o.tag.x, y: o.tag.y, width: TAG, height: TAG })), `seed ${k} tag`).toBe(false);
      });
    }
    expect(marked).toBeGreaterThan(100);
  });
});

describe('SRS-24 FR-2, FR-3.4 the cause and place questions', () => {
  const problems = (n, c) => Array.from({ length: n }, (_, i) => problem(i < c ? ALL_WITH_CAUSE[i] : 'calm'));

  it('SRS-24 AC-21 FR-5.2: 2 per cause list and 2 places with marks, at most 12 in a request', () => {
    for (let n = 0; n <= 3; n += 1) {
      for (let c = 0; c <= n; c += 1) {
        const list = c < n ? [...problems(c, c), ...['calm', 'main', 'x'].slice(0, n - c).map(() => problem('cut_off'))] : problems(n, c);
        const distinct = list.map((p, i) => (p.id === 'cut_off' ? problem(['cut_off', 'stretched', 'placeholder'][i - c]) : p));
        expect(Object.keys(followQuestions(distinct, MARKS)), `${n}/${c}`).toHaveLength(2 * c + 2 * n);
        expect(Object.keys(followQuestions(distinct, [])), `${n}/${c}`).toHaveLength(2 * c);
        expect(2 * c + 2 * n).toBeLessThanOrEqual(12);
      }
    }
  });

  it('SRS-24 FR-2.2 AC-6: the wordings, the reverse order with other and the whole last, no layer name', () => {
    const q = followQuestions([problem('structure')], MARKS);
    const { structure } = FOLLOW_UP_SET.questions;
    expect(q.cause_structure.instructions).toBe(`If ${structure.now}, what is the main reason?`);
    expect(q.cause_structure_b.instructions).toBe(`What would best explain it if ${structure.then}?`);
    expect(q.place_structure.instructions).toBe(`If ${structure.now}, where in the picture is it mostly?`);
    expect(q.place_structure_b.instructions).toBe(`Point to the marked part with this problem: ${structure.problem}.`);
    const causes = Object.keys(structure.causes);
    expect(Object.keys(q.cause_structure.criteria)).toEqual([...causes, 'other']);
    expect(Object.keys(q.cause_structure_b.criteria)).toEqual([...[...causes].reverse(), 'other']);
    expect(Object.keys(q.place_structure.criteria)).toEqual(['part_1', 'part_2', 'part_3', 'whole', 'other']);
    expect(Object.keys(q.place_structure_b.criteria)).toEqual(['part_3', 'part_2', 'part_1', 'whole', 'other']);
    expect(JSON.stringify(q)).not.toContain('Part 1'); // FR-3.9: only numbers
    expect(q.place_structure.criteria.part_2).toBe('The part marked 2');
  });

  it('SRS-24 FR-2.2: the option of main_action is in the names, so the cache key holds it', () => {
    const q = followQuestions([problem('main_action', { option: 'hard_to_find' })], MARKS);
    expect(Object.keys(q)).toEqual(['place_main_action_hard_to_find', 'place_main_action_hard_to_find_b']);
    expect(followNames({ id: 'main_action', option: 'several_compete' }).place).toBe('place_main_action_several_compete');
  });

  it('SRS-24 AC-5 FR-2.4: a cause and a place are known only when both readings say the same thing and are sure', () => {
    const list = [problem('structure')];
    const read = (cause, causeB, place, placeB) => readFollow(
      { cause_structure: cause, cause_structure_b: causeB, place_structure: place, place_structure_b: placeB }, list, MARKS).structure;
    const sure = choice('no_groups');
    const at = choice('part_2');
    expect(read(sure, sure, at, at)).toEqual({ cause: 'no_groups', place: { id: 'p2', name: 'Part 2', path: ['Part 2'] }, whole: false, sharper: false });
    for (const [a, b] of [[sure, choice('no_grid')], [choice('no_groups', 0.5), choice('no_groups', 0.5)], [choice('other'), choice('other')], [sure, null], [choice('x'), choice('x')]]) {
      expect(read(a, b, at, at).cause, JSON.stringify([a, b])).toBeNull();
    }
    for (const [a, b] of [[at, choice('part_3')], [choice('part_2', 0.5), choice('part_2', 0.5)], [choice('other'), choice('other')], [choice('part_9'), choice('part_9')]]) {
      expect(read(sure, sure, a, b), JSON.stringify([a, b])).toMatchObject({ place: null, whole: false });
    }
    expect(read(sure, sure, choice('whole'), choice('whole'))).toMatchObject({ place: null, whole: true });
    expect(readFollow(null, list, MARKS).structure).toEqual({ cause: null, place: null, whole: false, sharper: false });
  });

  it('SRS-24 FR-3.3: the context says what the tags are, only with marks', () => {
    expect(followContext('A screen.')).toBe('A screen.');
    expect(followContext('A screen.', { marked: true })).toBe(`A screen. ${FOLLOW_UP_SET.context.marked}`);
    expect(followContext('A screen.', { marked: true, zoom: true })).toBe(`A screen. ${FOLLOW_UP_SET.context.marked} ${FOLLOW_UP_SET.context.zoom}`);
  });

  it('SRS-24 FR-4.2: one impact question per question that may give a finding, main_action one per option', () => {
    const q = opinionImpactQuestions(['overlap', 'main_action', 'typicality', 'blank']);
    expect(Object.keys(q)).toEqual(['impact_overlap', 'impact_main_action_several_compete', 'impact_main_action_hard_to_find']);
    expect(impactName('overlap')).toBe('impact_overlap');
    expect(q.impact_overlap.instructions).toBe(`How noticeable is this to someone looking at the design for the first time: ${FOLLOW_UP_SET.questions.overlap.problem}?`);
  });
});

describe('SRS-24 AC-20 FR-3.6, FR-3.7 the zoom', () => {
  const at = (mark, impact, cause = null) => ({ cause, place: { id: mark.id, name: mark.name, path: mark.path }, whole: false, impact, sharper: false });
  const list = [problem('overlap'), problem('structure'), problem('uneven')];
  const [m1, m2] = MARKS;

  it('SRS-24 AC-20: the highest impact, then the most problems, then the first problem', () => {
    const pick = (a, b, c) => pickZoom(list, { overlap: a, structure: b, uneven: c }, MARKS)?.id ?? null;
    expect(pick(at(m2, 'medium'), at(m2, 'medium'), at(m1, 'high'))).toBe('p1');
    expect(pick(at(m1, 'medium'), at(m2, 'medium'), at(m2, 'medium'))).toBe('p2');
    expect(pick(at(m2, 'low'), at(m1, 'low'), null)).toBe('p2');
    expect(pick(at(m1, null), at(m2, 'low'), null)).toBe('p2');
    expect(pick({ whole: true, place: null }, { place: null }, undefined)).toBeNull();
    expect(pickZoom(list, { overlap: at(m1, 'high'), uneven: at(m1, 'low') }, MARKS).problems.map((p) => p.id)).toEqual(['overlap', 'uneven']);
  });

  it('SRS-24 AC-20 AC-21: the place again, the cause only where it is unclear; 12 or 6 questions', () => {
    const unclear = Object.fromEntries(list.map((p) => [p.id, at(m1, 'high')]));
    const known = Object.fromEntries(list.map((p) => [p.id, at(m1, 'high', 'no_grid')]));
    expect(Object.keys(zoomQuestions(list, unclear, MARKS))).toHaveLength(12);
    expect(Object.keys(zoomQuestions(list, known, MARKS))).toHaveLength(6);
    expect(Object.keys(zoomQuestions(list, unclear, MARKS)).some((n) => n.startsWith('impact_'))).toBe(false);
  });

  it('SRS-24 AC-20 FR-3.7: a zoom never removes or replaces what is known, 500 seeded pairs', () => {
    const rand = rng(20);
    const one = (list_) => list_[Math.floor(rand() * list_.length)];
    for (let k = 0; k < 500; k += 1) {
      const old = { cause: one([null, 'no_grid']), place: one([null, { id: 'o', name: 'O', path: ['O'] }]), whole: false, impact: one([null, 'high']), sharper: false };
      const read = one([null, { cause: one([null, 'no_groups']), place: one([null, { id: 'i', name: 'I', path: ['I'] }]), whole: rand() < 0.5 }]);
      const copy = structuredClone(old);
      const got = mergeZoom(old, read);
      expect(old).toEqual(copy);
      expect(got.cause).toBe(old.cause ?? read?.cause ?? null);
      expect(got.impact).toBe(old.impact);
      if (old.place && read?.place) expect(got).toMatchObject({ place: { id: 'i', path: ['O', 'I'] }, sharper: true });
      else expect(got).toMatchObject({ place: old.place, sharper: false });
    }
  });
});
