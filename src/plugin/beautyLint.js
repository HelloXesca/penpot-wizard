// Beauty lint engine (SRS-15 FR-1, FR-9, NFR-4, NFR-5). Pure: no `penpot`. Runs in the panel (src/utils/beautyLintClient.js) and in tests; not in plugin.js.
//
//   lintDesign(root, options?) -> { checked, skipped, findings, units, truncated, dropped, rules }
//
// `root` is the plain node tree of beautyTree.js (see the plan, section 1). Rules live in
// beautyRules/; a rule is { id, name, levels, need, siblings, run(ctx), summarizer?, unitScores? }.
import { DEFAULT_RULE_IDS, RULES } from './beautyRules';
import { blend, composite, contrast, parseColour } from './colourMath';
import { b4, backgroundUnder, UNKNOWN } from './beautyRules/b4Contrast';
import { mergeCopies } from './beautyRules/copies';
import { separates } from './beautyRules/paint';
import { cleanName, findingKey, mergeTolerances } from './beautyRules/shared';
import { buildIndex, ownerOf, publicUnits, rollUp } from './designUnits';

export const RULE_IDS = RULES.map((r) => r.id);
export { DEFAULT_RULE_IDS };

const SKIP_REASONS = ['hidden', 'transparent', 'tiny', 'invalid', 'rotated', 'mixed', 'depth', 'textUnknown', 'contrastUnknown', 'contrastCap', 'tooManyChildren', 'reuseNotChecked'];
const GEOMETRY = new Set(['B-1', 'B-2', 'B-3', 'B-5', 'B-6', 'B-10', 'B-11', 'Q-1', 'Q-2', 'Q-3', 'Q-4', 'Q-5', 'Q-6', 'Q-7', 'Q-8', 'Q-11', 'Q-12']);

/** Field groups the tree builder must read for these rules. */
export function neededFields(ruleIds) {
  const set = new Set();
  for (const r of RULES) if (!ruleIds || ruleIds.includes(r.id)) for (const f of r.need ?? []) set.add(f);
  return [...set];
}

/**
 * The B-4 ratio of every text that fails it, by id: each one, with no copies merged and no cap. `every`: of the texts
 * that pass too, as no ratio reaches the threshold then.
 */
export function textContrasts(root, pageBackground = null, { every = false } = {}) {
  const all = mergeTolerances();
  const tol = { ...all, b4: { ...all.b4, maxTexts: Infinity, ...(every ? { normal: 22, large: 22 } : {}) } };
  const out = new Map();
  b4.run({ tol, pageBackground, index: buildIndex(root, { tolerances: tol, maxNodes: Infinity, maxDepth: Infinity }), skip() {}, report: (d) => out.set(d.shapes[0].node.id, d.measured.ratio) });
  return out;
}

/** SRS-34 FR-10.7: a shape with less contrast than this against what is under it is not seen. Provisional. */
export const SEEN_CONTRAST = 1.05;
/** The tree holds no colour of a shadow: one is taken for black of this strength, which hardly shows on near black. */
const SHADOW = 0.25;
const BLACK = parseColour('#000000');
/** Drawn shapes that are read as a solid box of their colour, as the pick reads them (`behind` of goalEdits.js). */
const DRAWN = new Set(['path', 'boolean', 'svg-raw']);
const alphaOf = (paint) => (Number.isFinite(paint.opacity) ? paint.opacity : 1);

/** The shape with only the borders and shadows that can be seen on `back`. */
function seenEdges(info, back) {
  const seen = (colour, alpha) => contrast(blend(colour, alpha, back), back) >= SEEN_CONTRAST;
  const strokes = (info.node.strokes ?? []).filter((s) => {
    const colour = s.color ? parseColour(s.color) : null;
    return !colour || seen(colour, alphaOf(s) * info.opacity);
  });
  const shadows = seen(BLACK, SHADOW) ? info.node.shadows : [];
  return { ...info, node: { ...info.node, strokes, shadows } };
}

/**
 * For every shape with solid colours of its own, by id: { ratio, shown }, the contrast of its colour with what lies
 * under its middle (as B-4 reads it, whichever board holds that, but a drawn path counts as its box), and whether a
 * border or a shadow that can be seen there shows it anyway (never of a text). A shape over a picture, a gradient or a
 * turned or blended shape is left out.
 */
export function standOuts(root, pageBackground = null) {
  const tol = mergeTolerances();
  const index = buildIndex(root, { tolerances: tol, maxNodes: Infinity, maxDepth: Infinity });
  const out = new Map();
  // this index is ours, so a path may be read as a box for what lies on it
  for (const info of index.order) if (DRAWN.has(info.node.type)) info.node = { ...info.node, type: 'rectangle' };
  for (const info of index.order) {
    const { node } = info;
    const fills = node.fills ?? [];
    if (!info.parent || node.type === 'group' || !fills.length || !fills.every((f) => f.kind === 'solid' && parseColour(f.color))) continue;
    const under = backgroundUnder({ index, pageBackground }, info);
    if (under === UNKNOWN) continue;
    const back = composite(under.base.colour, under.layers);
    const own = fills.reduceRight((bg, f) => blend(parseColour(f.color), (Number.isFinite(f.opacity) ? f.opacity : 1) * info.opacity, bg), back);
    out.set(node.id, { ratio: contrast(own, back), shown: node.type !== 'text' && separates(seenEdges(info, back), back, tol.q11, { inner: false }) });
  }
  return out;
}

export function lintDesign(root, options = {}) {
  const tol = mergeTolerances(options.tolerances);
  const all = [...RULES, ...(options.extraRules ?? [])];
  const active = Array.isArray(options.rules) ? all.filter((r) => options.rules.includes(r.id)) : all.filter((r) => !r.optIn);
  const maxFindings = options.maxFindings ?? 300;
  const maxReuse = options.maxReuse ?? 300;
  const reuseIds = new Set(all.filter((r) => r.reuse).map((r) => r.id));
  const index = buildIndex(root, {
    tolerances: tol,
    summarizers: active.map((r) => r.summarizer).filter(Boolean),
    maxNodes: options.maxNodes ?? 4000,
    maxDepth: options.maxDepth ?? 30,
  });
  const skipped = {};
  for (const k of SKIP_REASONS) skipped[k] = index.skipped[k] ?? 0;

  const drafts = [];
  const cache = new Map();
  const ctx = {
    active: new Set(active.map((r) => r.id)),
    index,
    tol,
    options,
    pageBackground: options.pageBackground ?? null,
    libraryColours: options.libraryColours ?? null,
    cache,
    report: (d) => drafts.push(d),
    reported: (rule) => drafts.filter((d) => d.rule === rule), // what an earlier rule found
    skip: (reason, n = 1) => { skipped[reason] = (skipped[reason] ?? 0) + n; },
  };
  const order = new Map(all.map((r, i) => [r.id, i]));

  for (const rule of active) {
    ctx.rule = rule;
    rule.run(ctx);
  }

  const seen = new Set();
  let findings = [];
  const pathOf = new WeakMap();
  for (const d of mergeCopies(index, drafts)) {
    const ids = d.shapes.map((s) => s.node.id);
    const owner = ownerOf(index, d.ownerIds ?? [...ids, ...(d.container ? [d.container.node.id] : [])]);
    const key = findingKey({ rule: d.rule, variant: d.variant, shapeIds: d.container ? [...ids, d.container.node.id] : ids, ...d.keyNumbers });
    if (seen.has(key)) continue;
    seen.add(key);
    const f = {
      rule: d.rule,
      level: d.level,
      shapes: d.shapes.map((s) => ({ id: s.node.id, name: cleanName(s.node) })),
      ...(d.container ? { container: { id: d.container.node.id, name: cleanName(d.container.node) } } : {}),
      owner: { id: owner.id, name: owner.name, role: owner.role, path: owner.path },
      measured: d.measured,
      limit: d.limit,
      excess: d.excess,
      fix: d.fix,
      message: d.message,
      ...(d.asset ? { asset: d.asset } : {}),
      ...(d.action ? { action: d.action } : {}),
      ...(d.subject ? { subject: d.subject } : {}),
      key,
      // always a boolean (SRS-15 FR-21.2): the rule says so, else a lone shape that is the owner itself
      unitLevel: typeof d.unitLevel === 'boolean' ? d.unitLevel : d.shapes.length === 1 && !d.container && d.shapes[0].node.id === owner.id,
      ...(d.copies > 1 ? { copies: d.copies } : {}),
      ...(options.layoutStale && GEOMETRY.has(d.rule) && d.shapes.some((s) => s.node.type === 'text') ? { stale: true } : {}),
    };
    // plain JSON: no undefined, NaN or -0
    const plain = JSON.parse(JSON.stringify(f));
    pathOf.set(plain, owner.pathIds.join('/'));
    findings.push(plain);
  }

  const pathKey = (f) => pathOf.get(f);
  findings.sort(
    (a, b) =>
      (a.level === b.level ? 0 : a.level === 'warning' ? -1 : 1) ||
      reuseIds.has(a.rule) - reuseIds.has(b.rule) ||
      b.excess - a.excess ||
      (order.get(a.rule) ?? 0) - (order.get(b.rule) ?? 0) ||
      (pathKey(a) < pathKey(b) ? -1 : pathKey(a) > pathKey(b) ? 1 : 0) ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );

  rollUp(index, findings);
  for (const rule of active) {
    if (!rule.unitScores) continue;
    for (const u of index.units) {
      const s = rule.unitScores(u, ctx);
      if (s) u.scores[rule.id] = s;
    }
  }
  // SRS-26 FR-1.6: the Reuse rules have a limit of their own, so they never push the others out
  let others = 0;
  let reused = 0;
  // colours come by the hundred: they leave room for the few findings of the other Reuse rules of their level
  const isColour = (f) => f.rule === 'R-1';
  let room = findings.filter((f) => f.level === 'warning' && reuseIds.has(f.rule) && !isColour(f) && !options.freeReuse?.(f)).length;
  const kept = [];
  const over = [];
  for (const f of findings) {
    const isReuse = reuseIds.has(f.rule);
    if (isReuse && options.freeReuse?.(f)) { kept.push(f); continue; }
    if (isReuse) {
      if (f.level !== 'warning') room = 0;
      else if (!isColour(f)) room -= 1;
      if (reused < maxReuse - (isColour(f) ? room : 0)) { reused += 1; kept.push(f); } else over.push(f);
    } else ((others += 1) <= maxFindings ? kept : over).push(f);
  }
  const dropped = over.length;
  // SRS-15 FR-5.1: what was cut, so the panel counts only what its list would have shown
  const cut = over.map(({ rule, level, key, asset }) => ({ rule, level, key, ...(asset ? { asset } : {}) }));
  findings = kept;

  return {
    checked: index.checked,
    skipped,
    findings,
    units: publicUnits(index),
    truncated: index.truncated || index.order.some((i) => i.node.cut === 'cap' || i.node.cut === 'time'),
    dropped,
    ...(dropped ? { cut } : {}),
    ...(over.some((f) => reuseIds.has(f.rule)) ? { reuseCapped: true } : {}),
    rules: active.map((r) => r.id),
  };
}
