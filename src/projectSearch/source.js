/**
 * SRS-23 FR-1.10: where the project content comes from. The panel asks the plugin for it.
 * `ProjectSourceProvider` is the seam for what comes later: an index with dirty flags (step 3),
 * libraries, screens and comments (step 4).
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
 *
 * @typedef {{ sources: ProjectSource[], notRead: string[], ms?: number }} ProjectSnapshot
 * @typedef {{ load: () => Promise<ProjectSnapshot> }} ProjectSourceProvider
 */
import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';

export const PARTS = Object.freeze(['components', 'colors', 'typographies', 'tokens']);
export const READ_TIMEOUT_MS = 10000;

/** @returns {ProjectSnapshot} */
function snapshotOf(reply) {
  const { file, parts, truncated = [], ms } = reply?.payload ?? {};
  if (!reply?.success || !parts) throw new Error(reply?.success ? 'the plugin is not available' : reply?.message || 'the plugin could not read it');
  return {
    sources: [
      {
        key: 'project',
        kind: 'file',
        id: file?.id ?? '',
        name: file?.name ?? '',
        revn: file?.revn,
        assets: Object.fromEntries(PARTS.map((p) => [p, parts[p]?.items ?? []])),
        unread: PARTS.filter((p) => !parts[p]?.items),
        truncated,
      },
    ],
    // Step 4 reads the connected libraries.
    notRead: ['/libraries'],
    ms,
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
