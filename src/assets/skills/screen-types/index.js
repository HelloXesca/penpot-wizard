// Bundles this skill's files into one chunk (SRS-8 FR-2.1).
export default import.meta.glob(['./**/*', '!./index.js'], { query: '?raw', import: 'default', eager: true });
