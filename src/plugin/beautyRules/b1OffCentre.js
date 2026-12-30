// B-1 Off centre (SRS-15 FR-2). Pure.
import { buttonsOf, isButtonLike, isTopAligned, textContentBox, topLine } from './containers';
import { cleanName, fmt, labelOf, moveWord, r1, r2, union } from './shared';

const EDGE_WORDS = { x: ['right of', 'left of'], y: ['below', 'above'] };

function check(ctx, { kind, container, icon, content, axes, signal, text }) {
  const t = ctx.tol.b1;
  const cNode = container.node;
  const hasLayout = !!cNode.layout;
  for (const axis of ['x', 'y']) {
    if (axes && !axes[axis]) continue;
    let c0;
    let c1;
    let source = 'box';
    let filled = false; // a top-aligned label whose box fills the button: the gap below is no intent
    if (kind === 'flex' || kind === 'icon') {
      const u = union(content.map((c) => c.box));
      [c0, c1] = axis === 'x' ? [u.x0, u.x1] : [u.y0, u.y1];
    } else {
      const tb = textContentBox(text.node);
      const iv = tb[axis] ?? (axis === 'y' ? topLine(text.node) : null);
      if (!iv) {
        if (!ctx.cache.get('textUnknown:' + text.node.id)) {
          ctx.cache.set('textUnknown:' + text.node.id, true);
          ctx.skip('textUnknown');
        }
        continue;
      }
      source = tb.source;
      [c0, c1] = iv;
      const n = text.node;
      // one line, top aligned by default, in a box as high as the button: nobody chose that place
      filled = axis === 'y' && !icon && n.growType === 'fixed' && isTopAligned(n) && isButtonLike(cNode)
        && Math.abs(text.box.y0 - container.box.y0) <= t.minPx && Math.abs(text.box.y1 - container.box.y1) <= t.minPx
        && c1 - c0 < 1.5 * n.fontSize * (n.lineHeight ?? 1.2);
      if (icon) {
        c0 = Math.min(c0, axis === 'x' ? icon.box.x0 : icon.box.y0);
        c1 = Math.max(c1, axis === 'x' ? icon.box.x1 : icon.box.y1);
      }
    }
    const k0 = axis === 'x' ? container.box.x0 : container.box.y0;
    const k1 = axis === 'x' ? container.box.x1 : container.box.y1;
    const l = c0 - k0;
    const r = k1 - c1;
    const size = k1 - k0;
    const tol = Math.max(t.minPx, (kind === 'icon' ? t.iconFrac : axis === 'x' ? t.hFrac : t.vFrac) * size);
    const band = kind === 'flex' || kind === 'icon' || signal ? t.bandSignal : t.bandPlain;
    if (!(l >= 0 && r >= 0 && Math.abs(l - r) > tol && (filled || (l <= band * r && r <= band * l)))) continue;
    const d = (l - r) / 2;
    const move = r1(-d);
    const dir = EDGE_WORDS[axis][d > 0 ? 0 : 1];
    const shapes = kind === 'flex' || kind === 'icon' ? content.slice(0, 6) : [text, ...(icon ? [icon] : [])].sort((a, b) => a.index - b.index);
    const who = kind === 'icon' ? 'The glyph' : kind === 'flex' && content.length > 1 ? 'The content' : `"${labelOf((kind === 'flex' ? content[0] : text).node)}"`;
    const cName = cleanName(cNode);
    const measured = { axis, gaps: [r1(l), r1(r)], offset: r1(Math.abs(d)), tol: r1(tol), band, kind, contentBox: source };
    let fix;
    if (kind === 'icon') {
      const mv = axis === 'x' ? { dx: move } : { dy: move };
      fix = {
        action: 'move',
        shapeId: content[0].node.id,
        ...mv,
        moves: content.map((m) => ({ shapeId: m.node.id, dx: mv.dx ?? 0, dy: mv.dy ?? 0 })),
        text: `Move the glyph ${fmt(Math.abs(d))} px ${moveWord(mv.dx, mv.dy)}`,
      };
    } else if (kind === 'flex') {
      const [pa, pb] = axis === 'x' ? ['paddingLeft', 'paddingRight'] : ['paddingTop', 'paddingBottom'];
      const a = cNode[pa];
      const b = cNode[pb];
      if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) <= ctx.tol.eps) continue;
      fix = {
        action: 'padding',
        shapeId: cNode.id,
        value: r1((a + b) / 2),
        [axis === 'x' ? 'dx' : 'dy']: move,
        text: `Make the ${axis === 'x' ? 'left and right' : 'top and bottom'} paddings equal (now ${fmt(a)} and ${fmt(b)} px)`,
      };
    } else {
      const mv = axis === 'x' ? { dx: move } : { dy: move };
      const movers = icon ? [text, icon] : [text];
      fix = {
        action: 'move',
        shapeId: text.node.id,
        ...mv,
        text:
          `Move ${icon ? 'them' : 'it'} ${fmt(Math.abs(d))} px ${moveWord(mv.dx, mv.dy)}` +
          (filled ? ', or set the text\'s vertical alignment to centre' : '') +
          (!hasLayout && (cNode.type === 'board' || cNode.type === 'group')
            ? ` or give "${cName}" a flex layout with centred items`
            : ''),
      };
      if (icon) fix.moves = movers.map((m) => ({ shapeId: m.node.id, dx: mv.dx ?? 0, dy: mv.dy ?? 0 }));
    }
    ctx.report({
      rule: 'B-1',
      variant: axis,
      level: 'warning',
      shapes,
      container,
      measured,
      limit: r1(tol),
      excess: r2((Math.abs(l - r) - tol) / tol),
      fix,
      keyNumbers: { lengths: [d] },
      message: `${who} is ${fmt(Math.abs(d))} px ${dir} centre in "${cName}"`,
    });
  }
}

export const b1 = {
  id: 'B-1',
  name: 'Off centre',
  levels: ['warning'],
  need: ['text', 'textBounds', 'layout', 'component'],
  siblings: false,
  run(ctx) {
    for (const info of ctx.index.order) {
      const c = info.container;
      if (c && info.inScope && !info.rotated) {
        if (c.kind === 'flex') check(ctx, { kind: 'flex', container: info, content: c.content, axes: c.axes });
        else check(ctx, { kind: 'box', container: info, text: c.text, icon: c.icon, signal: c.signal });
      }
      if (info.isUnit && info.unit.role === 'icon' && info.node.type === 'board' && info.inScope && !info.rotated && info.children.length) {
        check(ctx, { kind: 'icon', container: info, content: info.children });
      }
      if (!info.children.length) continue;
      for (const p of buttonsOf(ctx, info)) {
        if (p.text.inScope) check(ctx, { kind: 'sibling', container: p.box, text: p.text, icon: null, signal: p.signal });
      }
    }
  },
};
