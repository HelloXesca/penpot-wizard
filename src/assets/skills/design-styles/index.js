// SRS-8 FR-2.1: this skill's files, bundled as one chunk that loads when the skill is first used.
export default import.meta.glob(['./**/*', '!./index.js'], { query: '?raw', import: 'default', eager: true });
