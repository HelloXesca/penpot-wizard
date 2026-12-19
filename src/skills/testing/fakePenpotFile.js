/**
 * Test double for SRS-8 FR-5: a Penpot file's shared plugin data, reached through the real plugin
 * handlers (src/plugin/skillHandlers.js), as the panel's transport. It behaves as Penpot's source
 * does (SRS-8 §8.1): any string key and value, '' stays as a key, and a user without edit rights
 * has the write refused with the value unchanged.
 */
import { ClientQueryType } from '../../types/types.js';
import { dispatchClientQuery } from '../../plugin/dispatch.js';

export function createFakePenpotFile({ id = 'file-1', name = 'Demo file', userName = 'Ana' } = {}) {
  const spaces = new Map();
  const state = { canEdit: true, writes: 0, hang: false, failReads: false };
  const ns = (n) => {
    if (!spaces.has(n)) spaces.set(n, new Map());
    return spaces.get(n);
  };
  const file = {
    id,
    name,
    getSharedPluginData: (n, k) => (spaces.get(n)?.has(k) ? spaces.get(n).get(k) : null),
    getSharedPluginDataKeys: (n) => [...(spaces.get(n)?.keys() ?? [])],
    setSharedPluginData: (n, k, v) => {
      if (typeof n !== 'string' || !n || typeof k !== 'string' || !k) throw new Error('Not valid');
      if (typeof v !== 'string') throw new Error('Value not valid');
      if (!state.canEdit) return; // the commit is refused; the value does not change
      state.writes += 1;
      ns(n).set(k, v);
    },
  };
  const penpot = { currentFile: file, currentUser: { name: userName } };

  /** Another user (or another tab) writes directly. */
  const put = (key, value, namespace = 'penpot-ai-wizard') => ns(namespace).set(key, value);
  const get = (key, namespace = 'penpot-ai-wizard') => file.getSharedPluginData(namespace, key);

  /** The panel's transport: like sendMessageToPlugin, rejects after `timeoutMs` when hanging. */
  const transport = async (type, payload, { timeoutMs } = {}) => {
    if (state.hang || (state.failReads && type === ClientQueryType.GET_FILE_SKILLS)) {
      await new Promise((r) => setTimeout(r, timeoutMs ?? 20000));
      throw new Error(`Plugin did not respond to ${type} within ${timeoutMs} ms`);
    }
    const prev = globalThis.penpot;
    globalThis.penpot = penpot;
    try {
      return await dispatchClientQuery(type, payload);
    } finally {
      globalThis.penpot = prev;
    }
  };

  return { file, penpot, state, put, get, transport, spaces };
}

/** A transport for a panel with no file open. */
export const noFileTransport = async (type) =>
  type === ClientQueryType.GET_FILE_SKILLS
    ? { success: true, payload: { fileId: null, entries: [] } }
    : { success: false, payload: { error: 'No file is open.' } };
