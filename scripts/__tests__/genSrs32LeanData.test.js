// @vitest-environment node
// SRS-32 AC-14: the data of the Lean model (specs/lean/srs32).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DB_PATH, decodeDb, readSkill } from '../buildDesignStylesRag.js';
import { catalogFromRecords, catalogFromSkill, renderData } from '../genSrs32LeanData.js';

describe('SRS-32 AC-14: Lean data', () => {
  const skill = catalogFromSkill(readSkill().styles);

  it('is the same from the skill files and from the record texts', async () => {
    expect(catalogFromRecords(await decodeDb(readFileSync(DB_PATH)))).toEqual(skill);
  });

  it('changes when a style changes, so --check sees a stale file', () => {
    const styles = readSkill().styles;
    styles[0].palettes[0].colors[0] = '#010203';
    const data = (s) => renderData({ skill: s, rag: skill, ragIndex: [], iconCatalog: [] });
    expect(data(catalogFromSkill(styles))).not.toBe(data(skill));
  });
});
