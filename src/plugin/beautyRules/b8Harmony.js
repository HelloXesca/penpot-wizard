// B-8 Colour harmony (SRS-15 FR-15). Pure. Library and token colours do not count (D-9).
import { hsvToRgb, parseColour, rgbToHsv, toHex } from '../colourMath';
import { angle, chromatic, deviation, hueOf } from './hue';
import { ownsPair, summariesOf, unitsOf } from './parts';
import { r2 } from './shared';

const ROLES = ['page', 'screen', 'section', 'card'];

/** The dominant, chromatic, non-library colours of a unit, and its worst clashing pair that no child unit holds. */
function analyse(ctx, u) {
  const key = 'b8:' + u.id;
  if (ctx.cache.has(key)) return ctx.cache.get(key);
  const t = ctx.tol.b8;
  const area = u.info.box.w * u.info.box.h;
  const cols = [];
  for (const [hex, e] of u.info.summary.p4.col) {
    const rgb = parseColour(hex);
    if (!rgb || e.lib || e.a < t.minShare * area || !chromatic(rgb, t.minSat, t.minValue)) continue;
    cols.push({ hex, e, rgb, hue: hueOf(rgb) });
  }
  cols.sort((a, b) => (a.hex < b.hex ? -1 : 1));
  let worst = null;
  let any = 0;
  for (let i = 0; i < cols.length; i += 1) {
    for (let j = i + 1; j < cols.length; j += 1) {
      const a = cols[i];
      const b = cols[j];
      const d = angle(a.hue, b.hue);
      const dv = deviation(d);
      any = Math.max(any, dv.dev);
      if (dv.dev <= t.tol) continue;
      const dominantIn = (cs, c, hex) => {
        const e = cs.col.get(hex);
        return !!e && !e.lib && e.a >= t.minShare * c.info.box.w * c.info.box.h;
      };
      if (!ownsPair(ctx, u, (cs, c) => ROLES.includes(c.role) && dominantIn(cs, c, a.hex) && dominantIn(cs, c, b.hex))) continue;
      const sum = a.e.a + b.e.a;
      if (!worst || dv.dev > worst.dv.dev || (dv.dev === worst.dv.dev && sum > worst.sum)) worst = { a, b, d, dv, sum };
    }
  }
  const out = { cols, worst, any };
  ctx.cache.set(key, out);
  return out;
}

function run(ctx) {
  const t = ctx.tol.b8;
  summariesOf(ctx);
  for (const u of unitsOf(ctx, ROLES)) {
    const { worst } = analyse(ctx, u);
    if (!worst) continue;
    const { a, b, d, dv } = worst;
    const [small, other] = a.e.a <= b.e.a ? [a, b] : [b, a];
    const diff = ((small.hue - other.hue + 540) % 360) - 180;
    const newHue = (other.hue + (diff >= 0 ? 1 : -1) * dv.target + 720) % 360;
    const hsv = rgbToHsv(small.rgb);
    const hex = toHex(hsvToRgb({ h: newHue, s: hsv.s, v: hsv.v }));
    const hexes = [a.hex, b.hex].sort();
    ctx.report({
      rule: 'B-8',
      variant: `pair:${hexes[0]}:${hexes[1]}`,
      level: 'hint',
      shapes: [a.e.first, b.e.first],
      container: u.info,
      ownerIds: [u.id],
      unitLevel: true,
      measured: { colours: [a.hex, b.hex], hues: [a.hue, b.hue], angle: d, deviation: dv.dev, template: dv.template },
      limit: t.tol,
      excess: r2((dv.dev - t.tol) / t.tol),
      fix: { action: 'colour', shapeId: small.e.first.node.id, value: hex, text: `Turn ${small.hex} to hue ${Math.round(newHue)}° (${hex})` },
      keyNumbers: { hues: [a.hue, b.hue] },
      message: `Colours ${a.hex} and ${b.hex} in "${u.name}" are ${d}° apart, ${dv.dev}° from ${/^[aeiou]/.test(dv.template) ? 'an' : 'a'} ${dv.template} pair`,
    });
  }
}

export const b8 = {
  id: 'B-8',
  name: 'Colour harmony',
  levels: ['hint'],
  need: ['library', 'tokens'],
  siblings: false,
  run,
  unitScores(unit, ctx) {
    if (!ROLES.includes(unit.role) || !unit.info.summary.p4) return null;
    const { cols, any } = analyse(ctx, unit);
    return { hues: cols.length, worst: any };
  },
};
