import { describe, it, expect } from 'vitest';
import { MAX_NOTE, noteLength, splitNote } from '../notes';
import { toolsComponents } from '@/assets/tools/toolsComponents';

describe('SRS-23 FR-4.1, D-9: splitNote', () => {
  it('keeps 300 characters whole and leaves 1 of 301', () => {
    expect(splitNote('a'.repeat(300))).toMatchObject({ rest: '', length: 300 });
    expect(splitNote('a'.repeat(301))).toMatchObject({ shown: 'a'.repeat(300), rest: 'a', length: 301 });
  });

  it('does not cut a surrogate pair', () => {
    const note = `${'a'.repeat(299)}\u{1F600}b`;
    expect(splitNote(note)).toMatchObject({ shown: 'a'.repeat(299), rest: '\u{1F600}b' });
  });

  it('takes an empty or missing note', () => {
    for (const none of ['', null, undefined]) expect(splitNote(none)).toEqual({ shown: '', rest: '', length: 0 });
    expect(noteLength(null)).toBe(0);
  });
});

describe('SRS-23 FR-4.1, AC-11: the tools refuse a long note', () => {
  for (const [id, base] of [['create-component', { shapeIds: ['s'], name: 'X' }], ['modify-component', { componentId: 'c' }]]) {
    const tool = toolsComponents.find((t) => t.id === id);

    it(`${id}: 300 passes, 301 fails with the length`, () => {
      expect(tool.inputSchema.safeParse({ ...base, annotation: 'a'.repeat(MAX_NOTE) }).success).toBe(true);
      const bad = tool.inputSchema.safeParse({ ...base, annotation: 'a'.repeat(301) });
      expect(bad.success).toBe(false);
      expect(bad.error.issues[0].message).toContain('301 characters');
    });
  }

  it('the descriptions say 300', () => {
    const tool = (id) => toolsComponents.find((t) => t.id === id);
    expect(tool('create-component').inputSchema.shape.annotation.description).toContain('at most 300');
    expect(tool('modify-component').description).toContain('more than 300');
  });
});
