// SRS-21: pure helpers for the Diagnosis surface view (no React, no store, no plugin import).
// Model: specs/lean/srs21/Srs21/Surface.lean, Stack.lean and Roles.lean. Boxes are px floats compared as they are,
// never rounded (R-2). The input tree is the payload of GET_FILE_TREE read with { geometry: true }.
import { findingShapeIds } from './beautySuggestions';

export const SURFACE_TOLERANCE_PX = 2; // D-2
export const BUTTON_MAX_HEIGHT_PX = 64; // Roles.lean BUTTON_MAX_H / 100
export const BUTTON_MAX_WIDTH_PX = 400; // Roles.lean BUTTON_MAX_W / 100
export const COMPONENT_SIZE_TOLERANCE_PX = 1; // FR-6.5
export const COMPONENT_MIN_SET = 3; // FR-6.5
export const CONTAINER_TYPES = Object.freeze(['rectangle', 'ellipse', 'image']);
export const SUMMARY_KINDS = Object.freeze(['text', 'shape', 'group', 'board', 'image', 'other']);
export const GENERIC_NAME_WORDS = Object.freeze([
  'Rectangle', 'Ellipse', 'Text', 'Group', 'Board', 'Path', 'Image', 'Bool', 'Union', 'Difference',
  'Intersection', 'Exclude', 'Flatten', 'Mask', 'Svg', 'Frame', 'Curve',
]);
export const FLAG_IDS = Object.freeze(['generic-name', 'hidden', 'off-screen', 'could-be-component', 'not-linked', 'copy-of-component']);
export const FLAG_LABELS = Object.freeze({
  'generic-name': 'Generic name',
  hidden: 'Hidden',
  'off-screen': 'Off screen',
  'could-be-component': 'Could be a component',
  'not-linked': 'Not linked',
  'copy-of-component': 'Copy of a component',
});
/** SRS-26 FR-4.1: the flag a layer gets from a finding of a Reuse rule. */
export const REUSE_FLAG = Object.freeze({ 'R-1': 'not-linked', 'R-3': 'copy-of-component' });

const GENERIC_NAME_RE = new RegExp('^(' + GENERIC_NAME_WORDS.join('|') + ')( \\d+)?$');

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// ---- Geometry primitives ----

/** The node's box when its four fields are finite numbers, else null. Same object, no copy. */
export function boxOf(node) {
  const b = node?.box;
  if (b && typeof b === 'object' && isNum(b.x) && isNum(b.y) && isNum(b.width) && isNum(b.height)) return b;
  return null;
}

/** FR-3.1: parent box p encloses child box c within t px on every side. */
export function encloses(p, c, t = SURFACE_TOLERANCE_PX) {
  return (
    p.x - t <= c.x &&
    c.x + c.width <= p.x + p.width + t &&
    p.y - t <= c.y &&
    c.y + c.height <= p.y + p.height + t
  );
}

export function area(box) {
  return box.width * box.height;
}

/** Surface.lean keyLt: smaller area first; equal area, lower z first. a, b are { box, z }. */
export function keyLt(a, b) {
  const aa = area(a.box);
  const ab = area(b.box);
  return aa < ab || (aa === ab && a.z < b.z);
}

/** A-7: strict overlap. */
export function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// ---- Stacked containers (FR-3.8, D-8) ----

/** Stack.lean `stacked`: each box encloses the other within t. */
export function stacked(a, b, t = SURFACE_TOLERANCE_PX) {
  return encloses(a, b, t) && encloses(b, a, t);
}

/**
 * Stack.lean `topOf`: for each item the index of its stack's top, or -1 for an item that is not a
 * container with a box. items are in SRS-19 order (index 0 = top-most). Each container joins the first
 * existing stack (in creation order) whose top it is stacked with, else it starts a new stack.
 * Quadratic in the sibling count at most (NFR-3).
 */
export function pickStacks(items, t = SURFACE_TOLERANCE_PX) {
  const top = new Array(items.length).fill(-1);
  const tops = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!(item.container === true && item.box)) continue;
    let found = -1;
    for (const j of tops) {
      if (stacked(items[j].box, item.box, t)) {
        found = j;
        break;
      }
    }
    if (found === -1) {
      tops.push(i);
      top[i] = i;
    } else {
      top[i] = found;
    }
  }
  return top;
}

// ---- Surface parent rule ----

/**
 * Surface.lean `parent`: for each item the index of its surface parent, or -1.
 * items[i] = { box | null, z, container }. Quadratic in the sibling count (NFR-3).
 */
export function pickSurfaceParents(items, t = SURFACE_TOLERANCE_PX) {
  const cands = [];
  for (let j = 0; j < items.length; j += 1) if (items[j].container === true && items[j].box) cands.push(j);
  return items.map((item, i) => {
    if (!item.box) return -1;
    let best = -1;
    for (const j of cands) {
      if (j === i) continue;
      if (encloses(items[j].box, item.box, t) && keyLt(item, items[j])) {
        if (best === -1 || keyLt(items[j], items[best])) best = j;
      }
    }
    return best;
  });
}

/** FR-3.2, A-3: can this layer be a surface parent. parentBox is the real parent's box or null. */
export function isContainer(node, parentBox, t = SURFACE_TOLERANCE_PX) {
  if (!CONTAINER_TYPES.includes(node.type)) return false;
  if (!(node.paint === true || node.type === 'image')) return false;
  if (node.hidden === true) return false;
  if (node.component || node.isMainComponent === true) return false; // FR-3.2, D-1: instances are never containers
  const box = boxOf(node);
  if (!box) return false;
  return !(parentBox && encloses(box, parentBox, t));
}

/** Items for pickSurfaceParents; children are in SRS-19 order (top-most first), so index 0 has the highest z. */
export function siblingItems(children, parentBox, t = SURFACE_TOLERANCE_PX) {
  return children.map((n, i) => ({
    box: boxOf(n),
    z: children.length - 1 - i,
    container: isContainer(n, parentBox, t),
  }));
}

// ---- Kinds, roles, summary ----

/** A-4, A-5: one of SUMMARY_KINDS. 'shape' is Kind.container in Roles.lean. */
export function kindOf(node, container) {
  if (node.type === 'text') return 'text';
  if (node.type === 'image') return 'image';
  if (container && (node.type === 'rectangle' || node.type === 'ellipse')) return 'shape';
  if (node.type === 'group') return 'group';
  if (node.type === 'board') return 'board';
  return 'other';
}

/** Roles.lean `role` in px. */
export function roleOf(box, container, kidKinds) {
  if (!container || !box) return null;
  if (
    kidKinds.length === 1 &&
    kidKinds[0] === 'text' &&
    box.height <= BUTTON_MAX_HEIGHT_PX &&
    box.width <= BUTTON_MAX_WIDTH_PX
  ) {
    return 'button';
  }
  if (kidKinds.length >= 2 && kidKinds.includes('text')) return 'card';
  return kidKinds.length > 0 ? 'area' : null;
}

/** FR-4.2, FR-4.3, FR-7.3, A-4: the parts of a screen summary; `kind` tints the count (null = untinted). */
export function summaryParts({ layers, counts, stacked: stackedCount, loose }) {
  if (!(layers > 0)) return [];
  const word = (n, one, many) => (n === 1 ? one : many);
  const parts = [{ n: layers, word: word(layers, 'layer', 'layers'), kind: null }];
  const add = (kind, n, one, many) => n && parts.push({ n, word: word(n, one, many), kind });
  add('text', counts.text, 'text', 'texts');
  add('shape', counts.shape, 'shape', 'shapes');
  add('group', counts.group, 'group', 'groups');
  add('board', counts.board, 'board', 'boards');
  add('image', counts.image, 'image', 'images');
  add('other', counts.other, 'other', 'other');
  if (stackedCount) parts.push({ n: stackedCount, word: 'stacked', kind: null });
  if (loose) parts.push({ n: loose, word: 'loose', kind: null });
  return parts;
}

/** FR-4.2, FR-4.3, A-4: the one-line summary of a screen, or null when it has no layers. */
export function summaryText(input) {
  const parts = summaryParts(input);
  return parts.length ? parts.map((p) => `${p.n} ${p.word}`).join(' \u00b7 ') : null;
}

// ---- Flags ----

/** A-6: exact, case sensitive, no trimming. */
export function isGenericName(name) {
  return typeof name === 'string' && GENERIC_NAME_RE.test(name);
}

export function flagsLabel(flagIds) {
  if (!flagIds) return '';
  return FLAG_IDS.filter((id) => flagIds.includes(id))
    .map((id) => FLAG_LABELS[id])
    .join('; ');
}

/** FR-3.9: the layer ids go-to selects for a row (all members of a stack, top first). */
export function focusIdsOf(node) {
  return node.focusIds ?? [node.id];
}

/** FR-3.9: the flags shown on a row: the node's own and those of its other stack members, in FLAG_IDS order. */
export function rowFlags(node, flags) {
  if (!node || !flags) return [];
  const seen = new Set(flags.get(node.id) ?? []);
  for (const m of node.stackMembers ?? []) for (const f of flags.get(m.id) ?? []) seen.add(f);
  return FLAG_IDS.filter((id) => seen.has(id));
}

/** SRS-26 FR-4.1: while a selection is checked the other layers keep the flags of the page check. */
export function heldFlags(held, next, checked) {
  if (!held || held.pageId !== next.pageId) return next;
  const ids = new Set(checked);
  return { pageId: next.pageId, findings: [...held.findings.filter((f) => !ids.has(f.shapes?.[0]?.id)), ...next.findings] };
}

/** SRS-26 FR-4.1: layer id -> Reuse flag ids of the findings. */
export function reuseFlags(findings) {
  const flags = new Map();
  for (const f of findings) {
    const flag = REUSE_FLAG[f.rule];
    if (!flag) continue;
    for (const id of findingShapeIds(f)) flags.set(id, [...new Set([...(flags.get(id) ?? []), flag])]);
  }
  return flags;
}

/** A new Map with both; a copy of a component is no longer a part that could become one (FR-1.7). */
export function mergeFlags(flags, extra) {
  const out = new Map(flags);
  for (const [id, add] of extra) {
    const own = (out.get(id) ?? []).filter((f) => !(f === 'could-be-component' && add.includes('copy-of-component')));
    out.set(id, [...own, ...add]);
  }
  return out;
}

const sizeMatch = (a, b) =>
  Math.abs(a.width - b.width) <= COMPONENT_SIZE_TOLERANCE_PX &&
  Math.abs(a.height - b.height) <= COMPONENT_SIZE_TOLERANCE_PX;

/** FR-6.5, A-8: ids that are in a set of three or more mutually matching candidates of one screen. */
export function componentCandidatesFlagged(cands) {
  const flagged = new Set();
  const buckets = new Map();
  for (const c of cands) {
    const key = c.type + '|' + c.sig;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(c);
  }
  for (const bucket of buckets.values()) {
    if (bucket.length < COMPONENT_MIN_SET) continue;
    const b = [...bucket].sort((p, q) => p.width - q.width);
    for (let i = 0; i < b.length; i += 1) {
      const x = b[i];
      const near = [];
      let found = false;
      const visit = (y) => {
        if (!sizeMatch(x, y)) return;
        if (near.some((z) => sizeMatch(y, z))) {
          found = true;
          return;
        }
        near.push(y);
      };
      for (let j = i - 1; j >= 0 && !found && x.width - b[j].width <= COMPONENT_SIZE_TOLERANCE_PX; j -= 1) visit(b[j]);
      for (let j = i + 1; j < b.length && !found && b[j].width - x.width <= COMPONENT_SIZE_TOLERANCE_PX; j += 1) visit(b[j]);
      if (found) flagged.add(x.id);
    }
  }
  return flagged;
}

// ---- The surface view ----

const newScreen = (box) => ({
  box,
  acc: { layers: 0, counts: { text: 0, shape: 0, group: 0, board: 0, image: 0, other: 0 }, stacked: 0, loose: 0 },
  cands: [],
});

/**
 * A-3, A-4, A-7 to A-11: a NEW tree (the input is not changed) where layers nest under the surface
 * container that encloses them, plus a Map layerId -> flag ids. Summary, off-screen and could-be-component
 * need a tree read with geometry.
 */
export function buildSurfaceView(tree, { tolerance = SURFACE_TOLERANCE_PX } = {}) {
  if (tree == null) return { tree: { pages: [] }, flags: new Map() };
  const geometry = tree.geometry === true;
  const flags = new Map();
  const addFlag = (id, flag) => {
    const list = flags.get(id);
    if (list) list.push(flag);
    else flags.set(id, [flag]);
  };

  const convertChildren = (realKids, outParent, parentBox, ctx) => {
    const items = siblingItems(realKids, parentBox, tolerance);
    // FR-3.8: stacks first. A container that has real children (never the case for rectangles, ellipses
    // and images in the GET_FILE_TREE reply) is kept out of stacking so that no layer can be lost.
    const hasKids = (n) => Array.isArray(n.children) && n.children.length > 0;
    const top = pickStacks(
      items.map((it, i) => (hasKids(realKids[i]) ? { ...it, container: false } : it)),
      tolerance,
    );
    const isMember = (i) => top[i] !== -1 && top[i] !== i; // a stack member that is not the top
    const members = realKids.map(() => []);
    for (let i = 0; i < realKids.length; i += 1) if (isMember(i)) members[top[i]].push(i);
    // FR-3.8 step 3: the surface rule runs on tops only; the other members are neither candidates nor children.
    const sp = pickSurfaceParents(
      items.map((it, i) => (isMember(i) ? { box: null, z: it.z, container: false } : it)),
      tolerance,
    );
    const kinds = realKids.map((n, i) => kindOf(n, items[i].container));
    const kidKinds = realKids.map(() => []);
    for (let i = 0; i < realKids.length; i += 1) if (sp[i] !== -1) kidKinds[sp[i]].push(kinds[i]);

    const out = new Array(realKids.length);
    for (let i = 0; i < realKids.length; i += 1) {
      const node = realKids[i];
      if (isMember(i)) {
        // FR-3.9: counted as a layer and as "stacked", flagged per id, but not a row and never a candidate.
        if (ctx.screen) {
          ctx.screen.acc.layers += 1;
          ctx.screen.acc.stacked += 1;
        }
        if (isGenericName(node.name)) addFlag(node.id, 'generic-name');
        if (node.hidden === true) addFlag(node.id, 'hidden');
        if (geometry && ctx.screen && ctx.screen.box && items[i].box && !overlaps(items[i].box, ctx.screen.box)) {
          addFlag(node.id, 'off-screen');
        }
        continue;
      }
      out[i] = { ...node };
      if (members[i].length > 0) {
        out[i].stackMembers = members[i].map((m) => ({ id: realKids[m].id, name: realKids[m].name, type: realKids[m].type }));
        out[i].stackedCount = members[i].length;
        out[i].focusIds = [node.id, ...members[i].map((m) => realKids[m].id)];
      }
      if (Array.isArray(node.children)) out[i].children = [];
      const isScreen = ctx.isPageLevel && node.type === 'board';
      const childScreen = isScreen ? newScreen(boxOf(node)) : ctx.screen;
      const selfComponent = !!node.component || node.isMainComponent === true;
      const childInComponent = ctx.inComponent || selfComponent;

      if (ctx.screen) {
        const { acc } = ctx.screen;
        acc.layers += 1;
        acc.counts[kinds[i]] += 1;
        if (ctx.parentIsScreen && sp[i] !== -1) acc.loose += 1;
      }

      if (isGenericName(node.name)) addFlag(node.id, 'generic-name');
      if (node.hidden === true) addFlag(node.id, 'hidden');
      if (geometry && ctx.screen && ctx.screen.box && items[i].box && !overlaps(items[i].box, ctx.screen.box)) {
        addFlag(node.id, 'off-screen');
      }

      // D-12: recurse first, so a group or board can use the kinds of its real children.
      const realKinds = hasKids(node)
        ? convertChildren(node.children, out[i], items[i].box, {
            screen: childScreen,
            inComponent: childInComponent,
            parentIsScreen: isScreen,
            isPageLevel: false,
          })
        : [];

      // D-9, D-12, FR-6.5: only layers that hold other layers are candidates.
      const holds =
        kidKinds[i].length > 0 ||
        ((node.type === 'group' || node.type === 'board') && (hasKids(node) || node.childCount > 0));
      if (geometry && ctx.screen && items[i].box && holds && !ctx.inComponent && !selfComponent) {
        const sigKinds = node.type === 'group' || node.type === 'board' ? realKinds : kidKinds[i];
        ctx.screen.cands.push({
          id: node.id,
          type: node.type,
          width: items[i].box.width,
          height: items[i].box.height,
          sig: [...sigKinds].sort().join(','),
        });
      }

      if (isScreen && geometry) {
        const { acc } = childScreen;
        out[i].summary =
          acc.layers > 0
            ? { layers: acc.layers, counts: { ...acc.counts }, stacked: acc.stacked, loose: acc.loose, text: summaryText(acc) }
            : null;
        for (const id of componentCandidatesFlagged(childScreen.cands)) addFlag(id, 'could-be-component');
      }
    }

    for (let i = 0; i < realKids.length; i += 1) {
      if (isMember(i)) continue;
      if (sp[i] === -1) {
        outParent.children.push(out[i]);
      } else {
        const p = out[sp[i]];
        (p.children ??= []).push(out[i]);
        out[i].surfaceNested = true;
      }
    }
    for (let j = 0; j < realKids.length; j += 1) {
      if (kidKinds[j].length > 0) {
        out[j].notGrouped = true;
        out[j].role = roleOf(items[j].box, true, kidKinds[j]);
      }
    }
    return kinds;
  };

  const pages = (tree.pages ?? []).map((page) => {
    const p = { ...page, children: [] };
    convertChildren(page.children ?? [], p, null, {
      screen: null,
      inComponent: false,
      parentIsScreen: false,
      isPageLevel: true,
    });
    return p;
  });
  return { tree: { ...tree, pages }, flags };
}

// ---- Presentation helpers (FR-2.4, FR-3.9, FR-5.6, FR-7.2) ----

/** FR-5.6: the role as the row says it. Hedged on purpose. */
export function roleLabel(role) {
  if (role === 'button') return 'probably a button';
  if (role === 'card') return 'probably a card';
  if (role === 'area') return 'probably an area';
  return '';
}

/** FR-3.9: "+N stacked" for a row that stands for a stack. */
export function stackedLabel(node) {
  return node && node.stackedCount > 0 ? `+${node.stackedCount} stacked` : '';
}

export const ICON_KINDS = Object.freeze(['page', 'board', 'group', 'component', 'text', 'shape', 'image', 'other']);

/** FR-7.2: which icon a row gets. entry = { kind, node } as for typeKind in fileTree.js. */
export function iconKind(entry) {
  const { kind, node } = entry;
  if (kind === 'page') return 'page';
  if (node && (node.component || node.isMainComponent)) return 'component';
  const type = node?.type;
  if (type === 'board' || type === 'group' || type === 'text') return type;
  if (type === 'image') return 'image';
  if (type === 'rectangle' || type === 'ellipse' || type === 'path') return 'shape';
  return 'other';
}

export const SURFACE_TRUNCATED_NOTE = 'By surface uses only the layers that were read.';

/** FR-2.4, A-31 */
export function surfaceTruncatedNote(baseNote) {
  return baseNote ? baseNote + ' ' + SURFACE_TRUNCATED_NOTE : null;
}

/** FR-6.6 helper: only flagged layers and their ancestors; pages without a flagged layer are dropped. */
export function filterFlagged(tree, flags) {
  if (tree == null) return { pages: [] };
  if (!flags || flags.size === 0) return { ...tree, pages: [] };
  const strip = (copy) => {
    delete copy.childrenTruncated;
    delete copy.childCount;
    return copy;
  };
  const keep = (node) => {
    const kids = (node.children ?? []).map(keep).filter(Boolean);
    if (rowFlags(node, flags).length === 0 && kids.length === 0) return null;
    return strip({ ...node, ...(Array.isArray(node.children) ? { children: kids } : {}) });
  };
  const pages = [];
  for (const page of tree.pages ?? []) {
    const kept = (page.children ?? []).map(keep).filter(Boolean);
    if (kept.length > 0) pages.push(strip({ ...page, children: kept }));
  }
  return { ...tree, pages };
}
