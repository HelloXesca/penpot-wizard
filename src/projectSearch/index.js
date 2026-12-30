/**
 * SRS-23 step 3 (FR-2): the index of the project sources, kept in the panel. No DOM, no stores.
 *
 * @typedef {import('./source.js').ProjectSource} ProjectSource
 * @typedef {{ key: string, kind: 'file'|'library', id: string, name: string }} SourceRef
 *
 * @typedef {object} SourceReader step 4 adds library refs and `check`; nothing else changes
 * @property {() => SourceRef[]} refs step 3: [{ key: 'project', kind: 'file', id: '', name: '' }]
 * @property {(ref: SourceRef, onProgress?: (p: {done: number, total?: number}) => void) => Promise<ProjectSource>} read
 * @property {() => Promise<number|null>} revn null or a rejection = cannot be read
 * @property {() => Promise<{ connected: {id: string, name: string}[], notConnected: {id: string, name: string}[] }>} lists
 * @property {(ref: SourceRef) => Promise<'same'|'changed'>} [check] FR-2.8, step 4
 *
 * @typedef {{ key: string, kind: string, name: string, phase: 'waiting'|'indexing'|'clean'|'stale'|'failed',
 *   dirty: boolean, indexed: boolean, building: boolean, firstBuildMs?: number, error?: string,
 *   progress?: {done: number, total?: number} }} SourceState
 * @typedef {{ phase: 'never'|'reading'|'done'|'failed', connected: {id: string, name: string}[],
 *   notConnected: {id: string, name: string}[] }} ListsState
 * @typedef {import('./source.js').ProjectSnapshot & { state: { sources: Record<string, SourceState>, lists: ListsState } }} ProjectView
 */
export const LIMITS = Object.freeze({ debounceMs: 150, waitMs: 10000, listsMs: 10000, revnMs: 1000, readMs: 10000, retryMs: [1000, 4000] });

const notBuilt = () => {
  throw new Error('not built');
};

/**
 * @param {{ reader: SourceReader, canRead?: () => boolean, now?: () => number, setTimer?: Function, clearTimer?: Function,
 *   auto?: boolean, onChange?: (state: { sources: SourceState[], lists: ListsState }) => void, limits?: typeof LIMITS }} deps
 * @returns {{ start(): void, markDirty(key?: string, reason?: string): void, updateStart(key: string): Promise<void>,
 *   checkRevn(): Promise<void>, beginTurn(): void, refreshLists(): Promise<void>, waitForFresh(limitMs?: number): Promise<boolean>,
 *   retry(key: string): void, reset(): void, view(): ProjectView, load(options?: { waitForFresh?: boolean }): Promise<ProjectView> }}
 */
export function createProjectIndex() {
  return notBuilt();
}
