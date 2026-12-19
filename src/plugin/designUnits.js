// Index of a lint tree: visibility, design units, roles, paths and owners (SRS-15 FR-1.3, FR-19). Pure; runs in the panel, not in plugin.js.
import { classifyBox } from './beautyRules/containers';
import { boxOf, cleanName, mergeTolerances, union } from './beautyRules/shared';

const ICON_MAX = 48;
const CONTROL_MAX_HEIGHT = 80;
const CARD_MAX = 600;

const multipleOf90 = (deg) => {
  const m = ((deg % 90) + 90) % 90;
  return m <= 0.01 || m >= 90 - 0.01;
};

const intersect = (a, b) => {
  const x0 = Math.max(a.x0, b.x0);
  const y0 = Math.max(a.y0, b.y0);
  const x1 = Math.min(a.x1, b.x1);
  const y1 = Math.min(a.y1, b.y1);
  return { x0, y0, x1, y1, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
};

const hasImageFill = (n) => n.type === 'image' || (n.fills ?? []).some((f) => f.kind === 'image');

/** Longest common start of two paths (Lean Units.lcp). */
export function lcp(a, b) {
  const out = [];
  for (let i = 0; i < Math.min(a.length, b.length) && a[i] === b[i]; i += 1) out.push(a[i]);
  return out;
}

export function buildIndex(root, { tolerances, summarizers = [], maxNodes = 4000, maxDepth = 30 } = {}) {
  const tol = tolerances ?? mergeTolerances();
  const skipped = { hidden: 0, transparent: 0, tiny: 0, invalid: 0, rotated: 0, mixed: 0, depth: 0 };
  const order = [];
  const byId = new Map();
  let truncated = false;

  const walk = (node, parent, depth, up) => {
    if (!node) return null;
    const top = parent === null;
    const finite = [node.x, node.y, node.width, node.height].every(Number.isFinite);
    if (!top) {
      if (!finite) { skipped.invalid += 1; return null; }
      if (node.hidden) { skipped.hidden += 1; return null; }
    }
    const opacity = up.opacity * (Number.isFinite(node.opacity) ? node.opacity : 1);
    if (!top) {
      if (opacity <= tol.skip.minOpacity) { skipped.transparent += 1; return null; }
      if (node.width < tol.skip.minSize && node.height < tol.skip.minSize) { skipped.tiny += 1; return null; }
    }
    if (order.length >= maxNodes) { truncated = true; return null; }
    const ownRotated = !multipleOf90(Number.isFinite(node.rotation) ? node.rotation : 0);
    if (ownRotated) skipped.rotated += 1;
    if (node.mixedUnknown) skipped.mixed += 1;
    if (node.cut === 'depth') skipped.depth += 1;

    const box = finite ? boxOf(node) : { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 };
    const info = {
      node,
      parent,
      children: [],
      index: order.length,
      depth,
      box,
      opacity,
      rotated: up.rotated || ownRotated,
      blend: up.blend || (node.blendMode != null && node.blendMode !== 'normal'),
      clip: up.clip,
      managed: !!parent && !!parent.node.layout && node.absolute !== true,
      inScope: node.scope === undefined,
      hasText: node.type === 'text',
      hasImage: hasImageFill(node),
      isUnit: false,
      unit: null,
      container: null,
      summary: {},
      count: 1,
    };
    order.push(info);
    byId.set(node.id, info);

    const kids = node.children ?? [];
    if (depth >= maxDepth) {
      if (kids.length) skipped.depth += 1;
    } else {
      const childUp = {
        opacity,
        rotated: info.rotated,
        blend: info.blend,
        clip: node.type === 'board' && node.clip ? (up.clip ? intersect(up.clip, box) : box) : up.clip,
      };
      for (const c of kids) {
        const ci = walk(c, info, depth + 1, childUp);
        if (ci) info.children.push(ci);
      }
    }
    for (const c of info.children) {
      info.hasText = info.hasText || c.hasText;
      info.hasImage = info.hasImage || c.hasImage;
      info.count += c.count;
    }
    if (node.isPage) info.box = union(info.children.map((c) => c.box));
    info.container = classifyBox(info, tol);
    for (const s of summarizers) info.summary[s.id] = s.merge(s.leaf(info), info.children.map((c) => c.summary[s.id]));
    return info;
  };

  const rootInfo = walk(root, null, 0, { opacity: 1, rotated: false, blend: false, clip: null });

  const isIcon = (i) =>
    !i.node.isPage &&
    (i.node.type === 'board' || i.node.type === 'group' || i.node.componentRoot === true) &&
    i.box.w <= ICON_MAX && i.box.h <= ICON_MAX && i.children.length >= 1 && !i.hasText && !i.hasImage;

  const unitKind = (i) => {
    const n = i.node;
    return !i.parent || n.type === 'board' || (n.type === 'group' && i.children.length >= 2) || n.componentRoot === true || isIcon(i);
  };

  const roleOf = (i) => {
    const n = i.node;
    if (isIcon(i)) return 'icon';
    if (!n.isPage && ((i.container && i.box.h <= CONTROL_MAX_HEIGHT) || (n.component && i.box.h <= CONTROL_MAX_HEIGHT && i.hasText))) return 'control';
    if (n.isPage) return 'page';
    if (n.type === 'board' && (i.parent ? i.parent.node.isPage : true)) return 'screen';
    if (i.box.w <= CARD_MAX && i.box.h <= CARD_MAX && i.children.length >= 2) return 'card';
    return 'section';
  };

  const units = [];
  const unitById = new Map();
  for (const i of order) {
    if (unitKind(i)) {
      i.isUnit = true;
      const parentUnit = i.parent ? i.parent.unit : null;
      const id = i.node.id;
      const name = i.node.isPage ? cleanName({ name: i.node.name, type: 'page' }) : cleanName(i.node);
      const u = {
        id,
        name,
        role: roleOf(i),
        info: i,
        parent: parentUnit,
        pathIds: [...(parentUnit ? parentUnit.pathIds : []), id],
        path: [...(parentUnit ? parentUnit.path : []), name],
        parts: i.children.length,
        shapes: i.count,
        scores: {},
        owned: { warnings: 0, hints: 0 },
        below: { warnings: 0, hints: 0 },
        inScope: i.inScope,
      };
      i.unit = u;
      units.push(u);
      unitById.set(id, u);
    } else {
      i.unit = i.parent.unit;
    }
  }

  return {
    root: rootInfo,
    order,
    byId,
    units,
    unitById,
    skipped,
    checked: order.length - (root?.isPage ? 1 : 0),
    truncated,
  };
}

/** FR-19.4: the deepest unit that holds all `ids`; the same for every order of the ids. */
export function ownerOf(index, ids) {
  let prefix = null;
  for (const id of ids) {
    const i = index.byId.get(id);
    if (!i) continue;
    prefix = prefix === null ? i.unit.pathIds : lcp(prefix, i.unit.pathIds);
  }
  if (!prefix || !prefix.length) return index.units[0];
  return index.unitById.get(prefix[prefix.length - 1]);
}

/** FR-19.5: owned counts per unit, and the sum of the units below. */
export function rollUp(index, findings) {
  for (const u of index.units) {
    u.owned = { warnings: 0, hints: 0 };
    u.below = { warnings: 0, hints: 0 };
  }
  for (const f of findings) {
    const u = index.unitById.get(f.owner?.id);
    if (!u) continue;
    const k = f.level === 'warning' ? 'warnings' : 'hints';
    u.owned[k] += 1;
    for (let p = u.parent; p; p = p.parent) p.below[k] += 1;
  }
}

export function publicUnits(index) {
  return index.units.map((u) => ({
    id: u.id,
    name: u.name,
    role: u.role,
    path: u.path,
    pathIds: u.pathIds,
    parentId: u.parent ? u.parent.id : null,
    depth: u.pathIds.length - 1,
    parts: u.parts,
    shapes: u.shapes,
    scores: u.scores,
    owned: u.owned,
    below: u.below,
    inScope: u.inScope,
  }));
}
