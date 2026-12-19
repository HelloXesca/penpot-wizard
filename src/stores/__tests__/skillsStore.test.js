// SRS-8 FR-9, FR-10.2, FR-3.4 to FR-3.6, FR-4.1, FR-4.2, FR-5.4, FR-2.5 pruning (AC-2 part).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  $userSkills,
  $skillOn,
  $skillAgents,
  $fileSkillApprovals,
  PERSONAL_LIMIT,
  MESSAGES,
  prepareSkill,
  addSkill,
  updateSkill,
  deleteSkill,
  setSkillOn,
  setSkillAgents,
  approveFileSkill,
  approvalsForFile,
  pruneRemovedBuiltins,
  personalSkillsForResolver,
  personalSpaceUsed,
  copyName,
  renameSkillMd,
  __reloadSkillsStores,
} from '../skillsStore.js';
import { __setFileSkillsTransport, __resetFileSkills } from '../fileSkillsStore.js';
import { noFileTransport } from '@/skills/testing/fakePenpotFile.js';

// Node 26 defines its own `localStorage` (undefined without --localstorage-file), which hides
// jsdom's. Use an in-memory Storage with the same methods.
class MemoryStorage {
  #m = new Map();
  getItem(k) { return this.#m.has(k) ? this.#m.get(k) : null; }
  setItem(k, v) { this.#m.set(k, String(v)); }
  removeItem(k) { this.#m.delete(k); }
  clear() { this.#m.clear(); }
}
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true });

const md = (name, body = 'Do the thing.') => `---\nname: ${name}\ndescription: About ${name}\n---\n${body}\n`;

async function add(name, opts = {}, extra = {}) {
  const files = { 'SKILL.md': md(name, opts.body), ...extra };
  const { hash } = await prepareSkill(files);
  return addSkill(files, { reviewedHash: hash, ...opts });
}

beforeEach(() => {
  localStorage.clear();
  __reloadSkillsStores();
});

describe('addSkill (FR-10.2)', () => {
  it('saves a reviewed skill with id, hash, dates and source, and its agents', async () => {
    const r = await add('brand', { agents: ['designer', 'designer'] });
    expect(r.ok).toBe(true);
    const [s] = $userSkills.get();
    expect(s).toMatchObject({ id: r.id, source: 'user' });
    expect(s.id).toMatch(/^p-/);
    expect(s.hash).toMatch(/^sha256-[0-9a-f]{64}$/);
    expect(s.createdAt).toBe(s.updatedAt);
    expect($skillAgents.get()[r.id]).toEqual(['designer']);
    expect(JSON.parse(localStorage.getItem('userSkills'))).toEqual($userSkills.get());
  });

  it('refuses when the files differ from what was reviewed (FR-8.3)', async () => {
    const { hash } = await prepareSkill({ 'SKILL.md': md('brand') });
    const r = await addSkill({ 'SKILL.md': md('brand', 'Something else') }, { reviewedHash: hash });
    expect(r).toEqual({ ok: false, error: MESSAGES.notReviewed });
    expect(await addSkill({ 'SKILL.md': md('brand') }, {})).toMatchObject({ ok: false });
    expect($userSkills.get()).toEqual([]);
  });

  it('refuses invalid skills with parse errors', async () => {
    const r = await addSkill({ 'SKILL.md': 'no frontmatter' }, { reviewedHash: 'x' });
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it('refuses a name already used by a personal skill (FR-3.4)', async () => {
    await add('brand');
    expect(await add('brand')).toEqual({ ok: false, error: MESSAGES.nameTaken('brand') });
  });

  it('refuses to save to the file when no file is open (FR-5.6)', async () => {
    __setFileSkillsTransport(noFileTransport);
    __resetFileSkills();
    expect(await add('brand', { scope: 'file' })).toEqual({ ok: false, error: MESSAGES.noFile, offerPersonal: true });
    __setFileSkillsTransport(null);
  });

  it(`refuses a save that takes personal skills over ${PERSONAL_LIMIT} characters (FR-9.2)`, async () => {
    const chunk = 'x'.repeat(90000);
    expect((await add('a', {}, { 'a.md': chunk })).ok).toBe(true);
    expect((await add('b', {}, { 'b.md': chunk })).ok).toBe(true);
    const r = await add('c', {}, { 'c.md': chunk });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/^Not enough space for personal skills \(\d{3},\d{3} of 200,000 characters\)/);
    expect($userSkills.get()).toHaveLength(2);
    expect(personalSpaceUsed()).toBeLessThanOrEqual(PERSONAL_LIMIT);
  });
});

describe('storage full (FR-9.3)', () => {
  it('does not apply the change and says so', async () => {
    const spy = vi.spyOn(MemoryStorage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      const r = await add('brand');
      expect(r).toEqual({ ok: false, error: MESSAGES.storageFull });
      expect($userSkills.get()).toEqual([]);
      expect(setSkillOn('builtin:x', false)).toEqual({ ok: false, error: MESSAGES.storageFull });
      expect($skillOn.get()).toEqual({});
    } finally {
      spy.mockRestore();
    }
  });

  it('never removes conversations', async () => {
    localStorage.setItem('conversationsMetadata', '[{"id":"c1"}]');
    localStorage.setItem('conversation_c1', '[]');
    const r = await add('brand');
    deleteSkill(r.id);
    expect(localStorage.getItem('conversationsMetadata')).toBe('[{"id":"c1"}]');
    expect(localStorage.getItem('conversation_c1')).toBe('[]');
  });
});

describe('edit and delete (FR-3.4, FR-3.5)', () => {
  it('keeps the id on edit and allows a rename', async () => {
    const { id } = await add('brand');
    const files = { 'SKILL.md': md('brand-2') };
    const { hash } = await prepareSkill(files);
    expect(await updateSkill(id, files, { reviewedHash: hash })).toEqual({ ok: true, id });
    expect(personalSkillsForResolver().map((s) => [s.id, s.name])).toEqual([[id, 'brand-2']]);
  });

  it('an edit may keep its own name, but not take another skill\'s', async () => {
    const a = await add('a');
    await add('b');
    const same = { 'SKILL.md': md('a', 'new body') };
    expect((await updateSkill(a.id, same, { reviewedHash: (await prepareSkill(same)).hash })).ok).toBe(true);
    const clash = { 'SKILL.md': md('b') };
    expect(await updateSkill(a.id, clash, { reviewedHash: (await prepareSkill(clash)).hash })).toEqual({
      ok: false,
      error: MESSAGES.nameTaken('b'),
    });
  });

  it('delete prunes on/off and assignments for that id only', async () => {
    const a = await add('a', { agents: ['designer'] });
    const b = await add('b', { agents: ['drawer'] });
    setSkillOn(a.id, false);
    setSkillOn(b.id, false);
    expect(deleteSkill(a.id)).toEqual({ ok: true });
    expect($skillOn.get()).toEqual({ [b.id]: false });
    expect($skillAgents.get()).toEqual({ [b.id]: ['drawer'] });
    expect(deleteSkill(a.id).ok).toBe(false);
  });
});

describe('settings', () => {
  it('on/off stores only "off" (FR-4.1)', () => {
    setSkillOn('builtin:x', false);
    expect($skillOn.get()).toEqual({ 'builtin:x': false });
    setSkillOn('builtin:x', true);
    expect($skillOn.get()).toEqual({});
  });

  it('assignments are per skill id and deduplicated (FR-4.2)', () => {
    setSkillAgents('builtin:x', ['drawer', 'drawer', 'designer']);
    expect($skillAgents.get()).toEqual({ 'builtin:x': ['drawer', 'designer'] });
  });

  it('approvals are per file id (FR-5.4, FR-5.8)', () => {
    approveFileSkill('file-1', 'f-a', 'sha256-1');
    approveFileSkill('file-2', 'f-a', 'sha256-2');
    expect(approvalsForFile('file-1')).toEqual({ 'f-a': 'sha256-1' });
    expect(approvalsForFile('file-3')).toEqual({});
    expect(approvalsForFile(undefined)).toEqual({});
    expect($fileSkillApprovals.get()['file-2']).toEqual({ 'f-a': 'sha256-2' });
  });

  it('prunes settings of built-ins that are no longer shipped (FR-2.5)', () => {
    setSkillOn('builtin:old', false);
    setSkillOn('builtin:kept', false);
    setSkillOn('p-1', false);
    setSkillAgents('builtin:old', ['drawer']);
    pruneRemovedBuiltins(['builtin:kept']);
    expect($skillOn.get()).toEqual({ 'builtin:kept': false, 'p-1': false });
    expect($skillAgents.get()).toEqual({});
  });

  it('reads back what was stored', () => {
    setSkillOn('builtin:x', false);
    $skillOn.set({});
    __reloadSkillsStores();
    expect($skillOn.get()).toEqual({ 'builtin:x': false });
  });
});

describe('Duplicate names (FR-3.6)', () => {
  it('adds -copy, then -copy-2, and keeps names within 64 characters', () => {
    expect(copyName('brand', [])).toBe('brand-copy');
    expect(copyName('brand', ['brand-copy'])).toBe('brand-copy-2');
    expect(copyName('brand', ['brand-copy', 'brand-copy-2'])).toBe('brand-copy-3');
    const long = 'a'.repeat(30) + '-' + 'b'.repeat(33); // 64
    const c = copyName(long, []);
    expect(c.length).toBeLessThanOrEqual(64);
    expect(c.endsWith('-copy')).toBe(true);
    const edge = 'a'.repeat(59) + '-bbbb'; // cut lands next to a hyphen
    expect(copyName(edge, [])).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('renames the frontmatter name only', () => {
    const text = md('brand', 'name: not this one');
    const out = renameSkillMd(text, 'brand-copy');
    expect(out).toContain('name: brand-copy\n');
    expect(out).toContain('name: not this one');
  });
});
