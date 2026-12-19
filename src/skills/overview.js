/**
 * What the Skills tab shows (SRS-8 FR-3.1, FR-4.3, FR-2.5): one row per skill with its status and
 * notices, computed with the same resolver as the turn (no sticky skills, no invocation).
 */
import { resolveSkills, assignedAgents, MAX_LISTED } from './resolve.js';
import { rerootAtSkill, checkSkillPath, SKILL_FILE } from './paths.js';

export const SKILL_TEMPLATE = `---
name: my-skill
description: What this skill is for, and when an agent should use it.
---

# My skill

Write the instructions here. Put long reference material in other files and link to them, for example [colors](colors.md).
`;

const GROUPS = [
  ['file', 'This file'],
  ['personal', 'Personal'],
  ['builtin', 'Built in'],
];

/**
 * @param {object} input
 * @param {object[]} input.builtin   headers (optionally `loaded` skills with files)
 * @param {object[]} input.personal  personal skills with files
 * @param {object[]} [input.file]
 * @param {object} input.on
 * @param {object} input.skillAgents
 * @param {object} [input.approvals]
 * @param {{id:string, name?:string}[]} input.agents
 * @param {{id:string}[]} [input.loadFailures]
 * @param {(id:string) => object|undefined} [input.getBuiltin]
 */
export function skillsOverview({ builtin, personal, file = [], on, skillAgents, approvals = {}, agents, loadFailures = [], getBuiltin = () => undefined }) {
  const agentIds = agents.map((a) => a.id);
  const agentName = (id) => agents.find((a) => a.id === id)?.name ?? id;
  const r = resolveSkills({ builtin, personal, file, on, skillAgents, approvals, agentIds });
  const all = [...file, ...personal, ...builtin];
  const byId = new Map(all.map((s) => [s.id, s]));
  const failed = new Set(loadFailures.map((f) => f.id));

  const listedCount = Object.fromEntries(agentIds.map((id) => [id, r.perAgent[id].listed.length]));

  const rows = all.map((s) => {
    const st = r.status[s.id];
    const notices = [];
    if (st.reason === 'hidden') {
      const winner = byId.get(st.hiddenBy);
      const WINNER_LABEL = { personal: 'your personal skill', file: "this file's skill", builtin: 'the built-in skill' };
      notices.push(
        s.scope === 'builtin' && winner?.scope === 'personal'
          ? `A new built-in skill \`${s.name}\` is hidden by your skill with the same name.`
          : `Hidden: ${WINNER_LABEL[winner?.scope] ?? 'another skill'} with the same name is used instead.`
      );
    }
    if (st.reason === 'needs-review') notices.push('Needs your review');
    if (st.reason === 'incomplete') notices.push(`Incomplete: this file's copy of \`${s.name}\` is missing parts.`);
    if (s.scope === 'file' && s.hint?.updatedBy && st.reason === 'needs-review') {
      notices.push(`Saved by ${s.hint.updatedBy} (as recorded in the file)`);
    }
    for (const a of st.overCapFor) notices.push(`Not listed: ${agentName(a)} already has ${MAX_LISTED} skills`);
    if (failed.has(s.id)) notices.push(`\`${s.name}\` couldn't be loaded. Reload the plugin.`);

    const files = s.files ?? getBuiltin(s.id)?.files;
    return {
      id: s.id,
      scope: s.scope,
      name: s.name,
      summary: String(s.description ?? '').split('\n')[0],
      on: on[s.id] !== false,
      userOnly: !!s.disableModelInvocation,
      agents: assignedAgents(s, skillAgents, agentIds),
      fileCount: files ? Object.keys(files).length : null,
      size: files ? Object.values(files).reduce((n, t) => n + t.length, 0) : null,
      notices,
      editable: s.scope !== 'builtin',
      needsReview: st.reason === 'needs-review',
      incomplete: st.reason === 'incomplete',
    };
  });

  const groups = GROUPS.map(([scope, label]) => ({
    scope,
    label,
    rows: rows.filter((row) => row.scope === scope).sort((a, b) => a.name.localeCompare(b.name)),
  }));
  return { groups, listedCount, winners: r.winners };
}

/** Extensions read as text on import; other files are listed as skipped without reading them. */
export function readableOnImport(path) {
  return checkSkillPath(path).ok;
}

/**
 * Builds a skill's files from imported files (FR-3.2): the SKILL.md closest to the root marks the
 * skill folder, and files outside it are ignored.
 * @param {{path:string, text:string}[]} entries  `path` is the relative path (or the file name)
 * @returns {{ files: Record<string,string>, ignored: string[], missingSkillMd: boolean }}
 */
export function filesFromImport(entries) {
  const { root, mapping, outside } = rerootAtSkill(entries.map((e) => e.path));
  if (root === null) return { files: {}, ignored: entries.map((e) => e.path), missingSkillMd: true };
  const files = {};
  for (const { from, to } of mapping) {
    const entry = entries.find((e) => e.path === from);
    files[to] = entry.text;
  }
  return { files, ignored: outside, missingSkillMd: !(SKILL_FILE in files) };
}

/** "12.3K characters" style size. */
export function formatSize(chars) {
  if (chars == null) return '';
  if (chars < 1000) return `${chars} characters`;
  return `${(chars / 1000).toFixed(chars < 10000 ? 1 : 0)}K characters`;
}
