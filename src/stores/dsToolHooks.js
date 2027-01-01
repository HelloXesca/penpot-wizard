// SRS-25 FR-1.6, SRS-37 FR-7: what the panel adds around agent tool calls. A component created outside the
// home is told to the agent, and the user gets their page back when the turn that opened another one ends.
import { ClientQueryType, PluginMessageType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { isFromPluginHost } from '@/utils/messageSource';
import { decideHome, inHome } from '@/utils/dsHome';
import { OUTSIDE_HOME } from '@/assets/healthTexts';
import { relocationBuilt } from '@/utils/relocationSwitch';
import { $dsHome, readHome, readPages } from './dsHomeStore';

export { OUTSIDE_HOME };
export const outsideMany = (n) => `${n} of these components are outside the home. Do not move them. Tell the user${relocationBuilt() ? ' to use Plan the move' : ''}.`;
export const BUILDER_ID = 'component-builder';
const CREATES = ['create-component', 'convert-to-component'];

let transport = null;
/**
 * The pages the agents opened: { before: the page the user chose last, expected: where they are if they stayed there,
 * own: Set of those pages, during: ?string[], turnOnly: another agent than the Component Builder opened one }, or
 * null when none was opened.
 */
let visit = null;
let running = 0; // the builds of the Component Builder that have not ended; they can run side by side
let ended = false; // the turn is over: whoever ends last, a call or a build, takes the user back

const send = (type, payload) => (transport ?? sendMessageToPlugin)(type, { ...payload, fromPanel: true });
const read = async (payload) => {
  const res = await send(ClientQueryType.READ_DS, payload);
  return res?.success && !res.payload?.pluginUnavailable ? res.payload : null;
};
const agentOf = (options) => options?.experimental_context?.delegationChain?.at(-1) ?? null;

/** The home, and the unit of a component just made. The write marks the home old; it is read again if it was not. */
async function madeUnit(componentId) {
  const find = (state) => ({ state, unit: state.units.find((u) => u.componentIds.includes(componentId)) });
  const found = find(await readHome());
  return found.unit ? found : find(await readHome({ force: true }));
}

/**
 * Whether the new component is in the home. A read of the whole file takes seconds in a large one, so the last
 * home read of this file, old or not, is tried first with the component alone: it can only miss a note.
 */
async function madeInHome(componentId) {
  const { home } = $dsHome.get();
  if (home) {
    const top = (await read({ part: 'where', ids: [componentId] }))?.tops[0];
    if (top && inHome({ top }, home)) return true;
  }
  const { state, unit } = await madeUnit(componentId);
  return !unit || state.status !== 'ready' || inHome(unit, state.home);
}

/**
 * How many of the components a script made stand outside the home. One read places them all. When some seem
 * outside, the pages, boards and choice of the moment are tried first (a small read); if some still do, the whole
 * file is read, once, and decides: the script can have filled the home itself.
 */
async function countOutside(ids) {
  const { home } = $dsHome.get();
  const tops = async () => (await read({ part: 'where', ids }))?.tops ?? [];
  const missed = (list, where) => list.filter((top) => !inHome({ top }, where));
  let outside;
  if (home) {
    outside = missed(await tops(), home);
    const now = outside.length ? await readPages(read) : null;
    if (now) {
      const { session, units, tops: seen } = $dsHome.get();
      outside = missed(outside, decideHome({ stored: session ?? now.stored, pages: now.pages, units, tops: seen }));
    }
    if (!outside.length) return 0;
  }
  const state = await readHome({ force: true });
  if (state.status !== 'ready') return 0;
  return missed(outside ?? (await tops()), state.home).length;
}

/** The result of a script, with one note when components it made are outside the home. Nothing else changes. */
export async function noteScriptComponents(result) {
  const ids = result?.createdComponentIds;
  if (!ids?.length) return result;
  try {
    const n = await countOutside(ids);
    return n ? { ...result, note: n === 1 ? OUTSIDE_HOME : outsideMany(n) } : result;
  } catch {
    return result;
  }
}

export function withHomeNote(toolId, fn) {
  if (!CREATES.includes(toolId)) return fn;
  return async (input, options) => {
    const result = await fn(input, options);
    const componentId = result?.success ? result.payload?.componentId : null;
    if (!componentId) return result;
    try {
      if (await madeInHome(componentId)) return result;
      return { ...result, message: `${result.message} ${OUTSIDE_HOME}`, payload: { ...result.payload, outsideHome: true } };
    } catch {
      return result; // the check never changes what the creation did
    }
  };
}

// the tool calls that can leave the user on another page
const OPENS = ['open-page', 'create-page', 'create-variant-set', 'delete-page', 'focus-shapes'];
const opens = (toolId, input) => toolId !== 'create-page' || !!input?.open;

/** The page a call left open, or null. delete-page and focus-shapes say it only when they opened one. */
function openedBy(toolId, input, result) {
  const page = result?.payload?.openedPage?.id;
  if (page || (toolId !== 'open-page' && toolId !== 'create-page')) return page ?? null;
  return result?.success ? result.payload?.pageId ?? input.pageId : null;
}

export function withPageReturn(toolId, fn) {
  if (!OPENS.includes(toolId)) return fn;
  return async (input, options) => {
    if (!opens(toolId, input)) return fn(input, options);
    // FR-7.2: the user asked to see it, so it is their page now
    if (toolId === 'focus-shapes' || input.forUser) {
      const result = await fn(input, options);
      const shown = openedBy(toolId, input, result);
      if (shown && visit) visit.before = visit.expected = shown;
      return result;
    }
    if (!visit) {
      const before = (await read({ part: 'open' }).catch(() => null))?.openPageId;
      // another call may have noted the page while this one asked
      if (before && !visit) visit = { before, expected: before, own: new Set(), during: null, calls: 0 };
    }
    const run = visit;
    if (!run) return fn(input, options);
    if (agentOf(options) !== BUILDER_ID) run.turnOnly = true;
    run.during ??= [];
    run.calls += 1;
    if (toolId === 'open-page') run.own.add(input.pageId);
    let result;
    try {
      result = await fn(input, options);
      return result;
    } finally {
      const opened = openedBy(toolId, input, result);
      if (opened) {
        run.expected = opened;
        run.own.add(opened);
      }
      await callEnded(run);
    }
  };
}

async function callEnded(run) {
  // the change of page our own call makes can arrive while it runs
  if (--run.calls) return;
  run.before = run.during.findLast((id) => !run.own.has(id)) ?? run.before;
  run.during = null;
  if (ended) await returnToUserPage({ afterBuild: true });
}

/**
 * FR-7.1: a script can open a page (create-variant-set does), and only its result says so, as `openedPage`
 * { id, from, ids }. Takes that note out of the result, which is for the agent.
 */
export async function scriptPages(options, script) {
  const held = visit;
  if (held) {
    held.during ??= [];
    held.calls += 1;
  }
  let page;
  try {
    const result = await script();
    if (!result?.openedPage) return result;
    const { openedPage, ...rest } = result;
    page = openedPage;
    return rest;
  } finally {
    let run = held ?? visit;
    if (page) {
      run ??= visit = { before: page.from, expected: page.from, own: new Set(), during: null, calls: 0 };
      if (agentOf(options) !== BUILDER_ID) run.turnOnly = true;
      run.expected = page.id;
      for (const id of page.ids) run.own.add(id);
    }
    if (held) await callEnded(held);
    else if (page && ended) await returnToUserPage({ afterBuild: true });
  }
}

/** A turn begins: what the turn before left running no longer takes the user back by itself. */
export function turnStarts() {
  ended = false;
}

/** Starts the run of an agent; call what it returns when the run ends. Only the Component Builder is counted. */
export function builderRun(agentId) {
  if (agentId !== BUILDER_ID) return async () => {};
  running += 1;
  return async () => {
    running -= 1;
    await returnToUserPage({ afterBuild: true });
  };
}

/**
 * When no build and no page call runs any more, the user goes back to the page they chose last, unless they left the
 * page an agent opened. A build that ends before the turn waits for it when another agent opened a page too: it may
 * still draw there. A turn that ends before a call or a build is remembered: the last of them takes the user back.
 */
export async function returnToUserPage({ afterBuild = false } = {}) {
  if (!afterBuild) ended = true;
  if (!visit || running || visit.calls || (!ended && visit.turnOnly)) return;
  const { before, expected } = visit;
  visit = null;
  if (before === expected) return;
  try {
    const now = await read({ part: 'open' });
    if (now?.openPageId !== expected || !now.pageIds.includes(before)) return;
    await send(ClientQueryType.OPEN_PAGE, { pageId: before });
  } catch {
    // the user stays where the turn ended
  }
}

function onMessage(event) {
  if (!visit || !isFromPluginHost(event)) return; // PYA VULN-010
  const { type, payload } = event.data ?? {};
  if (type !== PluginMessageType.PAGE_CHANGE) return;
  if (visit.during) visit.during.push(payload?.pageId);
  // the user moved: that is now their page
  else if (payload?.pageId !== visit.expected) visit.before = visit.expected = payload?.pageId;
}

if (typeof window !== 'undefined') window.addEventListener('message', onMessage);

export function __setDsHooksTransport(fn) {
  transport = fn;
}

export function resetDsToolHooksForTests() {
  transport = null;
  visit = null;
  running = 0;
  ended = false;
}
