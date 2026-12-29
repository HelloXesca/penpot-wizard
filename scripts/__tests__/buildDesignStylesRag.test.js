// @vitest-environment node
// SRS-32 FR-2, FR-3: the design styles skill, its build script and the RAG database.
import { describe, it, expect, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
  DB_PATH, SKILL_DIR, SEARCH, QUERY_KINDS,
  parseStyleFile, renderStyleFile, validateStyle, buildRecords, updateSkillMd, diffCatalog,
  readSkill, decodeDb, encodeDb, checkAll, assertModelMatches, assignVectors, build, judgeEvaluation,
} from '../buildDesignStylesRag.js';

const real = readSkill();

const tempDirs = [];
const tempDir = () => {
  tempDirs.push(mkdtempSync(path.join(tmpdir(), 'srs32-')));
  return tempDirs.at(-1);
};
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// A fake model: a unit vector that depends on the text.
const fakeEmbed = async (text) => {
  const v = new Array(512).fill(0);
  v[[...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 512, 7)] = 1;
  return v;
};

/** A catalog of two real styles, its SKILL.md and its database records. */
async function fixture() {
  const styles = real.styles.filter((s) => ['bauhaus', 'neobrutalism'].includes(s.id));
  const rawFiles = Object.fromEntries(styles.map((s) => [s.id, renderStyleFile(s)]));
  const skillMd = updateSkillMd(real.skillMd, styles);
  const { docs } = await assignVectors(buildRecords(styles), [], fakeEmbed);
  return { styles, rawFiles, skillMd, docs };
}

describe('SRS-32 AC-2: style files', () => {
  it('every real style file is in the standard format and has no problems', () => {
    for (const s of real.styles) {
      expect(renderStyleFile(s), s.id).toBe(real.rawFiles[s.id]);
      expect(validateStyle(s), s.id).toEqual([]);
      expect(real.rawFiles[s.id].split('\n').length, s.id).toBeLessThanOrEqual(100);
    }
  });

  it('names the problems of a malformed style', () => {
    const s = structuredClone(real.styles[0]);
    s.rules = ['no sentence end'];
    s.layout = ['One.; Two.'];
    s.palettes = [
      { name: 'A', colors: ['#FFFFFF', '#000000', '#111111', '#222222'] },
      { name: 'a', colors: ['#ffffff', '#000000', '#111111', '#222222', '#333333'] },
    ];
    const problems = validateStyle(s).join('\n');
    expect(problems).toContain('rules item without a sentence end');
    expect(problems).toContain('layout item with a separator');
    expect(problems).toContain('palette "A" needs 5');
    expect(problems).toContain('palette "a" needs 5');
    expect(problems).toContain('duplicate palette name');
    expect(() => parseStyleFile('name: x\ntitle: X\n')).toThrow('line 3');
  });

  it('writes the "Ideal for" line of a style in SKILL.md', () => {
    const style = { ...real.styles[0], uses: ['First.', 'Ideal for tests.'] };
    expect(updateSkillMd(real.skillMd, [style])).toContain(`(styles/${style.id}.md)): Ideal for tests.\n`);
    expect(() => updateSkillMd('no anchors', [style])).toThrow('SKILL.md');
  });
});

describe('SRS-32 AC-6: the database holds the skill', () => {
  it('has the records of the skill files, same ids, order and text', async () => {
    const docs = await decodeDb(readFileSync(DB_PATH));
    const pick = ({ id, pageId, url, text }) => ({ id, pageId, url, text });
    expect(docs.map(pick)).toEqual(buildRecords(real.styles));
  });
});

describe('SRS-32 AC-10: --check names every drift', () => {
  it('passes on the real files', async () => {
    expect(await checkAll()).toEqual([]);
  }, 60000);

  it('passes on a small catalog', async () => {
    expect(diffCatalog(await fixture())).toEqual([]);
  });

  it.each([
    ['changed text', (f) => { f.docs[0].text += ' x'; }, 'text differs bauhaus:intent'],
    ['missing record', (f) => { f.docs.splice(0, 1); }, 'missing record bauhaus:intent'],
    ['extra record', (f) => { f.docs.push({ ...f.docs[0], id: 'gone:rules' }); }, 'extra record gone:rules'],
    ['swapped records', (f) => { [f.docs[0], f.docs[1]] = [f.docs[1], f.docs[0]]; }, 'order differs at record 0'],
    ['short vector', (f) => { f.docs[0].embedding = f.docs[0].embedding.slice(1); }, 'vector bauhaus:intent: length 511'],
    ['NaN in a vector', (f) => { f.docs[0].embedding = [NaN, ...f.docs[0].embedding.slice(1)]; }, 'vector bauhaus:intent: not finite'],
    ['vector of norm 2', (f) => { f.docs[0].embedding = f.docs[0].embedding.map((x) => 2 * x); }, 'vector bauhaus:intent: not of length 1'],
    ['missing vector', (f) => { delete f.docs[0].embedding; }, 'vector bauhaus:intent: missing'],
    ['missing SKILL.md line', (f) => { f.skillMd = f.skillMd.replace(/- \*\*Bauhaus\*\*.*\n/, ''); }, 'line for bauhaus missing'],
    ['changed SKILL.md line', (f) => { f.skillMd = f.skillMd.replace('(styles/bauhaus.md)):', '(styles/bauhaus.md)): x'); }, 'extra line - **Bauhaus**'],
    ['wrong count', (f) => { f.skillMd = f.skillMd.replace('Catalog of 2 ', 'Catalog of 3 '); }, 'says 3 styles, has 2'],
    ['hand-edited file', (f) => { f.rawFiles.bauhaus += 'x\n'; }, 'bauhaus.md is not in the standard format'],
  ])('reports a %s', async (_, damage, message) => {
    const f = await fixture();
    damage(f);
    expect(diffCatalog(f).join('\n')).toContain(message);
  });

  it('reports a database whose data is not what the build writes', async () => {
    const dir = tempDir();
    const { gzipSync } = await import('node:zlib');
    const hex = JSON.parse(gunzipSync(readFileSync(DB_PATH)).toString('utf8'));
    const { restore, persist } = await import('@orama/plugin-data-persistence');
    const db = await restore('binary', hex);
    const first = Object.values(db.data.docs.docs)[0];
    first.extra = 'not from the build';
    const dbPath = path.join(dir, 'db.zip');
    writeFileSync(dbPath, gzipSync(JSON.stringify(await persist(db, 'binary'))));
    expect(await checkAll({ dbPath })).toEqual([expect.stringContaining('not what the build writes')]);
  }, 60000);
});

/** A copy of the real skill and database that a build may write to. */
function scratchCopy() {
  const dir = tempDir();
  const skillDir = path.join(dir, 'skill');
  const dbPath = path.join(dir, 'db.zip');
  cpSync(SKILL_DIR, skillDir, { recursive: true });
  cpSync(DB_PATH, dbPath);
  return {
    skillDir,
    dbPath,
    // A hash: toEqual on a 3 MB buffer takes seconds.
    snapshot: () => [createHash('sha256').update(readFileSync(dbPath)).digest('hex'), readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8')],
    edit: (id, from, to) => {
      const file = path.join(skillDir, 'styles', `${id}.md`);
      const text = readFileSync(file, 'utf8');
      expect(text).toContain(from);
      writeFileSync(file, text.replaceAll(from, to));
    },
  };
}

/** The stored vector for a stored text, `fresh(text)` for a new one. */
async function storedModel(fresh = fakeEmbed) {
  const known = new Map((await decodeDb(readFileSync(DB_PATH))).map((d) => [d.text, d.embedding]));
  return async (text) => known.get(text) ?? fresh(text);
}

// Changes three records (intent, rules, the catalog) and the style's line in SKILL.md.
const editTwoPlaces = (copy) => {
  copy.edit('bauhaus', '## Rules\n\n', '## Rules\n\n- A new rule.\n');
  copy.edit('bauhaus', 'Ideal for', 'Ideal for tests and');
};

describe('SRS-32 AC-8: the build never writes partial or foreign vectors', () => {
  it.each([
    ['the model fails on a new text', async () => storedModel(async () => { throw new Error('no model'); }), 'no model'],
    ['the model gives a bad vector', async () => storedModel(async () => new Array(512).fill(0)), 'not of length 1'],
    ['the model is not the one of the stored vectors', async () => fakeEmbed, 'nothing written'],
  ])('writes nothing when %s', async (_, model, message) => {
    const copy = scratchCopy();
    editTwoPlaces(copy);
    const before = copy.snapshot();
    await expect(build({ ...copy, embed: await model() })).rejects.toThrow(message);
    expect(copy.snapshot()).toEqual(before);
  }, 60000);

  it.each([
    ['a style is invalid', (c) => c.edit('bauhaus', '## Rules\n\n', '## Rules\n\n- No sentence end\n'), 'rules item without a sentence end'],
    ['a name does not match its file', (c) => c.edit('bauhaus', 'name: bauhaus', 'name: other'), 'styles/bauhaus.md: name is "other"'],
    ['a file has a line that would be dropped', (c) => c.edit('bauhaus', '## Rules\n\n', '## Rules\n\n* A starred rule.\n'), 'bauhaus.md is not in the standard format, first difference at line'],
  ])('writes nothing when %s', async (_, damage, message) => {
    const copy = scratchCopy();
    editTwoPlaces(copy);
    damage(copy);
    const before = copy.snapshot();
    await expect(build({ ...copy, embed: await storedModel() })).rejects.toThrow(message);
    expect(copy.snapshot()).toEqual(before);
  }, 60000);

  it('accepts only a model that gives the stored vectors', async () => {
    const { docs } = await fixture();
    await expect(assertModelMatches(fakeEmbed, docs)).resolves.toBeUndefined();
    await expect(assertModelMatches(async () => fakeEmbed('other'), docs)).rejects.toThrow('nothing written');
  });
});

describe('SRS-32 AC-11: a successful build', () => {
  it('writes both files, embeds only what changed, and repeats to the same bytes', async () => {
    const copy = scratchCopy();
    editTwoPlaces(copy);
    const old = new Map((await decodeDb(readFileSync(DB_PATH))).map((d) => [d.id, d.text]));
    const changed = buildRecords(readSkill(copy.skillDir).styles).filter((r) => old.get(r.id) !== r.text);
    expect(changed.map((r) => r.id)).toEqual(['bauhaus:intent', 'bauhaus:rules', 'styles-index:catalog']);

    const embed = await storedModel();
    expect((await build({ ...copy, embed })).embedded).toBe(changed.length);
    expect(copy.snapshot()[1]).toContain('Ideal for tests and');
    expect(await checkAll(copy)).toEqual([]);
    const first = copy.snapshot();
    expect((await build({ ...copy, embed })).embedded).toBe(0);
    expect(copy.snapshot()).toEqual(first);
  }, 60000);
});

describe('SRS-32 AC-11: one source, deterministic', () => {
  it('writes the same bytes twice, and the data of the committed database', async () => {
    const committed = readFileSync(DB_PATH);
    const docs = await decodeDb(committed);
    const [a, b] = [await encodeDb(docs), await encodeDb(docs)];
    expect(a.bytes.equals(b.bytes)).toBe(true);
    expect(a.hex).toBe(JSON.parse(gunzipSync(committed).toString('utf8')));
  }, 60000);

  it('embeds only the records whose text changed', async () => {
    const { styles, docs } = await fixture();
    const embedded = [];
    const embed = (text) => { embedded.push(text); return fakeEmbed(text); };
    const same = await assignVectors(buildRecords(styles), docs, embed);
    expect([same.embedded, same.reused, embedded.length]).toEqual([0, docs.length, 0]);
    const records = buildRecords(styles);
    records[1].text += ' x';
    const changed = await assignVectors(records, docs, embed);
    expect(changed.embedded).toBe(1);
    expect(embedded).toEqual([records[1].text]);
  });
});

describe('SRS-32 AC-9: the script and the tool use the same search', () => {
  it('has the limit, similarity and query kinds of designStylesRag in ragTools.js', () => {
    const source = readFileSync('src/assets/tools/ragTools.js', 'utf8');
    const block = source.slice(source.indexOf('const designStylesRag'), source.indexOf('payload', source.indexOf('const designStylesRag')));
    expect(block).toContain(`limit: ${SEARCH.limit},`);
    expect(block).toContain(`similarity: ${SEARCH.similarity},`);
    for (const kind of QUERY_KINDS) expect(block).toContain(`- ${kind}: `);
  });
});

describe('SRS-32 AC-12: the old extraction script is gone', () => {
  it('does not exist and is not named in package.json', () => {
    expect(existsSync('scripts/buildDesignStylesSkill.js')).toBe(false);
    expect(readFileSync('package.json', 'utf8')).not.toContain('buildDesignStylesSkill');
  });
});

describe('SRS-32 AC-13: the judgement of an evaluation', () => {
  const report = () => ({
    hits: {
      'a|palettes': ['a:palette:x'],
      'a|typography': ['a:typography'],
      'a|imagery': ['a:imagery'],
      'a|icon-libraries': ['b:intent'],
      'a|rules': ['a:rules'],
    },
    catalogFirst: { id: 'styles-index:catalog', text: 'all' },
    indexText: 'all',
    recordIds: ['a:rules'],
  });
  const baseline = { retrieval: { 'a|rules': true, 'a|layout': false } };

  it('passes when every required section is found', () => {
    expect(judgeEvaluation(report(), baseline)).toEqual([]);
  });

  it('fails on a lost section, a missing required one and a wrong catalog answer', () => {
    const r = report();
    r.hits['a|rules'] = ['b:rules'];
    r.hits['a|palettes'] = [];
    r.recordIds.push('a:icon-libraries');
    r.catalogFirst = { id: 'a:intent', text: '' };
    const problems = judgeEvaluation(r, baseline).join('\n');
    expect(problems).toContain('FR-4.1: a|palettes');
    expect(problems).toContain('FR-4.1: a|icon-libraries');
    expect(problems).toContain('FR-4.2: a|rules');
    expect(problems).toContain('FR-4.3');
  });
});
