// R-6 Value has a token (SRS-26 FR-1.2, FR-5.5). Pure; runs in the panel. `ctx.options.reuse.valueTokens`: the tokens of
// the active sets with a number, in set order (utils/reuseAssets.js).
import { actionFor, tokenUnavailable } from '../../utils/fixActions';
import { safeName } from '../../utils/selectionContext';
import { TOKEN_LABELS, TOKEN_PROPS, typesOf } from '../../utils/tokenProps';
import { boundTo, insideCopy } from './componentParts';
import { fmt } from './shared';

/** The value of a property, or null where the layer has none. A radius only with four equal corners. */
function valueOf(n, property) {
  if (property === 'radius') return n.cornersDiffer ? null : n.borderRadius;
  if (property === 'fontSize') return n.type === 'text' ? n.fontSize : null;
  if (property === 'strokeWidth') return n.strokes?.length === 1 ? n.strokes[0].width : null;
  return n.layout ? n[property] : null;
}

/** The token types the page already applies to something; `used`: the read found one outside a selection. */
const typesInUse = (ctx, tokens) => new Set([...ctx.index.order.flatMap((info) => typesOf(info.node.tokens)),
  ...tokens.filter((t) => t.used).map((t) => t.tokenType)]);

const assetOf = (t) => ({
  type: 'token', id: t.id, libraryId: t.libraryId, libraryName: t.libraryName, name: safeName(t.name),
  value: { type: t.tokenType, value: t.value }, ...(t.themed ? { themed: true } : {}),
});

function report(ctx, info, property, value, found) {
  const { type } = TOKEN_PROPS[property];
  const [pick, ...others] = found.map(assetOf);
  const asset = others.length ? { ...pick, choices: others } : pick;
  const n = info.node;
  ctx.report({
    rule: 'R-6', variant: `${property}:${value}`, level: 'hint', shapes: [info], unitLevel: false,
    measured: { kind: 'token', property, value },
    limit: 0,
    excess: 0,
    fix: { action: 'use-token', shapeId: n.id, value, text: `Use the token ${pick.name}` },
    keyNumbers: {},
    message: `${TOKEN_LABELS[property]} ${fmt(value)} has a token: ${pick.name}`,
    asset,
    action: actionFor('use-token', {
      targets: [{ type: 'layer', id: n.id }],
      pageId: ctx.options.reuse.pageId ?? null,
      asset,
      expects: [[{ property, value }]],
      lossless: !pick.themed,
      unavailable: tokenUnavailable(type),
      main: n.component === 'main',
    }),
  });
}

function run(ctx) {
  const tokens = ctx.options.reuse?.valueTokens ?? [];
  if (!tokens.length) return;
  const used = typesInUse(ctx, tokens);
  if (!used.size) return;
  for (const info of ctx.index.order) {
    const n = info.node;
    if (n.isPage || !info.inScope || insideCopy(info) || (n.mixed && n.type === 'text')) continue;
    for (const [property, { type, attrs, also = [] }] of Object.entries(TOKEN_PROPS)) {
      // `also`: a typography token sets the font size too
      if (!used.has(type) || boundTo(n, [...attrs, ...also, 'all'])) continue;
      const value = valueOf(n, property);
      if (!(value > 0)) continue;
      const found = tokens.filter((t) => t.tokenType === type && Math.abs(t.value - value) <= ctx.tol.r6.value);
      // a name in two active sets is offered once
      if (found.length) report(ctx, info, property, value, found.filter((t, i) => found.findIndex((o) => o.name === t.name) === i));
    }
  }
}

export const r6 = {
  id: 'R-6',
  name: 'Value has a token',
  levels: ['hint'],
  need: ['reuse', 'tokens', 'tokenUse', 'radius', 'layout', 'text', 'strokes'],
  reuse: true,
  run,
};
