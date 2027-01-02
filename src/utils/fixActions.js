// SRS-26 FR-3: the fix action contract as the panel sees it: fields, labels, result and preview texts. Pure.
import { assetLabel } from './reuseIgnore';
import { replacePreview } from './replacePreview';
import { STYLE_FIELDS, differing } from './textStyle';
import { TOKEN_LABELS } from './tokenProps';
import { safeName } from './selectionContext';

/** D-4.2-5: the button of a stroke waits for the trial in Penpot (e2e step `link-stroke`). */
export const STROKE_FIX = true;

/** SRS-26 P-4: the button of a token value, one switch per type. On since the trial in Penpot (TR-1). */
export const TOKEN_FIX = { borderRadius: true, spacing: true, fontSizes: true, borderWidth: true };

/** SRS-26 P-4: the button of a text style. On since the trial in Penpot (TR-2). */
export const TEXT_STYLE_FIX = { on: true };

/** SRS-25 FR-6.3: the buttons of a library asset, per field and type. On since the trials U-9 and T-4a. */
export const ASSET_FIX = {
  name: { component: true, colour: true, typography: true, variantSet: true },
  path: { component: true, colour: true, typography: true, variantSet: true },
};

/** D-4.2-1, D-4.2-5: why there is no button. */
export const UNAVAILABLE = Object.freeze({
  token: 'A token cannot be linked with one undo step yet.',
  stroke: 'Linking a stroke is not tested yet.',
  tokenValue: 'Using a token here is not tested yet.',
  textStyle: 'Changing a text style here is not tested yet.',
  main: 'This part is a main component.',
  holdsMain: 'This part holds a main component.',
  locked: 'This part is locked.',
  rotated: 'This part is rotated or flipped.',
  grid: 'This part sits in a grid layout, where a replacement would move the other layers.',
  pointedAt: 'An interaction elsewhere on the page points at this part.',
  gone: 'The component was not found. Check again.',
  asset: 'Renaming this from the plugin is not tested yet.',
});

export const unavailableFor = (assetType, property, strokeFix = STROKE_FIX) => {
  if (assetType === 'token') return UNAVAILABLE.token;
  return property === 'stroke' && !strokeFix ? UNAVAILABLE.stroke : null;
};

export const tokenUnavailable = (type) => (TOKEN_FIX[type] ? null : UNAVAILABLE.tokenValue);

export const textStyleUnavailable = () => (TEXT_STYLE_FIX.on ? null : UNAVAILABLE.textStyle);

/** FR-3.11: the most targets of one click. */
export const LIMITS = {
  'link-colour': 100, 'use-token': 100, 'use-text-style': 100, 'replace-with-component': 20, 'rename-asset': 20, 'move-asset-folder': 20,
};

/** SRS-26 FR-1.6: the Reuse findings one check lists. A count of a check that reached it is "300+" at most, never "all". */
export const REUSE_MAX = 300;

const cutNumber = (n) => `${Math.min(n, REUSE_MAX)}+`;

/** The count of listed places; `capped` marks the ones of a check that was cut. */
export function placesText(items) {
  const capped = items.filter((f) => f.capped).length;
  return capped ? `${items.length - Math.max(0, capped - REUSE_MAX)}+` : String(items.length);
}

const listed = (items) => `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

const UNDO = 'To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac).';

// expects hold the names as Penpot has them: they are cleaned here, where they are shown
const pathName = (path, name) => safeName(path ? `${path} / ${name}` : name);
const renamed = (e) => (e.field === 'name' ? pathName(e.path, e.to) : pathName(e.to, e.name));

/** SRS-25 FR-6.3: the words both asset kinds share; `change` is the line of the preview for one asset. */
const assetTexts = (verb, progress, done, one, change) => ({
  verb,
  to: 'to',
  progress,
  legend: '',
  done,
  noun: ['asset', 'assets'],
  one: (_asset, e) => one(e),
  all: (n) => `${verb} all ${n}`,
  first: (m, n) => `${verb} the first ${m} of ${n}`,
  args: () => ({}),
  // one name says which asset; more say how many
  accessible: ({ label, targets, total, expects }) => (targets.length === 1 && !total
    ? `${label}: ${pathName(expects[0][0].path, expects[0][0].name)}` : `${label} assets`),
  preview: (action, _asset, _read, _seen, check) => {
    const list = action.expects.map(([e]) => e);
    const after = list.map((e) => `${e.assetType}:${renamed(e)}`);
    const twice = list.filter((e, i) => e.taken || after.indexOf(after[i]) !== after.lastIndexOf(after[i]));
    return {
      changes: [
        ...list.map((e) => change(e, list.length > 1)),
        ...new Set(twice.map((e) => `Another asset is also named ${renamed(e)}.`)),
      ],
      stays: [
        'Ids, values and the layers that use them stay.',
        list.some((e) => e.assetType === 'component') && 'A main and its copies that still have its name get the new layer name. Copies renamed by hand keep theirs.',
        list.some((e) => e.variantSet) && 'The whole variant set changes.',
      ].filter(Boolean),
      lost: 'Nothing is lost',
      effects: 'Every file that uses this library gets the change.',
      ...(check && !check.fixed?.length ? { blocked: 'It changed since the check. Check again.' } : {}),
    };
  },
});

export const KIND_TEXTS = {
  'rename-asset': assetTexts('Rename', 'Renaming…', 'Renamed', (e) => `Rename to ${renamed(e)}`,
    (e) => `Name: ${pathName(e.path, e.name)} to ${renamed(e)}`),
  'move-asset-folder': assetTexts('Move', 'Moving…', 'Moved', (e) => `Move to ${safeName(e.to)}`,
    (e, many) => `${many ? `${safeName(e.name)}: folder` : 'Folder:'} ${safeName(e.path) || 'none'} to ${safeName(e.to)}`),
  'link-colour': {
    verb: 'Link',
    to: 'to',
    progress: 'Linking…',
    legend: 'Link to',
    done: 'Linked',
    noun: ['layer', 'layers'],
    one: (a) => `Link to ${a.type === 'token' ? 'token ' : ''}${a.name}`,
    all: (n) => `Link all ${n}`,
    first: (m, n) => `Link the first ${m} of ${n}`,
    args: (a) => ({ colorId: a.id, ...(a.libraryId ? { libraryId: a.libraryId } : {}) }),
    // FR-3.4: changes, stays, lost
    preview: (action, asset) => {
      const colour = asset.value.color.toUpperCase();
      const paints = action.expects.flat();
      const rest = [
        paints.some((e) => e.property === 'stroke') && 'the stroke width',
        paints.some((e) => e.property !== 'stroke') && 'the other fills',
      ].filter(Boolean);
      // B-9: the layer has another colour, which the link replaces
      const old = paints.find((e) => e.color.toUpperCase() !== colour)?.color.toUpperCase();
      return old
        ? { changes: `Colour: ${old} to ${colour}, linked to ${assetLabel(asset)}`, stays: `${listed(['The opacity', ...rest])} stay.`, lost: [`The colour ${old}.`] }
        : { changes: `Link: ${colour} to ${assetLabel(asset)}`, stays: `${listed(['The colour', 'its opacity', ...rest])} stay.`, lost: 'Nothing is lost' };
    },
  },
  'use-token': {
    verb: 'Link',
    to: 'to',
    progress: 'Linking…',
    legend: 'Use token',
    done: 'Linked',
    noun: ['layer', 'layers'],
    one: (a) => `Use token ${a.name}`,
    all: (n) => `Link all ${n}`,
    first: (m, n) => `Link the first ${m} of ${n}`,
    args: (a) => ({ tokenId: a.id }),
    // said when the page changed during the wait: the token could not be taken off
    left: 'The token may be on it.',
    preview: (action, asset) => {
      const values = [...new Set(action.expects.flat().map((e) => `${TOKEN_LABELS[e.property].toLowerCase()} ${e.value}`))];
      return {
        changes: `Token ${asset.name} on ${values.join(', ')}`,
        stays: `The value stays ${asset.value.value}.`,
        lost: asset.themed ? 'Nothing now. The value can change when the theme changes.' : 'Nothing is lost',
      };
    },
  },
  'use-text-style': {
    verb: 'Change',
    to: 'to',
    progress: 'Changing…',
    legend: 'Text style',
    done: 'Changed',
    noun: ['text', 'texts'],
    one: (a) => `Use ${a.name}`,
    all: (n) => `Change all ${n}`,
    first: (m, n) => `Change the first ${m} of ${n}`,
    args: (a) => ({ typographyId: a.id, ...(a.libraryId ? { libraryId: a.libraryId } : {}) }),
    preview: (action, asset) => ({
      changes: [...new Set(action.expects.flat().flatMap((e) => differing(e, asset.value)
        .map((k) => `${STYLE_FIELDS[k]}: ${e[k]} to ${asset.value[k]}`)))],
      stays: 'Content, colour, alignment and position stay.',
      // a list takes the "What is lost" heading
      lost: ['The values above. The text may wrap differently.'],
    }),
  },
  'replace-with-component': {
    verb: 'Replace',
    to: 'with',
    progress: 'Replacing…',
    legend: 'Replace with',
    done: 'Replaced',
    noun: ['part', 'parts'],
    // said when the page changed during the wait: what was placed could not be taken back
    left: 'An extra instance may be there.',
    failed: (n) => `The instance did not come out as the part, so ${n} ${n.startsWith('1 ') ? 'was left as it was' : 'were left as they were'}.`,
    one: (a) => `Replace with ${a.name}`,
    all: (n) => `Replace all ${n}`,
    first: (m, n) => `Replace the first ${m} of ${n}`,
    args: () => ({}),
    preview: (action, asset, _read, seen) => replacePreview(action, asset, seen),
    // R-5: the same change, said as going back
    wordings: {
      'link-back': {
        verb: 'Link',
        to: 'back to',
        progress: 'Linking…',
        done: 'Linked back',
        one: (a) => `Link back to ${a.name}`,
        all: (n) => `Link back all ${n}`,
        first: (m, n) => `Link back the first ${m} of ${n}`,
      },
    },
  },
};

/** The words of an action: those of its kind, changed by its wording when it has one. */
export const textsOf = ({ kind, wording }) => ({ ...KIND_TEXTS[kind], ...KIND_TEXTS[kind].wordings?.[wording] });

/** For SRS-25 and test kinds. */
export const registerKindTexts = (kind, texts) => {
  KIND_TEXTS[kind] = texts;
};

const countOf = (kind, n) => `${n} ${KIND_TEXTS[kind].noun[n === 1 ? 0 : 1]}`;

/** FR-3.2: the fields of a fix action. `expects` is parallel to `targets`. */
export function actionFor(kind, { targets, pageId = null, asset = null, lossless, expects, unavailable = null, other = null, main = false, total, cut = false, wording }) {
  if (new Set(targets.map((t) => t.type)).size > 1) throw new Error('One fix never mixes target types');
  const count = total ?? targets.length;
  const texts = textsOf({ kind, wording });
  return Object.freeze({
    kind,
    label: count > 1
      ? (cut || count > targets.length ? texts.first(targets.length, cut ? cutNumber(count) : count) : texts.all(count))
      : texts.one(asset, expects[0]?.[0]),
    targets,
    pageId,
    asset,
    lossless,
    expects,
    unavailable,
    ...(other ? { other } : {}),
    ...(main ? { main } : {}),
    ...(total ? { total } : {}),
    ...(wording ? { wording } : {}),
    ...(cut ? { cut } : {}),
  });
}

const assetKey = (a) => (a ? `${a.type}:${a.libraryId}:${a.id}` : '');

/** Tells two actions apart, for "this one is running". */
export const actionId = (a) => `${a.kind}|${assetKey(a.asset)}|${a.targets.map((t) => t.id).join(',')}`;

/**
 * FR-3.11: one action for the findings of one rule, level and asset, in list order. A layer is one target, with every
 * paint of it that the findings name. Findings without a button are left out; with none left the action says why.
 */
export function bulkAction(findings) {
  const with_ = findings.filter((f) => f.action);
  if (!with_.length) return null;
  const first = with_[0];
  if (with_.some((f) => f.rule !== first.rule || f.level !== first.level || assetKey(f.asset) !== assetKey(first.asset))) {
    throw new Error('A bulk fix uses one rule, level and asset');
  }
  const usable = with_.filter((f) => !f.action.unavailable);
  if (!usable.length) {
    // D-4.2-1: the other asset the single cards offer is offered for the group too
    const others = with_.filter((f) => f.action.other);
    const alike = others.filter((f) => assetKey(f.action.other.asset) === assetKey(others[0].action.other.asset));
    if (!alike.length) return first.action;
    const other = bulkAction(alike.map((f) => ({ ...f, action: f.action.other, asset: f.action.other.asset })));
    return Object.freeze({ ...first.action, other, otherLabel: otherLabel(other, new Set(with_.map((f) => f.action.targets[0]?.id)).size) });
  }
  const byId = new Map();
  for (const f of usable) {
    f.action.targets.forEach((t, i) => {
      const at = byId.get(t.id) ?? { target: t, expects: [], lossless: true, main: false };
      at.expects.push(...f.action.expects[i]);
      at.lossless = at.lossless && f.action.lossless;
      at.main = at.main || !!f.action.main;
      byId.set(t.id, at);
    });
  }
  const all = [...byId.values()];
  const limit = LIMITS[first.action.kind] ?? all.length;
  const taken = all.slice(0, limit);
  const { asset, wording } = first.action;
  // a choice is offered for several parts only when every one of them has it
  const shared = asset?.choices?.filter((c) => usable.every((f) => f.action.asset.choices?.some((o) => assetKey(o) === assetKey(c))));
  return actionFor(first.action.kind, {
    targets: taken.map((x) => x.target),
    expects: taken.map((x) => x.expects),
    pageId: first.action.pageId,
    asset: shared ? { ...asset, choices: shared } : asset,
    wording,
    lossless: taken.every((x) => x.lossless),
    main: taken.some((x) => x.main),
    // a finding that offers only its first ones still counts them all
    ...(all.length > 1 ? { total: usable.reduce((n, f) => n + Math.max(0, (f.action.total ?? 0) - f.action.targets.length), all.length) } : {}),
    cut: all.length > 1 && with_.some((f) => f.capped),
  });
}

// FR-3.11: a button that links part of the group says how many
function otherLabel(other, layers) {
  const name = `Use ${assetLabel(other.asset)} instead`;
  const n = other.targets.length;
  if (other.cut) return `${name} for the first ${n} of ${cutNumber(other.total)}`;
  if (other.total > n) return `${name} for the first ${n} of ${other.total}`;
  return n < layers ? `${name} for ${n} of ${layers}` : name;
}

/** FR-3.3: a lossy fix, or one with several choices, opens the preview first. */
export const needsPreview = (action) => !action.lossless || (action.asset?.choices?.length ?? 0) > 0;

/** FR-3.13: the name includes the layer, asset or count. The words are the kind's; a kind may have no asset. */
export function accessibleName(action, { layerName } = {}) {
  const { verb, to, accessible } = textsOf(action);
  if (accessible) return accessible(action);
  let what = layerName || countOf(action.kind, action.targets.length);
  if (action.cut) {
    what = `the first ${action.targets.length} of ${cutNumber(action.total)} ${KIND_TEXTS[action.kind].noun[1]}`;
  } else if (action.total) {
    what = action.total > action.targets.length
      ? `the first ${action.targets.length} of ${countOf(action.kind, action.total)}`
      : `all ${countOf(action.kind, action.total)}`;
  }
  return [verb, what, ...(action.asset ? [to, assetLabel(action.asset)] : [])].join(' ');
}

const REFUSALS = {
  turn: () => 'Wait for the agent to finish',
  busy: () => 'Another fix is running',
  move: () => 'Wait for the move to finish',
  page: ({ pageName }) => `Open page ${pageName} to fix this`,
  foreign: ({ libraryName }) => `This belongs to ${libraryName ?? 'another file'}. Open that file to change it.`,
};

/** FR-3.7: why a fix cannot run. */
export const refusalText = (code, names = {}) => REFUSALS[code]?.(names) ?? 'Nothing was changed. Check again.';

const DIFFERENT = 'Nothing was changed. The design is different now. Check again.';

const LOST = 'Penpot did not answer, so it is not known if the change was made. Check again.';

/** FR-3.10: what one click did. `reply`: { fixed, skipped, failed, unknown? } or { reason }. `names.asset`: the one chosen. */
export function resultText(action, reply, names = {}) {
  const asset = names.asset ?? action.asset;
  if (reply.reason === 'lost') return LOST;
  if (reply.reason === 'asset-gone' && asset) return `Nothing was changed. ${asset.name} is no longer in ${asset.libraryName}.`;
  if (reply.reason === 'asset-changed') return DIFFERENT;
  // after a wait a reason can come with targets whose end is not known: those are said
  if (reply.reason && !reply.unknown?.length) return refusalText(reply.reason, names);
  const { fixed = [], skipped = [], failed = [], unknown = [] } = reply;
  const { done, noun, left, failed: notAsThePart } = textsOf(action);
  const total = fixed.length + skipped.length + failed.length + unknown.length;
  const unknownText = unknown.length
    ? [`It is not known if the change was made to ${countOf(action.kind, unknown.length)}.`, left, 'Check again.'].filter(Boolean).join(' ')
    : '';
  const failedText = !failed.length ? '' : notAsThePart ? notAsThePart(countOf(action.kind, failed.length))
    : `Penpot did not apply the change to ${countOf(action.kind, failed.length)}. ${failed.length === 1 ? 'It is as it was' : 'They are as they were'}. You may not have edit access.`;
  const skippedText = skipped.length
    ? `${skipped.length} changed since the check, so ${skipped.length === 1 ? 'it was' : 'they were'} left alone.`
    : '';
  if (!fixed.length) return [failedText, unknownText].filter(Boolean).join(' ') || DIFFERENT;
  if (fixed.length === total) return `${done} ${countOf(action.kind, total)}. ${UNDO}`;
  return [`${done} ${fixed.length} of ${total} ${noun[total === 1 ? 0 : 1]}.`, skippedText, failedText, unknownText].filter(Boolean).join(' ');
}

/** FR-3.4: the preview of a fresh CHECK_FIX reply, in the order it is shown. `choice` is the asset picked. */
export function previewOf(action, check, choice = action.asset) {
  // `check.preview`, `check.seen`: what the kind read now; what it says of count or effects wins
  const read = KIND_TEXTS[action.kind].preview(action, choice, check.preview, check.seen, check);
  return {
    ...read,
    usable: check.fixed?.length ?? 0,
    count: countOf(action.kind, check.fixed?.length ?? 0),
    effects: action.main ? 'This is a main component, so its copies change too.' : null,
    ...read,
  };
}
