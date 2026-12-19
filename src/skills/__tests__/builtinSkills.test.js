// SRS-8 AC-2 (built-in skills) and AC-11 (icon-libraries generator).
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { agents } from '../../assets/agents/agents.js';
import {
  builtinSkillHeaders,
  brokenBuiltinSkills,
  loadBuiltinSkill,
  ensureBuiltinsLoaded,
  getLoadedBuiltin,
  isBuiltinId,
  __test,
} from '../builtinSkills.js';
import { parseSkill } from '../parseSkill.js';
import { buildIconLibrariesSkill, parseIconList } from '../../../scripts/buildIconLibrariesSkill.js';

const root = path.resolve(__dirname, '../../..');
const catalog = JSON.parse(readFileSync(path.join(root, 'src/assets/tools/iconsToolCatalog.json'), 'utf8'));
const lists = Object.fromEntries(
  readdirSync(path.join(root, 'public/icon-lists'))
    .filter((f) => f.endsWith('.txt'))
    .map((f) => [f.slice(0, -4), readFileSync(path.join(root, 'public/icon-lists', f), 'utf8')])
);

describe('SRS-8 AC-2: built-in skills', () => {
  const headers = builtinSkillHeaders();

  it('ships icon-libraries and penpot-naming (FR-12.1), and none is broken', () => {
    expect(headers.map((h) => h.name)).toEqual(expect.arrayContaining(['icon-libraries', 'penpot-naming']));
    expect(brokenBuiltinSkills()).toEqual([]);
  });

  it('gives each built-in the id builtin:<name> and a builtin: hash', () => {
    for (const h of headers) {
      expect(h.id).toBe(`builtin:${h.name}`);
      expect(isBuiltinId(h.id)).toBe(true);
      expect(h.hash).toMatch(/^builtin:[0-9a-f]{8}$/);
      expect(h.scope).toBe('builtin');
    }
  });

  it('every agent id in a built-in `agents` key exists (FR-12.1)', () => {
    const ids = new Set(agents.map((a) => a.id));
    for (const h of headers) {
      expect(h.agents.length).toBeGreaterThan(0);
      for (const a of h.agents) expect(ids, `${h.name} assigns unknown agent "${a}"`).toContain(a);
    }
  });

  it.each(builtinSkillHeaders().map((h) => [h.id]))('%s loads from its chunk and parses without warnings', async (id) => {
    const skill = await loadBuiltinSkill(id);
    expect(skill.id).toBe(id);
    const again = parseSkill(skill.files, { scope: 'builtin' });
    expect(again.errors).toEqual([]);
    expect(again.warnings).toEqual([]);
    expect(again.skipped).toEqual([]);
    expect(Object.keys(skill.files)).not.toContain('index.js');
    expect(getLoadedBuiltin(id)).toBe(skill);
  });

  it('caches a loaded skill and shares one pending load', async () => {
    __test.resetCache();
    const id = 'builtin:penpot-naming';
    const [a, b] = await Promise.all([loadBuiltinSkill(id), loadBuiltinSkill(id)]);
    expect(a).toBe(b);
    expect(await loadBuiltinSkill(id)).toBe(a);
  });

  it('ensureBuiltinsLoaded reports unknown ids as failed and never throws', async () => {
    const r = await ensureBuiltinsLoaded(['builtin:penpot-naming', 'builtin:nope', 'personal-x']);
    expect(r.loaded).toEqual(['builtin:penpot-naming']);
    expect(r.failed.map((f) => f.id)).toEqual(['builtin:nope']);
  });

  it('leaves out a built-in whose folder does not match its name, or whose SKILL.md is invalid', () => {
    const { headers: h, broken } = __test.buildHeaders({
      '../assets/skills/good/SKILL.md': '---\nname: good\ndescription: d\n---\nbody',
      '../assets/skills/other/SKILL.md': '---\nname: wrong\ndescription: d\n---\nbody',
      '../assets/skills/bad/SKILL.md': 'no frontmatter',
    });
    expect(h.map((x) => x.name)).toEqual(['good']);
    expect(broken.map((b) => b.folder).sort()).toEqual(['bad', 'other']);
  });

  it('changes the hash when SKILL.md changes', () => {
    const mk = (body) => __test.buildHeaders({ '../assets/skills/x/SKILL.md': `---\nname: x\ndescription: d\n---\n${body}` }).headers[0].hash;
    expect(mk('a')).not.toBe(mk('b'));
    expect(mk('a')).toBe(mk('a'));
  });
});

describe('SRS-8 AC-11: icon-libraries generator', () => {
  const files = buildIconLibrariesSkill(catalog, lists);

  it('produces a skill that parses without warnings', () => {
    const r = parseSkill(files, { scope: 'builtin' });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.skill.name).toBe('icon-libraries');
    expect(r.skill.agents).toEqual(['designer', 'illustrator']);
  });

  it('contains every library and every style list from the catalog', () => {
    for (const lib of catalog.libraries) {
      expect(files[`libraries/${lib.id}.md`]).toContain(`Library id: \`${lib.id}\``);
      expect(files['SKILL.md']).toContain(`(libraries/${lib.id}.md)`);
      for (const style of lib.styles) {
        const key = `${lib.id}-${style.id}`;
        const expected = parseIconList(lists[key] ?? '');
        expect(expected.length, `${key} has no icon list`).toBeGreaterThan(0);
        expect(files[`names/${key}.txt`].trimEnd().split('\n')).toEqual(expected);
      }
    }
  });

  it('matches the committed folder (run the generator after changing the catalog)', async () => {
    const skill = await loadBuiltinSkill('builtin:icon-libraries');
    expect(skill.files).toEqual(files);
  });

  it('marks libraries that need credit', () => {
    const credited = catalog.libraries.filter((l) => l.attributionRequired);
    for (const lib of credited) expect(files[`libraries/${lib.id}.md`]).toMatch(/credit required/);
  });
});

// SRS-8 FR-11.5, FR-12.2: the design-styles skill, extracted once from the RAG catalog (Q-2).
const EXPECTED_STYLES = [
  'ai-driven-design', 'alt-history', 'anti-ai-crafting', 'apothecary-aesthetic', 'art-deco', 'bauhaus',
  'classic-minimalism', 'glassmorphism', 'heritage-etch', 'imperfect-by-design-human-touch', 'imprinted',
  'kinetic-typography', 'minimalist-maximalism', 'multi-device-ux', 'narrative-pop', 'neobrutalism',
  'new-maximalism', 'organic-minimalism', 'pure-steel', 'swiss-style', 'tactile-maximalism', 'ultra-clean-industrial',
];

describe('SRS-8 FR-11.5: design-styles', () => {
  it('has exactly the 22 catalog styles, each linked from SKILL.md', async () => {
    const { files } = await loadBuiltinSkill('builtin:design-styles');
    const styleFiles = Object.keys(files).filter((p) => p.startsWith('styles/')).sort();
    expect(styleFiles).toEqual(EXPECTED_STYLES.map((s) => `styles/${s}.md`));
    for (const s of EXPECTED_STYLES) expect(files['SKILL.md']).toContain(`(styles/${s}.md)`);
    expect(files['SKILL.md']).toContain('never invent a style');
    expect(files['SKILL.md'].length).toBeLessThan(20000);
  });

  it('starts every style file with name, title, tags and use-when lines, and has every section', async () => {
    const { files } = await loadBuiltinSkill('builtin:design-styles');
    for (const s of EXPECTED_STYLES) {
      const text = files[`styles/${s}.md`];
      const head = text.split('\n').slice(0, 4);
      expect(head[0]).toBe(`name: ${s}`);
      expect(head[1]).toMatch(/^title: \S/);
      expect(head[2]).toMatch(/^tags: \S/);
      expect(head[3]).toMatch(/^use-when: \S/);
      for (const h of ['Intent', 'Palettes', 'Rules', 'Typography', 'Layout', 'Accessibility', 'Icon libraries', 'Imagery']) {
        expect(text, `${s} has ## ${h}`).toContain(`\n## ${h}\n`);
      }
      expect(text.split('\n').length, `${s} needs a contents list over 100 lines`).toBeLessThanOrEqual(100);
    }
  });

  it('uses only hex colors and icon libraries that exist in the icon catalog', async () => {
    const { files } = await loadBuiltinSkill('builtin:design-styles');
    const known = new Set(catalog.libraries?.map?.((l) => l.id) ?? Object.keys(catalog.libraries ?? catalog));
    for (const s of EXPECTED_STYLES) {
      const text = files[`styles/${s}.md`];
      const rows = text.split('\n').filter((l) => /^\| (?!Palette|---)/.test(l));
      expect(rows.length, `${s} has palettes`).toBeGreaterThan(0);
      for (const row of rows) for (const c of row.match(/`[^`]+`/g)) expect(c).toMatch(/^`#[0-9A-Fa-f]{6}`$/);
      const icons = /## Icon libraries\n\n([^\n]*)/.exec(text)[1];
      if (!icons.startsWith('None')) {
        for (const id of icons.split(' (')[0].split(',').map((x) => x.trim())) expect(known, `${s}: ${id}`).toContain(id);
      }
    }
  });

  it('splits catalog items only at a sentence end before ";"', async () => {
    const { buildDesignStylesSkill } = await import('../../../scripts/buildDesignStylesSkill.js');
    const doc = (section, rest) => ({ id: `x:${section}`, text: `style: x | name: X | section: ${section} | ${rest}` });
    const files = buildDesignStylesSkill([
      doc('intent', 'definition: D. | intentAndUse: A.; Ideal for B. | keywords: k'),
      doc('rules', 'rules: **Decoration**: none; content is the visual.; **Grid**: strict.'),
    ]);
    expect(files['styles/x.md']).toContain('- **Decoration**: none; content is the visual.\n- **Grid**: strict.');
    expect(files['SKILL.md']).toContain('- **X** ([styles/x.md](styles/x.md)): Ideal for B.');
  });
});
