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
    return lock?.v === 5 && Array.isArray(lock.units) ? lock : null;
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
    return { ...u, copy: u.copy ?? b.copy, h: u.h ?? b.h, x: u.x ?? b.x };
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

/** True when one of the sets that left can have made the parent of `u` lay out again: its own, or one of its screen. */
export const reflowedBy = (sets, u) => !!u && sets.some((b) => b.p === u.p || (!!b.l && !!u.s && b.s === u.s));

/**
 * FR-4.7: the screen as it was kept. `kids` and `kept.kids` are [id, dx, dy, width, height, rotation] from the corner of
 * the parent. Pairs of [now, kept] when the ids and their order are the same, else false: the copy of a run stands for
 * its main, a main that left may be gone, and the ids of `skip` are left out.
 */
function pairs(read, kept, { standIns, left, skip }) {
  const now = read.kids.filter(([id]) => !skip.has(id));
  const here = new Set(now.map(([id]) => id));
  const was = kept.kids.flatMap(([id, ...box]) => {
    const as = here.has(id) ? id : standIns.get(id) ?? id;
    return !here.has(as) && left.has(id) ? [] : [[as, ...box]];
  });
  return was.length === now.length && was.every(([id], i) => id === now[i][0]) && was.map((k, i) => [now[i], k]);
}

const sameFrame = (a, b, from = 0) => (a && b ? sameBox(a.slice(from), b.slice(from)) : a === b);

// the screen around a nested parent; where it stands is in the parent's place on the page
const sameOuter = (read, kept) => !kept.o || sameFrame(read.o, kept.o, 2);

/** True when the parent and everything in it are as kept. The place of the copy `free` is not compared, only its size. */
function asKept(read, kept, around, free) {
  const all = !!kept && sameOuter(read, kept) && sameFrame(read.f, kept.f) && read.l === kept.l && pairs(read, kept, around);
  return !!all && all.every(([now, was]) => {
    const from = now[0] === free ? 3 : 1;
    return sameBox(now.slice(from), was.slice(from));
  });
}

const sameCell = (a, b) => !!a && ['row', 'column', 'rowSpan', 'columnSpan'].every((k) => a[k] === b[k]);

/**
 * FR-3.4: true when the original can be put back alone: its place is certain. The screen may have moved and other
 * layers may have moved or changed size (not in a grid); nothing else may differ.
 */
function canGoBack(u, read, kept, around, copies) {
  const [copy, more] = copies;
  if (u.x || u.bare || !kept || more || copy?.edited || (copy && copy.id !== u.copy) || read.stray) return false;
  if (!sameBox(read.main.box.slice(2), u.box.slice(2)) || !sameFrame(read.f, kept.f, 2) || !sameOuter(read, kept) || read.l !== kept.l) return false;
  if (copy && u.cell && !sameCell(copy.cell, u.cell)) return false;
  const all = pairs(read, kept, around);
  return !!all && all.every(([now, was]) => {
    const compared = now[0] === copy?.id ? !read.lay : !!kept.g && now[0] !== u.id;
    return !compared || sameBox(now.slice(1), was.slice(1));
  });
}

const GONE = { state: 'gone', left: [] };
const FINISHED = { state: 'finished', left: [] };
const UNTOUCHED = { state: 'untouched', left: [] };

/**
 * FR-2.2, FR-4.7: 'gone' (nothing of it is ours any more), 'finished' (moved, all in place), 'untouched' (the screen is
 * as the plugin left it; `left` says what is still to do) or 'changed' (it is not, or the plugin cannot tell: nothing is
 * written). The one rule for the question and for the check after a repair. `around` holds the copies that stand for
 * mains, the mains that left and the copies beside a main. `laid` says that the parent was just laid out.
 */
export function unitVerdict(u, read, { rest: kept = null, around = { standIns: new Map(), left: new Set(), skip: new Set() }, saved = true, laid = false } = {}) {
  const inParent = read?.main?.parent === u.p;
  const inHome = !!u.h && read?.main?.parent === u.h;
  if (!inParent && !inHome) return GONE;
  if (read.gone) return inHome && !(saved && u.st === 'todo') ? FINISHED : GONE;
  const own = u.bare ? null : ownCopy(u, read.copies, kept);
  // checked in the file: all was in its place then, so what differs now is the user's doing; except that Penpot can have
  // taken the move back and left the copy the lock names
  if (saved && u.st === 'checked') {
    if (!(inParent && own && own.id === u.copy)) return inHome && (u.bare || own) ? FINISHED : GONE;
  } else if (saved && u.st === 'todo' && inHome) return GONE;
  const before = kept && new Set(kept.kids.map(([id]) => id));
  const copies = !own ? [] : read.copies.filter((c) => c.id === own.id || (own.id !== u.copy && !before?.has(c.id)));
  const outside = inHome && !!read.home && !inside(read.main.box, read.home);
  const back = () => canGoBack(u, read, kept, around, copies);
  const changed = (...left) => ({ state: 'changed', left: outside ? [...left, 'outside'] : left, back: back() });
  const untouched = (left) => ({ state: 'untouched', left: [left], back: back() });
  // what the user changed in the copy is theirs: nothing is repaired around it; a moved and checked one does not hold
  if (own?.edited && !laid && (inParent || u.st !== 'checked')) return changed(...(inParent ? ['extra', 'edited'] : ['edited']));
  // FR-3.2: a repair that did not pass its check is not tried again
  if (u.x) return changed((inParent && own && 'extra') || (inHome && !u.bare && !own && 'missing') || 'unchecked');
  if (inParent && !own) return UNTOUCHED;
  if (u.bare) return outside ? untouched('outside') : FINISHED;
  if (inParent) {
    const ours = own.id === u.copy && copies.length === 1 && !read.stray && asKept(read, kept, around);
    return ours ? untouched('extra') : changed('extra');
  }
  const free = own && read.lay && !own.abs ? own.id : null;
  const fits = sameBox(read.main.box.slice(2), u.box.slice(2)) && copies.length < 2 && !read.stray
    && !(own && u.cell && !sameCell(own.cell, u.cell)) && asKept(read, kept, around, free);
  if (!own) return fits ? untouched('missing') : changed('missing');
  // FR-4.5: Penpot can still have to place the copy in its layout
  const stale = fits && !!free && !asKept(read, kept, around);
  if (!fits || (stale && laid)) return changed('unchecked');
  if (outside) return untouched('outside');
  return stale ? untouched('layout') : FINISHED;
}

/** What the design holds of the run around every component: see `pairs`. */
function aroundOf(lock, reads) {
  const around = { standIns: new Map(), left: new Set(), skip: new Set() };
  for (const u of lock.units) {
    const read = reads[u.id];
    if (!read) continue;
    const copy = !u.bare && ownCopy(u, read.copies, lock.rest?.[u.p]);
    if (read.main?.parent !== u.p) {
      // one that no run has begun was taken out by somebody else: its screen is not as it was
      if (u.st !== 'todo' || u.copy) around.left.add(u.id);
      if (copy) around.standIns.set(u.id, copy.id);
    } else if (copy && copy.id === u.copy) {
      // a screen read after its move holds the copy where Penpot has put the original back
      around.skip.add(copy.id);
      around.standIns.set(copy.id, u.id);
    }
  }
  return around;
}

/**
 * `saved` is false when the lock of the file is gone: what the browser says was checked may not be in the file. `laid`
 * is the id of the unit whose parent was just laid out.
 */
export function verdictsOf(lock, reads, saved, laid) {
  const around = aroundOf(lock, reads);
  return Object.fromEntries(lock.units.map((u) => [u.id, unitVerdict(u, reads[u.id], {
    rest: lock.rest?.[u.p], around, saved, laid: laid === u.id,
  })]));
}

/** True when something of this unit is not settled. */
export const unsettled = (verdict) => verdict.state === 'changed' || verdict.left.length > 0;

/**
 * SRS-36 FR-1.4, FR-2.3: the one rule for locks that go without Ignore: never while a unit is changed or has something
 * left. At the `end` of a run no unit may be in progress either. With `left` the user has continued, or a rollback is
 * over, and what stays unmoved does not hold them. A lock that is found asks nothing when every unit was moved, or none
 * was.
 */
export function mayGo(lock, verdicts, when = 'found') {
  const all = lock.units.map((u) => verdicts[u.id]);
  if (all.some(unsettled)) return false;
  if (when === 'end') return !lock.units.some((u) => u.st === 'moving');
  return when === 'left' || all.every((v) => v.state !== 'untouched') || all.every((v) => v.state !== 'finished');
}

/**
 * FR-3.4: true when a screen of the run with nothing unfinished is not as kept, or a moved component is not as it was:
 * somebody changed it, and restoring the version would take that back. Where a variant set left, the layout has run since: nobody can tell.
 */
function changedElsewhere(lock, reads, verdicts) {
  const around = aroundOf(lock, reads);
  const asked = new Set(lock.units.filter((u) => unsettled(verdicts[u.id])).map((u) => u.p));
  // when a set leaves, only a layout or a group moves anything
  const sets = lock.units.filter((u) => u.bare && (u.l || u.gr) && around.left.has(u.id))
    .map((u) => (u.gr === 2 ? { ...u, l: true } : u));
  return lock.units.some((u) => {
    const read = reads[u.id];
    const kept = lock.rest?.[u.p];
    // a component or its screen that was deleted, or one taken somewhere else, or a moved one that was resized
    if (!read?.main || read.gone || verdicts[u.id].state === 'gone') return true;
    if (u.st === 'checked' && !sameBox(read.main.box.slice(2), u.box.slice(2))) return true;
    // restoring the version would overwrite what was edited inside a copy or an original
    if (!u.e || read.inside !== u.e || (!u.bare && ownCopy(u, read.copies, kept)?.edited)) return true;
    return !!u.s && !asked.has(u.p) && !reflowedBy(sets, u) && !!kept && !asKept(read, kept, around);
  });
}

// SRS-36 D-3: false leaves Go back after a change out: the question then has only Ignore and says why
const PUT_BACK = true;

/**
 * FR-3.2 to FR-3.4: what the question offers besides Ignore. Continue only on screens as the plugin left them; the
 * version only when no screen of the run differs; else the components are put back alone, where that is certain.
 */
export function answers({ changed, elsewhere, faults }) {
  const restore = !changed && !elsewhere;
  return { go: !changed, restore, back: PUT_BACK && !restore && faults.length > 0 && faults.every((f) => f.back) };
}

/**
 * What to do with the locks. `live` is true when a tab may still hold the run: without it a lock that this browser
 * holds too is its own, however young (FR-2.4, FR-1.5). A lock of a run that ended goes without a question only when
 * nothing of it is unsettled: undo can bring a half state back.
 * @returns {{ action: 'none'|'clear'|'other'|'ask', lock?: object, verdicts?: object, summary?: object }}
 */
export function judgeLock({ file, browser, ended = [], session, now, live = true }, reads) {
  const lock = pickLock(file, browser);
  if (!lock) return { action: 'none' };
  const verdicts = verdictsOf(lock, reads ?? {}, !!file);
  const over = ended.includes(lock.run);
  if (over && !lock.units.some((u) => unsettled(verdicts[u.id]))) return { action: 'clear', lock };
  // a colleague who continued the run holds its id too: the session of the file says who has it
  const mine = browser?.run === lock.run && !live && (!file || file.by === browser.by);
  if (!over && !mine && lock.by !== session && now - lock.at < OTHER_MS) return { action: 'other', lock };
  if (mayGo(lock, verdicts)) return { action: 'clear', lock };
  const summary = {
    total: lock.units.length,
    moved: lock.units.filter((u) => verdicts[u.id].state === 'finished' || (verdicts[u.id].state === 'gone' && u.st === 'checked')).length,
    changed: lock.units.some((u) => verdicts[u.id].state === 'changed'),
    elsewhere: changedElsewhere(lock, reads ?? {}, verdicts),
    faults: lock.units.filter((u) => unsettled(verdicts[u.id])).map((u) => ({
      id: u.id, left: verdicts[u.id].left, changed: verdicts[u.id].state === 'changed', back: !!verdicts[u.id].back,
      // a Go back that was undone since: the original is not in its screen, so it is not said to be
      x: u.x === 2 && reads[u.id].main.parent !== u.p ? 0 : u.x,
      name: reads[u.id].name, screen: reads[u.id].screen, home: reads[u.id].homeName,
    })),
  };
  return { action: 'ask', lock, verdicts, summary };
}

/**
 * The first child of a parent that is not where it stood during a run; the copy of the run stands for its main. A child
 * that is gone says nothing. With `reflowed` only sizes and rotation are compared.
 */
export function shiftedKid(kids, rest, standIns, reflowed) {
  const now = new Map(kids.map(([id, ...box]) => [id, box]));
  const from = reflowed ? 2 : 0;
  return rest.kids.find(([id, ...was]) => {
    const box = now.get(standIns.get(id)) ?? now.get(id);
    return !!box && !sameBox(box.slice(from), was.slice(from));
  })?.[0];
}

/** FR-3.2: a component that is not as it was when the run was approved, or would go to another home, is left out. */
export const sameAsApproved = (u, state, homeId, approved = u.h) => state.parentId === u.p && hashOf(state) === u.q
  && sameBox([state.w, state.h], u.box.slice(2, 4)) && (!approved || approved === homeId);
