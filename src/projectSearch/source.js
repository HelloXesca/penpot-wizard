/**
 * SRS-23 FR-1.10: where the project content comes from. The panel asks the plugin for it.
 * `ProjectSourceProvider` is the seam between the search and where its content comes from: the
 * index with dirty flags (index.js, step 3), which reads the plugin through `createLiveReader`.
 *
 * @typedef {object} ProjectSource
 * @property {string} key
 * @property {'file'|'library'} kind
 * @property {string} id
 * @property {string} name
 * @property {number} [revn] the file's revision number, read before the content (FR-2.9)
 * @property {{components: object[], colors: object[], typographies: object[], tokens: object[]}} assets
 * @property {string[]} unread parts Penpot did not give
 * @property {string[]} [truncated] parts read in part: cut at the item cap, or with items Penpot failed to give
 * @property {true} [writing] a write was running when the plugin read it
 * @property {string} [hash] libraries: of the content, for the next check
 * @property {import('./readers/screens.js').Page[]} [pages] the file, once its screens are read
 * @property {import('./readers/comments.js').Thread[]} [comments] the file, once its comments are read
 *
 * @typedef {{ sources: ProjectSource[], notRead: string[], ms?: number }} ProjectSnapshot
 * @typedef {{ load: () => Promise<ProjectSnapshot> }} ProjectSourceProvider
 */
import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import * as comments from './readers/comments.js';
import * as screens from './readers/screens.js';

export const PARTS = Object.freeze(['components', 'colors', 'typographies', 'tokens']);
export const READ_TIMEOUT_MS = 10000;

/** The reply's four parts as a source holds them: the items, and the parts Penpot did not give. */
const contentOf = (parts) => ({
  assets: Object.fromEntries(PARTS.map((p) => [p, parts[p]?.items ?? []])),
  unread: PARTS.filter((p) => !parts[p]?.items),
});

/** One library of a check reply, as the index takes it. */
function checked(answer) {
  const source = answer?.source;
  if (!source) return answer;
  const { parts = {}, truncated = [], ...rest } = source;
  return { source: { ...rest, ...contentOf(parts), truncated } };
}

/** @returns {ProjectSnapshot} */
function snapshotOf(reply) {
  const { file, parts, truncated = [], ms, writing } = reply?.payload ?? {};
  if (!reply?.success || !parts) throw new Error(reply?.success ? 'the plugin is not available' : reply?.message || 'the plugin could not read it');
  return {
    sources: [
      {
        key: 'project',
        kind: 'file',
        id: file?.id ?? '',
        name: file?.name ?? '',
        revn: file?.revn,
        ...contentOf(parts),
        truncated,
        ...(writing ? { writing } : {}),
      },
    ],
    // This provider reads the open file alone; the index reads the libraries through `check`.
    notRead: ['/libraries'],
    ms,
  };
}

/**
 * The live plugin as the index reads it (index.js SourceReader).
 * @returns {import('./index.js').SourceReader}
 */
export function createLiveReader({ send = (...args) => sendMessageToPlugin(...args), timeoutMs = READ_TIMEOUT_MS } = {}) {
  // fromPanel: a read must not take the rollback notice of the agent's next write (gate.js).
  const ask = (type, payload = {}) => send(type, { ...payload, fromPanel: true }, { timeoutMs });
  /** A read of one part (`payload.part`); it gives the reply's payload or throws. */
  const askPart = async (payload) => {
    const reply = await ask(ClientQueryType.READ_PROJECT_ASSETS, payload);
    if (!reply?.success) throw new Error(reply?.message || 'the plugin could not read it');
    return reply.payload;
  };
  const PART_READERS = { screens: screens.readScreens, comments: comments.readComments };
  const fileRef = (key, part) => ({ key, kind: 'file', ...(part ? { part } : {}), id: '', name: '' });
  return {
    // A part that is not built has no record, so nothing is said or waited about it.
    refs: () => [
      fileRef('project'),
      ...(screens.BUILT ? [fileRef('project#screens', 'screens')] : []),
      ...(comments.BUILT ? [fileRef('project#comments', 'comments')] : []),
    ],
    read: async (ref, onProgress, previous) =>
      ref?.part
        ? PART_READERS[ref.part](askPart, onProgress, previous)
        : snapshotOf(await ask(ClientQueryType.READ_PROJECT_ASSETS)).sources[0],
    check: async (known) => {
      const reply = await ask(ClientQueryType.READ_PROJECT_ASSETS, { part: 'check', known });
      const { file, connected, libraries } = reply?.payload ?? {};
      if (!reply?.success || !Array.isArray(connected) || !libraries) throw new Error(reply?.message || 'the libraries could not be checked');
      return { ...(file ? { file: { id: file.id } } : {}), connected, libraries: Object.fromEntries(Object.entries(libraries).map(([id, answer]) => [id, checked(answer)])) };
    },
    revn: async () => {
      const reply = await ask(ClientQueryType.READ_PROJECT_ASSETS, { only: 'revn' });
      const { file, writing } = reply?.payload ?? {};
      // A write that is running counts as "cannot be read": the file is then out of date. Its id still counts.
      const revn = writing ? null : file?.revn ?? null;
      return !reply?.success || (revn === null && !file?.id) ? null : { revn, id: file?.id };
    },
    lists: async () => {
      const reply = await ask(ClientQueryType.GET_AVAILABLE_LIBRARIES, { namesOnly: true });
      const { libraries, file } = reply?.payload ?? {};
      if (!reply?.success || !Array.isArray(libraries)) throw new Error(reply?.message || 'the library lists could not be read');
      const named = (list) => list.map(({ id, name }) => ({ id, name }));
      return {
        ...(file ? { file: { id: file.id } } : {}),
        connected: named(libraries.filter((l) => l.connected)),
        notConnected: named(libraries.filter((l) => !l.connected)),
      };
    },
  };
}

/**
 * Reads the open file on every call; calls made while a read is running share it.
 * @returns {ProjectSourceProvider}
 */
export function createLiveProvider({ send = (...args) => sendMessageToPlugin(...args), timeoutMs = READ_TIMEOUT_MS } = {}) {
  let inFlight = null;
  const read = async () => {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`the plugin did not answer within ${timeoutMs} ms`)), timeoutMs);
    });
    try {
      // fromPanel: a read must not take the rollback notice of the agent's next write (gate.js).
      const request = Promise.resolve(send(ClientQueryType.READ_PROJECT_ASSETS, { fromPanel: true }, { timeoutMs }));
      return snapshotOf(await Promise.race([request, late]));
    } finally {
      clearTimeout(timer);
    }
  };
  return {
    load() {
      inFlight ??= read().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
  };
}
