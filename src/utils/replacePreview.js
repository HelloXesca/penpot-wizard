// SRS-26 FR-3.4, FR-3.11, FR-5.3: what a replacement would change, keep and lose, from what the preview read. Pure.
import { assetLabel } from './reuseIgnore';
import { UNAVAILABLE } from './fixActions';

const list = (tree) => (tree ? [tree, ...tree.children.flatMap(list)] : []);
const build = (layers) => layers.map((l) => l.type + l.children.length).join();
const paints = (p) => JSON.stringify((p ?? []).map((f) => [f.color, f.opacity, f.grad]));
const quoted = (names) => names.map((n) => `"${n}"`).join(', ');
const noMatch = (kind, names) => names.map((n) => `The ${kind} "${n}" has no layer of that name in the component.`);
const parts = (n) => `${n} ${n === 1 ? 'part' : 'parts'}`;
const layersText = (n) => `${n} ${n === 1 ? 'layer' : 'layers'}`;
const size = (n) => `${Math.round(n.width)} x ${Math.round(n.height)}`;

const only = (layers, name) => {
  const hits = layers.filter((l) => l.name === name);
  return hits.length === 1 ? hits[0] : null;
};

/** The layers of the part with their match in the component: the pairing the write uses. */
function pairs(part, main) {
  const from = list(part);
  const to = list(main);
  const alike = build(from) === build(to);
  return from.map((o, i) => [o, alike ? to[i] : only(from, o.name) && only(to, o.name)]);
}

/** What one part loses besides its id. */
function losses(seen) {
  const out = [];
  if (seen.part && seen.main) {
    const differ = [];
    for (const [o, n] of pairs(seen.part, seen.main)) {
      if (!n) continue;
      const image = o.type === 'image';
      if (!image && paints(o.fills) !== paints(n.fills)) differ.push(`fill of "${o.name}"`);
      if (paints(o.strokes) !== paints(n.strokes)) differ.push(`stroke of "${o.name}"`);
      if ((o.borderRadius ?? 0) !== (n.borderRadius ?? 0)) differ.push(`corner radius of "${o.name}"`);
    }
    if (differ.length) out.push(`Colours or styles that differ from the component: ${differ.join(', ')}.`);
  } else {
    out.push('It has more than 60 layers, so its colours were not compared.');
  }
  // what the plugin read with the same pairs as the write
  if (seen.settings?.length) out.push(`Settings that differ from the component: ${seen.settings.join(', ')}.`);
  const { texts = [], pictures = [], layers = [] } = seen.unmatched ?? {};
  out.push(...noMatch('text', texts), ...noMatch('picture', pictures));
  if (layers.length) out.push(`Layers with no match in the component: ${quoted(layers)}.`);
  if (seen.hidden?.length) out.push(`Hidden layers are not kept: ${quoted(seen.hidden)}.`);
  for (const name of seen.mixed) out.push(`Mixed styles inside the text "${name}".`);
  if (seen.fx) out.push(`Effects and export settings of ${layersText(seen.fx)}.`);
  if (seen.self) out.push('An interaction of the part that points at the part itself is not kept.');
  if (seen.limits?.length) out.push(`The component has a size limit that the part does not have, and it may apply to the instance: ${seen.limits.join(', ')}.`);
  if (seen.inner) out.push(`Interactions on ${layersText(seen.inner)} inside it.`);
  if (seen.topBoard && seen.comments === null) {
    out.push('Comments on this board, if any, will no longer belong to it. Undo does not bring that back.');
  } else if (seen.topBoard && seen.comments) {
    const [n, stay] = seen.comments === 1 ? ['1 comment', 'stays where it is but no longer belongs'] : [`${seen.comments} comments`, 'stay where they are but no longer belong'];
    out.push(`${n} on this board ${stay} to a board. Undo does not bring that back.`);
  }
  return out;
}

const reasonOf = (seen) => UNAVAILABLE[seen.pointedAt ? 'pointedAt' : seen.blocked];

/**
 * @param {object} asset the component chosen
 * @param {(object|null)[]} seen the plugin's `look`, one per target of the action
 * @returns the FR-3.4 parts, `blocked` (the reason when no part can be replaced), and `send`: what the click applies
 */
export function replacePreview(action, asset, seen = []) {
  const read = seen.map((s, i) => ({ s, i })).filter(({ s }) => s);
  const open = read.filter(({ s }) => !reasonOf(s));
  const out = read.filter(({ s }) => reasonOf(s));
  const name = assetLabel(asset);
  const one = action.targets.length === 1 ? open[0]?.s : null;
  const unmatched = open.some(({ s }) => s.unmatched?.texts?.length || s.unmatched?.pictures?.length);
  const flex = open.some(({ s }) => s.parent === 'flex');
  const lost = [open.length > 1 ? 'The ids of the layers, so notes or tools that point at them no longer do.' : 'The id of the layer, so notes or tools that point at it no longer do.'];
  if (one) lost.push(...losses(one));
  else for (const { s } of open) {
    const more = losses(s);
    if (more.length) lost.push(`${s.name}: ${more.join(' ')}`);
  }
  const changes = [one ? `Replace "${one.name}" with an instance of ${name}.` : `Replace ${parts(open.length)} with instances of ${name}.`];
  const sizes = open.filter(({ s }) => s.main && s.part && size(s.part) !== size(s.main)).map(({ s }) => size(s.part));
  if (sizes.length) {
    const [from, more] = [[...new Set(sizes)], sizes.length < open.length ? ` (${parts(sizes.length)})` : ''];
    changes.push(`Size: ${from.slice(0, 3).join(', ')}${from.length > 3 ? ` and ${from.length - 3} more` : ''} to ${size(open.find(({ s }) => s.main).s.main)}${more}`);
  }
  const reasons = [...new Set(out.map(({ s }) => reasonOf(s)))];
  if (out.length && open.length) changes.push(`${parts(out.length)} ${out.length === 1 ? 'is' : 'are'} left out. ${reasons.join(' ')}`);
  const effects = [
    flex ? 'Neighbours in the flex layout may move.' : null,
    open.some(({ s }) => s.inMain) ? 'This is a main component, so its copies change too.' : null,
  ].filter(Boolean).join(' ');
  let blocked = out.length && !open.length ? reasons.join(' ') : null;
  if (!read.length) blocked = 'The part is no longer there. Check again.';
  return {
    changes: blocked ? [] : changes,
    stays: blocked ? null : [
      `Text content${unmatched ? ' and image fills that have a match in the component' : ', image fills'}, position, layer order, layer name and the own interactions of the part stay.`,
      flex ? 'Its place and sizing in the flex layout stay.' : null,
    ].filter(Boolean).join(' '),
    lost: blocked ? [] : lost,
    count: blocked ? null : parts(open.length),
    effects: effects || null,
    blocked,
    usable: open.length,
    send: {
      targets: open.map(({ i }) => action.targets[i]),
      expects: open.map(({ s }) => s.expects),
      value: open[0]?.s.mainHash,
    },
  };
}
