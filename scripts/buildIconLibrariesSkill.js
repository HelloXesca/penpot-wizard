#!/usr/bin/env node
// SRS-8 FR-12.1, AC-11: generate the built-in `icon-libraries` skill from the icon catalog.
//
//   node scripts/buildIconLibrariesSkill.js          write src/assets/skills/icon-libraries/
//   node scripts/buildIconLibrariesSkill.js --check  exit 1 if the folder is out of date
//
// Sources: src/assets/tools/iconsToolCatalog.json (libraries, licences, styles) and
// public/icon-lists/<library>-<style>.txt (comma-separated icon names, used by get-icon-list).
// Output: SKILL.md (index), libraries/<id>.md (one per library) and names/<id>-<style>.txt
// (one icon name per line, so grep can search every library at once).

import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT_DIR = path.join(root, 'src/assets/skills/icon-libraries');
const CATALOG = path.join(root, 'src/assets/tools/iconsToolCatalog.json');
const LISTS_DIR = path.join(root, 'public/icon-lists');
// The full path, as the skill tools need it: a relative one would be looked up under /skills/.
const NAMES_DIR = '/skills/icon-libraries/names';

/** Short, hand-written notes on each library's look. Libraries missing here get no note. */
const CHARACTER = {
  heroicons: 'Made by the Tailwind CSS team. Small, clean set for product UI; outline on a 24px grid, solid in 24, 20 and 16px.',
  lucide: 'Community fork of Feather. Consistent 2px stroke on a 24px grid; a safe default for app and web UI.',
  tabler: 'The largest set here. 2px stroke on a 24px grid, with a filled variant for part of it; good when you need rare icons.',
  phosphor: 'Six weights of the same icons (thin to bold, fill, duotone); good when one design needs several emphasis levels.',
  iconoir: 'Rounded, friendly 1.5px stroke; a large regular set and a smaller solid set.',
  ionicons: 'Made by the Ionic team for mobile apps; filled, outline and sharp variants of the same icons.',
  mingcute: 'Soft, rounded shapes with matching line and fill sets.',
  flowbite: 'Made for the Flowbite Tailwind UI kit; outline and solid sets for web UI.',
  boxicons: 'Regular and solid UI icons, plus a set of brand logos. Licence CC BY 4.0: credit is required.',
  lineicons: 'Thin line icons for web and marketing pages.',
  circum: 'Light, thin outline icons with a minimal look.',
};

/** Splits a get-icon-list file into names. */
export function parseIconList(text) {
  return String(text)
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function stylesLine(lib, counts) {
  return lib.styles.map((s) => `${s.id} (${counts[`${lib.id}-${s.id}`] ?? 0})`).join(', ');
}

function totalFor(lib, counts) {
  return lib.styles.reduce((n, s) => n + (counts[`${lib.id}-${s.id}`] ?? 0), 0);
}

/**
 * Pure builder: catalog + icon lists → skill files.
 * @param {{libraries: object[]}} catalog
 * @param {Record<string,string>} lists  "<library>-<style>" → raw list text
 * @returns {Record<string,string>} path → text
 */
export function buildIconLibrariesSkill(catalog, lists) {
  const libraries = [...catalog.libraries].sort((a, b) => a.id.localeCompare(b.id));
  const files = {};
  const counts = {};

  for (const lib of libraries) {
    for (const style of lib.styles) {
      const key = `${lib.id}-${style.id}`;
      const names = lists[key] === undefined ? [] : parseIconList(lists[key]);
      counts[key] = names.length;
      if (names.length) files[`names/${key}.txt`] = names.join('\n') + '\n';
    }
  }

  for (const lib of libraries) {
    const rows = lib.styles.map((s) => {
      const key = `${lib.id}-${s.id}`;
      const file = counts[key] ? `\`${NAMES_DIR}/${key}.txt\`` : 'no list';
      return `| \`${s.id}\` | ${s.label} | ${counts[key]} | ${file} |`;
    });
    files[`libraries/${lib.id}.md`] = [
      `# ${lib.name}`,
      '',
      CHARACTER[lib.id] ?? '',
      '',
      `- Library id: \`${lib.id}\``,
      `- Licence: ${lib.license}${lib.attributionRequired ? ' (credit required: add "Icons by ' + lib.name + '" where the design is published)' : ' (no credit required)'}`,
      `- Home page: ${lib.homepage}`,
      '',
      '## Styles',
      '',
      '| Style id | Style | Icons | Names |',
      '|---|---|---|---|',
      ...rows,
      '',
      '## Drawing an icon',
      '',
      `1. Find the name: \`grep\` with a word (for example \`arrow\`) and the path \`${NAMES_DIR}/${lib.id}-<style>.txt\`, or call \`get-icon-list\` with libraryId \`${lib.id}\` and the style id.`,
      `2. Draw it with \`draw-icon\` (libraryId \`${lib.id}\`, styleId, iconName). Use the name exactly as listed.`,
      '',
    ]
      .filter((line, i, all) => !(line === '' && all[i - 1] === ''))
      .join('\n');
  }

  const index = libraries.map(
    (lib) =>
      `| [${lib.name}](libraries/${lib.id}.md) | \`${lib.id}\` | ${lib.license}${lib.attributionRequired ? ', credit required' : ''} | ${totalFor(lib, counts)} | ${stylesLine(lib, counts)} |`
  );
  files['SKILL.md'] = [
    '---',
    'name: icon-libraries',
    'description: The free icon libraries the icon tools can draw from, with their licences, styles and every icon name. Use when choosing an icon library or style for a design, or when looking for an icon by name before calling draw-icon.',
    'agents: designer, illustrator',
    '---',
    '',
    '# Icon libraries',
    '',
    `${libraries.length} free libraries can be drawn with \`draw-icon\`. Use one library, and one style of it, for a whole design; mixing libraries makes stroke widths and corners clash.`,
    '',
    '## Choosing a library',
    '',
    '- Product and app UI: `lucide`, `heroicons` or `tabler` (outline styles).',
    '- Several emphasis levels in one design: `phosphor` (same icons in six weights).',
    '- Mobile apps: `ionicons`.',
    '- Brand logos: `boxicons` style `logos` (credit required).',
    '- A rare icon: search the name lists first; `tabler` and `phosphor` are the largest.',
    '',
    'Read the library file before using a library for the first time: it lists its styles and licence.',
    '',
    '## Libraries',
    '',
    '| Library | Id | Licence | Icons | Styles (icons) |',
    '|---|---|---|---|---|',
    ...index,
    '',
    '## Finding an icon',
    '',
    `Every style has a list of its icon names in \`${NAMES_DIR}/<library>-<style>.txt\`, one name per line.`,
    '',
    `- To find which libraries have an icon, \`grep\` a word (for example \`rocket\`) with the path \`${NAMES_DIR}\`.`,
    '- To see one style\'s names, `read` its file, or call `get-icon-list`.',
    '- Pass the name to `draw-icon` exactly as listed. Never guess a name.',
    '',
  ].join('\n');

  return files;
}

function readLists() {
  const lists = {};
  for (const f of readdirSync(LISTS_DIR)) {
    if (f.endsWith('.txt')) lists[f.slice(0, -4)] = readFileSync(path.join(LISTS_DIR, f), 'utf8');
  }
  return lists;
}

function readTree(dir, prefix = '') {
  const out = {};
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) Object.assign(out, readTree(path.join(dir, entry.name), rel + '/'));
    else out[rel] = readFileSync(path.join(dir, entry.name), 'utf8');
  }
  return out;
}

/** The per-skill index.js (FR-2.1): one lazy chunk holding all of the skill's files. */
export const SKILL_INDEX_JS = `// Generated by scripts/buildIconLibrariesSkill.js. Bundles this skill's files into one chunk (SRS-8 FR-2.1).
export default import.meta.glob(['./**/*', '!./index.js'], { query: '?raw', import: 'default', eager: true });
`;

function main() {
  const check = process.argv.includes('--check');
  const catalog = JSON.parse(readFileSync(CATALOG, 'utf8'));
  const files = { ...buildIconLibrariesSkill(catalog, readLists()), 'index.js': SKILL_INDEX_JS };

  if (check) {
    const current = readTree(OUT_DIR);
    const keys = new Set([...Object.keys(files), ...Object.keys(current)]);
    const stale = [...keys].filter((k) => files[k] !== current[k]);
    if (stale.length) {
      console.error(`icon-libraries skill is out of date (${stale.length} files). Run: node scripts/buildIconLibrariesSkill.js`);
      process.exit(1);
    }
    console.log('icon-libraries skill is up to date.');
    return;
  }

  rmSync(OUT_DIR, { recursive: true, force: true });
  for (const [rel, text] of Object.entries(files)) {
    const target = path.join(OUT_DIR, rel);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  console.log(`Wrote ${Object.keys(files).length} files to ${path.relative(root, OUT_DIR)}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
