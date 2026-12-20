// Q-9 Small targets and small text (SRS-17 FR-10). Pure.
import { cleanName, fmt, GUARD, labelOf, r1, r2 } from './shared';
import { framed, unitAbove } from './quality';

/** Target.level: a size below `w` is a warning, below `h` a hint, else nothing. */
export const level = (w, h, size) => (size < w - GUARD ? 'warning' : size < h - GUARD ? 'hint' : null);

const TARGET_NAME = /button|btn|tab(?!le)|chip|link|toggle/i;

function run(ctx) {
  const t = ctx.tol.q9;
  for (const info of ctx.index.order) {
    const n = info.node;
    if (!info.inScope || n.isPage) continue;
    if (n.type === 'text') {
      // FR-10.3: on any screen
      const s = n.fontSize;
      if (n.mixedUnknown || !Number.isFinite(s)) continue;
      const lv = level(t.textWarn, t.textHint, s);
      if (!lv) continue;
      ctx.report({
        rule: 'Q-9',
        variant: 'text',
        level: lv,
        unitLevel: false,
        shapes: [info],
        measured: { kind: 'text', fontSize: r2(s), need: t.textHint, least: t.textWarn },
        limit: t.textHint,
        excess: r2((t.textHint - s) / t.textHint),
        keyNumbers: { lengths: [s] },
        message: `"${labelOf(n)}" is ${String(r2(s))} px; use at least ${t.textHint} px`,
        fix: { action: 'font-size', shapeId: n.id, value: t.textHint, text: `Use font size ${t.textHint} px` },
      });
      continue;
    }
    // FR-10.1: targets on mobile screens
    if (info.rotated || n.unread) continue;
    const control = info.isUnit && info.unit.role === 'control';
    if (!control) {
      if (!TARGET_NAME.test(String(n.name ?? '')) || !framed(ctx, info)) continue;
      if (unitAbove(info, 'control')) continue;
    }
    if (unitAbove(info, 'icon')) continue;
    const screen = unitAbove(info, 'screen');
    if (!screen || screen.info.box.w > t.mobile + GUARD) continue;
    const w = info.box.w;
    const h = info.box.h;
    const size = Math.min(w, h);
    const lv = level(t.warn, t.hint, size);
    if (!lv) continue;
    const lowW = w < t.hint - GUARD;
    const lowH = h < t.hint - GUARD;
    const dims = [lowW ? `${fmt(w)} px wide` : null, lowH ? `${fmt(h)} px high` : null].filter(Boolean).join(' and ');
    const to = [lowW ? `${t.hint} px wide` : null, lowH ? `${t.hint} px high` : null].filter(Boolean).join(' and ');
    ctx.report({
      rule: 'Q-9',
      variant: 'target',
      level: lv,
      unitLevel: false,
      shapes: [info],
      measured: { kind: 'target', width: r1(w), height: r1(h), size: r1(size), need: t.hint, least: t.warn },
      limit: t.hint,
      excess: r2((t.hint - size) / t.hint),
      keyNumbers: { lengths: [size] },
      message: `"${cleanName(n)}" is ${dims}; tap targets need at least ${t.hint} px${lv === 'warning' ? ` (${t.warn} px at the very least)` : ''}`,
      fix: { action: 'resize', shapeId: n.id, ...(lowW ? { width: t.hint } : {}), ...(lowH ? { height: t.hint } : {}), text: `Make it ${to}` },
    });
  }
}

export const q9 = {
  id: 'Q-9',
  name: 'Small targets and text',
  levels: ['warning', 'hint'],
  need: ['text', 'strokes'],
  siblings: false,
  run,
};
