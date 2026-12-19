// LOOK_AT: the plugin half of the look-at tool (SRS-15 FR-24). Read only, three steps, all logic in the panel
// (src/utils/lookAt.js) because dist/plugin.js is near its size limit:
//   inspect: the shapes and their ancestors (boxes, clip, hidden, fills)
//   tree:    the plain lint tree of some shapes (src/plugin/beautyTree.js); the panel runs the lint
//   export:  PNG of up to 6 shapes at given scales, with the stroke/shadow data the export padding needs
// Plugin realm (SES): no forbidden tokens, Date.now() only. Must not import beautyLint, beautyRules or designUnits.
import { shapeOnCurrentPage } from './api10/common';
import { buildLintTree } from './beautyTree';

const MAX_IDS = 6;
const MAX_ANCESTORS = 40;
const OPAQUE = 0.9;
const NEED = ['textBounds', 'radius', 'library'];

const read = (o, k, d) => {
  try {
    const v = o[k];
    return v === undefined ? d : v;
  } catch {
    return d;
  }
};
const finite = (b) => !!b && [b.x, b.y, b.width, b.height].every(Number.isFinite);
const boxOf = (s) => {
  const b = read(s, 'bounds', null);
  const o = finite(b) ? b : { x: read(s, 'x', NaN), y: read(s, 'y', NaN), width: read(s, 'width', NaN), height: read(s, 'height', NaN) };
  return { x: o.x, y: o.y, width: o.width, height: o.height };
};
const isHidden = (s) => read(s, 'hidden', false) === true || read(s, 'visible', true) === false;
const opaqueFill = (s) => {
  const f = (read(s, 'fills', []) || []).find((p) => typeof p?.fillColor === 'string' && !p.fillImage && !p.fillColorGradient && (Number.isFinite(p.fillOpacity) ? p.fillOpacity : 1) >= OPAQUE);
  return f ? f.fillColor : null;
};
const kidsOf = (s) => {
  const k = read(s, 'children', null);
  return Array.isArray(k) ? k.filter((c) => !isHidden(c)).length : 0;
};

function ancestorsOf(shape, rootId) {
  const out = [];
  let p = read(shape, 'parent', null);
  for (let i = 0; p && p.id !== rootId && i < MAX_ANCESTORS; i += 1) {
    const type = read(p, 'type', '');
    out.push({
      id: p.id,
      name: String(read(p, 'name', '')),
      type,
      box: boxOf(p),
      hidden: isHidden(p),
      clip: type === 'board' && read(p, 'clipContent', true) !== false,
      kids: type === 'group' ? kidsOf(p) : 0,
      fill: opaqueFill(p),
    });
    p = read(p, 'parent', null);
  }
  return out;
}

async function waitForLayout(ms) {
  const pp = globalThis.penpot;
  if (typeof pp?.waitForLayoutUpdate !== 'function') return 'missing';
  let timer;
  try {
    await Promise.race([pp.waitForLayoutUpdate(ms), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), ms + 50); })]);
    return 'ok';
  } catch {
    return 'timeout';
  } finally {
    clearTimeout(timer);
  }
}

function styleOf(s) {
  const list = (k) => {
    const v = read(s, k, []);
    return Array.isArray(v) ? v : [];
  };
  return {
    strokes: list('strokes').map((t) => ({ width: Number(t.strokeWidth) || 0, align: t.strokeAlignment || 'center' })),
    shadows: list('shadows')
      .filter((d) => d && !d.hidden && (d.style ?? 'drop-shadow') === 'drop-shadow')
      .map((d) => ({ x: Number(d.offsetX) || 0, y: Number(d.offsetY) || 0, blur: Number(d.blur) || 0, spread: Number(d.spread) || 0 })),
    blur: Number(read(read(s, 'blur', null) || {}, 'value', 0)) || 0,
  };
}

const bad = (message) => ({ success: false, message, payload: { error: message } });

export async function handleLookAt(payload = {}) {
  try {
    const { step, shapeIds, exports } = payload ?? {};
    const pp = globalThis.penpot;
    const page = pp?.currentPage;
    if (!page) return bad('No current page');
    const ids = step === 'export' ? (exports ?? []).map((e) => e?.id) : shapeIds;
    if (!Array.isArray(ids) || !ids.length || ids.length > MAX_IDS || !ids.every((s) => typeof s === 'string' && s)) {
      return bad(`Give 1 to ${MAX_IDS} shape ids`);
    }
    const shapes = [];
    for (const id of ids) {
      const r = shapeOnCurrentPage(id);
      if (r.error) return bad(r.error);
      if (r.shape.id === page.root?.id) return bad('That is the page itself. Use render-preview on a board.');
      shapes.push(r.shape);
    }
    const t0 = Date.now();
    if (step === 'inspect') {
      let background = null;
      try { background = /^#[0-9a-f]{6}$/i.test(page.background) ? page.background : null; } catch { /* none */ }
      return {
        success: true,
        message: 'Inspected',
        payload: {
          page: { id: page.id, name: String(page.name ?? ''), background },
          shapes: shapes.map((s) => ({
            id: s.id, name: String(read(s, 'name', '')), type: read(s, 'type', ''), box: boxOf(s),
            hidden: isHidden(s), ancestors: ancestorsOf(s, page.root?.id),
          })),
        },
      };
    }
    if (step === 'tree') {
      const layout = await waitForLayout(500);
      const b = buildLintTree(pp, { shapeIds: ids, need: NEED, readBudgetMs: 150 });
      return {
        success: true,
        message: 'Tree read',
        payload: { root: b.root, pageBackground: b.pageBackground, libraryColours: b.libraryColours, truncated: b.truncated, layout, ms: Date.now() - t0 },
      };
    }
    if (step === 'export') {
      const out = [];
      for (let i = 0; i < shapes.length; i += 1) {
        const s = shapes[i];
        const e = exports[i];
        const t1 = Date.now();
        try {
          if (!(e.scale > 0 && e.scale <= 16)) throw new Error('scale must be between 0 and 16');
          const data = await s.export({ type: 'png', scale: e.scale });
          if (!data || !data.length) throw new Error('Penpot returned no image');
          out.push({ id: s.id, scale: e.scale, data, ms: Date.now() - t1, box: boxOf(s), style: styleOf(s) });
        } catch (err) {
          out.push({ id: s.id, scale: e.scale, error: err instanceof Error ? err.message : String(err) });
        }
      }
      return { success: true, message: 'Exported', payload: { images: out, ms: Date.now() - t0 } };
    }
    return bad('step must be inspect, tree or export');
  } catch (error) {
    return bad(`Error looking at shapes: ${error instanceof Error ? error.message : String(error)}`);
  }
}
