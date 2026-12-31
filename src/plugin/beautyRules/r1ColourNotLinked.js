// R-1 Colour not linked (SRS-26 FR-1.2 to FR-1.4). Pure; runs in the panel. `ctx.options.reuse` holds the colours and
// tokens to compare with, in the FR-1.4 order (utils/reuseAssets.js).
import { actionFor, unavailableFor } from '../../utils/fixActions';
import { safeName } from '../../utils/selectionContext';

const PAINTS = [
  { property: 'fill', tokens: ['fill', 'all'], list: (n) => (n.fills ?? []).map((p, i) => ({ ...p, i })) },
  { property: 'stroke', tokens: ['strokeColor', 'all'], list: (n) => (n.strokes ?? []).map((s) => ({ ...s, kind: s.kind ?? 'solid' })) },
];

const bound = (node, names) => !!node.tokens && node.tokens.some((t) => names.includes(t));

const insideCopy = (info) => {
  for (let p = info; p; p = p.parent) if (p.node.component === 'copy') return true;
  return false;
};

/** How the page links its colours: token-bound colour properties and library-linked paints. */
function usage(ctx) {
  let u = ctx.cache.get('r1usage');
  if (u) return u;
  u = { tokens: 0, links: 0 };
  for (const info of ctx.index.order) {
    const n = info.node;
    for (const kind of PAINTS) {
      if (bound(n, kind.tokens)) u.tokens += 1;
      u.links += kind.list(n).filter((p) => p.refId).length;
    }
  }
  ctx.cache.set('r1usage', u);
  return u;
}

// 1e-9: 0.51 - 0.5 is a little over 0.01 in floating point
const matches = (assets, color, opacity, eps) => assets.filter((a) => a.color === color && Math.abs(a.opacity - opacity) <= eps + 1e-9);

const shown = (a) => (a.type === 'token' ? `token ${safeName(a.name)}` : `${safeName(a.name)} (${safeName(a.libraryName)})`);

const assetOf = (a) => ({
  type: a.type, id: a.id, libraryId: a.libraryId, libraryName: safeName(a.libraryName), name: safeName(a.name), value: { color: a.color, opacity: a.opacity },
});

// FR-3.2: a library colour is linked by one click; a token and (until tried) a stroke have the reason instead
function actionOf(ctx, info, expects, pick, choices) {
  const unavailable = unavailableFor(pick.type, expects.property);
  return actionFor('link-colour', {
    targets: [{ type: 'layer', id: info.node.id }],
    pageId: ctx.options.reuse.pageId ?? null,
    asset: choices.length ? { ...assetOf(pick), choices: choices.map(assetOf) } : assetOf(pick),
    lossless: true,
    expects: [[expects]],
    unavailable,
    main: info.node.component === 'main',
  });
}

function report(ctx, info, property, index, paint, pick, others, library) {
  const color = paint.color.toLowerCase();
  const asset = assetOf(pick);
  const value = color.toUpperCase();
  const expects = { property, index, color, opacity: paint.opacity, refId: null, token: false };
  const choices = pick.type === 'colour' ? others : [];
  let action = actionOf(ctx, info, expects, pick, choices);
  // D-4.2-1: with a token pick, the library colour that also fits is offered
  if (pick.type === 'token' && library.length) action = { ...action, other: actionOf(ctx, info, expects, library[0], library.slice(1)) };
  ctx.report({
    rule: 'R-1', variant: `${property}:${index}:${color}:${Math.round(paint.opacity * 100)}`, level: 'warning', shapes: [info], unitLevel: false,
    measured: { kind: 'colour', property, index, color, opacity: paint.opacity },
    limit: 0,
    excess: 0,
    fix: { action: 'link-colour', shapeId: info.node.id, value: color, text: `Link it to ${shown(pick)}` },
    keyNumbers: {},
    message: `${value} is the same as ${shown(pick)} but is not linked to it`,
    asset: choices.length ? { ...asset, choices: choices.map(assetOf) } : asset,
    action,
  });
}

function run(ctx) {
  const reuse = ctx.options.reuse;
  if (!reuse) return;
  const { colours = [], tokens = [] } = reuse;
  if (!colours.length && !tokens.length) return;
  for (const info of ctx.index.order) {
    const n = info.node;
    if (n.isPage || !info.inScope || insideCopy(info)) continue;
    if (n.mixed && n.type === 'text') { ctx.skip('reuseNotChecked'); continue; }
    for (const kind of PAINTS) {
      if (bound(n, kind.tokens)) continue;
      for (const paint of kind.list(n)) {
        if (paint.kind !== 'solid' || !paint.color) {
          if (paint.kind === 'gradient' || paint.kind === 'image') ctx.skip('reuseNotChecked');
          continue;
        }
        if (paint.refId) continue;
        const color = paint.color.toLowerCase();
        const lib = matches(colours, color, paint.opacity, ctx.tol.r1.opacity);
        const tok = matches(tokens, color, paint.opacity, ctx.tol.r1.opacity);
        if (!lib.length && !tok.length) continue;
        const u = lib.length && tok.length ? usage(ctx) : null;
        const useToken = !lib.length || (u !== null && u.tokens > u.links);
        report(ctx, info, kind.property, paint.i, paint, useToken ? tok[0] : lib[0], useToken ? [] : lib.slice(1), lib);
      }
    }
  }
}

export const r1 = {
  id: 'R-1',
  name: 'Colour not linked',
  levels: ['warning'],
  need: ['library', 'strokes', 'tokens', 'reuse'],
  reuse: true,
  run,
};
