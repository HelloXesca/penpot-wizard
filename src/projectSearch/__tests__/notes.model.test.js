import { describe, it, expect } from 'vitest';
import { MAX_NOTE, splitNote } from '../notes';

// SRS-23 FR-4.1, D-9: ties splitNote to specs/lean/srs23/Srs23/Notes.lean on random notes.
let seed = 23;
const random = (n) => {
  seed = (seed * 48271) % 2147483647;
  return seed % n;
};
const PIECES = ['a', ' ', '\n', 'é', '\u{1F600}'];

describe('SRS-23 D-9: splitNote follows the model (2,000 notes, seed 23)', () => {
  it('loses nothing, shows at most 300 and has a rest exactly when over 300', () => {
    let long = 0;
    for (let i = 0; i < 2000; i += 1) {
      const target = random(701);
      let note = '';
      while (note.length < target) note += PIECES[random(PIECES.length)];
      const { shown, rest, length } = splitNote(note);
      expect(shown + rest).toBe(note);
      expect(length).toBe(note.length);
      expect(shown.length).toBeLessThanOrEqual(MAX_NOTE);
      expect(rest !== '').toBe(note.length > MAX_NOTE);
      expect(shown).not.toMatch(/[\uD800-\uDBFF]$/);
      if (rest) long += 1;
    }
    expect(long).toBeGreaterThan(500);
  });
});
