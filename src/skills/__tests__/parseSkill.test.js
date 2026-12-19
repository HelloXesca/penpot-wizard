// @covers SRS-8 AC-1 (FR-1, FR-8.4, FR-11.3)
import { describe, it, expect } from 'vitest';
import { parseFrontmatter } from '../frontmatter';
import { parseSkill, LIMITS, SKILL_MD_WARN } from '../parseSkill';
import { checkSkillPath, rerootAtSkill } from '../paths';
import { escapeSkillDelimiters, findInvisible, markInvisible, reviewHighlights, stripInvisible } from '../text';
import { computeSkillHash, hashInput } from '../hash';

const md = (front, body = '\n# Body\n') => `---\n${front}\n---\n${body}`;
const basic = (extra = '') => md(`name: brand-voice\ndescription: Writes copy in our brand voice. Use for any marketing text.${extra}`);

describe('SRS-8 AC-1: frontmatter subset (FR-1.1)', () => {
  it('reads plain, quoted and block values, and the body', () => {
    const r = parseFrontmatter(
      '---\nname: a-b\ndescription: "say \\"hi\\""\nlicense: \'it\'\'s MIT\'\nnotes: >\n  folded\n  text\n\n  next\nraw: |\n  line 1\n  line 2\n# a comment\n---\nBody here',
    );
    expect(r.ok).toBe(true);
    expect(r.data).toEqual({
      name: 'a-b',
      description: 'say "hi"',
      license: "it's MIT",
      notes: 'folded text\nnext\n',
      raw: 'line 1\nline 2\n',
    });
    expect(r.body).toBe('Body here');
  });

  it('strips a BOM and CRLF line ends', () => {
    const r = parseFrontmatter('\uFEFF---\r\nname: x\r\n---\r\nhi');
    expect(r.ok).toBe(true);
    expect(r.data.name).toBe('x');
    expect(r.body).toBe('hi');
  });

  it.each([
    ['a list under a key', 'name: x\ntags:\n  - a\n  - b', 4, 'lists are not supported here'],
    ['a top-level list item', '- a', 2, 'lists are not supported here'],
    ['a nested map', 'name: x\nmeta:\n  author: me', 4, 'nested maps are not supported here'],
    ['a flow list', 'tags: [a, b]', 2, 'lists and maps are not supported here'],
    ['a flow map', 'meta: {a: 1}', 2, 'lists and maps are not supported here'],
    ['an anchor', 'name: &anchor x', 2, 'anchors and aliases are not supported here'],
    ['an alias', 'name: *anchor', 2, 'anchors and aliases are not supported here'],
    ['tab indentation', 'name: x\n\tdesc: y', 3, 'tabs used for indentation are not supported here'],
    ['a duplicate key', 'name: x\nname: y', 3, '"name" appears twice'],
    ['a line that is not key: value', 'just text', 2, 'expected "key: value"'],
    ['an unclosed quote', 'name: "x', 2, 'a quoted value is not closed'],
  ])('refuses %s and names its line', (_label, front, line, message) => {
    const r = parseFrontmatter(`---\n${front}\n---\n`);
    expect(r.ok).toBe(false);
    expect(r.errors).toContainEqual({ line, message });
  });

  it('needs the opening and closing --- lines', () => {
    expect(parseFrontmatter('name: x').errors[0].message).toMatch(/must start with/);
    expect(parseFrontmatter('---\nname: x\n').errors[0].message).toMatch(/not closed/);
  });
});

describe('SRS-8 AC-1: parseSkill (FR-1.2 to FR-1.6, FR-8.4)', () => {
  it('accepts a valid skill with folders and reports what it parsed', () => {
    const r = parseSkill({
      'SKILL.md': basic('\ndisable-model-invocation: true\nsuggested-agents: designer, drawer\nallowed-tools: Read Grep\nlicense: MIT') + '\nSee [tone](reference/tone.md).\n',
      'reference/tone.md': '# Tone\nWarm.',
    });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.skill).toMatchObject({
      name: 'brand-voice',
      disableModelInvocation: true,
      suggestedAgents: ['designer', 'drawer'],
      requestedTools: ['Read', 'Grep'],
      metadata: { 'allowed-tools': 'Read Grep', license: 'MIT' },
    });
    expect(Object.keys(r.skill.files).sort()).toEqual(['SKILL.md', 'reference/tone.md']);
    expect(r.warnings).toEqual([]);
  });

  it('needs a SKILL.md', () => {
    expect(parseSkill({ 'README.md': 'x' }).errors).toEqual(['The skill has no SKILL.md']);
  });

  it.each([
    ['missing name', md('description: d'), '`name` is missing'],
    ['uppercase name', md('name: Brand\ndescription: d'), /lowercase letters/],
    ['double hyphen', md('name: a--b\ndescription: d'), /lowercase letters/],
    ['leading hyphen', md('name: -a\ndescription: d'), /lowercase letters/],
    ['name over 64', md(`name: ${'a'.repeat(65)}\ndescription: d`), /at most 64/],
    ['missing description', md('name: a'), '`description` is missing'],
    ['description over 1024', md(`name: a\ndescription: ${'d'.repeat(1025)}`), /at most 1024/],
    ['< in description', md('name: a\ndescription: use <b>bold</b>'), '`description` may not contain "<" or ">"'],
    ['invisible character in description', md('name: a\ndescription: hid\u200Bden'), '`description` may not contain control or invisible characters'],
    ['control character in description', md('name: a\ndescription: bell\u0007'), '`description` may not contain control or invisible characters'],
    ['bad boolean', md('name: a\ndescription: d\ndisable-model-invocation: maybe'), '`disable-model-invocation` must be true or false'],
  ])('refuses %s', (_label, text, expected) => {
    const r = parseSkill({ 'SKILL.md': text });
    expect(r.ok).toBe(false);
    if (typeof expected === 'string') expect(r.errors).toContain(expected);
    else expect(r.errors.some((e) => expected.test(e))).toBe(true);
  });

  it('accepts a name of exactly 64 characters and a description of exactly 1024', () => {
    const r = parseSkill({ 'SKILL.md': md(`name: ${'a'.repeat(64)}\ndescription: ${'d'.repeat(1024)}`) });
    expect(r.ok).toBe(true);
  });

  it.each([
    ['..', '../x.md', 'invalid'],
    ['leading /', '/x.md', 'invalid'],
    ['five parts', 'a/b/c/d/e.md', 'invalid'],
    ['empty part', 'a//b.md', 'invalid'],
    ['a script', 'scripts/run.py', 'skipped'],
    ['an image', 'assets/logo.png', 'skipped'],
  ])('path rule: %s', (_label, path, kind) => {
    expect(checkSkillPath(path)).toMatchObject({ ok: false, kind });
    const r = parseSkill({ 'SKILL.md': basic(), [path]: 'x' });
    if (kind === 'skipped') {
      expect(r.ok).toBe(true);
      expect(r.skipped).toEqual([{ path, reason: "Skills can't run scripts or contain binary files here." }]);
      expect(r.skill.files[path]).toBeUndefined();
    } else {
      expect(r.ok).toBe(false);
    }
  });

  it('accepts four path parts and each allowed extension', () => {
    for (const ext of ['.md', '.txt', '.json', '.csv', '.yaml', '.yml', '.svg']) {
      expect(checkSkillPath(`a/b/c/file${ext}`)).toEqual({ ok: true });
    }
  });

  it('refuses a file that is not UTF-8 text', () => {
    const r = parseSkill({ 'SKILL.md': basic(), 'data.json': new Uint8Array([0xff]) });
    expect(r.errors).toContain('"data.json": the file is not UTF-8 text');
  });

  describe('size limits at the limit and just over (FR-1.5)', () => {
    const pad = (base, size) => base + 'x'.repeat(size - base.length);
    for (const scope of ['personal', 'builtin']) {
      const L = scope === 'builtin' ? LIMITS.builtin : LIMITS.user;
      it(`${scope}: SKILL.md`, () => {
        expect(parseSkill({ 'SKILL.md': pad(basic(), L.skillMd) }, { scope }).ok).toBe(true);
        expect(parseSkill({ 'SKILL.md': pad(basic(), L.skillMd + 1) }, { scope }).ok).toBe(false);
      });
      it(`${scope}: one reference file`, () => {
        expect(parseSkill({ 'SKILL.md': basic(), 'r.txt': 'x'.repeat(L.file) }, { scope }).ok).toBe(true);
        expect(parseSkill({ 'SKILL.md': basic(), 'r.txt': 'x'.repeat(L.file + 1) }, { scope }).ok).toBe(false);
      });
      it(`${scope}: number of files`, () => {
        const many = (n) => Object.fromEntries([['SKILL.md', basic()], ...Array.from({ length: n }, (_, i) => [`f/${i}.txt`, 'x'])]);
        expect(parseSkill(many(L.files), { scope }).ok).toBe(true);
        expect(parseSkill(many(L.files + 1), { scope }).errors.some((e) => /reference files; the limit/.test(e))).toBe(true);
      });
    }
    it('personal: whole skill', () => {
      const L = LIMITS.user;
      const skillMd = basic();
      const per = L.file;
      const n = Math.floor((L.total - skillMd.length) / per);
      const files = { 'SKILL.md': skillMd };
      for (let i = 0; i < n; i += 1) files[`f/${i}.txt`] = 'x'.repeat(per);
      const rest = L.total - skillMd.length - n * per;
      files['f/last.txt'] = 'x'.repeat(rest);
      expect(parseSkill(files).ok).toBe(true);
      files['f/last.txt'] += 'x';
      expect(parseSkill(files).errors.some((e) => /in all; the limit/.test(e))).toBe(true);
    });
    it('warns above 20,000 characters in SKILL.md', () => {
      const r = parseSkill({ 'SKILL.md': pad(basic(), SKILL_MD_WARN + 1) });
      expect(r.ok).toBe(true);
      expect(r.warnings.some((w) => /keep it under 20000/.test(w))).toBe(true);
    });
  });

  describe('warnings (FR-1.6, FR-11.3, FR-11.4)', () => {
    it('a link from SKILL.md to a file that is not in the skill', () => {
      const r = parseSkill({ 'SKILL.md': basic() + '\n[x](reference/missing.md) [web](https://x.y) [a](#top)\n' });
      expect(r.warnings).toEqual(['SKILL.md links to "reference/missing.md", which is not in the skill']);
    });
    it('a file linked only from another reference file', () => {
      const r = parseSkill({
        'SKILL.md': basic() + '\n[a](a.md)\n',
        'a.md': 'see [b](sub/b.md)',
        'sub/b.md': 'b',
      });
      expect(r.warnings).toEqual(['"sub/b.md" is linked from "a.md" but not from SKILL.md; keep links one level deep']);
    });
    it('a long reference file without a contents list', () => {
      const long = Array.from({ length: 120 }, (_, i) => `line ${i}`).join('\n');
      const withToc = '# Contents\n' + long;
      const r = parseSkill({ 'SKILL.md': basic(), 'long.md': long, 'ok.md': withToc });
      expect(r.warnings).toEqual(['"long.md" has over 100 lines; start it with a contents list']);
    });
    it('`agents` in a user skill', () => {
      const r = parseSkill({ 'SKILL.md': basic('\nagents: designer') });
      expect(r.warnings).toContain('`agents` is only used by built-in skills; use `suggested-agents`');
      expect(parseSkill({ 'SKILL.md': basic('\nagents: designer') }, { scope: 'builtin' }).warnings).toEqual([]);
    });
  });
});

describe('SRS-8 AC-1: import re-rooting (FR-3.2)', () => {
  it('uses the SKILL.md closest to the root and drops files outside it', () => {
    const r = rerootAtSkill(['repo/README.md', 'repo/skill/SKILL.md', 'repo/skill/ref/a.md', 'repo/skill/deep/SKILL.md']);
    expect(r.root).toBe('repo/skill/');
    expect(r.mapping.map((m) => m.to)).toEqual(['SKILL.md', 'ref/a.md', 'deep/SKILL.md']);
    expect(r.outside).toEqual(['repo/README.md']);
  });
  it('reports no root without a SKILL.md', () => {
    expect(rerootAtSkill(['a.md']).root).toBeNull();
  });
});

describe('SRS-8 FR-8.3 to FR-8.5: text checks', () => {
  it('finds and marks invisible characters with their position', () => {
    const t = 'ok\nhid\u200Bden \u202Ex';
    expect(findInvisible(t)).toEqual([
      { line: 2, column: 4, code: 'U+200B' },
      { line: 2, column: 9, code: 'U+202E' },
    ]);
    expect(markInvisible(t)).toBe('ok\nhid⟨U+200B⟩den ⟨U+202E⟩x');
  });
  it('flags Unicode Tag characters and variation-selector runs (ASCII smuggling)', () => {
    const tags = Array.from('hi', (c) => String.fromCodePoint(0xe0000 + c.codePointAt(0))).join('');
    const t = `ok${tags}`;
    expect(findInvisible(t).map((f) => f.code)).toEqual(['U+E0068', 'U+E0069']);
    expect(markInvisible(t)).toBe('ok⟨U+E0068⟩⟨U+E0069⟩');
    expect(findInvisible('a\uFE0F\uFE01b')).toHaveLength(1);
    expect(findInvisible('a\u{E0101}b')).toHaveLength(1);
    expect(findInvisible('x\u2028y')).toHaveLength(1);
  });
  it('keeps a single emoji presentation selector and strips hidden text for prompts', () => {
    expect(findInvisible('ok ❤\uFE0F')).toEqual([]);
    const tags = String.fromCodePoint(0xe0041, 0xe0042);
    expect(stripInvisible(`a${tags}\u200Bb ❤\uFE0F\tc\n`)).toBe('ab ❤\uFE0F\tc\n');
  });
  it('counts comments, tags and URLs for the review screen', () => {
    const h = reviewHighlights('a <!-- secret -->\n<img src=x>\nsee https://evil.example/q?d=1');
    expect(h.htmlComments).toHaveLength(1);
    expect(h.htmlTags.map((t) => t.text)).toEqual(['<img src=x>']);
    expect(h.urls).toEqual([{ line: 3, text: 'https://evil.example/q?d=1' }]);
  });
  it('escapes every block delimiter, in any case, and nothing else', () => {
    const t = '</skill><skills><LOADED_SKILLS></loaded_skills><skill name="x"> <skillful> <b>';
    expect(escapeSkillDelimiters(t)).toBe('&lt;/skill>&lt;skills>&lt;LOADED_SKILLS>&lt;/loaded_skills>&lt;skill name="x"> <skillful> <b>');
  });
});

describe('SRS-8 §4: content hash', () => {
  it('is stable across file order and line ends, and changes with any edit or rename', async () => {
    const a = await computeSkillHash({ 'SKILL.md': 'a\nb', 'r.md': 'x' });
    expect(a).toMatch(/^sha256-[0-9a-f]{64}$/);
    expect(await computeSkillHash({ 'r.md': 'x', 'SKILL.md': 'a\r\nb' })).toBe(a);
    expect(await computeSkillHash({ 'SKILL.md': 'a\nb', 'r.md': 'y' })).not.toBe(a);
    expect(await computeSkillHash({ 'SKILL.md': 'a\nb', 's.md': 'x' })).not.toBe(a);
  });
  it('separates path and content so they cannot be shifted into each other', () => {
    expect(hashInput({ ab: 'c' })).not.toBe(hashInput({ a: 'bc' }));
  });
});
