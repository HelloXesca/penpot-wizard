// R-2 Text close to a library style (SRS-26 FR-1.2, FR-5.2). Pure; runs in the panel. `ctx.options.reuse.typographies`:
// the text styles of this file and the connected libraries, in FR-1.4 order (utils/reuseAssets.js).
import { actionFor, textStyleUnavailable } from '../../utils/fixActions';
import { safeName } from '../../utils/selectionContext';
import { STYLE_FIELDS, STYLE_KEYS, STYLE_TOKENS, differing } from '../../utils/textStyle';
import { boundTo, insideCopy } from './componentParts';
import { fmt, labelOf } from './shared';

const CLOSE_BY = ['fontFamily', 'fontWeight', 'fontStyle'];

const assetOf = ({ type, id, libraryId, libraryName, local, name, value }) => ({
  type, id, libraryId, libraryName: safeName(libraryName), local, name: safeName(name), value,
});

/** The texts that are close to a style, each with the closest ones. B-5 leaves these to R-2. */
export function nearStyleTexts(ctx) {
  const cached = ctx.cache.get('nearStyles');
  if (cached) return cached;
  const out = { found: new Map(), unread: 0 };
  ctx.cache.set('nearStyles', out);
  const styles = ctx.options.reuse?.typographies ?? [];
  if (!styles.length) return out;
  for (const info of ctx.index.order) {
    const n = info.node;
    if (n.type !== 'text' || !info.inScope || insideCopy(info) || boundTo(n, STYLE_TOKENS)) continue;
    if (n.mixed || STYLE_KEYS.some((k) => n[k] == null)) {
      out.unread += 1;
      continue;
    }
    if (styles.some((s) => !differing(n, s.value).length)) continue;
    const gap = (s) => Math.abs(Number(s.value.fontSize) - n.fontSize);
    const near = styles.filter((s) => {
      const off = differing(n, s.value);
      return !CLOSE_BY.some((k) => off.includes(k)) && gap(s) <= ctx.tol.r2.size;
    }).sort((a, b) => gap(a) - gap(b));
    if (near.length) out.found.set(n.id, { info, styles: near.filter((s) => gap(s) === gap(near[0])) });
  }
  return out;
}

const textOf = (v) => `${safeName(v.fontFamily)} ${fmt(Number(v.fontSize))}`;

/** At equal size the family and size say nothing: the values that differ. */
const differenceText = (now, style) => (Number(style.fontSize) !== now.fontSize ? '' : `: ${differing(now, style)
  .map((k) => `${STYLE_FIELDS[k].toLowerCase()} ${now[k]}, the style has ${style[k]}`).join('; ')}`);

function run(ctx) {
  const { found, unread } = nearStyleTexts(ctx);
  if (unread) ctx.skip('reuseNotChecked', unread);
  for (const { info, styles } of found.values()) {
    const [pick, ...others] = styles.map(assetOf);
    const asset = others.length ? { ...pick, choices: others } : pick;
    const n = info.node;
    const now = Object.fromEntries(STYLE_KEYS.map((k) => [k, n[k]]));
    ctx.report({
      rule: 'R-2', variant: ['style', n.fontSize, n.lineHeight, n.letterSpacing, n.textTransform].join(':'), level: 'hint', shapes: [info], unitLevel: false,
      measured: { kind: 'typography', ...now },
      limit: 0,
      excess: 0,
      fix: { action: 'use-text-style', shapeId: n.id, value: pick.name, text: `Use the text style ${pick.name}` },
      keyNumbers: {},
      message: `"${labelOf(n)}" is ${textOf(now)}. The closest library style is ${pick.name}, ${textOf(pick.value)} (${pick.libraryName})${differenceText(now, pick.value)}`,
      asset,
      action: actionFor('use-text-style', {
        targets: [{ type: 'layer', id: n.id }],
        pageId: ctx.options.reuse.pageId ?? null,
        asset,
        expects: [[now]],
        lossless: false,
        unavailable: textStyleUnavailable(),
        main: n.component === 'main',
      }),
    });
  }
}

export const r2 = {
  id: 'R-2',
  name: 'Text close to a library style',
  levels: ['hint'],
  need: ['reuse', 'text', 'tokens', 'typo'],
  reuse: true,
  run,
};
