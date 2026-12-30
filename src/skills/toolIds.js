/** Ids of the file tools (SRS-23 FR-1.1, D-1; SRS-8 FR-6.3). Kept apart so pure modules need no tool code. */
export const SKILL_TOOL_IDS = ['glob', 'read', 'grep'];
/** SRS-23 FR-1.1: old name -> new name. The model is never shown the old names. */
export const LEGACY_SKILL_TOOL_IDS = Object.freeze({ 'skill-glob': 'glob', 'skill-read': 'read', 'skill-grep': 'grep' });
/** The current id for a tool id that may be an old name. */
export const currentToolId = (id) => (Object.hasOwn(LEGACY_SKILL_TOOL_IDS, id) ? LEGACY_SKILL_TOOL_IDS[id] : id);
/** True for the three file tools under either name. */
export const isSkillToolId = (id) => SKILL_TOOL_IDS.includes(currentToolId(id));
