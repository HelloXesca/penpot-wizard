// Q-4 Spacing rhythm (SRS-17 FR-5). Pure.
import { findRows } from './b3UnevenSpacing';
import { offGrid } from './b9Consistency';
import { cleanName, fmt, GUARD, mode, r1, r2 } from './shared';
import { clusters, partBox, qualityUnits, unitParts } from './quality';

/** Rhythm.tooMany: more groups of gaps than the limit. `gaps` in any order. */
export const tooMany = (near, limit, gaps) => clusters([...gaps].sort((a, b) => a - b), near).length > limit;

const snap = (g, step) => Math.max(step, Math.round(g / step) * step);

const list = (values) => {
  const v = values.map(fmt);
  return v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}` : v[0];
};

/**
 * FR-5.4: the target of every gap on the scale, with at most `limit` different values. A tie in
 * rounding goes up; while there are too many values the two closest are merged into the more used one.
 */
export function rhythmTargets(gaps, limit, scale) {
  let t = gaps.map((g) => snap(g, scale));
  for (;;) {
    const d = [...new Set(t)].sort((a, b) => a - b);
    if (d.length <= limit) return t;
    let at = 0;
    for (let i = 1; i < d.length - 1; i += 1) if (d[i + 1] - d[i] < d[at + 1] - d[at] - GUARD) at = i;
    const lo = d[at];
    const hi = d[at + 1];
    const nLo = t.filter((v) => v === lo).length;
    const nHi = t.filter((v) => v === hi).length;
    const keep = nLo > nHi ? lo : hi;
    t = t.map((v) => (v === lo || v === hi ? keep : v));
  }
}

/** FR-5.1: the largest column of the content parts (at least `minParts`; a tie goes to the longer span). */
function columnOf(content, t, eps) {
  const cands = content.map((p) => ({ info: p, node: p.node, index: p.index, box: partBox(p) }));
  let best = null;
  for (const c of findRows(cands, 'y', eps)) {
    if (c.length < t.minParts) continue;
    const span = c[c.length - 1].box.y1 - c[0].box.y0;
    if (!best || c.length > best.c.length || (c.length === best.c.length && span > best.span + eps)) best = { c, span };
  }
  return best ? best.c : null;
}

function run(ctx) {
  const t = ctx.tol.q4;
  const eps = ctx.tol.eps;
  for (const unit of qualityUnits(ctx, ['screen', 'section', 'card'])) {
    const info = unit.info;
    if (info.children.length < 2) continue;
    const { content, background } = unitParts(ctx, unit);
    if (content.length < t.minParts || content.length > ctx.tol.q1.maxParts) continue;
    const c = columnOf(content, t, eps);
    if (!c) continue;
    const n = info.node;
    const flexCol = n.layout === 'flex' && (n.dir === 'column' || n.dir === 'column-reverse');

    // FR-5.1, N-24: the gaps between layout-managed neighbours of a flex column count once
    const raw = c.slice(1).map((m, i) => ({ g: m.box.y0 - c[i].box.y1, i: i + 1, flex: flexCol && m.info.managed && c[i].info.managed }));
    const positive = raw.filter((e) => e.g > eps + GUARD);
    const flex = positive.filter((e) => e.flex);
    const entries = positive.filter((e) => !e.flex).map((e) => ({ g: e.g, members: [e] }));
    if (flex.length) entries.push({ g: mode(flex.map((e) => e.g), eps), members: flex });
    if (entries.length < 2) continue;

    // FR-5.2: too many different gaps
    const sorted = entries.map((e) => e.g).sort((a, b) => a - b);
    const groups = clusters(sorted, t.near).map((g) => mode(g, eps));
    const k = groups.length;
    const limit = t.limits[unit.role];
    const many = k > limit;

    // FR-5.3: off the grid, when most gaps are on it
    const on = entries.filter((e) => !offGrid(t.grid, e.g, eps)).length;
    const off = on * 2 > entries.length ? entries.filter((e) => offGrid(t.grid, e.g, eps)) : [];
    if (!many && !off.length) continue;

    // FR-5.4: the targets
    let targets;
    if (many) {
      targets = rhythmTargets(entries.map((e) => e.g), limit, t.scale);
    } else {
      const cl = clusters(sorted, t.near);
      const groupOf = (g) => cl.find((x) => x.some((v) => Math.abs(v - g) <= GUARD));
      targets = entries.map((e) => (offGrid(t.grid, e.g, eps) ? snap(mode(groupOf(e.g), eps), t.grid) : e.g));
    }
    const delta = new Array(c.length).fill(0);
    entries.forEach((e, j) => {
      for (const m of e.members) delta[m.i] = targets[j] - m.g;
    });
    const shift = [];
    let total = 0;
    for (let i = 0; i < c.length; i += 1) {
      total += delta[i];
      shift.push(total);
    }
    const moves = [];
    const inColumn = new Set(c.map((m) => m.info));
    for (const p of content) {
      let s = 0;
      if (inColumn.has(p)) {
        s = shift[c.findIndex((m) => m.info === p)];
      } else {
        // a part beside the column moves with the column part next to it
        const b = partBox(p);
        const cy = (b.y0 + b.y1) / 2;
        for (let i = 0; i < c.length; i += 1) if (c[i].box.y0 <= cy + eps) s = shift[i];
      }
      if (Math.abs(s) > eps) moves.push({ shapeId: p.node.id, dx: 0, dy: r1(s) });
    }

    const name = cleanName(n);
    const U = info.box;
    const grows = unit.role !== 'screen' && Math.abs(total) > eps;
    let fix;
    if (n.layout) {
      const j = entries.findIndex((e) => e.members.some((m) => m.flex));
      const v = j >= 0 ? targets[j] : mode(targets, eps);
      fix = { action: 'gap', shapeId: unit.id, value: r1(v), text: `Set the gap of "${name}" to ${fmt(v)} px` };
    } else {
      if (grows) for (const p of background) if (p.box.y1 >= U.y1 - t.near) moves.push({ shapeId: p.node.id, dx: 0, dy: 0, height: r1(p.box.h + total) });
      const fixed = [...new Set(off.map((e) => targets[entries.indexOf(e)]))].sort((a, b) => a - b);
      fix = {
        action: 'spacing',
        shapeId: unit.id,
        ...(grows ? { height: r1(U.h + total) } : {}),
        values: [...new Set(targets.map(r1))].sort((a, b) => a - b),
        ...(moves.length ? { moves } : {}),
        text: many ? 'Use a spacing scale such as 8, 16, 24 and 32 px' : `Use multiples of ${t.grid} px: ${list(fixed)} px`,
      };
    }

    const offValues = [...new Set(off.map((e) => r1(e.g)))].sort((a, b) => a - b);
    const far = (g) => Math.abs(g - Math.round(g / t.grid) * t.grid);
    ctx.report({
      rule: 'Q-4',
      variant: many ? 'rhythm' : 'grid',
      level: 'hint',
      unitLevel: false,
      shapes: c.slice(0, 12).map((m) => m.info),
      container: info,
      ownerIds: [unit.id],
      measured: {
        kind: many ? 'rhythm' : 'grid',
        k,
        gaps: groups.map(r1),
        column: raw.map((e) => r1(e.g)),
        targets: targets.map(r1),
        offGrid: offValues,
        grid: t.grid,
      },
      limit: many ? limit : t.grid,
      excess: many ? r2((k - limit) / limit) : r2(Math.max(...off.map((e) => far(e.g))) / t.grid),
      keyNumbers: { lengths: many ? groups : off.map((e) => e.g) },
      message: many
        ? `"${name}" uses ${k} vertical gaps: ${list(groups)} px`
        : `"${name}" has ${offValues.length > 1 ? 'vertical gaps' : 'a vertical gap'} off the ${t.grid} px grid: ${list(offValues)} px`,
      fix,
    });
  }
}

export const q4 = {
  id: 'Q-4',
  name: 'Spacing rhythm',
  levels: ['hint'],
  need: ['text', 'textBounds', 'layout'],
  siblings: false,
  run,
};
