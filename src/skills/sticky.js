/**
 * Sticky skill entries (SRS-8 FR-6.7, FR-7.3): one entry per agent and skill, with the latest
 * `seq`. A skill the user invoked stays `by: 'user'` for the rest of the conversation, even if an
 * agent reads it again later.
 */

/** @returns {{agentId:string, skillId:string, by:'read'|'user', seq:number}[]} */
export function mergeSticky(existing = [], uses = []) {
  const map = new Map();
  for (const e of [...existing, ...uses]) {
    if (!e?.agentId || !e?.skillId) continue;
    const key = `${e.agentId}\u0000${e.skillId}`;
    const prev = map.get(key);
    const by = prev?.by === 'user' || e.by === 'user' ? 'user' : 'read';
    const seq = Math.max(prev?.seq ?? -Infinity, Number(e.seq) || 0);
    map.set(key, { agentId: e.agentId, skillId: e.skillId, by, seq });
  }
  return [...map.values()].sort((a, b) => a.seq - b.seq);
}
