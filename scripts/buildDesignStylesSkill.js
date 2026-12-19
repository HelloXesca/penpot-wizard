#!/usr/bin/env node
// SRS-8 FR-11.5, FR-12.2, Q-2: extract the built-in `design-styles` skill from the design styles
// RAG database (public/designRagToolContents.zip), the only copy of the catalog in this repo.
//
//   node scripts/buildDesignStylesSkill.js   write src/assets/skills/design-styles/
//
// Q-2: this runs once. After that the skill files are the source and may be edited by hand;
// re-running overwrites hand edits. The RAG database stays until evaluation E-1 (D-4).
//
// Output (FR-11.2, FR-11.4): SKILL.md (the index: one line per style) and styles/<id>.md (one file
// per style, starting with name:, title:, tags: and use-when: lines so skill-grep finds them).

import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT_DIR = path.join(root, 'src/assets/skills/design-styles');
const DB = path.join(root, 'public/designRagToolContents.zip');

export const SKILL_INDEX_JS = `// SRS-8 FR-2.1: this skill's files, bundled as one chunk that loads when the skill is first used.
export default import.meta.glob(['./**/*', '!./index.js'], { query: '?raw', import: 'default', eager: true });
`;

const SECTION_ORDER = ['intent', 'palette', 'rules', 'typography', 'layout', 'accessibility', 'icon-libraries', 'imagery'];

/** `style: x | name: y | key: value` → { style, name, key }. */
export function parseChunk(text) {
  const out = {};
  for (const part of String(text).split(' | ')) {
    const i = part.indexOf(': ');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 2).trim();
  }
  return out;
}

/** "a.; b; still b.; c." → ["a.", "b; still b.", "c."]: items end with a sentence mark before ";". */
const items = (value = '') => value.split(/(?<=[.!?]);\s+/).map((s) => s.trim()).filter(Boolean);
const list = (value) => items(value).map((s) => `- ${s}`).join('\n');
const firstSentence = (s = '') => (/^.*?[.!?](\s|$)/.exec(s)?.[0] ?? s).trim();

/**
 * @param {{id:string, text:string}[]} docs  the RAG documents (without embeddings)
 * @returns {Record<string,string>} path → text
 */
export function buildDesignStylesSkill(docs) {
  const styles = new Map();
  for (const doc of docs) {
    const [styleId, section] = String(doc.id).split(':');
    if (styleId === 'styles-index' || !SECTION_ORDER.includes(section)) continue;
    const c = parseChunk(doc.text);
    if (!styles.has(styleId)) styles.set(styleId, { id: styleId, title: c.name ?? styleId, palettes: [] });
    const s = styles.get(styleId);
    if (section === 'palette') s.palettes.push({ name: c.palette, colors: (c.colors ?? '').split(',').map((x) => x.trim()).filter(Boolean) });
    else s[section] = c;
  }

  const files = {};
  const ids = [...styles.keys()].sort();
  for (const id of ids) {
    const s = styles.get(id);
    const intent = s.intent ?? {};
    const uses = items(intent.intentAndUse);
    const parts = [
      `name: ${id}`,
      `title: ${s.title}`,
      `tags: ${intent.keywords ?? ''}`,
      `use-when: ${uses.join(' ')}`,
      '',
      `# ${s.title}`,
      '',
      '## Intent',
      '',
      intent.definition ?? '',
      '',
      list(intent.intentAndUse),
      '',
      '## Palettes',
      '',
      '| Palette | Colors |',
      '|---|---|',
      ...s.palettes.map((p) => `| ${p.name} | ${p.colors.map((x) => `\`${x}\``).join(' ')} |`),
      '',
      '## Rules',
      '',
      list(s.rules?.rules),
      '',
      '## Typography',
      '',
      `Font families: ${s.typography?.families ?? 'not specified'}`,
      '',
      '## Layout',
      '',
      list(s.layout?.layout),
      '',
      '## Accessibility',
      '',
      list(s.accessibility?.accessibility),
      '',
      '## Icon libraries',
      '',
      s['icon-libraries']?.iconLibraries
        ? `${s['icon-libraries'].iconLibraries} (library ids from the icon-libraries skill and the get-icon-list tool).`
        : 'None recommended: pick from the icon-libraries skill to match the rules above.',
      '',
      '## Imagery',
      '',
      list(s.imagery?.imagery),
      '',
    ];
    files[`styles/${id}.md`] = parts.join('\n');
  }

  const index = ids.map((id) => {
    const s = styles.get(id);
    const uses = items(s.intent?.intentAndUse);
    const when = uses.find((u) => /^ideal for/i.test(u)) ?? uses[0] ?? firstSentence(s.intent?.definition);
    return `- **${s.title}** ([styles/${id}.md](styles/${id}.md)): ${when}`;
  });

  files['SKILL.md'] = [
    '---',
    'name: design-styles',
    'description: Catalog of 22 visual design styles (Swiss, Bauhaus, Glassmorphism, Neobrutalism and more), each with palettes, typography, layout rules, accessibility notes, icon libraries and imagery. Use it to choose a style for a brief and to apply that style\'s colors, fonts and rules.',
    'agents: designer, web-projects-director, penpot-wizard',
    '---',
    '',
    '# Design styles',
    '',
    '**Always pick from this catalog; never invent a style.** If no style fits, say so and pick the closest one.',
    '',
    '## How to use it',
    '',
    '1. Choose a style from the list below by what the brief is for. To search by keyword, grep the `tags:` and `use-when:` lines, for example `skill-grep` with pattern `tags:.*(luxury|premium)` and path `/skills/design-styles/styles`.',
    '2. Read only the chosen style\'s file (and a second one if you are comparing). Each file has: Intent, Palettes, Rules, Typography, Layout, Accessibility, Icon libraries and Imagery.',
    '3. Use one of its palettes as given, its font families, and its rules. Name the style and palette you used in your answer.',
    '',
    '## Styles',
    '',
    ...index,
    '',
  ].join('\n');

  return files;
}

async function loadDocs() {
  const { restore } = await import('@orama/plugin-data-persistence');
  const hex = JSON.parse(gunzipSync(readFileSync(DB)).toString('utf8'));
  const db = await restore('binary', hex);
  return Object.values(db.data.docs.docs ?? {}).map(({ id, text }) => ({ id, text }));
}

async function main() {
  const files = buildDesignStylesSkill(await loadDocs());
  rmSync(OUT_DIR, { recursive: true, force: true });
  for (const [p, text] of Object.entries({ ...files, 'index.js': SKILL_INDEX_JS })) {
    mkdirSync(path.dirname(path.join(OUT_DIR, p)), { recursive: true });
    writeFileSync(path.join(OUT_DIR, p), text);
  }
  console.log(`Wrote ${Object.keys(files).length} files to ${path.relative(root, OUT_DIR)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
