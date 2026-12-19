// SRS-10 spike plugin (throwaway). Fixed suites only: nothing here accepts code from outside.
penpot.ui.open('SRS-10 spike', 'http://localhost:5176/ui.html', { width: 340, height: 520 });

const ser = (v, d = 0) => {
  if (v === undefined) return '__undefined';
  if (v === null || typeof v !== 'object') return typeof v === 'function' ? '__fn' : v;
  if (v instanceof Date) return v.toISOString();
  if (d > 3) return '__deep';
  if (Array.isArray(v)) return v.slice(0, 40).map((x) => ser(x, d + 1));
  const o = {};
  for (const k of Object.keys(v).slice(0, 40)) {
    try { o[k] = ser(v[k], d + 1); } catch (e) { o[k] = '__err ' + e.message; }
  }
  return o;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const events = [];
['pagechange', 'filechange', 'selectionchange'].forEach((ev) => {
  try { penpot.on(ev, () => events.push({ ev, t: Date.now() })); } catch (e) { events.push({ ev, err: String(e) }); }
});

function recorder() {
  const log = [];
  const step = async (label, fn) => {
    const t0 = Date.now();
    try {
      const v = await fn();
      log.push({ label, ok: true, ms: Date.now() - t0, value: ser(v) });
      return v;
    } catch (e) {
      log.push({ label, ok: false, ms: Date.now() - t0, error: `${e && e.name}: ${e && e.message}` });
      return undefined;
    }
  };
  return { log, step };
}
async function newPage(name) {
  const p = penpot.createPage();
  p.name = name;
  await penpot.openPage(p);
  return p;
}
const fillsOf = (s) => (s.fills || []).map((f) => ({ c: f.fillColor, o: f.fillOpacity, refId: f.fillColorRefId, refFile: f.fillColorRefFile }));
const strokesOf = (s) => (s.strokes || []).map((f) => ({ c: f.strokeColor, refId: f.strokeColorRefId, refFile: f.strokeColorRefFile }));
const rect = (name, x, y, color) => {
  const r = penpot.createRectangle();
  r.name = name; r.x = x; r.y = y; r.resize(60, 60);
  if (color) r.fills = [{ fillColor: color, fillOpacity: 1 }];
  return r;
};

const SUITES = {
  // S-1: overlay interactions
  async S1_overlays({ step }) {
    await newPage('S1 overlays');
    const mk = (name, x) => { const b = penpot.createBoard(); b.name = name; b.x = x; b.y = 0; b.resize(300, 500); return b; };
    const A = mk('S1 A', 0); const B = mk('S1 B overlay', 400); B.resize(200, 120); const C = mk('S1 C', 700);
    const cases = {
      openNoPosition: { type: 'open-overlay', destination: B },
      openCenter: { type: 'open-overlay', destination: B, position: 'center' },
      openManual: { type: 'open-overlay', destination: B, position: 'manual', manualPositionLocation: { x: 10, y: 20 } },
      openAllOpts: { type: 'open-overlay', destination: B, position: 'top-left', relativeTo: A, closeWhenClickOutside: true, addBackgroundOverlay: true, animation: { type: 'dissolve', duration: 200, easing: 'ease' } },
      toggleNoPosition: { type: 'toggle-overlay', destination: B },
      toggleBottomCenter: { type: 'toggle-overlay', destination: B, position: 'bottom-center' },
      closeOverlay: { type: 'close-overlay', destination: B },
      navigateControl: { type: 'navigate-to', destination: C },
    };
    let y = 10;
    for (const [name, action] of Object.entries(cases)) {
      const r = rect('S1 ' + name, 10, y, '#888888'); A.appendChild(r); r.x = A.x + 10; r.y = A.y + y; y += 60;
      await step(name + ':add', () => { const i = r.addInteraction('click', action); return { type: i.action.type, position: i.action.position, manual: i.action.manualPositionLocation }; });
      await step(name + ':readBack', () => r.interactions.map((i) => ({ t: i.trigger, type: i.action.type, pos: i.action.position })));
    }
    await step('validate', () => penpot.currentFile.validate());
    await step('waitForSave', () => penpot.waitForSave(20000));
  },
  // run after reloading Penpot: did the overlays persist?
  async S1_verify({ step }) {
    const page = penpot.currentFile.pages.find((p) => p.name === 'S1 overlays');
    if (!page) throw new Error('page S1 overlays not found');
    await penpot.openPage(page);
    await step('interactions', () => page.findShapes({ nameLike: 'S1 ' }).filter((s) => s.type === 'rect' || s.type === 'rectangle').map((s) => ({ n: s.name, i: s.interactions.map((i) => ({ type: i.action.type, pos: i.action.position, manual: i.action.manualPositionLocation, bg: i.action.addBackgroundOverlay })) })));
  },

  // S-2: editing and creating shapes on a page the user is not on
  async S2_otherPage({ step }) {
    const p1 = await newPage('S2 home');
    const p2 = penpot.createPage(); p2.name = 'S2 other';
    await penpot.openPage(p2);
    const ex = rect('S2 existing', 0, 0, '#cc0000');
    const doomed = rect('S2 to-remove', 100, 0, '#cccc00');
    const exId = ex.id, doomedId = doomed.id;
    await penpot.openPage(p1);
    await step('activePage', () => penpot.currentPage.name);
    await step('read:getShapeById', () => p2.getShapeById(exId) && p2.getShapeById(exId).name);
    await step('read:findShapes', () => p2.findShapes({ nameLike: 'S2' }).map((s) => s.name));
    await step('read:rootChildren', () => p2.root.children.length);
    const s = p2.getShapeById(exId);
    await step('modify:name', () => { s.name = 'S2 renamed'; return s.name; });
    await step('modify:x', () => { s.x = 300; return s.x; });
    await step('modify:fills', () => { s.fills = [{ fillColor: '#00aa00', fillOpacity: 1 }]; return fillsOf(s); });
    await step('modify:resize', () => { s.resize(50, 80); return [s.width, s.height]; });
    await step('remove', () => { p2.getShapeById(doomedId).remove(); return !!p2.getShapeById(doomedId); });
    await step('create:rectThenAppend', () => {
      const n = rect('S2 created-then-moved', 0, 200, '#0000cc');
      p2.root.appendChild(n);
      return { onP1: !!p1.getShapeById(n.id), onP2: !!p2.getShapeById(n.id), parentPage: n.parent && n.parent.id === p2.root.id };
    });
    await step('create:boardWithChild', () => {
      const b = penpot.createBoard(); b.name = 'S2 board'; b.resize(200, 200);
      p2.root.appendChild(b); b.x = 0; b.y = 400;
      const e = penpot.createEllipse(); e.name = 'S2 ellipse'; b.appendChild(e);
      return { boardOnP2: !!p2.getShapeById(b.id), ellipseOnP2: !!p2.getShapeById(e.id), boardOnP1: !!p1.getShapeById(b.id) };
    });
    await step('create:text', () => {
      const t = penpot.createText('S2 hello'); t.name = 'S2 text'; p2.root.appendChild(t); t.x = 400; t.y = 0;
      return { onP2: !!p2.getShapeById(t.id), onP1: !!p1.getShapeById(t.id) };
    });
    await step('activePageAfter', () => penpot.currentPage.name);
    await step('p1Children', () => p1.root.children.map((c) => c.name));
    await step('validate', () => penpot.currentFile.validate());
    await step('waitForSave', () => penpot.waitForSave(20000));
    await penpot.openPage(p2);
    await sleep(500);
    await step('afterOpen:p2', () => p2.root.children.map((c) => ({ n: c.name, x: c.x, y: c.y, w: c.width, h: c.height, fills: fillsOf(c) })));
    await step('events', () => events.slice(-10));
  },

  // S-4: variant API conditions
  async S4_variants({ step }) {
    const p = await newPage('S4 variants');
    const lib = penpot.library.local;
    let x = 0;
    const comp = (name, color = '#4455ff') => {
      const b = penpot.createBoard(); b.name = name; b.x = x; b.y = 0; x += 160; b.resize(120, 40);
      b.fills = [{ fillColor: color, fillOpacity: 1 }];
      const c = lib.createComponent([b]);
      return c;
    };
    const describe = (cont) => cont && {
      type: cont.type, name: cont.name,
      props: cont.variants && cont.variants.properties,
      comps: cont.variants && cont.variants.variantComponents().map((c) => ({ name: c.name, path: c.path, props: c.variantProps })),
    };

    const c1 = comp('Button / Primary'), c2 = comp('Button / Secondary', '#999999');
    await step('createComponent:mainIsBoard', () => ({ type: c1.mainInstance().type, isMain: c1.mainInstance().isComponentMainInstance(), name: c1.name, path: c1.path }));
    const v1 = await step('a:basicTwoMains', () => describe(penpot.createVariantFromComponents([c1.mainInstance(), c2.mainInstance()])));
    const cont1 = c1.mainInstance().parent;

    const c3 = comp('Card / A'), c4 = comp('Card / B');
    const i3 = c3.instance(), i4 = c4.instance();
    await step('b:copiesNotMains', () => describe(penpot.createVariantFromComponents([i3, i4])));
    const c5 = comp('Solo');
    await step('c:singleMain', () => describe(penpot.createVariantFromComponents([c5.mainInstance()])));

    const other = penpot.createPage(); other.name = 'S4 other';
    await penpot.openPage(other);
    const b7 = penpot.createBoard(); b7.name = 'Chip / Remote'; b7.resize(80, 30); const c7 = lib.createComponent([b7]);
    await penpot.openPage(p);
    const c6 = comp('Chip / Local');
    await step('d:mainsOnDifferentPages', () => describe(penpot.createVariantFromComponents([c6.mainInstance(), c7.mainInstance()])));

    const c8 = comp('Button / Tertiary');
    await step('e:alreadyVariantPlusNew', () => describe(penpot.createVariantFromComponents([c1.mainInstance(), c8.mainInstance()])));

    const c9 = comp('Tag / X'), c10 = comp('Tag / Y');
    await step('f:combineAsVariants', () => describe(c9.mainInstance().combineAsVariants([c10.mainInstance().id])));
    const c11 = comp('Alpha'), c12 = comp('Beta');
    await step('g:namesWithoutSlash', () => describe(penpot.createVariantFromComponents([c11.mainInstance(), c12.mainInstance()])));
    const c13 = comp('Mixed / One'), c14 = comp('Other / Two');
    await step('g2:differentPrefixes', () => describe(penpot.createVariantFromComponents([c13.mainInstance(), c14.mainInstance()])));

    // property editing on the first variant set
    const vs = cont1 && cont1.variants;
    await step('h:propsBefore', () => vs && vs.properties);
    await step('h:addProperty', () => { vs.addProperty(); return vs.properties; });
    await step('h:renameProperty', () => { vs.renameProperty(vs.properties.length - 1, 'Size'); return vs.properties; });
    const vcomps = vs ? vs.variantComponents() : [];
    await step('h:setVariantProperty', () => { vcomps[0].setVariantProperty(vs.properties.length - 1, 'Large'); return vs.variantComponents().map((c) => ({ n: c.name, props: c.variantProps })); });
    await step('h:currentValues', () => vs.properties.map((pr) => ({ pr, vals: vs.currentValues(pr) })));
    await step('i:addVariant', () => { const before = vs.variantComponents().length; vs.addVariant(); return { before, after: vs.variantComponents().length }; });
    await step('i:addVariantOnComponent', () => { const before = vs.variantComponents().length; vcomps[0].addVariant(); return { before, after: vs.variantComponents().length }; });

    // switching
    const inst = vcomps[0].instance();
    inst.x = 0; inst.y = 200;
    const p0 = vs.properties[0];
    const vals0 = vs.currentValues(p0);
    await step('j:instanceInfo', () => ({ isHead: inst.isVariantHead(), comp: inst.component() && inst.component().name, props: inst.component() && inst.component().variantProps, p0, vals0 }));
    const target = vals0.find((v) => v !== inst.component().variantProps[p0]);
    await step('j:switchVariant', () => { inst.switchVariant(0, target); return { comp: inst.component() && inst.component().name, props: inst.component() && inst.component().variantProps }; });
    await step('j:switchSameShapeId', () => ({ stillThere: !!p.getShapeById(inst.id) }));
    await step('k:switchUnknownValue', () => { inst.switchVariant(0, 'Nope-not-a-value'); return { comp: inst.component() && inst.component().name }; });
    await step('k2:switchBadPos', () => { inst.switchVariant(9, 'x'); return { comp: inst.component() && inst.component().name }; });
    const plain = comp('Plain').instance(); plain.y = 300;
    await step('l:switchOnPlainInstance', () => { plain.switchVariant(0, 'x'); return { comp: plain.component() && plain.component().name }; });
    await step('m:switchOnMainInstance', () => { const m = vcomps[0].mainInstance(); m.switchVariant(0, target); return m.component() && m.component().name; });

    // duplicate values after removeProperty
    await step('n:removeProperty', () => { vs.removeProperty(vs.properties.length - 1); return vs.variantComponents().map((c) => ({ n: c.name, props: c.variantProps })); });
    await step('o:transformInVariant', () => { const c = comp('Lonely'); c.transformInVariant(); const m = c.mainInstance(); return { parentType: m.parent && m.parent.type, isVariant: c.isVariant(), props: c.isVariant() && c.variantProps }; });
    await step('validate', () => penpot.currentFile.validate());
    await step('waitForSave', () => penpot.waitForSave(20000));
    return { v1 };
  },

  // S-5: export timing and size
  async S5_export({ step }) {
    await newPage('S5 export');
    const boards = {};
    for (const n of [10, 300, 2000]) {
      await step('build:' + n, () => {
        const b = penpot.createBoard(); b.name = 'S5 board ' + n; b.resize(1200, 1200); b.x = Object.keys(boards).length * 1300; b.y = 0;
        const side = Math.ceil(Math.sqrt(n));
        for (let i = 0; i < n; i++) {
          const r = penpot.createRectangle();
          r.resize(1200 / side - 2, 1200 / side - 2);
          b.appendChild(r);
          r.x = b.x + (i % side) * (1200 / side); r.y = b.y + Math.floor(i / side) * (1200 / side);
          r.fills = [{ fillColor: `#${((i * 2654435761) >>> 8).toString(16).padStart(6, '0').slice(0, 6)}`, fillOpacity: 1 }];
        }
        boards[n] = b;
        return n;
      });
    }
    await step('waitForLayoutUpdate', () => penpot.waitForLayoutUpdate(30000));
    let sample;
    for (const n of [10, 300, 2000]) {
      for (const cfg of [{ type: 'png', scale: 1 }, { type: 'png', scale: 2 }, { type: 'jpeg', scale: 1 }, { type: 'svg' }, { type: 'pdf' }]) {
        await step(`export:${n}:${cfg.type}@${cfg.scale || 1}`, async () => {
          const bytes = await boards[n].export(cfg);
          if (n === 2000 && cfg.type === 'png' && cfg.scale === 2) sample = bytes;
          return { bytes: bytes.length };
        });
      }
    }
    await step('fileExport:penpot', async () => ({ bytes: (await penpot.currentFile.export('penpot')).length }));
    await step('fileExport:zip', async () => ({ bytes: (await penpot.currentFile.export('zip')).length }));
    if (sample) {
      // measure plugin -> UI transfer of the largest PNG
      penpot.ui.sendMessage({ type: 'BLOB', name: 'S5_postMessage', sentAt: Date.now(), bytes: sample });
    }
  },

  // S-6: replaceColor with a library colour
  async S6_replaceColor({ step }) {
    await newPage('S6 replaceColor');
    const lib = penpot.library.local;
    const lc = lib.createColor(); lc.name = 'S6 Red'; lc.path = 'Spike'; lc.color = '#E5484D'; lc.opacity = 1;
    const lc2 = lib.createColor(); lc2.name = 'S6 Blue'; lc2.path = 'Spike'; lc2.color = '#3E63DD'; lc2.opacity = 1;
    await step('libColor', () => ({ id: lc.id, fileId: lc.fileId, name: lc.name, path: lc.path, color: lc.color, opacity: lc.opacity, asFill: lc.asFill(), asStroke: lc.asStroke && lc.asStroke() }));
    const set = (y) => {
      const a = rect('S6 lower', 0, y, '#e5484d');
      const b = rect('S6 upper', 80, y, '#E5484D');
      const s = rect('S6 stroke', 160, y, '#ffffff'); s.strokes = [{ strokeColor: '#E5484D', strokeOpacity: 1, strokeWidth: 4, strokeAlignment: 'inner', strokeStyle: 'solid' }];
      const g = rect('S6 green', 240, y, '#00ff00');
      const board = penpot.createBoard(); board.name = 'S6 board'; board.resize(100, 100); board.x = 320; board.y = y;
      const child = rect('S6 child', 0, 0, '#E5484D'); board.appendChild(child); child.x = 330; child.y = y + 10;
      const t = penpot.createText('S6 text'); t.x = 440; t.y = y; t.fills = [{ fillColor: '#E5484D', fillOpacity: 1 }];
      return { a, b, s, g, board, child, t };
    };
    const snap = (o) => Object.fromEntries(Object.entries(o).map(([k, s]) => [k, { fills: fillsOf(s), strokes: strokesOf(s) }]));
    const old = { color: '#E5484D', opacity: 1 };

    const A = set(0);
    await step('A:storedBefore', () => snap(A));
    await step('A:shapesColorsBefore', () => penpot.shapesColors(Object.values(A)));
    await step('A:replace id/fileId', () => { penpot.replaceColor([A.a, A.b, A.s, A.g, A.board, A.t], old, { color: lc.color, opacity: 1, id: lc.id, fileId: lc.fileId, name: lc.name, path: lc.path }); return snap(A); });
    await step('A:shapesColorsAfter', () => penpot.shapesColors(Object.values(A)));

    const B = set(150);
    await step('B:replace refId/refFile', () => { penpot.replaceColor(Object.values(B), old, { color: lc.color, opacity: 1, refId: lc.id, refFile: lc.fileId }); return snap(B); });

    const C = set(300);
    await step('C:control asFill', () => { C.a.fills = [lc.asFill()]; return fillsOf(C.a); });
    await step('C:lowercaseOld', () => { penpot.replaceColor([C.b], { color: '#e5484d', opacity: 1 }, { color: lc.color, opacity: 1, id: lc.id, fileId: lc.fileId }); return fillsOf(C.b); });

    const D = set(450);
    await step('D:link then relink to lc2', () => {
      penpot.replaceColor([D.a], old, { color: lc.color, opacity: 1, id: lc.id, fileId: lc.fileId });
      penpot.replaceColor([D.a], { color: lc.color, opacity: 1, id: lc.id, fileId: lc.fileId }, { color: lc2.color, opacity: 1, id: lc2.id, fileId: lc2.fileId });
      return fillsOf(D.a);
    });
    await step('D:relink by raw old colour only', () => {
      penpot.replaceColor([D.b], old, { color: lc.color, opacity: 1, id: lc.id, fileId: lc.fileId });
      penpot.replaceColor([D.b], { color: '#E5484D', opacity: 1 }, { color: lc2.color, opacity: 1, id: lc2.id, fileId: lc2.fileId });
      return fillsOf(D.b);
    });

    // does editing the library colour propagate to linked shapes?
    await step('E:edit lib colour', async () => {
      lc.color = '#FF8800';
      await penpot.waitForLayoutUpdate(10000).catch(() => {});
      await sleep(1500);
      return { A: snap({ a: A.a, b: A.b, child: A.child }), C_asFill: fillsOf(C.a) };
    });
    await step('validate', () => penpot.currentFile.validate());
    await step('waitForSave', () => penpot.waitForSave(20000));
  },

  // S-6b: replaceColor to a different colour, read after a delay
  async S6b_replaceColor({ step }) {
    await newPage('S6b replaceColor');
    const lib = penpot.library.local;
    const blue = lib.createColor(); blue.name = 'S6b Blue'; blue.path = 'Spike'; blue.color = '#3E63DD'; blue.opacity = 1;
    const mk = (n, y) => [rect(`S6b ${n} a`, 0, y, '#E5484D'), rect(`S6b ${n} b`, 80, y, '#e5484d')];
    const read = async (arr) => { await sleep(1500); return arr.map((s) => fillsOf(s)[0]); };
    const old = { color: '#E5484D', opacity: 1 };
    const P = mk('plain', 0);
    await step('plain: to raw #123456', async () => { penpot.replaceColor(P, old, { color: '#123456', opacity: 1 }); return read(P); });
    const Q = mk('lower', 100);
    await step('lowercase old to raw #123456', async () => { penpot.replaceColor(Q, { color: '#e5484d', opacity: 1 }, { color: '#123456', opacity: 1 }); return read(Q); });
    const R = mk('libid', 200);
    await step('to lib colour id/fileId', async () => { penpot.replaceColor(R, { color: '#e5484d', opacity: 1 }, { color: blue.color, opacity: 1, id: blue.id, fileId: blue.fileId, name: blue.name, path: blue.path }); return read(R); });
    const S = mk('libref', 300);
    await step('to lib colour refId/refFile', async () => { penpot.replaceColor(S, { color: '#e5484d', opacity: 1 }, { color: blue.color, opacity: 1, refId: blue.id, refFile: blue.fileId }); return read(S); });
    await step('edit lib colour then read R,S', async () => { blue.color = '#00AA55'; return { R: await read(R), S: await read(S) }; });
    const T = mk('fromshapesColors', 400);
    await step('old taken from shapesColors()', async () => { const c = penpot.shapesColors(T)[0]; penpot.replaceColor(T, { color: c.color, opacity: c.opacity }, { color: '#654321', opacity: 1 }); return read(T); });
    await step('waitForSave', () => penpot.waitForSave(20000));
  },

  // S-5b: file export with an explicit library mode
  async S5b_fileExport({ step }) {
    for (const type of ['penpot', 'zip']) {
      for (const mode of ['include-libraries', 'merge-libraries', 'detach-libraries', 'link-later']) {
        await step(`${type}:${mode}`, async () => ({ bytes: (await penpot.currentFile.export(type, mode)).length }));
      }
    }
  },

  // S-4 follow-up: did the null cases change anything?
  async S4_verify({ step }) {
    const comps = penpot.library.local.components;
    await step('components', () => comps.map((c) => { const m = c.mainInstance(); return { name: c.name, path: c.path, isVariant: c.isVariant(), props: c.isVariant() ? c.variantProps : undefined, parentType: m && m.parent && m.parent.type, parentName: m && m.parent && m.parent.name }; }));
  },

  // FR-10 check: comments (needs comment:read/write)
  async X_comments({ step }) {
    const p = await newPage('X comments');
    const th = await step('addCommentThread', async () => { const t = await p.addCommentThread('SRS-10 spike: test comment', { x: 10, y: 10 }); return t; });
    const t = th;
    if (!t) return;
    await step('threadFields', () => ({ seq: t.seqNumber, resolved: t.resolved, owner: t.owner && { id: t.owner.id, name: t.owner.name }, pos: t.position, keys: Object.keys(t) }));
    await step('reply', async () => { const c = await t.reply('SRS-10 spike: reply'); return { keys: Object.keys(c), user: c.user && c.user.name, content: c.content, date: c.date }; });
    await step('findComments', async () => (await t.findComments()).map((c) => ({ content: c.content, user: c.user && c.user.name })));
    await step('findThreads:all', async () => (await p.findCommentThreads({ onlyYours: false, showResolved: true })).length);
    await step('resolve', () => { t.resolved = true; return t.resolved; });
    await step('findThreads:hideResolved', async () => (await p.findCommentThreads({ onlyYours: false, showResolved: false })).length);
    await step('remove', async () => { await t.remove(); return (await p.findCommentThreads({ onlyYours: false, showResolved: true })).length; });
  },

  // FR-9 check: versions
  async X_versions({ step }) {
    const before = await step('findVersions:before', async () => (await penpot.currentFile.findVersions()).length);
    const v = await step('saveVersion', () => penpot.currentFile.saveVersion('SRS-10 spike version'));
    if (!v) return;
    await step('fields', () => ({ keys: Object.keys(v), label: v.label, createdAt: v.createdAt, isAutosave: v.isAutosave, createdBy: v.createdBy && v.createdBy.name }));
    await step('findVersions:after', async () => (await penpot.currentFile.findVersions()).map((x) => ({ label: x.label, createdAt: x.createdAt, auto: x.isAutosave })));
    await step('rename', () => { v.label = 'SRS-10 spike version (renamed)'; return v.label; });
    await step('pin', async () => { const r = await v.pin(); return r && r.label; });
    await step('remove', async () => { await v.remove(); return (await penpot.currentFile.findVersions()).length; });
    return { before };
  },

  // S-3: which permissions does this install have?
  async S3_permProbe({ step }) {
    await step('comments:read', async () => (await penpot.currentPage.findCommentThreads({ onlyYours: false, showResolved: true })).length);
    await step('library:read', () => penpot.library.local.colors.length);
    await step('user:read', () => penpot.currentUser && penpot.currentUser.name ? 'has name' : 'no name');
  },
};

penpot.ui.onMessage(async (msg) => {
  if (!msg) return;
  if (msg.type === 'LIST') { penpot.ui.sendMessage({ type: 'SUITES', names: Object.keys(SUITES) }); return; }
  if (msg.type !== 'RUN' || !SUITES[msg.name]) return;
  const rec = recorder();
  const t0 = Date.now();
  let ret, error;
  try { ret = ser(await SUITES[msg.name](rec)); } catch (e) { error = `${e && e.name}: ${e && e.message}`; }
  penpot.ui.sendMessage({ type: 'RESULT', result: { name: msg.name, penpotVersion: penpot.version, at: new Date().toISOString(), ms: Date.now() - t0, error, ret, log: rec.log } });
});
