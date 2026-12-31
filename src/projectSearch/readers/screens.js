/**
 * SRS-23 FR-1.9, package B (plan 3.2 B2): the screens of the open file, page by page. Not built yet:
 * while BUILT is false the live reader gives no screens record.
 *
 * @typedef {{ name: string, type: string, depth: number, text?: string, cut?: number }} Node
 * @typedef {{ id: string, name: string, boards: { id: string, name: string, nodes: Node[] }[], loose: Node[] }} Page
 */
export const BUILT = false;

/**
 * @param {(payload: object) => Promise<object>} _ask a read of the plugin: { part: 'pages' } or
 *   { part: 'screens', pageId, from, maxNodes }; it gives the reply's payload or throws
 * @param {(p: { done: number, total?: number }) => void} [_onProgress] pages read
 * @returns {Promise<{ pages: Page[], revn?: number, truncated?: ['screens'], writing?: true }>}
 */
export async function readScreens(_ask, _onProgress) {
  throw new Error('not built');
}
