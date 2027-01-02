// SRS-38 FR-3.3: what an approval card names, read from the file by id just before the card. Nothing the agent
// wrote is taken over but the ids. An unknown id is a refusal, so no card is shown.
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { errorText, fail, ok, pageById, pp } from './common';
import { findComponent, fullName } from './components';
import { editableCatalog, findTheme, setById } from './tokenThemes';
import { findVersion, versionOut } from './versions';
import { findThread, isMine } from './comments';
import { originalsIn } from '../script/protected';

const readers = {
  'delete-shape': ({ shapeId }) => {
    const shape = pp().currentPage?.getShapeById(shapeId);
    if (!shape) return { error: `Shape with ID ${shapeId} not found.` };
    const { list, over } = originalsIn(shape);
    return { name: shape.name, list: list.map((c) => c.name), componentIds: list.map((c) => c.id), over };
  },
  'modify-tokens-set': ({ setId, tokensToRemove }) => {
    const { c, error } = editableCatalog();
    if (error) return { error: error.message };
    const set = setById(c, setId);
    if (!set) return { error: `Token set ${setId} not found. Use get-tokens-sets.` };
    const here = Array.from(set.tokens ?? []).map((t) => t.name);
    return { name: set.name, list: tokensToRemove.filter((n) => here.includes(n)) };
  },
  'delete-page': ({ pageId }) => {
    const page = pageById(pageId);
    return page ? { name: page.name } : { error: `Page ${pageId} not found. Use get-pages to list pages.` };
  },
  'delete-component': ({ componentId }) => {
    const r = findComponent(componentId);
    if (r.error) return r;
    if (r.lib.id !== pp().library.local.id) return { error: `Component "${r.comp.name}" is in library "${r.lib.name}". Delete it in that file.` };
    if (r.deleted) return { error: `Component "${r.comp.name}" is already deleted.` };
    // what lies in its original goes with it: the other originals are named too
    let found = { list: [], over: true };
    try {
      const main = r.comp.mainInstance();
      found = main ? originalsIn(main) : { list: [], over: false };
    } catch {
      // not known what it holds: the card says so
    }
    const others = found.list.filter((c) => c.id !== componentId);
    return { name: fullName(r.comp), list: others.map((c) => c.name), componentIds: [componentId, ...others.map((c) => c.id)], over: found.over };
  },
  'remove-tokens-set': ({ setId }) => {
    const { c, error } = editableCatalog();
    if (error) return { error: error.message };
    const set = setById(c, setId);
    return set ? { name: set.name, tokens: Array.from(set.tokens ?? []).length } : { error: `Token set ${setId} not found. Use get-tokens-sets.` };
  },
  'delete-token-theme': ({ themeId }) => {
    const { c, error } = editableCatalog();
    if (error) return { error: error.message };
    const theme = findTheme(c, themeId);
    if (!theme) return { error: `Theme ${themeId} not found. Use get-tokens-sets to list themes.` };
    return { name: theme.group ? `${theme.group} / ${theme.name}` : theme.name };
  },
  'restore-version': async ({ createdAt, label }) => {
    const { version, error } = await findVersion(createdAt, label);
    if (error) return { error };
    const found = versionOut(version);
    return { name: found.label, createdAt: found.createdAt };
  },
  'delete-comment': async ({ seqNumber, pageId }) => {
    const { thread, miss } = await findThread(seqNumber, pageId);
    if (miss) return { error: miss.message };
    if (!isMine(thread)) return { error: `Only ${thread.owner?.name ?? 'the person who started it'} can delete this thread. You can resolve it instead.` };
    const [first] = Array.from((await thread.findComments()) ?? []);
    return first ? { name: String(first.content), author: first.user?.name ?? thread.owner.name, seqNumber } : { error: `Comment thread #${seqNumber} could not be read.` };
  },
};

export async function handleReadApprovalTarget({ toolId, input } = {}) {
  try {
    const found = await readers[toolId]?.(input ?? {});
    if (!found || found.error || typeof found.name !== 'string') return fail(found?.error ?? 'Its name could not be read.');
    return ok('', found);
  } catch (error) {
    return fail(errorText(error));
  }
}

export const approvalHandlers = {
  [Q.READ_APPROVAL_TARGET]: { run: handleReadApprovalTarget, gate: {} },
};
