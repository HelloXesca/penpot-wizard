#!/usr/bin/env node
// SRS-32 FR-3: build the design styles RAG database from the `design-styles` skill files, which are
// the source, and check that the two agree.
//
//   npm run rag:design-styles           build public/designRagToolContents.zip and the SKILL.md list (needs network)
//   npm run rag:design-styles:check     fail when skill, SKILL.md and database disagree (offline, FR-3.2)
//   npm run rag:design-styles:verify    embed every record again and compare with the stored vector (needs network)
//   npm run rag:design-styles:evaluate  run the queries the Designer uses (FR-4, needs network)
//
// To change a style: edit src/assets/skills/design-styles/styles/<id>.md, then build.
// TensorFlow is imported only inside loadPlugin(), so --check works without the model.

import { readFileSync, writeFileSync, readdirSync, renameSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { create, insert, search } from '@orama/orama';
import { persist, restore } from '@orama/plugin-data-persistence';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SKILL_DIR = path.join(root, 'src/assets/skills/design-styles');
export const DB_PATH = path.join(root, 'public/designRagToolContents.zip');
const BASELINE = path.join(root, 'scripts/__tests__/fixtures/designStylesRetrievalBaseline.json');

const SCHEMA = { id: 'string', pageId: 'string', url: 'string', text: 'string', embedding: 'vector[512]' };
const VEC_DIM = 512;
// The same values as the designStylesRag tool in src/assets/tools/ragTools.js (a test compares them).
export const SEARCH = { mode: 'hybrid', limit: 8, similarity: 0.3 };
export const QUERY_KINDS = ['intent', 'palettes', 'rules', 'typography', 'layout', 'accessibility', 'icon-libraries', 'imagery'];
export const CATALOG_QUERY = 'what design styles are available';
const INDEX_ID = 'styles-index:catalog';
const SECTIONS = ['Intent', 'Palettes', 'Rules', 'Typography', 'Layout', 'Accessibility', 'Icon libraries', 'Imagery'];
const ICON_NOTE = ' (library ids from the icon-libraries skill and the get-icon-list tool).';
const NO_ICONS = 'None recommended: pick from the icon-libraries skill to match the rules above.';

const slugify = (s) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Reads one style file. Canonical form is checked by comparing with renderStyleFile(). */
export function parseStyleFile(text) {
  const lines = text.split('\n');
  const head = ['name', 'title', 'tags', 'use-when'].map((key, i) => {
    if (!lines[i]?.startsWith(`${key}: `)) throw new Error(`line ${i + 1} must start with "${key}: "`);
    return lines[i].slice(key.length + 2);
  });
  const sections = {};
  let current = null;
  for (const line of lines.slice(4)) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      current = heading[1];
      sections[current] = [];
    } else if (current) sections[current].push(line);
  }
  const missing = SECTIONS.filter((s) => !sections[s]);
  if (missing.length) throw new Error(`missing section ${missing.join(', ')}`);
  const bullets = (name) => sections[name].filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
  const prose = (name) => sections[name].filter((l) => l && !l.startsWith('- ') && !l.startsWith('|'));
  const palettes = sections.Palettes.filter((l) => l.startsWith('| ')).slice(1).map((row) => {
    const cells = row.split('|').map((c) => c.trim());
    return { name: cells[1], colors: [...(cells[2] ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1]) };
  });
  const icons = prose('Icon libraries')[0] ?? '';
  const [id, title, tags] = head;
  return {
    id,
    title,
    tags,
    definition: prose('Intent').join(' '),
    uses: bullets('Intent'),
    palettes,
    rules: bullets('Rules'),
    families: (prose('Typography')[0] ?? '').replace(/^Font families: /, ''),
    layout: bullets('Layout'),
    accessibility: bullets('Accessibility'),
    iconLibraries: icons.endsWith(ICON_NOTE) ? icons.slice(0, -ICON_NOTE.length) : null,
    imagery: bullets('Imagery'),
  };
}

export function renderStyleFile(s) {
  const list = (items) => items.map((i) => `- ${i}`);
  return [
    `name: ${s.id}`, `title: ${s.title}`, `tags: ${s.tags}`, `use-when: ${s.uses.join(' ')}`, '',
    `# ${s.title}`, '',
    '## Intent', '', s.definition, '', ...list(s.uses), '',
    '## Palettes', '', '| Palette | Colors |', '|---|---|',
    ...s.palettes.map((p) => `| ${p.name} | ${p.colors.map((c) => `\`${c}\``).join(' ')} |`), '',
    '## Rules', '', ...list(s.rules), '',
    '## Typography', '', `Font families: ${s.families}`, '',
    '## Layout', '', ...list(s.layout), '',
    '## Accessibility', '', ...list(s.accessibility), '',
    '## Icon libraries', '', s.iconLibraries ? `${s.iconLibraries}${ICON_NOTE}` : NO_ICONS, '',
    '## Imagery', '', ...list(s.imagery), '',
  ].join('\n');
}

/** Problems that would make a record ambiguous or a style incomplete. */
export function validateStyle(s) {
  const problems = [];
  for (const key of ['title', 'tags', 'definition', 'families']) {
    if (!s[key]) problems.push(`empty ${key}`);
    else if (s[key].includes(' | ') || s[key].includes('||')) problems.push(`"|" in ${key}`);
  }
  for (const key of ['uses', 'rules', 'layout', 'accessibility', 'imagery']) {
    if (!s[key].length) problems.push(`empty ${key}`);
    for (const item of s[key]) {
      // Items are joined with "; " in a record, so each one must end its sentence and not contain that break.
      if (!/[.!?]$/.test(item)) problems.push(`${key} item without a sentence end: ${item}`);
      if (/[.!?];\s/.test(item) || item.includes(' | ') || item.includes('||')) problems.push(`${key} item with a separator: ${item}`);
    }
  }
  if (!s.palettes.length) problems.push('no palettes');
  for (const p of s.palettes) {
    if (p.colors.length !== 5 || !p.colors.every((c) => /^#[0-9A-F]{6}$/.test(c))) {
      problems.push(`palette "${p.name}" needs 5 upper-case #RRGGBB colors`);
    }
  }
  if (new Set(s.palettes.map((p) => slugify(p.name))).size !== s.palettes.length) problems.push('duplicate palette name');
  return problems;
}

/** The parser drops lines it does not understand, so a file must be exactly what renderStyleFile writes. */
function formatProblem(style, raw) {
  const rendered = renderStyleFile(style);
  if (rendered === raw) return null;
  const [want, got] = [rendered.split('\n'), raw.split('\n')];
  let i = 0;
  while (i < got.length && got[i] === want[i]) i += 1;
  return `style file ${style.id}.md is not in the standard format, first difference at line ${i + 1}: ${JSON.stringify(got[i] ?? '')}`;
}

const indexRecord = (styles) => ({
  id: INDEX_ID,
  pageId: 'styles-index',
  url: '',
  text: `styles catalog: ${styles
    .map((s) => `${s.id} - ${s.title} description: ${s.definition} intentAndUse: ${s.uses.join('; ')} keywords: ${s.tags}`)
    .join(' || ')}`,
});

function styleRecords(s) {
  const record = (key, section, fields) => ({
    id: `${s.id}:${key}`,
    pageId: s.id,
    url: '',
    text: `style: ${s.id} | name: ${s.title} | section: ${section} | ${fields}`,
  });
  const listRecord = (key, items) => record(key, key, `${key}: ${items.join('; ')}`);
  return [
    record('intent', 'intent', `definition: ${s.definition} | intentAndUse: ${s.uses.join('; ')} | keywords: ${s.tags}`),
    ...s.palettes.map((p) => record(`palette:${slugify(p.name)}`, 'palette', `palette: ${p.name} | colors: ${p.colors.join(', ')}`)),
    listRecord('rules', s.rules),
    record('typography', 'typography', `families: ${s.families}`),
    ...(s.iconLibraries ? [record('icon-libraries', 'icon-libraries', `iconLibraries: ${s.iconLibraries}`)] : []),
    listRecord('layout', s.layout),
    listRecord('imagery', s.imagery),
    listRecord('accessibility', s.accessibility),
  ];
}

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** FR-2.1, FR-2.4: the records of the database, in order. */
export function buildRecords(styles) {
  const sorted = [...styles].sort(byId);
  return [...sorted.flatMap(styleRecords), indexRecord(sorted)];
}

function skillIndexLine(s) {
  const when = s.uses.find((u) => /^ideal for/i.test(u)) ?? s.uses[0];
  return `- **${s.title}** ([styles/${s.id}.md](styles/${s.id}.md)): ${when}`;
}

/** Rewrites only the style count of the description and the list under "## Styles". */
export function updateSkillMd(text, styles) {
  const count = /Catalog of \d+ visual design styles/;
  const anchor = '## Styles\n\n';
  if (!count.test(text) || !text.includes(anchor)) throw new Error('SKILL.md: style count or "## Styles" heading not found');
  const head = text.slice(0, text.indexOf(anchor) + anchor.length);
  return `${head.replace(count, `Catalog of ${styles.length} visual design styles`)}${[...styles].sort(byId).map(skillIndexLine).join('\n')}\n`;
}

/** WCAG 2.x contrast ratio of two #RRGGBB colors. */
export function contrastRatio(a, b) {
  const luminance = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function checkVector(v) {
  if (!v || typeof v.length !== 'number') return 'missing';
  if (v.length !== VEC_DIM) return `length ${v.length}, not ${VEC_DIM}`;
  if (!Array.from(v).every(Number.isFinite)) return 'not finite';
  if (Math.abs(Math.hypot(...v) - 1) > 1e-6) return 'not of length 1';
  return null;
}

/** FR-3.2: every difference between the skill files, SKILL.md and the database records. */
export function diffCatalog({ styles, rawFiles, skillMd, docs }) {
  const problems = [];
  for (const s of styles) {
    for (const p of validateStyle(s)) problems.push(`style ${s.id}: ${p}`);
    const format = formatProblem(s, rawFiles[s.id]);
    if (format) problems.push(format);
  }

  const records = buildRecords(styles);
  const stored = new Map(docs.map((d) => [d.id, d]));
  const expected = new Set(records.map((r) => r.id));
  for (const r of records) {
    const d = stored.get(r.id);
    if (!d) problems.push(`missing record ${r.id}`);
    else if (d.text !== r.text) problems.push(`text differs ${r.id}`);
    else if (d.pageId !== r.pageId || d.url !== r.url) problems.push(`pageId or url differs ${r.id}`);
  }
  for (const d of docs) {
    if (!expected.has(d.id)) problems.push(`extra record ${d.id}`);
    const vector = checkVector(d.embedding);
    if (vector) problems.push(`vector ${d.id}: ${vector}`);
  }
  if (docs.length !== records.length) problems.push(`${docs.length} records, expected ${records.length}`);
  else {
    const at = records.findIndex((r, i) => r.id !== docs[i].id);
    if (at >= 0) problems.push(`order differs at record ${at}: ${docs[at].id}`);
  }

  const said = /Catalog of (\d+) visual design styles/.exec(skillMd)?.[1];
  if (Number(said) !== styles.length) problems.push(`SKILL.md: says ${said} styles, has ${styles.length}`);
  const lines = skillMd.split('\n').filter((l) => l.startsWith('- **'));
  const wanted = styles.map(skillIndexLine);
  styles.forEach((s, i) => {
    if (!lines.includes(wanted[i])) problems.push(`SKILL.md: line for ${s.id} missing or different`);
  });
  for (const l of lines) if (!wanted.includes(l)) problems.push(`SKILL.md: extra line ${l}`);
  if (!problems.length && updateSkillMd(skillMd, styles) !== skillMd) problems.push('SKILL.md: style list is not in the standard order');
  return problems;
}

export function readSkill(dir = SKILL_DIR) {
  const ids = readdirSync(path.join(dir, 'styles')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort();
  const rawFiles = {};
  const styles = ids.map((id) => {
    rawFiles[id] = readFileSync(path.join(dir, 'styles', `${id}.md`), 'utf8');
    try {
      const style = parseStyleFile(rawFiles[id]);
      if (style.id !== id) throw new Error(`name is "${style.id}"`);
      return style;
    } catch (e) {
      throw new Error(`styles/${id}.md: ${e.message}`);
    }
  });
  return { styles, rawFiles, skillMd: readFileSync(path.join(dir, 'SKILL.md'), 'utf8') };
}

async function restoreDb(buf) {
  return restore('binary', JSON.parse(gunzipSync(buf).toString('utf8')));
}

/** The records of a database file, in insertion order. */
export async function decodeDb(buf) {
  const db = await restoreDb(buf);
  return Object.values(db.data.docs.docs);
}

/** FR-3.4: the same docs always give the same bytes. */
export async function encodeDb(docs) {
  const db = create({ schema: SCHEMA });
  for (const { id, pageId, url, text, embedding } of docs) await insert(db, { id, pageId, url, text, embedding });
  const hex = await persist(db, 'binary');
  const bytes = gzipSync(JSON.stringify(hex));
  bytes[9] = 0x13; // gzip "operating system" byte: fixed, so that the machine does not change the file
  return { hex, bytes };
}

export async function checkAll({ skillDir = SKILL_DIR, dbPath = DB_PATH } = {}) {
  const buf = readFileSync(dbPath);
  const docs = await decodeDb(buf);
  const problems = diffCatalog({ ...readSkill(skillDir), docs });
  // Compare the persisted data, not the gzip bytes: those depend on the zlib version.
  if (!problems.length && (await encodeDb(docs)).hex !== JSON.parse(gunzipSync(buf).toString('utf8'))) {
    problems.push('the database is not what the build writes for its own records: build it again');
  }
  return problems;
}

async function loadPlugin() {
  // The CPU backend has to be registered before the plugin brings its own tfjs-core.
  await import('@tensorflow/tfjs-backend-cpu');
  const { pluginEmbeddings } = await import('@orama/plugin-embeddings');
  return pluginEmbeddings({
    embeddings: { defaultProperty: 'embedding', onInsert: { generate: true, properties: ['text'] } },
  });
}

function embedderOf(plugin) {
  return async (text) => {
    const doc = { text };
    await plugin.beforeInsert(null, 'embed', doc);
    return Array.from(doc.embedding);
  };
}

/** FR-2.3: the loaded model must give the vectors that are already stored. */
export async function assertModelMatches(embed, prevDocs, n = 3) {
  for (const doc of prevDocs.slice(0, n)) {
    const vector = await embed(doc.text);
    if (vector.length !== doc.embedding.length || vector.some((x, i) => !(Math.abs(x - doc.embedding[i]) < 1e-6))) {
      throw new Error(`the loaded model does not give the stored vector of ${doc.id}: nothing written`);
    }
  }
}

/** FR-3.1: a record with the same id and text keeps its vector. */
export async function assignVectors(records, prevDocs, embed) {
  const previous = new Map(prevDocs.map((d) => [d.id, d]));
  const docs = [];
  let embedded = 0;
  for (const r of records) {
    const prev = previous.get(r.id);
    let embedding = prev?.text === r.text ? prev.embedding : null;
    if (!embedding) {
      embedding = await embed(r.text);
      embedded += 1;
    }
    const problem = checkVector(embedding);
    if (problem) throw new Error(`vector ${r.id}: ${problem}`);
    docs.push({ ...r, embedding });
  }
  return { docs, embedded, reused: docs.length - embedded };
}

function writeAtomic(file, data) {
  writeFileSync(`${file}.tmp`, data);
  renameSync(`${file}.tmp`, file);
}

/** Writes nothing until every vector exists. */
export async function build({ skillDir = SKILL_DIR, dbPath = DB_PATH, embed } = {}) {
  const { styles, rawFiles, skillMd } = readSkill(skillDir);
  const problems = styles.flatMap((s) => [
    ...validateStyle(s).map((p) => `style ${s.id}: ${p}`),
    ...[formatProblem(s, rawFiles[s.id])].filter(Boolean),
  ]);
  if (problems.length) throw new Error(problems.join('\n'));
  const newSkillMd = updateSkillMd(skillMd, styles);
  const prevDocs = await decodeDb(readFileSync(dbPath));
  const records = buildRecords(styles);
  const stored = new Map(prevDocs.map((d) => [d.id, d.text]));
  let embedder = embed;
  if (records.some((r) => stored.get(r.id) !== r.text)) {
    embedder ??= embedderOf(await loadPlugin());
    await assertModelMatches(embedder, prevDocs);
  }
  const { docs, reused, embedded } = await assignVectors(records, prevDocs, embedder);
  const { bytes } = await encodeDb(docs);
  writeAtomic(path.join(skillDir, 'SKILL.md'), newSkillMd);
  writeAtomic(dbPath, bytes);
  return { records: docs.length, reused, embedded, bytes: bytes.length };
}

/** FR-4: the queries the tool description names, for every style, with the tool's search settings. */
async function evaluate({ dbPath = DB_PATH } = {}) {
  const plugin = await loadPlugin();
  const db = await restoreDb(readFileSync(dbPath));
  db.beforeSearch.push(async (...args) => {
    const { log } = console;
    console.log = () => {}; // the plugin logs every query vector
    try {
      await plugin.beforeSearch(...args);
    } finally {
      console.log = log;
    }
  });
  const run = async (term) => (await search(db, { ...SEARCH, term })).hits.map((h) => h.document);
  const styles = readSkill().styles;
  const hits = {};
  for (const s of styles) {
    for (const kind of QUERY_KINDS) hits[`${s.id}|${kind}`] = (await run(`${s.title} ${kind}`)).map((d) => d.id);
  }
  const [first] = await run(CATALOG_QUERY);
  return {
    hits,
    catalogFirst: { id: first?.id, text: first?.text },
    recordIds: Object.values(db.data.docs.docs).map((d) => d.id),
    indexText: indexRecord(styles).text,
  };
}

export const found = (report, key) => {
  const [id, kind] = key.split('|');
  const section = kind === 'palettes' ? 'palette' : kind;
  return (report.hits[key] ?? []).some((hit) => hit === `${id}:${section}` || hit.startsWith(`${id}:${section}:`));
};

export function judgeEvaluation(report, baseline) {
  const problems = [];
  if (report.catalogFirst.id !== INDEX_ID) problems.push(`FR-4.3: first result of the catalog query is ${report.catalogFirst.id}`);
  else if (report.catalogFirst.text !== report.indexText) problems.push('FR-4.3: the catalog record is not complete');
  for (const key of Object.keys(report.hits)) {
    const [id, kind] = key.split('|');
    const required = ['palettes', 'typography', 'imagery'].includes(kind)
      || (kind === 'icon-libraries' && report.recordIds.includes(`${id}:icon-libraries`));
    if (required && !found(report, key)) problems.push(`FR-4.1: ${key} does not return its section`);
  }
  for (const [key, before] of Object.entries(baseline.retrieval)) {
    if (before && !found(report, key)) problems.push(`FR-4.2: ${key} found its record before and does not now`);
  }
  return problems;
}

async function verifyVectors({ dbPath = DB_PATH } = {}) {
  const docs = await decodeDb(readFileSync(dbPath));
  const embed = embedderOf(await loadPlugin());
  const problems = [];
  let lowest = 1;
  for (const d of docs) {
    const vector = await embed(d.text);
    const dot = vector.reduce((sum, x, i) => sum + x * d.embedding[i], 0);
    const cosine = dot / (Math.hypot(...vector) * Math.hypot(...d.embedding));
    lowest = Math.min(lowest, cosine);
    if (!(cosine >= 0.999999)) problems.push(`vector ${d.id}: cosine ${cosine}`);
  }
  console.log(`${docs.length} records embedded again, lowest cosine ${lowest}`);
  return problems;
}

function report(problems, ok) {
  if (!problems.length) return console.log(ok);
  console.error(problems.join('\n'));
  process.exitCode = 1;
}

async function main([mode]) {
  if (mode === '--check') {
    report(await checkAll(), `${readSkill().styles.length} styles: the skill, SKILL.md and the database agree`);
  } else if (mode === '--verify-vectors') {
    report(await verifyVectors(), 'all stored vectors match the model');
  } else if (mode === '--evaluate') {
    const result = await evaluate();
    const ids = [...new Set(Object.keys(result.hits).map((k) => k.split('|')[0]))];
    for (const kind of QUERY_KINDS) {
      console.log(`${kind}: ${ids.filter((id) => found(result, `${id}|${kind}`)).length}/${ids.length}`);
    }
    report(judgeEvaluation(result, JSON.parse(readFileSync(BASELINE, 'utf8'))), 'FR-4.1, FR-4.2 and FR-4.3 pass');
  } else if (!mode) {
    const r = await build();
    console.log(`${r.records} records (${r.reused} reused, ${r.embedded} embedded), ${r.bytes} bytes`);
  } else {
    report([`unknown option ${mode}`]);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
