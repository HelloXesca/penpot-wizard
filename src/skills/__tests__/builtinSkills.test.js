// SRS-8 AC-2 (built-in skills) and AC-11 (icon-libraries generator).
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { agents } from '../../assets/agents/agents.js';
import { tools } from '../../assets/tools/index.js';
import { COMMON_AGENT_INSTRUCTIONS } from '../../assets/tools/agentsTools.js';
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
import { createSkillVfs } from '../vfs.js';
import { buildIconLibrariesSkill, parseIconList } from '../../../scripts/buildIconLibrariesSkill.js';
import { contrastRatio, parseStyleFile } from '../../../scripts/buildDesignStylesRag.js';
import googleFonts from '../../../scripts/__tests__/fixtures/googleFontsChecked.json';
import { setRelocationBuilt } from '@/utils/relocationSwitch';

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true);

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

  it('names search paths that the skill tools find', async () => {
    const skill = await loadBuiltinSkill('builtin:icon-libraries');
    const vfs = createSkillVfs([skill]);
    const styles = catalog.libraries.flatMap((l) => l.styles.map((s) => ({ library: l.id, style: s.id })));
    let named = 0;
    for (const [file, text] of Object.entries(skill.files).filter(([f]) => f.endsWith('.md'))) {
      // every code span that points into the name lists
      for (const [, raw] of text.matchAll(/`([^`\s]*\bnames(?:\/[^`\s]*)?)`/g)) {
        named++;
        const paths = raw.includes('<')
          ? styles
            .map((s) => raw.replace('<library>', s.library).replace('<style>', s.style))
            .filter((p) => raw.includes('<library>') || styles.some((s) => p.endsWith(`/${s.library}-${s.style}.txt`)))
          : [raw];
        expect(paths.length, `${file}: ${raw}`).toBeGreaterThan(0);
        for (const p of paths) expect(vfs.grepFiles({ path: p }).files.length, `${file}: ${p}`).toBeGreaterThan(0);
      }
    }
    // the folder and the pattern in SKILL.md; the pattern and one path per style in the library files
    expect(named).toBe(2 + catalog.libraries.length + styles.length);
  });

  it('marks libraries that need credit', () => {
    const credited = catalog.libraries.filter((l) => l.attributionRequired);
    for (const lib of credited) expect(files[`libraries/${lib.id}.md`]).toMatch(/credit required/);
  });
});

// SRS-8 FR-11.5, FR-12.2, grown to 47 styles by SRS-32 FR-1. The skill files are the source (SRS-32 FR-3.1).
const ORIGINAL_STYLES = [
  'ai-driven-design', 'alt-history', 'anti-ai-crafting', 'apothecary-aesthetic', 'art-deco', 'bauhaus',
  'classic-minimalism', 'glassmorphism', 'heritage-etch', 'imperfect-by-design-human-touch', 'imprinted',
  'kinetic-typography', 'minimalist-maximalism', 'multi-device-ux', 'narrative-pop', 'neobrutalism',
  'new-maximalism', 'organic-minimalism', 'pure-steel', 'swiss-style', 'tactile-maximalism', 'ultra-clean-industrial',
];
const NEW_STYLES = [
  'art-nouveau', 'constructivism', 'de-stijl', 'mid-century-modern', 'memphis', 'pop-art', 'psychedelic', 'grunge',
  'y2k-chrome', 'frutiger-aero', 'vaporwave', 'synthwave', 'pixel-art',
  'terminal', 'bento-grid', 'dark-precision', 'aurora-gradient', 'neumorphism', 'material-expressive',
  'risograph', 'isometric', 'duotone',
  'japandi', 'dark-academia', 'cottagecore',
];
const EXPECTED_STYLES = [...ORIGINAL_STYLES, ...NEW_STYLES].sort();

describe('SRS-8 FR-11.5, SRS-32 AC-1: design-styles', () => {
  it('has exactly the 47 catalog styles, each linked from SKILL.md', async () => {
    const { files } = await loadBuiltinSkill('builtin:design-styles');
    expect(new Set(EXPECTED_STYLES).size).toBe(47);
    expect(files['SKILL.md']).toContain('Catalog of 47 visual design styles');
    expect(files['SKILL.md'].split('\n').filter((l) => l.startsWith('- **'))).toHaveLength(47);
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

  it('SRS-32 AC-4: new styles have at least 2 palettes of 5 colors, text on background at least 7:1', async () => {
    const { files } = await loadBuiltinSkill('builtin:design-styles');
    for (const s of NEW_STYLES) {
      const { palettes } = parseStyleFile(files[`styles/${s}.md`]);
      expect(palettes.length, s).toBeGreaterThanOrEqual(2);
      for (const { name, colors } of palettes) {
        expect(colors, `${s} ${name}`).toHaveLength(5);
        expect(contrastRatio(colors[0], colors[1]), `${s} ${name}`).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it('SRS-32 AC-5: every font family of a new style was checked on Google Fonts', async () => {
    const { files } = await loadBuiltinSkill('builtin:design-styles');
    const used = new Set(NEW_STYLES.flatMap((s) => parseStyleFile(files[`styles/${s}.md`]).families.split(', ')));
    expect([...used].sort()).toEqual(googleFonts.families);
  });
});

describe('SRS-25 AC-6: design system skills', () => {
  const FILES = ['steps.md', 'from-existing.md', 'documentation.md', 'atomic-design.md'];
  const skill = () => loadBuiltinSkill('builtin:design-system-setup');
  const textOf = async (name) => (await loadBuiltinSkill(`builtin:${name}`)).files['SKILL.md'];

  it('AC-6 (FR-3.1): design-system-setup has its four files, each linked from SKILL.md', async () => {
    const { files } = await skill();
    expect(Object.keys(files).sort()).toEqual(['SKILL.md', ...FILES].sort());
    for (const file of FILES) expect(files['SKILL.md']).toContain(`(${file})`);
  });

  it('AC-6 (FR-3.4): SKILL.md is under 8,000 characters and the design system skills together under 24,000', async () => {
    // the changes skill of FR-3.1 joins this count with its part
    const skills = builtinSkillHeaders().filter((h) => h.name.startsWith('design-system-'));
    let total = 0;
    for (const h of skills) {
      const { length } = await textOf(h.name);
      expect(length, h.name).toBeLessThan(8000);
      total += length;
    }
    expect(total).toBeLessThan(24000);
  });

  it('AC-6 (FR-3.4): built-in skills per agent', () => {
    const per = ['designer', 'component-builder', 'web-projects-director', 'penpot-wizard', 'modifier']
      .map((id) => [id, builtinSkillHeaders().filter((h) => h.agents.includes(id)).length]);
    expect(Object.fromEntries(per))
      .toEqual({ designer: 7, 'component-builder': 6, 'web-projects-director': 5, 'penpot-wizard': 4, modifier: 4 });
  });

  it('AC-6 (FR-3.5): every tool a design system skill names in backticks is registered', async () => {
    const ids = new Set(tools.map((t) => t.id));
    const { files } = await skill();
    const named = Object.values(files).flatMap((text) => [...text.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)].map((m) => m[1]));
    // other skills and two apply-tokens attributes, not tools
    const notTools = new Set([...builtinSkillHeaders().map((h) => h.name), 'row-gap', 'font-size']);
    expect(named.length).toBeGreaterThan(20);
    expect(named.filter((n) => !notTools.has(n) && !ids.has(n))).toEqual([]);
  });

  it('AC-6 (FR-3.5): every tool design-system-audit names is registered and held by its three agents', async () => {
    const header = builtinSkillHeaders().find((h) => h.name === 'design-system-audit');
    expect([...header.agents].sort()).toEqual(['designer', 'penpot-wizard', 'web-projects-director']);
    const text = await textOf('design-system-audit');
    const named = [...text.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)].map((m) => m[1]);
    expect(named).toContain('audit-design-system');
    // the Designer has no plan-relocation: the skill says who has it, which the test of FR-3.5 below checks
    for (const tool of named.filter((t) => t !== 'plan-relocation')) {
      expect(tools.map((t) => t.id)).toContain(tool);
      for (const agent of agents.filter((a) => header.agents.includes(a.id))) expect(agent.toolIds, `${agent.id} ${tool}`).toContain(tool);
    }
  });

  it('AC-6 (FR-3.3): design-system-audit uses the results, never says healthy when partial, moves nothing and keeps "My opinion" apart', async () => {
    const text = await textOf('design-system-audit');
    expect(text).toContain('do not work them out again');
    expect(text).toContain('never call the system healthy');
    expect(text).toContain('Move nothing');
    expect(text).toContain('under the heading "My opinion"');
  });

  it('AC-6 (FR-3.1, FR-3.5): design-system-relocation is for three agents, which hold every tool it names', async () => {
    const header = builtinSkillHeaders().find((h) => h.name === 'design-system-relocation');
    expect([...header.agents].sort()).toEqual(['component-builder', 'penpot-wizard', 'web-projects-director']);
    const text = await textOf('design-system-relocation');
    const named = [...text.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)].map((m) => m[1]);
    expect(named).toEqual(expect.arrayContaining(['get-design-system-home', 'plan-relocation']));
    for (const tool of named) {
      expect(tools.map((t) => t.id)).toContain(tool);
      for (const agent of agents.filter((a) => header.agents.includes(a.id))) expect(agent.toolIds, `${agent.id} ${tool}`).toContain(tool);
    }
  });

  it('AC-6: the relocation skill says never to move a main by script and never to rebuild one', async () => {
    const text = await textOf('design-system-relocation');
    expect(text).toContain('Never move a main component yourself, by tool or by script.');
    expect(text).toContain('Never delete a component and rebuild it in the home');
  });

  it('AC-14 (FR-5.11, D-3): the relocation skill names the ways out and the steps by hand and forbids a rebuild', async () => {
    const text = await textOf('design-system-relocation');
    expect(text).toContain("The plugin can't move these");
    expect(text).toContain('up to two ways out');
    expect(text).toContain('by hand');
    expect(text).toContain("If you don't paste, the component is lost. To get it back, undo the cut.");
    expect(text).toContain('the components of that page are moved into it');
    expect(text).toContain('Never rebuild a component on another page, and never cut and paste one by script.');
    expect(text).toContain('share this file as a library in Penpot.');
  });

  it('AC-6 (FR-3.3): design-system-audit names Plan the move', async () => {
    expect(await textOf('design-system-audit')).toContain('**Plan the move**');
  });

  it('AC-6 (FR-2.3): the setup skill runs the audit after a build and reports it, for agents that hold the tool', async () => {
    const text = await textOf('design-system-setup');
    expect(text).toContain('After a build, call `audit-design-system` and report its headline and areas.');
    const header = builtinSkillHeaders().find((h) => h.name === 'design-system-setup');
    for (const agent of agents.filter((a) => header.agents.includes(a.id))) expect(agent.toolIds, agent.id).toContain('audit-design-system');
    // room for later parts
    expect(text.length).toBeLessThanOrEqual(7700);
  });

  it('AC-6 (FR-3.3): design-system-audit says what the check looks at, who repairs what and where Show is', async () => {
    const text = await textOf('design-system-audit');
    expect(text).toContain('Tokens are not compared.');
    expect(text).toContain('a component named only "Button" is not reported');
    expect(text).toContain('Show only on those about components that have a main');
    expect(text).toContain('a broken token or a contrast finding: the Designer');
    expect(text).toContain('the user deletes the extra one in Assets');
    expect(text).toContain('a file integrity finding: the user, in Penpot');
    expect(text).not.toContain('tokens or components that are in the system twice');
  });

  it('AC-6 (FR-3.2): accessible-contrast says the check measures the role pairs', async () => {
    expect(await textOf('accessible-contrast'))
      .toContain('The design system check measures these pairs in every theme; names with `disabled` or `inverse` are left out.');
  });

  it('AC-6 (FR-2.2): atomic design groups by boards in the home and leaves the names as they are', async () => {
    const text = (await skill()).files['atomic-design.md'];
    expect(text).toContain('one labelled board per level (`Atoms`, `Molecules`, `Organisms`) inside `COMPONENTS`');
    expect(text).toContain('they stay `<Family> / <Variant>` (`Button / Primary`), without the level');
    expect(text).not.toContain('Atoms / ');
  });

  it('AC-6 (FR-3.1, FR-3.4): design-system-changes is for three agents, stays under 5,500 characters and says the two facts that matter', async () => {
    const header = builtinSkillHeaders().find((h) => h.name === 'design-system-changes');
    expect([...header.agents].sort()).toEqual(['component-builder', 'designer', 'modifier']);
    const text = await textOf('design-system-changes');
    expect(text.length).toBeLessThan(5500);
    expect(text).toContain('Retire before delete');
    expect(text).toContain('A token is applied by name');
  });

  it('AC-6 (FR-3.6): there is no skill for tokens, documentation, atomic design or governance', () => {
    const names = builtinSkillHeaders().map((h) => h.name).join(' ');
    expect(names).not.toMatch(/token|documentation|atomic|governance/);
  });

  it('AC-6 (FR-3.2): penpot-naming names the home and Documentation; ui-components lists the interactive families; accessible-contrast names the two pair forms', async () => {
    const naming = await textOf('penpot-naming');
    expect(naming).toContain('a board named `COMPONENTS` on a page named `Design system`');
    expect(naming).toContain('The documentation board is named `Documentation`.');
    expect(await textOf('ui-components')).toContain('Every interactive component (button, input, select, checkbox, radio, toggle, tab, link)');
    const contrast = await textOf('accessible-contrast');
    expect(contrast).toContain('`text.*` goes on `surface.*`');
    expect(contrast).toContain('`on-X` goes on `X`');
  });

  it('AC-6 (FR-3.5): the design system tools are held by the four agents, open-page also by the Component Builder', () => {
    const holders = (id) => agents.filter((a) => a.toolIds.includes(id)).map((a) => a.id).sort();
    expect(holders('audit-design-system'))
      .toEqual(['component-builder', 'designer', 'penpot-wizard', 'web-projects-director']);
    expect(holders('get-design-system-home'))
      .toEqual(['component-builder', 'designer', 'penpot-wizard', 'web-projects-director']);
    expect(holders('open-page')).toEqual(expect.arrayContaining(['component-builder', 'penpot-wizard', 'web-projects-director']));
  });

  it('AC-6 (FR-3.5): every tool or agent a skill names is reachable by each agent the skill is given to', async () => {
    // a tool an agent lacks is reachable when the skill says who has it; a leaf agent can ask no one
    const NAMED = {
      Designer: 'designer', 'Component Builder': 'component-builder', Modifier: 'modifier', Drawer: 'drawer',
      'Web Projects Director': 'web-projects-director', 'Penpot Wizard': 'penpot-wizard', Planner: 'planner',
    };
    const byId = new Map(agents.map((a) => [a.id, a]));
    const holds = (id, tool) => [...byId.get(id).toolIds, ...(byId.get(id).codeMode?.apiToolIds ?? [])].includes(tool);
    const ids = new Set(tools.map((t) => t.id));
    const missing = [];
    for (const header of builtinSkillHeaders()) {
      const { files } = await loadBuiltinSkill(header.id);
      const lines = Object.entries(files).filter(([f]) => f.endsWith('.md') && !f.startsWith('styles/'))
        .flatMap(([, text]) => text.split('\n'));
      const named = new Set(lines.flatMap((l) => [...l.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)].map((m) => m[1])).filter((n) => ids.has(n)));
      const said = (tool) => lines.some((l) => l.includes(`\`${tool}\``)
        && Object.entries(NAMED).some(([name, id]) => l.includes(name) && holds(id, tool)));
      for (const agent of header.agents) {
        for (const tool of named) if (!holds(agent, tool) && !said(tool)) missing.push(`${header.name}: ${agent} ${tool}`);
        if (byId.get(agent).delegates === false && lines.some((l) => /\b[Aa]sk (`|the agent|another agent)/.test(l))) {
          missing.push(`${header.name}: ${agent} is told to ask`);
        }
      }
    }
    // older than SRS-25 and left as they are
    const OLDER = [
      'screen-types: designer get-device-size-presets',
      'ui-components: drawer create-component',
      'ui-components: drawer create-variant-set',
    ];
    expect(missing.sort()).toEqual(OLDER);
  });

  it('AC-6 (FR-2.2): who waits for a yes to a plan is said the same to every agent and in the setup skill', async () => {
    const sentence = 'Only the agent that talks to the user asks about a plan and waits. A called agent carries out what its caller sent and uses the design system that exists. If the user approved a plan, send it to the agent you call and say so.';
    expect(COMMON_AGENT_INSTRUCTIONS).toContain(sentence);
    const text = (await skill()).files['SKILL.md'];
    expect(text).toContain(sentence);
    // before the first step that asks
    expect(text.indexOf(sentence)).toBeLessThan(text.indexOf('## Look first'));
    expect(text.split(sentence)).toHaveLength(2);
  });

  it('AC-6 (FR-2.4): a system from screens ends on the page the user was on', async () => {
    expect((await skill()).files['from-existing.md']).toContain('At the end, the agent that opened pages opens the page the user was on when you began.');
  });

  it('AC-6 (FR-2.1): with a system there, the answer ends with the three ways, unless the user chose or asked for a change', async () => {
    const text = (await skill()).files['SKILL.md'];
    expect(text).toContain('If you talk to the user and they have neither chosen (extend, new, stop) nor asked for a specific change ("add a success color": do it), end your answer with this question, before any plan: "Do you want to extend it, start a new one, or stop?" Do not ask again.');
  });
});

it('SRS-37 FR-9.2: every agent is told to compare a screen with the asked parts before it calls it done', () => {
  expect(COMMON_AGENT_INSTRUCTIONS).toContain('Before you say a screen is done, check it has each part the user named, and name any missing.');
});
