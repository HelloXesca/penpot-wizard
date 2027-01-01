// SRS-36 FR-1, FR-2: the lock of a run and what the design says about each of its components. Pure: the plugin reads
// the design, the panel judges it. The plugin takes `parseLock`, `ownCopy` and `hashOf` from here.

/** A lock younger than this and of another session is somebody else's move (FR-2.4, a placeholder). */
export const OTHER_MS = 120000;

export const sameBox = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 0.5);

/** What FR-5.6 of SRS-25 compares, as a number: a lock holds no name. */
export function hashOf({ name, path, variants }) {
  let h = 0x811c9dc5;
  for (const ch of JSON.stringify([name, path, variants])) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  return (h >>> 0).toString(16);
}

/** The lock in a stored text, or null: a text that cannot be read is no lock. */
export function parseLock(text) {
  try {
    const lock = JSON.parse(text);
    return lock?.v === 3 && Array.isArray(lock.units) ? lock : null;
  } catch {
    return null;
  }
}

const started = (lock) => Number(lock.run.split('-')[1]) || 0;

/**
 * FR-2.2: the newer run counts. Of the same run, the state is that of the file, which is saved with the design: the
 * browser can be ahead of it. The copy id and the home are those of either.
 */
export function pickLock(file, browser) {
  if (!file || !browser) return file ?? browser ?? null;
  if (file.run !== browser.run) return started(file) > started(browser) ? file : browser;
  const other = new Map(browser.units.map((u) => [u.id, u]));
  const units = file.units.map((u) => {
    const b = other.get(u.id);
    if (!b) return u;
    return { ...u, copy: u.copy ?? b.copy, h: u.h ?? b.h };
  });
  return { ...file, at: Math.max(file.at, browser.at), rest: file.rest ?? browser.rest, units };
}

/**
 * The copy of this run among the copies of the component in the old parent: that of the lock, or one that is new. A
 * unit that did not begin has none: every copy of it is the user's.
 */
export function ownCopy(u, copies, rest) {
  const named = copies.find((c) => c.id === u.copy);
  if (named) return named;
  if (u.st === 'todo' && !u.copy) return null;
  const before = rest && new Set(rest.kids.map(([id]) => id));
  return copies.find((c) => (before ? !before.has(c.id) : sameBox(c.box, u.box))) ?? null;
}

/** True when the box [x, y, width, height] lies inside that of the home. */
export const inside = (box, home) => box[0] >= home[0] - 0.5 && box[1] >= home[1] - 0.5
  && box[0] + box[2] <= home[0] + home[2] + 0.5 && box[1] + box[3] <= home[1] + home[3] + 0.5;

/** FR-3.2: what the user is told and what Continue then keeps. */
export const KEEP = ['shifted', 'slot'];
export const keepable = (faults) => faults.length > 0 && faults.every((f) => KEEP.includes(f));

/** FR-4.7: a parent that changed its size, rotation or flip. Both hold `f`: [width, height, rotation, flipX, flipY]. */
export const frameChanged = (rest, read) => !!rest?.f && !!read.f && rest.f.some((v, i) => Math.abs(v - read.f[i]) > 0.5);

/**
 * FR-4.7: what is wrong with where the copy stands, or null: the one rule for the question and for the repair. The boxes
 * are kept inside the parent. Penpot places a child of a layout that is not absolute: only its order or cell says
 * something, and a position that differs asks for one more layout.
 */
function copyFault(u, copy, read, rest, reflowed, laid) {
  // the order says something only while nothing was added to the parent or taken from it
  if (rest && read.count === rest.kids.length && copy.i !== u.i) return 'slot';
  if (u.cell && (copy.cell ? ['row', 'column', 'rowSpan', 'columnSpan'].some((k) => copy.cell[k] !== u.cell[k]) : read.g)) return 'slot';
  const off = !reflowed && !sameBox(copy.box, u.box);
  if (read.lay && !copy.abs) return off && !laid ? 'reflow' : null;
  // after a resize by hand the kept place says nothing: only a copy that left its parent is wrong
  if (frameChanged(rest, read)) return u.in && !copy.in ? 'misplaced' : null;
  return off ? 'misplaced' : null;
}

/** True when one of the sets that left can have made the parent of `u` lay out again: its own, or one of its screen. */
export const reflowedBy = (sets, u) => !!u && sets.some((b) => b.p === u.p || (!!b.l && !!u.s && b.s === u.s));

/**
 * The children of a parent that are not where they stood; the copy of the run stands for its main. `kids` and
 * `rest.kids` are [id, dx, dy, width, height], measured from the corner of the parent. A child that is gone says nothing.
 */
export function shiftedKids(kids, rest, standIns, reflowed) {
  const now = new Map(kids.map(([id, ...box]) => [id, box]));
  const from = reflowed ? 2 : 0;
  return rest.kids.filter(([id, ...was]) => {
    const box = now.get(standIns.get(id)) ?? now.get(id);
    return !!box && !sameBox(box.slice(from), was.slice(from));
  }).map(([id]) => id);
}

export const shiftedKid = (kids, rest, standIns, reflowed) => shiftedKids(kids, rest, standIns, reflowed)[0];

/**
 * FR-2.2: 'finished' (nothing is left to do), 'untouched', 'whole' or 'half' with its faults. `read` is what the plugin
 * found of the unit; `context` holds the rest of its parent, the copies that stand for mains, and whether a variant
 * block has left, which moves the layers around it: at any time (`reflowed`), or since the places were read (`since`).
 */
export function unitVerdict(u, read, { rest = null, standIns = new Map(), reflowed = false, since = reflowed, saved = true, laid = false } = {}) {
  const finished = { state: 'finished', faults: [] };
  if (!read?.main) return finished;
  const inParent = read.main.parent === u.p;
  const inHome = !!u.h && read.main.parent === u.h;
  if (!inParent && !inHome) return finished;
  // FR-2.3: the screen is gone, and no copy can be in it
  if (read.gone) {
    if (!inHome) return finished;
    if (read.home && !inside(read.main.box, read.home)) return { state: 'half', faults: ['outside'] };
    return { state: 'whole', faults: [] };
  }
  const copy = u.bare ? null : ownCopy(u, read.copies, rest);
  // checked in the file: all was in its place then, so what differs now is the user's doing
  if (saved && u.st === 'checked') {
    // except that Penpot can have taken the move back and left the copy the lock names
    if (inParent && !!copy && copy.id === u.copy) return { state: 'half', faults: ['extra'] };
    return inHome && (u.bare || copy) ? { state: 'whole', faults: [] } : finished;
  }
  // the file says the run never began this unit: who moved it home was the user (FR-2.3)
  if (saved && u.st === 'todo' && inHome) return finished;
  const faults = [];
  let layer;
  let layers;
  if (inHome && !u.bare && !copy) faults.push('missing');
  if (copy) {
    if (inParent) faults.push('extra');
    const fault = copyFault(u, copy, read, rest, reflowed, laid);
    if (fault) faults.push(fault);
  }
  if (inHome && read.home && !inside(read.main.box, read.home)) faults.push('outside');
  if (u.st === 'moving' && rest) {
    if (rest.g && read.g && (rest.g[0] !== read.g[0] || rest.g[1] !== read.g[1])) faults.push('tracks');
    // a layout that a set has left places its children anew
    else if (!(since && u.l)) {
      // FR-4.7: where the place of the copy says nothing, it is not one of the other layers either
      const free = !!copy && ((read.lay && !copy.abs) || frameChanged(rest, read));
      const others = free ? { ...rest, kids: rest.kids.filter(([id]) => id !== u.id) } : rest;
      const moved = shiftedKids(read.kids, others, standIns, since);
      if (moved.length) {
        faults.push('shifted');
        [layer] = moved;
        layers = moved.length;
      }
    }
  }
  // `still`: the main is in its screen yet, with no copy beside it, so the run has to move it
  if (faults.length) return { state: 'half', faults, still: (inParent && !copy) || undefined, layer, layers };
  return { state: inHome ? 'whole' : 'untouched', faults };
}

/**
 * `saved` is false when the lock of the file is gone: what the browser says was checked may not be in the file. `laid`
 * is the id of the unit whose parent was just laid out.
 */
export function verdictsOf(lock, reads, saved, laid) {
  const standIns = new Map();
  for (const u of lock.units) {
    const copy = !u.bare && reads[u.id] && ownCopy(u, reads[u.id].copies, lock.rest?.[u.p]);
    if (copy) standIns.set(u.id, copy.id);
  }
  const left = lock.units.filter((u) => u.bare && reads[u.id]?.main?.parent !== u.p);
  // the places of a parent are read again before each of its components: only a set in progress is not in them
  const moving = left.filter((u) => u.st === 'moving');
  return Object.fromEntries(lock.units.map((u) => [u.id, unitVerdict(u, reads[u.id], {
    rest: lock.rest?.[u.p], standIns, reflowed: reflowedBy(left, u), since: reflowedBy(moving, u), saved, laid: laid === u.id,
  })]));
}

/**
 * SRS-36 FR-1.4, FR-2.3: the one rule for locks that go without Ignore: never while a unit is broken. At the `end` of a
 * run no unit may be in progress either. With `left` the user has continued, or a rollback is over, and what stays
 * unmoved does not hold them. A lock that is found asks nothing when every unit was moved, or none was.
 */
export function mayGo(lock, verdicts, when = 'found') {
  const states = lock.units.map((u) => verdicts[u.id].state);
  if (states.includes('half')) return false;
  if (when === 'end') return !lock.units.some((u) => u.st === 'moving');
  return when === 'left' || states.every((s) => s !== 'untouched') || states.every((s) => s !== 'whole');
}

/**
 * What to do with the locks. `live` is true when a tab may still hold the run: without it a lock that this browser
 * holds too is its own, however young (FR-2.4, FR-1.5).
 * @returns {{ action: 'none'|'clear'|'other'|'ask', lock?: object, verdicts?: object, summary?: object }}
 */
export function judgeLock({ file, browser, ended = [], session, now, live = true }, reads) {
  const lock = pickLock(file, browser);
  if (!lock) return { action: 'none' };
  if (ended.includes(lock.run)) return { action: 'clear', lock };
  // a colleague who continued the run holds its id too: the session of the file says who has it
  const mine = browser?.run === lock.run && !live && (!file || file.by === browser.by);
  if (!mine && lock.by !== session && now - lock.at < OTHER_MS) return { action: 'other', lock };
  const verdicts = verdictsOf(lock, reads ?? {}, !!file);
  if (mayGo(lock, verdicts)) return { action: 'clear', lock };
  const summary = {
    total: lock.units.length,
    moved: lock.units.filter((u) => verdicts[u.id].state === 'whole' || (verdicts[u.id].state === 'finished' && u.st === 'checked')).length,
    faults: lock.units.flatMap((u) => verdicts[u.id].faults.length
      ? [{
        id: u.id, faults: verdicts[u.id].faults, name: reads[u.id].name, screen: reads[u.id].screen,
        layer: reads[u.id].names?.[verdicts[u.id].layer], layers: verdicts[u.id].layers,
      }] : []),
  };
  return { action: 'ask', lock, verdicts, summary };
}

/** FR-3.2: a component that is not as it was when the run was approved, or would go to another home, is left out. */
export const sameAsApproved = (u, state, homeId, approved = u.h) => state.parentId === u.p && hashOf(state) === u.q
  && sameBox([state.w, state.h], u.box.slice(2)) && (!approved || approved === homeId);
