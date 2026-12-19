/**
 * The per-turn skills snapshot (SRS-8 FR-7.1, FR-7.2, FR-6.6).
 *
 * At send: resolve usability, winners, assignments, the cap and sticky skills; parse `/name`;
 * load the chunk of every visible built-in; capture, for every agent, its visible skills with
 * every file. During the turn only this snapshot is used.
 */
import { resolveSkills, parseSlashInvocation } from './resolve.js';

/**
 * @param {object} input
 * @param {string[]} input.agentIds
 * @param {string} input.activeAgentId
 * @param {'user'|'system'} input.role
 * @param {string} input.text
 * @param {string|null} input.conversationId
 * @param {object[]} input.builtin     built-in headers (no files)
 * @param {object[]} input.personal    personal skills with files
 * @param {object[]} [input.file]      file skills with files and computed hash
 * @param {object} [input.on]
 * @param {object} [input.skillAgents]
 * @param {object} [input.approvals]
 * @param {object[]} [input.sticky]
 * @param {(ids:string[]) => Promise<{loaded:string[], failed:{id:string,error:string}[]}>} input.loadBuiltins
 * @param {(id:string) => object|undefined} input.getBuiltin   a loaded built-in with its files
 * @returns {Promise<object>} snapshot
 */
export async function buildTurnSnapshot({
  agentIds,
  activeAgentId,
  role,
  text,
  conversationId,
  builtin,
  personal,
  file = [],
  on = {},
  skillAgents = {},
  approvals = {},
  sticky = [],
  loadBuiltins,
  getBuiltin,
  maxListed,
}) {
  const base = { builtin, personal, file, on, skillAgents, approvals, sticky, agentIds, ...(maxListed ? { maxListed } : {}) };

  // `/name` reaches winners only (FR-6.6), whatever they are assigned to.
  let invoked = null;
  let invocation = null;
  if (role === 'user') {
    const first = resolveSkills(base);
    invocation = parseSlashInvocation(text, first.winners);
    if (invocation) invoked = { agentId: activeAgentId, skillId: invocation.skill.id };
  }

  let resolved = resolveSkills({ ...base, invoked });

  // Load every visible built-in's chunk; leave out the ones that fail (FR-7.1).
  const visibleBuiltins = new Set();
  for (const view of Object.values(resolved.perAgent)) {
    for (const s of view.visible) if (s.scope === 'builtin') visibleBuiltins.add(s.id);
  }
  const { failed } = visibleBuiltins.size ? await loadBuiltins([...visibleBuiltins]) : { failed: [] };
  if (failed.length) {
    const bad = new Set(failed.map((f) => f.id));
    resolved = resolveSkills({ ...base, builtin: builtin.filter((b) => !bad.has(b.id)), invoked: invoked && bad.has(invoked.skillId) ? null : invoked });
  }

  const withFiles = (s) => (s.scope === 'builtin' ? getBuiltin(s.id) ?? s : s);
  const perAgent = {};
  for (const [agentId, view] of Object.entries(resolved.perAgent)) {
    perAgent[agentId] = {
      listed: view.listed.map(withFiles),
      loaded: view.loaded.map(withFiles),
      visible: view.visible.map(withFiles),
      reAdded: view.reAdded.map((r) => r.skill.id),
      invoked: view.invoked ? view.invoked.id : null,
    };
  }

  return {
    conversationId,
    createdAt: Date.now(),
    perAgent,
    invoked: invoked && perAgent[invoked.agentId]?.invoked === invoked.skillId ? { ...invoked, name: invocation.skill.name } : null,
    status: resolved.status,
    winners: resolved.winners.map((w) => ({ id: w.id, name: w.name, scope: w.scope, description: w.description })),
    loadFailures: failed,
  };
}
