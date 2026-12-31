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
    return lock?.v === 2 && Array.isArray(lock.units) ? lock : null;
  } catch {
    return null;
  }
}

const started = (lock) => Number(lock.run.split('-')[1]) || 0;
const STATES = ['todo', 'moving', 'checked'];

/** FR-2.2: the newer run counts. Of the same run, a unit is as far as either lock says, with the copy id of either. */
export function pickLock(file, browser) {
  if (!file || !browser) return file ?? browser ?? null;
  if (file.run !== browser.run) return started(file) > started(browser) ? file : browser;
  const other = new Map(browser.units.map((u) => [u.id, u]));
  const units = file.units.map((u) => {
    const b = other.get(u.id);
    if (!b) return u;
    const st = STATES[Math.max(STATES.indexOf(u.st), STATES.indexOf(b.st))];
    return { ...u, st, copy: u.copy ?? b.copy, h: u.h ?? b.h };
  });
  return { ...file, at: Math.max(file.at, browser.at), rest: file.rest ?? browser.rest, units };
}

/** The copy of this run among the copies of the component in the old parent: that of the lock, or one that is new. */
export function ownCopy(u, copies, rest) {
  const named = copies.find((c) => c.id === u.copy);
  if (named) return named;
  const before = rest && new Set(rest.kids.map(([id]) => id));
  return copies.find((c) => (before ? !before.has(c.id) : sameBox(c.box, u.box))) ?? null;
}

const inside = (box, home) => box[0] >= home[0] - 0.5 && box[1] >= home[1] - 0.5
  && box[0] + box[2] <= home[0] + home[2] + 0.5 && box[1] + box[3] <= home[1] + home[3] + 0.5;

const misplaced = (u, copy, read, rest, reflowed) => (!reflowed && !sameBox(copy.box, u.box))
  // the order says something only while nothing was added to the parent or taken from it
  || (rest && read.count === rest.kids.length && copy.i !== u.i)
  || (!!u.cell && !!copy.cell && ['row', 'column', 'rowSpan', 'columnSpan'].some((k) => copy.cell[k] !== u.cell[k]));

/** A child of the parent that is not where it stood; the copy of the run stands for its main. */
function shifted(read, rest, standIns, reflowed) {
  const now = new Map(read.kids.map(([id, ...box]) => [id, box]));
  return rest.kids.some(([id, ...was]) => {
    const box = now.get(standIns.get(id) ?? id);
    return !!box && !sameBox(box.slice(reflowed ? 2 : 0), was.slice(reflowed ? 2 : 0));
  });
}

/**
 * FR-2.2: 'finished' (nothing is left to do), 'untouched', 'whole' or 'half' with its faults. `read` is what the plugin
 * found of the unit; `context` holds the rest of its parent, the copies that stand for mains, and whether a variant
 * block has left the parent, which moves the layers around it.
 */
export function unitVerdict(u, read, { rest = null, standIns = new Map(), reflowed = false } = {}) {
  const finished = { state: 'finished', faults: [] };
  if (!read?.main) return finished;
  const inParent = read.main.parent === u.p;
  const inHome = !!u.h && read.main.parent === u.h;
  if (!inParent && !inHome) return finished;
  const copy = u.bare ? null : ownCopy(u, read.copies, rest);
  const faults = [];
  if (inHome && !u.bare && !copy) {
    // the user deleted the copy of a unit that was checked
    if (u.st === 'checked') return finished;
    faults.push('missing');
  }
  if (copy) {
    if (inParent) faults.push('extra');
    if (misplaced(u, copy, read, rest, reflowed)) faults.push('misplaced');
  }
  if (inHome && read.home && !inside(read.main.box, read.home)) faults.push('outside');
  if (u.st === 'moving' && rest) {
    if (rest.g && read.g && (rest.g[0] !== read.g[0] || rest.g[1] !== read.g[1])) faults.push('tracks');
    else if (shifted(read, rest, standIns, reflowed)) faults.push('shifted');
  }
  if (faults.length) return { state: 'half', faults };
  return { state: inHome ? 'whole' : 'untouched', faults };
}

function verdictsOf(lock, reads) {
  const standIns = new Map();
  for (const u of lock.units) {
    const copy = !u.bare && reads[u.id] && ownCopy(u, reads[u.id].copies, lock.rest?.[u.p]);
    if (copy) standIns.set(u.id, copy.id);
  }
  const left = new Set(lock.units.filter((u) => u.bare && reads[u.id]?.main?.parent !== u.p).map((u) => u.p));
  return Object.fromEntries(lock.units.map((u) => [u.id, unitVerdict(u, reads[u.id], { rest: lock.rest?.[u.p], standIns, reflowed: left.has(u.p) })]));
}

/** True when the question has no reason: every unit was moved and is in its place, or none was moved (FR-2.3). */
const settled = (states) => !states.includes('half')
  && (states.every((s) => s !== 'untouched') || states.every((s) => s !== 'whole'));

/**
 * What to do with the locks. `live` is true when a tab may still hold the run: without it a lock that this browser
 * holds too is its own, however young (FR-2.4, FR-1.5).
 * @returns {{ action: 'none'|'clear'|'other'|'ask', lock?: object, verdicts?: object, summary?: object }}
 */
export function judgeLock({ file, browser, ended = [], session, now, live = true }, reads) {
  const lock = pickLock(file, browser);
  if (!lock) return { action: 'none' };
  if (ended.includes(lock.run)) return { action: 'clear', lock };
  const mine = browser?.run === lock.run && !live;
  if (!mine && lock.by !== session && now - lock.at < OTHER_MS) return { action: 'other', lock };
  const verdicts = verdictsOf(lock, reads ?? {});
  if (settled(Object.values(verdicts).map((v) => v.state))) return { action: 'clear', lock };
  const summary = {
    total: lock.units.length,
    moved: lock.units.filter((u) => verdicts[u.id].state === 'whole' || (verdicts[u.id].state === 'finished' && u.st === 'checked')).length,
    faults: lock.units.flatMap((u) => verdicts[u.id].faults.length
      ? [{ id: u.id, faults: verdicts[u.id].faults, name: reads[u.id].name, screen: reads[u.id].screen }] : []),
  };
  return { action: 'ask', lock, verdicts, summary };
}

/** FR-3.2: a component that is not as it was when the run was approved is left out. */
export const sameAsApproved = (u, state) => state.parentId === u.p && hashOf(state) === u.q
  && sameBox([state.w, state.h], u.box.slice(2));
